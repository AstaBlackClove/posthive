import type { FastifyInstance } from "fastify";
import { z } from "zod";
import crypto from "node:crypto";
import { prisma } from "../lib/prisma.js";

// Track active SSE connections per userId — evicted on close
const sseConnections = new Map<string, number>();
const SSE_MAX_PER_USER = 3;
import { schedulePostJob, postJobQueue } from "../lib/queue.js";
import { withAuth, getUser, getWorkspaceId, getWorkspaceRole, ACCESS_COOKIE_NAME } from "../lib/auth/withAuth.js";
import { authProvider } from "../lib/auth/index.js";
import { enforcePlan, imageLimitError } from "../lib/enforcePlan.js";
import { getPlan } from "../lib/plans.js";
import type { StorageAdapter } from "../lib/storage.js";
import { adapters } from "../adapters/index.js";
import { filterUrlsSafeToDelete } from "../runner/jobRunner.js";
import { checkTextLimits, formatTextLimitError } from "../lib/platformLimits.js";
import { validateStoredContent, type StoredContent } from "../lib/platformValidation.js";
import { findDeadMediaUrl } from "../lib/mediaFormat.js";
import { promoteDraftToScheduled } from "../lib/promoteDraft.js";
import { archivePublishedCount } from "../lib/lifetimeStats.js";

const mediaError = (accounts: { id: string; platform: string }[], c: StoredContent) => validateStoredContent(accounts, c);

// Tab filters cover multiple real PostJob.status values — shared by GET /jobs,
// GET /jobs/counts, and DELETE /jobs/bulk's status-based delete.
const STATUS_FILTER_MAP: Record<string, string[]> = {
  draft: ["draft"],
  pending: ["pending", "running"],
  done: ["done", "comment_done", "post_done"],
  failed: ["failed", "post_failed", "comment_failed"],
};

const TARGET_SELECT = {
  id: true, accountId: true, status: true,
  platformPostId: true, permalink: true, error: true, attempts: true,
  account: { select: { platform: true, displayName: true, avatarUrl: true } },
};

const perAccountOverrideSchema = z.object({
  text: z.string().optional(),
  commentText: z.string().optional(),
});

const createJobBody = z.object({
  scheduledFor: z.string().datetime().optional(),
  draft: z.boolean().default(false),
  content: z.object({
    text: z.string().default(""),
    mediaUrls: z.array(z.string()).default([]),
    altTexts: z.array(z.string()).optional(),
    mediaType: z.enum(["post", "reel", "story"]).optional(),
    youtubeType: z.enum(["short", "video"]).optional(),
    youtubeVideoMode: z.enum(["upload", "url"]).optional(),
    youtubeVideoUrl: z.string().optional(),
    youtubeThumbnailUrl: z.string().optional(),
    locationId: z.string().optional(),
    userTags: z.array(z.string()).optional(),
    collaborators: z.array(z.string()).optional(),
    instagramTrialReel: z.boolean().optional(),
    instagramTrialGraduation: z.enum(["MANUAL", "SS_PERFORMANCE"]).optional(),
    instagramCoverUrl: z.string().optional(),
    pixelfedSensitive: z.boolean().optional(),
    pixelfedVisibility: z.enum(["public", "unlisted", "private"]).optional(),
    youtubeVisibility: z.enum(["public", "unlisted", "private"]).optional(),
    youtubeTags: z.array(z.string()).optional(),
    youtubeMadeForKids: z.boolean().optional(),
    youtubePaidPromotion: z.boolean().optional(),
    linkedinVisibility: z.enum(["PUBLIC", "CONNECTIONS"]).optional(),
    blueskyLanguage: z.string().optional(),
    blueskyContentWarning: z.string().optional(),
    tiktokTitle: z.string().optional(),
    tiktokPrivacyLevel: z.string().optional(),
    tiktokDisableComment: z.boolean().optional(),
    tiktokDisableDuet: z.boolean().optional(),
    tiktokDisableStitch: z.boolean().optional(),
    tiktokBrandedContent: z.boolean().optional(),
    tiktokYourBrand: z.boolean().optional(),
    perAccount: z.record(z.string().cuid(), perAccountOverrideSchema).optional(),
  }),
  commentText: z.string().optional(),
  accountIds: z.array(z.string().cuid()).min(1),
  dryRun: z.boolean().default(false),
  repeatInterval: z.enum(["daily", "weekly", "monthly"]).optional(),
  repeatEndsAt: z.string().datetime().optional(),
});

