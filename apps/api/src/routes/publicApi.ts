import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma.js";
import type { FastifyReply, FastifyRequest } from "fastify";
import { withApiKey, canUseApi } from "../lib/auth/withApiKey.js";
import { schedulePostJob, postJobQueue } from "../lib/queue.js";
import { compressForPlatform } from "../lib/compress.js";
import { ALLOWED_IMAGE_TYPES, type StorageAdapter } from "../lib/storage.js";
import { checkTextLimits, formatTextLimitError } from "../lib/platformLimits.js";
import { validatePlatformContent, validateStoredContent, type StoredContent } from "../lib/platformValidation.js";
import { imageLimitError, enforcePlan } from "../lib/enforcePlan.js";
import { findDeadMediaUrl } from "../lib/mediaFormat.js";
import { getOwnedInstagramAccount, resolveMediaTarget, validateCreateRuleInput, MAX_MESSAGE_LENGTH, type CreateRuleInput } from "./autoReplyRules.js";

// Checked on every request, not just at key creation: a key made on Pro must stop
// working once the plan is cancelled, on hold, or downgraded.
async function withApiGate(req: FastifyRequest, reply: FastifyReply): Promise<void> {
  const user = req.apiKeyUser!;
  if (!canUseApi(user.plan, user.planStatus)) {
    return reply.status(403).send({
      error: "API access requires an active Pro or Team plan. Upgrade at posthive.co/billing",
      code: "PLAN_REQUIRED",
    });
  }
}
const preHandler = [withApiKey, withApiGate];

const ALLOWED_VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/mov"];

// Normalize perAccount: accepts keyed object OR array [{accountId, text, commentText}] (Make.com format)
function normalizePerAccount(
  raw: Record<string, { text?: string; commentText?: string }> | Array<{ accountId: string; text?: string; commentText?: string }>
): Record<string, { text?: string; commentText?: string }> {
  if (Array.isArray(raw)) {
    return Object.fromEntries(raw.map(({ accountId, ...rest }) => [accountId, rest]));
  }
  return raw;
}
const MAX_VIDEO_SIZE_BYTES = 100_000_000;


