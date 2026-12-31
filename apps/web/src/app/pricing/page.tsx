"use client";

import Link from "next/link";
import { useState, useEffect } from "react";
import { NavBar, PLATFORMS_NAV } from "../../components/LandingNav";
import { PlatformIcon } from "../../components/PlatformIcon";
import { useAuth } from "../../context/AuthContext";
import { apiFetch } from "../../lib/api";

interface BillingStatus {
  plan: string;
  planStatus: string;
  planName: string;
  billingInterval: string;
}

// MCP clients and automation tools people use with the Posthive API/MCP (favicon domains)
const AI_TOOLS = [
  { name: "Claude", domain: "claude.ai" },
  { name: "ChatGPT", domain: "chatgpt.com" },
  { name: "Cursor", domain: "cursor.com" },
  { name: "Gemini", domain: "gemini.google.com" },
  { name: "Grok", domain: "grok.com" },
  { name: "OpenClaw", domain: "openclaw.ai" },
  { name: "Windsurf", domain: "windsurf.com" },
  { name: "n8n", domain: "n8n.io" },
];

// Features every paid plan shares — listed once below the cards instead of
// repeated in all three. Cards carry only what actually differs between plans.
const INCLUDED_IN_ALL = [
  "All 17 platforms",
  "Calendar & drag-reschedule",
  "First comment automation",
  "Reels, Stories & carousels",
  "Per-platform overrides",
  "Bulk CSV scheduling",
  "Post templates",
  "Repeat post scheduling",
  "Content Library + RSS auto-post",
  "Media Library",
  "Self-host anytime (AGPL-3.0)",
];

const PLANS = [
  {
    id: "creator",
    name: "Creator",
    desc: "For solo creators finding their rhythm.",
    inr: "₹550",
    usd: "$9",
    inrYearly: "₹5,500",
    usdYearly: "$90",
    popular: false,
    inherits: null,
    highlights: [
      { text: "5 connected accounts", included: true },
      { text: "400 posts / month", included: true },
      { text: "1 team member", included: true },
      { text: "4 images per carousel", included: true },
      { text: "1,000 library items · 1 GB media", included: true },
      { text: "X/Twitter posting", included: false },
      { text: "API access & MCP", included: false },
    ],
  },
  {
    id: "pro",
    name: "Pro",
    desc: "For creators who are serious about growth.",
    inr: "₹1,700",
    usd: "$29",
    inrYearly: "₹17,000",
    usdYearly: "$290",
    popular: true,
    inherits: "Creator",
    highlights: [
      { text: "15 connected accounts", included: true },
      { text: "Unlimited posts", included: true },
      { text: "2 team members", included: true },
      { text: "10 images per carousel", included: true },
      { text: "20,000 library items · 5 GB media", included: true },
      { text: "X/Twitter posting (100/mo)", included: true },
      { text: "API access & MCP", included: true, tools: AI_TOOLS },
      { text: "Webhook outbound", included: true },
    ],
  },
  {
    id: "team",
    name: "Team",
    desc: "For agencies and fast-moving teams.",
    inr: "₹2,600",
    usd: "$49",
    inrYearly: "₹26,000",
    usdYearly: "$490",
    popular: false,
    inherits: "Pro",
    highlights: [
      { text: "50 connected accounts", included: true },
      { text: "4 team members", included: true },
      { text: "100,000 library items · 10 GB media", included: true },
      { text: "Priority support", included: true },
    ],
  },
];

const COMPARISON = [
  { feature: "Connected accounts",      trial: "3",       creator: "5",        pro: "15",       team: "50" },
  { feature: "Posts per month",         trial: "30",      creator: "400",      pro: "Unlimited", team: "Unlimited" },
  { feature: "Team members",            trial: "1",       creator: "1",        pro: "2",        team: "4" },
  { feature: "All platforms",           trial: "✓",       creator: "✓",        pro: "✓",        team: "✓" },
  { feature: "Bulk CSV scheduling",     trial: "✓",       creator: "✓",        pro: "✓",        team: "✓" },
  { feature: "Post templates",          trial: "✓",       creator: "✓",        pro: "✓",        team: "✓" },
  { feature: "Repeat post scheduling", trial: "✓",       creator: "✓",        pro: "✓",        team: "✓" },
  { feature: "Calendar view",           trial: "✓",       creator: "✓",        pro: "✓",        team: "✓" },
  { feature: "First comment",           trial: "✓",       creator: "✓",        pro: "✓",        team: "✓" },
  { feature: "Images per carousel",     trial: "4",       creator: "4",        pro: "10",       team: "10" },
  { feature: "Reels & Stories",         trial: "✓",       creator: "✓",        pro: "✓",        team: "✓" },
  { feature: "Per-platform overrides",  trial: "✓",       creator: "✓",        pro: "✓",        team: "✓" },
  { feature: "Content Library + RSS",   trial: "—",       creator: "1,000 items",        pro: "20,000 items",        team: "100,000 items" },
  { feature: "Media Library",           trial: "500 MB, 50 assets", creator: "1 GB, 500 assets", pro: "5 GB, 5,000 assets", team: "10 GB, 20,000 assets" },
  { feature: "X/Twitter posting",       trial: "—",       creator: "—",        pro: "100/mo",   team: "100/mo" },
  { feature: "API access & MCP",        trial: "—",       creator: "—",        pro: "✓",        team: "✓" },
  { feature: "Webhook outbound",        trial: "—",       creator: "—",        pro: "✓",        team: "✓" },
];

