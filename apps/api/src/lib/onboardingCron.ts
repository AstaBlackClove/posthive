import cron from "node-cron";
import * as Sentry from "@sentry/node";
import { prisma } from "./prisma.js";
import { sendDay0ConnectNudgeEmail, sendDay1ConnectNudgeEmail, sendDay1NudgeEmail, sendDay3NudgeEmail, sendDay7NudgeEmail, sendTrialExpiryEmail, sendDay14WinbackEmail } from "./mailer.js";
import { dodo } from "../routes/billing.js";

// Dodo retries a failed renewal for up to 13 days, then leaves the subscription
// on_hold forever with no webhook — nothing else ever moves it off on_hold.
const ON_HOLD_EXPIRY_MS = 14 * 24 * 60 * 60 * 1000;

let isExpiringOnHold = false;

// Internal/test accounts never get onboarding nudges — set via env so an
// address isn't hardcoded in this open-source repo.
const INTERNAL_TEST_EMAILS = (process.env.INTERNAL_TEST_EMAILS ?? "")
  .split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);

function excludeInternal<T extends { email: string }>(users: T[]): T[] {
  return users.filter((u) => {
    const email = u.email.toLowerCase();
    return !email.endsWith("@posthive.co") && !INTERNAL_TEST_EMAILS.includes(email);
  });
}

export async function expireStaleOnHold(): Promise<void> {
  if (isExpiringOnHold) {
    console.log("[onboarding-cron] on_hold expiry — previous run still in progress, skipping");
    return;
  }
  isExpiringOnHold = true;
  try {
    const cutoff = new Date(Date.now() - ON_HOLD_EXPIRY_MS);
    const stale = await prisma.workspace.findMany({
      where: { planStatus: "on_hold", onHoldSince: { lte: cutoff } },
      select: { id: true, dodoSubId: true },
    });
    if (!stale.length) return;

    let cancelled = 0;
    for (const ws of stale) {
      // Atomic claim: only proceed if the workspace is still on_hold right now.
      // Guards against a customer paying between the findMany above and this
      // write — a bare update would overwrite a subscription just renewed.
      const claimed = await prisma.workspace.updateMany({
        where: { id: ws.id, planStatus: "on_hold" },
        data: { plan: "cancelled", planStatus: "cancelled" },
      });
      if (claimed.count === 0) continue; // renewed or already handled elsewhere

      cancelled++;

      // Local state is already cancelled at this point — 14 days past on_hold,
      // the subscription is dead on Dodo's side regardless. A failure here (e.g.
      // already cancelled remotely) must not undo the local cleanup above.
      if (ws.dodoSubId) {
        try {
          await dodo.subscriptions.update(ws.dodoSubId, {
            status: "cancelled",
            cancel_reason: "cancelled_by_merchant",
            cancellation_comment: "Payment retries exhausted — on_hold for 14+ days with no resolution",
          } as Parameters<typeof dodo.subscriptions.update>[1]);
        } catch (err) {
          console.error(`[onboarding-cron] Dodo cancel failed for workspace ${ws.id} (local state already cancelled):`, err);
          Sentry.captureException(err, { tags: { component: "onboarding-cron", workspaceId: ws.id } });
        }
      }
    }
    if (cancelled > 0) console.log(`[onboarding-cron] on_hold expiry: ${cancelled}/${stale.length} workspace(s) cancelled`);
  } finally {
    isExpiringOnHold = false;
  }
}

