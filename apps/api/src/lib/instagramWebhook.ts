import crypto from "node:crypto";

/**
 * Pure logic for the Instagram comment webhook: signature check, payload
 * parsing, keyword matching. Pulled out of the route so it can be tested
 * without booting Fastify, Prisma or Redis (same reason as lib/cors.ts).
 */

/** Meta signs the raw body with the app secret. Header: "sha256=<hex>". */
export function verifyWebhookSignature(rawBody: string, signatureHeader: string | undefined, appSecret: string): boolean {
  if (!signatureHeader?.startsWith("sha256=")) return false;
  const expected = crypto.createHmac("sha256", appSecret).update(rawBody).digest("hex");
  const given = signatureHeader.slice("sha256=".length);
  const expectedBuf = Buffer.from(expected);
  const givenBuf = Buffer.from(given);
  return expectedBuf.length === givenBuf.length && crypto.timingSafeEqual(expectedBuf, givenBuf);
}

export interface CommentEvent {
  /** The IG business account id the comment landed on -- maps to our Account row. */
  igAccountId: string;
  commentId: string;
  text: string;
  fromUserId: string;
  mediaId?: string;
}

/**
 * Meta's docs show two different shapes for the same "comments" field across
 * pages -- entry[] with field/value directly (Instagram Login example), and
 * entry[].changes[] with field/value (the general/Unified example). Accept
 * both rather than gamble on which one a real delivery uses.
 */
export function parseCommentEvents(payload: unknown): CommentEvent[] {
  const out: CommentEvent[] = [];
  if (typeof payload !== "object" || payload === null) return out;
  const entries = (payload as { entry?: unknown }).entry;
  if (!Array.isArray(entries)) return out;

  for (const entry of entries) {
    if (typeof entry !== "object" || entry === null) continue;
    const igAccountId = String((entry as { id?: unknown }).id ?? "");
    if (!igAccountId) continue;

    const direct = entry as { field?: unknown; value?: unknown };
    const changes = (entry as { changes?: unknown }).changes;
    const items = Array.isArray(changes)
      ? changes
      : direct.field === "comments"
        ? [direct]
        : [];

    for (const item of items) {
      if (typeof item !== "object" || item === null) continue;
      const i = item as { field?: unknown; value?: unknown };
      if (i.field !== "comments") continue;
      const v = i.value as Record<string, unknown> | undefined;
      if (!v) continue;

      const commentId = String(v.id ?? v.comment_id ?? "");
      const text = typeof v.text === "string" ? v.text : "";
      const from = v.from as { id?: unknown } | undefined;
      const fromUserId = String(from?.id ?? "");
      const media = v.media as { id?: unknown } | undefined;
      const mediaId = media?.id ? String(media.id) : undefined;
      if (!commentId) continue;

      out.push({ igAccountId, commentId, text, fromUserId, mediaId });
    }
  }
  return out;
}

/** Case-insensitive substring match -- the simplest rule that can't surprise someone. */
export function keywordMatches(commentText: string, keyword: string): boolean {
  if (!keyword.trim()) return false;
  return commentText.toLowerCase().includes(keyword.toLowerCase());
}

export interface MatchableRule {
  id: string;
  keyword: string;
  mediaId: string | null;
}

/**
 * Picks which rule fires for a comment. A rule scoped to this exact post
 * (mediaId set) always wins over an account-wide rule (mediaId null) with a
 * matching keyword -- the more specific rule is the one the user meant.
 * A rule scoped to a *different* post than this comment never matches at
 * all, regardless of keyword.
 */
export function selectMatchingRule<T extends MatchableRule>(rules: T[], event: CommentEvent): T | undefined {
  const candidates = rules.filter((r) => {
    if (!keywordMatches(event.text, r.keyword)) return false;
    if (r.mediaId && r.mediaId !== event.mediaId) return false;
    return true;
  });
  return candidates.find((r) => r.mediaId !== null) ?? candidates[0];
}
