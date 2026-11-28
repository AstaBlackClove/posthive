import type { Account } from "@prisma/client";
import { google } from "googleapis";
import { decrypt, encrypt } from "../lib/encryption.js";
import type { PlatformAdapter } from "./types.js";
import { prisma } from "../lib/prisma.js";
import { isSsrfBlocked } from "../lib/ssrf.js";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const UPLOAD_URL = "https://www.googleapis.com/upload/youtube/v3/videos";
const API_URL = "https://www.googleapis.com/youtube/v3";

const CLIENT_ID = process.env.YOUTUBE_CLIENT_ID!;
const CLIENT_SECRET = process.env.YOUTUBE_CLIENT_SECRET!;

interface YouTubeCredentials {
  accessToken: string;
  refreshToken: string;
  channelId: string;
  expiresAt: string; // ISO — access token expiry, ~1h
}

function getCredentials(account: Account): YouTubeCredentials {
  return JSON.parse(decrypt(account.credentials)) as YouTubeCredentials;
}

function isVideoUrl(url: string): boolean {
  return /\.(mp4|mov|quicktime|webm|m4v)(\?|$)/i.test(url);
}

// Shorts only accept a custom thumbnail once processing has finished — polling is the only
// way to know that, there's no webhook. Gives up after ~1 minute; the post itself already
// succeeded either way, a thumbnail is a nice-to-have on top of it.
async function waitForVideoProcessed(yt: ReturnType<typeof google.youtube>, videoId: string): Promise<boolean> {
  const MAX_ATTEMPTS = 12;
  const DELAY_MS = 5_000;
  for (let i = 0; i < MAX_ATTEMPTS; i++) {
    const res = await yt.videos.list({ part: ["processingDetails"], id: [videoId] });
    const status = res.data.items?.[0]?.processingDetails?.processingStatus;
    if (status === "succeeded") return true;
    // "processing" (or no status yet) means keep waiting; any other defined status
    // ("failed" confirmed, possibly others undocumented) means it's not going to
    // succeed — stop early instead of burning the full ~1 minute on every one of them.
    if (status && status !== "processing") return false;
    await new Promise((resolve) => setTimeout(resolve, DELAY_MS));
  }
  return false;
}

// Title = first line of the post text, description = the rest.
// YouTube titles are capped at 100 chars; truncate safely rather than reject.
function splitTitleDescription(text: string, asShort: boolean): { title: string; description: string } {
  const trimmed = text.trim();
  const newlineIdx = trimmed.indexOf("\n");
  const firstLine = newlineIdx === -1 ? trimmed : trimmed.slice(0, newlineIdx);
  const rest = newlineIdx === -1 ? "" : trimmed.slice(newlineIdx + 1).trim();
  const title = (firstLine || "Untitled").slice(0, 100);

  // YouTube classifies Shorts by the video file itself — vertical (9:16) and ≤60s
  // is the reliable threshold (the 3-min Shorts shelf expansion in 2024 is looser
  // and not guaranteed across all surfaces). #Shorts in the description is only a
  // supplementary signal on top of that — it does nothing for a video that doesn't
  // already qualify by aspect ratio/duration. Only added
  // when the user explicitly chose "Short" (not for regular video uploads).
  let description = rest;
  if (asShort && !/#shorts\b/i.test(description)) {
    description = description ? `${description}\n\n#Shorts` : "#Shorts";
  }

  return { title, description: description.slice(0, 5000) };
}

async function refreshIfNeeded(account: Account): Promise<Account> {
  const creds = getCredentials(account);
  const expiresAt = new Date(creds.expiresAt);
  const fiveMinutes = 5 * 60 * 1000;
  if (expiresAt.getTime() - Date.now() > fiveMinutes) return account;

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      refresh_token: creds.refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    console.error("[youtube] token refresh failed:", body);
    throw new Error(`YouTube token refresh failed — please reconnect your YouTube account. (${res.status})`);
  }
  const data = await res.json() as { access_token: string; expires_in: number };
  const newCreds: YouTubeCredentials = {
    ...creds,
    accessToken: data.access_token,
    expiresAt: new Date(Date.now() + (data.expires_in - 60) * 1000).toISOString(),
  };
  return prisma.account.update({
    where: { id: account.id },
    data: {
      credentials: encrypt(JSON.stringify(newCreds)),
      expiresAt: new Date(newCreds.expiresAt),
    },
  });
}