export async function publicApiRoutes(
  app: FastifyInstance,
  { storage }: { storage: StorageAdapter }
): Promise<void> {
  // GET /api/v1/me — identify the authenticated user (used by CLI/MCP login)
  app.get("/api/v1/me", { preHandler }, async (req, reply) => {
    const { id: userId, workspaceId, plan, planStatus } = req.apiKeyUser!;
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, name: true },
    });
    if (!user) return reply.status(404).send({ error: "User not found" });
    return reply.send({ user: { ...user, plan, planStatus, workspaceId } });
  });

  // GET /api/v1/accounts — list connected social accounts
  app.get("/api/v1/accounts", { preHandler }, async (req, reply) => {
    const { workspaceId } = req.apiKeyUser!;
    const accounts = await prisma.account.findMany({
      where: { workspaceId },
      select: { id: true, platform: true, displayName: true, avatarUrl: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    });
    return reply.send({ accounts });
  });

  // POST /api/v1/posts — schedule or draft a post
  app.post("/api/v1/posts", { preHandler }, async (req, reply) => {
    const { id: userId, workspaceId } = req.apiKeyUser!;
    const body = req.body as {
      content: string;
      accountIds: string[];
      scheduledFor?: string;
      draft?: boolean;
      commentText?: string;
      images?: string[];
      altTexts?: string[];
      mediaType?: "post" | "reel" | "story";
      youtubeType?: "short" | "video";
      dryRun?: boolean;
      perAccount?: Record<string, { text?: string; commentText?: string }> | Array<{ accountId: string; text?: string; commentText?: string }>;
      repeatInterval?: "daily" | "weekly" | "monthly";
      repeatEndsAt?: string;
      tiktokPrivacyLevel?: string;
      tiktokTitle?: string;
      tiktokDisableComment?: boolean;
      tiktokDisableDuet?: boolean;
      tiktokDisableStitch?: boolean;
      tiktokBrandedContent?: boolean;
      tiktokYourBrand?: boolean;
      instagramTrialReel?: boolean;
      instagramTrialGraduation?: "MANUAL" | "SS_PERFORMANCE";
      instagramCoverUrl?: string;
    };

    if (!body.content?.trim()) return reply.status(400).send({ error: "content is required" });
    if (typeof body.content !== "string" || body.content.length > 50_000)
      return reply.status(400).send({ error: "content must be a string under 50,000 characters" });
    if (!Array.isArray(body.accountIds) || body.accountIds.length === 0)
      return reply.status(400).send({ error: "accountIds must be a non-empty array" });
    if (body.accountIds.length > 50)
      return reply.status(400).send({ error: "accountIds must contain at most 50 accounts" });
    if (body.images && (!Array.isArray(body.images) || body.images.length > 10))
      return reply.status(400).send({ error: "images must be an array of at most 10 URLs" });

    const isDraft = body.draft === true;

    // scheduledFor required unless saving as draft
    let scheduledFor: Date | null = null;
    if (!isDraft) {
      if (!body.scheduledFor) return reply.status(400).send({ error: "scheduledFor is required when draft is false" });
      scheduledFor = new Date(body.scheduledFor);
      if (isNaN(scheduledFor.getTime()) || scheduledFor <= new Date())
        return reply.status(400).send({ error: "scheduledFor must be a future ISO date string" });
    }

    if (body.mediaType && !["post", "reel", "story"].includes(body.mediaType))
      return reply.status(400).send({ error: "mediaType must be 'post', 'reel', or 'story'" });

    if (body.youtubeType && !["short", "video"].includes(body.youtubeType))
      return reply.status(400).send({ error: "youtubeType must be 'short' or 'video'" });

    if (body.instagramTrialGraduation && !["MANUAL", "SS_PERFORMANCE"].includes(body.instagramTrialGraduation))
      return reply.status(400).send({ error: "instagramTrialGraduation must be 'MANUAL' or 'SS_PERFORMANCE'" });

    const accounts = await prisma.account.findMany({
      where: { id: { in: body.accountIds }, workspaceId },
      select: { id: true, platform: true },
    });
    if (accounts.length !== body.accountIds.length)
      return reply.status(400).send({ error: "One or more accountIds are invalid" });

    const normalizedPerAccount = body.perAccount ? normalizePerAccount(body.perAccount) : undefined;
    const textViolations = checkTextLimits(accounts.map((a) => ({
      platform: a.platform,
      text: normalizedPerAccount?.[a.id]?.text ?? body.content,
      commentText: normalizedPerAccount?.[a.id]?.commentText ?? body.commentText,
    })));
    if (textViolations.length) {
      return reply.status(400).send({ error: formatTextLimitError(textViolations), code: "TEXT_LIMIT", violations: textViolations });
    }

    const mediaError = validatePlatformContent(accounts, {
      text: body.content,
      images: body.images ?? [],
      mediaType: body.mediaType,
      tiktokPrivacyLevel: body.tiktokPrivacyLevel,
      commentText: body.commentText,
      perAccountText: Object.fromEntries(Object.entries(normalizedPerAccount ?? {}).map(([k, v]) => [k, v?.text])),
      perAccountComment: Object.fromEntries(Object.entries(normalizedPerAccount ?? {}).map(([k, v]) => [k, v?.commentText])),
    });
    if (mediaError) return reply.status(400).send({ error: mediaError, code: "MEDIA_REQUIREMENT" });
    const imgErr = await imageLimitError(workspaceId, (body.images ?? []).length);
    if (imgErr) return reply.status(402).send(imgErr);
    if (body.images?.length) {
      const deadUrl = await findDeadMediaUrl(body.images);
      if (deadUrl) return reply.status(400).send({ error: `This image or video is no longer available: ${deadUrl}`, code: "MEDIA_UNREACHABLE" });
    }

    const contentPayload = JSON.stringify({
      text: body.content,
      mediaUrls: body.images ?? [],
      ...(body.altTexts?.length ? { altTexts: body.altTexts } : {}),
      ...(body.mediaType ? { mediaType: body.mediaType } : {}),
      ...(body.youtubeType ? { youtubeType: body.youtubeType } : {}),
      ...(normalizedPerAccount ? { perAccount: normalizedPerAccount } : {}),
      ...(body.tiktokPrivacyLevel ? { tiktokPrivacyLevel: body.tiktokPrivacyLevel } : {}),
      ...(body.tiktokTitle ? { tiktokTitle: body.tiktokTitle } : {}),
      ...(body.tiktokDisableComment !== undefined ? { tiktokDisableComment: body.tiktokDisableComment } : {}),
      ...(body.tiktokDisableDuet !== undefined ? { tiktokDisableDuet: body.tiktokDisableDuet } : {}),
      ...(body.tiktokDisableStitch !== undefined ? { tiktokDisableStitch: body.tiktokDisableStitch } : {}),
      ...(body.tiktokBrandedContent !== undefined ? { tiktokBrandedContent: body.tiktokBrandedContent } : {}),
      ...(body.tiktokYourBrand !== undefined ? { tiktokYourBrand: body.tiktokYourBrand } : {}),
    });

    const job = await prisma.postJob.create({
      data: {
        userId,
        workspaceId,
        scheduledFor: scheduledFor ?? new Date(0),
        status: isDraft ? "draft" : "pending",
        content: contentPayload,
        commentText: body.commentText ?? null,
        dryRun: body.dryRun ?? false,
        repeatInterval: body.repeatInterval ?? null,
        repeatEndsAt: body.repeatEndsAt ? new Date(body.repeatEndsAt) : null,
        targets: {
          create: body.accountIds.map((accountId) => ({ accountId })),
        },
      },
      include: {
        targets: { select: { id: true, accountId: true, status: true } },
      },
    });

    if (!isDraft) await schedulePostJob(job.id, scheduledFor!);

    // Mark uploaded files as claimed so the orphan cron leaves them alone.
    // Matched by URL only — the uploader and the job creator can differ in a team workspace.
    if (body.images?.length) {
      await prisma.upload.updateMany({
        where: { url: { in: body.images } },
        data: { claimedAt: new Date() },
      });
    }

    return reply.status(201).send({
      id: job.id,
      scheduledFor: isDraft ? null : job.scheduledFor,
      status: job.status,
      draft: isDraft,
      dryRun: job.dryRun,
      targets: job.targets,
    });
  });

  // GET /api/v1/posts — list scheduled/completed posts
  app.get("/api/v1/posts", { preHandler }, async (req, reply) => {
    const { workspaceId } = req.apiKeyUser!;
    const { status, limit: limitStr, cursor } = req.query as {
      status?: string;
      limit?: string;
      cursor?: string;
    };

    const VALID_STATUSES = ["pending", "draft", "running", "done", "failed"] as const;
    const statusFilter = status && (VALID_STATUSES as readonly string[]).includes(status) ? status : undefined;

    const take = Math.min(Number(limitStr ?? 20), 100);

    // Decode cursor: "scheduledFor_ISO|id"
    let cursorFilter = {};
    if (cursor) {
      const sep = cursor.lastIndexOf("|");
      if (sep !== -1) {
        const cursorDate = cursor.slice(0, sep);
        const cursorId = cursor.slice(sep + 1);
        cursorFilter = {
          OR: [
            { scheduledFor: { lt: new Date(cursorDate) } },
            { scheduledFor: new Date(cursorDate), id: { lt: cursorId } },
          ],
        };
      }
    }

    const jobs = await prisma.postJob.findMany({
      where: {
        workspaceId,
        ...(statusFilter ? { status: statusFilter } : {}),
        ...cursorFilter,
      },
      orderBy: [{ scheduledFor: "desc" }, { id: "desc" }],
      take,
      include: {
        targets: { select: { id: true, accountId: true, status: true, error: true } },
      },
    });

    const last = jobs.length === take ? jobs[jobs.length - 1] : null;
    const nextCursor = last?.scheduledFor ? `${last.scheduledFor.toISOString()}|${last.id}` : null;

    return reply.send({
      posts: jobs.map((j) => ({
        id: j.id,
        scheduledFor: j.scheduledFor,
        status: j.status,
        content: JSON.parse(j.content).text,
        targets: j.targets,
      })),
      nextCursor,
    });
  });

  // GET /api/v1/posts/:id — get a single post
  app.get("/api/v1/posts/:id", { preHandler }, async (req, reply) => {
    const { workspaceId } = req.apiKeyUser!;
    const { id } = req.params as { id: string };

    const job = await prisma.postJob.findFirst({
      where: { id, workspaceId },
      include: { targets: { select: { id: true, accountId: true, status: true, error: true, platformPostId: true, permalink: true } } },
    });
    if (!job) return reply.status(404).send({ error: "Post not found" });

    return reply.send({
      id: job.id,
      scheduledFor: job.scheduledFor,
      status: job.status,
      content: JSON.parse(job.content).text,
      commentText: job.commentText,
      targets: job.targets,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
    });
  });

  // PATCH /api/v1/posts/:id — reschedule or update a pending post
  app.patch("/api/v1/posts/:id", { preHandler }, async (req, reply) => {
    const { id: userId, workspaceId } = req.apiKeyUser!;
    const { id } = req.params as { id: string };
    const body = req.body as {
      scheduledFor?: string;
      content?: string;
      commentText?: string;
      accountIds?: string[];
      images?: string[];
      altTexts?: string[];
      mediaType?: "post" | "reel" | "story";
      youtubeType?: "short" | "video";
      perAccount?: Record<string, { text?: string; commentText?: string }> | Array<{ accountId: string; text?: string; commentText?: string }>;
      tiktokPrivacyLevel?: string;
      tiktokTitle?: string;
      tiktokDisableComment?: boolean;
      tiktokDisableDuet?: boolean;
      tiktokDisableStitch?: boolean;
      tiktokBrandedContent?: boolean;
      tiktokYourBrand?: boolean;
      instagramTrialReel?: boolean;
      instagramTrialGraduation?: "MANUAL" | "SS_PERFORMANCE";
      instagramCoverUrl?: string;
    };

    const job = await prisma.postJob.findFirst({ where: { id, workspaceId } });
    if (!job) return reply.status(404).send({ error: "Post not found" });
    if (job.status !== "pending")
      return reply.status(409).send({ error: `Cannot update a post with status "${job.status}"` });

    if (body.mediaType && !["post", "reel", "story"].includes(body.mediaType))
      return reply.status(400).send({ error: "mediaType must be 'post', 'reel', or 'story'" });

    if (body.youtubeType && !["short", "video"].includes(body.youtubeType))
      return reply.status(400).send({ error: "youtubeType must be 'short' or 'video'" });

    if (body.instagramTrialGraduation && !["MANUAL", "SS_PERFORMANCE"].includes(body.instagramTrialGraduation))
      return reply.status(400).send({ error: "instagramTrialGraduation must be 'MANUAL' or 'SS_PERFORMANCE'" });

    const updateData: Record<string, unknown> = {};

    if (body.scheduledFor !== undefined) {
      const scheduledFor = new Date(body.scheduledFor);
      if (isNaN(scheduledFor.getTime()) || scheduledFor <= new Date())
        return reply.status(400).send({ error: "scheduledFor must be a future ISO date string" });
      updateData.scheduledFor = scheduledFor;
    }

    const needsContentUpdate = body.content !== undefined || body.images !== undefined ||
      body.altTexts !== undefined || body.mediaType !== undefined ||
      body.youtubeType !== undefined || body.perAccount !== undefined ||
      body.tiktokPrivacyLevel !== undefined || body.tiktokTitle !== undefined ||
      body.tiktokDisableComment !== undefined || body.tiktokDisableDuet !== undefined ||
      body.tiktokDisableStitch !== undefined || body.tiktokBrandedContent !== undefined ||
      body.tiktokYourBrand !== undefined || body.instagramTrialReel !== undefined ||
      body.instagramTrialGraduation !== undefined || body.instagramCoverUrl !== undefined;

    const existing = JSON.parse(job.content) as {
      text: string; mediaUrls?: string[]; altTexts?: string[];
      mediaType?: string; youtubeType?: string;
      perAccount?: Record<string, { text?: string; commentText?: string }>;
      tiktokPrivacyLevel?: string;
      instagramTrialReel?: boolean; instagramTrialGraduation?: string; instagramCoverUrl?: string;
    };

    if (needsContentUpdate) {
      if (body.content !== undefined && !body.content.trim())
        return reply.status(400).send({ error: "content cannot be empty" });
      updateData.content = JSON.stringify({
        ...existing,
        ...(body.content !== undefined ? { text: body.content } : {}),
        ...(body.images !== undefined ? { mediaUrls: body.images } : {}),
        ...(body.altTexts !== undefined ? { altTexts: body.altTexts } : {}),
        ...(body.mediaType !== undefined ? { mediaType: body.mediaType } : {}),
        ...(body.youtubeType !== undefined ? { youtubeType: body.youtubeType } : {}),
        ...(body.perAccount !== undefined ? { perAccount: normalizePerAccount(body.perAccount) } : {}),
        ...(body.tiktokPrivacyLevel !== undefined ? { tiktokPrivacyLevel: body.tiktokPrivacyLevel } : {}),
        ...(body.tiktokTitle !== undefined ? { tiktokTitle: body.tiktokTitle } : {}),
        ...(body.tiktokDisableComment !== undefined ? { tiktokDisableComment: body.tiktokDisableComment } : {}),
        ...(body.tiktokDisableDuet !== undefined ? { tiktokDisableDuet: body.tiktokDisableDuet } : {}),
        ...(body.tiktokDisableStitch !== undefined ? { tiktokDisableStitch: body.tiktokDisableStitch } : {}),
        ...(body.tiktokBrandedContent !== undefined ? { tiktokBrandedContent: body.tiktokBrandedContent } : {}),
        ...(body.tiktokYourBrand !== undefined ? { tiktokYourBrand: body.tiktokYourBrand } : {}),
        ...(body.instagramTrialReel !== undefined ? { instagramTrialReel: body.instagramTrialReel } : {}),
        ...(body.instagramTrialGraduation !== undefined ? { instagramTrialGraduation: body.instagramTrialGraduation } : {}),
        ...(body.instagramCoverUrl !== undefined ? { instagramCoverUrl: body.instagramCoverUrl } : {}),
      });
    }

    if (body.commentText !== undefined)
      updateData.commentText = body.commentText || null;

    // Resolve the final accountIds + their platforms before writing anything,
    // so a text-limit violation is rejected instead of silently failing at publish time.
    let finalAccounts: { id: string; platform: string }[];
    if (body.accountIds !== undefined) {
      if (!Array.isArray(body.accountIds) || body.accountIds.length === 0)
        return reply.status(400).send({ error: "accountIds must be a non-empty array" });
      finalAccounts = await prisma.account.findMany({
        where: { id: { in: body.accountIds }, workspaceId },
        select: { id: true, platform: true },
      });
      if (finalAccounts.length !== body.accountIds.length)
        return reply.status(400).send({ error: "One or more accountIds are invalid" });
    } else {
      const existingTargets = await prisma.postJobTarget.findMany({
        where: { postJobId: id },
        select: { account: { select: { id: true, platform: true } } },
      });
      finalAccounts = existingTargets.map((t) => t.account);
    }

    const finalPerAccount = body.perAccount !== undefined ? normalizePerAccount(body.perAccount) : existing.perAccount;
    const finalText = body.content ?? existing.text;
    const finalCommentText = body.commentText !== undefined ? body.commentText : job.commentText;
    const finalImages = body.images ?? existing.mediaUrls ?? [];
    const finalMediaType = body.mediaType ?? existing.mediaType;
    const finalTiktokPrivacyLevel = body.tiktokPrivacyLevel ?? existing.tiktokPrivacyLevel;

    const updateViolations = checkTextLimits(finalAccounts.map((a) => ({
      platform: a.platform,
      text: finalPerAccount?.[a.id]?.text ?? finalText,
      commentText: finalPerAccount?.[a.id]?.commentText ?? finalCommentText,
    })));
    if (updateViolations.length) {
      return reply.status(400).send({ error: formatTextLimitError(updateViolations), code: "TEXT_LIMIT", violations: updateViolations });
    }

    // Same plan gates the create route enforces — editing a pending post is another way
    // to add a Reel or per-account overrides.
    if (body.mediaType === "reel" || body.mediaType === "story") {
      const reelErr = await enforcePlan(userId, workspaceId, "reels");
      if (reelErr) return reply.status(402).send(reelErr);
    }
    if (body.perAccount && Object.keys(body.perAccount).length > 0) {
      const overrideErr = await enforcePlan(userId, workspaceId, "overrides");
      if (overrideErr) return reply.status(402).send(overrideErr);
    }

    const mediaError = validatePlatformContent(finalAccounts, {
      text: finalText,
      images: finalImages,
      mediaType: finalMediaType,
      tiktokPrivacyLevel: finalTiktokPrivacyLevel,
      commentText: finalCommentText,
      perAccountText: Object.fromEntries(Object.entries(finalPerAccount ?? {}).map(([k, v]) => [k, v?.text])),
      perAccountComment: Object.fromEntries(Object.entries(finalPerAccount ?? {}).map(([k, v]) => [k, v?.commentText])),
    });
    if (mediaError) return reply.status(400).send({ error: mediaError, code: "MEDIA_REQUIREMENT" });
    const imgErr = await imageLimitError(workspaceId, finalImages.length);
    if (imgErr) return reply.status(402).send(imgErr);
    if (finalImages.length) {
      const deadUrl = await findDeadMediaUrl(finalImages);
      if (deadUrl) return reply.status(400).send({ error: `This image or video is no longer available: ${deadUrl}`, code: "MEDIA_UNREACHABLE" });
    }

    const updated = await prisma.postJob.update({ where: { id }, data: updateData });

    if (body.accountIds !== undefined) {
      await prisma.postJobTarget.deleteMany({ where: { postJobId: id } });
      await prisma.postJobTarget.createMany({
        data: body.accountIds.map((accountId) => ({ postJobId: id, accountId })),
      });
    }

    if (body.scheduledFor) {
      await postJobQueue.remove(id);
      await schedulePostJob(id, new Date(body.scheduledFor));
    }

    const parsed = JSON.parse(updated.content);
    return reply.send({
      id: updated.id,
      scheduledFor: updated.scheduledFor,
      status: updated.status,
      content: parsed.text,
      commentText: updated.commentText,
      mediaType: parsed.mediaType ?? null,
      youtubeType: parsed.youtubeType ?? null,
      perAccount: parsed.perAccount ?? null,
    });
  });

  // DELETE /api/v1/posts/:id — cancel a pending or draft post
  app.delete("/api/v1/posts/:id", { preHandler }, async (req, reply) => {
    const { workspaceId } = req.apiKeyUser!;
    const { id } = req.params as { id: string };

    const job = await prisma.postJob.findFirst({ where: { id, workspaceId } });
    if (!job) return reply.status(404).send({ error: "Post not found" });
    if (job.status !== "pending" && job.status !== "draft") {
      return reply.status(400).send({ error: `Cannot delete a post with status "${job.status}". Only pending or draft posts can be deleted.` });
    }

    await prisma.postJob.delete({ where: { id } });
    return reply.send({ ok: true });
  });

  // POST /api/v1/posts/:id/approve — promote a draft to scheduled
  app.post("/api/v1/posts/:id/approve", { preHandler }, async (req, reply) => {
    const { workspaceId } = req.apiKeyUser!;
    const { id } = req.params as { id: string };
    const body = req.body as { scheduledFor: string };

    if (!body.scheduledFor) return reply.status(400).send({ error: "scheduledFor is required" });

    const scheduledFor = new Date(body.scheduledFor);
    if (isNaN(scheduledFor.getTime()) || scheduledFor <= new Date())
      return reply.status(400).send({ error: "scheduledFor must be a future ISO date string" });

    const job = await prisma.postJob.findFirst({
      where: { id, workspaceId },
      include: { targets: { select: { accountId: true, account: { select: { platform: true } } } } },
    });
    if (!job) return reply.status(404).send({ error: "Post not found" });
    if (job.status !== "draft") return reply.status(409).send({ error: `Post status is '${job.status}' — only drafts can be approved` });
    // drafts can come from the web app or older MCP calls without checks; verify before going live
    const approveContent = JSON.parse(job.content) as StoredContent;
    const approveErr = validateStoredContent(
      job.targets.map((t) => ({ id: t.accountId, platform: t.account.platform })),
      approveContent,
      job.commentText,
    );
    if (approveErr) return reply.status(400).send({ error: approveErr, code: "MEDIA_REQUIREMENT" });
    if (approveContent.mediaUrls?.length) {
      const deadUrl = await findDeadMediaUrl(approveContent.mediaUrls);
      if (deadUrl) return reply.status(400).send({ error: `This image or video is no longer available: ${deadUrl}`, code: "MEDIA_UNREACHABLE" });
    }

    const updated = await prisma.postJob.update({
      where: { id },
      data: { status: "pending", scheduledFor },
    });
    await schedulePostJob(updated.id, scheduledFor);

    // Mark uploaded files as claimed so the orphan cron leaves them alone —
    // drafts skip this at creation, so it must happen here before the job goes live.
    // Matched by URL only — the uploader and the job creator can differ in a team workspace.
    try {
      const content = JSON.parse(updated.content) as { mediaUrls?: string[] };
      if (content.mediaUrls?.length) {
        await prisma.upload.updateMany({
          where: { url: { in: content.mediaUrls } },
          data: { claimedAt: new Date() },
        });
      }
    } catch { /* malformed content — nothing to claim */ }

    return reply.send({
      id: updated.id,
      status: updated.status,
      scheduledFor: updated.scheduledFor,
    });
  });

  // POST /api/v1/posts/:id/duplicate — clone a post as a new draft
  app.post("/api/v1/posts/:id/duplicate", { preHandler }, async (req, reply) => {
    const { id: userId, workspaceId } = req.apiKeyUser!;
    const { id } = req.params as { id: string };

    const job = await prisma.postJob.findFirst({
      where: { id, workspaceId },
      include: { targets: { select: { accountId: true } } },
    });
    if (!job) return reply.status(404).send({ error: "Post not found" });

    const duplicate = await prisma.postJob.create({
      data: {
        userId,
        workspaceId,
        scheduledFor: new Date(0),
        status: "draft",
        content: job.content,
        commentText: job.commentText,
        dryRun: false,
        targets: { create: job.targets.map((t) => ({ accountId: t.accountId })) },
      },
      include: { targets: { select: { id: true, accountId: true, status: true } } },
    });

    return reply.status(201).send({
      id: duplicate.id,
      status: duplicate.status,
      draft: true,
      scheduledFor: null,
      targets: duplicate.targets,
    });
  });

  // GET /api/v1/templates — list saved templates
  app.get("/api/v1/templates", { preHandler }, async (req, reply) => {
    const { workspaceId } = req.apiKeyUser!;
    const { limit: limitStr } = req.query as { limit?: string };
    const take = Math.min(Number(limitStr ?? 100), 100);
    const templates = await prisma.template.findMany({
      where: { workspaceId },
      orderBy: { updatedAt: "desc" },
      take,
      select: { id: true, name: true, content: true, createdAt: true, updatedAt: true },
    });
    return reply.send({
      templates: templates.map((t) => {
        const c = (() => { try { return JSON.parse(t.content) as Record<string, unknown>; } catch { return {}; } })();
        return { id: t.id, name: t.name, text: (c.text as string) ?? "", firstComment: (c.commentText as string) ?? null, createdAt: t.createdAt, updatedAt: t.updatedAt };
      }),
    });
  });

  // POST /api/v1/templates/:id/use — create a post from a template
  app.post("/api/v1/templates/:id/use", { preHandler }, async (req, reply) => {
    const { id: userId, workspaceId } = req.apiKeyUser!;
    const { id } = req.params as { id: string };
    const body = req.body as {
      accountIds: string[];
      contentOverride?: string;
      firstCommentOverride?: string;
      scheduledFor?: string;
      draft?: boolean;
    };

    if (!Array.isArray(body.accountIds) || body.accountIds.length === 0)
      return reply.status(400).send({ error: "accountIds must be a non-empty array" });

    const template = await prisma.template.findFirst({ where: { id, workspaceId } });
    if (!template) return reply.status(404).send({ error: "Template not found" });

    const tc = (() => { try { return JSON.parse(template.content) as Record<string, unknown>; } catch { return {}; } })();

    const isDraft = body.draft !== false && !body.scheduledFor;
    let scheduledFor = new Date(0);
    if (!isDraft) {
      if (!body.scheduledFor) return reply.status(400).send({ error: "scheduledFor is required when draft is false" });
      scheduledFor = new Date(body.scheduledFor);
      if (isNaN(scheduledFor.getTime()) || scheduledFor <= new Date())
        return reply.status(400).send({ error: "scheduledFor must be a future ISO date string" });
    }

    const accounts = await prisma.account.findMany({ where: { id: { in: body.accountIds }, workspaceId }, select: { id: true, platform: true } });
    if (accounts.length !== body.accountIds.length)
      return reply.status(400).send({ error: "One or more accountIds are invalid" });

    const text = body.contentOverride ?? (tc.text as string) ?? "";
    const commentText = body.firstCommentOverride ?? (tc.commentText as string | undefined) ?? null;

    const templateViolations = checkTextLimits(accounts.map((a) => ({ platform: a.platform, text, commentText })));
    if (templateViolations.length) {
      return reply.status(400).send({ error: formatTextLimitError(templateViolations), code: "TEXT_LIMIT", violations: templateViolations });
    }
    const templateMediaErr = validateStoredContent(accounts, { ...tc, text } as StoredContent, commentText);
    if (templateMediaErr) return reply.status(400).send({ error: templateMediaErr, code: "MEDIA_REQUIREMENT" });
    const templateImgErr = await imageLimitError(workspaceId, ((tc.mediaUrls as string[] | undefined) ?? []).length);
    if (templateImgErr) return reply.status(402).send(templateImgErr);

    const job = await prisma.postJob.create({
      data: {
        userId,
        workspaceId,
        scheduledFor,
        status: isDraft ? "draft" : "pending",
        content: JSON.stringify({ ...tc, text, commentText }),
        commentText,
        dryRun: false,
        targets: { create: body.accountIds.map((accountId) => ({ accountId })) },
      },
      include: { targets: { select: { id: true, accountId: true, status: true } } },
    });

    if (!isDraft) await schedulePostJob(job.id, scheduledFor);

    // Mark uploaded files as claimed so the orphan cron leaves them alone.
    // Matched by URL only — the uploader and the job creator can differ in a team workspace.
    const jobMediaUrls = (tc.mediaUrls as string[] | undefined) ?? [];
    if (jobMediaUrls.length) {
      await prisma.upload.updateMany({
        where: { url: { in: jobMediaUrls } },
        data: { claimedAt: new Date() },
      });
    }

    return reply.status(201).send({
      id: job.id,
      status: job.status,
      draft: isDraft,
      scheduledFor: isDraft ? null : job.scheduledFor,
      templateUsed: template.name,
      targets: job.targets,
    });
  });

  // POST /api/v1/upload — upload an image or video, returns a URL for use in posts
  app.post("/api/v1/upload", { preHandler }, async (req, reply) => {
    const userId = req.apiKeyUser!.id;
    const data = await req.file();
    if (!data) return reply.status(400).send({ error: "No file uploaded — send as multipart field 'file'" });

    const isVideo = ALLOWED_VIDEO_TYPES.includes(data.mimetype);
    const isImage = ALLOWED_IMAGE_TYPES.includes(data.mimetype);
    if (!isImage && !isVideo) {
      return reply.status(400).send({
        error: `Unsupported file type: ${data.mimetype}. Allowed images: ${ALLOWED_IMAGE_TYPES.join(", ")}. Allowed videos: ${ALLOWED_VIDEO_TYPES.join(", ")}`,
      });
    }

    const raw = await data.toBuffer();

    if (isVideo) {
      if (raw.length > MAX_VIDEO_SIZE_BYTES) {
        return reply.status(400).send({ error: `Video too large: ${(raw.length / 1_000_000).toFixed(0)} MB. Maximum is 100 MB.` });
      }
      const url = await storage.upload(raw, data.mimetype);
      await prisma.upload.create({ data: { url, userId } });
      return reply.status(201).send({ url, type: "video" });
    }

    if (raw.length > 10_000_000) {
      return reply.status(400).send({ error: `Image too large: ${(raw.length / 1_000_000).toFixed(2)} MB. Maximum is 10 MB.` });
    }
    const { buffer, mimeType } = await compressForPlatform(raw, data.mimetype, "bluesky");
    const url = await storage.upload(buffer, mimeType);
    await prisma.upload.create({ data: { url, userId } });
    return reply.status(201).send({ url, type: "image" });
  });

  // GET /api/v1/accounts/:accountId/auto-reply-rules — Instagram comment-keyword auto-DM rules
  app.get("/api/v1/accounts/:accountId/auto-reply-rules", { preHandler }, async (req, reply) => {
    const { workspaceId } = req.apiKeyUser!;
    const { accountId } = req.params as { accountId: string };
    const account = await getOwnedInstagramAccount(accountId, workspaceId);
    if (!account) return reply.status(404).send({ error: "Instagram account not found" });

    const rules = await prisma.autoReplyRule.findMany({ where: { accountId }, orderBy: { createdAt: "asc" } });
    return reply.send({ rules });
  });

  // POST /api/v1/accounts/:accountId/auto-reply-rules
  app.post("/api/v1/accounts/:accountId/auto-reply-rules", { preHandler }, async (req, reply) => {
    const { id: userId, workspaceId } = req.apiKeyUser!;
    const { accountId } = req.params as { accountId: string };
    const account = await getOwnedInstagramAccount(accountId, workspaceId);
    if (!account) return reply.status(404).send({ error: "Instagram account not found" });

    const planErr = await enforcePlan(userId, workspaceId, "autoDm");
    if (planErr) return reply.status(403).send(planErr);

    const body = req.body as CreateRuleInput;
    const validated = validateCreateRuleInput(body);
    if (!validated.ok) return reply.status(400).send({ error: validated.error });

    const target = await resolveMediaTarget(account, body.mediaId);
    if (!target.ok) return reply.status(400).send({ error: target.error });

    const rule = await prisma.autoReplyRule.create({
      data: {
        accountId, keyword: validated.keyword, dmEnabled: validated.dmEnabled, dmMessage: validated.dmMessage,
        replyEnabled: validated.replyEnabled, replyMessage: validated.replyMessage,
        mediaId: target.mediaId, mediaCaption: target.mediaCaption, mediaThumbnail: target.mediaThumbnail,
      },
    });
    return reply.status(201).send(rule);
  });

  // PATCH /api/v1/auto-reply-rules/:id
  app.patch("/api/v1/auto-reply-rules/:id", { preHandler }, async (req, reply) => {
    const { workspaceId } = req.apiKeyUser!;
    const { id } = req.params as { id: string };
    const existing = await prisma.autoReplyRule.findUnique({ where: { id }, include: { account: true } });
    if (!existing || existing.account.workspaceId !== workspaceId) return reply.status(404).send({ error: "Rule not found" });

    const body = req.body as Partial<{
      keyword: string; enabled: boolean; dmEnabled: boolean; dmMessage: string;
      replyEnabled: boolean; replyMessage: string | null; mediaId: string | null;
    }>;

    const data: Record<string, unknown> = {};
    if (body.keyword !== undefined) {
      const keyword = body.keyword.trim();
      if (!keyword) return reply.status(400).send({ error: "keyword cannot be empty" });
      if (keyword.length > 100) return reply.status(400).send({ error: "keyword is too long" });
      data.keyword = keyword;
    }
    if (body.enabled !== undefined) data.enabled = body.enabled;
    if (body.dmEnabled !== undefined) data.dmEnabled = body.dmEnabled;
    if (body.dmMessage !== undefined) {
      if (body.dmMessage.length > MAX_MESSAGE_LENGTH) return reply.status(400).send({ error: "dmMessage is too long" });
      data.dmMessage = body.dmMessage.trim();
    }
    if (body.replyEnabled !== undefined) data.replyEnabled = body.replyEnabled;
    if (body.replyMessage !== undefined) {
      const replyMessage = body.replyMessage?.trim() || null;
      if (replyMessage && replyMessage.length > MAX_MESSAGE_LENGTH) return reply.status(400).send({ error: "replyMessage is too long" });
      data.replyMessage = replyMessage;
    }
    if (body.mediaId !== undefined) {
      const target = await resolveMediaTarget(existing.account, body.mediaId);
      if (!target.ok) return reply.status(400).send({ error: target.error });
      data.mediaId = target.mediaId;
      data.mediaCaption = target.mediaCaption;
      data.mediaThumbnail = target.mediaThumbnail;
    }

    const dmEnabled = (data.dmEnabled as boolean | undefined) ?? existing.dmEnabled;
    const replyEnabled = (data.replyEnabled as boolean | undefined) ?? existing.replyEnabled;
    const dmMessage = (data.dmMessage as string | undefined) ?? existing.dmMessage;
    const replyMessage = (data.replyMessage as string | null | undefined) ?? existing.replyMessage;
    if (dmEnabled && !dmMessage) return reply.status(400).send({ error: "dmMessage is required when the DM action is on" });
    if (replyEnabled && !replyMessage) return reply.status(400).send({ error: "replyMessage is required when the comment-reply action is on" });
    if (!dmEnabled && !replyEnabled) return reply.status(400).send({ error: "Turn on at least one action (DM or comment reply)" });

    const updated = await prisma.autoReplyRule.update({ where: { id }, data });
    return reply.send(updated);
  });

  // DELETE /api/v1/auto-reply-rules/:id
  app.delete("/api/v1/auto-reply-rules/:id", { preHandler }, async (req, reply) => {
    const { workspaceId } = req.apiKeyUser!;
    const { id } = req.params as { id: string };
    const existing = await prisma.autoReplyRule.findUnique({ where: { id }, include: { account: true } });
    if (!existing || existing.account.workspaceId !== workspaceId) return reply.status(404).send({ error: "Rule not found" });

    await prisma.autoReplyRule.delete({ where: { id } });
    return reply.status(204).send();
  });
}
