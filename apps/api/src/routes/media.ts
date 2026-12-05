import type { FastifyInstance } from "fastify";
import {
  ALLOWED_IMAGE_TYPES,
  MAX_IMAGE_SIZE_BYTES,
  type StorageAdapter,
} from "../lib/storage.js";
import { ALLOWED_VIDEO_TYPES, MAX_VIDEO_SIZE_BYTES } from "./upload.js";
import { withAuth, getUser, getWorkspaceId } from "../lib/auth/withAuth.js";
import { compressForPlatform } from "../lib/compress.js";
import { prisma } from "../lib/prisma.js";
import { enforcePlan, checkMediaStorageQuota } from "../lib/enforcePlan.js";
import { getPlan } from "../lib/plans.js";
import type { MediaAsset } from "@prisma/client";

const PAGE_SIZE = 50;
const MAX_TAGS = 20;
const MAX_TAG_LENGTH = 40;

export function isSupportedMediaType(mimeType: string): "image" | "video" | null {
  if (ALLOWED_VIDEO_TYPES.includes(mimeType)) return "video";
  if (ALLOWED_IMAGE_TYPES.includes(mimeType)) return "image";
  return null;
}

// Shared by direct upload and storage-provider import (Drive/Dropbox) — compresses images,
// stores the buffer, and creates the MediaAsset row.
export async function saveMediaAsset(
  storage: StorageAdapter,
  raw: Buffer,
  mimeType: string,
  filename: string,
  opts: { workspaceId: string; folderId?: string | null; uploadedBy: string },
): Promise<MediaAsset> {
  const kind = isSupportedMediaType(mimeType);
  if (!kind) throw new Error(`Unsupported file type: ${mimeType}`);

  if (kind === "video") {
    if (raw.length > MAX_VIDEO_SIZE_BYTES) {
      throw new Error(`Video too large: ${(raw.length / 1_000_000).toFixed(0)} MB. Maximum is 100 MB.`);
    }
    const url = await storage.upload(raw, mimeType);
    return prisma.mediaAsset.create({
      data: { workspaceId: opts.workspaceId, folderId: opts.folderId, url, filename, mimeType, size: raw.length, type: "video", uploadedBy: opts.uploadedBy },
    });
  }

  if (raw.length > MAX_IMAGE_SIZE_BYTES) {
    throw new Error(`File too large: ${(raw.length / 1_000_000).toFixed(2)} MB. Maximum is ${MAX_IMAGE_SIZE_BYTES / 1_000_000} MB.`);
  }
  const { buffer, mimeType: outMimeType } = await compressForPlatform(raw, mimeType, "library");
  const url = await storage.upload(buffer, outMimeType);
  return prisma.mediaAsset.create({
    data: { workspaceId: opts.workspaceId, folderId: opts.folderId, url, filename, mimeType: outMimeType, size: buffer.length, type: "image", uploadedBy: opts.uploadedBy },
  });
}

async function getStorageUsage(workspaceId: string): Promise<{ usedBytes: number; maxBytes: number | null }> {
  const { _sum } = await prisma.mediaAsset.aggregate({ where: { workspaceId }, _sum: { size: true } });
  const usedBytes = _sum.size ?? 0;
  if (process.env.ENABLE_BILLING !== "true") return { usedBytes, maxBytes: null };
  const workspace = await prisma.workspace.findUnique({ where: { id: workspaceId }, select: { plan: true } });
  const maxBytes = workspace ? getPlan(workspace.plan).maxMediaStorageMb * 1_000_000 : null;
  return { usedBytes, maxBytes };
}

