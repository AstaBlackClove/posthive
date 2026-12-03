/**
 * OAuth 2.0 Authorization Code + PKCE server for the Posthive MCP connector.
 *
 * Claude.ai (and other MCP clients) discover this via:
 *   GET /.well-known/oauth-authorization-server
 *
 * Flow:
 *   1. Claude.ai → GET /oauth/authorize  → redirect to frontend /mcp-connect
 *   2. User approves in browser          → frontend POST /oauth/approve
 *   3. API stores code, redirects back   → Claude.ai lands on callback URL
 *   4. Claude.ai → POST /oauth/token     → receives a Posthive API key as access_token
 *   5. All /mcp calls use that token     → existing withApiKey middleware handles it
 */

import crypto from "crypto";
import type { FastifyInstance } from "fastify";
import { Redis } from "ioredis";
import { prisma } from "../lib/prisma.js";
import { generateApiKey } from "../lib/auth/withApiKey.js";
import { withAuth, getUser } from "../lib/auth/withAuth.js";

// ─── Redis-backed code store (5-min TTL) ─────────────────────────────────────
// Uses Redis so codes survive Railway restarts and work across instances.
// OAuth clients are persisted in DB (OAuthClient table).

interface PendingCode {
  userId: string;
  redirectUri: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  clientName: string;
}

const CODE_TTL_SECONDS = 5 * 60;

// enableOfflineQueue left at its default (true): with lazyConnect, the very first
// command can arrive before the connection finishes — queue it instead of throwing.
const redis = new Redis(process.env.REDIS_URL!, { lazyConnect: true });

async function storeCode(code: string, data: PendingCode): Promise<void> {
  await redis.set(`oauth:code:${code}`, JSON.stringify(data), "EX", CODE_TTL_SECONDS);
}

async function getCode(code: string): Promise<PendingCode | null> {
  const raw = await redis.get(`oauth:code:${code}`);
  return raw ? (JSON.parse(raw) as PendingCode) : null;
}

async function deleteCode(code: string): Promise<void> {
  await redis.del(`oauth:code:${code}`);
}

function verifyPkce(verifier: string, challenge: string, method: string): boolean {
  if (method !== "S256") return false; // only S256 accepted
  const hash = crypto.createHash("sha256").update(verifier).digest("base64url");
  return hash === challenge;
}

// ─── Routes ───────────────────────────────────────────────────────────────────

