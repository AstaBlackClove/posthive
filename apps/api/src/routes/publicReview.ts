import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import type { StoredContent } from "../lib/platformValidation.js";
import { promoteDraftToScheduled } from "../lib/promoteDraft.js";
import { sendClientApprovalResultEmail } from "../lib/mailer.js";

const NOT_FOUND = { error: "This review link is invalid or has expired." };

// Unauthenticated routes — a client with no Posthive account approves/rejects a shared draft.
// Never select or return anything beyond what a client needs to see (no workspaceId, userId, email).

// For the mutating routes — only a still-live, not-yet-acted-on token can approve/reject.
function findPendingShareJob(token: string) {
  return prisma.postJob.findFirst({
    where: { shareToken: token, shareTokenExpiresAt: { gt: new Date() }, status: "draft", shareTokenUsedAt: null },
    include: {
      user: { select: { email: true, name: true } },
      targets: { select: { accountId: true, account: { select: { platform: true, displayName: true, avatarUrl: true } } } },
    },
  });
}

// For the read-only GET — the token stays valid (within its expiry window) even after
// it's been acted on, so a client reopening the link sees the result, not a dead error.
function findShareJobAny(token: string) {
  return prisma.postJob.findFirst({
    where: { shareToken: token, shareTokenExpiresAt: { gt: new Date() } },
    select: {
      status: true, content: true, commentText: true, scheduledFor: true, shareTokenUsedAt: true,
      targets: { select: { accountId: true, account: { select: { platform: true, displayName: true, avatarUrl: true } } } },
    },
  });
}

export async function publicReviewRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    "/public/review/:token",
    { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const { token } = req.params as { token: string };
      const job = await findShareJobAny(token);
      if (!job) return reply.status(404).send(NOT_FOUND);

      if (job.shareTokenUsedAt) {
        // Approve promotes the job out of "draft"; reject leaves it as "draft".
        return reply.send({
          resolved: true,
          result: job.status === "draft" ? "rejected" : "approved",
          resolvedAt: job.shareTokenUsedAt,
        });
      }

      const content = JSON.parse(job.content) as StoredContent;
      return reply.send({
        resolved: false,
        text: content.text ?? "",
        mediaUrls: content.mediaUrls ?? [],
        commentText: job.commentText,
        scheduledFor: job.scheduledFor,
        targets: job.targets.map((t) => ({
          platform: t.account.platform,
          displayName: t.account.displayName,
          avatarUrl: t.account.avatarUrl,
        })),
      });
    },
  );

  app.post(
    "/public/review/:token/approve",
    { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const { token } = req.params as { token: string };
      const job = await findPendingShareJob(token);
      if (!job) return reply.status(404).send(NOT_FOUND);
      if (!job.scheduledFor) {
        return reply.status(400).send({ error: "No schedule time was set for this post. Ask the post's creator to set one before sharing." });
      }

      // extraWhere matches only while this exact token is still unused, so a double-click
      // or two reviewers hitting approve at once can't both win and double-schedule it.
      const result = await promoteDraftToScheduled(
        job,
        job.scheduledFor,
        { shareToken: token, shareTokenUsedAt: null },
        { shareTokenUsedAt: new Date() },
      );
      if (!result.ok) return reply.status(result.status).send({ error: result.error, code: result.code });

      await prisma.postReview.create({ data: { postJobId: job.id, result: "approved" } });
      if (job.user.email) {
        await sendClientApprovalResultEmail(job.user.email, job.user.name ?? "there", "approved", job.id);
      }
      return reply.send({ ok: true });
    },
  );

  app.post(
    "/public/review/:token/reject",
    { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const { token } = req.params as { token: string };
      const body = z.object({ note: z.string().max(2000).optional() }).safeParse(req.body ?? {});
      const job = await findPendingShareJob(token);
      if (!job) return reply.status(404).send(NOT_FOUND);

      // Same atomic guard as approve — matches only while this token is still unused,
      // so two concurrent rejects can't both fire the owner email. Both writes are
      // plain DB calls with no external I/O between them, so they go in one transaction —
      // a dropped connection can't flip the draft to rejected without also logging it.
      const note = body.success ? body.data.note : undefined;
      const resolved = await prisma.$transaction(async (tx) => {
        const result = await tx.postJob.updateMany({
          where: { id: job.id, status: "draft", shareToken: token, shareTokenUsedAt: null },
          data: {
            shareTokenUsedAt: new Date(),
            reviewNote: note ?? null,
            reviewNoteAt: new Date(),
          },
        });
        if (result.count === 0) return false;
        await tx.postReview.create({ data: { postJobId: job.id, result: "rejected", note: note ?? null } });
        return true;
      });
      if (!resolved) return reply.status(409).send(NOT_FOUND);

      if (job.user.email) {
        await sendClientApprovalResultEmail(job.user.email, job.user.name ?? "there", "rejected", job.id, note);
      }
      return reply.send({ ok: true });
    },
  );
}