export async function jobRoutes(app: FastifyInstance, { storage }: { storage: StorageAdapter }): Promise<void> {

  // Bulk create scheduled jobs — single request, server-side batching
  app.post("/jobs/bulk", { preHandler: [withAuth], config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const workspaceId = getWorkspaceId(req);

    const bulkItemSchema = z.object({
      scheduledFor: z.string().datetime(),
      content: z.object({
        text: z.string().default(""),
        mediaUrls: z.array(z.string()).default([]),
      }),
      commentText: z.string().optional(),
      accountIds: z.array(z.string().cuid()).min(1),
    });

    const parsed = z.object({
      jobs: z.array(bulkItemSchema).min(1).max(250),
    }).safeParse(req.body);

    if (!parsed.success) return reply.status(400).send({ error: parsed.error.flatten() });
    const { jobs } = parsed.data;

    // Verify all referenced accountIds belong to this workspace (one query)
    const allAccountIds = [...new Set(jobs.flatMap(j => j.accountIds))];
    const validAccounts = await prisma.account.findMany({
      where: { id: { in: allAccountIds }, workspaceId },
      select: { id: true, platform: true },
    });
    const validAccountSet = new Set(validAccounts.map(a => a.id));
    const invalidAccountJobs = jobs
      .map((j, i) => ({ i, invalid: j.accountIds.filter(id => !validAccountSet.has(id)) }))
      .filter(x => x.invalid.length > 0);

    if (invalidAccountJobs.length > 0) {
      return reply.status(400).send({
        error: `${invalidAccountJobs.length} rows reference account IDs not in this workspace`,
      });
    }

    const platformById = new Map(validAccounts.map((a) => [a.id, a.platform]));
    const textLimitErrors: string[] = [];
    jobs.forEach((j, i) => {
      const violations = checkTextLimits(j.accountIds.map((id) => ({
        platform: platformById.get(id)!,
        text: j.content.text,
        commentText: j.commentText,
      })));
      if (violations.length) textLimitErrors.push(`Row ${i + 1}: ${formatTextLimitError(violations)}`);
    });
    if (textLimitErrors.length) {
      return reply.status(400).send({ error: textLimitErrors.join(" | "), code: "TEXT_LIMIT" });
    }
    const mediaErrors = jobs
      .map((j, i) => ({ i, err: mediaError(j.accountIds.map((id) => ({ id, platform: platformById.get(id)! })), j.content) }))
      .filter((x) => x.err)
      .map((x) => `Row ${x.i + 1}: ${x.err}`);
    if (mediaErrors.length) {
      return reply.status(400).send({ error: mediaErrors.join(" | "), code: "MEDIA_REQUIREMENT" });
    }

    // Batched (not all 250 rows at once) — keeps outbound HEAD-check fan-out bounded.
    const DEAD_URL_CHECK_BATCH = 20;
    const deadUrlErrors: string[] = [];
    for (let i = 0; i < jobs.length; i += DEAD_URL_CHECK_BATCH) {
      const chunk = jobs.slice(i, i + DEAD_URL_CHECK_BATCH);
      const results = await Promise.all(
        chunk.map(async (j, idx) => ({ i: i + idx, dead: j.content.mediaUrls.length ? await findDeadMediaUrl(j.content.mediaUrls) : null }))
      );
      for (const r of results) {
        if (r.dead) deadUrlErrors.push(`Row ${r.i + 1}: image or video no longer available: ${r.dead}`);
      }
    }
    if (deadUrlErrors.length) {
      return reply.status(400).send({ error: deadUrlErrors.join(" | "), code: "MEDIA_UNREACHABLE" });
    }

    // Plan limit check — once for the entire batch
    if (process.env.ENABLE_BILLING === "true") {
      const planErr = await enforcePlan(userId, workspaceId, "scheduling");
      if (planErr) return reply.status(402).send(planErr);

      const workspace = await prisma.workspace.findUnique({
        where: { id: workspaceId },
        select: { plan: true },
      });
      if (!workspace) return reply.status(400).send({ error: "Workspace not found" });
      const plan = getPlan(workspace.plan);
      if (plan.maxPostsPerMonth !== null) {
        const startOfMonth = new Date();
        startOfMonth.setDate(1); startOfMonth.setHours(0, 0, 0, 0);
        const postsThisMonth = await prisma.postJob.count({ where: { workspaceId, createdAt: { gte: startOfMonth } } });
        const remaining = plan.maxPostsPerMonth - postsThisMonth;
        if (remaining <= 0) {
          return reply.status(402).send({ error: `Monthly post limit reached (${plan.maxPostsPerMonth}).`, code: "PLAN_LIMIT", upgradeRequired: true });
        }
        if (jobs.length > remaining) {
          return reply.status(402).send({
            error: `You can only schedule ${remaining} more post${remaining === 1 ? "" : "s"} this month (plan limit: ${plan.maxPostsPerMonth}).`,
            code: "PLAN_LIMIT", upgradeRequired: true,
          });
        }
      }
    }

    // Cap pending jobs to prevent server overload — hard limit regardless of plan
    const MAX_PENDING = 250;
    const pendingCount = await prisma.postJob.count({ where: { workspaceId, status: "pending" } });
    if (pendingCount >= MAX_PENDING) {
      return reply.status(429).send({
        error: `You already have ${pendingCount} pending scheduled posts. Wait for them to process or delete some before adding more (max ${MAX_PENDING} pending at a time).`,
        code: "PENDING_LIMIT",
      });
    }
    if (pendingCount + jobs.length > MAX_PENDING) {
      return reply.status(429).send({
        error: `This upload would bring your pending posts to ${pendingCount + jobs.length}, exceeding the limit of ${MAX_PENDING}. Reduce your CSV to ${MAX_PENDING - pendingCount} rows or fewer.`,
        code: "PENDING_LIMIT",
      });
    }

    // Stream NDJSON progress back to the client
    reply.hijack();
    const raw = reply.raw;
    // Manually set CORS headers — hijack() bypasses @fastify/cors
    const reqOrigin = (req.headers.origin as string | undefined) ?? "";
    const allowedOrigins = [process.env.WEB_URL, "http://localhost:3000"].filter(Boolean) as string[];
    if (!reqOrigin || allowedOrigins.includes(reqOrigin)) {
      raw.setHeader("Access-Control-Allow-Origin", reqOrigin || "*");
    }
    raw.setHeader("Access-Control-Allow-Credentials", "true");
    raw.setHeader("Content-Type", "application/x-ndjson");
    raw.setHeader("Transfer-Encoding", "chunked");
    raw.setHeader("Cache-Control", "no-cache");
    raw.statusCode = 200;

    const writeEvent = (obj: object) => {
      raw.write(JSON.stringify(obj) + "\n");
    };

    // Create jobs in chunks of 50 to keep transactions short
    const CHUNK = 50;
    const createdJobs: { id: string; scheduledFor: Date }[] = [];
    const errors: { row: number; reason: string }[] = [];
    let done = 0;

    for (let i = 0; i < jobs.length; i += CHUNK) {
      const chunk = jobs.slice(i, i + CHUNK);
      try {
        const created = await prisma.$transaction(async (tx) => {
          const results = [];
          for (const job of chunk) {
            const j = await tx.postJob.create({
              data: {
                scheduledFor: new Date(job.scheduledFor),
                status: "pending",
                content: JSON.stringify(job.content),
                commentText: job.commentText ?? null,
                dryRun: false,
                userId,
                workspaceId,
                targets: { create: job.accountIds.map(accountId => ({ accountId })) },
              },
              select: { id: true, scheduledFor: true },
            });
            results.push(j);
          }
          return results;
        }, { timeout: 30_000 });
        createdJobs.push(...created.filter(j => j.scheduledFor).map(j => ({ id: j.id, scheduledFor: j.scheduledFor! })));

        // Mark uploaded files as claimed so the orphan cron leaves them alone — same as
        // POST /jobs. Missing here meant bulk-CSV images got auto-deleted within ~24h
        // regardless of how far out the post was scheduled (confirmed real case, Nov 2026).
        // Best-effort: these jobs are already created and pushed to createdJobs above, so a
        // failure here must not land these rows in `errors` and report them as failed.
        try {
          const chunkMediaUrls = chunk.flatMap(job => job.content.mediaUrls ?? []);
          if (chunkMediaUrls.length) {
            await prisma.upload.updateMany({
              where: { url: { in: chunkMediaUrls } },
              data: { claimedAt: new Date() },
            });
          }
        } catch (err) {
          console.warn(`[jobs/bulk] failed to mark media claimed for chunk starting at row ${i}:`, err);
        }
      } catch (err) {
        const chunkStart = i;
        for (let k = 0; k < chunk.length; k++) {
          errors.push({ row: chunkStart + k, reason: err instanceof Error ? err.message : "DB error" });
        }
      }
      done = Math.min(i + CHUNK, jobs.length);
      writeEvent({ type: "progress", done, total: jobs.length });
    }

    // Enqueue BullMQ jobs (non-blocking, fire and forget failures are acceptable)
    await Promise.allSettled(createdJobs.map(j => schedulePostJob(j.id, j.scheduledFor)));

    writeEvent({ type: "done", succeeded: createdJobs.length, failed: errors.length, errors });
    raw.end();
  });

  // Create a new scheduled job
  app.post("/jobs", { preHandler: [withAuth], config: { rateLimit: { max: 60, timeWindow: "1 minute" } } }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const workspaceId = getWorkspaceId(req);

    const parsed = createJobBody.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: parsed.error.flatten() });

    const { scheduledFor, draft, content, commentText, accountIds, dryRun, repeatInterval, repeatEndsAt } = parsed.data;

    if (!draft && !scheduledFor) {
      return reply.status(400).send({ error: "scheduledFor is required when not saving as draft" });
    }

    // Non-scheduling gates (reels, overrides, images) — no race risk, check outside tx
    if (content.mediaType === "reel" || content.mediaType === "story") {
      const reelBlocked = await enforcePlan(userId, workspaceId, "reels");
      if (reelBlocked) return reply.status(402).send(reelBlocked);
    }
    if (content.perAccount && Object.keys(content.perAccount).length > 0) {
      const overrideBlocked = await enforcePlan(userId, workspaceId, "overrides");
      if (overrideBlocked) return reply.status(402).send(overrideBlocked);
    }
    if (content.mediaUrls.length > 0) {
      const imageBlocked = await imageLimitError(workspaceId, content.mediaUrls.length);
      if (imageBlocked) return reply.status(402).send(imageBlocked);
    }

    // Verify accounts belong to this workspace
    const accounts = await prisma.account.findMany({
      where: { id: { in: accountIds }, workspaceId },
      select: { id: true, platform: true },
    });
    if (accounts.length !== accountIds.length) {
      return reply.status(400).send({ error: "One or more accountIds not found" });
    }

    const violations = checkTextLimits(accounts.map((a) => ({
      platform: a.platform,
      text: content.perAccount?.[a.id]?.text ?? content.text,
      commentText: content.perAccount?.[a.id]?.commentText ?? commentText,
    })));
    if (violations.length) {
      return reply.status(400).send({ error: formatTextLimitError(violations), code: "TEXT_LIMIT", violations });
    }
    if (!draft) {
      const err = mediaError(accounts, content);
      if (err) return reply.status(400).send({ error: err, code: "MEDIA_REQUIREMENT" });

      if (content.mediaUrls.length > 0) {
        const deadUrl = await findDeadMediaUrl(content.mediaUrls);
        if (deadUrl) return reply.status(400).send({ error: `This image or video is no longer available: ${deadUrl}. Please re-upload it.`, code: "MEDIA_UNREACHABLE" });
      }
    }

    // Wrap plan-limit check + job creation in a transaction with an advisory lock
    // so concurrent bulk-CSV requests can't all pass the count check simultaneously.
    let planError: Awaited<ReturnType<typeof enforcePlan>> = null;
    const job = await prisma.$transaction(async (tx) => {
      if (!draft) {
        // Lock per workspace — serializes concurrent scheduling requests (Postgres only)
        if (!process.env.DATABASE_URL?.startsWith("file:")) {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${workspaceId}))`;
        }
        planError = await enforcePlan(userId, workspaceId, "scheduling", tx);
        if (planError) return null;
      }
      return tx.postJob.create({
        data: {
          scheduledFor: scheduledFor ? new Date(scheduledFor) : null,
          status: draft ? "draft" : "pending",
          content: JSON.stringify(content),
          commentText: commentText ?? null,
          dryRun,
          userId,
          workspaceId,
          repeatInterval: repeatInterval ?? null,
          repeatEndsAt: repeatEndsAt ? new Date(repeatEndsAt) : null,
          targets: { create: accountIds.map((accountId) => ({ accountId })) },
        },
        include: { targets: { select: TARGET_SELECT } },
      });
    }, { timeout: 30_000 });

    if (planError) return reply.status(402).send(planError);
    if (!job) return reply.status(500).send({ error: "Failed to create job" });

    if (!draft) {
      await schedulePostJob(job.id, new Date(scheduledFor!));
    }

    // Mark uploaded files as claimed so the orphan cron leaves them alone.
    // Matched by URL only (a random UUID filename) — not scoped to userId, since
    // in a team workspace the uploader and the job creator can be different users.
    if (content.mediaUrls?.length) {
      await prisma.upload.updateMany({
        where: { url: { in: content.mediaUrls } },
        data: { claimedAt: new Date() },
      });
    }

    return reply.status(201).send(job);
  });

  // SSE stream — scoped to current user.
  // EventSource can't send cookies cross-origin so auth token comes via ?token= query param.
  app.get("/jobs/stream", { config: { rateLimit: { max: 5, timeWindow: "1 minute" } } }, async (req, reply) => {
    const origin = req.headers.origin ?? process.env.WEB_URL ?? "http://localhost:3000";
    const sseHeaders: Record<string, string> = {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Credentials": "true",
    };

    const token = (req.query as Record<string, string>)?.token ?? req.cookies?.[ACCESS_COOKIE_NAME];
    const user = token ? await authProvider.validateAccessToken(token) : null;

    if (!user) {
      reply.raw.writeHead(401, sseHeaders);
      reply.raw.write(`data: ${JSON.stringify({ error: "unauthorized" })}\n\n`);
      reply.raw.end();
      return;
    }

    const { id: userId } = user;

    // Enforce per-user SSE connection limit
    const activeConns = sseConnections.get(userId) ?? 0;
    if (activeConns >= SSE_MAX_PER_USER) {
      reply.raw.writeHead(429, { ...sseHeaders, "Retry-After": "10" });
      reply.raw.write(`data: ${JSON.stringify({ error: "too_many_connections" })}\n\n`);
      reply.raw.end();
      return;
    }
    sseConnections.set(userId, activeConns + 1);

    // Resolve workspaceId for stream scoping — same logic as withAuth
    const dbUser = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        activeWorkspaceId: true,
        workspaceMembers: { orderBy: { joinedAt: "asc" }, take: 1, select: { workspaceId: true } },
      },
    });
    const streamWorkspaceId = dbUser?.activeWorkspaceId ?? dbUser?.workspaceMembers[0]?.workspaceId ?? null;

    reply.raw.writeHead(200, sseHeaders);

    const fetchJobs = async () => {
      const jobs = await prisma.postJob.findMany({
        where: streamWorkspaceId ? { workspaceId: streamWorkspaceId } : { userId },
        orderBy: { scheduledFor: "desc" },
        take: 20,
        select: {
          id: true, status: true, scheduledFor: true, content: true, commentText: true,
          createdAt: true, updatedAt: true, workspaceId: true, userId: true,
          repeatInterval: true, repeatEndsAt: true, repeatParentId: true,
          targets: { select: TARGET_SELECT },
        },
      });
      return JSON.stringify(jobs);
    };

    let lastPayload = "";
    try {
      lastPayload = await fetchJobs();
      reply.raw.write(`data: ${lastPayload}\n\n`);
    } catch { /* ignore */ }

    const poll = setInterval(async () => {
      try {
        const payload = await fetchJobs();
        if (payload !== lastPayload) { lastPayload = payload; reply.raw.write(`data: ${payload}\n\n`); }
      } catch { /* ignore */ }
    }, 30_000);

    const keepAlive = setInterval(() => { reply.raw.write(": ping\n\n"); }, 25000);

    req.raw.on("close", () => {
      clearInterval(poll);
      clearInterval(keepAlive);
      const cur = sseConnections.get(userId) ?? 1;
      if (cur <= 1) sseConnections.delete(userId);
      else sseConnections.set(userId, cur - 1);
    });
    await new Promise<void>((resolve) => req.raw.on("close", resolve));
  });

  // List jobs for current workspace — cursor-paginated
  app.get("/jobs", { preHandler: [withAuth] }, async (req, reply) => {
    const workspaceId = getWorkspaceId(req);
    const query = req.query as { cursor?: string; limit?: string; status?: string };
    const limit = Math.min(Number(query.limit ?? 50), 100);
    const cursor = query.cursor ?? undefined;
    const statusFilter = query.status;

    const where: { workspaceId: string; status?: { in: string[] } } = { workspaceId };
    if (statusFilter) {
      const statuses = STATUS_FILTER_MAP[statusFilter] ?? [statusFilter];
      where.status = { in: statuses };
    }

    const jobs = await prisma.postJob.findMany({
      where,
      orderBy: { scheduledFor: "desc" },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: {
        id: true, status: true, scheduledFor: true, content: true, commentText: true,
        createdAt: true, updatedAt: true, workspaceId: true, userId: true,
        repeatInterval: true, repeatEndsAt: true, repeatParentId: true,
        reviewNote: true, reviewNoteAt: true,
        targets: { select: TARGET_SELECT },
      },
    });

    const hasMore = jobs.length > limit;
    const items = hasMore ? jobs.slice(0, limit) : jobs;
    const nextCursor = hasMore ? items[items.length - 1].id : null;

    return reply.send({ items, nextCursor, hasMore });
  });

  // Real per-tab counts across the whole workspace, not just the loaded page —
  // the jobs list only loads 50 at a time, so counting the client's `jobs` state
  // undercounts past the first page.
  app.get("/jobs/counts", { preHandler: [withAuth] }, async (req, reply) => {
    const workspaceId = getWorkspaceId(req);
    const grouped = await prisma.postJob.groupBy({
      by: ["status"],
      where: { workspaceId },
      _count: { _all: true },
    });
    const byStatus = new Map(grouped.map((g) => [g.status, g._count._all]));
    const counts: Record<string, number> = { all: 0 };
    for (const [tab, statuses] of Object.entries(STATUS_FILTER_MAP)) {
      counts[tab] = statuses.reduce((sum, s) => sum + (byStatus.get(s) ?? 0), 0);
    }
    counts.all = grouped.reduce((sum, g) => sum + g._count._all, 0);
    return reply.send(counts);
  });

  // Single job detail — scoped to workspace
  app.get("/jobs/:id", { preHandler: [withAuth] }, async (req, reply) => {
    const workspaceId = getWorkspaceId(req);
    const { id } = req.params as { id: string };
    const job = await prisma.postJob.findFirst({
      where: { id, workspaceId },
      include: { targets: { select: TARGET_SELECT } },
    });
    if (!job) return reply.status(404).send({ error: "Job not found" });
    return reply.send(job);
  });

  // Update a pending job (content, commentText, scheduledFor — all optional)
  app.patch("/jobs/:id", { preHandler: [withAuth] }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const workspaceId = getWorkspaceId(req);
    const { id } = req.params as { id: string };
    const body = z.object({
      scheduledFor: z.string().datetime().optional(),
      text: z.string().optional(),
      commentText: z.string().optional(),
      mediaUrls: z.array(z.string()).optional(),
      mediaType: z.enum(["post", "reel", "story"]).optional(),
      youtubeType: z.enum(["short", "video"]).optional(),
      youtubeVideoMode: z.enum(["upload", "url"]).optional(),
      youtubeVideoUrl: z.string().optional(),
      youtubeThumbnailUrl: z.string().optional(),
      instagramTrialReel: z.boolean().optional(),
      instagramTrialGraduation: z.enum(["MANUAL", "SS_PERFORMANCE"]).optional(),
      instagramCoverUrl: z.string().optional(),
      pixelfedSensitive: z.boolean().optional(),
      pixelfedVisibility: z.enum(["public", "unlisted", "private"]).optional(),
      youtubeVisibility: z.enum(["public", "unlisted", "private"]).optional(),
      youtubeTags: z.array(z.string()).optional(),
      youtubeMadeForKids: z.boolean().optional(),
      youtubePaidPromotion: z.boolean().optional(),
      linkedinVisibility: z.enum(["PUBLIC", "CONNECTIONS"]).optional(),
      blueskyLanguage: z.string().optional(),
      blueskyContentWarning: z.string().optional(),
      accountIds: z.array(z.string().cuid()).min(1).optional(),
      perAccount: z.record(z.string().cuid(), perAccountOverrideSchema).optional(),
    }).safeParse(req.body);
    if (!body.success) return reply.status(400).send({ error: body.error.flatten() });

    const job = await prisma.postJob.findFirst({ where: { id, workspaceId }, select: { status: true, content: true, userId: true, commentText: true } });
    if (!job) return reply.status(404).send({ error: "Job not found" });
    if (job.status !== "pending" && job.status !== "draft") {
      return reply.status(409).send({ error: `Cannot edit a job with status "${job.status}"` });
    }
    const role = await getWorkspaceRole(userId, workspaceId);
    if (!["owner", "admin"].includes(role ?? "") && job.userId !== userId) {
      return reply.status(403).send({ error: "You can only edit your own posts.", code: "FORBIDDEN" });
    }

    const updateData: Record<string, unknown> = {};

    if (body.data.scheduledFor) {
      updateData.scheduledFor = new Date(body.data.scheduledFor);
    }
    if (body.data.text !== undefined || body.data.mediaUrls !== undefined || body.data.mediaType !== undefined || body.data.youtubeType !== undefined || body.data.youtubeVideoMode !== undefined || body.data.youtubeVideoUrl !== undefined || body.data.youtubeThumbnailUrl !== undefined || body.data.instagramTrialReel !== undefined || body.data.instagramTrialGraduation !== undefined || body.data.instagramCoverUrl !== undefined || body.data.pixelfedSensitive !== undefined || body.data.pixelfedVisibility !== undefined || body.data.youtubeVisibility !== undefined || body.data.youtubeTags !== undefined || body.data.youtubeMadeForKids !== undefined || body.data.youtubePaidPromotion !== undefined || body.data.linkedinVisibility !== undefined || body.data.blueskyLanguage !== undefined || body.data.blueskyContentWarning !== undefined || body.data.perAccount !== undefined) {
      const existing = JSON.parse(job.content) as { text: string; mediaUrls?: string[]; mediaType?: string; youtubeType?: string; youtubeVideoMode?: string; youtubeVideoUrl?: string; youtubeThumbnailUrl?: string; instagramTrialReel?: boolean; instagramTrialGraduation?: string; instagramCoverUrl?: string; pixelfedSensitive?: boolean; pixelfedVisibility?: string; youtubeVisibility?: string; youtubeTags?: string[]; youtubeMadeForKids?: boolean; youtubePaidPromotion?: boolean; linkedinVisibility?: string; blueskyLanguage?: string; blueskyContentWarning?: string; perAccount?: Record<string, unknown> };
      updateData.content = JSON.stringify({
        ...existing,
        ...(body.data.text !== undefined ? { text: body.data.text } : {}),
        ...(body.data.mediaUrls !== undefined ? { mediaUrls: body.data.mediaUrls } : {}),
        ...(body.data.mediaType !== undefined ? { mediaType: body.data.mediaType } : {}),
        ...(body.data.youtubeType !== undefined ? { youtubeType: body.data.youtubeType } : {}),
        ...(body.data.youtubeVideoMode !== undefined ? { youtubeVideoMode: body.data.youtubeVideoMode } : {}),
        ...(body.data.youtubeVideoUrl !== undefined ? { youtubeVideoUrl: body.data.youtubeVideoUrl } : {}),
        ...(body.data.youtubeThumbnailUrl !== undefined ? { youtubeThumbnailUrl: body.data.youtubeThumbnailUrl } : {}),
        ...(body.data.instagramTrialReel !== undefined ? { instagramTrialReel: body.data.instagramTrialReel } : {}),
        ...(body.data.instagramTrialGraduation !== undefined ? { instagramTrialGraduation: body.data.instagramTrialGraduation } : {}),
        ...(body.data.instagramCoverUrl !== undefined ? { instagramCoverUrl: body.data.instagramCoverUrl } : {}),
        ...(body.data.pixelfedSensitive !== undefined ? { pixelfedSensitive: body.data.pixelfedSensitive } : {}),
        ...(body.data.pixelfedVisibility !== undefined ? { pixelfedVisibility: body.data.pixelfedVisibility } : {}),
        ...(body.data.youtubeVisibility !== undefined ? { youtubeVisibility: body.data.youtubeVisibility } : {}),
        ...(body.data.youtubeTags !== undefined ? { youtubeTags: body.data.youtubeTags } : {}),
        ...(body.data.youtubeMadeForKids !== undefined ? { youtubeMadeForKids: body.data.youtubeMadeForKids } : {}),
        ...(body.data.youtubePaidPromotion !== undefined ? { youtubePaidPromotion: body.data.youtubePaidPromotion } : {}),
        ...(body.data.linkedinVisibility !== undefined ? { linkedinVisibility: body.data.linkedinVisibility } : {}),
        ...(body.data.blueskyLanguage !== undefined ? { blueskyLanguage: body.data.blueskyLanguage } : {}),
        ...(body.data.blueskyContentWarning !== undefined ? { blueskyContentWarning: body.data.blueskyContentWarning } : {}),
        ...(body.data.perAccount !== undefined ? { perAccount: body.data.perAccount } : {}),
      });
    }
    if (body.data.commentText !== undefined) {
      updateData.commentText = body.data.commentText || null;
    }

    // Current targets, fetched once — used both to resolve the final account list
    // for the text-limit check below and for the add/remove diff further down.
    const currentTargets = await prisma.postJobTarget.findMany({
      where: { postJobId: id },
      select: { id: true, accountId: true, account: { select: { platform: true } } },
    });

    const finalAccountIds = body.data.accountIds ?? currentTargets.map((t) => t.accountId);
    const finalPlatformById = new Map(currentTargets.map((t) => [t.accountId, t.account.platform]));
    if (body.data.accountIds) {
      const toAdd = body.data.accountIds.filter((nid) => !currentTargets.some((t) => t.accountId === nid));
      if (toAdd.length > 0) {
        const added = await prisma.account.findMany({ where: { id: { in: toAdd }, workspaceId }, select: { id: true, platform: true } });
        if (added.length !== toAdd.length) return reply.status(400).send({ error: "One or more accountIds not found" });
        for (const a of added) finalPlatformById.set(a.id, a.platform);
      }
    }

    const existingParsed = JSON.parse(job.content) as { text: string; perAccount?: Record<string, { text?: string; commentText?: string }> };
    const finalPerAccount = body.data.perAccount ?? existingParsed.perAccount;
    const finalText = body.data.text ?? existingParsed.text;
    const finalCommentText = body.data.commentText !== undefined ? body.data.commentText : job.commentText;

    const editViolations = checkTextLimits(finalAccountIds.map((accountId) => ({
      platform: finalPlatformById.get(accountId)!,
      text: finalPerAccount?.[accountId]?.text ?? finalText,
      commentText: finalPerAccount?.[accountId]?.commentText ?? finalCommentText,
    })));
    if (editViolations.length) {
      return reply.status(400).send({ error: formatTextLimitError(editViolations), code: "TEXT_LIMIT", violations: editViolations });
    }

    // Same plan gates POST /jobs enforces at creation — editing a draft/pending post is
    // another way to add a Reel, overrides, or more images, so it needs the same checks.
    if (body.data.mediaType === "reel" || body.data.mediaType === "story") {
      const reelBlocked = await enforcePlan(userId, workspaceId, "reels");
      if (reelBlocked) return reply.status(402).send(reelBlocked);
    }
    if (body.data.perAccount && Object.keys(body.data.perAccount).length > 0) {
      const overrideBlocked = await enforcePlan(userId, workspaceId, "overrides");
      if (overrideBlocked) return reply.status(402).send(overrideBlocked);
    }
    if (body.data.mediaUrls && body.data.mediaUrls.length > 0) {
      const imageBlocked = await imageLimitError(workspaceId, body.data.mediaUrls.length);
      if (imageBlocked) return reply.status(402).send(imageBlocked);
    }

    // drafts may stay incomplete; a live (pending) post must still be publishable after the edit
    if (job.status === "pending") {
      const merged = JSON.parse((updateData.content as string | undefined) ?? job.content) as StoredContent;
      const err = mediaError(finalAccountIds.map((aid) => ({ id: aid, platform: finalPlatformById.get(aid)! })), merged);
      if (err) return reply.status(400).send({ error: err, code: "MEDIA_REQUIREMENT" });

      if (merged.mediaUrls?.length) {
        const deadUrl = await findDeadMediaUrl(merged.mediaUrls);
        if (deadUrl) return reply.status(400).send({ error: `This image or video is no longer available: ${deadUrl}. Please re-upload it.`, code: "MEDIA_UNREACHABLE" });
      }
    }

    const updated = await prisma.postJob.update({ where: { id }, data: updateData });

    if (body.data.accountIds) {
      const newIds = body.data.accountIds;
      const toRemove = currentTargets.filter(t => !newIds.includes(t.accountId));
      const toAdd = newIds.filter(nid => !currentTargets.some(t => t.accountId === nid));

      if (toRemove.length > 0) {
        const removedIds = toRemove.map(t => t.id);
        await archivePublishedCount({ id: { in: removedIds } });
        await prisma.postJobTarget.deleteMany({ where: { id: { in: removedIds } } });
      }
      if (toAdd.length > 0) {
        await prisma.postJobTarget.createMany({ data: toAdd.map(accountId => ({ postJobId: id, accountId })) });
      }
    }

    // Delete removed media files from storage (best-effort, non-fatal)
    if (body.data.mediaUrls !== undefined || body.data.youtubeThumbnailUrl !== undefined) {
      try {
        const existing = JSON.parse(job.content) as { mediaUrls?: string[]; youtubeThumbnailUrl?: string };
        const oldUrls = new Set<string>([
          ...(existing.mediaUrls ?? []),
          ...(existing.youtubeThumbnailUrl ? [existing.youtubeThumbnailUrl] : []),
        ]);
        const newUrls = new Set<string>([
          ...(body.data.mediaUrls ?? existing.mediaUrls ?? []),
          ...(body.data.youtubeThumbnailUrl !== undefined
            ? (body.data.youtubeThumbnailUrl ? [body.data.youtubeThumbnailUrl] : [])
            : (existing.youtubeThumbnailUrl ? [existing.youtubeThumbnailUrl] : [])),
        ]);
        const removed = [...oldUrls].filter(u => !newUrls.has(u));
        if (removed.length) {
          const deletable = await filterUrlsSafeToDelete(removed, id, workspaceId);
          await Promise.allSettled(deletable.map(u => storage.delete(u)));
          await prisma.upload.deleteMany({ where: { url: { in: deletable }, userId } });
        }
      } catch { /* non-fatal */ }
    }

    if (body.data.scheduledFor) {
      const blocked = await enforcePlan(userId, workspaceId, "scheduling");
      if (blocked) return reply.status(402).send(blocked);
      await postJobQueue.remove(id);
      await schedulePostJob(id, new Date(body.data.scheduledFor));
    }

    return reply.send(updated);
  });

  // Promote a draft to a scheduled job
  app.post("/jobs/:id/schedule", { preHandler: [withAuth] }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const workspaceId = getWorkspaceId(req);
    const { id } = req.params as { id: string };
    const body = z.object({ scheduledFor: z.string().datetime() }).safeParse(req.body);
    if (!body.success) return reply.status(400).send({ error: "scheduledFor is required" });

    const job = await prisma.postJob.findFirst({
      where: { id, workspaceId },
      select: { status: true, userId: true, content: true, commentText: true, targets: { select: { accountId: true, account: { select: { platform: true } } } } },
    });
    if (!job) return reply.status(404).send({ error: "Job not found" });
    if (job.status !== "draft") return reply.status(409).send({ error: "Only draft jobs can be scheduled" });
    const role = await getWorkspaceRole(userId, workspaceId);
    if (!["owner", "admin"].includes(role ?? "") && job.userId !== userId) {
      return reply.status(403).send({ error: "You can only schedule your own posts.", code: "FORBIDDEN" });
    }

    const blocked = await enforcePlan(userId, workspaceId, "scheduling");
    if (blocked) return reply.status(402).send(blocked);

    const scheduledFor = new Date(body.data.scheduledFor);
    const result = await promoteDraftToScheduled({ id, content: job.content, commentText: job.commentText, targets: job.targets }, scheduledFor);
    if (!result.ok) return reply.status(result.status).send({ error: result.error, code: result.code });

    const updated = await prisma.postJob.findUnique({ where: { id }, include: { targets: { select: TARGET_SELECT } } });
    return reply.send(updated);
  });

  // Full client-review history across the workspace, newest first
  app.get("/reviews", { preHandler: [withAuth] }, async (req, reply) => {
    const workspaceId = getWorkspaceId(req);
    const query = req.query as { cursor?: string; limit?: string };
    const limit = Math.min(Number(query.limit ?? 30), 100);

    const reviews = await prisma.postReview.findMany({
      where: { postJob: { workspaceId } },
      orderBy: { createdAt: "desc" },
      take: limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      select: {
        id: true, result: true, note: true, createdAt: true,
        postJob: {
          select: {
            id: true, content: true, status: true,
            targets: { select: TARGET_SELECT },
          },
        },
      },
    });

    const hasMore = reviews.length > limit;
    const items = hasMore ? reviews.slice(0, limit) : reviews;
    const nextCursor = hasMore ? items[items.length - 1].id : null;

    return reply.send({ items, nextCursor, hasMore });
  });

  // Generate (or reuse) an unauthenticated review link for a client to approve a draft
  app.post("/jobs/:id/share", { preHandler: [withAuth] }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const workspaceId = getWorkspaceId(req);
    const { id } = req.params as { id: string };

    const gateErr = await enforcePlan(userId, workspaceId, "clientApproval");
    if (gateErr) return reply.status(402).send(gateErr);

    const job = await prisma.postJob.findFirst({ where: { id, workspaceId } });
    if (!job) return reply.status(404).send({ error: "Job not found" });
    if (job.status !== "draft") return reply.status(409).send({ error: "Only draft posts can be shared for approval" });
    const role = await getWorkspaceRole(userId, workspaceId);
    if (!["owner", "admin"].includes(role ?? "") && job.userId !== userId) {
      return reply.status(403).send({ error: "You can only share your own posts.", code: "FORBIDDEN" });
    }

    const stillValid = !!job.shareToken && !!job.shareTokenExpiresAt && job.shareTokenExpiresAt > new Date() && !job.shareTokenUsedAt;
    const shareToken = stillValid ? job.shareToken! : crypto.randomBytes(24).toString("base64url");
    const shareTokenExpiresAt = stillValid ? job.shareTokenExpiresAt! : new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    if (!stillValid) {
      await prisma.postJob.update({ where: { id }, data: { shareToken, shareTokenExpiresAt, shareTokenUsedAt: null } });
    }

    return reply.send({ url: `${process.env.WEB_URL ?? "https://posthive.co"}/review/${shareToken}`, expiresAt: shareTokenExpiresAt });
  });

  // Retry only the failed targets on a partially-failed job
  app.post("/jobs/:id/retry-failed", { preHandler: [withAuth] }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const workspaceId = getWorkspaceId(req);
    const { id } = req.params as { id: string };

    const job = await prisma.postJob.findFirst({
      where: { id, workspaceId },
      include: { targets: { select: { id: true, status: true } } },
    });
    if (!job) return reply.status(404).send({ error: "Job not found" });
    if (job.status === "running") return reply.status(409).send({ error: "Job is currently running" });
    const role = await getWorkspaceRole(userId, workspaceId);
    if (!["owner", "admin"].includes(role ?? "") && job.userId !== userId) {
      return reply.status(403).send({ error: "You can only retry your own posts.", code: "FORBIDDEN" });
    }

    const failedTargetIds = job.targets
      .filter((t) => t.status === "post_failed")
      .map((t) => t.id);

    if (failedTargetIds.length === 0) {
      return reply.status(400).send({ error: "No failed targets to retry" });
    }

    // Reset failed targets and job status, then re-queue for immediate execution
    await prisma.postJobTarget.updateMany({
      where: { id: { in: failedTargetIds } },
      data: { status: "pending", error: null, attempts: 0 },
    });

    const scheduledFor = new Date(Date.now() + 5000); // 5s from now
    await prisma.postJob.update({
      where: { id },
      data: { status: "pending", scheduledFor },
    });

    await postJobQueue.remove(id).catch(() => {});
    await schedulePostJob(id, scheduledFor);

    return reply.status(200).send({ retrying: failedTargetIds.length });
  });

  // Delete a job and clean up associated media
  app.delete("/jobs/:id", { preHandler: [withAuth] }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const workspaceId = getWorkspaceId(req);
    const { id } = req.params as { id: string };

    const job = await prisma.postJob.findFirst({ where: { id, workspaceId }, select: { status: true, content: true, userId: true } });
    if (!job) return reply.status(404).send({ error: "Job not found" });
    if (job.status === "running") return reply.status(409).send({ error: "Cannot delete a job that is currently running" });
    const role = await getWorkspaceRole(userId, workspaceId);
    if (!["owner", "admin"].includes(role ?? "") && job.userId !== userId) {
      return reply.status(403).send({ error: "You can only delete your own posts.", code: "FORBIDDEN" });
    }

    // Delete media files from storage
    try {
      const content = JSON.parse(job.content) as { mediaUrls?: string[]; youtubeThumbnailUrl?: string };
      const urlsToDelete = [
        ...(content.mediaUrls ?? []),
        ...(content.youtubeThumbnailUrl ? [content.youtubeThumbnailUrl] : []),
      ];
      if (urlsToDelete.length) {
        const deletable = await filterUrlsSafeToDelete(urlsToDelete, id, workspaceId);
        await Promise.allSettled(deletable.map((url) => storage.delete(url)));
        await prisma.upload.deleteMany({ where: { url: { in: deletable } } });
      }
    } catch { /* non-fatal */ }

    // Remove from queue if pending
    if (job.status === "pending") await postJobQueue.remove(id).catch(() => {});

    // Targets are deleted automatically via onDelete: Cascade — archive their published
    // count first so /stats/public's lifetime total survives this delete.
    await archivePublishedCount({ postJobId: id });
    await prisma.postJob.delete({ where: { id } });

    return reply.status(204).send();
  });

  // DELETE /jobs/bulk — delete up to 500 jobs in one request
  app.delete("/jobs/bulk", { preHandler: [withAuth] }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const workspaceId = getWorkspaceId(req);

    const parsed = z.object({
      ids: z.array(z.string().cuid()).min(1).max(500).optional(),
      // Delete every job of this status in the workspace — not bound to whatever
      // page the client happened to have loaded (jobs list only loads 50 at a time).
      status: z.enum(["draft", "pending", "done", "failed"]).optional(),
    }).refine((b) => !!b.ids !== !!b.status, { message: "Provide exactly one of ids or status" })
      .safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: parsed.error.flatten() });
    const { ids, status } = parsed.data;

    // Fetch all jobs — verify ownership + skip running
    const jobs = await prisma.postJob.findMany({
      where: ids
        ? { id: { in: ids }, workspaceId }
        : { workspaceId, status: { in: STATUS_FILTER_MAP[status!] } },
      select: { id: true, status: true, content: true, userId: true },
    });

    const role = await getWorkspaceRole(userId, workspaceId);
    const isAdmin = ["owner", "admin"].includes(role ?? "");

    const deletableIds: string[] = [];
    const mediaUrlsToDelete: string[] = [];

    for (const job of jobs) {
      if (job.status === "running") continue;
      if (!isAdmin && job.userId !== userId) continue;
      deletableIds.push(job.id);
      try {
        const content = JSON.parse(job.content) as { mediaUrls?: string[]; youtubeThumbnailUrl?: string };
        if (content.mediaUrls?.length) mediaUrlsToDelete.push(...content.mediaUrls);
        if (content.youtubeThumbnailUrl) mediaUrlsToDelete.push(content.youtubeThumbnailUrl);
      } catch { /* non-fatal */ }
    }

    if (!deletableIds.length) return reply.status(200).send({ deleted: 0 });

    // Remove pending jobs from queue in parallel
    const pendingIds = jobs.filter(j => j.status === "pending" && deletableIds.includes(j.id)).map(j => j.id);
    await Promise.allSettled(pendingIds.map(id => postJobQueue.remove(id)));

    // Delete media files — capped concurrency so a large bulk delete doesn't fire
    // hundreds/thousands of storage calls at once. No delay between batches (unlike
    // cleanupCron's background throttling) since this is a request a user is waiting on.
    if (mediaUrlsToDelete.length) {
      const deletable = await filterUrlsSafeToDelete(mediaUrlsToDelete, deletableIds, workspaceId);
      const DELETE_BATCH = 50;
      for (let i = 0; i < deletable.length; i += DELETE_BATCH) {
        const batch = deletable.slice(i, i + DELETE_BATCH);
        await Promise.allSettled(batch.map((url) => storage.delete(url)));
      }
      await prisma.upload.deleteMany({ where: { url: { in: deletable } } });
    }

    // Bulk delete — targets cascade. Archive their published count first (status: "done"
    // is a valid bulk-delete filter, so this can wipe hundreds of published posts at once).
    await archivePublishedCount({ postJobId: { in: deletableIds } });
    const { count } = await prisma.postJob.deleteMany({ where: { id: { in: deletableIds } } });

    return reply.status(200).send({ deleted: count });
  });

  // GET /jobs/targets/:targetId/analytics
  app.get("/jobs/targets/:targetId/analytics", { preHandler: [withAuth] }, async (req, reply) => {
    const workspaceId = getWorkspaceId(req);
    const { targetId } = req.params as { targetId: string };

    const target = await prisma.postJobTarget.findFirst({
      where: { id: targetId, postJob: { workspaceId } },
      select: {
        platformPostId: true,
        status: true,
        accountId: true,
        account: { select: { platform: true, credentials: true, expiresAt: true, warnedExpiryAt: true, createdAt: true, updatedAt: true, id: true, userId: true, workspaceId: true, displayName: true, avatarUrl: true, refreshToken: true, charLimit: true } },
      },
    });

    if (!target) return reply.status(404).send({ error: "Target not found" });
    if (!target.platformPostId) return reply.status(400).send({ error: "Post not yet published" });

    const adapter = adapters.find(a => a.name === target.account.platform);
    if (!adapter?.getAnalytics) {
      return reply.status(400).send({ error: "Analytics not supported for this platform" });
    }

    try {
      const analytics = await adapter.getAnalytics(target.account, target.platformPostId);
      return reply.send(analytics);
    } catch (err) {
      return reply.status(502).send({ error: err instanceof Error ? err.message : "Failed to fetch analytics" });
    }
  });
}
