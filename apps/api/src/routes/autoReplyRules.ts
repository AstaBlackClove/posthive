import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma.js";
import { withAuth, getWorkspaceId, getUser } from "../lib/auth/withAuth.js";
import { getCredentials, listRecentMedia } from "../adapters/instagram.js";
import { enforcePlan } from "../lib/enforcePlan.js";

export const MAX_MESSAGE_LENGTH = 1000;

/** Verifies the account exists, is Instagram, and belongs to the caller's workspace. */
export async function getOwnedInstagramAccount(accountId: string, workspaceId: string) {
  return prisma.account.findFirst({ where: { id: accountId, workspaceId, platform: "instagram" } });
}

/**
 * Resolves a submitted mediaId against the account's own recent media rather
 * than trusting the client for the id or the cached caption/thumbnail --
 * otherwise a rule could be pointed at someone else's post, or the UI could
 * display a caption that was never actually on the post.
 */
export async function resolveMediaTarget(
  account: Parameters<typeof getCredentials>[0],
  mediaId: string | null | undefined,
): Promise<{ ok: true; mediaId: string | null; mediaCaption: string | null; mediaThumbnail: string | null } | { ok: false; error: string }> {
  if (!mediaId) return { ok: true, mediaId: null, mediaCaption: null, mediaThumbnail: null };
  const { userId, accessToken } = getCredentials(account);
  const media = await listRecentMedia(userId, accessToken);
  const found = media.find((m) => m.id === mediaId);
  if (!found) return { ok: false, error: "That post wasn't found in this account's recent media" };
  return { ok: true, mediaId: found.id, mediaCaption: found.caption ?? null, mediaThumbnail: found.thumbnailUrl ?? null };
}

export interface CreateRuleInput {
  keyword?: string; dmEnabled?: boolean; dmMessage?: string;
  replyEnabled?: boolean; replyMessage?: string | null; mediaId?: string | null;
}

/** Shared validation for creating a rule -- used by the web UI route and the public API/MCP path. */
export function validateCreateRuleInput(body: CreateRuleInput): { ok: true; keyword: string; dmEnabled: boolean; dmMessage: string; replyEnabled: boolean; replyMessage: string | null } | { ok: false; error: string } {
  const keyword = body.keyword?.trim() ?? "";
  if (!keyword) return { ok: false, error: "keyword is required" };
  if (keyword.length > 100) return { ok: false, error: "keyword is too long" };

  const dmEnabled = body.dmEnabled ?? true;
  const dmMessage = (body.dmMessage ?? "").trim();
  if (dmEnabled && !dmMessage) return { ok: false, error: "dmMessage is required when the DM action is on" };
  if (dmMessage.length > MAX_MESSAGE_LENGTH) return { ok: false, error: "dmMessage is too long" };

  const replyEnabled = body.replyEnabled ?? false;
  const replyMessage = body.replyMessage?.trim() || null;
  if (replyEnabled && !replyMessage) return { ok: false, error: "replyMessage is required when the comment-reply action is on" };
  if (replyMessage && replyMessage.length > MAX_MESSAGE_LENGTH) return { ok: false, error: "replyMessage is too long" };

  if (!dmEnabled && !replyEnabled) return { ok: false, error: "Turn on at least one action (DM or comment reply)" };

  return { ok: true, keyword, dmEnabled, dmMessage, replyEnabled, replyMessage };
}

export async function autoReplyRuleRoutes(app: FastifyInstance): Promise<void> {
  // GET /accounts/:accountId/media — recent posts, for the "scope to one post" picker
  app.get("/accounts/:accountId/media", { preHandler: [withAuth] }, async (req, reply) => {
    const workspaceId = getWorkspaceId(req);
    const { accountId } = req.params as { accountId: string };
    const account = await getOwnedInstagramAccount(accountId, workspaceId);
    if (!account) return reply.status(404).send({ error: "Instagram account not found" });

    const { userId, accessToken } = getCredentials(account);
    try {
      const media = await listRecentMedia(userId, accessToken);
      return media;
    } catch (err) {
      console.error("[auto-reply] failed to list recent media:", err);
      return reply.status(502).send({ error: "Couldn't load recent posts from Instagram" });
    }
  });

  // GET /accounts/:accountId/auto-reply-rules
  app.get("/accounts/:accountId/auto-reply-rules", { preHandler: [withAuth] }, async (req, reply) => {
    const workspaceId = getWorkspaceId(req);
    const { accountId } = req.params as { accountId: string };
    const account = await getOwnedInstagramAccount(accountId, workspaceId);
    if (!account) return reply.status(404).send({ error: "Instagram account not found" });

    const rules = await prisma.autoReplyRule.findMany({
      where: { accountId },
      orderBy: { createdAt: "asc" },
    });
    return rules;
  });

  // POST /accounts/:accountId/auto-reply-rules
  app.post("/accounts/:accountId/auto-reply-rules", { preHandler: [withAuth] }, async (req, reply) => {
    const workspaceId = getWorkspaceId(req);
    const { accountId } = req.params as { accountId: string };
    const account = await getOwnedInstagramAccount(accountId, workspaceId);
    if (!account) return reply.status(404).send({ error: "Instagram account not found" });

    const planErr = await enforcePlan(getUser(req).id, workspaceId, "autoDm");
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

  // PATCH /auto-reply-rules/:id
  app.patch("/auto-reply-rules/:id", { preHandler: [withAuth] }, async (req, reply) => {
    const workspaceId = getWorkspaceId(req);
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
    return updated;
  });

  // DELETE /auto-reply-rules/:id
  app.delete("/auto-reply-rules/:id", { preHandler: [withAuth] }, async (req, reply) => {
    const workspaceId = getWorkspaceId(req);
    const { id } = req.params as { id: string };
    const existing = await prisma.autoReplyRule.findUnique({ where: { id }, include: { account: true } });
    if (!existing || existing.account.workspaceId !== workspaceId) return reply.status(404).send({ error: "Rule not found" });

    await prisma.autoReplyRule.delete({ where: { id } });
    return reply.status(204).send();
  });
}
