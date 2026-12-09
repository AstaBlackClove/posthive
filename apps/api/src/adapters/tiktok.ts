/**
 * TikTok adapter — Content Posting API v2
 *
 * Auth: OAuth 2.0 — scopes: user.info.basic video.upload
 * Tokens: access token (~24h) + refresh token (~1 year)
 * Videos only — TikTok Content Posting API does not support text-only or image posts
 * No first comment API — add platform to NO_COMMENT_PLATFORMS
 */

import type { Account } from "@prisma/client";
import { downloadAndStoreAvatar } from "../lib/avatarStore.js";
import { decrypt, encrypt } from "../lib/encryption.js";
import { prisma } from "../lib/prisma.js";
import { getMediaBuffer, type StorageAdapter } from "../lib/storage.js";
import { planTikTokChunks, tikTokChunkRange } from "../lib/tiktokChunks.js";
import type { CommentResult, PlatformAdapter, PostResult } from "./types.js";

const API_BASE = "https://open.tiktokapis.com";

interface TikTokCredentials {
  accessToken: string;
  refreshToken: string;
  openId: string;
  expiresAt: number;
  refreshExpiresAt: number;
}

interface TikTokReplyContext {
  publishId: string;
}

function getCredentials(account: Account): TikTokCredentials {
  return JSON.parse(decrypt(account.credentials)) as TikTokCredentials;
}

async function refreshAccessToken(creds: TikTokCredentials): Promise<TikTokCredentials> {
  const clientKey = process.env.TIKTOK_CLIENT_KEY;
  const clientSecret = process.env.TIKTOK_CLIENT_SECRET;
  if (!clientKey || !clientSecret) throw new Error("TikTok credentials not configured");

  const res = await fetch(`${API_BASE}/v2/oauth/token/`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_key: clientKey,
      client_secret: clientSecret,
      grant_type: "refresh_token",
      refresh_token: creds.refreshToken,
    }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`TikTok token refresh failed: ${text}`);
  const json = JSON.parse(text) as {
    access_token?: string;
    expires_in?: number;
    refresh_token?: string;
    refresh_expires_in?: number;
    open_id?: string;
    error?: string;
    error_description?: string;
  };
  if (json.error) throw new Error(`TikTok token refresh error: ${json.error_description ?? json.error}`);
  if (!json.access_token) throw new Error(`Unexpected refresh response: ${text}`);
  return {
    ...creds,
    accessToken: json.access_token,
    expiresAt: Date.now() + (json.expires_in ?? 86400) * 1000,
    refreshToken: json.refresh_token ?? creds.refreshToken,
    refreshExpiresAt: Date.now() + (json.refresh_expires_in ?? 31536000) * 1000,
    openId: json.open_id ?? creds.openId,
  };
}

let storageAdapter: StorageAdapter | null = null;
export function setTikTokStorage(s: StorageAdapter): void {
  storageAdapter = s;
}

export const tiktokAdapter: PlatformAdapter = {
  name: "tiktok",

  async refreshTokenIfNeeded(account: Account): Promise<Account> {
    account = await healTikTokAvatarIfStale(account);
    const creds = getCredentials(account);
    if (Date.now() < creds.expiresAt - 5 * 60 * 1000) return account;
    console.log(`[tiktok] refreshing token for account ${account.id}`);
    const newCreds = await refreshAccessToken(creds);
    return prisma.account.update({
      where: { id: account.id },
      data: {
        credentials: encrypt(JSON.stringify(newCreds)),
        expiresAt: new Date(newCreds.expiresAt),
      },
    });
  },

  async createPost(
    account: Account,
    content: {
      text: string;
      mediaUrls: string[];
      tiktokTitle?: string;
      tiktokPrivacyLevel?: string;
      tiktokDisableComment?: boolean;
      tiktokDisableDuet?: boolean;
      tiktokDisableStitch?: boolean;
      tiktokBrandedContent?: boolean;
      tiktokYourBrand?: boolean;
    }
  ): Promise<PostResult> {
    if (!storageAdapter) throw new Error("Storage adapter not configured");

    const isVideo = (u: string) => /\.(mp4|mov|quicktime)$/i.test(u);
    const videoUrl = content.mediaUrls.find(u => isVideo(u));
    if (!videoUrl) throw new Error("TikTok requires a video — attach an mp4 or mov file");
    if (!content.tiktokPrivacyLevel)
      throw new Error("TikTok requires a privacy level to be selected before posting");

    const creds = getCredentials(account);
    const token = creds.accessToken;

    const videoBuffer = await getMediaBuffer(storageAdapter, videoUrl);
    const videoSize = videoBuffer.length;
    const { chunkSize, totalChunkCount } = planTikTokChunks(videoSize);
    const caption = (content.tiktokTitle ?? content.text).slice(0, 2200);

    const initRes = await fetch(`${API_BASE}/v2/post/publish/video/init/`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json; charset=UTF-8",
      },
      body: JSON.stringify({
        post_info: {
          title: caption,
          privacy_level: content.tiktokPrivacyLevel,
          disable_duet: content.tiktokDisableDuet ?? true,
          disable_comment: content.tiktokDisableComment ?? true,
          disable_stitch: content.tiktokDisableStitch ?? true,
          video_cover_timestamp_ms: 1000,
          brand_content_toggle: content.tiktokBrandedContent ?? false,
          brand_organic_toggle: content.tiktokYourBrand ?? false,
        },
        source_info: {
          source: "FILE_UPLOAD",
          video_size: videoSize,
          chunk_size: chunkSize,
          total_chunk_count: totalChunkCount,
        },
      }),
    });
    if (!initRes.ok) throw new Error(`TikTok init upload failed: ${await initRes.text()}`);
    const initData = await initRes.json() as {
      data: { publish_id: string; upload_url: string };
      error: { code: string; message: string };
    };
    if (initData.error.code !== "ok") throw new Error(`TikTok init error: ${initData.error.message}`);
    const { publish_id: publishId, upload_url: uploadUrl } = initData.data;

    for (let i = 0; i < totalChunkCount; i++) {
      const { start, end } = tikTokChunkRange(i, chunkSize, totalChunkCount, videoSize);
      const chunk = videoBuffer.subarray(start, end + 1);
      const uploadRes = await fetch(uploadUrl, {
        method: "PUT",
        headers: {
          "Content-Type": "video/mp4",
          "Content-Range": `bytes ${start}-${end}/${videoSize}`,
          "Content-Length": String(chunk.length),
        },
        body: new Uint8Array(chunk),
      });
      if (!uploadRes.ok) throw new Error(`TikTok chunk ${i + 1} upload failed: ${await uploadRes.text()}`);
    }

    return {
      platformPostId: publishId,
      replyContext: { publishId } as TikTokReplyContext,
    };
  },

  async createComment(): Promise<CommentResult> {
    throw new Error("TikTok does not support first comments via API");
  },
};