const FAQ = [
  {
    q: "Is there a free trial?",
    a: "Yes. Every new account starts with a 14-day trial with access to 3 accounts and 30 posts.",
  },
  {
    q: "Can I switch plans at any time?",
    a: "Yes. Upgrade or downgrade whenever you like. Upgrades take effect immediately; downgrades apply at the end of the billing period.",
  },
  {
    q: "What platforms are supported?",
    a: "Bluesky, Threads, Instagram (Posts, Reels, Stories), LinkedIn, Mastodon, YouTube (Shorts & video), and Facebook Pages and more. All plans include all platforms.",
  },
  {
    q: "Can I self-host Posthive?",
    a: "Yes. Posthive is open-source (AGPL-3.0). You can run your own instance billing is disabled by default for self-hosted deployments.",
  },
  {
    q: "What is the API & MCP used for?",
    a: "The Posthive REST API and MCP server let you schedule posts programmatically from AI agents (Claude, Cursor), automation scripts, or custom integrations. Connect Claude.ai directly as a custom connector — no install needed. Available on Pro and Team plans.",
  },
  {
    q: "What payment methods are accepted?",
    a: "We use Dodo Payments. Cards, UPI (India), and other local payment methods are supported depending on your region.",
  },
];

const faqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ.map((item) => ({
    "@type": "Question",
    name: item.q,
    acceptedAnswer: { "@type": "Answer", text: item.a },
  })),
};

