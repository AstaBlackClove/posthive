/**
 * Facebook Pages adapter — Graph API v27.0
 *
 * Auth: OAuth 2.0 long-lived page access token (never expires while page is connected).
 * Flow:
 *   1. User authorises with pages_manage_posts + pages_show_list
 *   2. We list their pages and let them pick one
 *   3. Exchange user token for a long-lived page access token
 *   4. Store page access token + page ID in credentials
 * Publishing: POST /{pageId}/feed with message + optional photo/link
 */

import type { Account } from "@prisma/client";
import { decrypt, encrypt } from "../lib/encryption.js";
import { prisma } from "../lib/prisma.js";
import { getMediaBuffer, type StorageAdapter } from "../lib/storage.js";
import { isDeadTokenError } from "../lib/tokenRevocation.js";
import { retry } from "../lib/threadsRetry.js";
import type { AnalyticsResult, CommentResult, PlatformAdapter, PostResult } from "./types.js";

const GRAPH = "https://graph.facebook.com/v27.0";

// Facebook only accepts JPEG and PNG for photo posts
const FB_SUPPORTED = new Set(["image/jpeg", "image/png"]);
// Above this, Graph API rejects large photo uploads with "reduce the amount of data" — stay well under its ~10MB cap
const MAX_FB_PHOTO_BYTES = 8_000_000;

// Meta flags some Graph API errors as transient itself ("please retry your
// request later") — e.g. OAuthException code 2. Retrying beats failing the
// post outright for something Meta's own response says to just try again.
function isTransientFacebookError(message: string): boolean {
  return message.includes('"is_transient":true');
}

let storageAdapter: StorageAdapter | null = null;
export function setFacebookStorage(s: StorageAdapter): void { storageAdapter = s; }

interface FacebookCredentials {
  pageAccessToken: string;
  pageId: string;
  userId: string;
  userAccessToken: string;
}

function getCredentials(account: Account): FacebookCredentials {
  return JSON.parse(decrypt(account.credentials)) as FacebookCredentials;
}

async function graphPost(path: string, params: Record<string, string>): Promise<Response> {
  return fetch(`${GRAPH}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
  });
}

async function graphGet(path: string, params: Record<string, string>): Promise<Response> {
  const url = new URL(`${GRAPH}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return fetch(url.toString());
}

/**
 * Upload a photo to Facebook as multipart/form-data.
 * Avoids FB's URL-fetcher (which rejects WebP, GIF, and private CDN URLs).
 * Converts unsupported formats to JPEG via sharp.
 * Returns the photo's Facebook ID (or post_id for published single photos).
 */
// Posting the same image to many Facebook pages in one job (a customer with
// several connected pages) calls this per page, in parallel, with the same
// imageUrl — the output is deterministic for a given input, so dedupe the
// fetch + sharp decode/resize/re-encode work instead of redoing it per page.
const processedPhotoCache = new Map<string, Promise<{ buffer: Buffer; mimeType: string }>>();

async function getProcessedFacebookPhoto(
  storageAdapter: StorageAdapter,
  imageUrl: string,
): Promise<{ buffer: Buffer; mimeType: string }> {
  const existing = processedPhotoCache.get(imageUrl);
  if (existing) return existing;

  const promise = (async () => {
    let buffer = await getMediaBuffer(storageAdapter, imageUrl);
    let mimeType = "image/jpeg";

    // Detect format from magic bytes
    if (buffer[0] === 0x89 && buffer[1] === 0x50) mimeType = "image/png";
    else if (buffer[0] === 0xff && buffer[1] === 0xd8) mimeType = "image/jpeg";
    else if (buffer.slice(0, 4).toString() === "RIFF" || buffer.slice(0, 4).toString("hex") === "52494646") {
      mimeType = "image/webp"; // WebP starts with RIFF....WEBP
    } else if (buffer.slice(0, 3).toString() === "GIF") mimeType = "image/gif";

    // Convert WebP/GIF to JPEG — Facebook rejects both
    if (!FB_SUPPORTED.has(mimeType)) {
      const sharp = (await import("sharp")).default;
      buffer = await sharp(buffer).jpeg({ quality: 92 }).toBuffer();
      mimeType = "image/jpeg";
    }

    // Progressive JPEGs also trigger "reduce the amount of data" on Graph API — force baseline encoding.
    // Do this before the size pass below so a growing re-encode still gets caught by it.
    if (mimeType === "image/jpeg") {
      const sharp = (await import("sharp")).default;
      const meta = await sharp(buffer).metadata();
      if (meta.isProgressive) {
        buffer = await sharp(buffer).jpeg({ quality: 92, progressive: false }).toBuffer();
      }
    }

    // Oversized images get "reduce the amount of data" from Graph API — downscale to fit.
    // One pass isn't always enough (e.g. a photo-heavy image still over 8MB at 2048px/q85),
    // so step quality down and re-check, same fixed resize each time.
    if (buffer.length > MAX_FB_PHOTO_BYTES) {
      const sharp = (await import("sharp")).default;
      // shortcut: gives up after quality 40 — a real photo never stays over 8MB at
      // 2048px/q40, so ships whatever this produces. Revisit if that stops holding.
      for (const quality of [85, 70, 55, 40]) {
        buffer = await sharp(buffer)
          .resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true })
          .jpeg({ quality })
          .toBuffer();
        mimeType = "image/jpeg";
        if (buffer.length <= MAX_FB_PHOTO_BYTES) break;
      }
    }

    return { buffer, mimeType };
  })();

  processedPhotoCache.set(imageUrl, promise);
  try {
    return await promise;
  } finally {
    processedPhotoCache.delete(imageUrl);
  }
}

