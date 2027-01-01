import type { Account } from "@prisma/client";
import { decrypt, encrypt } from "../lib/encryption.js";
import type { AnalyticsResult, CommentResult, PlatformAdapter, PostResult } from "./types.js";
import { prisma } from "../lib/prisma.js";
import { ensureSupportedImageUrl, cleanupConvertedLater } from "../lib/mediaFormat.js";
import type { StorageAdapter } from "../lib/storage.js";
import { isDeadTokenError } from "../lib/tokenRevocation.js";

const API = "https://graph.instagram.com/v27.0";

let storageAdapter: StorageAdapter | null = null;
export function setInstagramStorage(s: StorageAdapter): void { storageAdapter = s; }

export interface InstagramCredentials {
  accessToken: string;
  userId: string;
  // The id webhook payloads (entry[].id) carry -- different from userId
  // (which is /me's app-scoped "id", used for Graph API calls). Absent on
  // accounts connected before this field existed.
  webhookUserId?: string;
  expiresAt?: string;
  shortLivedFallback?: boolean; // true when long-lived exchange failed; token can't be refreshed
}

export function getCredentials(account: Account): InstagramCredentials {
  return JSON.parse(decrypt(account.credentials)) as InstagramCredentials;
}

// Throws the raw error object (code, error_subcode, message — not just the message text)
// so isDeadTokenError() can see "code":190 etc. Every other adapter's generic API-call
// error already does this (e.g. facebook.ts throws raw res.text()); this one used to
// extract only .message, silently losing the code and making the reconnect-email path
// unreachable for any dead-token failure surfacing through a normal post/get call.
function apiError(json: { error?: unknown }, status: number): Error {
  return new Error(json.error ? JSON.stringify(json.error) : `Instagram API error: ${status}`);
}

async function apiGet<T>(path: string, token: string, params: Record<string, string> = {}): Promise<T> {
  const url = new URL(`${API}${path}`);
  url.searchParams.set("access_token", token);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url.toString());
  const json = await res.json() as T & { error?: unknown };
  if (!res.ok) throw apiError(json, res.status);
  return json;
}

async function apiPost<T>(path: string, token: string, body: Record<string, string>): Promise<T> {
  const url = new URL(`${API}${path}`);
  url.searchParams.set("access_token", token);
  for (const [k, v] of Object.entries(body)) url.searchParams.set(k, v);
  const res = await fetch(url.toString(), { method: "POST" });
  const json = await res.json() as T & { error?: unknown };
  if (!res.ok) throw apiError(json, res.status);
  return json;
}

async function refreshIfNeeded(account: Account): Promise<Account> {
  const creds = getCredentials(account);
  if (!creds.expiresAt) return account;

  // Short-lived fallback tokens can't be refreshed via ig_refresh_token.
  // If expired, fail fast so the job shows a clear error rather than silently using a dead token.
  if (creds.shortLivedFallback) {
    if (new Date(creds.expiresAt).getTime() < Date.now()) {
      throw new Error("Instagram token expired — please reconnect your Instagram account.");
    }
    return account;
  }

  const expiresAt = new Date(creds.expiresAt);
  const sevenDays = 7 * 24 * 60 * 60 * 1000;
  if (expiresAt.getTime() - Date.now() > sevenDays) return account;

  let res: Response;
  try {
    res = await fetch(
      `https://graph.instagram.com/refresh_access_token?` +
      new URLSearchParams({ grant_type: "ig_refresh_token", access_token: creds.accessToken })
    );
  } catch {
    return account; // network error — try again next cron run
  }

  if (!res.ok) {
    const body = await res.text();
    // Only a confirmed dead token is worth throwing — the caller's catch
    // triggers the reconnect warning for it; a transient hiccup just retries later.
    if (isDeadTokenError(body)) throw new Error(`Instagram token refresh failed: ${body} — reconnect required`);
    return account;
  }

  try {
    const data = await res.json() as { access_token: string; expires_in: number };
    const newCreds: InstagramCredentials = {
      ...creds,
      accessToken: data.access_token,
      expiresAt: new Date(Date.now() + (data.expires_in - 86400) * 1000).toISOString(),
    };
    return await prisma.account.update({
      where: { id: account.id },
      data: { credentials: encrypt(JSON.stringify(newCreds)), expiresAt: new Date(newCreds.expiresAt!) },
    });
  } catch {
    return account;
  }
}

