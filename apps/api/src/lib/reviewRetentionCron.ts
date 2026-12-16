/**
 * Review history retention cron — deletes PostReview rows (client approve/reject
 * history) older than 30 days, and clears the same-age "latest feedback" badge on
 * PostJob so it can't outlive the history row it came from. Nothing else reads
 * either past that window.
 *
 * Runs once a day.
 */

import { prisma } from "./prisma.js";

const RETENTION_DAYS = 30;

async function pruneOldReviews(): Promise<void> {
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const { count } = await prisma.postReview.deleteMany({ where: { createdAt: { lt: cutoff } } });
  if (count > 0) console.log(`[reviewRetentionCron] deleted ${count} review row(s) older than ${RETENTION_DAYS} days`);

  const { count: badgesCleared } = await prisma.postJob.updateMany({
    where: { reviewNoteAt: { lt: cutoff } },
    data: { reviewNote: null, reviewNoteAt: null },
  });
  if (badgesCleared > 0) console.log(`[reviewRetentionCron] cleared ${badgesCleared} stale feedback badge(s)`);
}

export function startReviewRetentionCron(): void {
  pruneOldReviews().catch((err) => console.error("[reviewRetentionCron] initial run failed:", err));
  setInterval(() => {
    pruneOldReviews().catch((err) => console.error("[reviewRetentionCron] run failed:", err));
  }, 24 * 60 * 60 * 1000);

  console.log("[reviewRetentionCron] started — checking once a day");
}