async function uploadPhotoBuffer(
  pageId: string,
  pageAccessToken: string,
  imageUrl: string,
  published: string | null,  // null = default published true
  caption: string | null,
): Promise<string> {
  if (!storageAdapter) {
    // Fallback to URL-based upload if storage not wired up
    const params: Record<string, string> = { url: imageUrl, access_token: pageAccessToken };
    if (published !== null) params.published = published;
    if (caption) params.caption = caption;
    const data = await retry(async () => {
      const res = await graphPost(`/${pageId}/photos`, params);
      if (!res.ok) throw new Error(`Facebook photo post failed: ${await res.text()}`);
      return res.json() as Promise<{ post_id?: string; id: string }>;
    }, (err) => isTransientFacebookError(err instanceof Error ? err.message : String(err)), 2); // 2, not the retry() default 3 — the BullMQ job itself already retries 3x (queue.ts), so this just needs one extra try, not a second nested 3x loop
    return data.post_id ?? data.id;
  }

  const { buffer, mimeType } = await getProcessedFacebookPhoto(storageAdapter, imageUrl);

  const data = await retry(async () => {
    const form = new FormData();
    form.append("source", new Blob([new Uint8Array(buffer)], { type: mimeType }), "photo.jpg");
    form.append("access_token", pageAccessToken);
    if (published !== null) form.append("published", published);
    if (caption) form.append("caption", caption);

    const res = await fetch(`${GRAPH}/${pageId}/photos`, { method: "POST", body: form });
    if (!res.ok) throw new Error(`Facebook photo post failed: ${await res.text()}`);
    return res.json() as Promise<{ post_id?: string; id: string }>;
  }, (err) => isTransientFacebookError(err instanceof Error ? err.message : String(err)), 2);
  return data.post_id ?? data.id;
}