async function runOnboardingNudges(): Promise<void> {
  const now = Date.now();

  // Day 0: signed up 1-13h ago, no accounts connected yet — starts after 1h so it
  // doesn't land while the user is still mid-onboarding
  const day0ConnectStart = new Date(now - (13 * 60 * 60 * 1000));
  const day0ConnectEnd   = new Date(now - (1  * 60 * 60 * 1000));

  // Day 1 (connect): signed up 24-48h ago, still no accounts connected — a full
  // day after day 0 so the two don't read as back-to-back near-duplicates
  const day1ConnectStart = new Date(now - (48 * 60 * 60 * 1000));
  const day1ConnectEnd   = new Date(now - (24 * 60 * 60 * 1000));

  // Day 1 (post): connected an account ~24h ago (±12h), still no posts
  const day1Start = new Date(now - (36 * 60 * 60 * 1000));
  const day1End   = new Date(now - (12 * 60 * 60 * 1000));

  // Day 3: signed up 3 days ago (±12h), no accounts connected
  const day3Start = new Date(now - (3.5 * 24 * 60 * 60 * 1000));
  const day3End   = new Date(now - (2.5 * 24 * 60 * 60 * 1000));

  // Day 7: signed up 7 days ago (±12h), has account but 0 posts
  const day7Start = new Date(now - (7.5 * 24 * 60 * 60 * 1000));
  const day7End   = new Date(now - (6.5 * 24 * 60 * 60 * 1000));

  // Day 12: trial ends in ~2 days (trialEndsAt between 1.4d and 2.6d from now)
  const expiryStart = new Date(now + (1.4 * 24 * 60 * 60 * 1000));
  const expiryEnd   = new Date(now + (2.6 * 24 * 60 * 60 * 1000));

  // Day 14: trial expired 1–30 days ago, still not upgraded
  // >30 days = moved on, risk spam flags
  const winbackCutoff   = new Date(now - (1  * 24 * 60 * 60 * 1000));
  const winbackOldestAt = new Date(now - (30 * 24 * 60 * 60 * 1000));

  const [day0ConnectUsers, day1ConnectUsers, day1Users, day3Users, day7Users, expiryUsers, winbackUsers] = await Promise.all([
    // Day 0: signed up 1-13h ago, no accounts connected yet, their own workspace
    // still trialing, not yet nudged
    prisma.user.findMany({
      where: {
        createdAt: { gte: day0ConnectStart, lte: day0ConnectEnd },
        day0ConnectNudgeSentAt: null,
        accounts: { none: {} },
        activeWorkspace: { planStatus: "trialing" },
      },
      select: { id: true, email: true, name: true },
    }),

    // Day 1 (connect): signed up 24-48h ago, still no accounts connected, their
    // own workspace still trialing, not yet nudged
    prisma.user.findMany({
      where: {
        createdAt: { gte: day1ConnectStart, lte: day1ConnectEnd },
        day1ConnectNudgeSentAt: null,
        accounts: { none: {} },
        activeWorkspace: { planStatus: "trialing" },
      },
      select: { id: true, email: true, name: true },
    }),

    // Day 1 (post): has an account connected 12-36h ago, 0 posts, still trialing, not yet nudged
    prisma.user.findMany({
      where: {
        day1NudgeSentAt: null,
        accounts: { some: { createdAt: { gte: day1Start, lte: day1End } } },
        postJobs: { none: {} },
        workspaceMembers: { some: { workspace: { planStatus: "trialing" } } },
      },
      select: { id: true, email: true, name: true },
    }),

    // Day 3: signed up 3 days ago, no accounts, still trialing, not yet nudged.
    // Skips anyone already caught by day1Connect — same ask, no need for a third email.
    prisma.user.findMany({
      where: {
        createdAt: { gte: day3Start, lte: day3End },
        day3NudgeSentAt: null,
        day1ConnectNudgeSentAt: null,
        accounts: { none: {} },
        workspaceMembers: { some: { workspace: { planStatus: "trialing" } } },
      },
      select: { id: true, email: true, name: true },
    }),

    // Day 7: signed up 7 days ago, has account, 0 posts, still trialing, not yet nudged
    prisma.user.findMany({
      where: {
        createdAt: { gte: day7Start, lte: day7End },
        day7NudgeSentAt: null,
        accounts: { some: {} },
        postJobs: { none: {} },
        workspaceMembers: { some: { workspace: { planStatus: "trialing" } } },
      },
      select: { id: true, email: true, name: true },
    }),

    // Day 12: trial ending in ~2 days, still trialing, not yet nudged
    prisma.user.findMany({
      where: {
        expiryNudgeSentAt: null,
        workspaceMembers: {
          some: {
            workspace: {
              planStatus: "trialing",
              trialEndsAt: { gte: expiryStart, lte: expiryEnd },
            },
          },
        },
      },
      select: { id: true, email: true, name: true },
    }),

    // Day 14: trial expired at least 1 day ago, still not upgraded, not yet win-backed
    prisma.user.findMany({
      where: {
        day14WinbackSentAt: null,
        workspaceMembers: {
          some: {
            workspace: {
              planStatus: "trialing",
              trialEndsAt: { lte: winbackCutoff, gte: winbackOldestAt },
            },
          },
        },
      },
      select: { id: true, email: true, name: true },
    }),
  ]);

  const day0ConnectClean = excludeInternal(day0ConnectUsers);
  const day1ConnectClean = excludeInternal(day1ConnectUsers);
  const day1Clean    = excludeInternal(day1Users);
  const day3Clean    = excludeInternal(day3Users);
  const day7Clean    = excludeInternal(day7Users);
  const expiryClean  = excludeInternal(expiryUsers);
  const winbackClean = excludeInternal(winbackUsers);

  // 45/run × 2 runs/day = 90 max, leaving buffer for welcome/reset emails
  // across 7 nudge categories (day0Connect/day1Connect/day1/day3/day7/expiry/winback)
  // — real volume is 1-5 signups/day, this cap is headroom, not an expected load
  const BATCH_CAP = 45;
  let remaining = BATCH_CAP;

  const day0ConnectBatch = day0ConnectClean.slice(0, remaining); remaining -= day0ConnectBatch.length;
  const day1ConnectBatch = day1ConnectClean.slice(0, remaining); remaining -= day1ConnectBatch.length;
  const day1Batch    = day1Clean.slice(0, remaining);    remaining -= day1Batch.length;
  const day3Batch    = day3Clean.slice(0, remaining);    remaining -= day3Batch.length;
  const day7Batch    = day7Clean.slice(0, remaining);    remaining -= day7Batch.length;
  const expiryBatch  = expiryClean.slice(0, remaining);  remaining -= expiryBatch.length;
  const winbackBatch = winbackClean.slice(0, remaining);

  console.log(
    `[onboarding-cron] ` +
    `day0Connect: ${day0ConnectClean.length} (sending ${day0ConnectBatch.length}), ` +
    `day1Connect: ${day1ConnectClean.length} (sending ${day1ConnectBatch.length}), ` +
    `day1: ${day1Clean.length} (sending ${day1Batch.length}), ` +
    `day3: ${day3Clean.length} (sending ${day3Batch.length}), ` +
    `day7: ${day7Clean.length} (sending ${day7Batch.length}), ` +
    `expiry: ${expiryClean.length} (sending ${expiryBatch.length}), ` +
    `winback: ${winbackClean.length} (sending ${winbackBatch.length})`
  );

  await Promise.allSettled([
    ...day0ConnectBatch.map((u) =>
      sendDay0ConnectNudgeEmail(u.email, u.name ?? "there")
        .then(() => prisma.user.update({ where: { id: u.id }, data: { day0ConnectNudgeSentAt: new Date() } }))
        .catch((e) => console.error(`[onboarding-cron] day0Connect error for ${u.email}:`, e))
    ),
    ...day1ConnectBatch.map((u) =>
      sendDay1ConnectNudgeEmail(u.email, u.name ?? "there")
        .then(() => prisma.user.update({ where: { id: u.id }, data: { day1ConnectNudgeSentAt: new Date() } }))
        .catch((e) => console.error(`[onboarding-cron] day1Connect error for ${u.email}:`, e))
    ),
    ...day1Batch.map((u) =>
      sendDay1NudgeEmail(u.email, u.name ?? "there")
        .then(() => prisma.user.update({ where: { id: u.id }, data: { day1NudgeSentAt: new Date() } }))
        .catch((e) => console.error(`[onboarding-cron] day1 error for ${u.email}:`, e))
    ),
    ...day3Batch.map((u) =>
      sendDay3NudgeEmail(u.email, u.name ?? "there")
        .then(() => prisma.user.update({ where: { id: u.id }, data: { day3NudgeSentAt: new Date() } }))
        .catch((e) => console.error(`[onboarding-cron] day3 error for ${u.email}:`, e))
    ),
    ...day7Batch.map((u) =>
      sendDay7NudgeEmail(u.email, u.name ?? "there")
        .then(() => prisma.user.update({ where: { id: u.id }, data: { day7NudgeSentAt: new Date() } }))
        .catch((e) => console.error(`[onboarding-cron] day7 error for ${u.email}:`, e))
    ),
    ...expiryBatch.map((u) =>
      sendTrialExpiryEmail(u.email, u.name ?? "there")
        .then(() => prisma.user.update({ where: { id: u.id }, data: { expiryNudgeSentAt: new Date() } }))
        .catch((e) => console.error(`[onboarding-cron] expiry error for ${u.email}:`, e))
    ),
    ...winbackBatch.map((u) =>
      sendDay14WinbackEmail(u.email, u.name ?? "there")
        .then(() => prisma.user.update({ where: { id: u.id }, data: { day14WinbackSentAt: new Date() } }))
        .catch((e) => console.error(`[onboarding-cron] winback error for ${u.email}:`, e))
    ),
  ]);
}

export function runOnboardingNudgesNow(): Promise<void> {
  return runOnboardingNudges().then(() => expireStaleOnHold());
}

export function startOnboardingCron(): void {
  // Run every 12 hours — catches both day3 and day12 windows reliably
  cron.schedule("0 */12 * * *", () => {
    runOnboardingNudges().catch((e) => console.error("[onboarding-cron] error:", e));
    expireStaleOnHold().catch((e) => console.error("[onboarding-cron] on_hold expiry error:", e));
  });
  console.log("[onboarding-cron] started — every 12h");
}
