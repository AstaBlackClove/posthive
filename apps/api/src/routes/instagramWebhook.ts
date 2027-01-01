import type { FastifyInstance } from "fastify";
import { Redis } from "ioredis";
import { prisma } from "../lib/prisma.js";
import { verifyWebhookSignature, parseCommentEvents, keywordMatches, type CommentEvent } from "../lib/instagramWebhook.js";
import { getCredentials, sendPrivateReply, replyToComment } from "../adapters/instagram.js";

const redis = new Redis(process.env.REDIS_URL!, { lazyConnect: true });

// Meta retries webhook deliveries for up to 36 hours (per their docs). Cover
// that with margin so a retried delivery can't double-fire a rule.
const DEDUP_TTL_SECONDS = 3 * 24 * 60 * 60;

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

  // POST — the actual comment events.
  app.post("/webhooks/instagram", { config: { rawBody: true } }, async (req, reply) => {
    const appSecret = process.env.INSTAGRAM_APP_SECRET ?? "";
    if (!appSecret) {
      console.error("[ig-webhook] INSTAGRAM_APP_SECRET is not set — refusing all webhook events");
      return reply.status(500).send({ error: "Webhook secret not configured" });
    }

    const rawBody = (req as unknown as { rawBody: Buffer }).rawBody;
    if (!rawBody) {
      console.error("[ig-webhook] rawBody missing — webhook cannot be verified");
      return reply.status(500).send({ error: "Cannot verify webhook" });
    }
    const signature = req.headers["x-hub-signature-256"] as string | undefined;
    if (!verifyWebhookSignature(rawBody.toString(), signature, appSecret)) {
      return reply.status(401).send({ error: "Invalid signature" });
    }

    // Ack immediately — Meta expects a fast 200 and retries on timeout. Process
    // after responding rather than making Meta wait on our DB + Graph API calls.
    reply.status(200).send({ ok: true });

    const events = parseCommentEvents(req.body);
    for (const event of events) {
      processCommentEvent(event).catch((err) => console.error("[ig-webhook] event processing failed:", err));
    }
  });
}

async function processCommentEvent(event: CommentEvent): Promise<void> {
  const isNew = await redis.set(`ig-webhook:comment:${event.commentId}`, "1", "EX", DEDUP_TTL_SECONDS, "NX");
  if (!isNew) return; // already handled this exact comment (a Meta retry)

  // shortcut: decrypts every connected Instagram account to find the one this
  // comment belongs to, since the IG business account id lives inside the
  // encrypted credentials blob, not an indexed column. Fine at the current
  // scale (a handful of IG accounts); add an indexed externalAccountId column
  // on Account once that stops being true.
  const candidates = await prisma.account.findMany({ where: { platform: "instagram" } });
  const account = candidates.find((a) => {
    try { return getCredentials(a).userId === event.igAccountId; } catch { return false; }
  });
  if (!account) return; // comment on an IG account we don't have connected

  if (event.fromUserId === event.igAccountId) return; // don't react to our own comments (e.g. first-comment automation)

  const rules = await prisma.autoReplyRule.findMany({ where: { accountId: account.id, enabled: true } });
  const rule = rules.find((r) => keywordMatches(event.text, r.keyword));
  if (!rule) return;

  const { accessToken, userId } = getCredentials(account);

  if (rule.dmEnabled) {
    try {
      await sendPrivateReply(userId, accessToken, event.commentId, rule.dmMessage);
      await logEvent(rule.id, event.commentId, "sent");
    } catch (err) {
      await logEvent(rule.id, event.commentId, "failed", err);
    }
  }

  if (rule.replyEnabled && rule.replyMessage) {
    try {
      await replyToComment(accessToken, event.commentId, rule.replyMessage);
    } catch (err) {
      console.error(`[ig-webhook] comment reply failed for rule ${rule.id}:`, err);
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
