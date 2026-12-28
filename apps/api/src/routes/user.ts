import type { FastifyInstance } from "fastify";
import { z } from "zod";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { prisma } from "../lib/prisma.js";
import { authProvider } from "../lib/auth/index.js";
import { withAuth, getUser, getWorkspaceId, COOKIE_OPTS, ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME } from "../lib/auth/withAuth.js";
import { sendPasswordResetEmail, sendVerificationEmail, sendWelcomeEmail } from "../lib/mailer.js";
import { generateCode, hashCode, codeMatches, isCodeFormat, MAX_CODE_ATTEMPTS, CODE_TTL_MIN } from "../lib/auth/emailCode.js";
import { encrypt, decrypt } from "../lib/encryption.js";
import { passwordProblem } from "../lib/auth/passwordPolicy.js";
import { isSignupAllowed, SIGNUPS_DISABLED_MESSAGE } from "../lib/auth/signupPolicy.js";
import { archivePublishedCount } from "../lib/lifetimeStats.js";

const registerBody = z.object({
  email: z.string().email(),
  password: z.string().superRefine((value, ctx) => {
    const problem = passwordProblem(value);
    if (problem) ctx.addIssue({ code: z.ZodIssueCode.custom, message: problem });
  }),
  name: z.string().min(1),
});

const loginBody = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

function setAuthCookies(reply: Parameters<typeof withAuth>[1], accessToken: string, refreshToken: string) {
  reply.setCookie(ACCESS_COOKIE_NAME, accessToken, { ...COOKIE_OPTS, maxAge: 15 * 60 });
  reply.setCookie(REFRESH_COOKIE_NAME, refreshToken, { ...COOKIE_OPTS, maxAge: 30 * 24 * 60 * 60 });
}

