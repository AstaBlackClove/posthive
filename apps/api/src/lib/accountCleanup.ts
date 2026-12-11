import { prisma } from "./prisma.js";

// Disconnects every social account a user connected under a workspace — called when that
// user leaves or is removed, so the rest of the team can't keep posting through their
// credentials. Mirrors the DB cleanup in routes/accounts.ts's DELETE /accounts/:id (minus
// avatar file cleanup, which needs the StorageAdapter this module doesn't have access to —
// an orphaned avatar file is a minor storage leak, not a security gap).
export async function disconnectAccountsForUserInWorkspace(userId: string, workspaceId: string): Promise<void> {
  const accounts = await prisma.account.findMany({ where: { userId, workspaceId }, select: { id: true } });
  if (accounts.length === 0) return;
  const accountIds = accounts.map((a) => a.id);

  const orphanJobs = await prisma.postJob.findMany({
    where: { workspaceId, targets: { every: { accountId: { in: accountIds } } } },
    select: { id: true },
  });
  if (orphanJobs.length > 0) {
    await prisma.postJob.deleteMany({ where: { id: { in: orphanJobs.map((j) => j.id) } } });
  }

  await prisma.postJobTarget.deleteMany({ where: { accountId: { in: accountIds } } });
  await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
}
