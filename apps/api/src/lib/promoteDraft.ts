import { prisma } from "./prisma.js";
import { schedulePostJob } from "./queue.js";
import { validateStoredContent, type StoredContent } from "./platformValidation.js";
import { findDeadMediaUrl } from "./mediaFormat.js";

export type PromoteResult =
  | { ok: true }
  | { ok: false; status: number; error: string; code?: string };

/**
 * Validates a draft's content/media, then atomically flips it from "draft" to
 * "pending" and schedules it. The update's `where` only matches while the row is
 * still a draft, so two concurrent callers (e.g. a double-clicked approve button)
 * can't both succeed and double-schedule the same post.
 */
export async function promoteDraftToScheduled(
  job: { id: string; content: string; commentText: string | null; targets: { accountId: string; account: { platform: string } }[] },
  scheduledFor: Date,
  extraWhere: Record<string, unknown> = {},
  extraData: Record<string, unknown> = {},
): Promise<PromoteResult> {
  const content = JSON.parse(job.content) as StoredContent;
  const err = validateStoredContent(job.targets.map((t) => ({ id: t.accountId, platform: t.account.platform })), content, job.commentText);
  if (err) return { ok: false, status: 400, error: err, code: "MEDIA_REQUIREMENT" };
  if (content.mediaUrls?.length) {
    const deadUrl = await findDeadMediaUrl(content.mediaUrls);
    if (deadUrl) return { ok: false, status: 400, error: `This image or video is no longer available: ${deadUrl}`, code: "MEDIA_UNREACHABLE" };
  }

  const result = await prisma.postJob.updateMany({
    where: { id: job.id, status: "draft", ...extraWhere },
    data: { status: "pending", scheduledFor, reviewNote: null, reviewNoteAt: null, ...extraData },
  });
  if (result.count === 0) {
    return { ok: false, status: 409, error: "This post was already approved, scheduled, or rejected." };
  }

  await schedulePostJob(job.id, scheduledFor);

  // Mark uploaded files as claimed so the orphan cron leaves them alone — drafts skip
  // this at creation, so it must happen here before the job goes live.
  try {
    if (content.mediaUrls?.length) {
      await prisma.upload.updateMany({ where: { url: { in: content.mediaUrls } }, data: { claimedAt: new Date() } });
    }
  } catch { /* malformed content — nothing to claim */ }

  return { ok: true };
}
