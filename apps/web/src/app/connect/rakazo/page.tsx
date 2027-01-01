import Link from "next/link";
import type { Metadata } from "next";
import { PlatformIcon } from "../../../components/PlatformIcon";
// Server Component, so import the list from lib/, never from a "use client" module.
import { PLATFORMS_NAV } from "../../../lib/platforms";
import { MarketingNavBar } from "../../../components/MarketingNavBar";
import { LandingFooter } from "../../../components/LandingFooter";

const WEB_URL = process.env.NEXT_PUBLIC_WEB_URL ?? "https://posthive.co";

const PLATFORM_COUNT = PLATFORMS_NAV.length;

export const metadata: Metadata = {
  title: "Connect Posthive to Rakazo | Posthive",
  description: `Give a Rakazo bot the ability to draft and schedule social posts across ${PLATFORM_COUNT} platforms through Posthive's MCP server, as part of a scheduled routine.`,
  alternates: { canonical: `${WEB_URL}/connect/rakazo` },
  openGraph: {
    title: "Connect Posthive to Rakazo | Posthive",
    description: `Give a Rakazo bot the ability to draft and schedule social posts across ${PLATFORM_COUNT} platforms through Posthive's MCP server, as part of a scheduled routine.`,
    url: `${WEB_URL}/connect/rakazo`,
  },
};

const T = {
  bg: "#0a0a0a",
  surface: "#111111",
  surface2: "#161618",
  border: "#2a2a2a",
  text: "#ededed",
  muted: "#888888",
  accent: "#5b63d3",
  accentLit: "#8c92ff",
  ok: "#22c55e",
} as const;

const PLATFORMS = [
  "bluesky", "threads", "instagram", "linkedin", "mastodon", "youtube",
  "facebook", "pinterest", "telegram", "nostr", "twitter", "discord",
  "tumblr", "lemmy",
];

const PLATFORM_LABEL: Record<string, string> = {
  bluesky: "Bluesky", threads: "Threads", instagram: "Instagram", linkedin: "LinkedIn",
  mastodon: "Mastodon", youtube: "YouTube", facebook: "Facebook Pages", pinterest: "Pinterest",
  telegram: "Telegram", nostr: "Nostr", twitter: "X (Twitter)", discord: "Discord",
  tumblr: "Tumblr", lemmy: "Lemmy",
};

const LOOKS_UP = [
  ["list_accounts", "which social accounts are connected"],
  ["list_scheduled_posts", "what's already queued and its status"],
  ["get_post", "the detail of one scheduled or draft post"],
  ["list_templates", "saved post templates"],
];

const TAKES_ACTION = [
  ["create_post", "draft a new post for one or more platforms"],
  ["create_from_template", "fill a saved template and schedule it"],
  ["update_post", "edit a draft before it goes out"],
  ["duplicate_post", "reuse a post for another slot or account"],
  ["approve_draft", "promote a draft to actually scheduled"],
  ["delete_post", "cancel a queued post"],
];

const FEATURE_CARDS = [
  { icon: "🗓️", title: "Run a content routine", body: `"Weekdays at 6am" or similar: a bot drafts and schedules posts across every connected platform without you opening Posthive.` },
  { icon: "🔎", title: "Stay aware of the queue", body: "The bot checks what's already scheduled before adding more, so it doesn't duplicate or collide with what you planned yourself." },
  { icon: "⚡", title: "React to events", body: "Point a GitHub-event or webhook-triggered bot at Posthive to turn a release or a milestone into a draft post the moment it happens." },
  { icon: "♻️", title: "Reuse what works", body: "Duplicate a post that performed well and reschedule it, or fill a saved Posthive template instead of writing from scratch each time." },
];

function Section({ eyebrow, title, children }: { eyebrow: string; title: string; children: React.ReactNode }) {
  return (
    <section style={{ paddingTop: 56 }}>
      <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: 44 }}>
        <p style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: ".1em", textTransform: "uppercase", color: T.accentLit, marginBottom: 10 }}>
          {eyebrow}
        </p>
        <h2 style={{ fontSize: 26, fontWeight: 800, color: T.text, letterSpacing: "-0.01em", marginBottom: 24 }}>
          {title}
        </h2>
        {children}
      </div>
    </section>
  );
}

