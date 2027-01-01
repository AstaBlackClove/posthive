import { randomBytes, createHash } from "crypto";
import type { FastifyInstance } from "fastify";
import { TwitterApi } from "twitter-api-v2";
import { encrypt, decrypt } from "../lib/encryption.js";
import { prisma } from "../lib/prisma.js";
import { getPlan } from "../lib/plans.js";
import { enforcePlan } from "../lib/enforcePlan.js";
import { sendWelcomeEmail } from "../lib/mailer.js";
import { withAuth, getUser, getWorkspaceId, requireAdminRole, setAuthCookies } from "../lib/auth/withAuth.js";
import { createLocalTokens } from "../lib/auth/localAuth.js";
import { isSignupAllowed, SIGNUPS_DISABLED_MESSAGE } from "../lib/auth/signupPolicy.js";
import { getDiscordChannels, encryptDiscordCredentials } from "../adapters/discord.js";
import { tumblrRequestTokenAuth, tumblrAccessTokenAuth, tumblrApiAuthHeader, encryptTumblrCredentials } from "../adapters/tumblr.js";
import { downloadAndStoreAvatar } from "../lib/avatarStore.js";
import { getGBPProfilePhoto, listGBPLocations } from "../adapters/googlebusiness.js";
import { encryptTikTokCredentials } from "../adapters/tiktok.js";
import { isSsrfBlocked } from "../lib/ssrf.js";
import { subscribeToWebhookFields } from "../adapters/instagram.js";

async function getUserWorkspaceId(userId: string): Promise<string | null> {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      activeWorkspaceId: true,
      workspaceMembers: { select: { workspaceId: true }, take: 1, orderBy: { joinedAt: "asc" } },
    },
  });
  return u?.activeWorkspaceId ?? u?.workspaceMembers?.[0]?.workspaceId ?? null;
}

const APP_ID = process.env.THREADS_APP_ID!;
const APP_SECRET = process.env.THREADS_APP_SECRET!;
const REDIRECT_URI = process.env.THREADS_REDIRECT_URI!;
const WEB_URL = process.env.WEB_URL ?? "http://localhost:3000";

const IG_APP_ID = process.env.INSTAGRAM_APP_ID?.trim() ?? "";
const IG_APP_SECRET = process.env.INSTAGRAM_APP_SECRET?.trim() ?? "";
const IG_REDIRECT_URI = process.env.INSTAGRAM_REDIRECT_URI!;

const LI_CLIENT_ID = process.env.LINKEDIN_CLIENT_ID!;
const LI_CLIENT_SECRET = process.env.LINKEDIN_CLIENT_SECRET!;
const LI_REDIRECT_URI = process.env.LINKEDIN_REDIRECT_URI!;

const MASTO_REDIRECT_URI = process.env.MASTODON_REDIRECT_URI!;
const MASTODON_SCOPES = "read:accounts write:statuses write:media";

const PF_REDIRECT_URI = process.env.PIXELFED_REDIRECT_URI!;
const PIXELFED_SCOPES = "read write";

// Pixelfed dynamic client credentials are stored encrypted on OAuthState (DB), not in memory —
// an in-memory Map doesn't survive a Railway restart/redeploy between initiate and callback.


const YT_CLIENT_ID = process.env.YOUTUBE_CLIENT_ID!;
const YT_CLIENT_SECRET = process.env.YOUTUBE_CLIENT_SECRET!;
const YT_REDIRECT_URI = process.env.YOUTUBE_REDIRECT_URI!;

const FB_APP_ID = process.env.FACEBOOK_APP_ID!;
const FB_APP_SECRET = process.env.FACEBOOK_APP_SECRET!;
const FB_REDIRECT_URI = process.env.FACEBOOK_REDIRECT_URI!;
const FB_SCOPES = "pages_manage_posts,pages_show_list,pages_read_engagement,pages_manage_engagement,pages_read_user_content,business_management";

const X_API_KEY     = process.env.X_API_KEY!;
const X_API_SECRET  = process.env.X_API_SECRET!;
const X_CALLBACK_URL = process.env.X_CALLBACK_URL!;

const PIN_CLIENT_ID     = process.env.PINTEREST_CLIENT_ID!;
const PIN_CLIENT_SECRET = process.env.PINTEREST_CLIENT_SECRET!;
const PIN_REDIRECT_URI  = process.env.PINTEREST_REDIRECT_URI!;
const PIN_SCOPES        = "boards:read,boards:write,pins:read,pins:write,user_accounts:read";
const YOUTUBE_SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.readonly",
  "https://www.googleapis.com/auth/youtube.force-ssl",
].join(" ");
const TOKEN_URL_GOOGLE = "https://oauth2.googleapis.com/token";

const GB_CLIENT_ID     = process.env.GOOGLEBUSINESS_CLIENT_ID ?? "";
const GB_CLIENT_SECRET = process.env.GOOGLEBUSINESS_CLIENT_SECRET ?? "";
const GB_REDIRECT_URI  = process.env.GOOGLEBUSINESS_REDIRECT_URI ?? "";
const GB_SCOPES        = "https://www.googleapis.com/auth/business.manage";

const SCOPES = ["threads_basic", "threads_content_publish", "threads_manage_replies", "threads_manage_insights"].join(",");

const GOOGLE_SIGNIN_CLIENT_ID     = process.env.GOOGLE_CLIENT_ID ?? "";
const GOOGLE_SIGNIN_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET ?? "";
const GOOGLE_SIGNIN_REDIRECT_URI  = process.env.GOOGLE_REDIRECT_URI ?? "http://localhost:3001/auth/google/callback";

// In-memory store for server-side PKCE verifiers (Supabase mode only).
// Keyed by nonce; TTL 10 min. Single-instance only — use Redis for multi-instance.
const googlePkceStore = new Map<string, { codeVerifier: string; returnTo: string; expiresAt: number }>();

const DC_CLIENT_ID     = process.env.DISCORD_CLIENT_ID!;
const DC_CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET!;
const DC_REDIRECT_URI  = process.env.DISCORD_REDIRECT_URI!;

const TUMBLR_REDIRECT_URI = process.env.TUMBLR_REDIRECT_URI!;

const TK_CLIENT_KEY    = process.env.TIKTOK_CLIENT_KEY!;
const TK_CLIENT_SECRET = process.env.TIKTOK_CLIENT_SECRET!;
const TK_REDIRECT_URI  = process.env.TIKTOK_REDIRECT_URI!;
const TK_SCOPES        = "user.info.basic,video.upload,video.publish";
// bot permissions: VIEW_CHANNEL(1024) + SEND_MESSAGES(2048) + ATTACH_FILES(32768) + READ_MESSAGE_HISTORY(65536) + MANAGE_WEBHOOKS(536870912)
const DC_PERMISSIONS   = "536972288";

// Build a redirect URL safely without double-? issues
function buildRedirect(base: string, params: Record<string, string>): string {
  const url = new URL(base);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return url.toString();
}

