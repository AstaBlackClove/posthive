import Link from "next/link";
import type { Metadata } from "next";
import { AgentSetupSection } from "../../components/AgentSetupSection";
import { MarketingNavBar } from "../../components/MarketingNavBar";
import { LandingFooter } from "../../components/LandingFooter";
import { MarketingStyles } from "../../components/MarketingStyles";
// From the plain module, not LandingNav. This page is a Server Component and
// a "use client" module would hand back a proxy instead of the array.
import { PLATFORMS_NAV } from "../../lib/platforms";
import { PlatformIcon } from "../../components/PlatformIcon";
import { AGENT_TOOLS, agentToolIcon } from "../../lib/agentTools";

const WEB_URL = process.env.NEXT_PUBLIC_WEB_URL ?? "https://posthive.co";
const PLATFORM_COUNT = PLATFORMS_NAV.length;

export const metadata: Metadata = {
  title: "Claude MCP Server for Social Media Scheduling | Posthive",
  description: `Give Claude, Cursor or ChatGPT an MCP tool to draft and schedule posts across ${PLATFORM_COUNT} platforms. Nothing publishes without your approval. Free to install.`,
  keywords: ["MCP social media", "Claude MCP social scheduler", "AI agent social media posting", "posthive-mcp", "social media API agent", "Claude tool social media"],
  alternates: { canonical: `${WEB_URL}/agent` },
  openGraph: {
    title: "Claude MCP Server for Social Media Scheduling | Posthive",
    description: `Give Claude, Cursor or any AI agent an MCP tool to schedule posts across ${PLATFORM_COUNT} platforms. Draft-first, nothing goes live without your approval.`,
    url: `${WEB_URL}/agent`,
    images: [{ url: "/og/fordeveloperogimage.jpg", width: 1200, height: 630, alt: "Posthive Agent: MCP and CLI for social media" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Claude MCP Server for Social Media Scheduling | Posthive",
    description: "MCP server + CLI for Claude, Cursor, VS Code, ChatGPT and more. Draft-first, revocable API keys.",
    images: ["/og/fordeveloperogimage.jpg"],
  },
};

const softwareSchema = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Posthive Agent",
  applicationCategory: "DeveloperApplication",
  operatingSystem: "Any",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD", description: "Free to install, requires Posthive Pro/Team for MCP or a valid API key for CLI" },
  url: `${WEB_URL}/agent`,
  description: "Give any AI agent, from Claude and Cursor to OpenClaw or a custom pipeline, the ability to schedule social media posts across multiple platforms via MCP or CLI.",
};

// Rendered as the visible accordion AND as FAQPage structured data, so the copy
// and the schema can never drift apart.
const FAQ = [
  {
    q: "What is posthive-mcp?",
    a: "posthive-mcp is an MCP (Model Context Protocol) server you run with npx. It gives Claude Desktop, Cursor, Windsurf, and any MCP-compatible client tools to list accounts, create posts, and manage your Posthive queue.",
  },
  {
    q: "What is posthive-cli and how is it different from the MCP server?",
    a: "posthive-cli is a shell command (posthive) that mirrors the same API. It's built for agents that run shell commands rather than speak MCP directly: OpenClaw, Claude Code skills, and custom automation pipelines. Every command outputs structured JSON.",
  },
  {
    q: "Will an AI agent publish posts without my approval?",
    a: "No. Every post created by an agent is saved as a draft by default and appears in Posthive's review queue. Nothing publishes unless a human approves it, or the agent is explicitly told to schedule directly with a future timestamp.",
  },
  {
    q: "Do I need a paid plan to use the agent tools?",
    a: "The MCP server requires a Pro or Team plan. The CLI works with any valid API key, which is also available on Pro and Team.",
  },
  {
    q: "Which agents can connect?",
    a: `Anything that speaks MCP or can run a shell command. ${AGENT_TOOLS.map((t) => t.name).join(", ")} are all known to work, alongside any custom pipeline that can make an HTTP request.`,
  },
];

const faqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ.map((f) => ({
    "@type": "Question",
    name: f.q,
    acceptedAnswer: { "@type": "Answer", text: f.a },
  })),
};