export const facebookAdapter: PlatformAdapter = {
  name: "facebook",

  async refreshTokenIfNeeded(account: Account): Promise<Account> {
    // Page access tokens don't expire as long as the user token is valid.
    // Refresh the user long-lived token if it expires within 7 days.
    const creds = getCredentials(account);
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    if (account.expiresAt && account.expiresAt.getTime() - Date.now() > sevenDaysMs) {
      return account;
    }

    const appId = process.env.FACEBOOK_APP_ID!;
    const appSecret = process.env.FACEBOOK_APP_SECRET!;

    const res = await graphGet("/oauth/access_token", {
      grant_type: "fb_exchange_token",
      client_id: appId,
      client_secret: appSecret,
      fb_exchange_token: creds.userAccessToken,
    });

    if (!res.ok) {
      const body = await res.text();
      console.error("[facebook] token refresh failed:", body);
      // Only a confirmed dead token (not a transient refresh hiccup) is worth
      // throwing — the caller's catch triggers the reconnect warning for it.
      if (isDeadTokenError(body)) throw new Error(`Facebook token refresh failed: ${body} — reconnect required`);
      return account;
    }

    const data = await res.json() as { access_token: string; expires_in?: number };
    const newExpiresAt = data.expires_in
      ? new Date(Date.now() + (data.expires_in - 86400) * 1000)
      : new Date(Date.now() + 59 * 24 * 60 * 60 * 1000);

    // Re-fetch page access token with new user token
    const pageRes = await graphGet(`/${creds.pageId}`, {
      fields: "access_token",
      access_token: data.access_token,
    });

    let newPageToken = creds.pageAccessToken;
    if (pageRes.ok) {
      const pageData = await pageRes.json() as { access_token?: string };
      if (pageData.access_token) newPageToken = pageData.access_token;
    }

    const updatedCreds = encrypt(JSON.stringify({
      ...creds,
      userAccessToken: data.access_token,
      pageAccessToken: newPageToken,
    }));

    return prisma.account.update({
      where: { id: account.id },
      data: { credentials: updatedCreds, expiresAt: newExpiresAt },
    });
  },

  async createPost(
    account: Account,
    content: { text: string; mediaUrls: string[] }
  ): Promise<PostResult> {
    const { pageAccessToken, pageId } = getCredentials(account);

    const publicBase = process.env.PUBLIC_API_URL ?? "";
    const resolvedUrls = content.mediaUrls.map(u =>
      u.startsWith("http") ? u : `${publicBase}${u}`
    );
    const isVideo = (u: string) => /\.(mp4|mov|quicktime)$/i.test(u);
    const images = resolvedUrls.filter(u => !isVideo(u));
    const video = resolvedUrls.find(isVideo);

    let postId: string;

    if (video) {
      // Video post
      const res = await graphPost(`/${pageId}/videos`, {
        file_url: video,
        description: content.text,
        access_token: pageAccessToken,
      });
      if (!res.ok) throw new Error(`Facebook video post failed: ${await res.text()}`);
      const data = await res.json() as { id: string };
      postId = data.id;
    } else if (images.length === 1) {
      // Buffer upload avoids Facebook's crawler (rejects WebP, GIF, and Supabase CDN URLs)
      postId = await uploadPhotoBuffer(pageId, pageAccessToken, images[0], null, content.text);
    } else if (images.length > 1) {
      // Multi-photo post via staged upload
      const photoIds: string[] = [];
      for (const url of images) {
        const id = await uploadPhotoBuffer(pageId, pageAccessToken, url, "false", null);
        photoIds.push(id);
      }
      const params: Record<string, string> = {
        message: content.text,
        access_token: pageAccessToken,
      };
      photoIds.forEach((id, i) => { params[`attached_media[${i}]`] = JSON.stringify({ media_fbid: id }); });
      const res = await graphPost(`/${pageId}/feed`, params);
      if (!res.ok) throw new Error(`Facebook multi-photo post failed: ${await res.text()}`);
      const data = await res.json() as { id: string };
      postId = data.id;
    } else {
      // Text-only post
      const res = await graphPost(`/${pageId}/feed`, {
        message: content.text,
        access_token: pageAccessToken,
      });
      if (!res.ok) throw new Error(`Facebook text post failed: ${await res.text()}`);
      const data = await res.json() as { id: string };
      postId = data.id;
    }

    return {
      platformPostId: postId,
      replyContext: { postId, pageId, pageAccessToken },
    };
  },

  async createComment(
    _account: Account,
    replyContext: unknown,
    comment: string,
  ): Promise<CommentResult> {
    const { postId, pageAccessToken } = replyContext as { postId: string; pageId: string; pageAccessToken: string };
    const res = await graphPost(`/${postId}/comments`, {
      message: comment,
      access_token: pageAccessToken,
    });
    if (!res.ok) throw new Error(`Facebook comment failed: ${await res.text()}`);
    const data = await res.json() as { id: string };
    return { platformCommentId: data.id };
  },

  async getAnalytics(account: Account, platformPostId: string): Promise<AnalyticsResult> {
    const { pageAccessToken } = getCredentials(account);

    const [reactionsRes, postRes, insightsRes] = await Promise.all([
      fetch(
        `${GRAPH}/${platformPostId}/reactions?summary=true&access_token=${pageAccessToken}`,
      ).then((r) => r.json()) as Promise<{ summary?: { total_count?: number } }>,
      fetch(
        `${GRAPH}/${platformPostId}?fields=comments.summary(true)&access_token=${pageAccessToken}`,
      ).then((r) => r.json()) as Promise<{ comments?: { summary?: { total_count?: number } } }>,
      fetch(
        `${GRAPH}/${platformPostId}/insights?metric=post_impressions_unique&access_token=${pageAccessToken}`,
      ).then((r) => r.json()).catch(() => null) as Promise<{ data?: Array<{ values?: Array<{ value?: number }> }> } | null>,
    ]);

    const rawViews = insightsRes?.data?.[0]?.values?.[0]?.value;

    return {
      likes:   reactionsRes.summary?.total_count ?? 0,
      replies: postRes.comments?.summary?.total_count ?? 0,
      views:   typeof rawViews === "number" ? rawViews : undefined,
      fetchedAt: new Date().toISOString(),
    };
  },
};
