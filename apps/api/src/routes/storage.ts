import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { withAuth, getUser, getWorkspaceId } from "../lib/auth/withAuth.js";
import { prisma } from "../lib/prisma.js";
import { encrypt, decrypt } from "../lib/encryption.js";
import { saveMediaAsset, isSupportedMediaType } from "./media.js";
import type { StorageAdapter } from "../lib/storage.js";
import { enforcePlan, checkMediaStorageQuota } from "../lib/enforcePlan.js";

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID ?? "";
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET ?? "";
const GOOGLE_DRIVE_REDIRECT_URI = process.env.GOOGLE_DRIVE_REDIRECT_URI ?? "http://localhost:3001/storage/callback/google-drive";
const WEB_URL = process.env.WEB_URL ?? "http://localhost:3000";
const TOKEN_URL_GOOGLE = "https://oauth2.googleapis.com/token";

interface DriveCredentials {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

// CSRF nonce for the connect flow — mirrors auth.ts's googlePkceStore pattern (in-memory, 10-min TTL).
const driveStateStore = new Map<string, { workspaceId: string; expiresAt: number }>();

export async function getFreshAccessToken(conn: { id: string; credentials: string }): Promise<string> {
  const creds = JSON.parse(decrypt(conn.credentials)) as DriveCredentials;
  if (creds.expiresAt > Date.now() + 60_000) return creds.accessToken;

  const tokenRes = await fetch(TOKEN_URL_GOOGLE, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: creds.refreshToken,
      client_id: GOOGLE_CLIENT_ID,
      client_secret: GOOGLE_CLIENT_SECRET,
      grant_type: "refresh_token",
    }).toString(),
  });
  const tokenData = await tokenRes.json() as { access_token?: string; expires_in?: number };
  if (!tokenData.access_token) throw new Error("Failed to refresh Google Drive token");

  const updated: DriveCredentials = { ...creds, accessToken: tokenData.access_token, expiresAt: Date.now() + (tokenData.expires_in ?? 3600) * 1000 };
  await prisma.storageConnection.update({ where: { id: conn.id }, data: { credentials: encrypt(JSON.stringify(updated)) } });
  return tokenData.access_token;
}

