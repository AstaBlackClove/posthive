import { Resend } from "resend";
import { CODE_TTL_MIN } from "./auth/emailCode.js";

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;
const FROM = process.env.EMAIL_FROM ?? "Posthive <noreply@posthive.co>";
const REPLY_TO = process.env.EMAIL_REPLY_TO ?? "guna@posthive.co";
const APP_URL = process.env.WEB_URL ?? "https://posthive.co";

const LOGO = `https://posthive.co/posthivemain.png`;

function emailShell(topbarColor: string, body: string, footerText: string): string {
  return `
<div style="font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;max-width:500px;margin:0 auto;background:#0a0a0a;border-radius:10px;overflow:hidden;border:1px solid #1e1e1e;">
  <div style="height:3px;background:${topbarColor};"></div>
  <div style="padding:20px 28px 18px;border-bottom:1px solid #242424;">
    <img src="${LOGO}" alt="Posthive" style="height:28px;width:auto;display:block;">
  </div>
  <div style="padding:28px 28px 24px;">
    ${body}
  </div>
  <div style="padding:16px 28px;border-top:1px solid #242424;">
    <p style="font-size:11px;color:#444;line-height:1.65;margin:0;">${footerText}</p>
  </div>
</div>
  `.trim();
}

function eyebrow(text: string, color = "#5b63d3"): string {
  return `<p style="font-size:10.5px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${color};margin:0 0 8px;">${text}</p>`;
}

function heading(text: string): string {
  return `<h1 style="font-size:20px;font-weight:700;color:#ededed;line-height:1.3;letter-spacing:-0.02em;margin:0 0 12px;">${text}</h1>`;
}

function bodyText(text: string, extra = ""): string {
  return `<p style="font-size:13.5px;line-height:1.7;color:#7a7a7a;margin:0 0 14px;${extra}">${text}</p>`;
}

function ctaButton(href: string, label: string, bg = "#ffffff", fg = "#0a0a0a"): string {
  return `<a href="${href}" style="display:inline-block;background:${bg};color:${fg};font-size:13px;font-weight:700;padding:11px 22px;border-radius:7px;text-decoration:none;letter-spacing:-0.01em;margin-top:10px;">${label}</a>`;
}

function divider(): string {
  return `<div style="height:1px;background:#242424;margin:22px 0;"></div>`;
}

function infoBox(content: string): string {
  return `<div style="background:#141414;border:1px solid #242424;border-radius:7px;padding:14px 18px;margin-bottom:18px;">${content}</div>`;
}

/** `code` is the 6-digit code typed on the sign-up screen; the link verifies in one click too. */
export async function sendVerificationEmail(to: string, verifyUrl: string, code?: string): Promise<void> {
  const codeBlock = code
    ? infoBox(`<p style="font-size:10px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:#7a7a7a;margin:0 0 6px;">Your code</p><p style="font-size:30px;font-weight:700;letter-spacing:0.28em;color:#ededed;margin:0 0 6px;">${code}</p><p style="font-size:12px;color:#7a7a7a;margin:0;">Expires in ${CODE_TTL_MIN} minutes.</p>`)
    : infoBox(`<p style="font-size:10px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:#7a7a7a;margin:0 0 5px;">Link expires in</p><p style="font-size:14px;font-weight:600;color:#ededed;margin:0;">24 hours</p>`);
  const body = `
    ${eyebrow("One step left")}
    ${heading("Verify your email address.")}
    ${bodyText(code
      ? "Thanks for signing up for Posthive. Enter this code on the sign-up screen to activate your account and unlock your 14-day free trial."
      : "Thanks for signing up for Posthive. Confirm your email to activate your account and unlock your 14-day free trial.")}
    ${codeBlock}
    ${code ? bodyText("Or verify in one click. This link also works for 24 hours.", "font-size:12.5px;") : ""}
    ${ctaButton(verifyUrl, "Verify email address")}
    ${divider()}
    ${bodyText(`If the button does not work, copy this URL into your browser:<br><span style="color:#555;font-size:12px;word-break:break-all;">${verifyUrl}</span>`, "font-size:12.5px;")}
  `;
  const html = emailShell(
    "linear-gradient(90deg,#5b63d3,#7c84e8)",
    body,
    `If you did not create a Posthive account, ignore this email.<br><a href="https://posthive.co" style="color:#555;">posthive.co</a>`,
  );

  if (!resend) {
    console.log(`[mailer] Email verification for ${to}:${code ? `\ncode: ${code}` : ""}\nlink: ${verifyUrl}`);
    return;
  }
  await resend.emails.send({ from: FROM, replyTo: REPLY_TO, to, subject: code ? `${code} is your Posthive verification code` : "Verify your Posthive email", html });
}