export async function mediaRoutes(
  app: FastifyInstance,
  { storage }: { storage: StorageAdapter }
): Promise<void> {
  // List assets — filter by folder and/or tag
  app.get("/media", { preHandler: [withAuth] }, async (req, reply) => {
    const workspaceId = getWorkspaceId(req);
    const { folderId, tag, page } = req.query as { folderId?: string; tag?: string; page?: string };
    const pageNum = Math.max(1, parseInt(page ?? "1", 10) || 1);

    // Prisma's JSON array filtering isn't portable across SQLite/Postgres — a tag filter
    // is applied in app code, so it paginates the unfiltered set and may return fewer than
    // PAGE_SIZE matching rows on a page. Acceptable: tag browsing is a secondary path, and
    // doing it this way avoids loading the whole table for the common untagged case.
    const where = { workspaceId, ...(folderId ? { folderId } : {}) };
    const [assets, total] = await Promise.all([
      prisma.mediaAsset.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (pageNum - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
      prisma.mediaAsset.count({ where }),
    ]);
    const filtered = tag
      ? assets.filter((a) => (a.tags as string[]).includes(tag))
      : assets;

    // Usage total doesn't change across pages of the same list — only compute it on the first page.
    const [folders, storage_] = await Promise.all([
      prisma.mediaFolder.findMany({ where: { workspaceId }, orderBy: { name: "asc" } }),
      pageNum === 1 ? getStorageUsage(workspaceId) : Promise.resolve(undefined),
    ]);
    return reply.send({ assets: filtered, folders, page: pageNum, hasMore: pageNum * PAGE_SIZE < total, storage: storage_ });
  });

  app.post("/media/folders", { preHandler: [withAuth] }, async (req, reply) => {
    const workspaceId = getWorkspaceId(req);
    const { name } = req.body as { name?: string };
    if (!name?.trim()) return reply.status(400).send({ error: "name is required" });
    const folder = await prisma.mediaFolder.create({ data: { workspaceId, name: name.trim() } });
    return reply.status(201).send(folder);
  });

  app.delete("/media/folders/:id", { preHandler: [withAuth] }, async (req, reply) => {
    const workspaceId = getWorkspaceId(req);
    const { id } = req.params as { id: string };
    const folder = await prisma.mediaFolder.findFirst({ where: { id, workspaceId } });
    if (!folder) return reply.status(404).send({ error: "Folder not found" });
    await prisma.mediaFolder.delete({ where: { id } }); // assets' folderId set null via onDelete: SetNull
    return reply.status(204).send();
  });

  app.post("/media", { preHandler: [withAuth] }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const workspaceId = getWorkspaceId(req);
    const data = await req.file();

    if (!data) {
      return reply.status(400).send({ error: "No file uploaded — send as multipart field 'file'" });
    }

    if (!isSupportedMediaType(data.mimetype)) {
      return reply.status(400).send({
        error: `Unsupported file type: ${data.mimetype}. Allowed images: ${ALLOWED_IMAGE_TYPES.join(", ")}. Allowed videos: ${ALLOWED_VIDEO_TYPES.join(", ")}`,
      });
    }

    const { folderId } = (req.query as { folderId?: string }) ?? {};
    if (folderId) {
      const folder = await prisma.mediaFolder.findFirst({ where: { id: folderId, workspaceId } });
      if (!folder) return reply.status(404).send({ error: "Folder not found" });
    }

    const planErr = await enforcePlan(userId, workspaceId, "mediaAssets");
    if (planErr) return reply.status(402).send(planErr);

    const raw = await data.toBuffer();

    const storageErr = await checkMediaStorageQuota(workspaceId, raw.length);
    if (storageErr) return reply.status(402).send(storageErr);

    try {
      const asset = await saveMediaAsset(storage, raw, data.mimetype, data.filename, { workspaceId, folderId, uploadedBy: userId });
      return reply.status(201).send(asset);
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : "Upload failed" });
    }
  });

  app.patch("/media/:id", { preHandler: [withAuth] }, async (req, reply) => {
    const workspaceId = getWorkspaceId(req);
    const { id } = req.params as { id: string };
    const body = req.body as { folderId?: string | null; tags?: string[] };
    const folderId = body.folderId === "" ? null : body.folderId;
    const { tags } = body;

    const existing = await prisma.mediaAsset.findFirst({ where: { id, workspaceId } });
    if (!existing) return reply.status(404).send({ error: "Asset not found" });

    if (folderId) {
      const folder = await prisma.mediaFolder.findFirst({ where: { id: folderId, workspaceId } });
      if (!folder) return reply.status(404).send({ error: "Folder not found" });
    }

    if (tags !== undefined) {
      if (!Array.isArray(tags) || tags.length > MAX_TAGS || tags.some((t) => typeof t !== "string" || !t.trim() || t.length > MAX_TAG_LENGTH)) {
        return reply.status(400).send({ error: `tags must be an array of up to ${MAX_TAGS} non-empty strings, ${MAX_TAG_LENGTH} characters max each` });
      }
    }

    const asset = await prisma.mediaAsset.update({
      where: { id },
      data: {
        ...(folderId !== undefined ? { folderId } : {}),
        ...(tags !== undefined ? { tags: tags.map((t) => t.trim()) } : {}),
      },
    });
    return reply.send(asset);
  });

  app.delete("/media/bulk", { preHandler: [withAuth] }, async (req, reply) => {
    const workspaceId = getWorkspaceId(req);
    const { ids } = req.body as { ids?: string[] };
    if (!ids?.length) return reply.status(400).send({ error: "ids is required" });
    if (ids.length > 100) return reply.status(400).send({ error: "Delete at most 100 assets at a time" });

    const assets = await prisma.mediaAsset.findMany({ where: { id: { in: ids }, workspaceId } });
    // Cap concurrency so a 100-item batch doesn't burst 100 parallel calls at a remote storage provider (Supabase/R2).
    const DELETE_CONCURRENCY = 10;
    for (let i = 0; i < assets.length; i += DELETE_CONCURRENCY) {
      await Promise.all(assets.slice(i, i + DELETE_CONCURRENCY).map((a) => storage.delete(a.url).catch(() => {})));
    }
    await prisma.mediaAsset.deleteMany({ where: { id: { in: assets.map((a) => a.id) } } });
    return reply.send({ deleted: assets.length });
  });

  app.delete("/media/:id", { preHandler: [withAuth] }, async (req, reply) => {
    const workspaceId = getWorkspaceId(req);
    const { id } = req.params as { id: string };
    const asset = await prisma.mediaAsset.findFirst({ where: { id, workspaceId } });
    if (!asset) return reply.status(404).send({ error: "Asset not found" });
    try {
      await storage.delete(asset.url);
    } catch {
      // Best-effort — don't fail if file is already gone
    }
    await prisma.mediaAsset.delete({ where: { id } });
    return reply.status(204).send();
  });
}
