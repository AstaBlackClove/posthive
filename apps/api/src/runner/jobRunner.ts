/**
 * Job runner — processes a single PostJob end-to-end.
 *
 * State machine per PostJobTarget:
 *   pending → (createPost) → post_done → (createComment?) → comment_done
 *                         ↘ post_failed
 *                                       ↘ comment_failed
 *
 * Dry-run mode (PostJob.dryRun = true):
 *   Skips all real platform API calls. Simulates success with fake IDs.
 *   Everything else runs for real — BullMQ, DB state machine, retries.
 *   Use this to verify the full scheduling flow without posting anything.
 */

import * as Sentry from "@sentry/node";
import type { PostJob, PostJobTarget, Account } from "@prisma/client";
import { getAdapter } from "../adapters/index.js";
import { prisma } from "../lib/prisma.js";
import { schedulePostJob } from "../lib/queue.js";
import { isSsrfBlocked } from "../lib/ssrf.js";
import { getPlan } from "../lib/plans.js";
import { sendPostFailedEmail, sendAccountExpiryEmail } from "../lib/mailer.js";
import { isDeadTokenError } from "../lib/tokenRevocation.js";
import { findDeadMediaUrl } from "../lib/mediaFormat.js";
import type { PostResult, CommentResult } from "../adapters/types.js";
import type { StorageAdapter } from "../lib/storage.js";

const MAX_ATTEMPTS = 3;

// Some platforms (Pixelfed, and Facebook/Instagram when their proactive refresh
// cron missed it) only reveal a dead token when a real post attempt fails here —
// not every 12h via tokenRefreshCron. Catch it here too, once per account.
async function notifyIfDeadToken(err: unknown, account: Account): Promise<void> {
  if (account.warnedExpiryAt) return;
  const msg = err instanceof Error ? err.message : String(err);
  if (!isDeadTokenError(msg)) return;
  const user = await prisma.user.findUnique({ where: { id: account.userId }, select: { email: true } });
  if (!user?.email) return;
  await sendAccountExpiryEmail(user.email, account.platform, account.displayName, 0)
    .catch((e) => console.warn(`[runner] reconnect email failed for account ${account.id}:`, e));
  await prisma.account.update({ where: { id: account.id }, data: { warnedExpiryAt: new Date() } });
}

type FullTarget = PostJobTarget & { account: Account };
type PerAccountOverride = { text?: string; commentText?: string };
type JobContent = {
  text: string;
  mediaUrls?: string[];
  altTexts?: string[];
  mediaType?: "post" | "reel" | "story";
  youtubeType?: "short" | "video";
  youtubeVideoUrl?: string;
  youtubeThumbnailUrl?: string;
  youtubeVisibility?: "public" | "unlisted" | "private";
  youtubeTags?: string[];
  youtubeMadeForKids?: boolean;
  youtubePaidPromotion?: boolean;
  locationId?: string;
  userTags?: string[];
  collaborators?: string[];
  instagramTrialReel?: boolean;
  instagramTrialGraduation?: "MANUAL" | "SS_PERFORMANCE";
  instagramCoverUrl?: string;
  pixelfedSensitive?: boolean;
  pixelfedVisibility?: "public" | "unlisted" | "private";
  linkedinVisibility?: "PUBLIC" | "CONNECTIONS";
  blueskyLanguage?: string;
  blueskyContentWarning?: string;
  tiktokTitle?: string;
  tiktokPrivacyLevel?: string;
  tiktokDisableComment?: boolean;
  tiktokDisableDuet?: boolean;
  tiktokDisableStitch?: boolean;
  tiktokBrandedContent?: boolean;
  tiktokYourBrand?: boolean;
  perAccount?: Record<string, PerAccountOverride>;
};

// Simulated results returned in dry-run mode
function dryRunPostResult(platform: string): PostResult {
  const fakeId = `dry-run:${platform}:${Date.now()}`;
  return {
    platformPostId: fakeId,
    replyContext: { uri: fakeId, cid: "dry-run-cid" },
  };
}