// Known IG container error subcodes (Meta's ig-container reference has no
// human-readable error field, just a numeric code under `status`).
const CONTAINER_ERROR_MESSAGES: Record<string, string> = {
  "2207026": "unsupported video format, use H.264/HEVC video with AAC audio",
  "2207009": "image aspect ratio outside Instagram's 4:5 to 1.91:1 range",
  "2207027": "media not ready yet",
  "2207020": "container expired before publishing",
};

// Poll until container is ready — videos need up to 5 min, images ~2s
async function waitForContainer(userId: string, token: string, containerId: string, maxWait = 300_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < maxWait) {
    const res = await apiGet<{ status_code: string; status?: string }>(
      `/${containerId}`, token, { fields: "status_code,status" }
    );
    if (res.status_code === "FINISHED") return;
    if (res.status_code === "ERROR" || res.status_code === "EXPIRED") {
      // On ERROR, `status` is meant to hold a numeric error subcode — but Meta
      // sometimes just duplicates "ERROR"/"EXPIRED" into it with no real detail,
      // a known gap in their API (confirmed independently by Postiz hitting the
      // same thing). Only trust `status` when it's genuinely different.
      const hasRealDetail = res.status && res.status !== res.status_code;
      const detail = hasRealDetail ? (CONTAINER_ERROR_MESSAGES[res.status!] ?? `code ${res.status}`) : null;
      const verb = res.status_code === "EXPIRED" ? "expired" : "processing failed";
      throw new Error(`Instagram media container ${verb}${detail ? ` (${detail})` : ""}`);
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  throw new Error("Instagram media container timed out");
}

// IG subcode 2207032 ("Create media fail, please re-create media") is a known flaky
// infra issue, confirmed by Postiz hitting the same thing — retrying usually works.
function errorSubcode(err: unknown): string | undefined {
  if (!(err instanceof Error)) return undefined;
  try {
    return (JSON.parse(err.message) as { error_subcode?: number }).error_subcode?.toString();
  } catch {
    return undefined;
  }
}

// IG subcode seen when Instagram refuses to create a Trial Reel because the
// account doesn't meet the follower requirement — give a clear reason instead
// of the raw, Instagram-localized error_user_msg (seen in prod as a Chinese blob).
const CREATE_ERROR_MESSAGES: Record<string, string> = {
  "2207081": "Instagram requires 200+ followers on this account to create Trial Reels",
};

async function createMediaContainer(userId: string, token: string, body: Record<string, string>): Promise<{ id: string }> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await apiPost<{ id: string }>(`/${userId}/media`, token, body);
    } catch (err) {
      const subcode = errorSubcode(err);
      if (subcode && CREATE_ERROR_MESSAGES[subcode]) throw new Error(CREATE_ERROR_MESSAGES[subcode]);
      if (subcode !== "2207032" || attempt >= 3) throw err;
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}

// The container ID is not the published media's ID — Instagram hands back a
// different ID from media_publish. When we only know the container published,
// find the real media ID by matching the most recent upload's caption AND
// timestamp — caption alone isn't enough: the worker runs multiple jobs at
// once (see worker.ts concurrency), so two posts to the same account can land
// within the same window. Refuse to guess (and throw instead) when there's
// nothing to match against or nothing matches.
async function findJustPublishedMediaId(userId: string, token: string, expectedCaption: string | undefined): Promise<string | undefined> {
  if (!expectedCaption) return undefined;
  const res = await apiGet<{ data: Array<{ id: string; timestamp: string; caption?: string }> }>(
    `/${userId}/media`, token, { fields: "id,timestamp,caption", limit: "5" }
  );
  const matches = res.data.filter((m) =>
    m.caption === expectedCaption && Date.now() - new Date(m.timestamp).getTime() <= 120_000
  );
  // A duplicated post scheduled near the same time has the same caption too —
  // with more than one match we can't tell which is ours, so don't guess.
  return matches.length === 1 ? matches[0].id : undefined;
}

async function publishContainer(userId: string, token: string, containerId: string, caption: string | undefined): Promise<string> {
  try {
    const res = await apiPost<{ id: string }>(
      `/${userId}/media_publish`, token, { creation_id: containerId }
    );
    return res.id;
  } catch (err) {
    if (errorSubcode(err) !== "2207032") throw err;
    // The publish call can error with 2207032 even though Instagram actually
    // published the container. Trust the container's own status instead of the error.
    for (let attempt = 1; attempt <= 3; attempt++) {
      await new Promise((r) => setTimeout(r, 5000));
      const status = await apiGet<{ status_code: string }>(`/${containerId}`, token, { fields: "status_code" });
      if (status.status_code === "PUBLISHED") {
        const mediaId = await findJustPublishedMediaId(userId, token, caption);
        if (mediaId) return mediaId;
        break;
      }
    }
    throw err;
  }
}