const MCP_TOOLS = [
  ["list_accounts", "connected accounts and their IDs"],
  ["create_post", "draft, or schedule with a timestamp"],
  ["approve_draft", "promote a draft to scheduled"],
  ["update_post", "edit content, timing or targets"],
  ["duplicate_post", "clone an existing post"],
  ["delete_post", "remove from the queue"],
  ["list_scheduled_posts", "read the upcoming queue"],
  ["get_post", "fetch one post and its status"],
  ["list_templates", "saved post templates"],
  ["create_from_template", "new post from a template"],
];

const SAFETY = [
  {
    title: "Drafts, not publishes",
    desc: "Every post an agent creates lands as a draft in your review queue. Nothing goes live until you approve it.",
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
        <path d="M4 6h16v12H4z" stroke="#8b91e8" strokeWidth="1.5" />
        <path d="M4 10h16" stroke="#8b91e8" strokeWidth="1.5" />
        <circle cx="8" cy="14" r="1" fill="#8b91e8" />
      </svg>
    ),
  },
  {
    title: "Explicit scheduling only",
    desc: "An agent skips the draft step only by passing a future timestamp and being told to schedule directly. Never by default.",
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="12" r="8" stroke="#8b91e8" strokeWidth="1.5" />
        <path d="M12 8v4.5l3 1.8" stroke="#8b91e8" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    title: "Scoped, revocable keys",
    desc: "Agents authenticate with a ph_ API key, never your login. Rotate or revoke it from Settings at any time.",
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
        <rect x="4" y="9" width="16" height="12" rx="2" stroke="#8b91e8" strokeWidth="1.5" />
        <path d="M8 9V6a4 4 0 018 0v3" stroke="#8b91e8" strokeWidth="1.5" />
      </svg>
    ),
  },
];

const STATS = [
  { n: String(PLATFORM_COUNT), label: "Platforms" },
  { n: String(MCP_TOOLS.length), label: "Tools & commands" },
  { n: "2", label: "Install paths" },
  { n: "100%", label: "Draft-first" },
];

function Panel({ label, dots, children }: { label: string; dots?: boolean; children: React.ReactNode }) {
  return (
    <div className="ag-panel">
      <div className="ag-panel-bar">
        {dots && (
          <span style={{ display: "inline-flex", gap: 6, marginRight: 4 }}>
            {[0, 1, 2].map((i) => (
              <span key={i} style={{ width: 9, height: 9, borderRadius: "50%", background: "#2e2e36", display: "block" }} />
            ))}
          </span>
        )}
        <span className="mono" style={{ fontSize: 12, color: "#888" }}>{label}</span>
      </div>
      <pre className="ag-panel-body mono">{children}</pre>
    </div>
  );
}

