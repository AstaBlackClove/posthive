import type { FastifyInstance } from "fastify";
import { Redis } from "ioredis";
import { prisma } from "../lib/prisma.js";
import { verifyWebhookSignature, parseCommentEvents, selectMatchingRule, type CommentEvent } from "../lib/instagramWebhook.js";
import { getCredentials, sendPrivateReply, replyToComment } from "../adapters/instagram.js";
import { enforcePlan } from "../lib/enforcePlan.js";

const redis = new Redis(process.env.REDIS_URL!, { lazyConnect: true });

// Meta retries webhook deliveries for up to 36 hours (per their docs). Cover
// that with margin so a retried delivery can't double-fire a rule.
const DEDUP_TTL_SECONDS = 3 * 24 * 60 * 60;

// Same commenter re-triggering a rule repeatedly (spam, or just excited
// re-commenting) gets one DM + reply per cooldown window, not one per
// comment -- each comment has a unique commentId so DEDUP_TTL above doesn't
// catch this case.
const USER_COOLDOWN_SECONDS = 15 * 60;

export async function instagramWebhookRoutes(app: FastifyInstance): Promise<void> {
  // GET — Meta's one-time verify handshake when you register the webhook URL.
  app.get("/webhooks/instagram", async (req, reply) => {
    const q = req.query as Record<string, string>;
    const token = process.env.INSTAGRAM_WEBHOOK_VERIFY_TOKEN ?? "";
    if (q["hub.mode"] === "subscribe" && token && q["hub.verify_token"] === token) {
      return reply.status(200).send(q["hub.challenge"]);
    }
    return reply.status(403).send({ error: "Verification failed" });
  });

  // POST — the actual comment events. Own rate limit, not the global 100/min
  // default or an unbounded bypass: bursts from one post going viral are real
  // and shouldn't throttle, but an unbounded endpoint (leaked URL, retry storm)
  // shouldn't be able to hammer the DB/Redis/Graph API calls behind it either.
  app.post("/webhooks/instagram", { config: { rawBody: true, rateLimit: { max: 300, timeWindow: "1 minute" } } }, async (req, reply) => {
    const appSecret = process.env.INSTAGRAM_APP_SECRET;
    if (!appSecret) {
      console.error("[ig-webhook] no webhook secret configured (INSTAGRAM_APP_SECRET) — refusing all webhook events");
      return reply.status(500).send({ error: "Webhook secret not configured" });
    }

    const rawBody = (req as unknown as { rawBody: Buffer }).rawBody;
    if (!rawBody) {
      console.error("[ig-webhook] rawBody missing — webhook cannot be verified");
      return reply.status(500).send({ error: "Cannot verify webhook" });
    }
    const signature = req.headers["x-hub-signature-256"] as string | undefined;
    if (!verifyWebhookSignature(rawBody.toString(), signature, appSecret)) {
      console.warn(`[ig-webhook] signature rejected (header: ${signature ?? "missing"}) -- check INSTAGRAM_APP_SECRET`);
      return reply.status(401).send({ error: "Invalid signature" });
    }

    // Ack immediately — Meta expects a fast 200 and retries on timeout. Process
    // after responding rather than making Meta wait on our DB + Graph API calls.
    reply.status(200).send({ ok: true });

    const events = parseCommentEvents(req.body);
    // Cap concurrency instead of firing every event at once -- one batched
    // payload from a viral post shouldn't spike DB + decrypt + Graph API
    // calls all in the same instant.
    const EVENT_CONCURRENCY = 5;
    for (let i = 0; i < events.length; i += EVENT_CONCURRENCY) {
      const batch = events.slice(i, i + EVENT_CONCURRENCY);
      await Promise.allSettled(
        batch.map((event) => processCommentEvent(event).catch((err) => console.error("[ig-webhook] event processing failed:", err)))
      );
    }
  });
}