function dryRunCommentResult(platform: string): CommentResult {
  return { platformCommentId: `dry-run:comment:${platform}:${Date.now()}` };
}

export async function runJob(
  job: PostJob & { targets: FullTarget[] },
  storage?: StorageAdapter
): Promise<void> {
  await prisma.postJob.update({
    where: { id: job.id },
    data: { status: "running" },
  });

  if (job.dryRun) {
    console.log(`[runner] DRY RUN — job ${job.id} — no real API calls will be made`);
  }

  // Block execution if workspace subscription is on hold or cancelled
  if (process.env.ENABLE_BILLING === "true" && job.workspaceId) {
    const ws = await prisma.workspace.findUnique({
      where: { id: job.workspaceId },
      select: { planStatus: true, onHoldSince: true },
    });
    const GRACE_MS = 3 * 24 * 60 * 60 * 1000;
    const inGrace = ws?.planStatus === "on_hold" && ws.onHoldSince != null && Date.now() - ws.onHoldSince.getTime() < GRACE_MS;
    if ((ws?.planStatus === "on_hold" && !inGrace) || ws?.planStatus === "cancelled") {
      await prisma.postJobTarget.updateMany({
        where: { postJobId: job.id },
        data: { status: "post_failed", error: `Subscription ${ws.planStatus} — post skipped` },
      });
      await prisma.postJob.update({ where: { id: job.id }, data: { status: "failed" } });
      console.warn(`[runner] job ${job.id} skipped — workspace ${job.workspaceId} planStatus=${ws.planStatus}`);
      return;
    }
  }

  const content: JobContent = JSON.parse(job.content);

  // Re-check media once for the whole job, right before publish — not just at schedule
  // time. A file can die (orphan-cleanup, manual delete) during the gap between
  // scheduling and the job firing. All targets share the same mediaUrls, so this runs
  // once here instead of once per platform inside runTarget.
  if (!job.dryRun && content.mediaUrls?.length) {
    const deadUrl = await findDeadMediaUrl(content.mediaUrls);
    if (deadUrl) {
      await prisma.postJobTarget.updateMany({
        where: { postJobId: job.id, status: "pending" },
        data: { status: "post_failed", error: `Media no longer available at publish time: ${deadUrl}` },
      });
      await prisma.postJob.update({ where: { id: job.id }, data: { status: "failed" } });
      console.warn(`[runner] job ${job.id} skipped — dead media URL: ${deadUrl}`);
      return;
    }
  }

  await Promise.allSettled(
    job.targets.map((target) => {
      const override = content.perAccount?.[target.accountId];
      const effectiveContent = {
        text: override?.text ?? content.text,
        mediaUrls: content.mediaUrls ?? [],
        altTexts: content.altTexts,
        mediaType: content.mediaType,
        youtubeType: content.youtubeType,
        youtubeVideoUrl: content.youtubeVideoUrl,
        youtubeThumbnailUrl: content.youtubeThumbnailUrl,
        youtubeVisibility: content.youtubeVisibility,
        youtubeTags: content.youtubeTags,
        youtubeMadeForKids: content.youtubeMadeForKids,
        youtubePaidPromotion: content.youtubePaidPromotion,
        locationId: content.locationId,
        userTags: content.userTags,
        collaborators: content.collaborators,
        instagramTrialReel: content.instagramTrialReel,
        instagramTrialGraduation: content.instagramTrialGraduation,
        instagramCoverUrl: content.instagramCoverUrl,
        pixelfedSensitive: content.pixelfedSensitive,
        pixelfedVisibility: content.pixelfedVisibility,
        linkedinVisibility: content.linkedinVisibility,
        blueskyLanguage: content.blueskyLanguage,
        blueskyContentWarning: content.blueskyContentWarning,
        tiktokTitle: content.tiktokTitle,
        tiktokPrivacyLevel: content.tiktokPrivacyLevel,
        tiktokDisableComment: content.tiktokDisableComment,
        tiktokDisableDuet: content.tiktokDisableDuet,
        tiktokDisableStitch: content.tiktokDisableStitch,
        tiktokBrandedContent: content.tiktokBrandedContent,
        tiktokYourBrand: content.tiktokYourBrand,
      };
      const effectiveComment = override?.commentText !== undefined ? override.commentText : job.commentText;
      return runTarget(target, effectiveContent, effectiveComment, job.dryRun);
    })
  );

  const updated = await prisma.postJobTarget.findMany({
    where: { postJobId: job.id },
    select: { status: true },
  });

  const allDone = updated.every((t) =>
    t.status === "comment_done" || t.status === "post_done"
  );
  const anyPostFailed = updated.some((t) => t.status === "post_failed");
  const anyCommentFailed = updated.some((t) => t.status === "comment_failed");
  const anyFailed = anyPostFailed || anyCommentFailed;

  const finalStatus = allDone && !anyFailed ? "done" : anyFailed ? "failed" : "running";
  await prisma.postJob.update({ where: { id: job.id }, data: { status: finalStatus } });

  // Spawn next repeat occurrence when this job succeeds
  if (finalStatus === "done" && !job.dryRun) {
    const fullJob = await prisma.postJob.findUnique({
      where: { id: job.id },
      select: { repeatInterval: true, repeatEndsAt: true, repeatParentId: true, scheduledFor: true,
                content: true, commentText: true, userId: true, workspaceId: true,
                targets: { select: { accountId: true } } },
    });
    // Check workspace plan is still active before spawning next repeat
    const ws = fullJob?.workspaceId
      ? await prisma.workspace.findUnique({ where: { id: fullJob.workspaceId }, select: { plan: true, planStatus: true } })
      : null;
    const planActive = !ws || (!["cancelled", "on_hold"].includes(ws.planStatus) && getPlan(ws.plan).maxPostsPerMonth !== 0);
    if (fullJob?.repeatInterval && fullJob.scheduledFor && planActive) {
      const next = new Date(fullJob.scheduledFor);
      if (fullJob.repeatInterval === "daily")   next.setDate(next.getDate() + 1);
      if (fullJob.repeatInterval === "weekly")  next.setDate(next.getDate() + 7);
      if (fullJob.repeatInterval === "monthly") next.setMonth(next.getMonth() + 1);

      const endsAt = fullJob.repeatEndsAt;
      if (!endsAt || next <= endsAt) {
        const parentId = fullJob.repeatParentId ?? job.id; // flat chain — always point to root
        const nextJob = await prisma.postJob.create({
          data: {
            scheduledFor: next,
            status: "pending",
            content: fullJob.content,
            commentText: fullJob.commentText,
            userId: fullJob.userId,
            workspaceId: fullJob.workspaceId,
            repeatInterval: fullJob.repeatInterval,
            repeatEndsAt: endsAt,
            repeatParentId: parentId,
            targets: { create: fullJob.targets.map(t => ({ accountId: t.accountId })) },
          },
        });
        await schedulePostJob(nextJob.id, next);
        console.log(`[runner] spawned repeat job ${nextJob.id} (${fullJob.repeatInterval}) for ${next.toISOString()}`);
      }
    }
  }

  // Sync LibraryItem status if this job was drip-scheduled
  if (finalStatus === "done" || finalStatus === "failed") {
    await prisma.libraryItem.updateMany({
      where: { scheduledJobId: job.id },
      data: {
        status: finalStatus === "done" ? "published" : "failed",
        publishedAt: finalStatus === "done" ? new Date().toISOString() : undefined,
        errorMessage: finalStatus === "failed" ? "One or more platforms failed" : undefined,
      },
    });
  }

  // Send failure email for non-library, non-dryRun failed jobs — at most one per user per
  // day. A user with a broken connection can fail dozens of jobs a day; without this, each
  // one sends its own email (confirmed: one user hit 129 failed jobs in a week), which on a
  // capped email plan can crowd out other users' verification/reset mail for the day.
  if (finalStatus === "failed" && !job.dryRun) {
    const isLibraryJob = await prisma.libraryItem.count({ where: { scheduledJobId: job.id } }) > 0;
    if (!isLibraryJob) {
      // Proxy for "already emailed today" — approximate (a prior library-only failure
      // wouldn't have emailed either) but errs toward sending fewer, not more.
      // shortcut: two jobs for the same user failing at the exact same instant can both
      // read 0 before either commits, sending 2 emails instead of 1 — rare, and still far
      // better than one per failed job. Revisit only if that race starts happening often.
      const otherFailureToday = await prisma.postJob.count({
        where: {
          userId: job.userId,
          id: { not: job.id },
          status: "failed",
          updatedAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
      });
      if (otherFailureToday === 0) {
        const user = await prisma.user.findUnique({
          where: { id: job.userId },
          select: { email: true },
        });
        if (user?.email && job.scheduledFor) {
          const platforms = job.targets
            .filter(t => t.status === "post_failed" || t.status === "comment_failed")
            .map(t => t.account.platform);
          sendPostFailedEmail(user.email, platforms, job.scheduledFor, job.id).catch((err) => {
            console.warn(`[runner] failed to send failure email for job ${job.id}:`, err.message);
          });
        }
      }
    }
  }

  // Fire outbound webhook (silent fail — never affects job status)
  if (!job.dryRun) {
    const wsRow = job.workspaceId
      ? await prisma.workspace.findUnique({ where: { id: job.workspaceId }, select: { webhookUrl: true } })
      : null;
    if (wsRow?.webhookUrl && !isSsrfBlocked(wsRow.webhookUrl)) {
      const platforms = job.targets.map(t => t.account.platform);
      fetch(wsRow.webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event: "post.published",
          postId: job.id,
          status: finalStatus,
          scheduledFor: job.scheduledFor,
          platforms,
          text: content.text,
        }),
        signal: AbortSignal.timeout(10_000),
      }).catch((err) => {
        console.warn(`[runner] webhook delivery failed for job ${job.id}:`, err.message);
      });
    }
  }

  // Clean up stored media if all posts succeeded (even if first comment failed)
  const postingSucceeded = !anyPostFailed;
  if (postingSucceeded && !job.dryRun && storage) {
    const urlsToClean = [
      ...(content.mediaUrls ?? []),
      ...(content.youtubeThumbnailUrl ? [content.youtubeThumbnailUrl] : []),
    ];
    const ownedUrls = urlsToClean.filter((url) => storage.ownsUrl(url));
    if (ownedUrls.length) {
      const deletableUrls = await filterUrlsSafeToDelete(ownedUrls, job.id, job.workspaceId);

      if (deletableUrls.length) {
        await Promise.allSettled(
          deletableUrls.map((url) => {
            console.log(`[storage] deleting ${url} after successful post`);
            return storage.delete(url);
          })
        );
        await prisma.upload.deleteMany({ where: { url: { in: deletableUrls } } });
      }
    }
  }
}