export async function sendPasswordResetEmail(to: string, resetUrl: string): Promise<void> {
  const body = `
    ${eyebrow("Security")}
    ${heading("Reset your password.")}
    ${bodyText("We received a request to reset the password on your Posthive account. Use the button below. This link is valid for <strong style=\"color:#ededed;\">1 hour</strong>.")}
    ${ctaButton(resetUrl, "Set new password")}
    ${divider()}
    ${bodyText("Did not request this? Your account is safe. Someone may have typed your email by mistake. No action is needed.", "font-size:12.5px;")}
  `;
  const html = emailShell(
    "linear-gradient(90deg,#5b63d3,#7c84e8)",
    body,
    `This link expires after 1 hour and can only be used once.<br><a href="https://posthive.co" style="color:#555;">posthive.co</a>`,
  );

  if (!resend) {
    console.log(`[mailer] Password reset link for ${to}:\n${resetUrl}`);
    return;
  }
  await resend.emails.send({ from: FROM, replyTo: REPLY_TO, to, subject: "Reset your Posthive password", html });
}

export async function sendAccountExpiryEmail(
  to: string,
  platform: string,
  displayName: string,
  daysLeft: number,
): Promise<void> {
  const platformLabel = platform.charAt(0).toUpperCase() + platform.slice(1);
  const reconnectUrl = `${APP_URL}/accounts`;
  const plural = daysLeft === 1 ? "" : "s";

  const body = `
    <div style="display:inline-flex;align-items:center;gap:6px;background:#141414;border:1px solid #242424;border-radius:20px;padding:4px 12px 4px 8px;font-size:12px;font-weight:600;color:#ededed;margin-bottom:14px;">
      <div style="width:7px;height:7px;border-radius:50%;background:#1c93e3;"></div>
      ${platformLabel}
    </div>
    ${eyebrow("Action required", "#f59e0b")}
    ${heading(`Your ${platformLabel} connection expires soon.`)}
    <div style="display:flex;align-items:baseline;gap:7px;margin-bottom:18px;">
      <span style="font-size:48px;font-weight:800;color:#f59e0b;letter-spacing:-0.04em;line-height:1;">${daysLeft}</span>
      <span style="font-size:14px;color:#7a7a7a;">day${plural} left</span>
    </div>
    ${bodyText(`Your <strong style="color:#ededed;">${platformLabel}</strong> account <strong style="color:#ededed;">${displayName}</strong> is connected to Posthive, but its access token expires in ${daysLeft} day${plural}. ${platformLabel} does not support automatic renewal. Reconnect now to keep your scheduled posts working.`)}
    ${ctaButton(reconnectUrl, `Reconnect ${platformLabel}`, "#f59e0b", "#0a0a0a")}
    ${divider()}
    ${bodyText(`Go to <strong style="color:#ededed;">Accounts</strong> in Posthive, disconnect ${platformLabel}, then reconnect to generate a fresh token.`, "font-size:12.5px;")}
  `;
  const html = emailShell(
    "#f59e0b",
    body,
    `Posts scheduled past the expiry date will fail if the account is not reconnected.<br><a href="https://posthive.co" style="color:#555;">posthive.co</a>`,
  );

  if (!resend) {
    console.log(`[mailer] Account expiry warning for ${to}: ${platformLabel} (${displayName}) expires in ${daysLeft}d`);
    return;
  }
  await resend.emails.send({
    from: FROM, replyTo: REPLY_TO,
    to,
    subject: `Action needed: reconnect your ${platformLabel} account before it expires`,
    html,
  });
}

export async function sendWelcomeEmail(to: string, name: string): Promise<void> {
  const body = `
    ${eyebrow("You are in")}
    ${heading(`Welcome, ${name}. Your 14-day trial starts now.`)}
    ${bodyText("Schedule posts to <strong style=\"color:#ededed;\">17 platforms</strong> from one place. Connect your first social account to get started.")}
    ${bodyText("Bluesky, Threads, Instagram, LinkedIn, Mastodon, YouTube, X, Discord and more are all waiting. Your trial includes everything, no credit card required.")}
    ${ctaButton(`${APP_URL}/accounts`, "Connect your first account")}
    ${divider()}
    ${bodyText("Questions? Reply to this email. We read every one.", "font-size:12.5px;")}
  `;
  const html = emailShell(
    "linear-gradient(90deg,#5b63d3,#7c84e8)",
    body,
    `You received this because you created a Posthive account.<br><a href="https://posthive.co" style="color:#555;">posthive.co</a>`,
  );

  if (!resend) {
    console.log(`[mailer] Welcome email for ${to}`);
    return;
  }
  await resend.emails.send({ from: FROM, replyTo: REPLY_TO, to, subject: "Welcome to Posthive", html });
}