export async function userRoutes(app: FastifyInstance): Promise<void> {

  // Register — no User row yet. Stages a PendingSignup; the account is only created
  // once the code (or link) is verified, so an abandoned/typo'd signup never leaves
  // a real account behind.
  app.post("/auth/register", {
    config: { rateLimit: { max: 10, timeWindow: "15 minutes" } },
  }, async (req, reply) => {
    const parsed = registerBody.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: parsed.error.flatten() });
    const { email, password, name } = parsed.data;

    try {
      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) return reply.status(400).send({ error: "Email already in use" });
      if (!(await isSignupAllowed(email))) return reply.status(403).send({ error: SIGNUPS_DISABLED_MESSAGE });

      await prisma.pendingSignup.deleteMany({ where: { email } });

      const token = crypto.randomBytes(32).toString("hex");
      const code = generateCode();
      const expiresAt = new Date(Date.now() + CODE_TTL_MIN * 60 * 1000);
      await prisma.pendingSignup.create({
        data: { email, name, passwordEnc: encrypt(password), token, codeHash: hashCode(token, code), expiresAt },
      });

      const webUrl = process.env.WEB_URL ?? "http://localhost:3000";
      sendVerificationEmail(email, `${webUrl}/register/verify?token=${token}`, code).catch(() => {});

      return reply.status(201).send({ pending: true, email });
    } catch (err) {
      console.error("[register] error:", err);
      return reply.status(400).send({ error: err instanceof Error ? err.message : "Registration failed" });
    }
  });

  // Confirm a pending signup — by code (typed on screen) or token (clicked link).
  // Creates the User row only here, on success.
  app.post("/auth/verify-pending", {
    config: { rateLimit: { max: 10, timeWindow: "15 minutes" } },
  }, async (req, reply) => {
    const { email, code, token } = req.body as { email?: string; code?: string; token?: string };

    const pending = token
      ? await prisma.pendingSignup.findUnique({ where: { token } })
      : email
        ? await prisma.pendingSignup.findUnique({ where: { email } })
        : null;

    if (!pending || pending.expiresAt < new Date()) {
      return reply.status(400).send({ error: "This signup has expired. Register again." });
    }

    if (!token) {
      if (!code || !isCodeFormat(code)) return reply.status(400).send({ error: "Enter the 6-digit code." });

      // Spend an attempt atomically before comparing, so parallel requests can't bypass the limit.
      const spent = await prisma.pendingSignup.updateMany({
        where: { id: pending.id, attempts: { lt: MAX_CODE_ATTEMPTS } },
        data: { attempts: { increment: 1 } },
      });
      if (spent.count === 0) return reply.status(400).send({ error: "Too many attempts. Request a new code." });

      if (!codeMatches(pending.token, code, pending.codeHash)) {
        return reply.status(400).send({ error: "Incorrect code." });
      }
    }

    // Checked again here: the invite may have been cancelled or expired since registering.
    if (!(await isSignupAllowed(pending.email))) {
      return reply.status(403).send({ error: SIGNUPS_DISABLED_MESSAGE });
    }

    try {
      const password = decrypt(pending.passwordEnc);
      const { user, accessToken, refreshToken } = await authProvider.register(pending.email, password, pending.name);
      await prisma.user.update({ where: { id: user.id }, data: { emailVerified: true } });
      await prisma.pendingSignup.delete({ where: { id: pending.id } });
      sendWelcomeEmail(user.email, user.name ?? "there").catch(() => {});

      setAuthCookies(reply, accessToken, refreshToken);
      return reply.send({ user: { ...user, emailVerified: true } });
    } catch (err) {
      // Most likely: a User with this email showed up in the meantime (double-submit,
      // or signed up another way while the code email sat unread). Clear the stuck
      // pending row so the person isn't locked out of both registering and verifying.
      await prisma.pendingSignup.delete({ where: { id: pending.id } }).catch(() => {});
      console.error("[verify-pending] error:", err);
      return reply.status(400).send({ error: "This email already has an account. Log in instead." });
    }
  });

  // Resend a pending signup's code/link — always 200 to avoid leaking which emails are mid-signup.
  app.post("/auth/resend-pending", {
    config: { rateLimit: { max: 5, timeWindow: "15 minutes" } },
  }, async (req, reply) => {
    const { email } = req.body as { email?: string };
    if (!email) return reply.status(400).send({ error: "Email required" });

    const pending = await prisma.pendingSignup.findUnique({ where: { email } });
    if (pending) {
      const token = crypto.randomBytes(32).toString("hex");
      const code = generateCode();
      const expiresAt = new Date(Date.now() + CODE_TTL_MIN * 60 * 1000);
      await prisma.pendingSignup.update({
        where: { id: pending.id },
        data: { token, codeHash: hashCode(token, code), attempts: 0, expiresAt },
      });
      const webUrl = process.env.WEB_URL ?? "http://localhost:3000";
      // Fire-and-forget — awaiting the send would make this endpoint's response time
      // leak whether a pending signup exists for this email.
      sendVerificationEmail(email, `${webUrl}/register/verify?token=${token}`, code).catch(() => {});
    }

    return reply.send({ ok: true });
  });

  // Login
  app.post("/auth/login", {
    config: { rateLimit: { max: 10, timeWindow: "15 minutes" } },
  }, async (req, reply) => {
    const parsed = loginBody.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: parsed.error.flatten() });

    try {
      const { user, accessToken, refreshToken } = await authProvider.login(
        parsed.data.email, parsed.data.password
      );
      setAuthCookies(reply, accessToken, refreshToken);
      return reply.send({ user });
    } catch (err) {
      return reply.status(401).send({ error: String(err instanceof Error ? err.message : err) });
    }
  });

  // Logout
  app.post("/auth/logout", { preHandler: [withAuth] }, async (req, reply) => {
    const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
    if (refreshToken) await authProvider.logout(refreshToken);
    reply.clearCookie(ACCESS_COOKIE_NAME, { path: "/" });
    reply.clearCookie(REFRESH_COOKIE_NAME, { path: "/" });
    return reply.send({ ok: true });
  });

  // Session — returns current user + raw access token (needed for SSE cross-origin)
  app.get("/auth/session", { preHandler: [withAuth] }, async (req, reply) => {
    const token = req.cookies?.[ACCESS_COOKIE_NAME];
    const u = getUser(req);
    const workspaceId = req.workspaceId;
    const [dbUser, membership] = await Promise.all([
      prisma.user.findUnique({ where: { id: u.id }, select: { emailVerified: true, passwordHash: true } }),
      workspaceId
        ? prisma.workspaceMember.findUnique({ where: { workspaceId_userId: { workspaceId, userId: u.id } }, select: { role: true } })
        : null,
    ]);
    return reply.send({ user: { ...u, emailVerified: dbUser?.emailVerified ?? false, hasPassword: !!dbUser?.passwordHash, role: membership?.role ?? "owner" }, token });
  });

  // Refresh — explicitly refresh tokens (called by frontend if needed)
  app.post("/auth/refresh", { config: { rateLimit: { max: 20, timeWindow: "15 minutes" } } }, async (req, reply) => {
    const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
    if (!refreshToken) return reply.status(401).send({ error: "No refresh token" });

    const tokens = await authProvider.refreshTokens(refreshToken);
    if (!tokens) {
      reply.clearCookie(ACCESS_COOKIE_NAME, { path: "/" });
      reply.clearCookie(REFRESH_COOKIE_NAME, { path: "/" });
      return reply.status(401).send({ error: "Session expired" });
    }

    setAuthCookies(reply, tokens.accessToken, tokens.refreshToken);
    return reply.send({ ok: true });
  });

  // ── Email verification ────────────────────────────────────────────────────

  // Consume verification token
  app.post("/auth/verify-email", async (req, reply) => {
    const { token } = req.body as { token?: string };
    if (!token) return reply.status(400).send({ error: "Token required" });

    const record = await prisma.emailVerification.findUnique({ where: { token } });
    if (!record || record.usedAt || record.expiresAt < new Date()) {
      return reply.status(400).send({ error: "This verification link is invalid or has expired." });
    }

    await prisma.user.update({ where: { id: record.userId }, data: { emailVerified: true } });
    await prisma.emailVerification.delete({ where: { id: record.id } });

    return reply.send({ ok: true });
  });

  // Resend verification email — legacy path, for pre-existing users who registered
  // before the code-based pending-signup flow and are still unverified.
  app.post("/auth/resend-verification", {
    preHandler: [withAuth],
    config: { rateLimit: { max: 3, timeWindow: "15 minutes" } },
  }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, emailVerified: true } });
    if (!user) return reply.status(404).send({ error: "User not found" });
    if (user.emailVerified) return reply.status(400).send({ error: "Email already verified" });

    // Invalidate previous unused tokens
    await prisma.emailVerification.deleteMany({ where: { userId, usedAt: null } });

    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await prisma.emailVerification.create({ data: { userId, token, expiresAt } });

    const webUrl = process.env.WEB_URL ?? "http://localhost:3000";
    await sendVerificationEmail(user.email, `${webUrl}/verify-email?token=${token}`);

    return reply.send({ ok: true });
  });

  // ── Password reset ────────────────────────────────────────────────────────

  // Request reset — always returns 200 to avoid email enumeration
  app.post("/auth/forgot-password", {
    config: { rateLimit: { max: 5, timeWindow: "15 minutes" } },
  }, async (req, reply) => {
    const { email } = req.body as { email?: string };
    if (!email) return reply.status(400).send({ error: "Email required" });

    // Supabase: generate the magic link via admin API, send it through Resend
    // so the user gets our branded email instead of Supabase's default.
    if (process.env.AUTH_PROVIDER === "supabase") {
      const { createClient } = await import("@supabase/supabase-js");
      const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const webUrl = process.env.WEB_URL ?? "http://localhost:3000";
      const { data, error } = await admin.auth.admin.generateLink({
        type: "recovery",
        email,
        options: { redirectTo: `${webUrl}/reset-password` },
      });
      // Always return 200 to avoid email enumeration
      if (!error && data?.properties?.action_link) {
        await sendPasswordResetEmail(email, data.properties.action_link);
      }
      return reply.send({ ok: true });
    }

    const user = await prisma.user.findUnique({ where: { email } });
    if (user) {
      await prisma.passwordReset.deleteMany({ where: { userId: user.id, usedAt: null } });

      const token = crypto.randomBytes(32).toString("hex");
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
      await prisma.passwordReset.create({ data: { userId: user.id, token, expiresAt } });

      const webUrl = process.env.WEB_URL ?? "http://localhost:3000";
      await sendPasswordResetEmail(email, `${webUrl}/reset-password?token=${token}`);
    }

    return reply.send({ ok: true });
  });

  // Consume reset token + set new password
  app.post("/auth/reset-password", {
    config: { rateLimit: { max: 10, timeWindow: "15 minutes" } },
  }, async (req, reply) => {
    const { token, password } = req.body as { token?: string; password?: string };
    if (!token || !password) return reply.status(400).send({ error: "Token and password required" });
    const problem = passwordProblem(password);
    if (problem) return reply.status(400).send({ error: problem });

    // Supabase reset: token is the access_token from the recovery magic-link hash.
    // Validate it to get the Supabase user ID, then use admin API to set the password.
    if (process.env.AUTH_PROVIDER === "supabase") {
      const { createClient } = await import("@supabase/supabase-js");
      const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      // Validate the recovery token and get the user
      const { data: userData, error: userError } = await admin.auth.getUser(token);
      if (userError || !userData.user) {
        return reply.status(400).send({ error: "This reset link is invalid or has expired." });
      }
      const { error } = await admin.auth.admin.updateUserById(userData.user.id, { password });
      if (error) return reply.status(400).send({ error: error.message });
      return reply.send({ ok: true });
    }

    const reset = await prisma.passwordReset.findUnique({ where: { token } });
    if (!reset || reset.usedAt || reset.expiresAt < new Date()) {
      return reply.status(400).send({ error: "This reset link is invalid or has expired." });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    await prisma.user.update({ where: { id: reset.userId }, data: { passwordHash } });
    await prisma.passwordReset.update({ where: { id: reset.id }, data: { usedAt: new Date() } });
    await prisma.refreshToken.deleteMany({ where: { userId: reset.userId } });

    return reply.send({ ok: true });
  });

  // ── Settings ──────────────────────────────────────────────────────────────

  // Update profile (name + timezone)
  app.patch("/user/profile", { preHandler: [withAuth] }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const { name, timezone } = req.body as { name?: string; timezone?: string };
    if (!name && !timezone) return reply.status(400).send({ error: "Nothing to update" });

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(name ? { name } : {}),
        ...(timezone ? { timezone } : {}),
      },
    });
    return reply.send({ user: { id: updated.id, email: updated.email, name: updated.name, avatarUrl: updated.avatarUrl, timezone: updated.timezone } });
  });

  // Change password
  app.patch("/user/password", {
    preHandler: [withAuth],
    config: { rateLimit: { max: 5, timeWindow: "15 minutes" } },
  }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const { currentPassword, newPassword } = req.body as { currentPassword: string; newPassword: string };
    if (!currentPassword || !newPassword) return reply.status(400).send({ error: "Both fields required" });
    const problem = passwordProblem(newPassword);
    if (problem) return reply.status(400).send({ error: problem });

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user?.passwordHash) return reply.status(400).send({ error: "Password change not supported for this account" });

    const valid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!valid) return reply.status(400).send({ error: "Current password is incorrect" });

    const passwordHash = await bcrypt.hash(newPassword, 12);
    await prisma.user.update({ where: { id: userId }, data: { passwordHash } });

    // Revoke every other session — a stolen refresh token shouldn't survive the
    // user's own password change. Keep the current browser's session alive.
    const currentRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
    await prisma.refreshToken.deleteMany({
      where: { userId, ...(currentRefreshToken ? { token: { not: currentRefreshToken } } : {}) },
    });

    return reply.send({ ok: true });
  });

  // ── Webhook ───────────────────────────────────────────────────────────────

  function canUseWebhook(plan: string, planStatus: string): boolean {
    if (process.env.ENABLE_BILLING !== "true") return true;
    if (planStatus !== "active") return false;
    return plan === "pro" || plan === "team";
  }

  // Get webhook URL
  app.get("/user/webhook", { preHandler: [withAuth] }, async (req, reply) => {
    const workspaceId = getWorkspaceId(req);
    const ws = await prisma.workspace.findUnique({ where: { id: workspaceId }, select: { webhookUrl: true, plan: true, planStatus: true } });
    if (!canUseWebhook(ws?.plan ?? "", ws?.planStatus ?? "")) {
      return reply.send({ webhookUrl: null, locked: true });
    }
    return reply.send({ webhookUrl: ws?.webhookUrl ?? null, locked: false });
  });

  // Set / clear webhook URL
  app.patch("/user/webhook", { preHandler: [withAuth] }, async (req, reply) => {
    const workspaceId = getWorkspaceId(req);
    const ws = await prisma.workspace.findUnique({ where: { id: workspaceId }, select: { plan: true, planStatus: true } });
    if (!canUseWebhook(ws?.plan ?? "", ws?.planStatus ?? "")) {
      return reply.status(403).send({ error: "Webhook requires a Pro or Team plan.", upgrade: true });
    }
    const { webhookUrl } = req.body as { webhookUrl?: string };
    const url = webhookUrl?.trim() || null;
    if (url) {
      let parsed: URL;
      try { parsed = new URL(url); } catch {
        return reply.status(400).send({ error: "Invalid webhook URL" });
      }
      if (parsed.protocol !== "https:") {
        return reply.status(400).send({ error: "Webhook URL must use HTTPS" });
      }
      const h = parsed.hostname;
      const blocked =
        h === "localhost" ||
        /^127\./.test(h) ||
        /^10\./.test(h) ||
        /^192\.168\./.test(h) ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
        h === "169.254.169.254" ||
        h.endsWith(".local") ||
        h.endsWith(".internal") ||
        h === "0.0.0.0";
      if (blocked) {
        return reply.status(400).send({ error: "Invalid webhook URL" });
      }
    }
    await prisma.workspace.update({ where: { id: workspaceId }, data: { webhookUrl: url } });
    return reply.send({ ok: true });
  });

  // Delete account
  app.delete("/user", { preHandler: [withAuth] }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const { password } = req.body as { password?: string };

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return reply.status(404).send({ error: "User not found" });

    // Accounts with a password require confirmation; accounts without (e.g. Supabase auth
    // or directly-seeded rows) are already verified by the JWT session alone.
    if (user.passwordHash) {
      if (!password) return reply.status(400).send({ error: "Password required" });
      const valid = await bcrypt.compare(password, user.passwordHash);
      if (!valid) return reply.status(400).send({ error: "Incorrect password" });
    }

    // Find all workspaces this user owns — those must be deleted in full
    const ownedMemberships = await prisma.workspaceMember.findMany({
      where: { userId, role: "owner" },
      select: { workspaceId: true },
    });
    const ownedWorkspaceIds = ownedMemberships.map((m) => m.workspaceId);

    // Collect all PostJob IDs we need to clean up: user's own jobs + jobs in owned workspaces
    const allJobs = await prisma.postJob.findMany({
      where: {
        OR: [
          { userId },
          ...(ownedWorkspaceIds.length > 0 ? [{ workspaceId: { in: ownedWorkspaceIds } }] : []),
        ],
      },
      select: { id: true },
    });
    const allJobIds = allJobs.map((j) => j.id);

    // Collect all Account IDs in owned workspaces — PostJobTargets reference them without cascade
    const workspaceAccountIds = ownedWorkspaceIds.length > 0
      ? (await prisma.account.findMany({
          where: { workspaceId: { in: ownedWorkspaceIds } },
          select: { id: true },
        })).map((a) => a.id)
      : [];

    // 1. Delete PostJobTargets first (no FK cascade on Account → PostJobTarget).
    // Archive their published count into LifetimeStat first — so /stats/public's
    // lifetime total survives this user's history being wiped, same as it survives
    // 90-day pruning.
    if (allJobIds.length > 0 || workspaceAccountIds.length > 0) {
      const targetFilter = {
        OR: [
          ...(allJobIds.length > 0 ? [{ postJobId: { in: allJobIds } }] : []),
          ...(workspaceAccountIds.length > 0 ? [{ accountId: { in: workspaceAccountIds } }] : []),
        ],
      };
      await archivePublishedCount(targetFilter);
      await prisma.postJobTarget.deleteMany({ where: targetFilter });
    }

    // 2. Delete PostJobs
    if (allJobIds.length > 0) {
      await prisma.postJob.deleteMany({ where: { id: { in: allJobIds } } });
    }

    // 3. Delete Accounts (user-owned + workspace-owned)
    await prisma.account.deleteMany({
      where: {
        OR: [
          { userId },
          ...(ownedWorkspaceIds.length > 0 ? [{ workspaceId: { in: ownedWorkspaceIds } }] : []),
        ],
      },
    });

    // 4. For each owned workspace, switch affected members' activeWorkspaceId away
    if (ownedWorkspaceIds.length > 0) {
      const affectedUsers = await prisma.user.findMany({
        where: { activeWorkspaceId: { in: ownedWorkspaceIds }, id: { not: userId } },
        select: { id: true },
      });
      await Promise.all(affectedUsers.map(async (u) => {
        const next = await prisma.workspaceMember.findFirst({
          where: { userId: u.id, workspaceId: { notIn: ownedWorkspaceIds } },
          orderBy: { joinedAt: "asc" },
        });
        await prisma.user.update({
          where: { id: u.id },
          data: { activeWorkspaceId: next?.workspaceId ?? null },
        });
      }));

      // 5. Delete owned workspaces (cascades: WorkspaceMember, WorkspaceInvite, Template, ApiKey)
      await prisma.workspace.deleteMany({ where: { id: { in: ownedWorkspaceIds } } });
    }

    // 6. Clear user's activeWorkspaceId to avoid FK violation on user delete
    await prisma.user.update({ where: { id: userId }, data: { activeWorkspaceId: null } });

    // 7. Delete remaining user data (cascade handles WorkspaceMember, RefreshToken, ApiKey, Template, etc.)
    await prisma.refreshToken.deleteMany({ where: { userId } });
    await prisma.user.delete({ where: { id: userId } });

    // Also remove from Supabase auth so the row doesn't linger in auth.users
    if (process.env.AUTH_PROVIDER === "supabase" && user.supabaseId) {
      const { createClient } = await import("@supabase/supabase-js");
      const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      await admin.auth.admin.deleteUser(user.supabaseId);
    }

    reply.clearCookie(ACCESS_COOKIE_NAME, { path: "/" });
    reply.clearCookie(REFRESH_COOKIE_NAME, { path: "/" });
    return reply.send({ ok: true });
  });

  // ── Review/testimonial ask ───────────────────────────────────────────────
  // Throttled in-app prompt for paying users: 30 days since signup, proof of
  // real use (5+ published posts), max 3 asks ever, 45 days apart, respects opt-out.
  const REVIEW_MIN_ACCOUNT_AGE_DAYS = 15;
  const REVIEW_MIN_PUBLISHED_POSTS = 5;
  const REVIEW_MAX_ASKS = 3;
  const REVIEW_ASK_INTERVAL_DAYS = 45;

  app.get("/user/review-prompt", { preHandler: [withAuth] }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const workspaceId = getWorkspaceId(req);

    const [user, ws] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { createdAt: true, reviewAskCount: true, lastReviewAskAt: true, reviewOptOutAt: true },
      }),
      prisma.workspace.findUnique({ where: { id: workspaceId }, select: { plan: true, planStatus: true } }),
    ]);
    if (!user) return reply.status(404).send({ error: "User not found" });

    // Self-hosted (no billing) never asks for a posthive.co review — there's nothing to review.
    if (process.env.ENABLE_BILLING !== "true") return reply.send({ shouldAsk: false });

    const isPaying = ws?.planStatus === "active" && ws.plan !== "cancelled";
    const accountOldEnough = Date.now() - user.createdAt.getTime() >= REVIEW_MIN_ACCOUNT_AGE_DAYS * 24 * 60 * 60 * 1000;
    const notRecentlyAsked = !user.lastReviewAskAt
      || Date.now() - user.lastReviewAskAt.getTime() >= REVIEW_ASK_INTERVAL_DAYS * 24 * 60 * 60 * 1000;

    if (!isPaying || !accountOldEnough || user.reviewOptOutAt || user.reviewAskCount >= REVIEW_MAX_ASKS || !notRecentlyAsked) {
      return reply.send({ shouldAsk: false });
    }

    const publishedCount = await prisma.postJobTarget.count({
      where: {
        status: { in: ["post_done", "comment_done"] },
        postJob: { userId, workspaceId },
      },
    });
    if (publishedCount < REVIEW_MIN_PUBLISHED_POSTS) {
      return reply.send({ shouldAsk: false });
    }

    // Shown now — mark the ask so it's throttled from this point, regardless of how the user responds.
    // Guarded on the unchanged count/timestamp (like verify-pending's attempt spend above) so two
    // concurrent requests (two open tabs) can't both pass the gate and double-spend the ask budget.
    const spent = await prisma.user.updateMany({
      where: { id: userId, reviewAskCount: user.reviewAskCount, lastReviewAskAt: user.lastReviewAskAt },
      data: { reviewAskCount: { increment: 1 }, lastReviewAskAt: new Date() },
    });
    if (spent.count === 0) return reply.send({ shouldAsk: false });

    return reply.send({ shouldAsk: true, reviewUrl: process.env.REVIEW_SITE_URL ?? null });
  });

  app.post("/user/review-prompt/respond", { preHandler: [withAuth] }, async (req, reply) => {
    const { id: userId } = getUser(req);
    const workspaceId = getWorkspaceId(req);
    const { action, message } = req.body as { action?: "testimonial" | "dismiss" | "optout"; message?: string };

    if (action === "optout") {
      await prisma.user.update({ where: { id: userId }, data: { reviewOptOutAt: new Date() } });
      return reply.send({ ok: true });
    }

    if (action === "testimonial") {
      const text = message?.trim();
      if (!text) return reply.status(400).send({ error: "Message required" });
      await prisma.feedback.create({
        data: { userId, workspaceId, type: "testimonial", message: text },
      });
      return reply.send({ ok: true });
    }

    return reply.send({ ok: true }); // dismiss — nothing to record, already throttled by the GET
  });

  // Public stats — no auth, cached 6h in memory.
  // TTL is long because this is a vanity counter — staleness is fine.
  // A single in-flight promise prevents concurrent requests from all hitting DB.
  let statsCache: { accounts: number; published: number; cachedAt: number } | null = null;
  const STATS_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
  let statsFlight: Promise<void> | null = null;

  async function refreshStats(): Promise<void> {
    const [accounts, liveDone, lifetimeStat] = await Promise.all([
      prisma.account.count(),
      prisma.postJobTarget.count({
        where: { status: { in: ["post_done", "comment_done"] } },
      }),
      prisma.lifetimeStat.findUnique({ where: { id: 1 }, select: { postsPublished: true } }),
    ]);
    // Live count (rows still in the DB) + archived count (pruned by cleanupCron,
    // but already counted before deletion) — the true lifetime total.
    const published = liveDone + (lifetimeStat?.postsPublished ?? 0);
    statsCache = { accounts, published, cachedAt: Date.now() };
  }

  app.get("/stats/public", async (_req, reply) => {
    reply.header("Access-Control-Allow-Origin", "*");
    if (statsCache && Date.now() - statsCache.cachedAt < STATS_TTL_MS) {
      return reply.send(statsCache);
    }
    // Coalesce concurrent misses into one DB query
    if (!statsFlight) {
      statsFlight = refreshStats().finally(() => { statsFlight = null; });
    }
    await statsFlight;
    return reply.send(statsCache);
  });
}