// Same media can be reused across multiple scheduled PostJobs (e.g. one video
// posted at several times). Deleting it the moment one job is done with it 404s
// every other job still waiting to use it — only delete URLs nothing else needs.
// Used by the post-success cleanup here and by the job edit/delete routes.
export async function filterUrlsSafeToDelete(
  urls: string[],
  excludeJobId: string | string[],
  workspaceId: string | null,
): Promise<string[]> {
  const excludeIds = Array.isArray(excludeJobId) ? excludeJobId : [excludeJobId];
  const otherJobs = await prisma.postJob.findMany({
    where: { id: { notIn: excludeIds }, workspaceId, status: { in: ["draft", "pending", "running"] } },
    select: { content: true },
  });
  return urls.filter((url) => !otherJobs.some((j) => j.content.includes(url)));
}

type EffectiveContent = {
  text: string;
  mediaUrls: string[];
  altTexts?: string[];
  mediaType?: "post" | "reel" | "story";
  youtubeType?: "short" | "video";
  youtubeVideoUrl?: string;
  youtubeThumbnailUrl?: string;
  youtubeVisibility?: "public" | "unlisted" | "private";
  youtubeTags?: string[];
  youtubeMadeForKids?: boolean;
  youtubePaidPromotion?: boolean;
  linkedinVisibility?: "PUBLIC" | "CONNECTIONS";
  blueskyLanguage?: string;
  blueskyContentWarning?: string;
  tiktokTitle?: string;
  tiktokPrivacyLevel?: string;
  tiktokDisableComment?: boolean;
  tiktokDisableDuet?: boolean;
  tiktokDisableStitch?: boolean;
  tiktokBrandedContent?: boolean;
  tiktokYourBrand?: boolean;
};