export async function storageRoutes(
  app: FastifyInstance,
  { storage }: { storage: StorageAdapter }
): Promise<void> {
  app.get("/storage", { preHandler: [withAuth] }, async (req, reply) => {
    const workspaceId = getWorkspaceId(req);
    const connections = await prisma.storageConnection.findMany({
      where: { workspaceId },
      select: { id: true, provider: true, accountEmail: true, createdAt: true },
    });
    return reply.send({ connections });
  });

  app.get("/storage/connect/google-drive", { preHandler: [withAuth] }, async (req, reply) => {
    if (!GOOGLE_CLIENT_ID) return reply.status(503).send({ error: "Google OAuth not configured" });
    const workspaceId = getWorkspaceId(req);

    const nonce = randomBytes(16).toString("hex");
    const now = Date.now();
    for (const [k, v] of driveStateStore) if (v.expiresAt < now) driveStateStore.delete(k);
    driveStateStore.set(nonce, { workspaceId, expiresAt: now + 10 * 60 * 1000 });

    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.searchParams.set("client_id", GOOGLE_CLIENT_ID);
    url.searchParams.set("redirect_uri", GOOGLE_DRIVE_REDIRECT_URI);
    url.searchParams.set("scope", "https://www.googleapis.com/auth/drive.file email");
    url.searchParams.set("response_type", "code");
    url.searchParams.set("access_type", "offline");
    url.searchParams.set("prompt", "consent");
    url.searchParams.set("state", nonce);
    return reply.redirect(url.toString());
  });

  app.get("/storage/callback/google-drive", async (req, reply) => {
    const { code, state, error } = req.query as Record<string, string>;
    const errorRedirect = `${WEB_URL}/media?storageError=google-drive`;
    if (error || !code || !state) return reply.redirect(errorRedirect);

    const pending = driveStateStore.get(state);
    driveStateStore.delete(state);
    if (!pending || pending.expiresAt < Date.now()) return reply.redirect(errorRedirect);

    try {
      const tokenRes = await fetch(TOKEN_URL_GOOGLE, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: GOOGLE_CLIENT_ID,
          client_secret: GOOGLE_CLIENT_SECRET,
          redirect_uri: GOOGLE_DRIVE_REDIRECT_URI,
          grant_type: "authorization_code",
        }).toString(),
      });
      const tokenData = await tokenRes.json() as { access_token?: string; refresh_token?: string; expires_in?: number };
      if (!tokenData.access_token) return reply.redirect(errorRedirect);

      const profileRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      const profile = await profileRes.json() as { email?: string };

      const existing = await prisma.storageConnection.findUnique({
        where: { workspaceId_provider: { workspaceId: pending.workspaceId, provider: "google-drive" } },
      });
      // Google only returns refresh_token on first consent for a given account — reuse the stored one on reconnect.
      const refreshToken = tokenData.refresh_token ?? (existing ? (JSON.parse(decrypt(existing.credentials)) as DriveCredentials).refreshToken : undefined);
      if (!refreshToken) return reply.redirect(errorRedirect);

      const credentials = encrypt(JSON.stringify({
        accessToken: tokenData.access_token,
        refreshToken,
        expiresAt: Date.now() + (tokenData.expires_in ?? 3600) * 1000,
      } satisfies DriveCredentials));

      await prisma.storageConnection.upsert({
        where: { workspaceId_provider: { workspaceId: pending.workspaceId, provider: "google-drive" } },
        create: { workspaceId: pending.workspaceId, provider: "google-drive", credentials, accountEmail: profile.email ?? null },
        update: { credentials, accountEmail: profile.email ?? null },
      });

      return reply.redirect(`${WEB_URL}/media?storageConnected=google-drive`);
    } catch (err) {
      console.error("[storage/google-drive callback]", err);
      return reply.redirect(errorRedirect);
    }
  });

  app.delete("/storage/:id", { preHandler: [withAuth] }, async (req, reply) => {
    const workspaceId = getWorkspaceId(req);
    const { id } = req.params as { id: string };
    const conn = await prisma.storageConnection.findFirst({ where: { id, workspaceId } });
    if (!conn) return reply.status(404).send({ error: "Connection not found" });
    await prisma.storageConnection.delete({ where: { id } });
    return reply.status(204).send();
  });

  // Fresh access token for the Google Picker widget — drive.file scope, so it can only see
  // files the user explicitly picks in the dialog. Safe to hand to the browser.
  app.get("/storage/google-drive/picker-token", { preHandler: [withAuth] }, async (req, reply) => {
    const workspaceId = getWorkspaceId(req);
    const conn = await prisma.storageConnection.findUnique({
      where: { workspaceId_provider: { workspaceId, provider: "google-drive" } },
    });
    if (!conn) return reply.status(404).send({ error: "Google Drive not connected" });

    const accessToken = await getFreshAccessToken(conn);
    return reply.send({ accessToken, apiKey: process.env.GOOGLE_PICKER_API_KEY ?? "", clientId: GOOGLE_CLIENT_ID });
  });

  app.post("/storage/google-drive/import", { preHandler: [withAuth] }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const workspaceId = getWorkspaceId(req);
    const { fileId, folderId } = req.body as { fileId?: string; folderId?: string };
    if (!fileId) return reply.status(400).send({ error: "fileId is required" });

    const conn = await prisma.storageConnection.findUnique({
      where: { workspaceId_provider: { workspaceId, provider: "google-drive" } },
    });
    if (!conn) return reply.status(404).send({ error: "Google Drive not connected" });

    if (folderId) {
      const folder = await prisma.mediaFolder.findFirst({ where: { id: folderId, workspaceId } });
      if (!folder) return reply.status(404).send({ error: "Folder not found" });
    }

    const planErr = await enforcePlan(userId, workspaceId, "mediaAssets");
    if (planErr) return reply.status(402).send(planErr);

    const accessToken = await getFreshAccessToken(conn);

    const metaRes = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?fields=name,mimeType`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!metaRes.ok) return reply.status(502).send({ error: "Could not read file from Google Drive" });
    const meta = await metaRes.json() as { name: string; mimeType: string };

    if (!isSupportedMediaType(meta.mimeType)) {
      return reply.status(400).send({ error: `Unsupported file type: ${meta.mimeType}` });
    }

    const fileRes = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!fileRes.ok) return reply.status(502).send({ error: "Could not download file from Google Drive" });
    const raw = Buffer.from(await fileRes.arrayBuffer());

    const storageErr = await checkMediaStorageQuota(workspaceId, raw.length);
    if (storageErr) return reply.status(402).send(storageErr);

    try {
      const asset = await saveMediaAsset(storage, raw, meta.mimeType, meta.name, { workspaceId, folderId, uploadedBy: userId });
      return reply.status(201).send(asset);
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : "Import failed" });
    }
  });
}