function Code({ children }: { children: string }) {
  return (
    <pre style={{
      fontFamily: "monospace", fontSize: 13, color: T.text, whiteSpace: "pre-wrap",
      background: T.bg, border: `1px solid ${T.border}`, borderRadius: 10,
      padding: "14px 16px", margin: "12px 0 4px", overflowX: "auto", lineHeight: 1.6,
    }}>
      {children}
    </pre>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", gap: 18, position: "relative" }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", flexShrink: 0 }}>
        <div style={{
          width: 32, height: 32, borderRadius: "50%",
          background: `linear-gradient(135deg, ${T.accent}, ${T.accentLit})`, color: "#fff",
          fontSize: 14, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center",
          boxShadow: `0 0 0 4px ${T.bg}`,
        }}>
          {n}
        </div>
        {n < 5 && <div style={{ width: 2, flex: 1, background: T.border, marginTop: 4 }} />}
      </div>
      <div style={{ paddingBottom: 32, flex: 1 }}>
        <p style={{ fontSize: 15, fontWeight: 700, color: T.text, marginBottom: 6 }}>{title}</p>
        <div style={{ fontSize: 14, color: T.muted, lineHeight: 1.7 }}>{children}</div>
      </div>
    </div>
  );
}

function FeatureCard({ icon, title, body }: { icon: string; title: string; body: string }) {
  return (
    <div style={{
      background: T.surface2, border: `1px solid ${T.border}`, borderRadius: 14, padding: "20px 22px",
    }}>
      <div style={{
        width: 36, height: 36, borderRadius: 10, background: "rgba(91,99,211,.14)",
        display: "flex", alignItems: "center", justifyContent: "center", fontSize: 17, marginBottom: 14,
      }}>
        {icon}
      </div>
      <p style={{ fontSize: 14.5, fontWeight: 700, color: T.text, marginBottom: 6 }}>{title}</p>
      <p style={{ fontSize: 13.5, color: T.muted, lineHeight: 1.65, margin: 0 }}>{body}</p>
    </div>
  );
}

function ToolList({ label, color, items }: { label: string; color: string; items: string[][] }) {
  return (
    <div style={{ background: T.surface2, border: `1px solid ${T.border}`, borderLeft: `3px solid ${color}`, borderRadius: "0 14px 14px 0", padding: "20px 22px" }}>
      <p style={{ fontSize: 11.5, fontWeight: 700, color, marginBottom: 14, textTransform: "uppercase", letterSpacing: ".06em" }}>{label}</p>
      {items.map(([tool, desc]) => (
        <div key={tool} style={{ marginBottom: 10 }}>
          <code style={{ color: T.text, fontFamily: "monospace", fontSize: 12.5, display: "block" }}>{tool}</code>
          <span style={{ fontSize: 13, color: T.muted }}>{desc}</span>
        </div>
      ))}
    </div>
  );
}

function Faq({ q, children }: { q: string; children: React.ReactNode }) {
  return (
    <div style={{ background: T.surface2, border: `1px solid ${T.border}`, borderRadius: 12, padding: "18px 20px", marginBottom: 12 }}>
      <p style={{ fontSize: 14.5, fontWeight: 700, color: T.text, marginBottom: 6 }}>{q}</p>
      <p style={{ fontSize: 13.5, color: T.muted, lineHeight: 1.65, margin: 0 }}>{children}</p>
    </div>
  );
}