async function runTarget(
  target: FullTarget,
  content: EffectiveContent,
  commentText: string | null,
  dryRun: boolean
): Promise<void> {
  const adapter = getAdapter(target.account.platform);

  if (target.status === "pending") {
    if (target.attempts >= MAX_ATTEMPTS) {
      await setTargetStatus(target.id, "post_failed", { error: "Max attempts reached" });
      return;
    }

    await prisma.postJobTarget.update({
      where: { id: target.id },
      data: { attempts: { increment: 1 } },
    });

    let refreshedAccount: Account;
    try {
      refreshedAccount = dryRun
        ? target.account
        : await adapter.refreshTokenIfNeeded(target.account);
    } catch (err) {
      await notifyIfDeadToken(err, target.account);
      await setTargetStatus(target.id, "post_failed", { error: String(err) });
      return;
    }

    let postResult: PostResult;
    try {
      postResult = dryRun
        ? dryRunPostResult(target.account.platform)
        : await adapter.createPost(refreshedAccount, content);
    } catch (err) {
      console.error(`[runner] createPost failed for ${target.account.platform} (account ${target.accountId}):`, err);
      Sentry.captureException(err, {
        tags: { component: "runner", platform: target.account.platform },
        extra: { postJobId: target.postJobId, accountId: target.accountId },
      });
      await notifyIfDeadToken(err, target.account);
      await setTargetStatus(target.id, "post_failed", { error: String(err) });
      return;
    }

    await prisma.postJobTarget.update({
      where: { id: target.id },
      data: {
        status: "post_done",
        platformPostId: postResult.platformPostId,
        permalink: postResult.permalink ?? null,
        replyContext: JSON.stringify(postResult.replyContext),
        error: null,
      },
    });

    target = { ...target, status: "post_done", replyContext: JSON.stringify(postResult.replyContext) };
  }

  // Platforms that don't support first comments
  const NO_COMMENT_PLATFORMS = new Set(["pinterest", "telegram", "tumblr", "linkedin", "tiktok", "googlebusiness"]);
  if (!commentText || target.status !== "post_done" || NO_COMMENT_PLATFORMS.has(target.account.platform)) return;

  // YouTube private videos don't accept API comments
  if (target.account.platform === "youtube" && content.youtubeVisibility === "private") return;

  const replyContext = target.replyContext ? JSON.parse(target.replyContext) : null;
  if (!replyContext) {
    await setTargetStatus(target.id, "comment_failed", {
      error: "post_done but replyContext is missing — cannot comment",
    });
    return;
  }

  let refreshedAccount: Account;
  try {
    refreshedAccount = dryRun
      ? target.account
      : await adapter.refreshTokenIfNeeded(target.account);
  } catch (err) {
    await notifyIfDeadToken(err, target.account);
    await setTargetStatus(target.id, "comment_failed", { error: String(err) });
    return;
  }

  try {
    if (!dryRun) {
      await adapter.createComment(refreshedAccount, replyContext, commentText);
    } else {
      dryRunCommentResult(target.account.platform); // simulated — no API call
    }
    await setTargetStatus(target.id, "comment_done", {});
  } catch (err) {
    Sentry.captureException(err, {
      tags: { component: "runner", platform: target.account.platform, step: "createComment" },
      extra: { postJobId: target.postJobId, accountId: target.accountId },
    });
    await notifyIfDeadToken(err, target.account);
    await setTargetStatus(target.id, "comment_failed", { error: String(err) });
  }
}

async function setTargetStatus(
  id: string,
  status: string,
  extra: { error?: string }
): Promise<void> {
  await prisma.postJobTarget.update({
    where: { id },
    data: { status, error: extra.error ?? null },
  });
}