export default function AgentPage() {
  return (
    <div
      className="mkt"
      style={{
        background: "#0a0a0a",
        minHeight: "100vh",
        color: "#ededed",
        fontFamily: "var(--font-figtree), system-ui, sans-serif",
      }}
    >
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(softwareSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }} />

      <style>{`
        /* Shares the landing page's vocabulary so the two read as one site.
           Duplicated rather than imported for now. */
        @keyframes ag-fadeUp { from { opacity: 0; transform: translateY(22px); } to { opacity: 1; transform: translateY(0); } }
        .ag-a1 { animation: ag-fadeUp .6s cubic-bezier(.22,1,.36,1) both; }
        .ag-a2 { animation: ag-fadeUp .6s cubic-bezier(.22,1,.36,1) .1s both; }
        .ag-a3 { animation: ag-fadeUp .6s cubic-bezier(.22,1,.36,1) .2s both; }
        .ag-a4 { animation: ag-fadeUp .6s cubic-bezier(.22,1,.36,1) .3s both; }




        .ag-wrap { max-width: 1200px; margin: 0 auto; padding: 0 clamp(20px,5vw,72px); }
        /* Longhand so this never competes with .ag-wrap's own left/right padding
   (equal specificity, later in source -- a shorthand here would win and
   zero the side padding on every section that carries both classes). */
        .ag-section { padding-top: clamp(64px,8vw,104px); padding-bottom: clamp(64px,8vw,104px); }

        .ag-h1 {
          font-family: var(--font-caprasimo), system-ui, sans-serif; font-weight: 400;
          font-size: clamp(40px,5.2vw,68px); line-height: 1.04; letter-spacing: -0.02em; margin: 0;
        }
        .ag-h2 {
          font-family: var(--font-caprasimo), system-ui, sans-serif; font-weight: 400;
          font-size: clamp(28px,3.4vw,42px); line-height: 1.1; letter-spacing: -0.02em; margin: 14px 0 18px;
        }
        .ag-lede { font-size: 17px; line-height: 1.6; color: #888; margin: 0; max-width: 58ch; }

        .ag-hero { display: grid; grid-template-columns: 1.02fr 1fr; gap: 64px; align-items: center; }
        .ag-split { display: grid; grid-template-columns: 1fr 1.1fr; gap: 56px; align-items: center; }
        .ag-split-r { display: grid; grid-template-columns: 1.1fr 1fr; gap: 56px; align-items: center; }
        .ag-stat-grid { display: grid; grid-template-columns: repeat(4,1fr); gap: 1px; background: #1e1e1e; border: 1px solid #1e1e1e; border-radius: 18px; overflow: hidden; }
        .ag-stat { background: #0e0e12; padding: 30px 26px; }
        .ag-safety-grid { display: grid; grid-template-columns: repeat(3,1fr); gap: 18px; }
        .ag-tool-grid { display: grid; grid-template-columns: repeat(2,1fr); gap: 1px; background: #1a1a1a; border: 1px solid #1e1e1e; border-radius: 16px; overflow: hidden; }
        .ag-tool-row { background: #0e0e12; padding: 15px 18px; display: flex; gap: 12px; align-items: baseline; }
        .ag-agents { display: grid; grid-template-columns: repeat(5,1fr); gap: 1px; background: #1a1a1a; border: 1px solid #1e1e1e; border-radius: 16px; overflow: hidden; }
        .ag-agent {
          background: #0e0e12; padding: 20px 8px; display: flex; flex-direction: column;
          align-items: center; justify-content: center; gap: 9px; transition: background .16s;
        }
        .ag-agent:hover { background: #17171f; }
        /* The API tile closes the grid, so never strand it in a half-empty row. */
        .ag-agents > :last-child { grid-column: 1 / -1; }
        .ag-agent-name { font-size: 12.5px; color: #888; }

        /* AgentSetupSection ships no CSS of its own and relies on these two. */
        .agent-setup-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 56px; align-items: start; }
        .agent-connector-grid { display: grid; grid-template-columns: repeat(4,1fr); gap: 10px; margin-bottom: 28px; }

        .ag-card { background: #111111; border: 1px solid #1e1e1e; border-radius: 16px; padding: 26px; transition: border-color .2s; }
        .ag-card:hover { border-color: #2a2a2a; }

        .ag-panel { background: #0e0e12; border: 1px solid #1e1e1e; border-radius: 14px; overflow: hidden; }
        .ag-panel-bar { display: flex; align-items: center; gap: 8px; padding: 11px 16px; border-bottom: 1px solid #1a1a1a; }
        .ag-panel-body { margin: 0; padding: 20px; font-size: 13px; line-height: 1.7; color: #b9b9c4; overflow-x: auto; }

        .ag-faq { border-top: 1px solid #1e1e1e; }
        .ag-faq details { border-bottom: 1px solid #1e1e1e; }
        .ag-faq summary {
          cursor: pointer; list-style: none; padding: 22px 0;
          display: flex; justify-content: space-between; align-items: center; gap: 24px;
          font-size: 16.5px; font-weight: 600; color: #ededed;
        }
        .ag-faq summary::-webkit-details-marker { display: none; }
        .ag-faq summary:hover { color: #8b91e8; }
        .ag-faq summary span { color: #5b63d3; font-size: 22px; line-height: 1; flex-shrink: 0; transition: transform .2s; }
        .ag-faq details[open] summary span { transform: rotate(45deg); }
        .ag-faq p { margin: 0 0 22px; font-size: 15px; line-height: 1.7; color: #888; max-width: 72ch; }

        .ag-chip {
          display: inline-flex; align-items: center; gap: 8px; font-size: 12.5px; color: #9a9a9a;
          background: #111; border: 1px solid #242424; border-radius: 30px; padding: 6px 14px;
        }

        @media (max-width: 960px) {
          .ag-hero, .ag-split, .ag-split-r, .agent-setup-grid { grid-template-columns: 1fr !important; gap: 40px !important; }
          .ag-safety-grid { grid-template-columns: 1fr !important; }
          .ag-stat-grid { grid-template-columns: repeat(2,1fr) !important; }
          .ag-agents { grid-template-columns: repeat(4,1fr) !important; }
          .ag-split-r > .ag-panel { order: 2; }
        }
        @media (max-width: 600px) {
          .ag-tool-grid { grid-template-columns: 1fr !important; }
          .ag-agents { grid-template-columns: repeat(3,1fr) !important; }
        }
      `}</style>

      <MarketingStyles />
      <MarketingNavBar />

      {/* ── HERO ── */}
      <section className="ag-wrap" style={{ padding: "clamp(48px,6vw,84px) clamp(20px,5vw,72px) clamp(56px,7vw,92px)" }}>
        <div className="ag-hero">
          <div>
            <div className="ag-a1 section-label">MCP + CLI</div>
            <h1 className="ag-a2 ag-h1" style={{ marginTop: 16 }}>
              Let your AI agent<br />run your socials.
            </h1>
            <p className="ag-a3 ag-lede" style={{ marginTop: 24 }}>
              Claude, Cursor, ChatGPT or any agent that calls a tool or runs a shell command can
              schedule posts across {PLATFORM_COUNT} platforms. You approve everything before it goes live.
            </p>
            <div className="ag-a4" style={{ display: "flex", gap: 12, marginTop: 32, flexWrap: "wrap" }}>
              <Link href="#setup" className="ph-btn-primary">Set up Posthive MCP</Link>
              <Link href="/docs#api-authentication" className="ph-btn-secondary">Use the API</Link>
            </div>
            <div className="ag-a4" style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 26 }}>
              <span style={{ width: 7, height: 7, borderRadius: "50%", background: "#4ade80", display: "block" }} />
              <span style={{ fontSize: 13.5, color: "#888" }}>Draft-first. Nothing publishes without you</span>
            </div>
          </div>

          {/* Claude Code conversation */}
          <div className="ag-a3 ag-panel">
            <div className="ag-panel-bar">
              <span style={{ display: "inline-flex", gap: 6, marginRight: 4 }}>
                {[0, 1, 2].map((i) => (
                  <span key={i} style={{ width: 9, height: 9, borderRadius: "50%", background: "#2e2e36", display: "block" }} />
                ))}
              </span>
              <span className="mono" style={{ fontSize: 12, color: "#888" }}>Claude Code</span>
            </div>
            <div style={{ padding: "20px 20px 22px", display: "flex", flexDirection: "column", gap: 16 }}>
              <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                <div style={{ width: 24, height: 24, borderRadius: 7, background: "#1e1e24", display: "grid", placeItems: "center", fontSize: 11, color: "#888", flexShrink: 0 }}>G</div>
                <div style={{ fontSize: 14, lineHeight: 1.5, paddingTop: 2 }}>
                  Schedule a post about our launch for tomorrow at 9am.
                </div>
              </div>

              <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                <div style={{ width: 24, height: 24, borderRadius: 7, background: "#1e2140", display: "grid", placeItems: "center", flexShrink: 0 }}>
                  <svg width="12" height="12" viewBox="0 0 20 20" fill="none">
                    <path d="M10 1.5l7.5 4.25v8.5L10 18.5 2.5 14.25v-8.5L10 1.5z" stroke="#8b91e8" strokeWidth="1.4" />
                  </svg>
                </div>
                <div style={{ fontSize: 14, lineHeight: 1.5, color: "#c9c9d2" }}>
                  Draft created for tomorrow, 9:00 AM. Review before it goes live.
                </div>
              </div>

              <div style={{ marginLeft: 36, border: "1px solid #1e1e1e", borderRadius: 12, padding: 14, background: "#0a0a0e" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                  <span className="mono" style={{ fontSize: 10.5, letterSpacing: ".1em", color: "#888" }}>SCHEDULED · 09:00</span>
                  <span className="mono" style={{ fontSize: 10, padding: "3px 9px", border: "1px solid #5b63d3", color: "#8b91e8", borderRadius: 6 }}>DRAFT</span>
                </div>
                <p style={{ fontSize: 13, lineHeight: 1.55, color: "#9a9aa4", margin: "0 0 12px" }}>
                  Shipped v2.0 today: drag-to-reschedule calendar, per-platform overrides, and
                  first comment on every platform.
                </p>
                <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                  {["bluesky", "threads", "linkedin", "mastodon"].map((p) => (
                    <PlatformIcon key={p} platform={p} size={16} />
                  ))}
                  <span style={{ fontSize: 11.5, color: "#888", marginLeft: 4 }}>4 accounts</span>
                  <span style={{ marginLeft: "auto", fontSize: 11.5, color: "#8b91e8" }}>approve →</span>
                </div>
              </div>

              <div className="mono" style={{ display: "flex", alignItems: "center", gap: 8, marginLeft: 36, fontSize: 11, color: "#888" }}>
                <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#5b63d3", display: "block" }} />
                posthive.create_post · 128 tokens
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── STATS ── */}
      <section className="ag-wrap" style={{ paddingBottom: "clamp(40px,5vw,64px)" }}>
        <div className="ag-stat-grid">
          {STATS.map((s) => (
            <div key={s.label} className="ag-stat">
              <div style={{ fontSize: 42, lineHeight: 1, fontWeight: 700, letterSpacing: "-0.03em" }}>{s.n}</div>
              <div className="mono" style={{ fontSize: 11, letterSpacing: ".1em", textTransform: "uppercase", color: "#888", marginTop: 12 }}>
                {s.label}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── AGENTS ── */}
      <section className="ag-wrap ag-section" style={{ paddingTop: 0 }}>
        <div style={{ textAlign: "center", marginBottom: 28 }}>
          <div className="section-label">WORKS WITH</div>
          <h2 className="ag-h2">The agents you already use.</h2>
          <p className="ag-lede" style={{ margin: "0 auto" }}>
            They call Posthive over MCP or the REST API. There is no bespoke integration per tool,
            so anything that speaks either one works on day one.
          </p>
        </div>
        <div className="ag-agents">
          {AGENT_TOOLS.map((t) => (
            <span key={t.domain} className="ag-agent">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={agentToolIcon(t)} alt="" width={22} height={22} loading="lazy" style={{ borderRadius: 5 }} />
              <span className="ag-agent-name">{t.name}</span>
            </span>
          ))}
          <Link href="/docs" className="ag-agent" style={{ textDecoration: "none" }}>
            <span style={{ fontSize: 15, color: "#5b63d3", fontWeight: 600 }}>API</span>
            <span className="ag-agent-name">Anything else</span>
          </Link>
        </div>
      </section>

      {/* ── SETUP ── */}
      <section id="setup" className="ag-wrap ag-section" style={{ paddingTop: 0 }}>
        <div className="section-label">SETUP</div>
        <h2 className="ag-h2">Connect in three steps.</h2>
        <p className="ag-lede" style={{ marginBottom: 48 }}>
          One click for the hosted apps that ship an MCP UI: Claude, ChatGPT, Cursor, Windsurf,
          Codex and VS Code. A config file or a shell command for everything else.
        </p>
        <AgentSetupSection />
      </section>

      {/* ── MCP CONFIG ── */}
      <section className="ag-wrap ag-section" style={{ paddingTop: 0 }}>
        <div className="ag-split">
          <div>
            <div className="section-label">CLAUDE DESKTOP · CURSOR · WINDSURF</div>
            <h2 className="ag-h2">One config block, full access.</h2>
            <p className="ag-lede" style={{ marginBottom: 24 }}>
              Drop <code className="mono" style={{ color: "#8b91e8", fontSize: 14 }}>posthive-mcp</code> into
              any MCP client config and your agent has the whole toolset. No server to run, npx handles it.
            </p>
            <div className="ag-tool-grid">
              {MCP_TOOLS.map(([cmd, desc]) => (
                <div key={cmd} className="ag-tool-row">
                  <code className="mono" style={{ fontSize: 12.5, color: "#c9c9d2", whiteSpace: "nowrap" }}>{cmd}</code>
                  <span style={{ fontSize: 12.5, color: "#888" }}>{desc}</span>
                </div>
              ))}
            </div>
          </div>
          <Panel label="claude_desktop_config.json">
            <span style={{ color: "#888" }}>{"{"}</span>{"\n"}
            {"  "}<span style={{ color: "#8b91e8" }}>&quot;mcpServers&quot;</span>{": {"}{"\n"}
            {"    "}<span style={{ color: "#8b91e8" }}>&quot;posthive&quot;</span>{": {"}{"\n"}
            {"      "}<span style={{ color: "#8b91e8" }}>&quot;command&quot;</span>{": "}<span style={{ color: "#4ade80" }}>&quot;npx&quot;</span>{","}{"\n"}
            {"      "}<span style={{ color: "#8b91e8" }}>&quot;args&quot;</span>{": ["}<span style={{ color: "#4ade80" }}>&quot;posthive-mcp&quot;</span>{"],"}{"\n"}
            {"      "}<span style={{ color: "#8b91e8" }}>&quot;env&quot;</span>{": {"}{"\n"}
            {"        "}<span style={{ color: "#8b91e8" }}>&quot;POSTHIVE_API_KEY&quot;</span>{": "}<span style={{ color: "#4ade80" }}>&quot;ph_yourkey&quot;</span>{","}{"\n"}
            {"        "}<span style={{ color: "#8b91e8" }}>&quot;POSTHIVE_API_URL&quot;</span>{": "}<span style={{ color: "#4ade80" }}>&quot;https://api.posthive.co&quot;</span>{"\n"}
            {"      }"}{"\n"}
            {"    }"}{"\n"}
            {"  }"}{"\n"}
            <span style={{ color: "#888" }}>{"}"}</span>
          </Panel>
        </div>
      </section>

      {/* ── CLI ── */}
      <section className="ag-wrap ag-section" style={{ paddingTop: 0 }}>
        <div className="ag-split-r">
          <Panel label="terminal" dots>
            <span style={{ color: "#888" }}>$</span>{" export POSTHIVE_API_KEY=ph_yourkey\n\n"}
            <span style={{ color: "#888" }}>$</span>{" npx posthive-cli accounts:list\n\n"}
            <span style={{ color: "#888" }}>$</span>{" npx posthive-cli posts:create \\\n"}
            {"    --content "}<span style={{ color: "#4ade80" }}>&quot;Shipped v2.0 today&quot;</span>{" \\\n"}
            {"    --accounts acc_bluesky,acc_threads \\\n"}
            {"    --first-comment "}<span style={{ color: "#4ade80" }}>&quot;Changelog: example.com&quot;</span>{"\n\n"}
            <span style={{ color: "#888" }}>{"# → saved as a DRAFT, review it in Posthive\n"}</span>
            <span style={{ color: "#888" }}>$</span>{" npx posthive-cli posts:list --status draft"}
          </Panel>
          <div>
            <div className="section-label">OPENCLAW · CLAUDE CODE · SHELL AGENTS</div>
            <h2 className="ag-h2">A CLI any agent can run.</h2>
            <p className="ag-lede" style={{ marginBottom: 18 }}>
              <code className="mono" style={{ color: "#8b91e8", fontSize: 14 }}>posthive-cli</code> mirrors
              the same API as a plain shell command, and every output is structured JSON, built for
              agents that run shell tools rather than speak MCP.
            </p>
            <p className="ag-lede" style={{ marginBottom: 24 }}>
              It ships with a bundled skill file, so agents that support Claude Code-style skills
              discover the full command set and platform limits on their own.
            </p>
            <div className="ag-panel">
              <div className="ag-panel-bar"><span className="mono" style={{ fontSize: 12, color: "#888" }}>install</span></div>
              <pre className="ag-panel-body mono" style={{ color: "#8b91e8", fontSize: 12.5 }}>
                {"npx posthive-cli\nnpm i -g posthive-cli\nnpx skills add AstaBlackClove/posthive"}
              </pre>
            </div>
          </div>
        </div>
      </section>

      {/* ── SKILL.md ── */}
      <section className="ag-wrap ag-section" style={{ paddingTop: 0 }}>
        <div className="ag-split">
          <div>
            <div className="section-label">SELF-DOCUMENTING</div>
            <h2 className="ag-h2">Agents learn it by reading it.</h2>
            <p className="ag-lede" style={{ marginBottom: 18 }}>
              No prompt engineering. The bundled <code className="mono" style={{ color: "#8b91e8", fontSize: 14 }}>SKILL.md</code> describes
              every command, the required flags, the platform quirks (Instagram needs media, X drops
              links, LinkedIn rewards a link in the first comment) and the draft-first workflow.
            </p>
            <p style={{ fontSize: 15, lineHeight: 1.7, color: "#888", margin: 0, maxWidth: "52ch" }}>
              So a prompt like{" "}
              <span style={{ color: "#ededed" }}>
                &ldquo;schedule a LinkedIn post about our launch for tomorrow 9am, link in the first comment&rdquo;
              </span>{" "}
              resolves to the right calls without you spelling them out.
            </p>
          </div>
          <Panel label="SKILL.md">
            <span style={{ color: "#888" }}>---</span>{"\n"}
            <span style={{ color: "#8b91e8" }}>name</span>{": posthive\n"}
            <span style={{ color: "#8b91e8" }}>description</span>{": Schedule social posts across platforms\n"}
            <span style={{ color: "#888" }}>---</span>{"\n\n"}
            <span style={{ color: "#5b63d3" }}># Workflow</span>{"\n"}
            {"1. accounts:list - get valid account IDs\n"}
            {"2. posts:create - saved as DRAFT by default\n"}
            {"3. posts:approve - promote a draft to scheduled\n\n"}
            {"Ships inside "}<span style={{ color: "#4ade80" }}>posthive-cli</span>{". Works with Claude Code,\nOpenClaw, and any agent that runs shell commands."}
          </Panel>
        </div>
      </section>

      {/* ── SAFETY ── */}
      <section className="ag-wrap ag-section" style={{ paddingTop: 0 }}>
        <div style={{ marginBottom: 32 }}>
          <div className="section-label">SAFETY BY DEFAULT</div>
          <h2 className="ag-h2">Nothing goes live without your approval.</h2>
        </div>
        <div className="ag-safety-grid">
          {SAFETY.map((s) => (
            <div key={s.title} className="ag-card">
              {s.icon}
              <h3 style={{ fontSize: 17, fontWeight: 600, margin: "14px 0 9px" }}>{s.title}</h3>
              <p style={{ fontSize: 14.5, lineHeight: 1.6, color: "#888", margin: 0 }}>{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── FAQ ── */}
      <section className="ag-wrap ag-section" style={{ paddingTop: 0 }}>
        <div style={{ marginBottom: 28 }}>
          <div className="section-label">FAQ</div>
          <h2 className="ag-h2">Questions, answered.</h2>
        </div>
        <div className="ag-faq">
          {FAQ.map((f, i) => (
            <details key={f.q} {...(i === 0 ? { open: true } : {})}>
              <summary>
                {f.q}
                <span>+</span>
              </summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* ── FINAL CTA ── */}
      <section className="ag-wrap" style={{ paddingBottom: "clamp(72px,9vw,120px)" }}>
        <div className="ph-glow-panel" style={{ textAlign: "center" }}>
          <h2 className="ag-h2" style={{ marginTop: 0 }}>Wire up your agent in minutes.</h2>
          <p className="ag-lede" style={{ margin: "0 auto 28px" }}>
            Generate an API key, drop it into your MCP config or export it for the CLI, and your
            agent can draft across all {PLATFORM_COUNT} platforms.
          </p>
          <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
            <Link href="/register" className="ph-btn-primary">Start free trial</Link>
            <Link href="/docs#mcp-overview" className="ph-btn-secondary">Read the docs</Link>
          </div>
          <div style={{ display: "flex", gap: 7, justifyContent: "center", flexWrap: "wrap", marginTop: 32 }}>
            {PLATFORMS_NAV.map((p) => (
              <PlatformIcon key={p.platform} platform={p.platform} size={20} />
            ))}
          </div>
          <div style={{ display: "flex", gap: 18, justifyContent: "center", flexWrap: "wrap", marginTop: 22 }}>
            {["14-day trial", "No card required", "Self-host for free"].map((t) => (
              <span key={t} className="ag-chip">
                <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#4ade80", display: "block" }} />
                {t}
              </span>
            ))}
          </div>
        </div>
      </section>

      <LandingFooter />
    </div>
  );
}