// downloadAndStoreAvatar falls back to the live TikTok URL on download failure — that URL is
// signed and time-limited (x-expires), so a failed first download leaves the account stuck on
// an avatar that eventually 403s forever. Retry the download on every token-refresh pass until
// it lands on our own storage (cheap no-op once it has — PUBLIC_API_URL prefix check below).
async function healTikTokAvatarIfStale(account: Account): Promise<Account> {
  const apiBase = process.env.PUBLIC_API_URL ?? `http://localhost:${process.env.PORT ?? 3001}`;
  if (!account.avatarUrl || account.avatarUrl.startsWith(apiBase)) return account;
  try {
    const { creatorAvatarUrl } = await fetchTikTokCreatorInfo(account);
    const stored = await downloadAndStoreAvatar(creatorAvatarUrl);
    if (!stored || stored === account.avatarUrl) return account;
    return prisma.account.update({ where: { id: account.id }, data: { avatarUrl: stored } });
  } catch (err) {
    console.warn(`[tiktok] avatar heal failed for account ${account.id}:`, err);
    return account;
  }
}

export interface TikTokCreatorInfo {
  creatorNickname: string;
  creatorAvatarUrl: string;
  privacyLevelOptions: string[];
  commentDisabled: boolean;
  duetDisabled: boolean;
  stitchDisabled: boolean;
  maxVideoPostDurationSec: number;
}

export async function fetchTikTokCreatorInfo(account: Account): Promise<TikTokCreatorInfo> {
  const creds = getCredentials(account);
  const res = await fetch(`${API_BASE}/v2/post/publish/creator_info/query/`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${creds.accessToken}`,
      "Content-Type": "application/json; charset=UTF-8",
    },
  });
  const json = await res.json() as {
    data: {
      creator_nickname: string;
      creator_avatar_url: string;
      privacy_level_options: string[];
      comment_disabled: boolean;
      duet_disabled: boolean;
      stitch_disabled: boolean;
      max_video_post_duration_sec: number;
    };
    error: { code: string; message: string };
  };
  if (json.error.code !== "ok") throw new Error(`TikTok creator_info error: ${json.error.message}`);
  return {
    creatorNickname: json.data.creator_nickname,
    creatorAvatarUrl: json.data.creator_avatar_url,
    privacyLevelOptions: json.data.privacy_level_options,
    commentDisabled: json.data.comment_disabled,
    duetDisabled: json.data.duet_disabled,
    stitchDisabled: json.data.stitch_disabled,
    maxVideoPostDurationSec: json.data.max_video_post_duration_sec,
  };
}

export function encryptTikTokCredentials(
  accessToken: string,
  refreshToken: string,
  openId: string,
  expiresIn: number,
  refreshExpiresIn: number
): string {
  const creds: TikTokCredentials = {
    accessToken,
    refreshToken,
    openId,
    expiresAt: Date.now() + expiresIn * 1000,
    refreshExpiresAt: Date.now() + refreshExpiresIn * 1000,
  };
  return encrypt(JSON.stringify(creds));
}