export const youtubeAdapter: PlatformAdapter = {
  name: "youtube",

  async refreshTokenIfNeeded(account) {
    return refreshIfNeeded(account);
  },

  async createPost(account, { text, mediaUrls, youtubeType, youtubeVideoUrl, youtubeThumbnailUrl, youtubeVisibility, youtubeTags, youtubeMadeForKids, youtubePaidPromotion }) {
    const { accessToken } = getCredentials(account);

    const PUBLIC_API_URL = process.env.PUBLIC_API_URL ?? "";
    let videoUrl: string | undefined;
    if (youtubeVideoUrl) {
      // External URL pasted by user — use directly, no extension check needed
      videoUrl = youtubeVideoUrl.startsWith("http") ? youtubeVideoUrl : `${PUBLIC_API_URL}${youtubeVideoUrl}`;
    } else {
      const absoluteUrls = (mediaUrls ?? []).map((url) =>
        url.startsWith("http") ? url : `${PUBLIC_API_URL}${url}`
      );
      videoUrl = absoluteUrls.find(isVideoUrl);
    }
    if (!videoUrl) throw new Error("YouTube requires a video file to upload.");

    const asShort = youtubeType !== "video"; // defaults to Short unless explicitly "video"
    const { title, description } = splitTitleDescription(text, asShort);

    if (isSsrfBlocked(videoUrl)) throw new Error("YouTube video URL points to a private network address.");
    const videoRes = await fetch(videoUrl);
    if (!videoRes.ok || !videoRes.body) {
      throw new Error(`Failed to fetch video for upload: ${videoRes.status}`);
    }
    const contentType = videoRes.headers.get("content-type") ?? "video/mp4";
    const contentLengthHeader = videoRes.headers.get("content-length");

    // Stream the bytes straight through to Google instead of buffering the whole
    // file in memory — our own /upload route already caps videos at 100MB, but
    // streaming keeps peak memory flat regardless, and matters more once multiple
    // posts upload concurrently.
    let uploadBody: BodyInit;
    let contentLength: string;
    if (contentLengthHeader) {
      contentLength = contentLengthHeader;
      uploadBody = videoRes.body;
    } else {
      // Storage didn't report a size (e.g. chunked transfer) — fall back to buffering
      // so we can still tell Google the exact length the resumable protocol requires.
      const videoBuffer = Buffer.from(await videoRes.arrayBuffer());
      contentLength = String(videoBuffer.byteLength);
      uploadBody = videoBuffer;
    }

    const metadata = {
      snippet: {
        title,
        description,
        ...(youtubeTags && youtubeTags.length > 0 ? { tags: youtubeTags } : {}),
      },
      status: {
        privacyStatus: youtubeVisibility ?? "public",
        selfDeclaredMadeForKids: youtubeMadeForKids ?? false,
        paidProductPlacementDetails: { hasPaidProductPlacement: youtubePaidPromotion ?? false },
      },
    };

    // Step 1 — initiate resumable upload session
    const initRes = await fetch(`${UPLOAD_URL}?uploadType=resumable&part=snippet,status`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": contentType,
        "X-Upload-Content-Length": contentLength,
      },
      body: JSON.stringify(metadata),
    });
    if (!initRes.ok) {
      throw new Error(`YouTube upload init failed: ${initRes.status} ${await initRes.text()}`);
    }
    const uploadSessionUrl = initRes.headers.get("location");
    if (!uploadSessionUrl) throw new Error("YouTube did not return a resumable upload session URL.");

    // Step 2 — upload the video bytes
    const uploadRes = await fetch(uploadSessionUrl, {
      method: "PUT",
      headers: { "Content-Type": contentType, "Content-Length": contentLength },
      body: uploadBody,
      // Required by undici/Node fetch when streaming a ReadableStream as the request body
      ...(uploadBody instanceof ReadableStream ? { duplex: "half" } : {}),
    } as RequestInit);
    if (!uploadRes.ok) {
      throw new Error(`YouTube video upload failed: ${uploadRes.status} ${await uploadRes.text()}`);
    }
    const video = await uploadRes.json() as { id: string };

    // Set custom thumbnail if provided — requires phone-verified channel.
    // Shorts are supported too, but only once the video has finished processing
    // (Google: calling thumbnails.set before that may silently not apply it).
    if (youtubeThumbnailUrl) {
      try {
        const auth = new google.auth.OAuth2(CLIENT_ID, CLIENT_SECRET);
        auth.setCredentials({ access_token: accessToken });
        const yt = google.youtube({ version: "v3", auth });

        if (asShort) {
          const processed = await waitForVideoProcessed(yt, video.id);
          if (!processed) {
            throw new Error(`Short ${video.id} didn't finish processing in time — skipping thumbnail`);
          }
        }

        const PUBLIC_API_URL2 = process.env.PUBLIC_API_URL ?? "";
        const thumbUrl = youtubeThumbnailUrl.startsWith("http")
          ? youtubeThumbnailUrl
          : `${PUBLIC_API_URL2}${youtubeThumbnailUrl}`;

        if (isSsrfBlocked(thumbUrl)) throw new Error("Thumbnail URL points to a private network address.");
        console.log(`[youtube] fetching thumbnail from ${thumbUrl}`);
        const thumbRes = await fetch(thumbUrl);
        const contentType = thumbRes.headers.get("content-type") ?? "unknown";
        const contentLength = thumbRes.headers.get("content-length") ?? "unknown";
        console.log(`[youtube] thumbnail fetch status=${thumbRes.status} content-type=${contentType} content-length=${contentLength}`);
        if (!thumbRes.ok || !thumbRes.body) {
          console.warn(`[youtube] failed to fetch thumbnail from ${thumbUrl}: ${thumbRes.status}`);
        } else {
          // Pass the response body as a Node.js readable stream
          const { Readable } = await import("node:stream");
          const stream = Readable.fromWeb(thumbRes.body as import("node:stream/web").ReadableStream);

          const thumbSetRes = await yt.thumbnails.set({
            videoId: video.id,
            media: { mimeType: contentType.split(";")[0].trim(), body: stream },
          });
          console.log(`[youtube] thumbnail set for video ${video.id} — API status=${thumbSetRes.status} kind=${(thumbSetRes.data as { kind?: string }).kind ?? "n/a"}`);
        }
      } catch (err: unknown) {
        // Non-fatal — video is already live
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`[youtube] thumbnail set failed (non-fatal): ${msg}`);
      }
    }

    return { platformPostId: video.id, replyContext: { videoId: video.id } };
  },

  async createComment(account, replyContext, comment) {
    const { accessToken } = getCredentials(account);
    const { videoId } = replyContext as { videoId: string };

    const res = await fetch(`${API_URL}/commentThreads?part=snippet`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        snippet: {
          videoId,
          topLevelComment: { snippet: { textOriginal: comment } },
        },
      }),
    });
    if (!res.ok) throw new Error(`YouTube comment failed: ${res.status} ${await res.text()}`);
    const data = await res.json() as { id: string };
    return { platformCommentId: data.id };
  },

  async getAnalytics(account, platformPostId) {
    const refreshed = await refreshIfNeeded(account);
    const { accessToken } = getCredentials(refreshed);

    const res = await fetch(`${API_URL}/videos?part=statistics&id=${platformPostId}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) throw new Error(`YouTube analytics failed: ${res.status} ${await res.text()}`);
    const data = await res.json() as { items: Array<{ statistics: Record<string, string> }> };
    const stats = data.items[0]?.statistics;
    if (!stats) throw new Error(`YouTube video not found: ${platformPostId}`);

    return {
      likes:     Number(stats.likeCount ?? 0),
      replies:   Number(stats.commentCount ?? 0),
      views:     Number(stats.viewCount ?? 0),
      fetchedAt: new Date().toISOString(),
    };
  },
};
