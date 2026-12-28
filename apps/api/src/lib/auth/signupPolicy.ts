import { prisma } from "../prisma.js";

export const SIGNUPS_DISABLED_MESSAGE =
  "Sign-ups are disabled. Ask a workspace admin to invite this email address.";

/**
 * With DISABLE_SIGNUPS=true a new account can only be created for an email that has a
 * pending workspace invite. The very first account is always allowed, so a fresh
 * install cannot lock itself out. Existing users are not affected.
 */
export async function isSignupAllowed(email: string): Promise<boolean> {
  if (process.env.DISABLE_SIGNUPS !== "true") return true;
  if ((await prisma.user.count()) === 0) return true;

  // Compared here instead of with Prisma's `mode: "insensitive"`, which becomes ILIKE
  // and would treat "_" in an address as a wildcard.
  const invites = await prisma.workspaceInvite.findMany({
    where: { acceptedAt: null, expiresAt: { gt: new Date() } },
    select: { email: true },
  });
  return invites.some((invite) => invite.email.toLowerCase() === email.toLowerCase());
}