export default function PricingPage() {
  const { user } = useAuth();
  const ctaHref = user ? "/compose" : "/register";
  const navCtaLabel = user ? "Go to scheduler" : "Get started free";
  const [isIndia, setIsIndia] = useState(false);
  const [billingInterval, setBillingInterval] = useState<"monthly" | "yearly">("monthly");
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [billingStatus, setBillingStatus] = useState<BillingStatus | null>(null);

  useEffect(() => {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (tz === "Asia/Kolkata" || tz === "Asia/Calcutta") setIsIndia(true);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    if (!user) { setBillingStatus(null); return; }
    apiFetch<BillingStatus>("/billing/status").then(setBillingStatus).catch(() => {});
  }, [user]);

  return (
    <div className="mkt" style={{ background: "#0a0a0a", minHeight: "100vh", color: "#ededed", fontFamily: "var(--font-figtree), system-ui, sans-serif" }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }} />
      <NavBar user={!!user} ctaHref={ctaHref} navCtaLabel={navCtaLabel} />

      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "120px 24px 100px" }}>

        {/* Hero */}
        <div style={{ textAlign: "center", marginBottom: 64 }}>
          <a
            href="https://github.com/punkpeye/awesome-mcp-servers"
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: "inline-flex", alignItems: "center", gap: 8,
              background: "#111", border: "1px solid #242424",
              borderRadius: 30, padding: "6px 14px 6px 8px", fontSize: 12.5,
              color: "#9a9a9a", textDecoration: "none", marginBottom: 24,
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, background: "#1a1a1a", borderRadius: 20, padding: "3px 9px" }}>
              <svg width="11" height="11" viewBox="0 0 24 24" fill="#f0a500">
                <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
              </svg>
              <span style={{ color: "#f0a500", fontWeight: 600, fontSize: 11.5 }}>Featured</span>
            </span>
            in awesome-mcp-servers
          </a>
          <h1 style={{ fontSize: 52, fontWeight: 400, letterSpacing: "-0.02em", margin: "0 0 16px", lineHeight: 1.1 }}>
            Simple, transparent pricing
          </h1>
          <p style={{ fontSize: 18, color: "#666", margin: "0 0 32px", maxWidth: 560, marginLeft: "auto", marginRight: "auto" }}>
            Every plan includes all 17 platforms. No hidden fees, no per-seat nonsense,
            and you can self-host it for free at any time.
          </p>

          {/* Billing interval + currency toggles */}
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 10, alignItems: "center" }}>
            {true && <>
              <div style={{ display: "inline-flex", background: "#111", border: "1px solid #2a2a2a", borderRadius: 10, padding: 4, gap: 2 }}>
                {[{ label: "Monthly", val: "monthly" as const }, { label: "Yearly", val: "yearly" as const }].map(({ label, val }) => (
                  <button
                    key={label}
                    onClick={() => setBillingInterval(val)}
                    style={{
                      display: "inline-flex", alignItems: "center", gap: 6,
                      padding: "7px 20px", borderRadius: 7, fontSize: 13, fontWeight: 600, cursor: "pointer",
                      border: "none", transition: "all .15s",
                      background: billingInterval === val ? "#fff" : "transparent",
                      color: billingInterval === val ? "#0a0a0a" : "#666",
                    }}
                  >
                    {label}
                    {val === "yearly" && (
                      <span style={{
                        fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 999,
                        backgroundColor: "rgba(74,222,128,.15)",
                        color: "#4ade80",
                        whiteSpace: "nowrap" as const,
                      }}>
                        2 months free
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </>}
            <div style={{ display: "inline-flex", background: "#111", border: "1px solid #2a2a2a", borderRadius: 10, padding: 4, gap: 2 }}>
              {[{ label: "INR ₹", val: true }, { label: "USD $", val: false }].map(({ label, val }) => (
                <button
                  key={label}
                  onClick={() => setIsIndia(val)}
                  style={{
                    padding: "7px 20px", borderRadius: 7, fontSize: 13, fontWeight: 600, cursor: "pointer",
                    border: "none", transition: "all .15s",
                    background: isIndia === val ? "#fff" : "transparent",
                    color: isIndia === val ? "#0a0a0a" : "#666",
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Reassurance strip */}
          <div style={{ display: "flex", justifyContent: "center", flexWrap: "wrap", gap: "10px 22px", marginTop: 26 }}>
            {["14-day free trial", "No credit card to start", "Cancel anytime"].map((item) => (
              <span key={item} style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 13, color: "#777" }}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#4ade80" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 6L9 17l-5-5" />
                </svg>
                {item}
              </span>
            ))}
          </div>
        </div>

        {/* Plan cards */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 20, marginBottom: 80 }}
          className="pricing-grid">
          {PLANS.map((plan) => {
            const isCurrent =
              billingStatus?.planStatus === "active" &&
              billingStatus?.plan === plan.id &&
              billingStatus?.billingInterval === billingInterval;
            return (
            <div
              key={plan.id}
              style={{
                background: plan.popular ? "#0e0e1a" : "#111",
                border: isCurrent ? "1px solid #4ade80" : `1px solid ${plan.popular ? "#3730a3" : "#2a2a2a"}`,
                borderRadius: 16,
                padding: "32px 28px",
                position: "relative",
                display: "flex",
                flexDirection: "column",
              }}
            >
              {isCurrent ? (
                <div style={{
                  position: "absolute", top: -12, left: "50%", transform: "translateX(-50%)",
                  background: "#4ade80", color: "#0a0a0a", fontSize: 11, fontWeight: 700,
                  padding: "4px 14px", borderRadius: 20, letterSpacing: ".06em", textTransform: "uppercase",
                  whiteSpace: "nowrap",
                }}>
                  Current plan
                </div>
              ) : plan.popular && (
                <div style={{
                  position: "absolute", top: -12, left: "50%", transform: "translateX(-50%)",
                  background: "#5b63d3", color: "#fff", fontSize: 11, fontWeight: 700,
                  padding: "4px 14px", borderRadius: 20, letterSpacing: ".06em", textTransform: "uppercase",
                  whiteSpace: "nowrap",
                }}>
                  Most popular
                </div>
              )}

              <div style={{ marginBottom: 24 }}>
                <div style={{ fontSize: 18, fontWeight: 700, color: "#ededed", marginBottom: 6 }}>{plan.name}</div>
                <div style={{ fontSize: 13, color: "#666" }}>{plan.desc}</div>
              </div>

              <div style={{ marginBottom: 28 }}>
                <div>
                  <span style={{ fontSize: 44, fontWeight: 800, color: "#ededed", letterSpacing: "-0.03em" }}>
                    {billingInterval === "yearly"
                      ? isIndia ? plan.inrYearly : plan.usdYearly
                      : isIndia ? plan.inr : plan.usd}
                  </span>
                  <span style={{ fontSize: 14, color: "#555", marginLeft: 6 }}>
                    {billingInterval === "yearly" ? "/yr" : "/mo"} ·{" "}
                    {billingInterval === "yearly"
                      ? isIndia ? `≈ ${plan.usdYearly}` : `≈ ${plan.inrYearly}`
                      : isIndia ? `≈ ${plan.usd}` : `≈ ${plan.inr}`}
                  </span>
                </div>
                {billingInterval === "yearly" && (
                  <div style={{ marginTop: 4, fontSize: 12, fontWeight: 700, color: "#4ade80" }}>2 months free</div>
                )}
              </div>

              <Link
                href={isCurrent ? "/billing" : user ? "/billing" : "/register"}
                style={{
                  display: "block", textAlign: "center", padding: "11px 0", borderRadius: 10,
                  fontSize: 14, fontWeight: 700, textDecoration: "none", marginBottom: 28,
                  background: isCurrent ? "#1a2e22" : plan.popular ? "#5b63d3" : "#fff",
                  color: isCurrent ? "#4ade80" : plan.popular ? "#fff" : "#0a0a0a",
                  border: isCurrent ? "1px solid #2d5a3d" : "none",
                  transition: "opacity .15s",
                }}
              >
                {isCurrent ? "Current plan" : user ? "Manage plan" : "Get started"}
              </Link>

              {plan.inherits && (
                <div style={{ fontSize: 13, fontWeight: 700, color: "#ededed", marginBottom: 14 }}>
                  Everything in {plan.inherits}, plus:
                </div>
              )}

              <div style={{ display: "flex", flexDirection: "column", gap: 10, flex: 1 }}>
                {plan.highlights.map((f) => (
                  <div key={f.text}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <span style={{ fontSize: 14, color: f.included ? "#4ade80" : "#333", flexShrink: 0 }}>
                        {f.included ? "✓" : "—"}
                      </span>
                      <span style={{ fontSize: 13.5, color: f.included ? "#b4b4b4" : "#444" }}>{f.text}</span>
                    </div>
                    {"tools" in f && f.tools && (
                      <div style={{ display: "flex", alignItems: "center", marginTop: 8, marginLeft: 24 }}>
                        {f.tools.map((t, i) => (
                          <span
                            key={t.domain}
                            title={t.name}
                            style={{
                              width: 30, height: 30, borderRadius: "50%", background: "#1a1a1a",
                              border: "2px solid #111", display: "inline-flex", flexShrink: 0,
                              alignItems: "center", justifyContent: "center",
                              marginLeft: i === 0 ? 0 : -8, position: "relative", zIndex: f.tools.length - i,
                            }}
                          >
                            <img
                              src={`https://www.google.com/s2/favicons?domain=${t.domain}&sz=64`}
                              width={18} height={18} alt={t.name} loading="lazy"
                              style={{ borderRadius: 4 }}
                            />
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
            );
          })}
        </div>

        {/* Every plan includes — the features that don't differ, said once */}
        <div
          style={{
            background: "#0e0e14",
            border: "1px solid #222",
            borderRadius: 18,
            padding: "32px 36px",
            marginBottom: 32,
          }}
        >
          <div style={{ fontSize: 17, fontWeight: 700, color: "#ededed", marginBottom: 22 }}>
            Every plan includes
          </div>
          <div className="pricing-included-grid">
            {INCLUDED_IN_ALL.map((item) => (
              <div key={item} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#4ade80" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                  <path d="M20 6L9 17l-5-5" />
                </svg>
                <span style={{ fontSize: 13.5, color: "#b4b4b4" }}>{item}</span>
              </div>
            ))}
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              flexWrap: "wrap",
              marginTop: 26,
              paddingTop: 22,
              borderTop: "1px solid #1c1c1c",
            }}
          >
            <span style={{ fontSize: 13, color: "#666", fontWeight: 600 }}>Works with</span>
            {PLATFORMS_NAV.map((p) => (
              <span key={p.platform} title={p.label} style={{ display: "inline-flex" }}>
                <PlatformIcon platform={p.platform} size={20} />
              </span>
            ))}
          </div>
        </div>

        {/* Trial callout */}
        <div style={{
          background: "rgba(91,99,211,.06)", border: "1px solid rgba(91,99,211,.2)",
          borderRadius: 14, padding: "24px 32px", textAlign: "center", marginBottom: 80,
          display: "flex", alignItems: "center", justifyContent: "center", gap: 20, flexWrap: "wrap",
        }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 700, color: "#ededed", marginBottom: 4 }}>Not sure yet?</div>
            <div style={{ fontSize: 14, color: "#666" }}>Start with a 14-day free trial. 3 accounts, 30 posts.</div>
          </div>
          <Link href="/register" style={{
            background: "#fff", color: "#0a0a0a", padding: "10px 24px",
            borderRadius: 9, fontSize: 14, fontWeight: 700, textDecoration: "none", whiteSpace: "nowrap",
          }}>
            Start free trial
          </Link>
        </div>

        {/* Comparison table */}
        <div style={{ marginBottom: 80 }}>
          <h2 style={{ fontSize: 28, fontWeight: 400, color: "#ededed", letterSpacing: "-0.01em", marginBottom: 32, textAlign: "center" }}>
            Compare plans
          </h2>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", minWidth: 600, borderCollapse: "collapse", fontSize: 14 }}>
              <thead>
                <tr style={{ borderBottom: "1px solid #2a2a2a" }}>
                  <th style={{ textAlign: "left", padding: "12px 16px", color: "#555", fontWeight: 600 }}>Feature</th>
                  {["Trial", "Creator", "Pro", "Team"].map(h => (
                    <th key={h} style={{
                      textAlign: "center", padding: "12px 16px", color: h === "Pro" ? "#9ba2ee" : "#555",
                      fontWeight: 700,
                    }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {COMPARISON.map((row, i) => (
                  <tr key={row.feature} style={{ borderBottom: "1px solid #1a1a1a", background: i % 2 === 0 ? "transparent" : "rgba(255,255,255,.01)" }}>
                    <td style={{ padding: "11px 16px", color: "#888" }}>{row.feature}</td>
                    {[row.trial, row.creator, row.pro, row.team].map((val, j) => (
                      <td key={j} style={{
                        padding: "11px 16px", textAlign: "center",
                        color: val === "✓" ? "#4ade80" : val === "—" ? "#333" : j === 2 ? "#c4c9ff" : "#aaa",
                        fontWeight: val === "✓" || val === "—" ? 700 : 400,
                      }}>
                        {val}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* FAQ */}
        <div style={{ maxWidth: 680, margin: "0 auto 80px" }}>
          <h2 style={{ fontSize: 28, fontWeight: 400, color: "#ededed", letterSpacing: "-0.01em", marginBottom: 32, textAlign: "center" }}>
            Frequently asked questions
          </h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            {FAQ.map((item, i) => (
              <div key={i} style={{ border: "1px solid #1e1e1e", borderRadius: 10, overflow: "hidden" }}>
                <button
                  onClick={() => setOpenFaq(openFaq === i ? null : i)}
                  style={{
                    width: "100%", textAlign: "left", background: "none", border: "none",
                    padding: "16px 20px", cursor: "pointer", display: "flex", justifyContent: "space-between",
                    alignItems: "center", gap: 12,
                  }}
                >
                  <span style={{ fontSize: 14, fontWeight: 600, color: "#ededed" }}>{item.q}</span>
                  <span style={{ color: "#555", fontSize: 16, flexShrink: 0, transform: openFaq === i ? "rotate(45deg)" : "none", transition: "transform .15s" }}>+</span>
                </button>
                {openFaq === i && (
                  <div style={{ padding: "0 20px 16px", fontSize: 14, color: "#666", lineHeight: 1.7 }}>
                    {item.a}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Bottom CTA */}
        <div style={{ textAlign: "center" }}>
          <p style={{ fontSize: 14, color: "#444", marginBottom: 16 }}>
            Open-source · Self-hostable · AGPL-3.0
          </p>
          <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
            <Link href="/register" style={{
              background: "#fff", color: "#0a0a0a", padding: "12px 28px",
              borderRadius: 10, fontSize: 15, fontWeight: 700, textDecoration: "none",
            }}>
              Start free trial
            </Link>
            <Link href="/docs" style={{
              background: "transparent", color: "#888", padding: "12px 28px",
              borderRadius: 10, fontSize: 15, fontWeight: 600, textDecoration: "none",
              border: "1px solid #2a2a2a",
            }}>
              Read the docs
            </Link>
          </div>
        </div>
      </div>

      <style>{`
        .pricing-included-grid {
          display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px 24px;
        }
        @media (max-width: 900px) {
          .pricing-included-grid { grid-template-columns: repeat(2, 1fr); }
        }
        @media (max-width: 768px) {
          .pricing-grid { grid-template-columns: 1fr !important; }
          .pricing-included-grid { grid-template-columns: 1fr; }
        }
      `}</style>
    </div>
  );
}
