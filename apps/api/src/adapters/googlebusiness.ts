/**
 * Google Business Profile adapter — Google Business Profile API v4
 *
 * Auth: Google OAuth 2.0 — scope: https://www.googleapis.com/auth/business.manage
 * Tokens: access (1h) + refresh (long-lived), stored encrypted.
 *
 * NOTE: This adapter requires Google Business Profile API access approval.
 * Apply at: support.google.com/business/contact/api_default
 * The API is gated — you must be approved before any API calls will succeed.
 *
 * Posting: POST /v4/{locationName}/localPosts
 *   - Text posts (STANDARD type), up to 1500 chars
 *   - Optional single image via sourceUrl (must be publicly accessible)
 *   - No video, no carousel, no comments API
 *
 * Credentials structure:
 *   { accessToken, refreshToken, locationName, displayName, expiresAt }
 *   locationName format: "accounts/{accountId}/locations/{locationId}"
 */

import type { Account } from "@prisma/client";
import { decrypt, encrypt } from "../lib/encryption.js";
import { prisma } from "../lib/prisma.js";
import type { CommentResult, PlatformAdapter, PostResult } from "./types.js";

const GBP_BASE = "https://mybusiness.googleapis.com/v4";
const ACCOUNTS_BASE = "https://mybusinessaccountmanagement.googleapis.com/v1";
const LOCATIONS_BASE = "https://mybusinessbusinessinformation.googleapis.com/v1";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

interface GBPCredentials {
  accessToken: string;
  refreshToken: string;
  locationName: string;  // "accounts/{id}/locations/{id}"
  displayName: string;
  expiresAt: number;     // epoch ms
}

function getCredentials(account: Account): GBPCredentials {
  return JSON.parse(decrypt(account.credentials)) as GBPCredentials;
}

function isVideo(url: string): boolean {
  return /\.(mp4|mov|avi|webm|mkv)(\?|$)/i.test(url);
}

export async function refreshGBPToken(refreshToken: string): Promise<{ accessToken: string; expiresAt: number }> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLEBUSINESS_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLEBUSINESS_CLIENT_SECRET ?? "",
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) throw new Error(`GBP token refresh failed: ${await res.text()}`);
  const data = await res.json() as { access_token: string; expires_in: number };
  return {
    accessToken: data.access_token,
    expiresAt: Date.now() + (data.expires_in - 60) * 1000,
  };
}

/** Follow nextPageToken so that no account or location is cut off after the first page. */
async function listAllPages<T>(url: string, key: string, accessToken: string): Promise<T[]> {
  const items: T[] = [];
  let pageToken: string | undefined;
  do {
    const pageUrl = new URL(url);
    if (pageToken) pageUrl.searchParams.set("pageToken", pageToken);
    const res = await fetch(pageUrl, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!res.ok) throw new Error(await res.text());
    const data = await res.json() as Record<string, unknown>;
    items.push(...((data[key] as T[] | undefined) ?? []));
    pageToken = data.nextPageToken as string | undefined;
  } while (pageToken);
  return items;
}

/** Fetch every location of every Business Profile account the user can access. */
export async function listGBPLocations(
  accessToken: string
): Promise<{ locationName: string; displayName: string }[]> {
  const accounts = await listAllPages<{ name: string }>(`${ACCOUNTS_BASE}/accounts`, "accounts", accessToken)
    .catch((err: Error) => { throw new Error(`GBP list accounts failed: ${err.message}`); });
  if (accounts.length === 0) throw new Error("No Google Business Profile accounts found");

  // Keyed by location resource name: the same location can show up under several accounts.
  const locations = new Map<string, { locationName: string; displayName: string }>();
  for (const account of accounts) {
    let found: { name: string; title?: string }[];
    try {
      found = await listAllPages(
        `${LOCATIONS_BASE}/${account.name}/locations?readMask=name,title&pageSize=100`,
        "locations",
        accessToken
      );
    } catch (err) {
      console.warn(`[googlebusiness] list locations failed for ${account.name}:`, err);
      continue;
    }
    for (const loc of found) {
      if (locations.has(loc.name)) continue;
      locations.set(loc.name, {
        locationName: `${account.name}/${loc.name}`,
        displayName: loc.title ?? loc.name,
      });
    }
  }

  if (locations.size === 0) throw new Error("No Business Profile locations found — verify your profile first");
  return [...locations.values()];
}

/** Best-effort fetch of the location's profile photo. Returns null on any failure or if none is set. */
export async function getGBPProfilePhoto(accessToken: string, locationName: string): Promise<string | null> {
  try {
    // shortcut: confirmed live that media only resolves on the legacy v4 API with the full
    // "accounts/{id}/locations/{id}" path — the v1 Business Information API's media endpoint
    // 404s even though it's what Postiz's gmb.provider.ts uses, likely stale against current API.
    const res = await fetch(`${GBP_BASE}/${locationName}/media`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return null;
    const data = await res.json() as { mediaItems?: { googleUrl?: string; mediaFormat?: string; locationAssociation?: { category?: string } }[] };
    const items = data.mediaItems ?? [];
    const profile = items.find((m) => m.mediaFormat === "PHOTO" && m.locationAssociation?.category === "PROFILE");
    return profile?.googleUrl ?? items[0]?.googleUrl ?? null;
  } catch {
    return null;
  }
}

export const googleBusinessAdapter: PlatformAdapter = {
  name: "googlebusiness",

  async refreshTokenIfNeeded(account: Account): Promise<Account> {
    const creds = getCredentials(account);
    if (Date.now() < creds.expiresAt - 60_000) return account;

    const { accessToken, expiresAt } = await refreshGBPToken(creds.refreshToken);
    const updated: GBPCredentials = { ...creds, accessToken, expiresAt };
    const credentials = encrypt(JSON.stringify(updated));
    return prisma.account.update({
      where: { id: account.id },
      data: { credentials, expiresAt: new Date(expiresAt) },
    });
  },

  async createPost(account, content): Promise<PostResult> {
    const { accessToken, locationName } = getCredentials(account);

    const body: Record<string, unknown> = {
      languageCode: "en",
      summary: content.text,
      topicType: "STANDARD",
    };

    const imageUrl = content.mediaUrls.find((u) => !isVideo(u));
    if (imageUrl) {
      const PUBLIC_API_URL = process.env.PUBLIC_API_URL ?? "";
      const absUrl = imageUrl.startsWith("http") ? imageUrl : `${PUBLIC_API_URL}${imageUrl}`;
      body.media = [{ mediaFormat: "PHOTO", sourceUrl: absUrl }];
    }

    const res = await fetch(`${GBP_BASE}/${locationName}/localPosts`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`GBP createPost failed: ${await res.text()}`);
    const data = await res.json() as { name: string };
    return { platformPostId: data.name, replyContext: null };
  },

  async createComment(): Promise<CommentResult> {
    // GBP local posts have no comment API
    return { platformCommentId: null };
  },
};