function ConnectionVisual() {
  return (
    <div style={{
      background: `linear-gradient(180deg, ${T.surface2}, ${T.surface})`,
      border: `1px solid ${T.border}`, borderRadius: 20, padding: "32px 28px",
      display: "flex", flexDirection: "column", alignItems: "center", gap: 20,
      boxShadow: "0 20px 60px -20px rgba(91,99,211,.25)",
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
          <img src="/posthivemain.png" alt="Posthive" width={48} height={48} style={{ borderRadius: 12 }} />
          <span style={{ fontSize: 11.5, color: T.muted }}>Posthive</span>
        </div>
        <div style={{ position: "relative", width: 56, height: 2 }}>
          <div style={{ position: "absolute", inset: 0, background: `linear-gradient(90deg, ${T.accent}, ${T.ok})`, borderRadius: 2 }} />
          <div style={{
            position: "absolute", top: -3, left: "50%", width: 8, height: 8, borderRadius: "50%",
            background: T.ok, boxShadow: `0 0 10px 2px ${T.ok}`,
          }} />
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
          <img
            src="https://www.google.com/s2/favicons?domain=rakazo.com&sz=64"
            alt="Rakazo"
            width={48}
            height={48}
            style={{ borderRadius: 12, background: T.surface, border: `1px solid ${T.border}`, objectFit: "contain" }}
          />
          <span style={{ fontSize: 11.5, color: T.muted }}>Rakazo</span>
        </div>
      </div>

      <div style={{ width: "100%", background: T.bg, border: `1px solid ${T.border}`, borderRadius: 12, overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 12px", borderBottom: `1px solid ${T.border}` }}>
          <span style={{ fontSize: 10.5, color: "#555", fontFamily: "monospace" }}>weekdays 9:00am</span>
          <span style={{ fontSize: 10, color: T.ok, fontFamily: "monospace" }}>● connected</span>
        </div>
        <div style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
          {["Bluesky draft queued", "LinkedIn draft queued", "Threads draft queued"].map((line) => (
            <div key={line} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: T.muted }}>
              <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#f5b544", flexShrink: 0 }} />
              {line}
            </div>
          ))}
        </div>
      </div>
      <p style={{ fontSize: 11.5, color: "#555", textAlign: "center", margin: 0 }}>
        Every draft waits for your review before it goes out.
      </p>
    </div>
  );
}

export default function ConnectRakazoPage() {
  return (
    <div style={{ background: T.bg, minHeight: "100vh", position: "relative", overflow: "hidden" }}>
      <div style={{
        position: "absolute", top: -200, left: "50%", transform: "translateX(-50%)",
        width: 900, height: 500, background: `radial-gradient(ellipse at center, rgba(91,99,211,.16), transparent 70%)`,
        pointerEvents: "none",
      }} />

      <div style={{ position: "relative" }}>
        <MarketingNavBar />

        <main style={{ maxWidth: 1040, margin: "0 auto", padding: "72px 24px 0" }}>
          <div style={{ display: "grid", gridTemplateColumns: "1.1fr 0.9fr", gap: 56, alignItems: "center", paddingBottom: 48 }}>
            <div>
              <p style={{ fontSize: 12.5, fontWeight: 700, letterSpacing: ".08em", textTransform: "uppercase", color: T.accentLit, marginBottom: 14 }}>
                Rakazo + Posthive
              </p>
              <h1 style={{ fontSize: 44, fontWeight: 800, color: T.text, letterSpacing: "-0.025em", lineHeight: 1.08, marginBottom: 20 }}>
                Schedule social posts with Rakazo
              </h1>
              <p style={{ fontSize: 16.5, color: T.muted, lineHeight: 1.7, marginBottom: 14, maxWidth: 480 }}>
                Give a <a href="https://rakazo.com" target="_blank" rel="noopener noreferrer" style={{ color: T.accentLit }}>Rakazo</a> bot
                the ability to draft and schedule posts across {PLATFORM_COUNT} platforms through Posthive, on a schedule, a
                GitHub event, or whatever else triggers that bot, all as drafts, reviewed before anything goes live.
              </p>
              <p style={{ fontSize: 12, color: "#555", lineHeight: 1.6, marginBottom: 30, maxWidth: 480 }}>
                Rakazo is made by Inbox Zero Inc. This page is written by Posthive and isn&apos;t endorsed by Rakazo.
              </p>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                <Link href="/register" style={{
                  display: "inline-block", fontSize: 14, fontWeight: 700, padding: "12px 22px",
                  borderRadius: 9, background: "#ffffff", color: "#0a0a0a", textDecoration: "none",
                }}>
                  Start your 14-day free trial
                </Link>
                <a href="https://rakazo.com/integrations/" target="_blank" rel="noopener noreferrer" style={{
                  display: "inline-block", fontSize: 14, fontWeight: 700, padding: "12px 22px",
                  borderRadius: 9, background: "transparent", border: `1px solid ${T.border}`, color: T.text, textDecoration: "none",
                }}>
                  Browse Rakazo integrations
                </a>
              </div>
            </div>

            <ConnectionVisual />
          </div>

          <Section eyebrow="Setup" title="How do I connect Posthive to Rakazo?">
            <Step n={1} title="Create a Posthive API key">
              Go to <Link href="/integrations" style={{ color: T.accentLit }}>Integrations → API Keys</Link> and
              create a key. This needs a Pro or Team plan.
            </Step>
            <Step n={2} title="Copy the MCP endpoint">
              Your key goes right in the URL:
              <Code>https://api.posthive.co/mcp/ph_your_api_key_here</Code>
            </Step>
            <Step n={3} title="Add it as an MCP connection in Rakazo">
              Rakazo connects to any MCP server, not just its listed integrations. Give the connection to the
              bot or routine that should post for you.
            </Step>
            <Step n={4} title="Brief the bot">
              Tell it what to do, or paste a brief like this one:
              <Code>{`Connect to my Posthive MCP server at https://api.posthive.co/mcp/ph_your_api_key_here.
Every weekday at 9am, draft 1 post about [topic] for [platforms] and leave it as a draft for me to review.`}</Code>
            </Step>
            <Step n={5} title="Review and approve">
              Everything the bot schedules shows up in Posthive as a draft. Review and approve it like any
              other post.
            </Step>
          </Section>

          <Section eyebrow="Reach" title={`${PLATFORM_COUNT} platforms`}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              {PLATFORMS.map((p) => (
                <span key={p} style={{
                  display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: T.text,
                  background: T.surface2, border: `1px solid ${T.border}`, borderRadius: 999, padding: "7px 14px",
                }}>
                  <PlatformIcon platform={p} size={16} />
                  {PLATFORM_LABEL[p]}
                </span>
              ))}
            </div>
          </Section>

          <Section eyebrow="Use cases" title="What can Rakazo do with Posthive?">
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              {FEATURE_CARDS.map((c) => <FeatureCard key={c.title} {...c} />)}
            </div>
          </Section>

          <Section eyebrow="Reference" title="What the connector can do">
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
              <ToolList label="Looks up" color={T.accentLit} items={LOOKS_UP} />
              <ToolList label="Takes action" color={T.ok} items={TAKES_ACTION} />
            </div>
          </Section>

          <Section eyebrow="FAQ" title="Questions">
            <Faq q="Will a bot ever publish without me reviewing it?">
              No. Every post an agent creates through Posthive&apos;s MCP server is saved as a draft by default
              and shows up in your review queue. Nothing goes live until you (or the bot, if you explicitly
              tell it to schedule directly) approve it.
            </Faq>
            <Faq q="Do I need a paid Posthive plan?">
              The MCP server requires a Pro or Team plan. The API key you create for it works the same way for
              any MCP-compatible client, not just Rakazo.
            </Faq>
            <Faq q="What is Rakazo?">
              An open-source (Apache-2.0), self-hostable app for running a team of AI bots that do recurring
              work. Each bot gets its own computer, connects to your apps, and keeps going on a schedule, a
              webhook, or an event it&apos;s watching.
            </Faq>
          </Section>

          <div style={{
            margin: "56px 0 80px", padding: "40px 36px", borderRadius: 20, textAlign: "center",
            background: `linear-gradient(135deg, rgba(91,99,211,.18), rgba(91,99,211,.04))`,
            border: `1px solid ${T.border}`,
          }}>
            <p style={{ fontSize: 20, fontWeight: 800, color: T.text, marginBottom: 10 }}>
              Free to start. Self-hostable. Open-source.
            </p>
            <p style={{ fontSize: 14, color: T.muted, marginBottom: 22 }}>
              Connect Posthive to Rakazo, or to any other MCP-compatible agent, in minutes.
            </p>
            <Link href="/register" style={{
              display: "inline-block", fontSize: 14.5, fontWeight: 700, padding: "13px 28px",
              borderRadius: 10, background: "#ffffff", color: "#0a0a0a", textDecoration: "none",
            }}>
              Start your 14-day free trial
            </Link>
          </div>
        </main>

        <LandingFooter />
      </div>
    </div>
  );
}