export async function sendCleanupSummaryEmail(
  to: string,
  stats: { sessions: number; events: number; postJobs: number; oauthStates: number; emailVerifications: number; pendingSignups?: number; libraryItems?: number },
): Promise<void> {
  const now = new Date().toUTCString();
  const rows = [
    ["Sessions deleted", stats.sessions],
    ["Events deleted", stats.events],
    ["PostJobs deleted", stats.postJobs],
    ["OAuth states cleared", stats.oauthStates],
    ["Email verifications cleared", stats.emailVerifications],
    ...(stats.pendingSignups !== undefined ? [["Pending signups cleared", stats.pendingSignups] as [string, number]] : []),
    ...(stats.libraryItems !== undefined ? [["Library items deleted", stats.libraryItems] as [string, number]] : []),
  ] as [string, number][];

  const tableRows = rows
    .map(
      ([label, count]) =>
        `<tr style="border-bottom:1px solid #242424;">
          <td style="padding:9px 0;color:#7a7a7a;font-size:13px;">${label}</td>
          <td style="padding:9px 0;text-align:right;font-variant-numeric:tabular-nums;font-weight:600;font-size:13px;color:${count === 0 ? "#555" : "#ededed"};">${count.toLocaleString()}</td>
        </tr>`,
    )
    .join("");

  const body = `
    <div style="display:inline-flex;align-items:center;gap:5px;font-size:10.5px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;padding:3px 10px;border-radius:20px;background:rgba(34,197,94,0.1);color:#22c55e;border:1px solid rgba(34,197,94,0.2);margin-bottom:18px;">
      <div style="width:6px;height:6px;border-radius:50%;background:#22c55e;"></div>
      Completed
    </div>
    ${eyebrow("Daily cleanup", "#22c55e")}
    ${heading("DB cleanup ran successfully.")}
    ${bodyText(now, "margin-bottom:18px;")}
    ${infoBox(`<table style="width:100%;border-collapse:collapse;">${tableRows.replace(/border-bottom:1px solid #242424;/g, "border-bottom:1px solid #242424;")}</table>`)}
    ${bodyText("PostJobs will appear once the app is older than 90 days. Next cleanup runs at 03:00 UTC tomorrow.", "font-size:12.5px;")}
  `;
  const html = emailShell(
    "#22c55e",
    body,
    `Internal notification sent to ${to} only.<br><a href="https://posthive.co" style="color:#555;">posthive.co</a>`,
  );

  if (!resend) {
    console.log(`[mailer] Cleanup summary: ${JSON.stringify(stats)}`);
    return;
  }
  await resend.emails.send({ from: FROM, replyTo: REPLY_TO, to, subject: "Posthive DB cleanup ran", html });
}

export async function sendDay3NudgeEmail(to: string, name: string): Promise<void> {
  const body = `
    ${eyebrow("Still here")}
    ${heading(`${name}, your accounts are not connected yet.`)}
    ${bodyText("You signed up 3 days ago but have not connected a social account. It takes under 2 minutes. Connect one now and schedule your first post.")}
    ${bodyText("Posthive supports <strong style=\"color:#ededed;\">17 platforms</strong> including YouTube, LinkedIn, Instagram, Bluesky, Threads, TikTok and more.")}
    ${ctaButton(`${APP_URL}/accounts`, "Connect an account")}
    ${divider()}
    ${bodyText("Hit a snag? Reply to this email and I will help you get set up.", "font-size:12.5px;")}
  `;
  const html = emailShell(
    "linear-gradient(90deg,#5b63d3,#7c84e8)",
    body,
    `You received this because you signed up for Posthive.<br><a href="https://posthive.co" style="color:#555;">posthive.co</a>`,
  );
  if (!resend) { console.log(`[mailer] Day-3 nudge for ${to}`); return; }
  await resend.emails.send({ from: FROM, replyTo: REPLY_TO, to, subject: "You have not connected an account yet", html });
}

export async function sendTrialExpiryEmail(to: string, name: string): Promise<void> {
  const body = `
    ${eyebrow("Trial ending", "#f59e0b")}
    ${heading(`${name}, your trial ends in 2 days.`)}
    ${bodyText("After your trial, scheduled posts will stop publishing. Upgrade now to keep everything running without interruption.")}
    ${infoBox(`
      <table style="width:100%;border-collapse:collapse;">
        <tr>
          <td style="padding:8px 0;border-bottom:1px solid #2a2a2a;">
            <p style="font-size:11px;font-weight:700;color:#7a7a7a;text-transform:uppercase;letter-spacing:0.06em;margin:0 0 2px;">Creator</p>
            <p style="font-size:13px;color:#ededed;margin:0;">₹550/mo · 5 accounts · 400 posts</p>
          </td>
        </tr>
        <tr>
          <td style="padding:8px 0;border-bottom:1px solid #2a2a2a;">
            <p style="font-size:11px;font-weight:700;color:#7a7a7a;text-transform:uppercase;letter-spacing:0.06em;margin:0 0 2px;">Pro</p>
            <p style="font-size:13px;color:#ededed;margin:0;">₹1,700/mo · 15 accounts · unlimited posts · API access</p>
          </td>
        </tr>
        <tr>
          <td style="padding:8px 0;">
            <p style="font-size:11px;font-weight:700;color:#7a7a7a;text-transform:uppercase;letter-spacing:0.06em;margin:0 0 2px;">Team</p>
            <p style="font-size:13px;color:#ededed;margin:0;">₹2,600/mo · 50 accounts · 4 seats · everything in Pro</p>
          </td>
        </tr>
      </table>
    `)}
    ${ctaButton(`${APP_URL}/billing`, "Upgrade now", "#f59e0b", "#0a0a0a")}
    ${divider()}
    ${bodyText("Questions about which plan is right for you? Reply here.", "font-size:12.5px;")}
  `;
  const html = emailShell(
    "#f59e0b",
    body,
    `You received this because your Posthive trial is ending.<br><a href="https://posthive.co" style="color:#555;">posthive.co</a>`,
  );
  if (!resend) { console.log(`[mailer] Trial expiry nudge for ${to}`); return; }
  await resend.emails.send({ from: FROM, replyTo: REPLY_TO, to, subject: "Your Posthive trial ends in 2 days", html });
}

export async function sendDay0ConnectNudgeEmail(to: string, name: string): Promise<void> {
  const body = `
    ${eyebrow("Quick start")}
    ${heading(`${name}, connect your first account.`)}
    ${bodyText("Takes under 2 minutes. Pick any of the 17 platforms Posthive supports and you can schedule your first post today.")}
    ${ctaButton(`${APP_URL}/accounts`, "Connect an account")}
    ${divider()}
    ${bodyText("Stuck? Reply to this email and I will help you get set up.", "font-size:12.5px;")}
  `;
  const html = emailShell(
    "linear-gradient(90deg,#5b63d3,#7c84e8)",
    body,
    `You received this because you signed up for Posthive.<br><a href="https://posthive.co" style="color:#555;">posthive.co</a>`,
  );
  if (!resend) { console.log(`[mailer] Day-0 connect nudge for ${to}`); return; }
  await resend.emails.send({ from: FROM, replyTo: REPLY_TO, to, subject: "Connect your first account, takes 2 minutes", html });
}

export async function sendDay1ConnectNudgeEmail(to: string, name: string): Promise<void> {
  const body = `
    ${eyebrow("Still waiting")}
    ${heading(`${name}, your trial is running and no account is connected yet.`)}
    ${bodyText("Posthive supports <strong style=\"color:#ededed;\">17 platforms</strong> including YouTube, LinkedIn, Instagram, Bluesky, Threads and TikTok. Connect one now so your trial does not go to waste.")}
    ${ctaButton(`${APP_URL}/accounts`, "Connect an account")}
    ${divider()}
    ${bodyText("Hit a snag connecting? Reply here and I will help you get set up.", "font-size:12.5px;")}
  `;
  const html = emailShell(
    "linear-gradient(90deg,#5b63d3,#7c84e8)",
    body,
    `You received this because you signed up for Posthive.<br><a href="https://posthive.co" style="color:#555;">posthive.co</a>`,
  );
  if (!resend) { console.log(`[mailer] Day-1 connect nudge for ${to}`); return; }
  await resend.emails.send({ from: FROM, replyTo: REPLY_TO, to, subject: "Your trial is running, no account connected yet", html });
}

export async function sendDay1NudgeEmail(to: string, name: string): Promise<void> {
  const body = `
    ${eyebrow("One step left")}
    ${heading(`${name}, you connected an account yesterday.`)}
    ${bodyText("You are one post away from seeing Posthive actually work. Open compose, write something, pick a time, and it publishes itself from there.")}
    ${ctaButton(`${APP_URL}/compose`, "Schedule your first post")}
    ${divider()}
    ${bodyText("Stuck on anything? Reply here and I will help you get your first post out.", "font-size:12.5px;")}
  `;
  const html = emailShell(
    "linear-gradient(90deg,#5b63d3,#7c84e8)",
    body,
    `You received this because you signed up for Posthive.<br><a href="https://posthive.co" style="color:#555;">posthive.co</a>`,
  );
  if (!resend) { console.log(`[mailer] Day-1 nudge for ${to}`); return; }
  await resend.emails.send({ from: FROM, replyTo: REPLY_TO, to, subject: "One post away from seeing Posthive work", html });
}

export async function sendDay7NudgeEmail(to: string, name: string): Promise<void> {
  const body = `
    ${eyebrow("Quick check-in")}
    ${heading(`${name}, you have not scheduled a post yet.`)}
    ${bodyText("You connected an account, great start. The next step is scheduling your first post. It takes under a minute.")}
    ${bodyText("Open the compose view, write something, pick your account and pick a time. Your post will go out automatically.")}
    ${ctaButton(`${APP_URL}/compose`, "Schedule your first post")}
    ${divider()}
    ${bodyText("Need help? Reply here and I will walk you through it.", "font-size:12.5px;")}
  `;
  const html = emailShell(
    "linear-gradient(90deg,#5b63d3,#7c84e8)",
    body,
    `You received this because you signed up for Posthive.<br><a href="https://posthive.co" style="color:#555;">posthive.co</a>`,
  );
  if (!resend) { console.log(`[mailer] Day-7 nudge for ${to}`); return; }
  await resend.emails.send({ from: FROM, replyTo: REPLY_TO, to, subject: "You have not scheduled a post yet", html });
}

export async function sendDay14WinbackEmail(to: string, name: string): Promise<void> {
  const body = `
    ${eyebrow("Your trial has ended", "#ef4444")}
    ${heading(`${name}, your Posthive trial expired.`)}
    ${bodyText("Your 14-day trial is over. Scheduled posts are paused until you upgrade. Pick a plan and everything resumes, no setup needed.")}
    ${infoBox(`
      <table style="width:100%;border-collapse:collapse;">
        <tr>
          <td style="padding:8px 0;border-bottom:1px solid #2a2a2a;">
            <p style="font-size:11px;font-weight:700;color:#7a7a7a;text-transform:uppercase;letter-spacing:0.06em;margin:0 0 2px;">Creator</p>
            <p style="font-size:13px;color:#ededed;margin:0;">₹550/mo · 5 accounts · 400 posts</p>
          </td>
        </tr>
        <tr>
          <td style="padding:8px 0;border-bottom:1px solid #2a2a2a;">
            <p style="font-size:11px;font-weight:700;color:#7a7a7a;text-transform:uppercase;letter-spacing:0.06em;margin:0 0 2px;">Pro</p>
            <p style="font-size:13px;color:#ededed;margin:0;">₹1,700/mo · 15 accounts · unlimited posts · API access</p>
          </td>
        </tr>
        <tr>
          <td style="padding:8px 0;">
            <p style="font-size:11px;font-weight:700;color:#7a7a7a;text-transform:uppercase;letter-spacing:0.06em;margin:0 0 2px;">Team</p>
            <p style="font-size:13px;color:#ededed;margin:0;">₹2,600/mo · 50 accounts · 4 seats · everything in Pro</p>
          </td>
        </tr>
      </table>
    `)}
    ${ctaButton(`${APP_URL}/billing`, "Upgrade and resume", "#ef4444", "#ffffff")}
    ${divider()}
    ${bodyText("Not ready to upgrade? Reply here and let me know what stopped you.", "font-size:12.5px;")}
  `;
  const html = emailShell(
    "#ef4444",
    body,
    `You received this because your Posthive trial expired.<br><a href="https://posthive.co" style="color:#555;">posthive.co</a>`,
  );
  if (!resend) { console.log(`[mailer] Day-14 winback for ${to}`); return; }
  await resend.emails.send({ from: FROM, replyTo: REPLY_TO, to, subject: "Your Posthive trial has ended", html });
}

export async function sendLibraryDigestEmail(
  to: string,
  name: string,
  libraries: Array<{
    name: string;
    status: string;
    queued: number;
    succeeded: number;
    failed: number;
    hasWarning: boolean;
  }>,
  hasAnyWarning: boolean,
): Promise<void> {
  const dateStr = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });

  const rows = libraries
    .map((lib) => {
      const total = lib.succeeded + lib.failed;
      const statusDot = lib.status === "exhausted"
        ? `<div style="width:7px;height:7px;border-radius:50%;background:#ef4444;display:inline-block;margin-right:5px;"></div>`
        : lib.hasWarning
          ? `<div style="width:7px;height:7px;border-radius:50%;background:#f59e0b;display:inline-block;margin-right:5px;"></div>`
          : `<div style="width:7px;height:7px;border-radius:50%;background:#22c55e;display:inline-block;margin-right:5px;"></div>`;
      const warningText = lib.hasWarning
        ? `<div style="font-size:11px;color:#f59e0b;margin-top:3px;">⚠ High failure rate — check image URLs in your CSV</div>`
        : lib.status === "exhausted"
          ? `<div style="font-size:11px;color:#ef4444;margin-top:3px;">Library exhausted — no queued items remaining</div>`
          : "";
      return `
        <tr style="border-bottom:1px solid #1e1e1e;">
          <td style="padding:12px 0 ${lib.hasWarning || lib.status === "exhausted" ? "6" : "12"}px;">
            <div style="display:flex;align-items:center;">${statusDot}<span style="font-size:13px;font-weight:600;color:#ededed;">${lib.name}</span></div>
            ${warningText}
          </td>
          <td style="padding:12px 0;text-align:right;font-variant-numeric:tabular-nums;font-size:13px;color:#22c55e;font-weight:600;">${lib.succeeded.toLocaleString()}</td>
          <td style="padding:12px 0;text-align:right;font-variant-numeric:tabular-nums;font-size:13px;color:${lib.failed > 0 ? "#ef4444" : "#555"};font-weight:600;">${lib.failed > 0 ? lib.failed.toLocaleString() : "—"}</td>
          <td style="padding:12px 0;text-align:right;font-variant-numeric:tabular-nums;font-size:13px;color:#7a7a7a;">${lib.queued.toLocaleString()}</td>
        </tr>`;
    })
    .join("");

  const totalSucceeded = libraries.reduce((s, l) => s + l.succeeded, 0);
  const totalFailed = libraries.reduce((s, l) => s + l.failed, 0);
  const totalQueued = libraries.reduce((s, l) => s + l.queued, 0);

  const body = `
    ${hasAnyWarning ? eyebrow("Action needed", "#f59e0b") : eyebrow("Daily report", "#22c55e")}
    ${heading(`Content Library — ${dateStr}`)}
    ${bodyText(`Here's your library activity from the last 24 hours, ${name}.`)}
    ${infoBox(`
      <table style="width:100%;border-collapse:collapse;">
        <thead>
          <tr style="border-bottom:1px solid #2a2a2a;">
            <th style="padding:0 0 8px;text-align:left;font-size:10px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:#555;">Library</th>
            <th style="padding:0 0 8px;text-align:right;font-size:10px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:#555;">Published</th>
            <th style="padding:0 0 8px;text-align:right;font-size:10px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:#555;">Failed</th>
            <th style="padding:0 0 8px;text-align:right;font-size:10px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:#555;">Queued</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
        <tfoot>
          <tr>
            <td style="padding:10px 0 0;font-size:12px;font-weight:700;color:#7a7a7a;">Total</td>
            <td style="padding:10px 0 0;text-align:right;font-size:12px;font-weight:700;color:#22c55e;font-variant-numeric:tabular-nums;">${totalSucceeded.toLocaleString()}</td>
            <td style="padding:10px 0 0;text-align:right;font-size:12px;font-weight:700;color:${totalFailed > 0 ? "#ef4444" : "#555"};font-variant-numeric:tabular-nums;">${totalFailed > 0 ? totalFailed.toLocaleString() : "—"}</td>
            <td style="padding:10px 0 0;text-align:right;font-size:12px;font-weight:700;color:#7a7a7a;font-variant-numeric:tabular-nums;">${totalQueued.toLocaleString()}</td>
          </tr>
        </tfoot>
      </table>
    `)}
    ${hasAnyWarning
      ? bodyText("One or more libraries have a high failure rate. This usually means image URLs in your CSV are broken or inaccessible. Re-upload with working image URLs to fix.", "font-size:12.5px;")
      : bodyText(`${totalQueued.toLocaleString()} items still queued across all libraries.`, "font-size:12.5px;")}
    ${ctaButton(`${APP_URL}/library`, "View libraries")}
  `;

  const topbar = hasAnyWarning ? "#f59e0b" : "#22c55e";
  const html = emailShell(
    topbar,
    body,
    `Daily digest sent every morning at 08:00 UTC.<br><a href="https://posthive.co" style="color:#555;">posthive.co</a>`,
  );

  if (!resend) {
    console.log(`[mailer] Library digest for ${to}: ${totalSucceeded} published, ${totalFailed} failed`);
    return;
  }
  const subject = hasAnyWarning
    ? `⚠ Action needed: library posts failing — Posthive`
    : `Content Library digest — ${totalSucceeded.toLocaleString()} posts published`;
  await resend.emails.send({ from: FROM, replyTo: REPLY_TO, to, subject, html });
}

export async function sendWorkspaceInviteEmail(
  to: string,
  inviterName: string,
  workspaceName: string,
  role: string,
  acceptUrl: string,
): Promise<void> {
  const initial = inviterName.charAt(0).toUpperCase();
  const body = `
    <div style="width:34px;height:34px;border-radius:50%;background:linear-gradient(135deg,#5b63d3,#8c94f0);display:inline-flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;color:#fff;margin-bottom:14px;">${initial}</div>
    ${eyebrow("Team invite")}
    ${heading(`${inviterName} invited you to join <span style="color:#8c94f0;">${workspaceName}</span> on Posthive.`)}
    ${bodyText(`You have been added as <strong style="color:#ededed;">${role}</strong> to the <strong style="color:#ededed;">${workspaceName}</strong> workspace. Accept to collaborate on scheduled posts and manage connected social accounts together.`)}
    ${infoBox(`
      <table style="width:100%;border-collapse:collapse;">
        <tr>
          <td style="padding:0;">
            <p style="font-size:10px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:#7a7a7a;margin:0 0 5px;">Workspace</p>
            <p style="font-size:14px;font-weight:600;color:#ededed;margin:0;">${workspaceName}</p>
          </td>
          <td style="padding:0;text-align:right;">
            <p style="font-size:10px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:#7a7a7a;margin:0 0 5px;">Your role</p>
            <p style="font-size:14px;font-weight:600;color:#ededed;margin:0;">${role}</p>
          </td>
        </tr>
      </table>
    `)}
    ${ctaButton(acceptUrl, "Accept invite", "#5b63d3", "#ffffff")}
    ${divider()}
    ${bodyText(`This invite expires in <strong style="color:#ededed;">7 days</strong>. If you do not have a Posthive account yet, you will be prompted to create one first.`, "font-size:12.5px;")}
  `;
  const html = emailShell(
    "linear-gradient(90deg,#5b63d3,#7c84e8)",
    body,
    `If you were not expecting this invite, ignore this email.<br><a href="https://posthive.co" style="color:#555;">posthive.co</a>`,
  );

  if (!resend) {
    console.log(`[mailer] Workspace invite for ${to} to join "${workspaceName}":\n${acceptUrl}`);
    return;
  }
  await resend.emails.send({
    from: FROM, replyTo: REPLY_TO,
    to,
    subject: `${inviterName} invited you to ${workspaceName} on Posthive`,
    html,
  });
}

export async function sendLibraryExhaustedEmail(
  to: string,
  name: string,
  libraryName: string,
): Promise<void> {
  const libraryUrl = `${APP_URL}/library`;
  const body = `
    ${eyebrow("Action needed", "#f59e0b")}
    ${heading(`Your content library ran out of posts.`)}
    ${infoBox(`
      <table style="width:100%;border-collapse:collapse;">
        <tr>
          <td style="padding:0;">
            <p style="font-size:10px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:#7a7a7a;margin:0 0 5px;">Library</p>
            <p style="font-size:14px;font-weight:600;color:#ededed;margin:0;">${libraryName}</p>
          </td>
          <td style="padding:0;text-align:right;">
            <p style="font-size:10px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:#7a7a7a;margin:0 0 5px;">Status</p>
            <p style="font-size:14px;font-weight:600;color:#f59e0b;margin:0;">Exhausted</p>
          </td>
        </tr>
      </table>
    `)}
    ${bodyText(`Hi ${name}, the <strong style="color:#ededed;">${libraryName}</strong> library has published all its queued items and is now paused. Upload a new CSV to resume automatic posting.`)}
    ${ctaButton(libraryUrl, "Upload more content", "#f59e0b", "#0a0a0a")}
    ${divider()}
    ${bodyText("Go to your library, click Upload, and add a new CSV with content rows. Posting resumes automatically within 5 minutes.", "font-size:12.5px;")}
  `;
  const html = emailShell(
    "#f59e0b",
    body,
    `You received this because your Posthive content library ran out of posts.<br><a href="https://posthive.co" style="color:#555;">posthive.co</a>`,
  );

  if (!resend) {
    console.log(`[mailer] Library exhausted for ${to}: ${libraryName}`);
    return;
  }
  await resend.emails.send({
    from: FROM, replyTo: REPLY_TO,
    to,
    subject: `Your content library "${libraryName}" ran out of posts — Posthive`,
    html,
  });
}

export async function sendSubscriptionOnHoldEmail(
  to: string,
  name: string,
  planName: string,
): Promise<void> {
  const billingUrl = `${APP_URL}/billing`;
  const body = `
    ${eyebrow("Action required", "#ef4444")}
    ${heading("Your subscription payment failed.")}
    ${bodyText(`Hi ${name}, we could not collect payment for your <strong style="color:#ededed;">${planName}</strong> plan. Your subscription is on hold.`)}
    ${infoBox(`
      <table style="width:100%;border-collapse:collapse;">
        <tr>
          <td style="padding:0;">
            <p style="font-size:10px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:#7a7a7a;margin:0 0 5px;">Plan</p>
            <p style="font-size:14px;font-weight:600;color:#ededed;margin:0;">${planName}</p>
          </td>
          <td style="padding:0;text-align:right;">
            <p style="font-size:10px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:#7a7a7a;margin:0 0 5px;">Status</p>
            <p style="font-size:14px;font-weight:600;color:#ef4444;margin:0;">On Hold</p>
          </td>
        </tr>
      </table>
    `)}
    ${bodyText("Posting continues for now, but we will keep retrying the payment. If the payment cannot be collected, your subscription will be cancelled.")}
    ${bodyText("To fix this now: contact your bank to allow recurring transactions, or update your payment method.")}
    ${ctaButton(billingUrl, "Update payment method", "#ef4444", "#ffffff")}
    ${divider()}
    ${bodyText("If you think this is a mistake, reply to this email and we will help.", "font-size:12.5px;")}
  `;
  const html = emailShell(
    "linear-gradient(90deg,#ef4444,#f87171)",
    body,
    `You received this because a payment for your Posthive subscription failed.<br><a href="https://posthive.co" style="color:#555;">posthive.co</a>`,
  );
  if (!resend) {
    console.log(`[mailer] Subscription on_hold email for ${to}: plan ${planName}`);
    return;
  }
  await resend.emails.send({
    from: FROM, replyTo: REPLY_TO,
    to,
    subject: `Payment failed — your Posthive subscription is on hold`,
    html,
  });
}

export async function sendClientApprovalResultEmail(
  to: string,
  name: string,
  result: "approved" | "rejected",
  postJobId: string,
  note?: string,
): Promise<void> {
  const jobsUrl = `${APP_URL}/jobs`;
  const isApproved = result === "approved";
  const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const body = `
    ${eyebrow(isApproved ? "Client approved" : "Client feedback", isApproved ? "#22c55e" : "#f59e0b")}
    ${heading(isApproved ? "Your client approved the post." : "Your client sent feedback.")}
    ${bodyText(
      isApproved
        ? `Hi ${name}, the draft you shared for review was approved and is now scheduled.`
        : `Hi ${name}, the draft you shared for review was not approved.`,
    )}
    ${note ? infoBox(`<p style="font-size:10px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:#7a7a7a;margin:0 0 6px;">Note from client</p><p style="font-size:13px;color:#ededed;margin:0;">${escape(note)}</p>`) : ""}
    ${ctaButton(jobsUrl, "View post", isApproved ? "#ffffff" : "#f59e0b", isApproved ? "#0a0a0a" : "#0a0a0a")}
    ${divider()}
    ${bodyText(`Post ID: <span style="color:#555;font-size:11px;font-family:monospace;">${postJobId}</span>`, "font-size:11.5px;")}
  `;
  const html = emailShell(
    isApproved ? "#22c55e" : "#f59e0b",
    body,
    `You received this because you shared a Posthive draft for client review.<br><a href="https://posthive.co" style="color:#555;">posthive.co</a>`,
  );

  if (!resend) {
    console.log(`[mailer] Client ${result} for job ${postJobId}${note ? `: ${note}` : ""}`);
    return;
  }
  await resend.emails.send({
    from: FROM, replyTo: REPLY_TO,
    to,
    subject: isApproved ? "Your client approved a Posthive draft" : "Your client sent feedback on a Posthive draft",
    html,
  });
}

export async function sendPostFailedEmail(
  to: string,
  platforms: string[],
  scheduledFor: Date,
  postJobId: string,
): Promise<void> {
  const platformList = platforms.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(", ");
  const scheduledStr = scheduledFor.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
  const jobsUrl = `${APP_URL}/jobs`;

  const body = `
    ${eyebrow("Post failed", "#ef4444")}
    ${heading("A scheduled post failed to publish.")}
    ${bodyText(`One or more platforms failed when your post was scheduled for <strong style="color:#ededed;">${scheduledStr}</strong>.`)}
    ${infoBox(`
      <table style="width:100%;border-collapse:collapse;">
        <tr>
          <td style="padding:0;">
            <p style="font-size:10px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:#7a7a7a;margin:0 0 5px;">Platforms</p>
            <p style="font-size:14px;font-weight:600;color:#ededed;margin:0;">${platformList}</p>
          </td>
          <td style="padding:0;text-align:right;">
            <p style="font-size:10px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:#7a7a7a;margin:0 0 5px;">Scheduled for</p>
            <p style="font-size:14px;font-weight:600;color:#ededed;margin:0;">${scheduledStr}</p>
          </td>
        </tr>
      </table>
    `)}
    ${bodyText("Common causes: expired account token, revoked platform permissions, or a platform API error. Reconnect your account and reschedule.")}
    ${ctaButton(jobsUrl, "View posts", "#ef4444", "#ffffff")}
    ${divider()}
    ${bodyText(`Post ID: <span style="color:#555;font-size:11px;font-family:monospace;">${postJobId}</span>`, "font-size:11.5px;")}
  `;

  const html = emailShell(
    "linear-gradient(90deg,#ef4444,#f87171)",
    body,
    `You received this because a scheduled post failed. <a href="${APP_URL}/accounts" style="color:#555;">Check connected accounts</a>.`,
  );

  if (!resend) {
    console.log(`[mailer] Post failed email for ${to}: job ${postJobId} on ${platformList}`);
    return;
  }
  await resend.emails.send({
    from: FROM, replyTo: REPLY_TO,
    to,
    subject: `Post failed to publish on ${platformList} — Posthive`,
    html,
  });
}