async function getPermalink(mediaId: string, token: string): Promise<string | undefined> {
  try {
    const res = await apiGet<{ permalink?: string }>(`/${mediaId}`, token, { fields: "permalink" });
    return res.permalink;
  } catch {
    return undefined; // non-fatal — the post already succeeded, just no link to show
  }
}

function isVideoUrl(url: string): boolean {
  return /\.(mp4|mov|quicktime)(\?|$)/i.test(url);
}

export const instagramAdapter: PlatformAdapter = {
  name: "instagram",

  async refreshTokenIfNeeded(account) {
    return refreshIfNeeded(account);
  },

  async createPost(account, { text, mediaUrls, altTexts, mediaType, locationId, instagramTrialReel, instagramTrialGraduation, instagramCoverUrl }) {
    const { accessToken, userId } = getCredentials(account);

    const PUBLIC_API_URL = process.env.PUBLIC_API_URL ?? "";
    const convertedUrls: string[] = []; // cleaned up in finally below — these are single-use, untracked by any cleanup cron
    const absoluteUrls = await Promise.all(
      (mediaUrls ?? []).map(async (url) => {
        const abs = url.startsWith("http") ? url : `${PUBLIC_API_URL}${url}`;
        // Instagram fetches image URLs itself and only reliably accepts JPEG/PNG —
        // convert unsupported formats (WEBP/GIF/etc.) before they're sent, videos untouched.
        if (isVideoUrl(abs) || !storageAdapter) return abs;
        const converted = await ensureSupportedImageUrl(abs, storageAdapter);
        if (converted !== abs) convertedUrls.push(converted);
        return converted;
      })
    );

    try {
      return await publishInstagramPost();
    } finally {
      if (storageAdapter) cleanupConvertedLater(convertedUrls, storageAdapter);
    }

    async function publishInstagramPost(): Promise<PostResult> {
    const hasVideo = absoluteUrls.some(isVideoUrl);
    const hasMixed = absoluteUrls.length > 1 && absoluteUrls.some(isVideoUrl) && absoluteUrls.some(u => !isVideoUrl(u));
    const type = mediaType ?? (hasVideo && !hasMixed ? "reel" : "post");

    // ── Story ──────────────────────────────────────────────────────────────
    if (type === "story") {
      if (absoluteUrls.length === 0) throw new Error("Instagram Stories require at least one image.");
      const isStoryVideo = isVideoUrl(absoluteUrls[0]);
      const body: Record<string, string> = isStoryVideo
        ? { media_type: "STORIES", video_url: absoluteUrls[0] }
        : { media_type: "STORIES", image_url: absoluteUrls[0] };
      const { id: containerId } = await createMediaContainer(userId, accessToken, body);
      await waitForContainer(userId, accessToken, containerId);
      const postId = await publishContainer(userId, accessToken, containerId, undefined); // stories carry no caption to match against
      return { platformPostId: postId, replyContext: { postId, userId }, permalink: await getPermalink(postId, accessToken) };
    }

    // ── Reel ───────────────────────────────────────────────────────────────
    if (type === "reel") {
      if (absoluteUrls.length === 0) throw new Error("Instagram Reels require a video file.");
      if (instagramTrialReel && absoluteUrls.length > 1) {
        throw new Error("Instagram Trial Reels can only have one video.");
      }
      const videoUrl = absoluteUrls.find(isVideoUrl) ?? absoluteUrls[0];
      if (instagramTrialReel && !isVideoUrl(videoUrl)) {
        throw new Error("Instagram Trial Reels must be a video.");
      }
      const body: Record<string, string> = {
        media_type: "REELS",
        video_url: videoUrl,
      };
      if (text) body.caption = text;
      if (instagramCoverUrl) {
        const abs = instagramCoverUrl.startsWith("http") ? instagramCoverUrl : `${PUBLIC_API_URL}${instagramCoverUrl}`;
        const absoluteCoverUrl = storageAdapter ? await ensureSupportedImageUrl(abs, storageAdapter) : abs;
        if (absoluteCoverUrl !== abs) convertedUrls.push(absoluteCoverUrl);
        body.cover_url = absoluteCoverUrl;
      }
      if (instagramTrialReel) {
        body.trial_params = JSON.stringify({ graduation_strategy: instagramTrialGraduation ?? "MANUAL" });
      }
      const { id: containerId } = await createMediaContainer(userId, accessToken, body);
      await waitForContainer(userId, accessToken, containerId, 300_000); // 5 min for video processing
      const postId = await publishContainer(userId, accessToken, containerId, text);
      return { platformPostId: postId, replyContext: { postId, userId }, permalink: await getPermalink(postId, accessToken) };
    }

    // ── Regular post (image / carousel / mixed video+image carousel) ──────
    if (absoluteUrls.length === 0) {
      throw new Error("Instagram requires at least one image. Text-only posts are not supported.");
    }

    let containerId: string;

    if (absoluteUrls.length === 1) {
      const isVid = isVideoUrl(absoluteUrls[0]);
      const body: Record<string, string> = isVid
        ? { media_type: "VIDEO", video_url: absoluteUrls[0] }
        : { image_url: absoluteUrls[0] };
      if (text) body.caption = text;
      if (!isVid && altTexts?.[0]) body.accessibility_caption = altTexts[0];
      if (locationId) body.location_id = locationId;
      const res = await createMediaContainer(userId, accessToken, body);
      containerId = res.id;
    } else {
      // Carousel — supports mixed image + video items
      const items = await Promise.all(
        absoluteUrls.map(async (url, i) => {
          const isVid = isVideoUrl(url);
          const body: Record<string, string> = isVid
            ? { media_type: "VIDEO", video_url: url, is_carousel_item: "true" }
            : { image_url: url, is_carousel_item: "true" };
          if (!isVid && altTexts?.[i]) body.accessibility_caption = altTexts[i];
          const res = await createMediaContainer(userId, accessToken, body);
          // Video items in carousels also need processing time
          if (isVid) await waitForContainer(userId, accessToken, res.id, 300_000);
          return res.id;
        })
      );
      const carouselBody: Record<string, string> = {
        media_type: "CAROUSEL",
        children: items.join(","),
      };
      if (text) carouselBody.caption = text;
      if (locationId) carouselBody.location_id = locationId;
      const res = await createMediaContainer(userId, accessToken, carouselBody);
      containerId = res.id;
    }

    await waitForContainer(userId, accessToken, containerId);
    const postId = await publishContainer(userId, accessToken, containerId, text);
    return { platformPostId: postId, replyContext: { postId, userId }, permalink: await getPermalink(postId, accessToken) };
    }
  },

  async createComment(account, replyContext, comment) {
    const { accessToken } = getCredentials(account);
    const { postId } = replyContext as { postId: string; userId: string };
    const res = await apiPost<{ id: string }>(`/${postId}/comments`, accessToken, { message: comment });
    return { platformCommentId: res.id };
  },

  async getAnalytics(account: Account, platformPostId: string): Promise<AnalyticsResult> {
    const { accessToken } = getCredentials(account);

    // Stories don't support likes/comments/saved/shares via Insights — only
    // FEED/REELS do. Check the media's own product type first.
    const media = await apiGet<{ media_product_type?: string }>(
      `/${platformPostId}`,
      accessToken,
      { fields: "media_product_type" },
    );
    const isStory = media.media_product_type === "STORY";

    const get = (data: Array<{ name: string; values?: Array<{ value: number }> }>, name: string): number =>
      data.find((m) => m.name === name)?.values?.[0]?.value ?? 0;

    if (isStory) {
      // Stories: replies + reach only. No likes/comments/saved/shares metric exists.
      const res = await apiGet<{
        data: Array<{ name: string; values?: Array<{ value: number }> }>;
      }>(
        `/${platformPostId}/insights`,
        accessToken,
        { metric: "replies,reach", period: "lifetime" },
      );
      return {
        replies:   get(res.data, "replies"),
        views:     get(res.data, "reach"),
        fetchedAt: new Date().toISOString(),
      };
    }

    // Meta's reach/impressions metrics are broken for Reels since Sep 2024.
    // Fetch basic metrics first; attempt reach separately and swallow the error.
    const res = await apiGet<{
      data: Array<{ name: string; values?: Array<{ value: number }> }>;
    }>(
      `/${platformPostId}/insights`,
      accessToken,
      { metric: "likes,comments,saved,shares", period: "lifetime" },
    );

    let views: number | undefined;
    try {
      const reachRes = await apiGet<{
        data: Array<{ name: string; values?: Array<{ value: number }> }>;
      }>(
        `/${platformPostId}/insights`,
        accessToken,
        { metric: "reach", period: "lifetime" },
      );
      const v = reachRes.data.find((m) => m.name === "reach")?.values?.[0]?.value;
      if (v !== undefined) views = v;
    } catch {
      // Meta API does not support reach for Reels — silently omit
    }

    return {
      likes:     get(res.data, "likes"),
      replies:   get(res.data, "comments"),
      reposts:   get(res.data, "shares"),
      saves:     get(res.data, "saved"),
      views,
      fetchedAt: new Date().toISOString(),
    };
  },
};