export async function oauthRoutes(app: FastifyInstance): Promise<void> {
  const API_URL = (process.env.PUBLIC_API_URL ?? process.env.API_URL ?? `http://localhost:${process.env.PORT ?? 3001}`).replace(/\/$/, "");
  const WEB_URL = (process.env.WEB_URL ?? "http://localhost:3000").replace(/\/$/, "");

  // Parse application/x-www-form-urlencoded for /oauth/token and /oauth/revoke
  app.addContentTypeParser("application/x-www-form-urlencoded", { parseAs: "string" }, (_req, body, done) => {
    try {
      const parsed = Object.fromEntries(new URLSearchParams(body as string));
      done(null, parsed);
    } catch (e) {
      done(e as Error, undefined);
    }
  });

  // ── ChatGPT plugin domain verification ────────────────────────────────────
  // Token is set via OPENAI_APPS_CHALLENGE env var during ChatGPT plugin submission.
  app.get("/.well-known/openai-apps-challenge", async (_req, reply) => {
    const token = process.env.OPENAI_APPS_CHALLENGE;
    if (!token) return reply.status(404).send({ error: "not configured" });
    return reply.type("text/plain").send(token);
  });

  // ── Muse MCP connector domain verification ─────────────────────────────────
  // Token comes from the URL itself during Muse's MCP submission flow — just echo it back.
  app.get("/.well-known/muse-challenge/:token", async (req, reply) => {
    const { token } = req.params as { token: string };
    return reply.type("text/plain").send(`muse-challenge=${token}`);
  });

  // ── Discovery ──────────────────────────────────────────────────────────────
  app.get("/.well-known/oauth-authorization-server", async (_req, reply) => {
    return reply.send({
      issuer: API_URL,
      authorization_endpoint: `${API_URL}/oauth/authorize`,
      token_endpoint: `${API_URL}/oauth/token`,
      revocation_endpoint: `${API_URL}/oauth/revoke`,
      registration_endpoint: `${API_URL}/oauth/register`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
    });
  });

  // ── Dynamic client registration (RFC 7591) — Claude.ai calls this first ───
  // Rate-limited to 10 registrations per IP per minute (see index.ts global limiter).
  app.post("/oauth/register", {
    config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
  }, async (req, reply) => {
    const body = (req.body ?? {}) as Record<string, unknown>;

    const redirectUris = Array.isArray(body.redirect_uris)
      ? (body.redirect_uris as string[]).filter((u) => {
          try { const p = new URL(u); return p.protocol === "https:" || p.hostname === "localhost"; }
          catch { return false; }
        })
      : [];

    // Require at least one valid redirect_uri — prevents phishing clients that
    // rely on redirect_uri being validated only at authorize time.
    if (redirectUris.length === 0) {
      return reply.status(400).send({
        error: "invalid_client_metadata",
        error_description: "At least one valid redirect_uri (https or localhost) is required.",
      });
    }

    const clientId = `posthive_${crypto.randomBytes(16).toString("hex")}`;
    const clientName = typeof body.client_name === "string" && body.client_name.trim() ? body.client_name.trim() : "MCP Client";
    await prisma.oAuthClient.create({ data: { id: clientId, clientName, redirectUris } });

    return reply.status(201).send({
      client_id: clientId,
      client_secret_expires_at: 0,  // never expires
      redirect_uris: redirectUris,
      grant_types: ["authorization_code"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      client_name: clientName,
    });
  });

  // ── Authorization — redirect to frontend approve page ──────────────────────
  app.get("/oauth/authorize", async (req, reply) => {
    const q = req.query as Record<string, string>;
    const { redirect_uri, state, code_challenge, code_challenge_method, client_id } = q;

    if (!redirect_uri) return reply.status(400).send({ error: "redirect_uri is required" });
    if (!code_challenge) return reply.status(400).send({ error: "PKCE code_challenge is required" });

    // Validate redirect_uri against registered client.
    // Require client_id — unregistered clients cannot initiate the flow.
    if (!client_id) {
      return reply.status(400).send({ error: "invalid_request", error_description: "client_id is required" });
    }
    let client = await prisma.oAuthClient.findUnique({ where: { id: client_id } });
    if (!client) {
      // Auto-register if redirect_uri is from a known trusted MCP host.
      // Handles stale cached client_ids from ChatGPT/Claude.ai that skip /oauth/register.
      const TRUSTED_HOSTS = ["chatgpt.com", "claude.ai", "chat.openai.com"];
      let parsedUri: URL;
      try { parsedUri = new URL(redirect_uri); } catch {
        return reply.status(400).send({ error: "invalid_request", error_description: "invalid redirect_uri" });
      }
      const isTrusted = TRUSTED_HOSTS.some(h => parsedUri.hostname === h || parsedUri.hostname.endsWith(`.${h}`));
      if (!isTrusted) {
        return reply.status(400).send({ error: "invalid_client", error_description: "Unknown client_id — register first via /oauth/register" });
      }
      // Upsert so concurrent requests don't race
      client = await prisma.oAuthClient.upsert({
        where: { id: client_id },
        create: { id: client_id, clientName: "MCP Client", redirectUris: [redirect_uri] },
        update: {},
      });
    }
    const registeredUris = client.redirectUris as string[];
    if (registeredUris.length > 0 && !registeredUris.includes(redirect_uri)) {
      return reply.status(400).send({ error: "invalid_request", error_description: "redirect_uri not registered for this client" });
    }

    const params = new URLSearchParams({
      redirect_uri,
      code_challenge,
      code_challenge_method: code_challenge_method ?? "S256",
      ...(state ? { state } : {}),
      ...(client_id ? { client_id } : {}),
    });

    return reply.redirect(`${WEB_URL}/mcp-connect?${params}`);
  });

  // ── Approve — called by frontend after user clicks Allow ───────────────────
  app.post("/oauth/approve", { preHandler: [withAuth] }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const body = req.body as Record<string, string>;
    const { redirect_uri, state, code_challenge, code_challenge_method, client_id } = body;

    if (!redirect_uri || !code_challenge) {
      return reply.status(400).send({ error: "redirect_uri and code_challenge are required" });
    }
    if (!client_id) {
      return reply.status(400).send({ error: "invalid_request", error_description: "client_id is required" });
    }

    // Validate redirect_uri against the registered client — same check /oauth/authorize
    // performs. Without this, /oauth/approve could be reached directly (bypassing
    // /oauth/authorize) with an attacker-controlled redirect_uri, handing them an
    // authorization code — and from it a full API key — for the approving user.
    const registeredClient = await prisma.oAuthClient.findUnique({ where: { id: client_id } });
    if (!registeredClient) {
      return reply.status(400).send({ error: "invalid_client", error_description: "Unknown client_id" });
    }
    const registeredUris = registeredClient.redirectUris as string[];
    if (registeredUris.length > 0 && !registeredUris.includes(redirect_uri)) {
      return reply.status(400).send({ error: "invalid_request", error_description: "redirect_uri not registered for this client" });
    }
    const clientName = registeredClient.clientName || "MCP connector";

    const code = crypto.randomBytes(32).toString("base64url");
    await storeCode(code, {
      userId,
      redirectUri: redirect_uri,
      codeChallenge: code_challenge,
      codeChallengeMethod: code_challenge_method ?? "S256",
      clientName,
    });

    const callbackUrl = new URL(redirect_uri);
    callbackUrl.searchParams.set("code", code);
    if (state) callbackUrl.searchParams.set("state", state);

    return reply.send({ redirect: callbackUrl.toString() });
  });

  // ── Token — exchange code + PKCE verifier for an API key ──────────────────
  app.post("/oauth/token", async (req, reply) => {
    // Claude.ai may send as form-encoded or JSON
    const body = req.body as Record<string, string>;
    const { grant_type, code, code_verifier, redirect_uri } = body;

    if (grant_type !== "authorization_code") {
      return reply.status(400).send({ error: "unsupported_grant_type" });
    }
    if (!code || !code_verifier || !redirect_uri) {
      return reply.status(400).send({ error: "invalid_request", error_description: "code, code_verifier, and redirect_uri are required" });
    }

    const stored = await getCode(code);
    if (!stored) {
      return reply.status(400).send({ error: "invalid_grant", error_description: "Authorization code expired or invalid" });
    }
    if (stored.redirectUri !== redirect_uri) {
      return reply.status(400).send({ error: "invalid_grant", error_description: "redirect_uri does not match" });
    }
    if (!verifyPkce(code_verifier, stored.codeChallenge, stored.codeChallengeMethod)) {
      return reply.status(400).send({ error: "invalid_grant", error_description: "PKCE verification failed" });
    }

    await deleteCode(code);

    // Issue a new API key scoped to this user + their active workspace
    const { raw, hash, prefix } = generateApiKey();
    const userWorkspace = await prisma.user.findUnique({
      where: { id: stored.userId },
      select: { activeWorkspaceId: true },
    });
    await prisma.apiKey.create({
      data: {
        userId: stored.userId,
        workspaceId: userWorkspace?.activeWorkspaceId ?? null,
        keyHash: hash,
        prefix,
        name: `${stored.clientName} (MCP)`,
      },
    });

    return reply.send({
      access_token: raw,
      token_type: "bearer",
      scope: "mcp",
    });
  });

  // ── Revoke — called when user disconnects in Claude.ai ────────────────────
  app.post("/oauth/revoke", async (req, reply) => {
    const body = req.body as Record<string, string>;
    const token = body.token;
    if (!token) return reply.send({ ok: true }); // RFC 7009 — always 200

    const keyHash = crypto.createHash("sha256").update(token).digest("hex");
    await prisma.apiKey.updateMany({
      where: { keyHash },
      data: { revokedAt: new Date() },
    }).catch(() => {});

    return reply.send({ ok: true });
  });
}