async function processCommentEvent(event: CommentEvent): Promise<void> {
  console.log(`[ig-webhook] comment ${event.commentId} on media ${event.mediaId ?? "?"}: "${event.text}"`);

  const isNew = await redis.set(`ig-webhook:comment:${event.commentId}`, "1", "EX", DEDUP_TTL_SECONDS, "NX");
  if (!isNew) { console.log(`[ig-webhook] ${event.commentId}: already processed (Meta retry) -- skipped`); return; }

  // shortcut: decrypts every connected Instagram account to find the one this
  // comment belongs to, since the IG business account id lives inside the
  // encrypted credentials blob, not an indexed column. Fine at the current
  // scale (a handful of IG accounts); add an indexed externalAccountId column
  // on Account once that stops being true.
  const candidates = await prisma.account.findMany({ where: { platform: "instagram" } });
  const account = candidates.find((a) => {
    try {
      const creds = getCredentials(a);
      return (creds.webhookUserId ?? creds.userId) === event.igAccountId;
    } catch { return false; }
  });
  if (!account) { console.log(`[ig-webhook] ${event.commentId}: IG account ${event.igAccountId} isn't connected here -- skipped`); return; }

  // Re-checked on every event, not just at rule-creation time: a workspace
  // that downgraded off Pro/Team, or whose payment failed/cancelled after the
  // rule was made, must stop sending immediately, not just stop letting new
  // rules be created.
  if (!account.workspaceId) { console.log(`[ig-webhook] ${event.commentId}: account ${account.id} has no workspace -- skipped`); return; }
  const planErr = await enforcePlan(account.userId, account.workspaceId, "autoDm");
  if (planErr) { console.log(`[ig-webhook] ${event.commentId}: workspace ${account.workspaceId} can't use auto-DM (${planErr.code}) -- skipped`); return; }

  if (event.fromUserId === event.igAccountId) { console.log(`[ig-webhook] ${event.commentId}: that's our own comment -- skipped`); return; }

  const rules = await prisma.autoReplyRule.findMany({ where: { accountId: account.id, enabled: true }, orderBy: { createdAt: "asc" } });
  const rule = selectMatchingRule(rules, event);
  if (!rule) { console.log(`[ig-webhook] ${event.commentId}: no enabled rule matched ("${event.text}" against ${rules.length} rule(s)) -- skipped`); return; }

  console.log(`[ig-webhook] ${event.commentId}: matched rule "${rule.keyword}" (${account.displayName})`);

  const cooledDown = await redis.set(`ig-webhook:cooldown:${rule.id}:${event.fromUserId}`, "1", "EX", USER_COOLDOWN_SECONDS, "NX");
  if (!cooledDown) { console.log(`[ig-webhook] ${event.commentId}: user ${event.fromUserId} already got this rule's DM/reply recently -- skipped`); return; }

  const { accessToken, userId } = getCredentials(account);

  if (rule.dmEnabled) {
    try {
      await sendPrivateReply(userId, accessToken, event.commentId, rule.dmMessage);
      await logEvent(rule.id, event.commentId, "sent");
      console.log(`[ig-webhook] ${event.commentId}: DM sent to commenter ${event.fromUserId}`);
    } catch (err) {
      await logEvent(rule.id, event.commentId, "failed", err);
      console.error(`[ig-webhook] ${event.commentId}: DM failed --`, err);
    }
  }

  if (rule.replyEnabled && rule.replyMessage) {
    try {
      await replyToComment(accessToken, event.commentId, rule.replyMessage);
      console.log(`[ig-webhook] ${event.commentId}: public reply posted`);
    } catch (err) {
      console.error(`[ig-webhook] ${event.commentId}: comment reply failed --`, err);
    }
  }
}

async function logEvent(ruleId: string, commentId: string, status: "sent" | "failed", err?: unknown): Promise<void> {
  try {
    await prisma.autoReplyEvent.create({
      data: { ruleId, commentId, status, error: err ? String(err) : null },
    });
  } catch {
    // @@unique([ruleId, commentId]) — a duplicate here means two rules on the
    // same account both matched and both tried to log; harmless, first wins.
  }
}