// ── Auto-reply (comment -> DM / comment reply) ──────────────────────────────
// Reactive, webhook-driven — not part of PlatformAdapter, which is the
// scheduled-publish job flow. Called from routes/instagramWebhook.ts.

/**
 * Sends a private-reply DM to whoever left a comment. Graph API convention
 * for Instagram's messaging endpoints: nested objects are JSON-encoded as a
 * single query-string value, so this fits apiPost's flat string-map shape
 * without changing it.
 *
 * Meta's own limits: one message per comment, must be sent within 7 days of
 * the comment. https://developers.facebook.com/docs/instagram-platform/private-replies/
 */
export async function sendPrivateReply(
  igUserId: string,
  accessToken: string,
  commentId: string,
  text: string,
): Promise<{ recipientId: string; messageId: string }> {
  const res = await apiPost<{ recipient_id: string; message_id: string }>(
    `/${igUserId}/messages`,
    accessToken,
    {
      recipient: JSON.stringify({ comment_id: commentId }),
      message: JSON.stringify({ text }),
    },
  );
  return { recipientId: res.recipient_id, messageId: res.message_id };
}

/**
 * Public reply to a comment (not a DM). Docs confirm this path only for the
 * older Facebook Login permission set (instagram_basic, instagram_manage_comments),
 * not the instagram_business_* scopes this app requests via Instagram Login.
 * createComment() above already calls POST /{id}/comments successfully on
 * this same graph.instagram.com host with this same token family, so the
 * sibling /{comment-id}/replies edge is the reasonable bet -- but unconfirmed
 * for Instagram Login. Verify with a real comment before relying on it.
 */
