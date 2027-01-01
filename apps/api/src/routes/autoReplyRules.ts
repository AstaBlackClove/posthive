import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma.js";
import { withAuth, getWorkspaceId } from "../lib/auth/withAuth.js";

const MAX_MESSAGE_LENGTH = 1000;

/** Verifies the account exists, is Instagram, and belongs to the caller's workspace. */
async function getOwnedInstagramAccount(accountId: string, workspaceId: string) {
  return prisma.account.findFirst({ where: { id: accountId, workspaceId, platform: "instagram" } });
}

export async function autoReplyRuleRoutes(app: FastifyInstance): Promise<void> {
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

    const body = req.body as {
      keyword?: string; dmEnabled?: boolean; dmMessage?: string;
      replyEnabled?: boolean; replyMessage?: string | null;
    };
    const keyword = body.keyword?.trim() ?? "";
    if (!keyword) return reply.status(400).send({ error: "keyword is required" });
    if (keyword.length > 100) return reply.status(400).send({ error: "keyword is too long" });

    const dmEnabled = body.dmEnabled ?? true;
    const dmMessage = (body.dmMessage ?? "").trim();
    if (dmEnabled && !dmMessage) return reply.status(400).send({ error: "dmMessage is required when the DM action is on" });
    if (dmMessage.length > MAX_MESSAGE_LENGTH) return reply.status(400).send({ error: "dmMessage is too long" });

    const replyEnabled = body.replyEnabled ?? false;
    const replyMessage = body.replyMessage?.trim() || null;
    if (replyEnabled && !replyMessage) return reply.status(400).send({ error: "replyMessage is required when the comment-reply action is on" });
    if (replyMessage && replyMessage.length > MAX_MESSAGE_LENGTH) return reply.status(400).send({ error: "replyMessage is too long" });

    if (!dmEnabled && !replyEnabled) return reply.status(400).send({ error: "Turn on at least one action (DM or comment reply)" });

    const rule = await prisma.autoReplyRule.create({
      data: { accountId, keyword, dmEnabled, dmMessage, replyEnabled, replyMessage },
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
      replyEnabled: boolean; replyMessage: string | null;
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