// Meta returns user_id as a bare JSON number; 17-digit IDs exceed Number.MAX_SAFE_INTEGER,
// so JSON.parse silently rounds them. Read the digits from the raw body instead.
function rawUserId(body: string): string | undefined {
  return body.match(/"user_id"\s*:\s*"?(\d+)/)?.[1];
}

async function upsertThreadsAccount(userId: string, workspaceId: string | null, displayName: string, credentials: string, avatarUrl: string | null, expiresAt?: Date) {
  const existing = await prisma.account.findFirst({
    where: workspaceId ? { platform: "threads", displayName, workspaceId } : { platform: "threads", displayName, userId },
    select: { id: true },
  });
  return prisma.account.upsert({
    where: { id: existing?.id ?? "new" },
    create: { platform: "threads", displayName, credentials, avatarUrl, expiresAt: expiresAt ?? null, userId, ...(workspaceId ? { workspaceId } : {}) },
    update: { credentials, avatarUrl, expiresAt: expiresAt ?? null },
    select: { id: true, platform: true, displayName: true, avatarUrl: true, createdAt: true },
  });
}

export async function authRoutes(app: FastifyInstance): Promise<void> {

  // Step 1 — redirect to Meta OAuth, embed CSRF nonce in state param
  app.get("/auth/threads", { preHandler: [withAuth] }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const { from } = req.query as Record<string, string>;

    const nonce = randomBytes(32).toString("hex");
    await prisma.oAuthState.create({
      data: { userId, nonce, expiresAt: new Date(Date.now() + 10 * 60 * 1000) },
    });
    const state = Buffer.from(JSON.stringify({ userId, from, nonce })).toString("base64url");

    const url = new URL("https://threads.net/oauth/authorize");
    url.searchParams.set("client_id", APP_ID);
    url.searchParams.set("redirect_uri", REDIRECT_URI);
    url.searchParams.set("scope", SCOPES);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("state", state);

    return reply.redirect(url.toString());
  });

  // Step 2 — Meta redirects back with ?code= and ?state=
  app.get("/auth/threads/callback", async (req, reply) => {
    const { code, state, error, error_description } = req.query as Record<string, string>;

    if (error) {
      return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error: error_description ?? error }));
    }
    if (!code || !state) {
      return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error: "missing_code_or_state" }));
    }

    // Decode and verify CSRF nonce
    let userId: string;
    let from: string | undefined;
    try {
      const decoded = JSON.parse(Buffer.from(state, "base64url").toString()) as { userId: string; from?: string; nonce?: string };
      userId = decoded.userId;
      from = decoded.from === "onboarding" ? "onboarding" : undefined;
      const nonce = decoded.nonce;
      if (!nonce) throw new Error("missing nonce");
      const storedState = await prisma.oAuthState.findUnique({ where: { nonce } });
      if (!storedState || storedState.userId !== userId || storedState.expiresAt < new Date()) {
        return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error: "invalid_or_expired_state" }));
      }
      await prisma.oAuthState.delete({ where: { nonce } });
    } catch {
      return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error: "invalid_state" }));
    }

    const redirectBase = from === "onboarding" ? `${WEB_URL}/onboarding?step=2` : `${WEB_URL}/accounts`;

    // Exchange code for short-lived token
    let shortLivedToken: string;
    let threadsUserId: string;
    try {
      const tokenRes = await fetch("https://graph.threads.net/oauth/access_token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: APP_ID, client_secret: APP_SECRET,
          grant_type: "authorization_code", redirect_uri: REDIRECT_URI, code,
        }),
      });
      const tokenText = await tokenRes.text();
      if (!tokenRes.ok) {
        console.error(`[threads oauth] short-lived token exchange failed (${tokenRes.status}): ${tokenText}`);
        throw new Error(tokenText);
      }
      const tokenData = JSON.parse(tokenText) as { access_token: string; user_id: number };
      shortLivedToken = tokenData.access_token;
      threadsUserId = rawUserId(tokenText) ?? String(tokenData.user_id);
    } catch (err) {
      console.error("[threads oauth] token_exchange_failed:", err);
      return reply.redirect(buildRedirect(redirectBase, { error: "token_exchange_failed" }));
    }

    // Exchange for long-lived token (60 days)
    let longLivedToken: string;
    let expiresAt: Date;
    try {
      const llRes = await fetch(`https://graph.threads.net/access_token?` +
        new URLSearchParams({ grant_type: "th_exchange_token", client_secret: APP_SECRET, access_token: shortLivedToken })
      );
      const llText = await llRes.text();
      if (!llRes.ok) {
        console.error(`[threads oauth] long-lived token exchange failed (${llRes.status}): ${llText}`);
        throw new Error(llText);
      }
      const llData = JSON.parse(llText) as { access_token: string; expires_in: number };
      longLivedToken = llData.access_token;
      expiresAt = new Date(Date.now() + (llData.expires_in - 86400) * 1000);
    } catch (err) {
      console.error("[threads oauth] long_lived_token_exchange_failed:", err);
      return reply.redirect(buildRedirect(redirectBase, { error: "token_exchange_failed" }));
    }

    // Fetch username + avatar
    let displayName = threadsUserId;
    let avatarUrl: string | null = null;
    try {
      const profileRes = await fetch(
        `https://graph.threads.net/v1.0/me?fields=id,username,threads_profile_picture_url&access_token=${longLivedToken}`
      );
      const profile = await profileRes.json() as { id?: string; username?: string; threads_profile_picture_url?: string };
      if (profile.id) threadsUserId = profile.id;
      displayName = profile.username ?? threadsUserId;
      avatarUrl = profile.threads_profile_picture_url ?? null;
    } catch { /* optional */ }

    avatarUrl = await downloadAndStoreAvatar(avatarUrl);
    const credentials = encrypt(JSON.stringify({ accessToken: longLivedToken, userId: threadsUserId }));
    const workspaceId = await getUserWorkspaceId(userId);
    if (workspaceId) {
      const roleBlocked = await requireAdminRole(userId, workspaceId);
      if (roleBlocked) return reply.redirect(buildRedirect(redirectBase, { error: roleBlocked.error }));
    }
    const threadsExisting = await prisma.account.findFirst({
      where: workspaceId ? { platform: "threads", displayName, workspaceId } : { platform: "threads", displayName, userId },
      select: { id: true },
    });
    if (!threadsExisting && workspaceId) {
      const blocked = await enforcePlan(userId, workspaceId, "accounts");
      if (blocked) return reply.redirect(buildRedirect(redirectBase, { error: blocked.error }));
    }
    await upsertThreadsAccount(userId, workspaceId, displayName, credentials, avatarUrl, expiresAt);

    console.log(`[threads oauth] connected @${displayName} → user ${userId}`);
    return reply.redirect(buildRedirect(redirectBase, { connected: "threads" }));
  });

  // ── Instagram OAuth ──────────────────────────────────────────────────────────

  app.get("/auth/instagram", { preHandler: [withAuth] }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const { from } = req.query as Record<string, string>;
    const nonce = randomBytes(32).toString("hex");
    await prisma.oAuthState.create({ data: { userId, nonce, expiresAt: new Date(Date.now() + 10 * 60 * 1000) } });
    const state = Buffer.from(JSON.stringify({ userId, from, nonce })).toString("base64url");
    const url = new URL("https://www.instagram.com/oauth/authorize");
    url.searchParams.set("client_id", IG_APP_ID);
    url.searchParams.set("redirect_uri", IG_REDIRECT_URI);
    // instagram_business_manage_messages: comment-keyword auto-DM. Restricted
    // permission -- works for the app's own admin/tester accounts immediately
    // in Development Mode, but needs Meta App Review (with a screencast) before
    // it works for anyone else. Request it in the Meta dashboard before relying
    // on it outside your own test account.
    url.searchParams.set("scope", "instagram_business_basic,instagram_business_content_publish,instagram_business_manage_insights,instagram_business_manage_comments,instagram_business_manage_messages");
    url.searchParams.set("response_type", "code");
    url.searchParams.set("state", state);
    return reply.redirect(url.toString());
  });

  app.get("/auth/instagram/callback", async (req, reply) => {
    const { code, state, error, error_description } = req.query as Record<string, string>;
    if (error) return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error: error_description ?? error }));
    if (!code || !state) return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error: "missing_code_or_state" }));

    let userId: string;
    let from: string | undefined;
    try {
      const decoded = JSON.parse(Buffer.from(state, "base64url").toString()) as { userId: string; from?: string; nonce?: string };
      userId = decoded.userId;
      from = decoded.from === "onboarding" ? "onboarding" : undefined;
      const nonce = decoded.nonce;
      if (!nonce) throw new Error("missing nonce");
      const storedState = await prisma.oAuthState.findUnique({ where: { nonce } });
      if (!storedState || storedState.userId !== userId || storedState.expiresAt < new Date()) {
        return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error: "invalid_or_expired_state" }));
      }
      await prisma.oAuthState.delete({ where: { nonce } });
    } catch {
      return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error: "invalid_state" }));
    }

    const redirectBase = from === "onboarding" ? `${WEB_URL}/onboarding?step=2` : `${WEB_URL}/accounts`;

    // Exchange code for short-lived token
    let shortToken: string;
    let igUserId: string;
    try {
      const form = new URLSearchParams({
        client_id: IG_APP_ID,
        client_secret: IG_APP_SECRET,
        grant_type: "authorization_code",
        redirect_uri: IG_REDIRECT_URI,
        code,
      });
      const tokenRes = await fetch("https://api.instagram.com/oauth/access_token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form,
      });
      const tokenText = await tokenRes.text();
      if (!tokenRes.ok) {
        // Meta returns this when the user connected a personal Instagram account
        const isPersonalAccount = tokenText.includes("not an Instagram Business") ||
          tokenText.includes("not a business") ||
          tokenText.includes("professional") ||
          tokenText.includes("10140");
        if (isPersonalAccount) {
          return reply.redirect(buildRedirect(redirectBase, { error: "instagram_personal_account" }));
        }
        throw new Error(tokenText);
      }
      const tokenData = JSON.parse(tokenText) as { access_token: string; user_id: number };
      shortToken = tokenData.access_token;
      igUserId = rawUserId(tokenText) ?? String(tokenData.user_id);
    } catch (err) {
      console.error("[instagram oauth] token exchange error:", err);
      return reply.redirect(buildRedirect(redirectBase, { error: "token_exchange_failed" }));
    }

    // Exchange for long-lived token (~60 days).
    // Known Meta bug: graph.instagram.com/access_token returns IGApiException code 100
    // for certain accounts regardless of method. Fall back to short-lived token (1h)
    // so the connection succeeds; posts will fail after expiry and user must reconnect.
    let longToken: string = shortToken;
    let expiresAt: Date = new Date(Date.now() + 55 * 60 * 1000); // 55 min fallback
    let shortLivedFallback = true;
    try {
      const llUrl = `https://graph.instagram.com/access_token?${new URLSearchParams({ grant_type: "ig_exchange_token", client_secret: IG_APP_SECRET, access_token: shortToken.trim() })}`;
      const llRes = await fetch(llUrl);
      const llText = await llRes.text();
      if (llRes.ok) {
        const llData = JSON.parse(llText) as { access_token: string; expires_in: number };
        longToken = llData.access_token;
        expiresAt = new Date(Date.now() + (llData.expires_in - 86400) * 1000);
        shortLivedFallback = false;
        console.log(`[instagram oauth] long-lived token obtained, expires ${expiresAt.toISOString()}`);
      } else {
        // Meta API bug: "Unsupported request - method type: get" for certain accounts.
        // Proceed with short-lived token; user will need to reconnect after ~1h.
        console.warn(`[instagram oauth] long-lived exchange failed (Meta bug), using short-lived token: ${llText.slice(0, 200)}`);
      }
    } catch (err) {
      console.warn("[instagram oauth] long-lived exchange error, using short-lived token:", err);
    }

    // Webhook payloads (entry[].id) carry /me's own "user_id" field -- a
    // different, legacy-format id than both the token-exchange body's
    // user_id and /me's "id" (which are the same app-scoped id, used for
    // Graph API calls and stored as userId below).
    let webhookUserId: string | undefined;

    // Fetch profile. For accounts affected by the Meta bug (shortLivedFallback),
    // this also fails with code 100 — displayName stays as numeric igUserId in that case.
    let displayName = igUserId;
    let avatarUrl: string | null = null;
    try {
      const profileRes = await fetch(
        `https://graph.instagram.com/v27.0/me?fields=id,username,profile_picture_url,user_id&access_token=${longToken}`
      );
      const profileText = await profileRes.text();
      if (!profileRes.ok) {
        console.warn(`[instagram oauth] profile fetch failed (${profileRes.status}): ${profileText.slice(0, 200)}`);
      } else {
        const profile = JSON.parse(profileText) as { id?: string; username?: string; profile_picture_url?: string; user_id?: string };
        if (profile.id) igUserId = profile.id;
        webhookUserId = profile.user_id;
        displayName = profile.username ?? igUserId;
        avatarUrl = profile.profile_picture_url ?? null;
      }
    } catch (err) {
      console.warn("[instagram oauth] profile fetch exception:", err);
    }
    avatarUrl = await downloadAndStoreAvatar(avatarUrl);

    const credentials = encrypt(JSON.stringify({ accessToken: longToken, userId: igUserId, webhookUserId, expiresAt: expiresAt.toISOString(), ...(shortLivedFallback && { shortLivedFallback: true }) }));
    const workspaceId = await getUserWorkspaceId(userId);
    if (workspaceId) {
      const roleBlocked = await requireAdminRole(userId, workspaceId);
      if (roleBlocked) return reply.redirect(buildRedirect(redirectBase, { error: roleBlocked.error }));
    }
    const existing = await prisma.account.findFirst({ where: workspaceId ? { platform: "instagram", displayName, workspaceId } : { platform: "instagram", displayName, userId } });
    if (!existing && workspaceId) {
      const blocked = await enforcePlan(userId, workspaceId, "accounts");
      if (blocked) return reply.redirect(buildRedirect(redirectBase, { error: blocked.error }));
    }
    await prisma.account.upsert({
      where: { id: existing?.id ?? "new" },
      create: { platform: "instagram", displayName, credentials, avatarUrl, expiresAt, userId, ...(workspaceId ? { workspaceId } : {}) },
      update: { credentials, avatarUrl, expiresAt },
    });

    // Best-effort: registering the webhook URL in the Meta dashboard doesn't
    // make any account's events flow -- each one has to opt in separately,
    // or its comments never reach /webhooks/instagram at all. Never block
    // the connect flow on this; the account still works for posting either way.
    try {
      await subscribeToWebhookFields(igUserId, longToken);
      console.log(`[instagram oauth] subscribed @${displayName} to comment webhooks`);
    } catch (err) {
      console.warn(`[instagram oauth] webhook subscription failed for @${displayName} (auto-DM rules won't fire until this succeeds):`, err);
    }

    console.log(`[instagram oauth] connected @${displayName} → user ${userId}`);
    return reply.redirect(buildRedirect(redirectBase, { connected: "instagram" }));
  });

  // ── LinkedIn OAuth ───────────────────────────────────────────────────────────

  app.get("/auth/linkedin", { preHandler: [withAuth] }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const { from } = req.query as Record<string, string>;
    const nonce = randomBytes(32).toString("hex");
    await prisma.oAuthState.create({ data: { userId, nonce, expiresAt: new Date(Date.now() + 10 * 60 * 1000) } });
    const state = Buffer.from(JSON.stringify({ userId, from, nonce })).toString("base64url");
    const url = new URL("https://www.linkedin.com/oauth/v2/authorization");
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", LI_CLIENT_ID);
    url.searchParams.set("redirect_uri", LI_REDIRECT_URI);
    url.searchParams.set("scope", "openid profile email w_member_social");
    url.searchParams.set("state", state);
    return reply.redirect(url.toString());
  });

  app.get("/auth/linkedin/callback", async (req, reply) => {
    const { code, state, error, error_description } = req.query as Record<string, string>;
    if (error) return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error: error_description ?? error }));
    if (!code || !state) return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error: "missing_code_or_state" }));

    let userId: string;
    let from: string | undefined;
    try {
      const decoded = JSON.parse(Buffer.from(state, "base64url").toString()) as { userId: string; from?: string; nonce?: string };
      userId = decoded.userId;
      from = decoded.from === "onboarding" ? "onboarding" : undefined;
      const nonce = decoded.nonce;
      if (!nonce) throw new Error("missing nonce");
      const storedState = await prisma.oAuthState.findUnique({ where: { nonce } });
      if (!storedState || storedState.userId !== userId || storedState.expiresAt < new Date()) {
        return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error: "invalid_or_expired_state" }));
      }
      await prisma.oAuthState.delete({ where: { nonce } });
    } catch {
      return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error: "invalid_state" }));
    }

    const redirectBase = from === "onboarding" ? `${WEB_URL}/onboarding?step=2` : `${WEB_URL}/accounts`;

    // Exchange code for tokens
    let accessToken: string;
    let refreshToken: string;
    let expiresIn: number;
    let refreshExpiresIn: number;
    try {
      const tokenRes = await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code,
          redirect_uri: LI_REDIRECT_URI,
          client_id: LI_CLIENT_ID,
          client_secret: LI_CLIENT_SECRET,
        }),
      });
      if (!tokenRes.ok) throw new Error(await tokenRes.text());
      const tokenData = await tokenRes.json() as {
        access_token: string;
        expires_in: number;
        refresh_token?: string;
        refresh_token_expires_in?: number;
      };
      accessToken = tokenData.access_token;
      refreshToken = tokenData.refresh_token ?? "";
      expiresIn = tokenData.expires_in;
      refreshExpiresIn = tokenData.refresh_token_expires_in ?? 31536000;
    } catch (err) {
      console.error("[linkedin oauth] token exchange error:", err);
      return reply.redirect(buildRedirect(redirectBase, { error: "token_exchange_failed" }));
    }

    // Fetch profile via OpenID userinfo
    let displayName = "linkedin-user";
    let avatarUrl: string | null = null;
    let personUrn = "";
    try {
      const profileRes = await fetch("https://api.linkedin.com/v2/userinfo", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const profile = await profileRes.json() as { sub?: string; name?: string; picture?: string };
      personUrn = `urn:li:person:${profile.sub ?? ""}`;
      displayName = profile.name ?? displayName;
      avatarUrl = profile.picture ?? null;
    } catch { /* optional */ }
    avatarUrl = await downloadAndStoreAvatar(avatarUrl);

    const credentials = encrypt(JSON.stringify({
      accessToken,
      refreshToken,
      personUrn,
      expiresAt: Date.now() + expiresIn * 1000,
      refreshExpiresAt: Date.now() + refreshExpiresIn * 1000,
    }));

    const expiresAt = new Date(Date.now() + expiresIn * 1000);
    const workspaceId = await getUserWorkspaceId(userId);
    if (workspaceId) {
      const roleBlocked = await requireAdminRole(userId, workspaceId);
      if (roleBlocked) return reply.redirect(buildRedirect(redirectBase, { error: roleBlocked.error }));
    }
    const existing = await prisma.account.findFirst({ where: workspaceId ? { platform: "linkedin", displayName, workspaceId } : { platform: "linkedin", displayName, userId } });
    if (!existing && workspaceId) {
      const blocked = await enforcePlan(userId, workspaceId, "accounts");
      if (blocked) return reply.redirect(buildRedirect(redirectBase, { error: blocked.error }));
    }
    await prisma.account.upsert({
      where: { id: existing?.id ?? "new" },
      create: { platform: "linkedin", displayName, credentials, avatarUrl, expiresAt, userId, ...(workspaceId ? { workspaceId } : {}) },
      update: { credentials, avatarUrl, expiresAt },
    });

    console.log(`[linkedin oauth] connected ${displayName} → user ${userId}`);
    return reply.redirect(buildRedirect(redirectBase, { connected: "linkedin" }));
  });

  // Manual token — requires auth cookie
  app.post("/auth/threads/manual", { preHandler: [withAuth] }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const workspaceId = getWorkspaceId(req);
    const roleBlocked = await requireAdminRole(userId, workspaceId);
    if (roleBlocked) return reply.status(403).send(roleBlocked);
    const { accessToken } = req.body as { accessToken: string };
    if (!accessToken) return reply.status(400).send({ error: "accessToken required" });

    const profileRes = await fetch(
      `https://graph.threads.net/v1.0/me?fields=id,username,threads_profile_picture_url&access_token=${accessToken}`
    );
    if (!profileRes.ok) return reply.status(400).send({ error: "Invalid token — could not fetch Threads profile" });

    const profile = await profileRes.json() as { id: string; username: string; threads_profile_picture_url?: string };
    const credentials = encrypt(JSON.stringify({ accessToken, userId: profile.id }));
    const account = await upsertThreadsAccount(userId, workspaceId, profile.username, credentials, profile.threads_profile_picture_url ?? null);

    console.log(`[threads] manually connected @${profile.username} → user ${userId}`);
    return reply.status(201).send(account);
  });


  // ── Mastodon OAuth ────────────────────────────────────────────────────────

  // Step 1 — redirect to the user's Mastodon instance
  app.get("/auth/mastodon", { preHandler: [withAuth] }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const { instance } = req.query as { instance?: string };

    if (!instance) return reply.status(400).send({ error: "instance required" });

    const instanceUrl = instance.startsWith("http") ? instance.replace(/\/$/, "") : `https://${instance.replace(/\/$/, "")}`;

    // SSRF protection — block private/internal hosts
    let parsedInstance: URL;
    try { parsedInstance = new URL(instanceUrl); } catch {
      return reply.status(400).send({ error: "Invalid Mastodon instance URL" });
    }
    if (parsedInstance.protocol !== "https:") {
      return reply.status(400).send({ error: "Mastodon instance must use HTTPS" });
    }
    const hostname = parsedInstance.hostname;
    if (
      hostname === "localhost" ||
      /^127\./.test(hostname) ||
      /^10\./.test(hostname) ||
      /^192\.168\./.test(hostname) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(hostname) ||
      hostname === "169.254.169.254" ||
      hostname.endsWith(".local") ||
      hostname.endsWith(".internal") ||
      hostname === "0.0.0.0"
    ) {
      return reply.status(400).send({ error: "Invalid Mastodon instance" });
    }

    // Dynamically register app on the instance — Mastodon client_id/secret are
    // scoped to the instance that issued them and cannot be reused elsewhere.
    console.log(`[mastodon] registering app on ${instanceUrl} with redirect_uri=${MASTO_REDIRECT_URI}`);
    const appRes = await fetch(`${instanceUrl}/api/v1/apps`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_name: "Posthive",
        redirect_uris: MASTO_REDIRECT_URI,
        scopes: MASTODON_SCOPES,
        website: process.env.WEB_URL ?? "https://posthive.co",
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!appRes.ok) {
      const body = await appRes.text();
      console.error(`[mastodon] app registration failed: ${appRes.status} ${body}`);
      return reply.redirect(`${WEB_URL}/accounts?error=mastodon_registration_failed`);
    }
    const mastoApp = await appRes.json() as { client_id: string; client_secret: string };

    const nonce = randomBytes(32).toString("hex");
    await prisma.oAuthState.create({
      data: {
        userId,
        nonce,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        // Store client credentials server-side — never put client_secret in the state URL
        mastodonClientId: encrypt(mastoApp.client_id),
        mastodonClientSecret: encrypt(mastoApp.client_secret),
      },
    });
    const state = Buffer.from(JSON.stringify({ userId, nonce, instanceUrl })).toString("base64url");

    const url = new URL(`${instanceUrl}/oauth/authorize`);
    url.searchParams.set("client_id", mastoApp.client_id);
    url.searchParams.set("redirect_uri", MASTO_REDIRECT_URI);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", MASTODON_SCOPES);
    url.searchParams.set("state", state);

    return reply.redirect(url.toString());
  });

  // Step 2 — exchange code for token
  app.get("/auth/mastodon/callback", async (req, reply) => {
    const { code, state: stateRaw, error } = req.query as Record<string, string>;

    if (error) return reply.redirect(`${WEB_URL}/accounts?error=${encodeURIComponent(error)}`);
    if (!code || !stateRaw) return reply.redirect(`${WEB_URL}/accounts?error=missing_params`);

    let userId: string, nonce: string, instanceUrl: string;
    try {
      ({ userId, nonce, instanceUrl } = JSON.parse(Buffer.from(stateRaw, "base64url").toString()));
    } catch {
      return reply.redirect(`${WEB_URL}/accounts?error=invalid_state`);
    }

    const storedState = await prisma.oAuthState.findFirst({ where: { userId, nonce } });
    if (!storedState || storedState.expiresAt < new Date() || !storedState.mastodonClientId || !storedState.mastodonClientSecret) {
      return reply.redirect(`${WEB_URL}/accounts?error=state_expired`);
    }
    const clientId = decrypt(storedState.mastodonClientId);
    const clientSecret = decrypt(storedState.mastodonClientSecret);
    await prisma.oAuthState.delete({ where: { id: storedState.id } });

    // Re-validate instanceUrl from state — state is unsigned, so must re-check SSRF blocklist
    if (isSsrfBlocked(instanceUrl)) {
      return reply.redirect(`${WEB_URL}/accounts?error=invalid_instance`);
    }

    const tokenRes = await fetch(`${instanceUrl}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: MASTO_REDIRECT_URI,
        grant_type: "authorization_code",
        code,
        scope: MASTODON_SCOPES,
      }),
    });
    if (!tokenRes.ok) return reply.redirect(`${WEB_URL}/accounts?error=token_exchange_failed`);
    const { access_token: accessToken } = await tokenRes.json() as { access_token: string };

    const profileRes = await fetch(`${instanceUrl}/api/v1/accounts/verify_credentials`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!profileRes.ok) return reply.redirect(`${WEB_URL}/accounts?error=profile_fetch_failed`);
    const profile = await profileRes.json() as { id: string; username: string; avatar?: string };

    const credentials = encrypt(JSON.stringify({ accessToken, instanceUrl, accountId: profile.id }));

    const workspaceId = await getUserWorkspaceId(userId);
    if (workspaceId) {
      const roleBlocked = await requireAdminRole(userId, workspaceId);
      if (roleBlocked) return reply.redirect(`${WEB_URL}/accounts?error=${encodeURIComponent(roleBlocked.error)}`);
    }
    const existing = await prisma.account.findFirst({
      where: workspaceId ? { platform: "mastodon", displayName: profile.username, workspaceId } : { platform: "mastodon", displayName: profile.username, userId },
      select: { id: true },
    });
    if (!existing && workspaceId) {
      const blocked = await enforcePlan(userId, workspaceId, "accounts");
      if (blocked) return reply.redirect(`${WEB_URL}/accounts?error=${encodeURIComponent(blocked.error)}`);
    }
    const mastoAvatarUrl = await downloadAndStoreAvatar(profile.avatar ?? null);
    await prisma.account.upsert({
      where: { id: existing?.id ?? "new" },
      create: { platform: "mastodon", displayName: profile.username, credentials, avatarUrl: mastoAvatarUrl, userId, ...(workspaceId ? { workspaceId } : {}) },
      update: { credentials, avatarUrl: mastoAvatarUrl },
    });

    console.log("[mastodon] connected @" + profile.username + " -> user " + userId);
    return reply.redirect(`${WEB_URL}/accounts?connected=mastodon`);
  });

  // ── Pixelfed OAuth (dynamic per-instance registration) ──────────────────

  app.get("/auth/pixelfed", { preHandler: [withAuth] }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const { instance } = req.query as { instance?: string };

    if (!instance) return reply.status(400).send({ error: "instance required" });

    const instanceUrl = instance.startsWith("http") ? instance.replace(/\/$/, "") : `https://${instance.replace(/\/$/, "")}`;

    // SSRF protection
    let parsedInstance: URL;
    try { parsedInstance = new URL(instanceUrl); } catch {
      return reply.status(400).send({ error: "Invalid Pixelfed instance URL" });
    }
    if (parsedInstance.protocol !== "https:") {
      return reply.status(400).send({ error: "Pixelfed instance must use HTTPS" });
    }
    const hostname = parsedInstance.hostname;
    if (
      hostname === "localhost" ||
      /^127\./.test(hostname) ||
      /^10\./.test(hostname) ||
      /^192\.168\./.test(hostname) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(hostname) ||
      hostname === "169.254.169.254" ||
      hostname.endsWith(".local") ||
      hostname.endsWith(".internal") ||
      hostname === "0.0.0.0"
    ) {
      return reply.status(400).send({ error: "Invalid Pixelfed instance" });
    }

    // Dynamically register app on the instance
    console.log(`[pixelfed] registering app on ${instanceUrl} with redirect_uri=${PF_REDIRECT_URI}`);
    const appRes = await fetch(`${instanceUrl}/api/v1/apps`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_name: "Posthive",
        redirect_uris: PF_REDIRECT_URI,
        scopes: PIXELFED_SCOPES,
        website: process.env.WEB_URL ?? "https://posthive.co",
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!appRes.ok) {
      const body = await appRes.text();
      console.error(`[pixelfed] app registration failed: ${appRes.status} ${body}`);
      return reply.redirect(`${WEB_URL}/accounts?error=pixelfed_registration_failed`);
    }
    const pfApp = await appRes.json() as { client_id: string; client_secret: string };
    console.log(`[pixelfed] app registered client_id=${pfApp.client_id}`);

    const nonce = randomBytes(32).toString("hex");
    await prisma.oAuthState.create({
      data: {
        userId,
        nonce,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        // Store client credentials server-side — never put client_secret in the state URL
        pixelfedClientId: encrypt(pfApp.client_id),
        pixelfedClientSecret: encrypt(pfApp.client_secret),
      },
    });
    const state = Buffer.from(JSON.stringify({ userId, nonce, instanceUrl })).toString("base64url");

    const url = new URL(`${instanceUrl}/oauth/authorize`);
    url.searchParams.set("client_id", pfApp.client_id);
    url.searchParams.set("redirect_uri", PF_REDIRECT_URI);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", PIXELFED_SCOPES);
    url.searchParams.set("state", state);

    return reply.redirect(url.toString());
  });

  app.get("/auth/pixelfed/callback", async (req, reply) => {
    const { code, state: stateRaw, error } = req.query as Record<string, string>;

    if (error) return reply.redirect(`${WEB_URL}/accounts?error=${encodeURIComponent(error)}`);
    if (!code || !stateRaw) return reply.redirect(`${WEB_URL}/accounts?error=missing_params`);

    let userId: string, nonce: string, instanceUrl: string;
    try {
      ({ userId, nonce, instanceUrl } = JSON.parse(Buffer.from(stateRaw, "base64url").toString()));
    } catch {
      return reply.redirect(`${WEB_URL}/accounts?error=invalid_state`);
    }

    const storedState = await prisma.oAuthState.findFirst({ where: { userId, nonce } });
    if (!storedState || storedState.expiresAt < new Date() || !storedState.pixelfedClientId || !storedState.pixelfedClientSecret) {
      return reply.redirect(`${WEB_URL}/accounts?error=state_expired`);
    }
    const clientId = decrypt(storedState.pixelfedClientId);
    const clientSecret = decrypt(storedState.pixelfedClientSecret);
    await prisma.oAuthState.delete({ where: { id: storedState.id } });

    // Re-validate instanceUrl — state is unsigned so must re-check SSRF blocklist
    if (isSsrfBlocked(instanceUrl)) {
      return reply.redirect(`${WEB_URL}/accounts?error=invalid_instance`);
    }

    const tokenRes = await fetch(`${instanceUrl}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: PF_REDIRECT_URI,
        grant_type: "authorization_code",
        code,
        scope: PIXELFED_SCOPES,
      }),
    });
    if (!tokenRes.ok) return reply.redirect(`${WEB_URL}/accounts?error=token_exchange_failed`);
    const { access_token: accessToken } = await tokenRes.json() as { access_token: string };

    console.log(`[pixelfed] fetching profile from ${instanceUrl}`);
    const profileRes = await fetch(`${instanceUrl}/api/v1/accounts/verify_credentials`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!profileRes.ok) {
      const body = await profileRes.text();
      console.error(`[pixelfed] profile fetch failed: ${profileRes.status} ${body}`);
      const isHeadersTooLarge = profileRes.status === 400 && body.includes("Header Or Cookie Too Large");
      const msg = isHeadersTooLarge
        ? "This Pixelfed instance has a server misconfiguration (nginx headers too large). Try a different instance like pixelfed.social or pixelfed.uno."
        : `Pixelfed profile fetch failed (${profileRes.status}). Try again or use a different instance.`;
      return reply.redirect(`${WEB_URL}/accounts?error=${encodeURIComponent(msg)}`);
    }
    const profile = await profileRes.json() as { id: string; username: string; avatar?: string };

    const credentials = encrypt(JSON.stringify({ accessToken, instanceUrl, accountId: profile.id }));

    const workspaceId = await getUserWorkspaceId(userId);
    if (workspaceId) {
      const roleBlocked = await requireAdminRole(userId, workspaceId);
      if (roleBlocked) return reply.redirect(`${WEB_URL}/accounts?error=${encodeURIComponent(roleBlocked.error)}`);
    }
    const existing = await prisma.account.findFirst({
      where: workspaceId ? { platform: "pixelfed", displayName: profile.username, workspaceId } : { platform: "pixelfed", displayName: profile.username, userId },
      select: { id: true },
    });
    if (!existing && workspaceId) {
      const blocked = await enforcePlan(userId, workspaceId, "accounts");
      if (blocked) return reply.redirect(`${WEB_URL}/accounts?error=${encodeURIComponent(blocked.error)}`);
    }
    const pixelfedAvatarUrl = await downloadAndStoreAvatar(profile.avatar ?? null);
    await prisma.account.upsert({
      where: { id: existing?.id ?? "new" },
      create: { platform: "pixelfed", displayName: profile.username, credentials, avatarUrl: pixelfedAvatarUrl, userId, ...(workspaceId ? { workspaceId } : {}) },
      update: { credentials, avatarUrl: pixelfedAvatarUrl },
    });

    console.log("[pixelfed] connected @" + profile.username + " -> user " + userId);
    return reply.redirect(`${WEB_URL}/accounts?connected=pixelfed`);
  });

  // ── YouTube OAuth ────────────────────────────────────────────────────────

  app.get("/auth/youtube", { preHandler: [withAuth] }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const { from } = req.query as Record<string, string>;
    const nonce = randomBytes(32).toString("hex");
    await prisma.oAuthState.create({ data: { userId, nonce, expiresAt: new Date(Date.now() + 10 * 60 * 1000) } });
    const state = Buffer.from(JSON.stringify({ userId, from, nonce })).toString("base64url");
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.searchParams.set("client_id", YT_CLIENT_ID);
    url.searchParams.set("redirect_uri", YT_REDIRECT_URI);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", YOUTUBE_SCOPES);
    url.searchParams.set("access_type", "offline");
    url.searchParams.set("prompt", "consent"); // force refresh_token on every connect
    url.searchParams.set("state", state);
    return reply.redirect(url.toString());
  });

  app.get("/auth/youtube/callback", async (req, reply) => {
    const { code, state, error } = req.query as Record<string, string>;
    if (error) return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error }));
    if (!code || !state) return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error: "missing_code_or_state" }));

    let userId: string;
    let from: string | undefined;
    try {
      const decoded = JSON.parse(Buffer.from(state, "base64url").toString()) as { userId: string; from?: string; nonce?: string };
      userId = decoded.userId;
      from = decoded.from === "onboarding" ? "onboarding" : undefined;
      const nonce = decoded.nonce;
      if (!nonce) throw new Error("missing nonce");
      const storedState = await prisma.oAuthState.findUnique({ where: { nonce } });
      if (!storedState || storedState.userId !== userId || storedState.expiresAt < new Date()) {
        return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error: "invalid_or_expired_state" }));
      }
      await prisma.oAuthState.delete({ where: { nonce } });
    } catch {
      return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error: "invalid_state" }));
    }

    const redirectBase = from === "onboarding" ? `${WEB_URL}/onboarding?step=2` : `${WEB_URL}/accounts`;

    let accessToken: string;
    let refreshToken: string;
    let expiresIn: number;
    try {
      const tokenRes = await fetch(TOKEN_URL_GOOGLE, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: YT_CLIENT_ID,
          client_secret: YT_CLIENT_SECRET,
          code,
          redirect_uri: YT_REDIRECT_URI,
          grant_type: "authorization_code",
        }),
      });
      if (!tokenRes.ok) throw new Error(await tokenRes.text());
      const tokenData = await tokenRes.json() as { access_token: string; refresh_token?: string; expires_in: number };
      accessToken = tokenData.access_token;
      refreshToken = tokenData.refresh_token ?? "";
      expiresIn = tokenData.expires_in;
    } catch (err) {
      console.error("[youtube oauth] token exchange error:", err);
      return reply.redirect(buildRedirect(redirectBase, { error: "token_exchange_failed" }));
    }

    if (!refreshToken) {
      // Google only issues a refresh_token on first consent — if the user already
      // granted access previously without prompt=consent, this can come back empty.
      console.error("[youtube oauth] no refresh_token returned — user must revoke app access and reconnect");
      return reply.redirect(buildRedirect(redirectBase, { error: "no_refresh_token" }));
    }

    let displayName = "";
    let avatarUrl: string | null = null;
    let channelId = "";
    try {
      const channelRes = await fetch(
        `https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (!channelRes.ok) {
        console.error(`[youtube oauth] channel fetch failed (http): ${channelRes.status}`);
        return reply.redirect(buildRedirect(redirectBase, { error: "youtube_no_channel" }));
      }
      const channelData = await channelRes.json() as {
        items?: { id: string; snippet: { title: string; thumbnails?: { default?: { url: string } } } }[];
      };
      const channel = channelData.items?.[0];
      // No channel on this Google account, or the account is suspended — same symptom either way,
      // but logged distinctly in case support needs to tell them apart later.
      if (!channel) {
        console.error("[youtube oauth] channel fetch failed (no items)");
        return reply.redirect(buildRedirect(redirectBase, { error: "youtube_no_channel" }));
      }
      channelId = channel.id;
      displayName = channel.snippet.title;
      avatarUrl = channel.snippet.thumbnails?.default?.url ?? null;
    } catch (err) {
      // shortcut: a transient Google API blip during a *reconnect* aborts here and the freshly
      // obtained token is discarded, same as a real no-channel/suspended case — acceptable since
      // the old silent-fallthrough behavior this replaced produced a stray duplicate account instead.
      console.error("[youtube oauth] channel fetch error:", err);
      return reply.redirect(buildRedirect(redirectBase, { error: "youtube_no_channel" }));
    }
    avatarUrl = await downloadAndStoreAvatar(avatarUrl);

    const credentials = encrypt(JSON.stringify({
      accessToken,
      refreshToken,
      channelId,
      expiresAt: new Date(Date.now() + (expiresIn - 60) * 1000).toISOString(),
    }));

    const expiresAt = new Date(Date.now() + (expiresIn - 60) * 1000);
    const workspaceId = await getUserWorkspaceId(userId);
    if (workspaceId) {
      const roleBlocked = await requireAdminRole(userId, workspaceId);
      if (roleBlocked) return reply.redirect(buildRedirect(redirectBase, { error: roleBlocked.error }));
    }
    const existing = await prisma.account.findFirst({ where: workspaceId ? { platform: "youtube", displayName, workspaceId } : { platform: "youtube", displayName, userId } });
    if (!existing && workspaceId) {
      const blocked = await enforcePlan(userId, workspaceId, "accounts");
      if (blocked) return reply.redirect(buildRedirect(redirectBase, { error: blocked.error }));
    }
    await prisma.account.upsert({
      where: { id: existing?.id ?? "new" },
      create: { platform: "youtube", displayName, credentials, avatarUrl, expiresAt, userId, ...(workspaceId ? { workspaceId } : {}) },
      update: { credentials, avatarUrl, expiresAt },
    });

    console.log(`[youtube oauth] connected ${displayName} → user ${userId}`);
    return reply.redirect(buildRedirect(redirectBase, { connected: "youtube" }));
  });

  // ── Google Business Profile OAuth ─────────────────────────────────────────
  app.get("/auth/googlebusiness", { preHandler: [withAuth] }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const { from } = req.query as Record<string, string>;
    const nonce = randomBytes(32).toString("hex");
    await prisma.oAuthState.create({ data: { userId, nonce, expiresAt: new Date(Date.now() + 10 * 60 * 1000) } });
    const state = Buffer.from(JSON.stringify({ userId, from, nonce })).toString("base64url");
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.searchParams.set("client_id", GB_CLIENT_ID);
    url.searchParams.set("redirect_uri", GB_REDIRECT_URI);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", GB_SCOPES);
    url.searchParams.set("access_type", "offline");
    url.searchParams.set("prompt", "consent");
    url.searchParams.set("state", state);
    return reply.redirect(url.toString());
  });

  app.get("/auth/googlebusiness/callback", async (req, reply) => {
    const { code, state, error } = req.query as Record<string, string>;
    if (error) return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error }));
    if (!code || !state) return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error: "missing_code_or_state" }));

    let userId: string;
    let from: string | undefined;
    try {
      const decoded = JSON.parse(Buffer.from(state, "base64url").toString()) as { userId: string; from?: string; nonce?: string };
      userId = decoded.userId;
      from = decoded.from === "onboarding" ? "onboarding" : undefined;
      const nonce = decoded.nonce;
      if (!nonce) throw new Error("missing nonce");
      const storedState = await prisma.oAuthState.findUnique({ where: { nonce } });
      if (!storedState || storedState.userId !== userId || storedState.expiresAt < new Date()) {
        return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error: "invalid_or_expired_state" }));
      }
      await prisma.oAuthState.delete({ where: { nonce } });
    } catch {
      return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error: "invalid_state" }));
    }

    const redirectBase = from === "onboarding" ? `${WEB_URL}/onboarding?step=2` : `${WEB_URL}/accounts`;

    let accessToken: string;
    let refreshToken: string;
    let expiresIn: number;
    try {
      const tokenRes = await fetch(TOKEN_URL_GOOGLE, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: GB_CLIENT_ID,
          client_secret: GB_CLIENT_SECRET,
          code,
          redirect_uri: GB_REDIRECT_URI,
          grant_type: "authorization_code",
        }),
      });
      if (!tokenRes.ok) throw new Error(await tokenRes.text());
      const tokenData = await tokenRes.json() as { access_token: string; refresh_token?: string; expires_in: number };
      accessToken = tokenData.access_token;
      refreshToken = tokenData.refresh_token ?? "";
      expiresIn = tokenData.expires_in;
    } catch (err) {
      console.error("[googlebusiness oauth] token exchange error:", err);
      return reply.redirect(buildRedirect(redirectBase, { error: "token_exchange_failed" }));
    }

    if (!refreshToken) {
      return reply.redirect(buildRedirect(redirectBase, { error: "no_refresh_token" }));
    }

    let locations: Awaited<ReturnType<typeof listGBPLocations>>;
    try {
      locations = await listGBPLocations(accessToken);
    } catch (err) {
      console.error("[googlebusiness oauth] list locations error:", err);
      return reply.redirect(buildRedirect(redirectBase, { error: "no_gbp_locations" }));
    }

    const workspaceId = await getUserWorkspaceId(userId);
    if (workspaceId) {
      const roleBlocked = await requireAdminRole(userId, workspaceId);
      if (roleBlocked) return reply.redirect(buildRedirect(redirectBase, { error: roleBlocked.error }));
    }

    // Match existing accounts by location, not by title: several locations can share a name.
    const connected = await prisma.account.findMany({
      where: workspaceId ? { platform: "googlebusiness", workspaceId } : { platform: "googlebusiness", userId },
    });
    const existingByLocation = new Map<string, (typeof connected)[number]>();
    for (const account of connected) {
      try {
        const stored = JSON.parse(decrypt(account.credentials)) as { locationName: string };
        existingByLocation.set(stored.locationName.split("/").slice(-2).join("/"), account);
      } catch {
        console.warn(`[googlebusiness oauth] unreadable credentials for account ${account.id}`);
      }
    }

    const expiresAt = new Date(Date.now() + (expiresIn - 60) * 1000);
    for (const { locationName, displayName } of locations) {
      const existing = existingByLocation.get(locationName.split("/").slice(-2).join("/"));
      if (!existing && workspaceId) {
        const blocked = await enforcePlan(userId, workspaceId, "accounts");
        // Keep going: already connected locations later in the list still need fresh tokens.
        if (blocked) {
          if (!connected.length) return reply.redirect(buildRedirect(redirectBase, { error: blocked.error }));
          continue;
        }
      }

      const avatarUrl = await downloadAndStoreAvatar(await getGBPProfilePhoto(accessToken, locationName));
      const credentials = encrypt(JSON.stringify({
        accessToken,
        refreshToken,
        locationName,
        displayName,
        expiresAt: expiresAt.getTime(),
      }));
      const saved = await prisma.account.upsert({
        where: { id: existing?.id ?? "new" },
        create: { platform: "googlebusiness", displayName, credentials, avatarUrl, expiresAt, userId, ...(workspaceId ? { workspaceId } : {}) },
        update: { displayName, credentials, avatarUrl: avatarUrl ?? existing?.avatarUrl ?? null, expiresAt },
      });
      if (!existing) connected.push(saved);
      console.log(`[googlebusiness oauth] connected ${displayName} → user ${userId}`);
    }

    return reply.redirect(buildRedirect(redirectBase, { connected: "googlebusiness" }));
  });

  // ── X / Twitter OAuth 1.0a ────────────────────────────────────────────────

  app.get("/auth/twitter", { preHandler: [withAuth] }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const workspaceId = getWorkspaceId(req);
    const { from } = req.query as Record<string, string>;

    // Plan gate — only Pro & Team when billing is enabled
    if (process.env.ENABLE_BILLING === "true") {
      const ws = await prisma.workspace.findUnique({ where: { id: workspaceId }, select: { plan: true } });
      const plan = getPlan(ws?.plan ?? "cancelled");
      if (!plan.allowTwitter) {
        const errorBase = from === "onboarding" ? `${WEB_URL}/onboarding?step=2` : `${WEB_URL}/accounts`;
        return reply.redirect(buildRedirect(errorBase, { error: "twitter_pro_required" }));
      }
    }

    const appClient = new TwitterApi({ appKey: X_API_KEY, appSecret: X_API_SECRET });
    const { url, oauth_token, oauth_token_secret } = await appClient.generateAuthLink(X_CALLBACK_URL, { linkMode: "authorize" });

    // Store request token secret alongside userId and `from` in the nonce field.
    // Pattern: "<oauthToken>~~<secret>~~<userId>~~<from>"
    const nonce = `${oauth_token}~~${oauth_token_secret}~~${userId}~~${from ?? ""}`;
    await prisma.oAuthState.create({
      data: { userId, nonce, expiresAt: new Date(Date.now() + 10 * 60 * 1000) },
    });

    return reply.redirect(url);
  });

  app.get("/auth/twitter/callback", async (req, reply) => {
    const { oauth_token, oauth_verifier, denied } = req.query as Record<string, string>;
    const redirectBase = `${WEB_URL}/accounts`;

    if (denied || !oauth_token || !oauth_verifier) {
      return reply.redirect(buildRedirect(redirectBase, { error: denied ? "access_denied" : "missing_oauth_params" }));
    }

    // Retrieve stored request token secret
    const stored = await prisma.oAuthState.findFirst({
      where: { nonce: { startsWith: `${oauth_token}~~` } },
    });
    if (!stored || stored.expiresAt < new Date()) {
      return reply.redirect(buildRedirect(redirectBase, { error: "invalid_or_expired_state" }));
    }
    await prisma.oAuthState.delete({ where: { id: stored.id } });

    const parts = stored.nonce.split("~~");
    const oauthTokenSecret = parts[1] ?? "";
    const userId = parts[2] ?? stored.userId;
    const from = parts[3] ?? "";

    const redirectTo = from === "onboarding" ? `${WEB_URL}/onboarding?step=2` : redirectBase;

    let accessToken: string;
    let accessSecret: string;
    try {
      const tempClient = new TwitterApi({
        appKey: X_API_KEY,
        appSecret: X_API_SECRET,
        accessToken: oauth_token,
        accessSecret: oauthTokenSecret,
      });
      const result = await tempClient.login(oauth_verifier);
      accessToken = result.accessToken;
      accessSecret = result.accessSecret;
    } catch (err) {
      console.error("[twitter oauth] token exchange failed:", err);
      return reply.redirect(buildRedirect(redirectTo, { error: "token_exchange_failed" }));
    }

    // Fetch Twitter user profile
    let displayName = "twitter-user";
    let twitterUserId = "";
    let avatarUrl: string | null = null;
    // X's real per-post cap: 280 chars on Basic/free, 25000 on Premium/Premium+.
    // null = couldn't determine (API call failed) — treated as free-tier (280) downstream, the safe default.
    let charLimit: number | null = null;
    try {
      const userClient = new TwitterApi({
        appKey: X_API_KEY,
        appSecret: X_API_SECRET,
        accessToken,
        accessSecret,
      });
      const me = await userClient.v1.verifyCredentials({ include_email: false, skip_status: true });
      twitterUserId = me.id_str;
      displayName = me.screen_name ?? me.name ?? "twitter-user";
      avatarUrl = me.profile_image_url_https?.replace("_normal", "") ?? null;
      try {
        const { data } = await userClient.v2.me({ "user.fields": ["subscription_type"] });
        const subscriptionType = (data as { subscription_type?: string }).subscription_type;
        charLimit = subscriptionType && subscriptionType !== "None" ? 25000 : 280;
      } catch (err) {
        console.error("[twitter oauth] subscription_type fetch failed:", err);
      }
    } catch (err) {
      console.error("[twitter oauth] profile fetch failed:", err);
    }
    avatarUrl = await downloadAndStoreAvatar(avatarUrl);

    const credentials = encrypt(JSON.stringify({ accessToken, accessSecret, twitterUserId }));
    const workspaceId = await getUserWorkspaceId(userId);
    if (workspaceId) {
      const roleBlocked = await requireAdminRole(userId, workspaceId);
      if (roleBlocked) return reply.redirect(buildRedirect(redirectTo, { error: roleBlocked.error }));
    }
    const existing = await prisma.account.findFirst({ where: workspaceId ? { platform: "twitter", displayName, workspaceId } : { platform: "twitter", displayName, userId } });
    if (!existing && workspaceId) {
      const blocked = await enforcePlan(userId, workspaceId, "accounts");
      if (blocked) return reply.redirect(buildRedirect(redirectTo, { error: blocked.error }));
    }
    await prisma.account.upsert({
      where: { id: existing?.id ?? "new" },
      create: { platform: "twitter", displayName, credentials, avatarUrl, charLimit, userId, ...(workspaceId ? { workspaceId } : {}) },
      // Keep the previously known limit if this fetch failed (null) — a flaky
      // subscription_type call on reconnect must never downgrade a known Premium account.
      update: { credentials, avatarUrl, charLimit: charLimit ?? existing?.charLimit ?? null },
    });

    console.log(`[twitter oauth] connected @${displayName} → user ${userId}`);
    return reply.redirect(buildRedirect(redirectTo, { connected: "twitter" }));
  });

  // ── Pinterest OAuth ───────────────────────────────────────────────────────

  app.get("/auth/pinterest", { preHandler: [withAuth] }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const { from } = req.query as Record<string, string>;

    const nonce = randomBytes(32).toString("hex");
    await prisma.oAuthState.create({
      data: { userId, nonce, expiresAt: new Date(Date.now() + 10 * 60 * 1000) },
    });
    const state = Buffer.from(JSON.stringify({ userId, from, nonce })).toString("base64url");

    const url = new URL("https://www.pinterest.com/oauth/");
    url.searchParams.set("client_id", PIN_CLIENT_ID);
    url.searchParams.set("redirect_uri", PIN_REDIRECT_URI);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", PIN_SCOPES);
    url.searchParams.set("state", state);
    return reply.redirect(url.toString());
  });

  app.get("/auth/pinterest/callback", async (req, reply) => {
    const { code, state, error } = req.query as Record<string, string>;
    if (error || !code || !state) {
      return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error: error ?? "missing_code_or_state" }));
    }

    let userId: string;
    let from: string | undefined;
    try {
      const decoded = JSON.parse(Buffer.from(state, "base64url").toString()) as { userId: string; from?: string; nonce?: string };
      userId = decoded.userId;
      from = decoded.from === "onboarding" ? "onboarding" : undefined;
      const nonce = decoded.nonce;
      if (!nonce) throw new Error("missing nonce");
      const storedState = await prisma.oAuthState.findUnique({ where: { nonce } });
      if (!storedState || storedState.userId !== userId || storedState.expiresAt < new Date()) {
        return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error: "invalid_or_expired_state" }));
      }
      await prisma.oAuthState.delete({ where: { nonce } });
    } catch {
      return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error: "invalid_state" }));
    }

    const redirectBase = from === "onboarding" ? `${WEB_URL}/onboarding?step=2` : `${WEB_URL}/accounts`;

    const sandboxToken = process.env.PINTEREST_SANDBOX === "true" ? process.env.PINTEREST_SANDBOX_TOKEN : undefined;
    const PIN_API = sandboxToken
      ? "https://api-sandbox.pinterest.com/v5"
      : "https://api.pinterest.com/v5";

    // When a sandbox token is available, skip the OAuth code exchange entirely
    let accessToken: string;
    let refreshToken = "";
    let _expiresIn: number | undefined;
    if (sandboxToken) {
      accessToken = sandboxToken;
      console.log("[pinterest oauth] sandbox mode — using PINTEREST_SANDBOX_TOKEN, skipping code exchange");
    } else {
      let expiresInVal: number;
      try {
        const tokenRes = await fetch("https://api.pinterest.com/v5/oauth/token", {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            Authorization: `Basic ${Buffer.from(`${PIN_CLIENT_ID}:${PIN_CLIENT_SECRET}`).toString("base64")}`,
          },
          body: new URLSearchParams({
            grant_type: "authorization_code",
            code,
            redirect_uri: PIN_REDIRECT_URI,
          }),
        });
        if (!tokenRes.ok) throw new Error(await tokenRes.text());
        const tokenData = await tokenRes.json() as {
          access_token: string;
          refresh_token: string;
          expires_in: number;
        };
        accessToken = tokenData.access_token;
        refreshToken = tokenData.refresh_token;
        expiresInVal = tokenData.expires_in;
      } catch (err) {
        console.error("[pinterest oauth] token exchange error:", err);
        return reply.redirect(buildRedirect(redirectBase, { error: "token_exchange_failed" }));
      }
      _expiresIn = expiresInVal;
    }

    // Fetch Pinterest user profile
    let pinterestUserId = "";
    let displayName = "pinterest-user";
    let avatarUrl: string | null = null;
    try {
      const meRes = await fetch(`${PIN_API}/user_account`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const me = await meRes.json() as { username?: string; profile_image?: string; id?: string };
      pinterestUserId = me.id ?? me.username ?? "";
      displayName = me.username ?? pinterestUserId;
      avatarUrl = me.profile_image ?? null;
    } catch { /* optional */ }
    avatarUrl = await downloadAndStoreAvatar(avatarUrl);

    // Fetch boards and pick the first as the default
    let defaultBoardId = "";
    try {
      const boardsRes = await fetch(`${PIN_API}/boards?page_size=1`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const boardsData = await boardsRes.json() as { items?: { id: string }[] };
      defaultBoardId = boardsData.items?.[0]?.id ?? "";
    } catch { /* optional */ }

    // Sandbox starts with no boards — create one automatically
    if (!defaultBoardId && sandboxToken) {
      try {
        const createRes = await fetch(`${PIN_API}/boards`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ name: "Posthive Test Board", privacy: "PUBLIC" }),
        });
        const created = await createRes.json() as { id?: string };
        defaultBoardId = created.id ?? "";
        console.log("[pinterest oauth] created sandbox board:", defaultBoardId);
      } catch (err) {
        console.warn("[pinterest oauth] could not create sandbox board:", err);
      }
    }

    if (!defaultBoardId) {
      console.warn(`[pinterest oauth] no boards found for user ${pinterestUserId}`);
      return reply.redirect(buildRedirect(redirectBase, { error: "no_boards_found" }));
    }

    // Sandbox tokens don't expire; set a far-future date
    const expiresAt = sandboxToken
      ? new Date(Date.now() + 365 * 24 * 60 * 60 * 1000)
      : new Date(Date.now() + ((_expiresIn ?? 2592000) - 300) * 1000);
    const credentials = encrypt(JSON.stringify({
      accessToken,
      refreshToken,
      expiresAt: expiresAt.toISOString(),
      userId: pinterestUserId,
      defaultBoardId,
    }));

    const workspaceId = await getUserWorkspaceId(userId);
    if (workspaceId) {
      const roleBlocked = await requireAdminRole(userId, workspaceId);
      if (roleBlocked) return reply.redirect(buildRedirect(redirectBase, { error: roleBlocked.error }));
    }
    const existing = await prisma.account.findFirst({ where: workspaceId ? { platform: "pinterest", displayName, workspaceId } : { platform: "pinterest", displayName, userId } });
    if (!existing && workspaceId) {
      const blocked = await enforcePlan(userId, workspaceId, "accounts");
      if (blocked) return reply.redirect(buildRedirect(redirectBase, { error: blocked.error }));
    }
    await prisma.account.upsert({
      where: { id: existing?.id ?? "new" },
      create: { platform: "pinterest", displayName, credentials, avatarUrl, expiresAt, userId, ...(workspaceId ? { workspaceId } : {}) },
      update: { credentials, avatarUrl, expiresAt },
    });

    console.log(`[pinterest oauth] connected @${displayName} → user ${userId}`);
    return reply.redirect(buildRedirect(redirectBase, { connected: "pinterest" }));
  });

  // ── Facebook Pages OAuth ───────────────────────────────────────────────────

  app.get("/auth/facebook", { preHandler: [withAuth] }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const nonce = randomBytes(32).toString("hex");
    await prisma.oAuthState.create({
      data: { userId, nonce, expiresAt: new Date(Date.now() + 10 * 60 * 1000) },
    });
    const state = Buffer.from(JSON.stringify({ userId, nonce })).toString("base64url");
    const params = new URLSearchParams({
      client_id: FB_APP_ID,
      redirect_uri: FB_REDIRECT_URI,
      scope: FB_SCOPES,
      response_type: "code",
      state,
    });
    return reply.redirect(`https://www.facebook.com/v27.0/dialog/oauth?${params}`);
  });

  app.get("/auth/facebook/callback", async (req, reply) => {
    const { code, error, state } = req.query as Record<string, string>;
    const redirectBase = `${WEB_URL}/accounts`;

    if (error || !code) {
      console.error("[facebook oauth] callback error:", error);
      return reply.redirect(buildRedirect(redirectBase, { error: error ?? "no_code" }));
    }

    let userId: string;
    try {
      const decoded = JSON.parse(Buffer.from(state, "base64url").toString()) as { userId: string; nonce: string };
      userId = decoded.userId;
      const storedState = await prisma.oAuthState.findUnique({ where: { nonce: decoded.nonce } });
      if (!storedState || storedState.userId !== userId || storedState.expiresAt < new Date()) {
        return reply.redirect(buildRedirect(redirectBase, { error: "invalid_or_expired_state" }));
      }
      await prisma.oAuthState.delete({ where: { nonce: decoded.nonce } });
    } catch {
      return reply.redirect(buildRedirect(redirectBase, { error: "invalid_state" }));
    }

    // Exchange code for short-lived user access token
    const tokenParams = new URLSearchParams({
      client_id: FB_APP_ID,
      client_secret: FB_APP_SECRET,
      redirect_uri: FB_REDIRECT_URI,
      code,
    });

    let shortLivedToken: string;
    try {
      const tokenRes = await fetch(`https://graph.facebook.com/v27.0/oauth/access_token?${tokenParams}`);
      const tokenText = await tokenRes.text();
      if (!tokenRes.ok) {
        console.error(`[facebook oauth] short-lived token exchange failed (${tokenRes.status}): ${tokenText}`);
        throw new Error(tokenText);
      }
      const tokenData = JSON.parse(tokenText) as { access_token: string };
      shortLivedToken = tokenData.access_token;
    } catch (err) {
      console.error("[facebook oauth] token_exchange_failed:", err);
      return reply.redirect(buildRedirect(redirectBase, { error: "token_exchange_failed" }));
    }

    // Exchange for long-lived user token (~60 days)
    let longLivedToken: string;
    let userTokenExpiresAt: Date;
    try {
      const llParams = new URLSearchParams({
        grant_type: "fb_exchange_token",
        client_id: FB_APP_ID,
        client_secret: FB_APP_SECRET,
        fb_exchange_token: shortLivedToken,
      });
      const llRes = await fetch(`https://graph.facebook.com/v27.0/oauth/access_token?${llParams}`);
      const llText = await llRes.text();
      if (!llRes.ok) {
        console.error(`[facebook oauth] long-lived token exchange failed: ${llText}`);
        throw new Error(llText);
      }
      const llData = JSON.parse(llText) as { access_token: string; expires_in?: number };
      longLivedToken = llData.access_token;
      userTokenExpiresAt = new Date(Date.now() + ((llData.expires_in ?? 5184000) - 86400) * 1000);
    } catch (err) {
      console.error("[facebook oauth] long_lived_token_failed:", err);
      return reply.redirect(buildRedirect(redirectBase, { error: "token_exchange_failed" }));
    }

    // Get user ID
    let fbUserId: string;
    try {
      const meRes = await fetch(`https://graph.facebook.com/v27.0/me?access_token=${longLivedToken}`);
      const meData = await meRes.json() as { id: string; name?: string };
      fbUserId = meData.id;
    } catch (err) {
      console.error("[facebook oauth] /me fetch failed:", err);
      return reply.redirect(buildRedirect(redirectBase, { error: "profile_fetch_failed" }));
    }

    // List pages the user manages — follow pagination to get all pages (FB defaults to 5/page)
    type FbPage = { id: string; name: string; access_token: string; picture?: { data?: { url?: string } } };
    let pages: FbPage[] = [];
    try {
      let url: string | null = `https://graph.facebook.com/v27.0/me/accounts?fields=id,name,access_token,picture&limit=100&access_token=${longLivedToken}`;
      while (url) {
        const pagesRes = await fetch(url);
        const pagesData = await pagesRes.json() as { data?: FbPage[]; paging?: { next?: string } };
        pages.push(...(pagesData.data ?? []));
        url = pagesData.paging?.next ?? null;
      }
    } catch (err) {
      console.error("[facebook oauth] /me/accounts fetch failed:", err);
      return reply.redirect(buildRedirect(redirectBase, { error: "pages_fetch_failed" }));
    }

    // Also fetch pages managed via Meta Business Portfolio (Business Manager)
    try {
      type FbBusiness = { id: string; name: string; owned_pages?: { data?: Array<{ id: string; name: string }>; paging?: { next?: string } } };
      let bizUrl: string | null = `https://graph.facebook.com/v27.0/me/businesses?fields=id,name,owned_pages{id,name}&limit=10&access_token=${longLivedToken}`;
      const pageIds = new Set(pages.map(p => p.id));
      while (bizUrl) {
        const bizRes = await fetch(bizUrl);
        const bizData = await bizRes.json() as { data?: FbBusiness[]; paging?: { next?: string }; error?: { message: string } };
        if (bizData.error) break; // business pages permission not granted — skip gracefully
        for (const biz of bizData.data ?? []) {
          // Fetch pages for this business (may be paginated)
          let bizPagesUrl: string | null | undefined = null;
          const initialPages = biz.owned_pages?.data ?? [];
          for (const p of initialPages) {
            if (!pageIds.has(p.id)) {
              // Fetch full page data (access_token + picture) for this business page
              try {
                const fullRes = await fetch(`https://graph.facebook.com/v27.0/${p.id}?fields=id,name,access_token,picture&access_token=${longLivedToken}`);
                const full = await fullRes.json() as FbPage & { error?: unknown };
                if (!('error' in full) && full.access_token) {
                  pages.push(full);
                  pageIds.add(p.id);
                }
              } catch { /* skip page on error */ }
            }
          }
          bizPagesUrl = biz.owned_pages?.paging?.next;
          while (bizPagesUrl) {
            const nextRes = await fetch(bizPagesUrl);
            const nextData = await nextRes.json() as { data?: Array<{ id: string; name: string }>; paging?: { next?: string } };
            for (const p of nextData.data ?? []) {
              if (!pageIds.has(p.id)) {
                try {
                  const fullRes = await fetch(`https://graph.facebook.com/v27.0/${p.id}?fields=id,name,access_token,picture&access_token=${longLivedToken}`);
                  const full = await fullRes.json() as FbPage & { error?: unknown };
                  if (!('error' in full) && full.access_token) {
                    pages.push(full);
                    pageIds.add(p.id);
                  }
                } catch { /* skip page on error */ }
              }
            }
            bizPagesUrl = nextData.paging?.next ?? null;
          }
        }
        bizUrl = bizData.paging?.next ?? null;
      }
    } catch (err) {
      // Non-fatal — user may not have business_management scope; log and continue with personal pages
      console.warn("[facebook oauth] /me/businesses fetch failed (non-fatal):", err);
    }

    if (pages.length === 0) {
      return reply.redirect(buildRedirect(redirectBase, { error: "no_pages" }));
    }

    const workspaceId = await getUserWorkspaceId(userId);
    if (workspaceId) {
      const roleBlocked = await requireAdminRole(userId, workspaceId);
      if (roleBlocked) return reply.redirect(buildRedirect(redirectBase, { error: roleBlocked.error }));
    }
    // Connect all pages the user manages (or just the first one if many)
    for (const page of pages) {
      const credentials = encrypt(JSON.stringify({
        pageAccessToken: page.access_token,
        pageId: page.id,
        userId: fbUserId,
        userAccessToken: longLivedToken,
      }));
      const rawAvatarUrl = page.picture?.data?.url ?? null;
      const avatarUrl = await downloadAndStoreAvatar(rawAvatarUrl);
      const existing = await prisma.account.findFirst({
        where: workspaceId ? { platform: "facebook", displayName: page.name, workspaceId } : { platform: "facebook", displayName: page.name, userId },
      });
      if (!existing && workspaceId) {
        const blocked = await enforcePlan(userId, workspaceId, "accounts");
        if (blocked) return reply.redirect(buildRedirect(redirectBase, { error: blocked.error }));
      }
      await prisma.account.upsert({
        where: { id: existing?.id ?? "new" },
        create: { platform: "facebook", displayName: page.name, credentials, avatarUrl, expiresAt: userTokenExpiresAt, userId, ...(workspaceId ? { workspaceId } : {}) },
        update: { credentials, avatarUrl, expiresAt: userTokenExpiresAt },
      });
      console.log(`[facebook oauth] connected page "${page.name}" → user ${userId}`);
    }

    return reply.redirect(buildRedirect(redirectBase, { connected: "facebook" }));
  });

  // ── Telegram connect ────────────────────────────────────────────────────────
  app.post("/auth/telegram", { preHandler: [withAuth] }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const workspaceId = getWorkspaceId(req);
    const roleBlocked = await requireAdminRole(userId, workspaceId);
    if (roleBlocked) return reply.status(403).send(roleBlocked);
    const { botToken, chatId } = req.body as { botToken?: string; chatId?: string };
    if (!botToken?.trim() || !chatId?.trim()) {
      return reply.status(400).send({ error: "botToken and chatId are required" });
    }
    try {
      const { encryptTelegramCredentials } = await import("../adapters/telegram.js");
      const { credentials, displayName, avatarUrl } = await encryptTelegramCredentials(botToken.trim(), chatId.trim());
      const existing = await prisma.account.findFirst({ where: { platform: "telegram", displayName, workspaceId } });
      if (!existing) {
        const blocked = await enforcePlan(userId, workspaceId ?? "", "accounts");
        if (blocked) return reply.status(402).send(blocked);
      }
      await prisma.account.upsert({
        where: { id: existing?.id ?? "new" },
        create: { platform: "telegram", displayName, credentials, avatarUrl, userId, ...(workspaceId ? { workspaceId } : {}) },
        update: { credentials, avatarUrl },
      });
      console.log(`[telegram] connected "${displayName}" → user ${userId}`);
      return reply.send({ ok: true, displayName });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Connection failed";
      return reply.status(400).send({ error: msg });
    }
  });

  // ── Lemmy connect ────────────────────────────────────────────────────────────
  app.post("/auth/lemmy", { preHandler: [withAuth] }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const workspaceId = getWorkspaceId(req);
    const roleBlocked = await requireAdminRole(userId, workspaceId);
    if (roleBlocked) return reply.status(403).send(roleBlocked);
    const { instanceUrl, username, password, community } = req.body as {
      instanceUrl?: string; username?: string; password?: string; community?: string;
    };
    if (!instanceUrl?.trim() || !username?.trim() || !password?.trim() || !community?.trim()) {
      return reply.status(400).send({ error: "instanceUrl, username, password, and community are required" });
    }

    // SSRF protection
    let parsed: URL;
    try { parsed = new URL(instanceUrl.trim()); } catch {
      return reply.status(400).send({ error: "Invalid instance URL" });
    }
    if (isSsrfBlocked(instanceUrl.trim())) {
      return reply.status(400).send({ error: "Invalid instance URL" });
    }

    try {
      // Verify credentials by logging in
      const loginRes = await fetch(`${parsed.origin}/api/v3/user/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username_or_email: username.trim(), password: password.trim() }),
        signal: AbortSignal.timeout(15_000),
      });
      const loginJson = await loginRes.json() as { jwt?: string; error?: string };
      if (!loginRes.ok || !loginJson.jwt) throw new Error(loginJson.error ?? "Login failed");

      // Fetch profile for display name + avatar
      const meRes = await fetch(`${parsed.origin}/api/v3/site`, {
        headers: { Authorization: `Bearer ${loginJson.jwt}` },
        signal: AbortSignal.timeout(10_000),
      });
      const meJson = await meRes.json() as { my_user?: { local_user_view?: { person?: { name?: string; avatar?: string } } } };
      const person = meJson.my_user?.local_user_view?.person;
      const displayName = person?.name ?? username.trim();
      const rawAvatar = person?.avatar ?? null;
      const avatarUrl = await downloadAndStoreAvatar(rawAvatar);

      const credentials = encrypt(JSON.stringify({
        instanceUrl: parsed.origin,
        username: username.trim(),
        password: password.trim(),
        community: community.trim(),
      }));

      const existing = await prisma.account.findFirst({ where: { platform: "lemmy", displayName, workspaceId } });
      if (!existing) {
        const blocked = await enforcePlan(userId, workspaceId ?? "", "accounts");
        if (blocked) return reply.status(402).send(blocked);
      }
      await prisma.account.upsert({
        where: { id: existing?.id ?? "new" },
        create: { platform: "lemmy", displayName, credentials, avatarUrl, userId, ...(workspaceId ? { workspaceId } : {}) },
        update: { credentials, avatarUrl },
      });
      console.log(`[lemmy] connected "${displayName}" → user ${userId}`);
      return reply.send({ ok: true, displayName });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Connection failed";
      return reply.status(400).send({ error: msg });
    }
  });

  // ── Discord OAuth ─────────────────────────────────────────────────────────────

  // Step 1 — redirect to Discord OAuth (adds bot to guild)
  app.get("/auth/discord", { preHandler: [withAuth] }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const { from } = req.query as Record<string, string>;
    const nonce = randomBytes(32).toString("hex");
    await prisma.oAuthState.create({ data: { userId, nonce, expiresAt: new Date(Date.now() + 10 * 60 * 1000) } });
    const state = Buffer.from(JSON.stringify({ userId, from, nonce })).toString("base64url");

    const url = new URL("https://discord.com/api/oauth2/authorize");
    url.searchParams.set("client_id", DC_CLIENT_ID);
    url.searchParams.set("redirect_uri", DC_REDIRECT_URI);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", "bot identify");
    url.searchParams.set("permissions", DC_PERMISSIONS);
    url.searchParams.set("state", state);

    return reply.redirect(url.toString());
  });

  // Step 2 — Discord redirects back with ?code= and ?guild_id=
  app.get("/auth/discord/callback", async (req, reply) => {
    const { code, state, guild_id, error } = req.query as Record<string, string>;

    if (error) {
      return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error }));
    }
    if (!code || !state) {
      return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error: "missing_code_or_state" }));
    }

    let userId: string;
    let from: string | undefined;
    try {
      const decoded = JSON.parse(Buffer.from(state, "base64url").toString()) as { userId: string; from?: string; nonce?: string };
      userId = decoded.userId;
      from = decoded.from;
      const nonce = decoded.nonce;
      if (!nonce) throw new Error("missing nonce");
      const storedState = await prisma.oAuthState.findUnique({ where: { nonce } });
      if (!storedState || storedState.userId !== userId || storedState.expiresAt < new Date()) {
        return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error: "invalid_or_expired_state" }));
      }
      await prisma.oAuthState.delete({ where: { nonce } });
    } catch {
      return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error: "invalid_state" }));
    }

    // Exchange code for token (we only need this to confirm auth; posting uses bot token)
    try {
      const tokenRes = await fetch("https://discord.com/api/oauth2/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: DC_CLIENT_ID,
          client_secret: DC_CLIENT_SECRET,
          grant_type: "authorization_code",
          code,
          redirect_uri: DC_REDIRECT_URI,
        }),
      });
      if (!tokenRes.ok) throw new Error(await tokenRes.text());
    } catch (err) {
      console.error("[discord oauth] token exchange failed:", err);
      return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error: "token_exchange_failed" }));
    }

    const guildId = guild_id ?? "";
    if (!guildId) {
      return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error: "no_guild_selected" }));
    }

    // Fetch guild name using bot token
    let guildName = guildId;
    try {
      const guildRes = await fetch(`https://discord.com/api/v10/guilds/${guildId}`, {
        headers: { Authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}` },
      });
      if (guildRes.ok) {
        const guild = await guildRes.json() as { name: string };
        guildName = guild.name;
      }
    } catch { /* optional */ }

    // Redirect to accounts page with guild info — frontend will show channel picker
    const redirectBase = from === "onboarding" ? `${WEB_URL}/onboarding?step=2` : `${WEB_URL}/accounts`;
    return reply.redirect(buildRedirect(redirectBase, {
      discord_guild_id: guildId,
      discord_guild_name: guildName,
      discord_user_id: userId,
    }));
  });

  // Step 3 — frontend fetches channel list for the guild
  app.get("/auth/discord/channels", { preHandler: [withAuth] }, async (req, reply) => {
    const { guild_id } = req.query as Record<string, string>;
    if (!guild_id) return reply.status(400).send({ error: "guild_id required" });
    try {
      const channels = await getDiscordChannels(guild_id);
      return reply.send({ channels });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to fetch channels";
      return reply.status(400).send({ error: msg });
    }
  });

  // Step 4 — create a webhook for the channel and save as connected account
  app.post("/auth/discord/connect", { preHandler: [withAuth] }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const workspaceId = getWorkspaceId(req);
    const roleBlocked = await requireAdminRole(userId, workspaceId);
    if (roleBlocked) return reply.status(403).send(roleBlocked);
    const { guildId, guildName, channelId, channelName } = req.body as {
      guildId: string; guildName: string; channelId: string; channelName: string;
    };
    if (!guildId || !channelId) return reply.status(400).send({ error: "guildId and channelId required" });

    // Create a webhook for this channel — posts via webhook have no "APP" badge
    let webhookId = "";
    let webhookToken = "";
    try {
      const whRes = await fetch(`https://discord.com/api/v10/channels/${channelId}/webhooks`, {
        method: "POST",
        headers: { Authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}`, "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Posthive" }),
      });
      if (whRes.ok) {
        const wh = await whRes.json() as { id: string; token: string };
        webhookId = wh.id;
        webhookToken = wh.token;
      } else {
        console.warn("[discord] webhook creation failed:", await whRes.text());
      }
    } catch (err) {
      console.warn("[discord] webhook creation error:", err);
    }

    const credentials = encryptDiscordCredentials({ guildId, guildName, channelId, channelName, webhookId, webhookToken });
    const displayName = `#${channelName} (${guildName})`;

    const existing = await prisma.account.findFirst({ where: { platform: "discord", workspaceId, credentials: { contains: channelId } } });
    if (!existing) {
      const blocked = await enforcePlan(userId, workspaceId ?? "", "accounts");
      if (blocked) return reply.status(402).send(blocked);
    }
    await prisma.account.upsert({
      where: { id: existing?.id ?? "new" },
      create: { platform: "discord", displayName, credentials, avatarUrl: null, userId, ...(workspaceId ? { workspaceId } : {}) },
      update: { displayName, credentials },
    });

    console.log(`[discord] connected #${channelName} in ${guildName} → user ${userId}`);
    return reply.send({ ok: true, displayName });
  });

  // ── Tumblr OAuth 1.0a ─────────────────────────────────────────────────────

  app.get("/auth/tumblr", { preHandler: [withAuth] }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const { from } = req.query as Record<string, string>;

    // Step 1: get a temporary request token from Tumblr
    const { header } = tumblrRequestTokenAuth(TUMBLR_REDIRECT_URI);
    const res = await fetch("https://www.tumblr.com/oauth/request_token", {
      method: "POST",
      headers: { Authorization: header },
    });
    const body = await res.text();
    if (!res.ok) return reply.redirect(`${WEB_URL}/accounts?error=tumblr_request_token_failed`);

    const params = Object.fromEntries(new URLSearchParams(body));
    const { oauth_token, oauth_token_secret } = params;
    if (!oauth_token || !oauth_token_secret) {
      return reply.redirect(`${WEB_URL}/accounts?error=tumblr_request_token_failed`);
    }

    // Store request token secret + userId in OAuthState
    const nonce = `${oauth_token}~~${oauth_token_secret}~~${userId}~~${from ?? ""}`;
    await prisma.oAuthState.create({
      data: { userId, nonce, expiresAt: new Date(Date.now() + 10 * 60 * 1000) },
    });

    return reply.redirect(`https://www.tumblr.com/oauth/authorize?oauth_token=${oauth_token}`);
  });

  app.get("/auth/tumblr/callback", async (req, reply) => {
    const { oauth_token, oauth_verifier, denied } = req.query as Record<string, string>;
    const redirectBase = `${WEB_URL}/accounts`;

    if (denied || !oauth_token || !oauth_verifier) {
      return reply.redirect(buildRedirect(redirectBase, { error: denied ? "access_denied" : "missing_oauth_params" }));
    }

    const stored = await prisma.oAuthState.findFirst({
      where: { nonce: { startsWith: `${oauth_token}~~` } },
    });
    if (!stored || stored.expiresAt < new Date()) {
      return reply.redirect(buildRedirect(redirectBase, { error: "invalid_or_expired_state" }));
    }
    await prisma.oAuthState.delete({ where: { id: stored.id } });

    const parts = stored.nonce.split("~~");
    const requestSecret = parts[1] ?? "";
    const userId = parts[2] ?? stored.userId;
    const from = parts[3] ?? "";
    const redirectTo = from === "onboarding" ? `${WEB_URL}/onboarding?step=2` : redirectBase;

    // Step 2: exchange request token + verifier for access token
    const authHeader = tumblrAccessTokenAuth(oauth_token, requestSecret, oauth_verifier);
    const tokenRes = await fetch("https://www.tumblr.com/oauth/access_token", {
      method: "POST",
      headers: { Authorization: authHeader },
    });
    if (!tokenRes.ok) {
      return reply.redirect(buildRedirect(redirectTo, { error: "token_exchange_failed" }));
    }

    const tokenBody = await tokenRes.text();
    const tokenParams = Object.fromEntries(new URLSearchParams(tokenBody));
    const accessToken = tokenParams.oauth_token ?? "";
    const accessSecret = tokenParams.oauth_token_secret ?? "";
    if (!accessToken || !accessSecret) {
      return reply.redirect(buildRedirect(redirectTo, { error: "token_exchange_failed" }));
    }

    // Step 3: fetch user info to get their primary blog name
    const infoUrl = "https://api.tumblr.com/v2/user/info";
    let blogName = "";
    let displayName = "tumblr-user";
    let avatarUrl: string | null = null;

    try {
      const infoRes = await fetch(infoUrl, {
        headers: { Authorization: tumblrApiAuthHeader("GET", infoUrl, accessToken, accessSecret) },
      });
      if (infoRes.ok) {
        const info = await infoRes.json() as { response?: { user?: { name?: string; blogs?: Array<{ name: string; primary?: boolean }> } } };
        const user = info.response?.user;
        const primary = user?.blogs?.find(b => b.primary) ?? user?.blogs?.[0];
        blogName = primary?.name ?? user?.name ?? "tumblr-user";
        displayName = blogName;
        avatarUrl = `https://api.tumblr.com/v2/blog/${blogName}/avatar/64`;
      }
    } catch (err) {
      console.error("[tumblr] user info fetch failed:", err);
      blogName = `user-${userId.slice(0, 8)}`;
      displayName = blogName;
    }
    avatarUrl = await downloadAndStoreAvatar(avatarUrl);

    const credentials = encryptTumblrCredentials({ accessToken, accessSecret, blogName });
    const workspaceId = await getUserWorkspaceId(userId);
    if (workspaceId) {
      const roleBlocked = await requireAdminRole(userId, workspaceId);
      if (roleBlocked) return reply.redirect(buildRedirect(redirectTo, { error: roleBlocked.error }));
    }
    const existing = await prisma.account.findFirst({ where: workspaceId ? { platform: "tumblr", displayName, workspaceId } : { platform: "tumblr", displayName, userId } });
    if (!existing && workspaceId) {
      const blocked = await enforcePlan(userId, workspaceId, "accounts");
      if (blocked) return reply.redirect(buildRedirect(redirectTo, { error: blocked.error }));
    }
    await prisma.account.upsert({
      where: { id: existing?.id ?? "new" },
      create: { platform: "tumblr", displayName, credentials, avatarUrl, userId, ...(workspaceId ? { workspaceId } : {}) },
      update: { credentials, avatarUrl },
    });

    console.log(`[tumblr] connected ${displayName} → user ${userId}`);
    return reply.redirect(buildRedirect(redirectTo, { connected: "tumblr" }));
  });

  // ─── Google Sign-In ───────────────────────────────────────────────────────

  // GET /auth/google — redirect to Google (local) or Supabase with server-side PKCE (supabase)
  app.get("/auth/google", async (req, reply) => {
    if (!GOOGLE_SIGNIN_CLIENT_ID && process.env.AUTH_PROVIDER !== "supabase") {
      return reply.status(503).send({ error: "Google OAuth not configured" });
    }

    const { returnTo } = req.query as { returnTo?: string };
    // Single leading slash only — "//evil.com" and "/\evil.com" are protocol-relative
    // off-site URLs the browser will happily follow, not internal paths.
    const safeReturnTo = returnTo && /^\/(?!\/|\\)/.test(returnTo) ? returnTo : "/compose";

    if (process.env.AUTH_PROVIDER === "supabase") {
      const supabaseUrl = process.env.SUPABASE_URL!;

      // Generate PKCE pair server-side
      const codeVerifier = randomBytes(32).toString("base64url");
      const codeChallenge = createHash("sha256").update(codeVerifier).digest("base64url");
      const nonce = randomBytes(16).toString("hex");

      // Prune stale entries
      const now = Date.now();
      for (const [k, v] of googlePkceStore) if (v.expiresAt < now) googlePkceStore.delete(k);

      googlePkceStore.set(nonce, { codeVerifier, returnTo: safeReturnTo, expiresAt: now + 10 * 60 * 1000 });

      // Store nonce in short-lived httpOnly cookie so the callback can retrieve the verifier
      reply.setCookie("_gpkce", nonce, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/auth/google/callback",
        maxAge: 10 * 60,
      });

      const url = new URL(`${supabaseUrl}/auth/v1/authorize`);
      url.searchParams.set("provider", "google");
      url.searchParams.set("code_challenge", codeChallenge);
      url.searchParams.set("code_challenge_method", "S256");
      url.searchParams.set("redirect_to", GOOGLE_SIGNIN_REDIRECT_URI);
      return reply.redirect(url.toString());
    }

    // Local auth — redirect directly to Google
    const state = Buffer.from(JSON.stringify({ returnTo: safeReturnTo })).toString("base64url");
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.searchParams.set("client_id", GOOGLE_SIGNIN_CLIENT_ID);
    url.searchParams.set("redirect_uri", GOOGLE_SIGNIN_REDIRECT_URI);
    url.searchParams.set("scope", "openid email profile");
    url.searchParams.set("response_type", "code");
    url.searchParams.set("access_type", "offline");
    url.searchParams.set("prompt", "select_account");
    url.searchParams.set("state", state);
    return reply.redirect(url.toString());
  });

  // GET /auth/google/callback — handles both local (Google code) and supabase (Supabase PKCE code)
  app.get("/auth/google/callback", async (req, reply) => {
    const { code, state, error } = req.query as Record<string, string>;
    const errorRedirect = `${WEB_URL}/login?error=google_oauth_failed`;

    if (error || !code) return reply.redirect(errorRedirect);

    // ── Supabase mode: exchange Supabase PKCE code ──────────────────────────
    if (process.env.AUTH_PROVIDER === "supabase") {
      const nonce = req.cookies?.["_gpkce"];
      reply.clearCookie("_gpkce", { path: "/auth/google/callback" });

      if (!nonce) return reply.redirect(errorRedirect);
      const pkce = googlePkceStore.get(nonce);
      googlePkceStore.delete(nonce);
      if (!pkce || pkce.expiresAt < Date.now()) return reply.redirect(errorRedirect);

      try {
        const supabaseUrl = process.env.SUPABASE_URL!;
        const supabaseAnonKey = process.env.SUPABASE_ANON_KEY!;

        // Exchange authorization code using PKCE verifier
        const tokenRes = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=pkce`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "apikey": supabaseAnonKey,
            "Authorization": `Bearer ${supabaseAnonKey}`,
          },
          body: JSON.stringify({ auth_code: code, code_verifier: pkce.codeVerifier }),
        });
        const tokenData = await tokenRes.json() as { access_token?: string; refresh_token?: string; user?: { id: string; email?: string; user_metadata?: Record<string, string> }; error?: string; error_description?: string };

        if (!tokenData.access_token || !tokenData.user) {
          console.error("[google-callback/supabase] token exchange failed:", tokenData.error, tokenData.error_description);
          return reply.redirect(errorRedirect);
        }

        const supaUser = tokenData.user;
        const email = supaUser.email!;
        const name = supaUser.user_metadata?.full_name ?? supaUser.user_metadata?.name ?? email.split("@")[0];
        const avatarUrl = supaUser.user_metadata?.avatar_url ?? null;

        // Upsert: by supabaseId → by email (merge) → create new
        let dbUser = await prisma.user.findUnique({ where: { supabaseId: supaUser.id } });
        let isNew = false;

        if (!dbUser) {
          const byEmail = await prisma.user.findUnique({ where: { email } });
          if (byEmail) {
            dbUser = await prisma.user.update({
              where: { id: byEmail.id },
              data: { supabaseId: supaUser.id, avatarUrl: avatarUrl ?? byEmail.avatarUrl },
            });
          } else {
            if (!(await isSignupAllowed(email))) return reply.redirect(`${WEB_URL}/login?error=signups_disabled`);
            isNew = true;
            dbUser = await prisma.user.create({
              data: { email, name, supabaseId: supaUser.id, avatarUrl, emailVerified: true },
            });
            const trialEndsAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
            const workspace = await prisma.workspace.create({
              data: {
                name: `${name}'s Workspace`,
                plan: "trialing",
                planStatus: "trialing",
                trialEndsAt,
                allowTrial: false,
                members: { create: { userId: dbUser.id, role: "owner" } },
              },
            });
            await prisma.user.update({ where: { id: dbUser.id }, data: { activeWorkspaceId: workspace.id } });
            sendWelcomeEmail(dbUser.email, dbUser.name ?? "there").catch(() => {});
          }
        } else {
          await prisma.user.update({ where: { id: dbUser.id }, data: { email, name, avatarUrl: avatarUrl ?? dbUser.avatarUrl } });
        }

        setAuthCookies(reply, tokenData.access_token, tokenData.refresh_token!);
        const dest = isNew ? "/onboarding?step=2&signedUp=1" : pkce.returnTo;
        return reply.redirect(`${WEB_URL}/auth/callback?returnTo=${encodeURIComponent(dest)}`);
      } catch (err) {
        console.error("[google-callback/supabase]", err);
        return reply.redirect(errorRedirect);
      }
    }

    // ── Local auth mode: exchange Google authorization code ─────────────────
    let returnTo = "/compose";
    try {
      const parsed = JSON.parse(Buffer.from(state ?? "", "base64url").toString()) as { returnTo?: string };
      if (parsed.returnTo && /^\/(?!\/|\\)/.test(parsed.returnTo)) returnTo = parsed.returnTo;
    } catch { /* ignore bad state */ }

    try {
      const tokenRes = await fetch(TOKEN_URL_GOOGLE, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: GOOGLE_SIGNIN_CLIENT_ID,
          client_secret: GOOGLE_SIGNIN_CLIENT_SECRET,
          redirect_uri: GOOGLE_SIGNIN_REDIRECT_URI,
          grant_type: "authorization_code",
        }).toString(),
      });
      const tokenData = await tokenRes.json() as { access_token?: string; error?: string };
      if (!tokenData.access_token) return reply.redirect(errorRedirect);

      const profileRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      const profile = await profileRes.json() as { email?: string; name?: string; picture?: string };
      if (!profile.email) return reply.redirect(errorRedirect);

      let dbUser = await prisma.user.findUnique({ where: { email: profile.email } });
      let isNew = false;

      if (!dbUser) {
        if (!(await isSignupAllowed(profile.email))) return reply.redirect(`${WEB_URL}/login?error=signups_disabled`);
        isNew = true;
        dbUser = await prisma.user.create({
          data: {
            email: profile.email,
            name: profile.name ?? profile.email.split("@")[0],
            avatarUrl: profile.picture ?? null,
            emailVerified: true,
          },
        });
        const trialEndsAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
        const workspace = await prisma.workspace.create({
          data: {
            name: `${dbUser.name}'s Workspace`,
            plan: "trialing",
            planStatus: "trialing",
            trialEndsAt,
            allowTrial: false,
            members: { create: { userId: dbUser.id, role: "owner" } },
          },
        });
        await prisma.user.update({ where: { id: dbUser.id }, data: { activeWorkspaceId: workspace.id } });
        sendWelcomeEmail(dbUser.email, dbUser.name ?? "there").catch(() => {});
      } else if (profile.picture && !dbUser.avatarUrl) {
        // Backfill avatar for existing users who signed up before Google picture was saved
        dbUser = await prisma.user.update({ where: { id: dbUser.id }, data: { avatarUrl: profile.picture } });
      }

      const { accessToken, refreshToken } = await createLocalTokens(dbUser.id);
      setAuthCookies(reply, accessToken, refreshToken);

      const dest = isNew ? "/onboarding?step=2&signedUp=1" : returnTo;
      return reply.redirect(`${WEB_URL}/auth/callback?returnTo=${encodeURIComponent(dest)}`);
    } catch (err) {
      console.error("[google-callback/local]", err);
      return reply.redirect(errorRedirect);
    }
  });

  // POST /auth/google/session — Supabase mode: web sends Supabase tokens → we validate, upsert, set cookies
  app.post("/auth/google/session", async (req, reply) => {
    if (process.env.AUTH_PROVIDER !== "supabase") {
      return reply.status(404).send({ error: "Not available in local auth mode" });
    }

    const { accessToken, refreshToken } = req.body as { accessToken?: string; refreshToken?: string };
    if (!accessToken || !refreshToken) return reply.status(400).send({ error: "Missing tokens" });

    try {
      const { createClient } = await import("@supabase/supabase-js");
      const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_ANON_KEY!, {
        global: { headers: { Authorization: `Bearer ${accessToken}` } },
        auth: { autoRefreshToken: false, persistSession: false },
      });

      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user?.email) return reply.status(401).send({ error: "Invalid token" });

      const supaUser = data.user;
      const email = supaUser.email!;
      const name = supaUser.user_metadata?.full_name ?? supaUser.user_metadata?.name ?? email.split("@")[0];
      const avatarUrl = supaUser.user_metadata?.avatar_url ?? null;

      // 1. Try to find by supabaseId (returning user via Google)
      let dbUser = await prisma.user.findUnique({ where: { supabaseId: supaUser.id } });
      let isNew = false;

      if (!dbUser) {
        // 2. Supabase may have created a fresh user even though the email already exists
        //    (happens when "Link identities" is off). Fall back to email lookup to prevent duplicates.
        const byEmail = await prisma.user.findUnique({ where: { email } });

        if (byEmail) {
          // Link: attach this supabaseId to the existing account
          dbUser = await prisma.user.update({
            where: { id: byEmail.id },
            data: { supabaseId: supaUser.id, avatarUrl: avatarUrl ?? byEmail.avatarUrl },
          });
        } else {
          // Genuinely new user — create account + workspace
          if (!(await isSignupAllowed(email))) return reply.status(403).send({ error: SIGNUPS_DISABLED_MESSAGE });
          isNew = true;
          dbUser = await prisma.user.create({
            data: { email, name, supabaseId: supaUser.id, avatarUrl, emailVerified: true },
          });
          const trialEndsAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
          const workspace = await prisma.workspace.create({
            data: {
              name: `${name}'s Workspace`,
              plan: "trialing",
              planStatus: "trialing",
              trialEndsAt,
              allowTrial: false,
              members: { create: { userId: dbUser.id, role: "owner" } },
            },
          });
          await prisma.user.update({ where: { id: dbUser.id }, data: { activeWorkspaceId: workspace.id } });
          sendWelcomeEmail(dbUser.email, dbUser.name ?? "there").catch(() => {});
        }
      } else {
        // Keep profile info fresh
        await prisma.user.update({ where: { id: dbUser.id }, data: { email, name, avatarUrl: avatarUrl ?? dbUser.avatarUrl } });
      }

      setAuthCookies(reply, accessToken, refreshToken);
      return reply.send({ isNew });
    } catch (err) {
      console.error("[google-session]", err);
      return reply.status(500).send({ error: "Auth failed" });
    }
  });

  // ── TikTok OAuth ──────────────────────────────────────────────────────────
  app.get("/auth/tiktok", { preHandler: [withAuth] }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const { from } = req.query as Record<string, string>;
    const nonce = randomBytes(32).toString("hex");
    await prisma.oAuthState.create({ data: { userId, nonce, expiresAt: new Date(Date.now() + 10 * 60 * 1000) } });
    const state = Buffer.from(JSON.stringify({ userId, from, nonce })).toString("base64url");
    const url = new URL("https://www.tiktok.com/v2/auth/authorize/");
    url.searchParams.set("client_key", TK_CLIENT_KEY);
    url.searchParams.set("scope", TK_SCOPES);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("redirect_uri", TK_REDIRECT_URI);
    url.searchParams.set("state", state);
    return reply.redirect(url.toString());
  });

  app.get("/auth/tiktok/callback", async (req, reply) => {
    const { code, state, error, error_description } = req.query as Record<string, string>;
    if (error) return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error: error_description ?? error }));
    if (!code || !state) return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error: "missing_code_or_state" }));

    let userId: string;
    let from: string | undefined;
    try {
      const decoded = JSON.parse(Buffer.from(state, "base64url").toString()) as { userId: string; from?: string; nonce?: string };
      userId = decoded.userId;
      from = decoded.from === "onboarding" ? "onboarding" : undefined;
      const nonce = decoded.nonce;
      if (!nonce) throw new Error("missing nonce");
      const storedState = await prisma.oAuthState.findUnique({ where: { nonce } });
      if (!storedState || storedState.userId !== userId || storedState.expiresAt < new Date()) {
        return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error: "invalid_or_expired_state" }));
      }
      await prisma.oAuthState.delete({ where: { nonce } });
    } catch {
      return reply.redirect(buildRedirect(`${WEB_URL}/accounts`, { error: "invalid_state" }));
    }

    const redirectBase = from === "onboarding" ? `${WEB_URL}/onboarding?step=2` : `${WEB_URL}/accounts`;

    let accessToken: string;
    let refreshToken: string;
    let expiresIn: number;
    let refreshExpiresIn: number;
    let openId: string;
    try {
      const tokenRes = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_key: TK_CLIENT_KEY,
          client_secret: TK_CLIENT_SECRET,
          code,
          grant_type: "authorization_code",
          redirect_uri: TK_REDIRECT_URI,
        }),
      });
      const tokenText = await tokenRes.text();
      if (!tokenRes.ok) throw new Error(tokenText);
      const tokenData = JSON.parse(tokenText) as {
        access_token?: string;
        expires_in?: number;
        refresh_token?: string;
        refresh_expires_in?: number;
        open_id?: string;
        error?: string;
        error_description?: string;
      };
      if (tokenData.error) throw new Error(tokenData.error_description ?? tokenData.error);
      if (!tokenData.access_token) throw new Error(`Unexpected token response: ${tokenText}`);
      accessToken = tokenData.access_token;
      refreshToken = tokenData.refresh_token ?? "";
      expiresIn = tokenData.expires_in ?? 86400;
      refreshExpiresIn = tokenData.refresh_expires_in ?? 31536000;
      openId = tokenData.open_id ?? "";
    } catch (err) {
      console.error("[tiktok oauth] token exchange error:", err);
      return reply.redirect(buildRedirect(redirectBase, { error: "token_exchange_failed" }));
    }

    let displayName = "tiktok-user";
    let avatarUrl: string | null = null;
    try {
      const profileRes = await fetch("https://open.tiktokapis.com/v2/user/info/?fields=open_id,avatar_url,display_name", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const profileData = await profileRes.json() as { data?: { user?: { open_id?: string; display_name?: string; avatar_url?: string } }; error?: { code?: string; message?: string } };
      displayName = profileData.data?.user?.display_name ?? displayName;
      avatarUrl = profileData.data?.user?.avatar_url ?? null;
    } catch (err) { console.warn("[tiktok oauth] profile fetch failed:", err); }
    avatarUrl = await downloadAndStoreAvatar(avatarUrl);

    const credentials = encryptTikTokCredentials(accessToken, refreshToken, openId, expiresIn, refreshExpiresIn);
    const expiresAt = new Date(Date.now() + expiresIn * 1000);
    const workspaceId = await getUserWorkspaceId(userId);
    if (workspaceId) {
      const roleBlocked = await requireAdminRole(userId, workspaceId);
      if (roleBlocked) return reply.redirect(buildRedirect(redirectBase, { error: roleBlocked.error }));
    }
    const existing = await prisma.account.findFirst({
      where: workspaceId ? { platform: "tiktok", displayName, workspaceId } : { platform: "tiktok", displayName, userId },
    });
    if (!existing && workspaceId) {
      const blocked = await enforcePlan(userId, workspaceId, "accounts");
      if (blocked) return reply.redirect(buildRedirect(redirectBase, { error: blocked.error }));
    }
    await prisma.account.upsert({
      where: { id: existing?.id ?? "new" },
      create: { platform: "tiktok", displayName, credentials, avatarUrl, expiresAt, userId, ...(workspaceId ? { workspaceId } : {}) },
      update: { credentials, avatarUrl, expiresAt },
    });

    console.log(`[tiktok oauth] connected ${displayName} → user ${userId}`);
    return reply.redirect(buildRedirect(redirectBase, { connected: "tiktok" }));
  });
}