export async function replyToComment(
  accessToken: string,
  commentId: string,
  message: string,
): Promise<{ id: string }> {
  return apiPost<{ id: string }>(`/${commentId}/replies`, accessToken, { message });
}

export interface RecentMedia {
  id: string;
  caption?: string;
  mediaType: string; // IMAGE | VIDEO | CAROUSEL_ALBUM | REELS (Graph API's media_type/media_product_type)
  thumbnailUrl?: string;
  permalink?: string;
  timestamp: string;
}

/**
 * Registering a webhook URL in the Meta dashboard is account-agnostic -- it
 * doesn't make any one Instagram account's events start flowing. Each
 * professional account must separately opt in via this call, or its
 * comments never reach the webhook at all, even with everything else set
 * up correctly. https://developers.facebook.com/docs/instagram-platform/webhooks/setup
 */
export async function subscribeToWebhookFields(userId: string, accessToken: string, fields = "comments"): Promise<void> {
  await apiPost<{ success: boolean }>(`/${userId}/subscribed_apps`, accessToken, { subscribed_fields: fields });
}

/** Recent posts for the "scope this rule to one post" picker. */
export async function listRecentMedia(userId: string, accessToken: string, limit = 25): Promise<RecentMedia[]> {
  const res = await apiGet<{ data: Array<{
    id: string; caption?: string; media_type: string; media_product_type?: string;
    thumbnail_url?: string; media_url?: string; permalink?: string; timestamp: string;
  }> }>(`/${userId}/media`, accessToken, {
    fields: "id,caption,media_type,media_product_type,thumbnail_url,media_url,permalink,timestamp",
    limit: String(limit),
  });
  return res.data.map((m) => ({
    id: m.id,
    caption: m.caption,
    mediaType: m.media_product_type === "REELS" ? "REELS" : m.media_type,
    thumbnailUrl: m.thumbnail_url ?? m.media_url,
    permalink: m.permalink,
    timestamp: m.timestamp,
  }));
}
