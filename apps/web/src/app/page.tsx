"use client";

import Link from "next/link";
import { useState, useEffect, useRef } from "react";
import { useAuth } from "../context/AuthContext";
import { NavBar } from "../components/LandingNav";
import { PlatformIcon } from "../components/PlatformIcon";
import { LandingFooter } from "@/components/LandingFooter";
import { LaunchVideo } from "@/components/LaunchVideo";
import { AGENT_TOOLS, agentToolIcon } from "../lib/agentTools";

const GITHUB_URL = "https://github.com/AstaBlackClove/posthive";

// Real customer reviews only. [0] also supplies the short line in the hero proof
// row, so the quote, name and avatar can't drift between the two places.
const TESTIMONIALS = [
  {
    name: "Vibe with Kiki",
    role: "Content Creator · Instagram, YouTube & LinkedIn",
    avatar: "https://pub-3d086e1182384cb5a8b0b360696831bc.r2.dev/8e89cb88-a775-45d9-bc93-42f3d3c8ae83-avatar.png",
    short: "Makes my work a little less hectic!",
    full: "Honestly, PostHive has been really helpful for me! \u2764\ufe0f I usually post on Instagram, YouTube and LinkedIn, and managing everything separately takes time. With PostHive, I can schedule all my videos in one place and it\u2019s so much easier to manage. Makes my work a little less hectic! \ud83d\ude05\u2728",
    source: null as { label: string; href: string } | null,
  },
  {
    name: "Yusuke",
    role: "LandingBoost",
    avatar: "https://lh3.googleusercontent.com/a/ACg8ocIeD0_Zp7Mrv7I2PTckZXV48spRIH3qbsgiOfnV_Yxd8AvYt5Y=s96-c",
    short: "This tool deserves way more attention",
    full: "This tool deserves way more attention.",
    source: {
      label: "ScrollLaunch",
      href: "https://www.scrolllaunch.com/products/posthive/reviews",
    },
  },
];

const PLATFORMS_GRID = [
  {
    name: "Bluesky",
    domain: "bsky.app",
    meta: "300 chars · AT Protocol",
    accent: "#0085ff",
    platform: "bluesky",
  },
  {
    name: "Threads",
    domain: "threads.net",
    meta: "500 chars · Meta OAuth",
    accent: "#e6e6e6",
    platform: "threads",
  },
  {
    name: "Instagram",
    domain: "instagram.com",
    meta: "Posts, Reels & Stories",
    accent: "#e1306c",
    platform: "instagram",
  },
  {
    name: "TikTok",
    domain: "tiktok.com",
    meta: "Videos · Content Posting API",
    accent: "#010101",
    platform: "tiktok",
  },
  {
    name: "Facebook Pages",
    domain: "facebook.com",
    meta: "Pages · Graph API",
    accent: "#1877f2",
    platform: "facebook",
  },
  {
    name: "LinkedIn",
    domain: "linkedin.com",
    meta: "3,000 chars · Professional",
    accent: "#0a66c2",
    platform: "linkedin",
  },
  {
    name: "X (Twitter)",
    domain: "x.com",
    meta: "100 tweets/mo · Pro & Team",
    accent: "#e7e7e7",
    platform: "twitter",
  },
  {
    name: "Mastodon",
    domain: "mastodon.social",
    meta: "500 chars · Federated",
    accent: "#6364ff",
    platform: "mastodon",
  },
  {
    name: "Pixelfed",
    domain: "pixelfed.social",
    meta: "2,001 chars · Photo-first · Fediverse",
    accent: "#ff8c00",
    platform: "pixelfed",
  },
  {
    name: "YouTube",
    domain: "youtube.com",
    meta: "Shorts & video · Google OAuth",
    accent: "#ff0000",
    platform: "youtube",
  },
  {
    name: "Pinterest",
    domain: "pinterest.com",
    meta: "Pins · image required",
    accent: "#e60023",
    platform: "pinterest",
  },
  {
    name: "Telegram",
    domain: "telegram.org",
    meta: "4,096 chars · Bot API",
    accent: "#229ED9",
    platform: "telegram",
  },
  {
    name: "Nostr",
    domain: "nostr.com",
    meta: "Keypair · decentralized · no approval",
    accent: "#8B5CF6",
    platform: "nostr",
    iconUrl: "/Nostr.svg",
  },
  {
    name: "Discord",
    domain: "discord.com",
    meta: "2,000 chars · Bot + webhook",
    accent: "#5865F2",
    platform: "discord",
  },
  {
    name: "Tumblr",
    domain: "tumblr.com",
    meta: "4,096 chars · OAuth 1.0a",
    accent: "#35465c",
    platform: "tumblr",
  },
  {
    name: "Lemmy",
    domain: "join-lemmy.org",
    meta: "Federated · username + password",
    accent: "#ff6314",
    platform: "lemmy",
  },
  {
    name: "Google Business",
    domain: "business.google.com",
    meta: "1,500 chars · Google OAuth",
    accent: "#4285f4",
    platform: "googlebusiness",
  },
];

// Landing FAQ. Answers are plain strings so the same copy feeds the FAQPage
// schema below — the markup and the structured data can't drift apart.
const LANDING_FAQ = [
  {
    q: "Is there a free trial?",
    a: "Yes. Every new account gets a 14-day trial with 3 connected accounts and 10 posts. No card needed to start.",
  },
  {
    q: "Which platforms can I post to?",
    a: "All 17: Bluesky, Threads, Instagram, TikTok, Facebook Pages, LinkedIn, X, Mastodon, Pixelfed, YouTube, Pinterest, Telegram, Nostr, Discord, Tumblr, Lemmy and Google Business Profile. Every plan includes every platform.",
  },
  {
    q: "Can I really self-host it?",
    a: "Yes, and it stays free if you do. Posthive is AGPL-3.0 on GitHub, billing is disabled by default on self-hosted instances, and the hosted plans exist so you don't have to run Redis and a worker yourself.",
  },
  {
    q: "How do AI agents fit in?",
    a: "Posthive speaks MCP, so Claude, ChatGPT, Cursor or any MCP client can draft and schedule posts for you. Agent-created posts land as drafts by default, so nothing publishes without your approval. Available on Pro and Team.",
  },
  {
    q: "What happens if a post fails to publish?",
    a: "The job retries automatically, and each platform is tracked separately, so one network failing never blocks the others. You get an email when something needs you, and the error is shown on the post itself.",
  },
  {
    q: "Can I schedule Reels, Stories and carousels?",
    a: "Yes. Instagram Reels, Stories and carousels of up to 10 images, plus YouTube Shorts and video, all from the same composer with a native preview per platform.",
  },
  {
    q: "Do you support first comments?",
    a: "Yes, and not only on Instagram. Posthive fires the first comment on Bluesky, Threads, Mastodon and LinkedIn too, the second the post goes live handy for hashtag stacks and links you don't want in the main copy.",
  },
  {
    q: "Can I cancel any time?",
    a: "Yes. Plans are monthly or yearly with no lock-in, you can cancel from the billing page whenever you like, and your scheduled posts stay visible until the period ends.",
  },
];

const landingFaqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: LANDING_FAQ.map((item) => ({
    "@type": "Question",
    name: item.q,
    acceptedAnswer: { "@type": "Answer", text: item.a },
  })),
};

// Feature index — the scannable list under the bento, and the internal links
// into /features/*. One line each: this is a directory, not a pitch.
// `icon` is a thunk so the icon components defined below stay lazily referenced.
const FEATURE_INDEX = [
  {
    icon: () => <ChatIcon />,
    title: "First comment automation",
    href: "/features/first-comment",
    tag: "RARE",
    body: "The reply fires the second your post lands — on every platform, not just Instagram.",
  },
  {
    icon: () => <LayersIcon />,
    title: "Multi-platform posting",
    href: "/features/multi-platform-posting",
    body: "Draft once and ship to all 17 networks in a single click.",
  },
  {
    icon: () => <PlayIcon />,
    title: "Reels & Stories scheduling",
    href: "/features/instagram-reels-scheduler",
    body: "Full Instagram media support, plus YouTube Shorts with native previews.",
  },
  {
    icon: () => <CalGridIcon />,
    title: "Drag-to-reschedule calendar",
    href: "/features/drag-to-reschedule",
    body: "See the whole week at a glance. Drag any post to a new slot.",
  },
  {
    icon: () => <PenIcon />,
    title: "Per-platform overrides",
    href: "/features/per-platform-overrides",
    body: "Tweak copy and media per network without leaving the composer.",
  },
  {
    icon: () => <ServerIcon />,
    title: "Reliable scheduling",
    href: "/features/multi-platform-posting",
    body: "Posts fire on the exact second. Queue-backed, with automatic retries.",
  },
  {
    icon: () => <CsvIcon />,
    title: "Bulk CSV scheduling",
    href: "/features/bulk-csv-scheduling",
    body: "Upload a spreadsheet and schedule hundreds of posts at once.",
  },
  {
    icon: () => <RssIcon />,
    title: "Content Library & RSS",
    href: "/docs#content-library",
    body: "Drip an evergreen queue, or auto-post new articles from an RSS feed.",
  },
  {
    icon: () => <McpIcon />,
    title: "Give your agents hands",
    href: "/docs#mcp-overview",
    tag: "MCP",
    body: "Drive Posthive from Claude or Cursor. Nothing publishes without your approval.",
  },
  {
    icon: () => <RepeatIcon />,
    title: "Repeat post scheduling",
    href: "/docs#repeat-posts",
    body: "Repeat daily, weekly or monthly. Each run schedules the next one.",
  },
  {
    icon: () => <SparklesIcon />,
    title: "AI caption assist",
    href: "/features/ai-caption-assist",
    body: "Fix grammar, shorten, expand or rephrase a caption in one click.",
  },
  {
    icon: () => <MediaIcon />,
    title: "Media Library",
    href: "/media",
    body: "Reuse images and video across posts. Import straight from Google Drive.",
  },
];

// Feature bento — each card pairs copy with the live mockup that demonstrates it.
// `visual` is a thunk so the mockup components below stay lazily referenced.
const FEATURE_BENTO = [
  {
    label: "CALENDAR",
    title: "Drag to reschedule. Instantly.",
    desc: "See the whole pipeline on a month, week, or day calendar. Drag any post to a new slot and the job is rescheduled server-side in real time.",
    visual: () => <DragCalendarMockup />,
  },
  {
    label: "MULTI-PLATFORM",
    title: "Write once, post everywhere",
    desc: "Compose in a single editor and publish to every connected account at once. Each platform renders its own preview, limits and link handling.",
    visual: () => <ComposeTypingMockup />,
  },
  {
    label: "INSTAGRAM",
    title: "Reels, Stories and Carousels",
    desc: "Full Instagram media support baked in. Schedule a Reel, a Story, or a carousel of up to 10 slides from the same composer.",
    visual: () => <InstagramMediaMockup />,
  },
  {
    label: "FIRST COMMENT",
    title: "First comment, on every platform",
    desc: "Posthive fires the reply the second your post goes live on Bluesky, Threads, Mastodon and LinkedIn too. Hashtag stacks and links, without cluttering the main copy.",
    visual: () => <FirstCommentMockup />,
  },
  {
    label: "PER-PLATFORM",
    title: "Tailor every post per account",
    desc: "One base post, multiple voices. Override the caption and first comment per connected account so each audience gets the right take.",
    visual: () => <PerPlatformMockup />,
  },
  {
    label: "BULK CSV",
    title: "Schedule hundreds from a CSV",
    desc: "Upload a spreadsheet and Posthive schedules every row. Mix platforms per row, attach images, and exclude networks from a single file.",
    visual: () => <BulkCsvMockup />,
  },
];

// Hero card cycling data — one array per card slot
const HERO_CARD_SCHEDULED = [
  {
    platform: "bluesky",
    name: "Bluesky",
    text: "Write once, post to multi platforms. This is the tool I have been waiting for.",
    pill: "Fires in 2h",
    pillBg: "#fef3c7",
    pillColor: "#92400e",
    time: "9:00 AM",
  },
  {
    platform: "mastodon",
    name: "Mastodon",
    text: "Finally a scheduler that supports the fediverse. Set it and forget it.",
    pill: "Fires in 45m",
    pillBg: "#fef3c7",
    pillColor: "#92400e",
    time: "10:15 AM",
  },
  {
    platform: "twitter",
    name: "X (Twitter)",
    text: "Scheduled 30 tweets for the whole week in under 10 minutes.",
    pill: "Tomorrow 8AM",
    pillBg: "#ede9fe",
    pillColor: "#5b21b6",
    time: "8:00 AM",
  },
  {
    platform: "pinterest",
    name: "Pinterest",
    text: "Pinned my product catalogue to 6 boards on autopilot every morning.",
    pill: "Fires in 1h",
    pillBg: "#fef3c7",
    pillColor: "#92400e",
    time: "7:30 AM",
  },
];

const HERO_CARD_FIRST_COMMENT = [
  {
    platform: "threads",
    name: "Threads",
    text: "First comment fires automatically right after the post goes live.",
    pill: "Sent",
    pillBg: "#dcfce7",
    pillColor: "#166534",
    time: "Just now",
  },
  {
    platform: "linkedin",
    name: "LinkedIn",
    text: "Added my link in the first comment automatically. Algorithm loves it.",
    pill: "Sent",
    pillBg: "#dcfce7",
    pillColor: "#166534",
    time: "2m ago",
  },
  {
    platform: "instagram",
    name: "Instagram",
    text: "Drop hashtags in the first comment without cluttering the caption.",
    pill: "Sent",
    pillBg: "#dcfce7",
    pillColor: "#166534",
    time: "Just now",
  },
  {
    platform: "facebook",
    name: "Facebook",
    text: "First comment auto-posted with the full article link seconds after.",
    pill: "Sent",
    pillBg: "#dcfce7",
    pillColor: "#166534",
    time: "1m ago",
  },
];

const HERO_CARD_POSTED = [
  {
    platform: "linkedin",
    name: "LinkedIn",
    text: "Bulk scheduled 30 days of content in one afternoon with CSV upload.",
    pill: "Live",
    pillBg: "#dcfce7",
    pillColor: "#166534",
    time: "8:47 AM",
  },
  {
    platform: "youtube",
    name: "YouTube Short",
    text: "Short went live at peak hour. Views are already rolling in.",
    pill: "Live",
    pillBg: "#dcfce7",
    pillColor: "#166534",
    time: "12:00 PM",
  },
  {
    platform: "facebook",
    name: "Facebook Page",
    text: "Posted to 3 Facebook Pages at once from a single compose window.",
    pill: "Live",
    pillBg: "#dcfce7",
    pillColor: "#166534",
    time: "9:00 AM",
  },
  {
    platform: "nostr",
    name: "Nostr",
    text: "Decentralized post published. No algorithm, no gatekeeping.",
    pill: "Live",
    pillBg: "#dcfce7",
    pillColor: "#166534",
    time: "11:22 AM",
  },
  {
    platform: "discord",
    name: "Discord",
    text: "Announcement scheduled to the community server. Done in seconds.",
    pill: "Live",
    pillBg: "#dcfce7",
    pillColor: "#166534",
    time: "3m ago",
  },
  {
    platform: "tumblr",
    name: "Tumblr",
    text: "Blog post queued and published to Tumblr right on schedule.",
    pill: "Live",
    pillBg: "#dcfce7",
    pillColor: "#166534",
    time: "1m ago",
  },
];

const HERO_CARD_RESCHEDULED = [
  {
    platform: "instagram",
    name: "Instagram Reel",
    text: "Dragged to a better time slot on the calendar. Done in 2 seconds.",
    pill: "Tomorrow 9AM",
    pillBg: "#ede9fe",
    pillColor: "#5b21b6",
    time: "",
  },
  {
    platform: "telegram",
    name: "Telegram",
    text: "Moved the channel broadcast to Friday peak hours in one tap.",
    pill: "Fri 6:00 PM",
    pillBg: "#ede9fe",
    pillColor: "#5b21b6",
    time: "",
  },
  {
    platform: "bluesky",
    name: "Bluesky",
    text: "Rescheduled after spotting a typo. No stress, just drag and drop.",
    pill: "Mon 8:00 AM",
    pillBg: "#ede9fe",
    pillColor: "#5b21b6",
    time: "",
  },
  {
    platform: "twitter",
    name: "X (Twitter)",
    text: "Shifted the thread to avoid the weekend lull. Better reach guaranteed.",
    pill: "Next Mon",
    pillBg: "#ede9fe",
    pillColor: "#5b21b6",
    time: "",
  },
];

// Shared across every paid plan — rendered once under the cards rather than
// repeated in all three. Mirrors INCLUDED_IN_ALL on /pricing.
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
    popular: false,
  },
  {
    id: "pro",
    name: "Pro",
    desc: "For creators who are serious about growth.",
    inr: "₹1,700",
    usd: "$29",
    inrYearly: "₹17,000",
    usdYearly: "$290",
    inherits: "Creator",
    highlights: [
      { text: "15 connected accounts", included: true },
      { text: "Unlimited posts", included: true },
      { text: "2 team members", included: true },
      { text: "10 images per carousel", included: true },
      { text: "20,000 library items · 5 GB media", included: true },
      { text: "X/Twitter posting (100/mo)*", included: true },
      { text: "API access & MCP", included: true, tools: AGENT_TOOLS },
      { text: "Webhook outbound", included: true },
    ],
    popular: true,
  },
  {
    id: "team",
    name: "Team",
    desc: "For agencies and fast-moving teams.",
    inr: "₹2,600",
    usd: "$49",
    inrYearly: "₹26,000",
    usdYearly: "$490",
    inherits: "Pro",
    highlights: [
      { text: "50 connected accounts", included: true },
      { text: "4 team members", included: true },
      { text: "100,000 library items · 10 GB media", included: true },
      { text: "Priority support", included: true },
    ],
    popular: false,
  },
];

function useIsIndia(): [boolean, (v: boolean) => void] {
  const [india, setIndia] = useState(false);
  useEffect(() => {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      setIndia(tz === "Asia/Calcutta" || tz === "Asia/Kolkata");
    } catch {
      setIndia(false);
    }
  }, []);
  return [india, setIndia];
}

function useCountUp(target: number, duration = 1200) {
  const [val, setVal] = useState(0);
  const started = useRef(false);
  const ref = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    const el = ref.current;
    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || started.current) return;
      started.current = true;
      const start = performance.now();
      const tick = (now: number) => {
        const p = Math.min((now - start) / duration, 1);
        const ease = 1 - Math.pow(1 - p, 3);
        setVal(Math.round(ease * target));
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      io.disconnect();
    }, { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, [target, duration]);
  return { val, ref };
}

function usePublicStats() {
  const [stats, setStats] = useState<{ accounts: number; published: number } | null>(null);
  useEffect(() => {
    fetch(`${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001"}/stats/public`)
      .then((r) => r.json())
      .then((d) => setStats(d))
      .catch(() => { /* silently fail — bar shows static fallbacks */ });
  }, []);
  return stats;
}

function useScrollReveal() {
  useEffect(() => {
    const els = document.querySelectorAll<HTMLElement>(".scroll-hidden");
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            (e.target as HTMLElement).classList.add("scroll-visible");
            io.unobserve(e.target);
          }
        });
      },
      { threshold: 0.15 },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
}

function StatSkeleton({ width, height, style }: { width: number | string; height: number | string; style?: React.CSSProperties }) {
  return (
    <span style={{ display: "inline-block", width, height, borderRadius: 6, background: "rgba(255,255,255,0.08)", animation: "skel-pulse 1.4s ease-in-out infinite", verticalAlign: "middle", ...style }} />
  );
}

function LiveStat({ value, label, skeletonWidth = 120, skeletonHeight = 56 }: { value: number | null; label: string; fallback?: string; skeletonWidth?: number; skeletonHeight?: number }) {
  const { val, ref } = useCountUp(value ?? 0);
  if (value === null) return <StatSkeleton width={skeletonWidth} height={skeletonHeight} />;
  const display = val > 0 ? val.toLocaleString() : value.toLocaleString();
  return (
    <span ref={ref}>
      {display}{label}
    </span>
  );
}

export default function RootPage() {
  const { user, loading: authLoading } = useAuth();
  const [isIndia, setIsIndia] = useIsIndia();
  const [billingInterval, setBillingInterval] = useState<"monthly" | "yearly">("monthly");
  useScrollReveal();
  const ctaHref = user ? "/compose" : "/register";
  const ctaLabel = user ? "Go to scheduler" : "Get started free";
  const navCtaLabel = user ? "Go to scheduler" : "Get started free";
  const publicStats = usePublicStats();

  const [cardIdx, setCardIdx] = useState([0, 0, 0, 0]);
  const [fade, setFade] = useState([true, true, true, true]);
  // Which platform tile the caption under the grid is describing
  const [activePlatform, setActivePlatform] = useState(0);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    const SLOTS = [
      HERO_CARD_SCHEDULED,
      HERO_CARD_FIRST_COMMENT,
      HERO_CARD_POSTED,
      HERO_CARD_RESCHEDULED,
    ];
    const OFFSETS = [0, 900, 1800, 2700]; // stagger per card
    const timers: ReturnType<typeof setTimeout>[] = [];

    SLOTS.forEach((slot, i) => {
      const cycle = () => {
        setFade((f) => {
          const n = [...f];
          n[i] = false;
          return n;
        });
        timers.push(
          setTimeout(() => {
            setCardIdx((c) => {
              const n = [...c];
              n[i] = (n[i] + 1) % slot.length;
              return n;
            });
            setFade((f) => {
              const n = [...f];
              n[i] = true;
              return n;
            });
          }, 350),
        );
      };
      timers.push(
        setTimeout(() => {
          cycle();
          const interval = setInterval(cycle, 3600);
          timers.push(interval as unknown as ReturnType<typeof setTimeout>);
        }, OFFSETS[i] + 3600),
      );
    });

    return () => timers.forEach((t) => clearTimeout(t));
  }, []);

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500&display=swap');

        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        html { scroll-behavior: smooth; overflow-x: hidden; }
        body {
          background: #0a0a0a;
          color: #ededed;
          font-family: var(--font-figtree), -apple-system, system-ui, sans-serif;
          -webkit-font-smoothing: antialiased;
          text-rendering: optimizeLegibility;
          overflow-x: hidden;
        }
        a { color: inherit; text-decoration: none; }
        ::selection { background: rgba(91,99,211,.35); }

        .hero-card-inner { transition: opacity .35s ease; }
        .hero-card-inner.fade-out { opacity: 0; }

        @keyframes glowpulse {
          0%, 100% { opacity: .85; }
          50% { opacity: 1; }
        }
        @keyframes fadeUp {
          from { opacity: 0; transform: translateY(20px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes floatA {
          from { transform: translateY(0px); }
          to   { transform: translateY(-12px); }
        }
        @keyframes floatB {
          from { transform: translateY(-12px); }
          to   { transform: translateY(0px); }
        }
        .hero-float-a { animation: floatA 3.4s ease-in-out infinite alternate; }
        .hero-float-b { animation: floatB 3.4s ease-in-out infinite alternate; }
        .hero-card {
          background: #fff; border-radius: 14px; padding: 16px 18px; width: 220px;
          border: 2px dashed #555; box-shadow: 0 4px 24px rgba(0,0,0,.35);
          font-family: var(--font-figtree), system-ui, sans-serif;
        }
        .hero-card-platform { display: flex; align-items: center; gap: 7px; margin-bottom: 9px; }
        .hero-card-platform span { font-size: 12.5px; font-weight: 700; color: #111; }
        .hero-card-text { font-size: 12px; color: #444; line-height: 1.5; margin-bottom: 11px; }
        .hero-card-footer { display: flex; align-items: center; justify-content: space-between; }
        .hero-status { font-size: 10.5px; font-weight: 700; padding: 3px 9px; border-radius: 20px; }
        .hero-time { font-size: 10.5px; color: #999; }
        .hero-arrow-label {
          font-size: 11.5px; font-weight: 600; color: #aaa; display: flex; align-items: center; gap: 4px; margin-bottom: 6px;
        }
        /* medium: smaller columns + smaller H1 so text doesn't break */
        @media (min-width: 1101px) and (max-width: 1440px) {
          .ph-hero-grid { grid-template-columns: 220px 1fr 220px !important; gap: 24px !important; }
          .ph-hero-h1 { font-size: 52px !important; font-family: var(--font-caprasimo), system-ui, sans-serif !important; font-weight: 400 !important; }
          .hero-card { width: 200px !important; }
        }
        /* ≤1100px: hide side cards, center takes full width */
        @media (max-width: 1100px) {
          .ph-hero-cards { display: none !important; }
          .ph-hero-grid { display: block !important; }
        }
        /* mobile: tighten hero padding */
        @media (max-width: 640px) {
          .ph-hero-grid { padding: 0 4px !important; }
        }

        .anim-1 { animation: fadeUp .6s cubic-bezier(.22,1,.36,1) both; }
        .anim-2 { animation: fadeUp .6s cubic-bezier(.22,1,.36,1) .1s both; }
        .anim-3 { animation: fadeUp .6s cubic-bezier(.22,1,.36,1) .2s both; }
        .anim-4 { animation: fadeUp .6s cubic-bezier(.22,1,.36,1) .3s both; }
        .anim-5 { animation: fadeUp .6s cubic-bezier(.22,1,.36,1) .4s both; }

        .scroll-hidden { opacity: 0; transform: translateY(28px); transition: opacity .65s cubic-bezier(.22,1,.36,1), transform .65s cubic-bezier(.22,1,.36,1); }
        .scroll-hidden.scroll-visible { opacity: 1; transform: translateY(0); }
        .scroll-hidden.d1 { transition-delay: .05s; }
        .scroll-hidden.d2 { transition-delay: .15s; }
        .scroll-hidden.d3 { transition-delay: .25s; }
        .scroll-hidden.d4 { transition-delay: .35s; }
        .scroll-hidden.d5 { transition-delay: .45s; }

        .ph-announce {
          display: flex; align-items: center; justify-content: center; gap: 10px;
          padding: 11px 20px; background: #0f0f16; border-bottom: 1px solid #1c1c26;
          font-size: 13.5px; color: #b9b9c6; text-decoration: none;
          transition: background .18s, color .18s;
        }
        .ph-announce:hover { background: #13131d; color: #ededed; }
        .ph-announce:hover .ph-announce-arrow { transform: translateX(3px); }
        .ph-announce-tag {
          font-family: 'JetBrains Mono', monospace; font-size: 10px; font-weight: 600;
          letter-spacing: .12em; color: #a9afff; background: #5b63d322;
          border: 1px solid #5b63d340; border-radius: 20px; padding: 3px 9px;
        }
        .ph-announce-arrow { transition: transform .18s; }
        @media (max-width: 560px) { .ph-announce { font-size: 12px; gap: 8px; padding: 10px 14px; } }

        @media (max-width: 640px) { .ph-proof-divider { display: none !important; } }

        .ph-hero-badge {
          display: inline-flex; align-items: center; gap: 8px;
          background: #111; border: 1px solid #242424; border-radius: 30px;
          padding: 6px 14px 6px 8px; font-size: 12.5px; color: #9a9a9a; margin-bottom: 22px;
        }

        .mono { font-family: 'JetBrains Mono', monospace; }
        .section-label { font-size: 12px; letter-spacing: .16em; color: #5b63d3; font-weight: 600; font-family: 'JetBrains Mono', monospace; }

        .ph-feature-card {
          background: #111111; border: 1px solid #1e1e1e; border-radius: 16px; padding: 28px;
          transition: border-color .2s;
        }
        .ph-feature-card:hover { border-color: #2c2c2c; }

        .ph-platform-card {
          background: #111111; border: 1px solid #1e1e1e; border-radius: 14px; padding: 22px;
          display: flex; flex-direction: column; gap: 14px; position: relative; overflow: hidden;
          transition: border-color .2s; text-decoration: none; color: inherit;
        }
        .ph-platform-card:hover { border-color: #2c2c2c; }

        .ph-plan-card {
          background: #111111; border: 1px solid #1e1e1e; border-radius: 16px; padding: 30px;
          display: flex; flex-direction: column; gap: 18px; position: relative;
        }
        .ph-plan-card-team {
          background: #111111; border: 1px solid #333; border-radius: 16px; padding: 30px;
          display: flex; flex-direction: column; gap: 18px; position: relative;
        }
        .ph-plan-card-pro {
          background: #0f0f14; border: 1px solid #5b63d3; border-radius: 16px; padding: 30px;
          display: flex; flex-direction: column; gap: 18px; position: relative;
          box-shadow: 0 0 0 1px #5b63d3, 0 24px 70px -24px rgba(91,99,211,.55);
        }

        .ph-btn-primary {
          display: inline-flex; align-items: center; gap: 8px;
          background: #5b63d3; color: #fff; font-size: 15px; font-weight: 600;
          padding: 13px 24px; border-radius: 11px; text-decoration: none;
          box-shadow: 0 8px 30px -8px rgba(91,99,211,.75); transition: filter .15s;
        }
        .ph-btn-primary:hover { filter: brightness(1.12); }

        .ph-btn-secondary {
          display: inline-flex; align-items: center; gap: 8px;
          background: #111111; color: #ededed; font-size: 15px; font-weight: 600;
          padding: 13px 24px; border: 1px solid #2a2a2a; border-radius: 11px; text-decoration: none;
          transition: border-color .15s, background .15s;
        }
        .ph-btn-secondary:hover { border-color: #3a3a3a; background: #151515; }

        .ph-plan-btn-pro {
          display: block; text-align: center; background: #5b63d3; color: #fff;
          font-size: 14.5px; font-weight: 600; padding: 11px; border-radius: 10px; text-decoration: none;
          box-shadow: 0 8px 24px -8px rgba(91,99,211,.8); transition: filter .15s;
        }
        .ph-plan-btn-pro:hover { filter: brightness(1.12); }

        .ph-plan-btn {
          display: block; text-align: center; background: #1a1a1a; color: #ededed;
          font-size: 14.5px; font-weight: 600; padding: 11px; border-radius: 10px; text-decoration: none;
          border: 1px solid #2a2a2a; transition: background .15s;
        }
        .ph-plan-btn:hover { background: #202020; }
        .ph-plan-btn-team {
          display: block; text-align: center; background: #1a1a1a; color: #ededed;
          font-size: 14.5px; font-weight: 600; padding: 11px; border-radius: 10px; text-decoration: none;
          border: 1px solid #3a3a3a; transition: background .15s;
        }
        .ph-plan-btn-team:hover { background: #222; }

        .ph-gh-btn {
          display: inline-flex; align-items: center; justify-content: center; gap: 9px;
          background: #ededed; color: #0a0a0a; font-size: 14.5px; font-weight: 600;
          padding: 13px 22px; border-radius: 11px; text-decoration: none; white-space: nowrap;
          transition: filter .15s;
        }
        .ph-gh-btn:hover { filter: brightness(.92); }

        .ph-docs-btn {
          display: inline-flex; align-items: center; justify-content: center; gap: 9px;
          background: #111111; color: #ededed; font-size: 14.5px; font-weight: 600;
          padding: 13px 22px; border: 1px solid #2a2a2a; border-radius: 11px; text-decoration: none;
          white-space: nowrap; transition: border-color .15s;
        }
        .ph-docs-btn:hover { border-color: #3a3a3a; }

        .foot-link { font-size: 13.5px; color: #9a9a9a; text-decoration: none; transition: color .15s; }
        .foot-link:hover { color: #ededed; }

        @media (max-width: 1024px) {
          .ph-platforms-grid { grid-template-columns: repeat(3, 1fr) !important; }
        }
        @media (max-width: 900px) {
          .ph-features-grid { grid-template-columns: repeat(2, 1fr) !important; }
          .ph-how-grid { grid-template-columns: 1fr !important; }
          .ph-pricing-grid { grid-template-columns: 1fr !important; }
          .ph-selfhost-inner { flex-direction: column !important; }
          .ph-footer-inner { grid-template-columns: 1fr !important; gap: 40px !important; }
          .ph-foot-cols { grid-template-columns: repeat(2, 1fr) !important; gap: 28px !important; }
        }
        @media (max-width: 640px) {
          .ph-features-grid { grid-template-columns: 1fr !important; }
          .ph-platforms-grid { grid-template-columns: repeat(2, 1fr) !important; }
          .ph-hero-h1 { font-size: clamp(32px, 9vw, 48px) !important; font-family: var(--font-caprasimo), system-ui, sans-serif !important; font-weight: 400 !important; }
          .ph-section { padding-left: 20px !important; padding-right: 20px !important; }
          .ph-hero-cta { flex-direction: column !important; align-items: stretch !important; }
          .ph-proof-bar { gap: 18px !important; }
        }
        .feature-visual { transition: box-shadow .3s; }
        .feature-visual:hover { box-shadow: 0 0 40px rgba(91,99,211,.08); }

        @media (max-width: 900px) {
          .ph-feature-detail-row { grid-template-columns: 1fr !important; direction: ltr !important; gap: 40px !important; }
          .ph-feature-detail-row > * { direction: ltr !important; min-width: 0; max-width: 100%; overflow: hidden; }
        }
        @media (max-width: 480px) {
          .ph-platforms-grid { grid-template-columns: 1fr !important; }
          .ph-selfhost-btns { flex-direction: row !important; flex-wrap: wrap !important; }
          .ph-feature-detail-row { gap: 28px !important; }
        }
      `}</style>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(landingFaqSchema) }}
      />

      <NavBar
        user={!!user}
        ctaHref={ctaHref}
        navCtaLabel={navCtaLabel}
        loading={authLoading}
      />

      <div className="mkt" style={{ paddingTop: 64 }}>
        {/* ── ANNOUNCEMENT BAR ── */}
        <Link href="/agent" className="ph-announce">
          <span className="ph-announce-tag">NEW</span>
          <span>Schedule straight from Claude, ChatGPT &amp; Cursor over MCP</span>
          <span className="ph-announce-arrow">→</span>
        </Link>

        {/* ── HERO ── */}
        <section
          className="ph-section"
          style={{
            position: "relative",
            overflow: "hidden",
            padding: "110px 24px 80px",
          }}
        >
          <div
            style={{
              position: "absolute",
              top: -80,
              left: "50%",
              transform: "translateX(-50%)",
              width: 900,
              height: 620,
              filter: "blur(30px)",
              pointerEvents: "none",
              animation: "glowpulse 6s ease-in-out infinite",
            }}
          />
          <div
            style={{
              position: "absolute",
              inset: 0,
              background:
                "radial-gradient(circle at 50% 0%, rgba(255,255,255,.03), transparent 40%)",
              pointerEvents: "none",
            }}
          />

          <div
            className="ph-hero-grid"
            style={{
              maxWidth: 1600,
              margin: "0 auto",
              display: "grid",
              gridTemplateColumns: "280px 1fr 280px",
              alignItems: "center",
              gap: 40,
              position: "relative",
            }}
          >
            {/* Left floating cards */}
            <div
              className="ph-hero-cards"
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 20,
                alignItems: "center",
              }}
            >
              <div className="hero-float-a" style={{ alignSelf: "flex-start" }}>
                <div className="hero-arrow-label">
                  <svg
                    width="10"
                    height="12"
                    viewBox="0 0 10 12"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  >
                    <path d="M5 1 C2 1 1 4 2 7 L2 11 M2 11 L4 9 M2 11 L0 9" />
                  </svg>
                  Scheduled
                </div>
                <div
                  className="hero-card"
                  style={{ transform: "rotate(-3deg)" }}
                >
                  <div
                    className={`hero-card-inner${fade[0] ? "" : " fade-out"}`}
                  >
                    <div className="hero-card-platform">
                      <PlatformIcon
                        platform={HERO_CARD_SCHEDULED[cardIdx[0]].platform}
                        size={16}
                      />
                      <span>{HERO_CARD_SCHEDULED[cardIdx[0]].name}</span>
                    </div>
                    <p className="hero-card-text">
                      {HERO_CARD_SCHEDULED[cardIdx[0]].text}
                    </p>
                    <div className="hero-card-footer">
                      <span
                        className="hero-status"
                        style={{
                          background: HERO_CARD_SCHEDULED[cardIdx[0]].pillBg,
                          color: HERO_CARD_SCHEDULED[cardIdx[0]].pillColor,
                        }}
                      >
                        {HERO_CARD_SCHEDULED[cardIdx[0]].pill}
                      </span>
                      {HERO_CARD_SCHEDULED[cardIdx[0]].time && (
                        <span className="hero-time">
                          {HERO_CARD_SCHEDULED[cardIdx[0]].time}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
              <div className="hero-float-b" style={{ alignSelf: "flex-end" }}>
                <div className="hero-arrow-label">
                  <svg
                    width="10"
                    height="12"
                    viewBox="0 0 10 12"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  >
                    <path d="M5 1 C2 1 1 4 2 7 L2 11 M2 11 L4 9 M2 11 L0 9" />
                  </svg>
                  First comment
                </div>
                <div
                  className="hero-card"
                  style={{ transform: "rotate(2deg)" }}
                >
                  <div
                    className={`hero-card-inner${fade[1] ? "" : " fade-out"}`}
                  >
                    <div className="hero-card-platform">
                      <PlatformIcon
                        platform={HERO_CARD_FIRST_COMMENT[cardIdx[1]].platform}
                        size={16}
                      />
                      <span>{HERO_CARD_FIRST_COMMENT[cardIdx[1]].name}</span>
                    </div>
                    <p className="hero-card-text">
                      {HERO_CARD_FIRST_COMMENT[cardIdx[1]].text}
                    </p>
                    <div className="hero-card-footer">
                      <span
                        className="hero-status"
                        style={{
                          background:
                            HERO_CARD_FIRST_COMMENT[cardIdx[1]].pillBg,
                          color: HERO_CARD_FIRST_COMMENT[cardIdx[1]].pillColor,
                        }}
                      >
                        {HERO_CARD_FIRST_COMMENT[cardIdx[1]].pill}
                      </span>
                      {HERO_CARD_FIRST_COMMENT[cardIdx[1]].time && (
                        <span className="hero-time">
                          {HERO_CARD_FIRST_COMMENT[cardIdx[1]].time}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Center */}
            <div style={{ textAlign: "center" }}>
              <a
                className="anim-1 ph-hero-badge"
                href="https://github.com/punkpeye/awesome-mcp-servers"
                target="_blank"
                rel="noopener noreferrer"
              >
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    background: "#1a1a1a",
                    borderRadius: 20,
                    padding: "3px 9px",
                  }}
                >
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="#f0a500">
                    <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                  </svg>
                  <span style={{ color: "#f0a500", fontWeight: 600, fontSize: 11.5 }}>Featured</span>
                </span>
                in awesome-mcp-servers
              </a>

              <h1
                className="anim-2 ph-hero-h1"
                style={{
                  fontSize: "clamp(40px, 4.8vw, 64px)",
                  lineHeight: 1.08,
                  fontWeight: 400,
                  letterSpacing: "-0.02em",
                  margin: "0 0 24px",
                  color: "#f4f4f4",
                  fontFamily: "var(--font-caprasimo), system-ui, sans-serif",
                }}
              >
                <span style={{ display: "block", marginBottom: 14 }}>
                  Automate your social media
                </span>
                <span style={{ color: "#f4f4f4" }}>
                  with{" "}
                  <span
                    style={{
                      display: "inline-block",
                      background: "#5b63d3",
                      color: "#fff",
                      padding: "2px 16px 4px",
                      borderRadius: 6,
                      transform: "rotate(-1.5deg)",
                      transformOrigin: "center",
                    }}
                  >
                    AI agents.
                  </span>
                </span>
              </h1>

              <p
                className="anim-3"
                style={{
                  fontSize: 19,
                  lineHeight: 1.6,
                  color: "#8f8f8f",
                  maxWidth: 640,
                  margin: "0 auto 38px",
                  fontWeight: 400,
                  fontFamily: "var(--font-figtree), system-ui, sans-serif",
                }}
              >
                Plan, create, review, and schedule posts across every major
                social network. Connect Claude, Cursor, Codex, ChatGPT or any
                MCP-compatible AI agent to automate your social media workflow.
              </p>

              <div
                className="anim-4 ph-hero-cta"
                style={{
                  display: "flex",
                  gap: 14,
                  justifyContent: "center",
                  alignItems: "center",
                  marginBottom: 20,
                  flexWrap: "wrap",
                }}
              >
                {authLoading ? (
                  <span
                    className="ph-cta-skeleton"
                    style={{
                      display: "inline-block",
                      width: 168,
                      height: 47,
                      borderRadius: 11,
                      background: "#161822",
                    }}
                  />
                ) : (
                  <Link href={ctaHref} className="ph-btn-primary">
                    {ctaLabel}
                  </Link>
                )}
                <Link href="/docs" className="ph-btn-secondary">
                  View docs
                </Link>
              </div>

              {!user && (
                <>
                  <p
                    className="anim-5 mono"
                    style={{ fontSize: 13, color: "#999", margin: "0 0 26px" }}
                  >
                    14-day free trial · no credit card · cancel anytime
                  </p>

                  {/* Proof row — real review + live numbers, above the fold */}
                  <div
                    className="anim-5 ph-hero-proof"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 14,
                      flexWrap: "wrap",
                      margin: "0 0 52px",
                    }}
                  >
                    {TESTIMONIALS[0].avatar && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={TESTIMONIALS[0].avatar}
                        alt={TESTIMONIALS[0].name}
                        width={34}
                        height={34}
                        style={{ borderRadius: "50%", objectFit: "cover", border: "1px solid #2a2a2a" }}
                      />
                    )}
                    <div style={{ textAlign: "left" }}>
                      <div style={{ display: "flex", gap: 2, marginBottom: 3 }}>
                        {[...Array(5)].map((_, i) => (
                          <svg key={i} width="12" height="12" viewBox="0 0 24 24" fill="#f59e0b">
                            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                          </svg>
                        ))}
                      </div>
                      <p style={{ margin: 0, fontSize: 13, color: "#aaa" }}>
                        &ldquo;{TESTIMONIALS[0].short}&rdquo;{" "}
                        <span style={{ color: "#666" }}>— {TESTIMONIALS[0].name}</span>
                      </p>
                    </div>
                    {publicStats && (
                      <>
                        {/* Divider only when the row is on one line — it wraps
                            onto its own line on mobile and reads as a stray pipe */}
                        <span className="ph-proof-divider" style={{ width: 1, height: 26, background: "#222" }} />
                        <p className="mono" style={{ margin: 0, fontSize: 13, color: "#777" }}>
                          <span style={{ color: "#ededed", fontWeight: 700 }}>
                            {publicStats.published.toLocaleString()}
                          </span>{" "}
                          posts published
                        </p>
                      </>
                    )}
                  </div>
                </>
              )}

              <div
                className="anim-5"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 18,
                  flexWrap: "wrap",
                  marginTop: user ? 52 : 0,
                }}
              >
                <span
                  className="mono"
                  style={{
                    fontSize: 11,
                    letterSpacing: ".14em",
                    color: "#5f5f5f",
                    fontWeight: 600,
                  }}
                >
                  PUBLISH TO
                </span>
                {PLATFORMS_GRID.map((p) => (
                  <span
                    key={p.platform}
                    style={{ display: "inline-flex", alignItems: "center" }}
                  >
                    <span
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: 8,
                        background: "#131313",
                        border: "1px solid #1e1e1e",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <PlatformIcon platform={p.platform} size={17} />
                    </span>
                  </span>
                ))}
              </div>
            </div>

            {/* Right floating cards */}
            <div
              className="ph-hero-cards"
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 20,
                alignItems: "center",
              }}
            >
              <div className="hero-float-b" style={{ alignSelf: "flex-start" }}>
                <div className="hero-arrow-label">
                  <svg
                    width="10"
                    height="12"
                    viewBox="0 0 10 12"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  >
                    <path d="M5 1 C2 1 1 4 2 7 L2 11 M2 11 L4 9 M2 11 L0 9" />
                  </svg>
                  Posted
                </div>
                <div
                  className="hero-card"
                  style={{ transform: "rotate(3deg)" }}
                >
                  <div
                    className={`hero-card-inner${fade[2] ? "" : " fade-out"}`}
                  >
                    <div className="hero-card-platform">
                      <PlatformIcon
                        platform={HERO_CARD_POSTED[cardIdx[2]].platform}
                        size={16}
                      />
                      <span>{HERO_CARD_POSTED[cardIdx[2]].name}</span>
                    </div>
                    <p className="hero-card-text">
                      {HERO_CARD_POSTED[cardIdx[2]].text}
                    </p>
                    <div className="hero-card-footer">
                      <span
                        className="hero-status"
                        style={{
                          background: HERO_CARD_POSTED[cardIdx[2]].pillBg,
                          color: HERO_CARD_POSTED[cardIdx[2]].pillColor,
                        }}
                      >
                        {HERO_CARD_POSTED[cardIdx[2]].pill}
                      </span>
                      {HERO_CARD_POSTED[cardIdx[2]].time && (
                        <span className="hero-time">
                          {HERO_CARD_POSTED[cardIdx[2]].time}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
              <div className="hero-float-a" style={{ alignSelf: "flex-end" }}>
                <div className="hero-arrow-label">
                  <svg
                    width="10"
                    height="12"
                    viewBox="0 0 10 12"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  >
                    <path d="M5 1 C2 1 1 4 2 7 L2 11 M2 11 L4 9 M2 11 L0 9" />
                  </svg>
                  Rescheduled
                </div>
                <div
                  className="hero-card"
                  style={{ transform: "rotate(-2deg)" }}
                >
                  <div
                    className={`hero-card-inner${fade[3] ? "" : " fade-out"}`}
                  >
                    <div className="hero-card-platform">
                      <PlatformIcon
                        platform={HERO_CARD_RESCHEDULED[cardIdx[3]].platform}
                        size={16}
                      />
                      <span>{HERO_CARD_RESCHEDULED[cardIdx[3]].name}</span>
                    </div>
                    <p className="hero-card-text">
                      {HERO_CARD_RESCHEDULED[cardIdx[3]].text}
                    </p>
                    <div className="hero-card-footer">
                      <span
                        className="hero-status"
                        style={{
                          background: HERO_CARD_RESCHEDULED[cardIdx[3]].pillBg,
                          color: HERO_CARD_RESCHEDULED[cardIdx[3]].pillColor,
                        }}
                      >
                        {HERO_CARD_RESCHEDULED[cardIdx[3]].pill}
                      </span>
                      {HERO_CARD_RESCHEDULED[cardIdx[3]].time && (
                        <span className="hero-time">
                          {HERO_CARD_RESCHEDULED[cardIdx[3]].time}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* product screenshot */}
          <div
            style={{
              maxWidth: 1120,
              margin: "64px auto 0",
              position: "relative",
            }}
          >
            <div
              style={{
                position: "absolute",
                inset: -1,
                background:
                  "linear-gradient(180deg, rgba(91,99,211,.35), transparent 30%)",
                borderRadius: 18,
                filter: "blur(2px)",
                pointerEvents: "none",
              }}
            />
            <div
              style={{
                position: "relative",
                background: "#0d0d0d",
                border: "1px solid #1e1e1e",
                borderRadius: 16,
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  height: 38,
                  borderBottom: "1px solid #1a1a1a",
                  display: "flex",
                  alignItems: "center",
                  gap: 7,
                  padding: "0 16px",
                  background: "#0f0f0f",
                }}
              >
                <span
                  style={{
                    width: 11,
                    height: 11,
                    borderRadius: "50%",
                    background: "#2a2a2a",
                  }}
                />
                <span
                  style={{
                    width: 11,
                    height: 11,
                    borderRadius: "50%",
                    background: "#2a2a2a",
                  }}
                />
                <span
                  style={{
                    width: 11,
                    height: 11,
                    borderRadius: "50%",
                    background: "#2a2a2a",
                  }}
                />
              </div>
              <LaunchVideo />
            </div>
          </div>
        </section>

        {/* ── STATS TILES ── */}
        <section style={{ borderTop: "1px solid #161616", background: "#0a0a0a" }}>
          <div
            className="ph-stats-grid ph-section"
            style={{ maxWidth: 1120, margin: "0 auto", padding: "56px 40px", display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 16 }}
          >
            {/* Posts published — dark */}
            <div style={{ background: "#111", border: "1px solid #1e1e1e", borderRadius: 16, padding: "32px 28px", display: "flex", flexDirection: "column", justifyContent: "flex-end", minHeight: 180 }}>
              <div style={{ fontSize: 56, fontWeight: 700, letterSpacing: "-0.04em", color: "#f2f2f2", lineHeight: 1 }}>
                <LiveStat value={publicStats?.published ?? null} label="" skeletonWidth={100} skeletonHeight={52} />
              </div>
              <p style={{ fontSize: 12, color: "#555", margin: "10px 0 0", letterSpacing: ".1em", textTransform: "uppercase", fontWeight: 600 }}>Posts published</p>
            </div>

            {/* Accounts connected — purple */}
            <div style={{ background: "#5b63d3", border: "1px solid #6b73e3", borderRadius: 16, padding: "32px 28px", display: "flex", flexDirection: "column", justifyContent: "flex-end", minHeight: 180 }}>
              <div style={{ fontSize: 56, fontWeight: 700, letterSpacing: "-0.03em", color: "#fff", lineHeight: 1 }}>
                <LiveStat value={publicStats?.accounts ?? null} label="" skeletonWidth={80} skeletonHeight={52} />
              </div>
              <p style={{ fontSize: 12, color: "#c4c7ff", margin: "10px 0 0", letterSpacing: ".08em", textTransform: "uppercase", fontWeight: 600 }}>Accounts connected</p>
            </div>

            {/* Platforms supported — teal */}
            <div style={{ background: "#0d2d2a", border: "1px solid #1a4a46", borderRadius: 16, padding: "32px 28px", display: "flex", flexDirection: "column", justifyContent: "space-between", minHeight: 180 }}>
              <div>
                <div style={{ fontSize: 56, fontWeight: 700, letterSpacing: "-0.03em", color: "#34d399", lineHeight: 1, marginBottom: 10 }}>{PLATFORMS_GRID.length}</div>
                <p style={{ fontSize: 12, color: "#6b9e98", margin: "0 0 14px", letterSpacing: ".08em", textTransform: "uppercase", fontWeight: 600 }}>Platforms supported</p>
                <div style={{ display: "flex", gap: 4, flexWrap: "nowrap", overflow: "hidden" }}>
                  {PLATFORMS_GRID.map((p) => (
                    <PlatformIcon key={p.platform} platform={p.platform} size={14} />
                  ))}
                </div>
              </div>
              <a
                href="https://github.com/punkpeye/awesome-mcp-servers"
                target="_blank"
                rel="noopener noreferrer"
                style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "#34d399", textDecoration: "none", background: "#34d39915", border: "1px solid #34d39930", borderRadius: 20, padding: "5px 12px", marginTop: 14, alignSelf: "flex-start" }}
              >
                <svg width="11" height="11" viewBox="0 0 24 24" fill="#f0a500"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" /></svg>
                Featured in awesome-mcp-servers
              </a>
            </div>
          </div>
          <style>{`
            @keyframes skel-pulse { 0%,100%{opacity:.5} 50%{opacity:1} }
            @media(max-width:768px){.ph-stats-grid{grid-template-columns:1fr !important}}
          `}</style>
        </section>

        {/* ── FEATURE BENTO ── */}
        <section
          id="feature-bento"
          style={{ borderTop: "1px solid #161616", background: "#0c0c0c" }}
        >
          <div
            className="ph-section"
            style={{ maxWidth: 1180, margin: "0 auto", padding: "96px 40px" }}
          >
            <div style={{ textAlign: "center", maxWidth: 680, margin: "0 auto 56px" }}>
              <p className="section-label" style={{ marginBottom: 14 }}>
                EVERY FORMAT, EVERY NETWORK
              </p>
              <h2
                style={{
                  fontSize: "clamp(28px, 4vw, 42px)",
                  fontWeight: 700,
                  letterSpacing: "-0.03em",
                  color: "#f2f2f2",
                  lineHeight: 1.15,
                  margin: "0 0 16px",
                }}
              >
                One composer. Every platform.
              </h2>
              <p style={{ color: "#888", fontSize: 17, lineHeight: 1.65, margin: 0 }}>
                Reels, carousels, threads, first comments, and bulk uploads all schedule
                from the same place and publish on time.
              </p>
            </div>

            <div className="ph-bento-grid">
              {FEATURE_BENTO.map((f) => (
                <div key={f.label} className="ph-bento-card scroll-hidden">
                  <div className="ph-bento-copy">
                    <span className="ph-bento-label mono">{f.label}</span>
                    <h3 className="ph-bento-title">{f.title}</h3>
                    <p className="ph-bento-desc">{f.desc}</p>
                  </div>
                  <div className="ph-bento-visual">{f.visual()}</div>
                </div>
              ))}
            </div>
          </div>

          <style>{`
            .ph-bento-grid {
              display: grid; grid-template-columns: 1fr 1fr; gap: 20px;
            }
            .ph-bento-card {
              background: #111111; border: 1px solid #1e1e1e; border-radius: 20px;
              padding: 28px 28px 0; display: flex; flex-direction: column;
              overflow: hidden; transition: border-color .2s, transform .2s;
            }
            .ph-bento-card:hover { border-color: #2e2e38; transform: translateY(-2px); }
            .ph-bento-copy { margin-bottom: 22px; }
            .ph-bento-label {
              font-size: 11px; letter-spacing: .14em; color: #8b91e8; font-weight: 600;
            }
            .ph-bento-title {
              font-size: 22px; font-weight: 700; letter-spacing: -0.02em; color: #f2f2f2;
              margin: 10px 0 10px; line-height: 1.25;
            }
            .ph-bento-desc {
              color: #888; font-size: 14.5px; line-height: 1.65; margin: 0;
            }
            /* Clip each live mockup to a consistent height and fade it into the card */
            .ph-bento-visual {
              position: relative; margin-top: auto; height: 300px; overflow: hidden;
              -webkit-mask-image: linear-gradient(#000 72%, transparent 100%);
              mask-image: linear-gradient(#000 72%, transparent 100%);
            }
            @media (max-width: 900px) {
              .ph-bento-grid { grid-template-columns: 1fr !important; }
            }
            @media (max-width: 560px) {
              .ph-bento-card { padding: 22px 20px 0; }
              .ph-bento-visual { height: 260px; }
            }
          `}</style>
        </section>

        {/* ── FEATURES ── */}
        <section
          id="features"
          className="ph-section"
          style={{ maxWidth: 1120, margin: "0 auto", padding: "104px 40px" }}
        >
          <div style={{ textAlign: "center", marginBottom: 48 }}>
            <span className="section-label">ALL FEATURES</span>
            <h2
              style={{
                fontSize: "clamp(26px, 3.4vw, 36px)",
                fontWeight: 700,
                letterSpacing: "-0.03em",
                margin: "16px 0 14px",
                color: "#f2f2f2",
                lineHeight: 1.15,
              }}
            >
              Explore the full toolkit
            </h2>
            <p
              style={{
                fontSize: 16,
                color: "#8a8a8a",
                maxWidth: 560,
                margin: "0 auto",
                lineHeight: 1.6,
              }}
            >
              A complete scheduling workflow built for creators and teams,
              without the manual grind.
            </p>
          </div>

          <div className="ph-feat-grid">
            {FEATURE_INDEX.map(({ icon, title, href, body, tag }) => (
              <Link key={title} href={href} className="ph-feat-card">
                <span className="ph-feat-top">
                  <span className="ph-feat-icon">{icon()}</span>
                  {tag && <span className="ph-feat-tag">{tag}</span>}
                  <svg
                    className="ph-feat-arrow"
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M7 17L17 7M9 7h8v8" />
                  </svg>
                </span>
                <h3 className="ph-feat-title">{title}</h3>
                <p className="ph-feat-body">{body}</p>
              </Link>
            ))}
          </div>

          <style>{`
            .ph-feat-grid {
              display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px;
            }
            .ph-feat-card {
              display: flex; flex-direction: column;
              background: #111111; border: 1px solid #1e1e1e; border-radius: 14px;
              padding: 20px 22px 22px; text-decoration: none;
              transition: border-color .18s, background .18s, transform .18s;
            }
            .ph-feat-card:hover {
              border-color: #32324a; background: #13131b; transform: translateY(-2px);
            }
            .ph-feat-top {
              display: flex; align-items: center; gap: 10px; margin-bottom: 14px;
            }
            .ph-feat-icon {
              width: 36px; height: 36px; border-radius: 10px; flex-shrink: 0;
              background: #17172a; border: 1px solid #26264a; color: #8b91e8;
              display: flex; align-items: center; justify-content: center;
            }
            .ph-feat-tag {
              font-family: 'JetBrains Mono', monospace; font-size: 9.5px; font-weight: 600;
              letter-spacing: .1em; color: #7f86d8; background: #1a1a2b;
              border: 1px solid #2a2a45; border-radius: 20px; padding: 3px 8px;
            }
            .ph-feat-arrow { margin-left: auto; color: #2f2f3a; transition: color .18s, transform .18s; }
            .ph-feat-card:hover .ph-feat-arrow { color: #8b91e8; transform: translate(2px, -2px); }
            .ph-feat-title {
              font-size: 16px; font-weight: 650; color: #ededed; margin: 0 0 7px;
              letter-spacing: -0.01em;
            }
            .ph-feat-body { font-size: 14px; color: #888; line-height: 1.55; margin: 0; }
            @media (max-width: 900px) { .ph-feat-grid { grid-template-columns: repeat(2, 1fr); } }
            @media (max-width: 600px) { .ph-feat-grid { grid-template-columns: 1fr; } }
          `}</style>
        </section>

        {/* ── MCP / AI AGENTS ── */}
        <section
          style={{ borderTop: "1px solid #161616", background: "#0c0c0c" }}
        >
          <div
            className="ph-section"
            style={{ maxWidth: 1180, margin: "0 auto", padding: "104px 40px" }}
          >
            <div className="ph-glow-panel">
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 80,
                alignItems: "center",
              }}
              className="ph-feature-detail-row"
            >
              {/* Left — copy */}
              <div>
                <span className="section-label scroll-hidden d1">
                  AI-NATIVE
                </span>
                <h2
                  className="scroll-hidden d2"
                  style={{
                    fontSize: 44,
                    fontWeight: 700,
                    letterSpacing: "-0.03em",
                    margin: "16px 0 16px",
                    color: "#f2f2f2",
                    lineHeight: 1.1,
                  }}
                >
                  Use with Claude,
                  <br />
                  Cursor, or any AI agent.
                </h2>
                <p
                  className="scroll-hidden d3"
                  style={{
                    color: "#888",
                    fontSize: 17,
                    lineHeight: 1.7,
                    margin: "0 0 32px",
                  }}
                >
                  Posthive speaks MCP the Model Context Protocol. Connect your
                  AI agent once and let it draft, schedule, and manage posts
                  across all your accounts without leaving the chat.
                </p>
                <div
                  className="scroll-hidden d4"
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 12,
                    marginBottom: 36,
                  }}
                >
                  {[
                    "Schedule posts from Claude or Cursor",
                    "Approve drafts without opening the app",
                    "Works with any MCP-compatible client",
                    "Pro & Team plans one URL to connect",
                  ].map((item) => (
                    <div
                      key={item}
                      style={{ display: "flex", alignItems: "center", gap: 10 }}
                    >
                      <svg
                        width="18"
                        height="18"
                        viewBox="0 0 18 18"
                        fill="none"
                      >
                        <circle
                          cx="9"
                          cy="9"
                          r="9"
                          fill="#5b63d3"
                          fillOpacity=".15"
                        />
                        <path
                          d="M5.5 9l2.5 2.5 4.5-5"
                          stroke="#5b63d3"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <span style={{ color: "#ccc", fontSize: 15 }}>
                        {item}
                      </span>
                    </div>
                  ))}
                </div>
                <a
                  href="/docs#mcp-overview"
                  className="scroll-hidden d5"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                    background: "#fff",
                    color: "#0a0a0a",
                    padding: "11px 22px",
                    borderRadius: 8,
                    fontWeight: 600,
                    fontSize: 14,
                    textDecoration: "none",
                  }}
                >
                  Read MCP docs
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                    <path
                      d="M2 7h10M7 2l5 5-5 5"
                      stroke="#0a0a0a"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </a>
              </div>
              {/* Right — code snippet */}
              <div
                className="scroll-hidden d3"
                style={{
                  background: "#111",
                  border: "1px solid #1e1e1e",
                  borderRadius: 16,
                  padding: "28px 32px",
                  fontFamily: "'JetBrains Mono', monospace",
                  fontSize: 13,
                  lineHeight: 1.7,
                  color: "#ccc",
                }}
              >
                <div style={{ display: "flex", gap: 6, marginBottom: 20 }}>
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: "50%",
                      background: "#333",
                      display: "inline-block",
                    }}
                  />
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: "50%",
                      background: "#333",
                      display: "inline-block",
                    }}
                  />
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: "50%",
                      background: "#333",
                      display: "inline-block",
                    }}
                  />
                </div>
                <div style={{ marginBottom: 16 }}>
                  <span style={{ color: "#5b63d3" }}>
                    # Claude Code — one command
                  </span>
                </div>
                <div style={{ marginBottom: 24 }}>
                  <span style={{ color: "#888" }}>$ </span>
                  <span style={{ color: "#f2f2f2" }}>
                    claude mcp add posthive \
                  </span>
                  <br />
                  <span style={{ color: "#f2f2f2" }}>
                    &nbsp;&nbsp;--transport http \
                  </span>
                  <br />
                  <span style={{ color: "#f2f2f2" }}>
                    &nbsp;&nbsp;--url https://api.posthive.co/mcp/
                    <span style={{ color: "#5b63d3" }}>ph_your_key</span>
                  </span>
                </div>
                <div
                  style={{
                    borderTop: "1px solid #1e1e1e",
                    paddingTop: 16,
                    color: "#888",
                  }}
                >
                  <span style={{ color: "#5b63d3" }}>
                    # Or connect via claude.ai
                  </span>
                  <br />
                  <span>Settings → Connectors → Add custom</span>
                  <br />
                  <span style={{ color: "#f2f2f2" }}>
                    https://api.posthive.co/mcp
                  </span>
                </div>
              </div>
            </div>
            </div>
          </div>
          <style>{`
            .ph-glow-panel {
              position: relative; border-radius: 28px; padding: 56px;
              background:
                linear-gradient(#0e0e14, #0e0e14) padding-box,
                linear-gradient(135deg, #5b63d3, #8b5cf6 45%, #2a2a3a 100%) border-box;
              border: 1px solid transparent;
            }
            .ph-glow-panel::before {
              content: ""; position: absolute; inset: 0; border-radius: 28px;
              background: radial-gradient(60% 50% at 50% 0%, rgba(91,99,211,.16), transparent 70%);
              pointer-events: none;
            }
            .ph-glow-panel > * { position: relative; }
            @media (max-width: 900px) { .ph-glow-panel { padding: 36px 24px; border-radius: 22px; } }
          `}</style>
        </section>

        {/* ── PLATFORMS ── */}
        <section
          style={{ borderTop: "1px solid #161616", background: "#0c0c0c" }}
        >
          <div
            className="ph-section"
            style={{ maxWidth: 1060, margin: "0 auto", padding: "104px 40px" }}
          >
            <div style={{ textAlign: "center", marginBottom: 48 }}>
              <span className="section-label">SUPPORTED PLATFORMS</span>
              <h2
                style={{
                  fontSize: "clamp(28px, 4vw, 42px)",
                  fontWeight: 700,
                  letterSpacing: "-0.03em",
                  margin: "16px 0 14px",
                  color: "#f2f2f2",
                  lineHeight: 1.15,
                }}
              >
                Schedule posts for
                <br />
                every social platform
              </h2>
              <p
                style={{
                  fontSize: 17,
                  color: "#8a8a8a",
                  maxWidth: 520,
                  margin: "0 auto",
                  lineHeight: 1.6,
                }}
              >
                Pick a platform and see how Posthive plans, adapts and publishes
                your content.
              </p>
            </div>

            {/* Tile grid — hovering a tile swaps the caption underneath */}
            <div className="ph-plat-grid">
              {PLATFORMS_GRID.map((p, i) => (
                <Link
                  key={p.platform}
                  href={`/platforms/${p.platform}`}
                  className="ph-plat-tile"
                  data-active={i === activePlatform ? "true" : undefined}
                  onMouseEnter={() => setActivePlatform(i)}
                  onFocus={() => setActivePlatform(i)}
                >
                  <PlatformIcon platform={p.platform} size={26} />
                  <span className="ph-plat-name">{p.name}</span>
                </Link>
              ))}
              <a
                href="mailto:guna@posthive.co?subject=Platform%20Request"
                className="ph-plat-tile ph-plat-tile-request"
              >
                <span className="ph-plat-plus">+</span>
                <span className="ph-plat-name">Request</span>
              </a>
            </div>

            <p className="ph-plat-caption">
              <strong style={{ color: "#ededed", fontWeight: 700 }}>
                {PLATFORMS_GRID[activePlatform].name} scheduling
              </strong>{" "}
              {PLATFORMS_GRID[activePlatform].meta}
            </p>

            {/* Agents and automation that drive it */}
            <p
              style={{
                textAlign: "center",
                fontSize: 14,
                color: "#777",
                margin: "56px 0 18px",
              }}
            >
              And the agents you already use
            </p>
            <div className="ph-tool-grid">
              {AGENT_TOOLS.map((t) => (
                <span key={t.domain} className="ph-tool-tile">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={agentToolIcon(t)}
                    alt=""
                    width={22}
                    height={22}
                    loading="lazy"
                    style={{ borderRadius: 5 }}
                  />
                  <span className="ph-plat-name">{t.name}</span>
                </span>
              ))}
              <Link href="/docs" className="ph-tool-tile">
                <span className="ph-plat-plus" style={{ fontSize: 15 }}>
                  API
                </span>
                <span className="ph-plat-name">REST &amp; MCP</span>
              </Link>
            </div>
          </div>

          <style>{`
            .ph-plat-grid {
              display: grid; grid-template-columns: repeat(6, 1fr);
              border: 1px solid #1e1e1e; border-radius: 16px; overflow: hidden;
              background: #0e0e12;
            }
            .ph-plat-tile {
              display: flex; flex-direction: column; align-items: center;
              justify-content: center; gap: 10px; padding: 22px 8px;
              border-right: 1px solid #1a1a1a; border-bottom: 1px solid #1a1a1a;
              text-decoration: none; transition: background .16s;
            }
            .ph-plat-tile:hover, .ph-plat-tile[data-active="true"] { background: #17171f; }
            .ph-plat-name {
              font-size: 12.5px; color: #9a9a9a; text-align: center; line-height: 1.3;
            }
            .ph-plat-tile:hover .ph-plat-name,
            .ph-plat-tile[data-active="true"] .ph-plat-name { color: #ededed; }
            .ph-plat-tile-request { border-style: dashed; border-color: #2c2448; }
            .ph-plat-plus {
              width: 26px; height: 26px; display: flex; align-items: center;
              justify-content: center; font-size: 18px; color: #8b91e8;
            }
            .ph-plat-caption {
              text-align: center; font-size: 14px; color: #8a8a8a;
              margin: 22px auto 0; max-width: 520px; line-height: 1.6; min-height: 44px;
            }
            .ph-tool-grid {
              display: grid; grid-template-columns: repeat(3, 1fr);
              border: 1px solid #1e1e1e; border-radius: 16px; overflow: hidden;
              background: #0e0e12;
            }
            .ph-tool-tile {
              display: flex; flex-direction: column; align-items: center;
              justify-content: center; gap: 9px; padding: 20px 8px;
              border-right: 1px solid #1a1a1a; border-bottom: 1px solid #1a1a1a;
              text-decoration: none; transition: background .16s;
            }
            .ph-tool-tile:hover { background: #17171f; }
            .ph-tool-tile:hover .ph-plat-name { color: #ededed; }
            @media (min-width: 721px) {
              .ph-tool-grid { grid-template-columns: repeat(5, 1fr); }
            }
            @media (max-width: 900px) {
              .ph-plat-grid { grid-template-columns: repeat(4, 1fr); }
            }
            @media (max-width: 560px) {
              .ph-plat-grid { grid-template-columns: repeat(3, 1fr); }
              .ph-tool-grid { grid-template-columns: repeat(2, 1fr); }
              .ph-plat-tile { padding: 18px 6px; }
            }
          `}</style>
        </section>

        {/* ── HOW IT WORKS ── */}
        <section
          id="how"
          className="ph-section"
          style={{ maxWidth: 1120, margin: "0 auto", padding: "104px 40px" }}
        >
          <div style={{ textAlign: "center", marginBottom: 56 }}>
            <span className="section-label">HOW IT WORKS</span>
            <h2
              style={{
                fontSize: "clamp(28px, 4vw, 42px)",
                fontWeight: 700,
                letterSpacing: "-0.03em",
                margin: "16px 0 14px",
                color: "#f2f2f2",
                lineHeight: 1.15,
              }}
            >
              From zero to scheduled in minutes
            </h2>
            <p style={{ fontSize: 17, color: "#8a8a8a", maxWidth: 520, margin: "0 auto", lineHeight: 1.6 }}>
              Three steps, once. After that it runs on its own.
            </p>
          </div>

          <div className="ph-how-grid">
            {/* 01 — connect */}
            <div className="ph-step scroll-hidden d1">
              <div className="ph-step-visual">
                <div className="ph-step-icons">
                  {["instagram", "youtube", "linkedin", "bluesky", "threads"].map((p) => (
                    <span key={p} className="ph-step-chip">
                      <PlatformIcon platform={p} size={17} />
                    </span>
                  ))}
                </div>
                <span className="ph-step-ok">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#0a0a0a" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 6L9 17l-5-5" />
                  </svg>
                  Connected
                </span>
              </div>
              <span className="ph-step-n mono">01</span>
              <h3 className="ph-step-title">Connect your accounts</h3>
              <p className="ph-step-desc">
                Authenticate every network in a couple of clicks. OAuth, with
                tokens encrypted at rest.
              </p>
            </div>

            {/* 02 — compose */}
            <div className="ph-step scroll-hidden d2">
              <div className="ph-step-visual">
                <div className="ph-step-compose">
                  <span className="ph-step-line" style={{ width: "92%" }} />
                  <span className="ph-step-line" style={{ width: "74%" }} />
                  <span className="ph-step-line ph-step-line-accent" style={{ width: "45%" }} />
                </div>
                <div className="ph-step-tabs">
                  {["instagram", "linkedin", "bluesky"].map((p, i) => (
                    <span key={p} className="ph-step-tab" data-on={i === 0 ? "true" : undefined}>
                      <PlatformIcon platform={p} size={13} />
                      {i === 0 ? "edited" : "synced"}
                    </span>
                  ))}
                </div>
              </div>
              <span className="ph-step-n mono">02</span>
              <h3 className="ph-step-title">Compose &amp; tailor</h3>
              <p className="ph-step-desc">
                Write once, then fine-tune the copy and media per platform.
                Preview exactly what each network will show.
              </p>
            </div>

            {/* 03 — schedule */}
            <div className="ph-step scroll-hidden d3">
              <div className="ph-step-visual">
                <div className="ph-step-when">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#8b91e8" strokeWidth="2" strokeLinecap="round">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 7v5l3 2" />
                  </svg>
                  <span style={{ color: "#ededed", fontWeight: 600 }}>Tue 9:00 AM</span>
                  <span className="ph-step-pill">Scheduled</span>
                </div>
                <div className="ph-step-when" style={{ opacity: 0.55 }}>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#4ade80" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 6L9 17l-5-5" />
                  </svg>
                  <span style={{ color: "#b4b4b4" }}>Mon 9:00 AM</span>
                  <span className="ph-step-pill ph-step-pill-done">Published</span>
                </div>
              </div>
              <span className="ph-step-n mono">03</span>
              <h3 className="ph-step-title">Set it and forget it</h3>
              <p className="ph-step-desc">
                Pick a date and time. Posthive fires on the second, retries on
                failure, and lets you drag to reschedule.
              </p>
            </div>
          </div>

          <style>{`
            .ph-how-grid {
              display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px;
            }
            .ph-step {
              position: relative; background: #111111; border: 1px solid #1e1e1e;
              border-radius: 18px; padding: 0 28px 28px; overflow: hidden;
              transition: border-color .2s;
            }
            .ph-step:hover { border-color: #2c2c38; }
            /* Arrow between steps, desktop only */
            .ph-step:not(:last-child)::after {
              content: ""; position: absolute; top: 96px; right: -14px; width: 8px; height: 8px;
              border-top: 1.5px solid #333; border-right: 1.5px solid #333;
              transform: rotate(45deg); z-index: 2;
            }
            .ph-step-visual {
              margin: 0 -28px 22px; padding: 26px 28px; min-height: 142px;
              background: linear-gradient(180deg, #14141c, #111118);
              border-bottom: 1px solid #1d1d26;
              display: flex; flex-direction: column; justify-content: center; gap: 12px;
            }
            .ph-step-icons { display: flex; gap: 7px; }
            .ph-step-chip {
              width: 32px; height: 32px; border-radius: 9px; background: #191922;
              border: 1px solid #262633; display: flex; align-items: center; justify-content: center;
            }
            .ph-step-ok {
              align-self: flex-start; display: inline-flex; align-items: center; gap: 5px;
              background: #4ade80; color: #0a2616; font-size: 11px; font-weight: 700;
              padding: 3px 9px; border-radius: 20px;
            }
            .ph-step-compose { display: flex; flex-direction: column; gap: 7px; }
            .ph-step-line { height: 7px; border-radius: 4px; background: #23232e; display: block; }
            .ph-step-line-accent { background: #3a3a66; }
            .ph-step-tabs { display: flex; gap: 6px; flex-wrap: wrap; }
            .ph-step-tab {
              display: inline-flex; align-items: center; gap: 5px; font-size: 10.5px;
              color: #777; background: #191922; border: 1px solid #262633;
              border-radius: 20px; padding: 3px 8px;
            }
            .ph-step-tab[data-on="true"] { color: #c9cdf5; border-color: #3a3a66; background: #1b1b2b; }
            .ph-step-when {
              display: flex; align-items: center; gap: 8px; font-size: 12.5px;
              background: #191922; border: 1px solid #262633; border-radius: 10px;
              padding: 8px 11px;
            }
            .ph-step-pill {
              margin-left: auto; font-size: 10px; font-weight: 700; padding: 2px 8px;
              border-radius: 20px; background: #2a2a4a; color: #a9afff;
            }
            .ph-step-pill-done { background: #11301f; color: #4ade80; }
            .ph-step-n {
              display: inline-block; font-size: 12px; font-weight: 600; color: #8b91e8;
              border: 1px solid #26264a; background: #17172a; border-radius: 8px;
              padding: 4px 9px;
            }
            .ph-step-title {
              font-size: 19px; font-weight: 700; color: #ededed; margin: 16px 0 10px;
              letter-spacing: -0.015em;
            }
            .ph-step-desc { font-size: 14.5px; color: #888; line-height: 1.65; margin: 0; }
            @media (max-width: 900px) {
              .ph-how-grid { grid-template-columns: 1fr !important; }
              .ph-step:not(:last-child)::after { display: none; }
            }
          `}</style>
        </section>

        {/* ── FOUNDER ── */}
        <section
          className="ph-section"
          style={{ padding: "0 40px 80px", maxWidth: 680, margin: "0 auto" }}
        >
          <div
            style={{
              background: "#111111",
              border: "1px solid #1e1e1e",
              borderRadius: 20,
              padding: "40px 36px",
              textAlign: "center",
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/founder.jpg"
              alt="Guna, founder of Posthive"
              width={72}
              height={72}
              style={{
                borderRadius: "50%",
                border: "3px solid #2a2a2a",
                display: "block",
                margin: "0 auto 16px",
              }}
            />
            <p
              style={{
                fontSize: 18,
                fontWeight: 700,
                color: "#ededed",
                margin: "0 0 4px",
              }}
            >
              Hey, I&apos;m Guna
            </p>
            <p
              className="mono"
              style={{ fontSize: 13, color: "#888", margin: "0 0 24px" }}
            >
              frontend dev by day · indie builder by night
            </p>
            <div
              style={{
                textAlign: "left",
                display: "flex",
                flexDirection: "column",
                gap: 14,
              }}
            >
              <p
                style={{
                  fontSize: 14.5,
                  color: "#888",
                  lineHeight: 1.7,
                  margin: 0,
                }}
              >
                I was building in public sharing updates on Bluesky, Threads,
                LinkedIn, and Mastodon at the same time. Copy-pasting the same
                post into five different apps every single day.
              </p>
              <p
                style={{
                  fontSize: 14.5,
                  color: "#888",
                  lineHeight: 1.7,
                  margin: 0,
                }}
              >
                Every tool I tried was either too expensive, too bloated, or
                didn&apos;t support the platforms I actually used. None of them
                felt like they were built for indie builders.
              </p>
              <p
                style={{
                  fontSize: 14.5,
                  color: "#888",
                  lineHeight: 1.7,
                  margin: 0,
                }}
              >
                So I built Posthive focused on the platforms that matter to
                creators. Schedule once, post everywhere.
              </p>
              <p
                style={{
                  fontSize: 14.5,
                  color: "#ededed",
                  lineHeight: 1.7,
                  margin: 0,
                  fontWeight: 500,
                }}
              >
                if it saves you time too, that&apos;s the whole point.
              </p>
            </div>
            <a
              href="https://x.com/gunaa_dev"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                marginTop: 24,
                fontSize: 13,
                fontWeight: 500,
                color: "#888",
                padding: "7px 14px",
                borderRadius: 8,
                border: "1px solid #2a2a2a",
              }}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.737-8.835L1.254 2.25H8.08l4.253 5.622 5.911-5.622zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
              </svg>
              @gunaa_dev
            </a>
          </div>
        </section>

        {/* ── PRICING ── */}
        <section
          id="pricing"
          style={{ borderTop: "1px solid #161616", background: "#0c0c0c" }}
        >
          <div
            className="ph-section"
            style={{ maxWidth: 1120, margin: "0 auto", padding: "104px 40px" }}
          >
            <div style={{ textAlign: "center", marginBottom: 60 }}>
              <span className="section-label">PRICING</span>
              <h2
                style={{
                  fontSize: 44,
                  fontWeight: 700,
                  letterSpacing: "-0.03em",
                  margin: "16px 0 14px",
                  color: "#f2f2f2",
                }}
              >
                Simple, transparent pricing
              </h2>
              <p style={{ fontSize: 17, color: "#8a8a8a", margin: "0 0 20px" }}>
                Start free. Upgrade when you&apos;re ready. No hidden fees, no
                per-channel tax.
              </p>
              {/* Billing interval toggle */}
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "center",
                  alignItems: "center",
                  gap: 10,
                  marginBottom: 28,
                }}
              >
                <div
                  style={{
                    display: "inline-flex",
                    padding: 3,
                    borderRadius: 10,
                    backgroundColor: "#111",
                    border: "1px solid #2a2a2a",
                  }}
                >
                  {(
                    [
                      { label: "Monthly", val: "monthly" as const },
                      { label: "Yearly", val: "yearly" as const },
                    ]
                  ).map(({ label, val }) => (
                    <button
                      key={label}
                      onClick={() => setBillingInterval(val)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "5px 16px",
                        borderRadius: 7,
                        fontSize: 13,
                        fontWeight: 500,
                        border: "none",
                        cursor: "pointer",
                        backgroundColor: billingInterval === val ? "#ffffff" : "transparent",
                        color: billingInterval === val ? "#0a0a0a" : "#555",
                        transition: "all 0.15s",
                      }}
                    >
                      {label}
                      {val === "yearly" && (
                        <span style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: "2px 7px",
                          borderRadius: 999,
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
                <div
                  style={{
                    display: "inline-flex",
                    padding: 3,
                    borderRadius: 10,
                    backgroundColor: "#111",
                    border: "1px solid #2a2a2a",
                  }}
                >
                  {(
                    [
                      { label: "INR ₹", val: true },
                      { label: "USD $", val: false },
                    ] as const
                  ).map(({ label, val }) => (
                    <button
                      key={label}
                      onClick={() => setIsIndia(val)}
                      style={{
                        padding: "5px 16px",
                        borderRadius: 7,
                        fontSize: 13,
                        fontWeight: 500,
                        border: "none",
                        cursor: "pointer",
                        backgroundColor: isIndia === val ? "#ffffff" : "transparent",
                        color: isIndia === val ? "#0a0a0a" : "#555",
                        transition: "all 0.15s",
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {/* <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 0,
                  border: "1px solid #2a2a2a",
                  borderRadius: 12,
                  overflow: "hidden",
                  fontSize: 13.5,
                }}
              >
                <span
                  style={{
                    padding: "10px 20px",
                    background: "#111",
                    color: "#666",
                  }}
                >
                  7 channels on Buffer:{" "}
                  <span style={{ color: "#ef4444", fontWeight: 600 }}>
                    $42/mo
                  </span>
                </span>
                <span
                  style={{
                    padding: "10px 20px",
                    background: "#17172a",
                    color: "#9ba2ee",
                    borderLeft: "1px solid #2a2a2a",
                    borderRight: "1px solid #2a2a2a",
                    fontWeight: 600,
                  }}
                >
                  Posthive: $9/mo
                </span>
                <span
                  style={{
                    padding: "10px 20px",
                    background: "#111",
                    color: "#555",
                  }}
                >
                  Same channels.
                </span>
              </div> */}
            </div>
            <div
              className="ph-pricing-grid"
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, 1fr)",
                gap: 18,
                alignItems: "start",
              }}
            >
              {PLANS.map((plan) => (
                <div
                  key={plan.id}
                  className={plan.popular ? "ph-plan-card-pro" : plan.id === "team" ? "ph-plan-card-team" : "ph-plan-card"}
                >
                  {plan.popular && (
                    <div
                      className="mono"
                      style={{
                        position: "absolute",
                        top: -11,
                        left: "50%",
                        transform: "translateX(-50%)",
                        background: "#5b63d3",
                        color: "#fff",
                        fontSize: 10.5,
                        fontWeight: 700,
                        letterSpacing: ".1em",
                        padding: "4px 12px",
                        borderRadius: 999,
                        whiteSpace: "nowrap",
                      }}
                    >
                      MOST POPULAR
                    </div>
                  )}
                  <div>
                    <h3
                      style={{
                        fontSize: 19,
                        fontWeight: 600,
                        margin: "0 0 6px",
                        color: "#ededed",
                      }}
                    >
                      {plan.name}
                    </h3>
                    <p
                      style={{
                        fontSize: 13.5,
                        color: "#888",
                        margin: 0,
                        lineHeight: 1.5,
                      }}
                    >
                      {plan.desc}
                    </p>
                  </div>
                  <div style={{ marginBottom: 4 }}>
                    <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                      <span
                        style={{
                          fontSize: 44,
                          fontWeight: 800,
                          color: "#f2f2f2",
                          letterSpacing: "-0.03em",
                        }}
                      >
                        {billingInterval === "yearly"
                          ? isIndia ? plan.inrYearly : plan.usdYearly
                          : isIndia ? plan.inr : plan.usd}
                      </span>
                      <span style={{ fontSize: 14, color: "#555", marginLeft: 4 }}>
                        {billingInterval === "yearly" ? "/yr" : "/mo"} ·{" "}
                        {billingInterval === "yearly"
                          ? isIndia ? `≈ ${plan.usdYearly}` : `≈ ${plan.inrYearly}`
                          : isIndia ? `≈ ${plan.usd}` : `≈ ${plan.inr}`}
                      </span>
                    </div>
                    {billingInterval === "yearly" && (
                      <div style={{ fontSize: 12, fontWeight: 700, color: "#4ade80", marginTop: 4 }}>2 months free</div>
                    )}
                  </div>
                  <Link
                    href={ctaHref}
                    className={plan.popular ? "ph-plan-btn-pro" : plan.id === "team" ? "ph-plan-btn-team" : "ph-plan-btn"}
                  >
                    {user ? "Go to scheduler" : "Get started"}
                  </Link>
                  {plan.inherits && (
                    <div style={{ fontSize: 13, fontWeight: 700, color: "#ededed", marginBottom: 14 }}>
                      Everything in {plan.inherits}, plus:
                    </div>
                  )}
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 10,
                    }}
                  >
                    {plan.highlights.map((f) => (
                      <div key={f.text}>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 10,
                          }}
                        >
                          <span
                            style={{
                              fontSize: 14,
                              color: f.included ? "#4ade80" : "#333",
                              flexShrink: 0,
                            }}
                          >
                            {f.included ? "✓" : "—"}
                          </span>
                          <span
                            style={{
                              fontSize: 13.5,
                              color: f.included
                                ? plan.popular
                                  ? "#cfcfcf"
                                  : "#b4b4b4"
                                : "#444",
                            }}
                          >
                            {f.text}
                          </span>
                        </div>
                        {"tools" in f && f.tools && (
                          <div style={{ display: "flex", alignItems: "center", marginTop: 8, marginLeft: 24 }}>
                            {f.tools.map((t, i) => (
                              <span
                                key={t.domain}
                                title={t.name}
                                style={{
                                  width: 28, height: 28, borderRadius: "50%", background: "#1a1a1a",
                                  border: "2px solid #111", display: "inline-flex", flexShrink: 0,
                                  alignItems: "center", justifyContent: "center",
                                  marginLeft: i === 0 ? 0 : -8, position: "relative",
                                  zIndex: f.tools.length - i,
                                }}
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={agentToolIcon(t)}
                                  width={17} height={17} alt={t.name} loading="lazy"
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
              ))}
            </div>
            {/* Every plan includes — shared features, said once */}
            <div
              style={{
                background: "#0e0e14",
                border: "1px solid #222",
                borderRadius: 18,
                padding: "30px 34px",
                marginTop: 28,
              }}
            >
              <div style={{ fontSize: 16, fontWeight: 700, color: "#ededed", marginBottom: 20 }}>
                Every plan includes
              </div>
              <div className="ph-included-grid">
                {INCLUDED_IN_ALL.map((item) => (
                  <div key={item} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#4ade80" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                      <path d="M20 6L9 17l-5-5" />
                    </svg>
                    <span style={{ fontSize: 13.5, color: "#b4b4b4" }}>{item}</span>
                  </div>
                ))}
              </div>
            </div>

            <p
              className="mono"
              style={{
                textAlign: "center",
                marginTop: 28,
                fontSize: 12,
                color: "#555",
              }}
            >
              * The 100/mo cap and no-link restriction are X API limitations,
              not Posthive limitations.
            </p>
          </div>

          <style>{`
            .ph-included-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 13px 24px; }
            @media (max-width: 900px) { .ph-included-grid { grid-template-columns: repeat(2, 1fr); } }
            @media (max-width: 600px) { .ph-included-grid { grid-template-columns: 1fr; } }
          `}</style>
        </section>

        {/* ── TESTIMONIALS ── */}
        <section style={{ borderTop: "1px solid #161616", background: "#0a0a0a" }}>
          <div className="ph-section" style={{ maxWidth: 1000, margin: "0 auto", padding: "88px 40px" }}>
            <div style={{ textAlign: "center", marginBottom: 44 }}>
              <p className="section-label" style={{ marginBottom: 12 }}>WHAT PEOPLE SAY</p>
              <h2 style={{ fontSize: "clamp(26px, 4vw, 38px)", fontWeight: 700, letterSpacing: "-0.03em", color: "#ededed", margin: 0 }}>
                Loved by creators &amp; teams
              </h2>
            </div>

            <div
              className="ph-quote-grid"
              style={{ columnCount: Math.min(TESTIMONIALS.length, 3) }}
            >
              {TESTIMONIALS.map((t) => (
                <figure key={t.name} className="ph-quote-card">
                  <div style={{ display: "flex", gap: 4, marginBottom: 18 }}>
                    {[...Array(5)].map((_, i) => (
                      <svg key={i} width="16" height="16" viewBox="0 0 24 24" fill="#f59e0b">
                        <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                      </svg>
                    ))}
                  </div>

                  {/* Short quotes get larger type so a one-liner card doesn't read as empty */}
                  <blockquote
                    style={{
                      fontSize: t.full.length < 90 ? 21 : 16,
                      color: "#ccc",
                      lineHeight: 1.7,
                      margin: "0 0 26px",
                    }}
                  >
                    &ldquo;{t.full}&rdquo;
                  </blockquote>

                  <figcaption style={{ display: "flex", alignItems: "center", gap: 13 }}>
                    {t.avatar ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={t.avatar}
                        alt={t.name}
                        width={42}
                        height={42}
                        style={{ borderRadius: "50%", objectFit: "cover", flexShrink: 0 }}
                      />
                    ) : (
                      <span
                        aria-hidden
                        style={{
                          width: 42,
                          height: 42,
                          flexShrink: 0,
                          borderRadius: "50%",
                          background: "#1d1d2b",
                          border: "1px solid #2e2e40",
                          color: "#9ba2ee",
                          fontWeight: 700,
                          fontSize: 17,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        {t.name.charAt(0)}
                      </span>
                    )}
                    <div style={{ minWidth: 0 }}>
                      <p style={{ margin: 0, fontWeight: 700, color: "#ededed", fontSize: 14.5 }}>{t.name}</p>
                      <p style={{ margin: 0, fontSize: 12.5, color: "#555" }}>
                        {t.role}
                        {t.source && (
                          <>
                            {" · "}
                            <a
                              href={t.source.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{ color: "#6f77cf" }}
                            >
                              via {t.source.label}
                            </a>
                          </>
                        )}
                      </p>
                    </div>
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>

          <style>{`
            /* Masonry via CSS multi-column: cards size to their own content and
               pack tightly instead of stretching to a shared row height. */
            .ph-quote-grid { column-gap: 20px; }
            .ph-quote-card {
              break-inside: avoid; -webkit-column-break-inside: avoid;
              margin: 0 0 20px; background: #111; border: 1px solid #222;
              border-radius: 18px; padding: 30px 32px;
              transition: border-color .2s;
            }
            .ph-quote-card:hover { border-color: #2e2e38; }
            @media (max-width: 1000px) { .ph-quote-grid { column-count: 2 !important; } }
            @media (max-width: 720px) { .ph-quote-grid { column-count: 1 !important; } }
          `}</style>
        </section>

        {/* ── FAQ ── */}
        <section
          id="faq"
          style={{ borderTop: "1px solid #161616", background: "#0c0c0c" }}
        >
          <div
            className="ph-section"
            style={{ maxWidth: 820, margin: "0 auto", padding: "96px 40px" }}
          >
            <div style={{ textAlign: "center", marginBottom: 44 }}>
              <span className="section-label">FAQ</span>
              <h2
                style={{
                  fontSize: "clamp(26px, 3.6vw, 38px)",
                  fontWeight: 700,
                  letterSpacing: "-0.03em",
                  margin: "16px 0 14px",
                  color: "#f2f2f2",
                  lineHeight: 1.15,
                }}
              >
                Questions, answered
              </h2>
              <p style={{ fontSize: 16, color: "#8a8a8a", margin: 0, lineHeight: 1.6 }}>
                Still stuck?{" "}
                <a href="mailto:guna@posthive.co" style={{ color: "#8b91e8" }}>
                  Email me
                </a>{" "}
                and you will get a reply from the person who built it.
              </p>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {LANDING_FAQ.map((item, i) => (
                <div key={item.q} className="ph-faq-item" data-open={openFaq === i ? "true" : undefined}>
                  <button
                    className="ph-faq-q"
                    onClick={() => setOpenFaq(openFaq === i ? null : i)}
                    aria-expanded={openFaq === i}
                  >
                    <span>{item.q}</span>
                    <svg
                      className="ph-faq-chev"
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M6 9l6 6 6-6" />
                    </svg>
                  </button>
                  {openFaq === i && <div className="ph-faq-a">{item.a}</div>}
                </div>
              ))}
            </div>
          </div>

          <style>{`
            .ph-faq-item {
              background: #111111; border: 1px solid #1e1e1e; border-radius: 14px;
              overflow: hidden; transition: border-color .18s, background .18s;
            }
            .ph-faq-item:hover { border-color: #2c2c38; }
            .ph-faq-item[data-open="true"] { border-color: #2e2e48; background: #121219; }
            .ph-faq-q {
              width: 100%; display: flex; align-items: center; justify-content: space-between;
              gap: 16px; background: none; border: none; cursor: pointer; text-align: left;
              padding: 18px 22px; font-size: 15.5px; font-weight: 600; color: #ededed;
              font-family: inherit;
            }
            .ph-faq-chev { color: #555; flex-shrink: 0; transition: transform .18s, color .18s; }
            .ph-faq-item[data-open="true"] .ph-faq-chev { transform: rotate(180deg); color: #8b91e8; }
            .ph-faq-a {
              padding: 0 22px 20px; font-size: 14.5px; color: #8d8d8d; line-height: 1.75;
            }
            .ph-faq-a a { color: #8b91e8; }
          `}</style>
        </section>

        {/* ── FINAL CTA ── */}
        <section
          style={{ borderTop: "1px solid #161616", background: "#0c0c0c" }}
        >
          <div
            className="ph-section"
            style={{ maxWidth: 1180, margin: "0 auto", padding: "104px 40px" }}
          >
            <div className="ph-glow-panel ph-cta-panel">
              {/* Platform icons — the promise, shown not told */}
              <div className="ph-cta-icons">
                {PLATFORMS_GRID.map((p) => (
                  <span key={p.platform} className="ph-cta-icon">
                    <PlatformIcon platform={p.platform} size={18} />
                  </span>
                ))}
              </div>

              <h2
                style={{
                  fontSize: "clamp(32px, 5vw, 52px)",
                  fontWeight: 800,
                  letterSpacing: "-0.035em",
                  color: "#f4f4f4",
                  margin: "0 0 18px",
                  lineHeight: 1.06,
                }}
              >
                Stop switching tabs.
                <br />
                <span style={{ color: "#8b8b8b" }}>
                  Start posting consistently.
                </span>
              </h2>

              <p
                style={{
                  fontSize: 17,
                  color: "#9a9a9a",
                  lineHeight: 1.65,
                  margin: "0 auto 34px",
                  maxWidth: 520,
                }}
              >
                One composer for {PLATFORMS_GRID.length} platforms. Schedule your
                first post in under two minutes.
              </p>

              <div
                style={{
                  display: "flex",
                  gap: 14,
                  justifyContent: "center",
                  flexWrap: "wrap",
                }}
              >
                <Link
                  href={ctaHref}
                  className="ph-btn-primary"
                  style={{ fontSize: 16, padding: "15px 30px" }}
                >
                  {ctaLabel}
                </Link>
                <Link
                  href="/docs"
                  className="ph-btn-secondary"
                  style={{ fontSize: 16, padding: "15px 30px" }}
                >
                  View docs
                </Link>
              </div>

              {/* Reassurance strip */}
              <div className="ph-cta-reassure">
                {[
                  "14-day free trial",
                  "No credit card",
                  "Cancel anytime",
                  "Self-hostable (AGPL-3.0)",
                ].map((item) => (
                  <span key={item} className="ph-cta-reassure-item">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#34d399" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M20 6L9 17l-5-5" />
                    </svg>
                    {item}
                  </span>
                ))}
              </div>

              <p className="mono" style={{ fontSize: 12, color: "#4a4a4a", marginTop: 22 }}>
                <a
                  href={GITHUB_URL}
                  target="_blank"
                  rel="noopener"
                  style={{ color: "#4a4a4a", textDecoration: "none" }}
                >
                  open source
                </a>{" "}
                ·{" "}
                <Link
                  href="/blog/open-source-social-media-scheduler"
                  style={{ color: "#4a4a4a", textDecoration: "none" }}
                >
                  open-source social media scheduler
                </Link>
              </p>
            </div>
          </div>

          <style>{`
            .ph-cta-panel { text-align: center; padding: 64px 48px; }
            .ph-cta-icons {
              display: flex; justify-content: center; flex-wrap: wrap;
              gap: 8px; margin-bottom: 30px;
            }
            .ph-cta-icon {
              width: 36px; height: 36px; border-radius: 10px;
              background: #141420; border: 1px solid #23233a;
              display: flex; align-items: center; justify-content: center;
            }
            .ph-cta-reassure {
              display: flex; justify-content: center; flex-wrap: wrap;
              gap: 10px 22px; margin-top: 28px;
            }
            .ph-cta-reassure-item {
              display: inline-flex; align-items: center; gap: 7px;
              font-size: 13px; color: #8f8f8f;
            }
            @media (max-width: 640px) {
              .ph-cta-panel { padding: 44px 22px; }
              .ph-cta-icon { width: 30px; height: 30px; border-radius: 8px; }
              .ph-cta-reassure { gap: 8px 16px; }
            }
          `}</style>
        </section>

        {/* ── FOOTER ── */}
        <LandingFooter />
      </div>

      {/* Discord floating button */}
      <a
        href="https://discord.gg/UEdnAtHxgN"
        target="_blank"
        rel="noopener noreferrer"
        style={{
          position: "fixed",
          bottom: 24,
          right: 24,
          zIndex: 9999,
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: "10px 16px",
          borderRadius: 999,
          backgroundColor: "#5865F2",
          color: "#fff",
          fontSize: 13,
          fontWeight: 600,
          textDecoration: "none",
          boxShadow: "0 4px 16px rgba(88,101,242,0.4)",
        }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
          <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057c.002.022.015.043.033.055a19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
        </svg>
        Join Discord
      </a>
    </>
  );
}

function BulkCsvMockup() {
  const ROWS = [
    { date: "Aug 1 · 09:00", text: "Good morning 🌅", accounts: "all" },
    { date: "Aug 2 · 14:30", text: "Check the blog post", accounts: "bluesky" },
    {
      date: "Aug 3 · 18:00",
      text: "Skip Instagram today",
      accounts: "!instagram",
    },
    { date: "Aug 4 · 10:00", text: "Two images 🖼️", accounts: "threads" },
  ];

  const [visibleRows, setVisibleRows] = useState(0);
  const [showFooter, setShowFooter] = useState(false);
  const [phase, setPhase] = useState<
    "parsing" | "ready" | "scheduling" | "done" | "reset"
  >("parsing");

  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    if (phase === "parsing") {
      if (visibleRows < ROWS.length) {
        t = setTimeout(() => setVisibleRows((v) => v + 1), 480);
      } else {
        t = setTimeout(() => {
          setShowFooter(true);
          setPhase("ready");
        }, 400);
      }
    } else if (phase === "ready") {
      t = setTimeout(() => setPhase("scheduling"), 1400);
    } else if (phase === "scheduling") {
      t = setTimeout(() => setPhase("done"), 900);
    } else if (phase === "done") {
      t = setTimeout(() => setPhase("reset"), 2200);
    } else {
      t = setTimeout(() => {
        setVisibleRows(0);
        setShowFooter(false);
        setPhase("parsing");
      }, 500);
    }
    return () => clearTimeout(t);
  }, [phase, visibleRows]);

  const isScheduling = phase === "scheduling";
  const isDone = phase === "done" || phase === "reset";

  return (
    <div
      className="feature-visual"
      style={{
        background: "#111111",
        border: "1px solid #1e1e1e",
        borderRadius: 16,
        padding: 24,
        direction: "ltr",
      }}
    >
      <div
        className="mono"
        style={{
          fontSize: 11,
          color: "#555",
          marginBottom: 10,
          letterSpacing: ".06em",
        }}
      >
        CSV PREVIEW
      </div>

      {ROWS.map((row, i) => (
        <div
          key={i}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "8px 0",
            borderBottom: i < ROWS.length - 1 ? "1px solid #1a1a1a" : "none",
            overflow: "hidden",
            opacity: visibleRows > i ? 1 : 0,
            transform: visibleRows > i ? "translateY(0)" : "translateY(6px)",
            transition: "opacity .25s ease, transform .25s ease",
          }}
        >
          <span
            className="mono"
            style={{ fontSize: 11, color: "#555", flexShrink: 0 }}
          >
            {row.date}
          </span>
          <span
            style={{
              flex: 1,
              fontSize: 12,
              color: "#bbb",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              minWidth: 0,
            }}
          >
            {row.text}
          </span>
          <span
            className="mono"
            style={{
              fontSize: 10,
              color: row.accounts.startsWith("!") ? "#f59e0b" : "#666",
              flexShrink: 0,
            }}
          >
            {row.accounts}
          </span>
          <span
            style={{
              fontSize: 11,
              fontWeight: 600,
              flexShrink: 0,
              color: isDone ? "#5b63d3" : "#4ade80",
              transition: "color .4s ease",
            }}
          >
            {isDone ? "⬆" : "✓"}
          </span>
        </div>
      ))}

      <div
        style={{
          marginTop: 16,
          padding: "10px 14px",
          borderRadius: 8,
          background: "rgba(91,99,211,.08)",
          border: "1px solid rgba(91,99,211,.2)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          opacity: showFooter ? 1 : 0,
          transform: showFooter ? "translateY(0)" : "translateY(6px)",
          transition: "opacity .3s ease, transform .3s ease",
        }}
      >
        <span
          style={{
            fontSize: 12,
            color: isDone ? "#4ade80" : "#9ba2ee",
            transition: "color .4s ease",
          }}
        >
          {isDone ? "✓ 4 posts scheduled!" : "4 valid · 0 errors"}
        </span>
        <span
          style={{
            fontSize: 12,
            fontWeight: 600,
            padding: "5px 14px",
            borderRadius: 6,
            color: "#fff",
            background: isDone
              ? "rgba(74,222,128,.15)"
              : isScheduling
                ? "rgba(91,99,211,.6)"
                : "#5b63d3",
            border: isDone ? "1px solid rgba(74,222,128,.3)" : "none",
            transition: "background .4s ease",
          }}
        >
          {isDone
            ? "✓ Scheduled!"
            : isScheduling
              ? "Scheduling…"
              : "Schedule 4 posts"}
        </span>
      </div>
    </div>
  );
}

function PerPlatformMockup() {
  const PLATFORMS = [
    {
      domain: "bsky.app",
      label: "Bluesky",
      text: "Long-form thoughts on async content workflows and why scheduling beats publishing live...",
      iconUrl: undefined as string | undefined,
    },
    {
      domain: "threads.net",
      label: "Threads",
      text: "Hot take: scheduled posts perform better than live ones. Here's why 👇",
      iconUrl: undefined as string | undefined,
    },
    {
      domain: "linkedin.com",
      label: "LinkedIn",
      text: "3 lessons learned from automating our content pipeline with Posthive 🚀",
      iconUrl: undefined as string | undefined,
    },
  ];

  const [activeIdx, setActiveIdx] = useState(0);
  const [typed, setTyped] = useState(PLATFORMS[0].text);
  const [phase, setPhase] = useState<"show" | "clearing" | "typing">("show");

  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    if (phase === "show") {
      t = setTimeout(() => setPhase("clearing"), 2200);
    } else if (phase === "clearing") {
      const next = (activeIdx + 1) % PLATFORMS.length;
      setActiveIdx(next);
      setTyped("");
      setPhase("typing");
    } else {
      const target = PLATFORMS[activeIdx].text;
      if (typed.length < target.length) {
        t = setTimeout(() => setTyped(target.slice(0, typed.length + 1)), 28);
      } else {
        t = setTimeout(() => setPhase("show"), 300);
      }
    }
    return () => clearTimeout(t);
  }, [phase, typed, activeIdx]);

  return (
    <div
      className="feature-visual"
      style={{
        background: "#111111",
        border: "1px solid #1e1e1e",
        borderRadius: 16,
        padding: 28,
      }}
    >
      {PLATFORMS.map((p, i) => {
        const active = i === activeIdx;
        return (
          <div
            key={p.label}
            style={{
              marginBottom: 14,
              borderRadius: 10,
              padding: 16,
              border: active
                ? "1px solid rgba(91,99,211,.35)"
                : "1px solid #1e1e1e",
              background: active ? "rgba(91,99,211,.06)" : "transparent",
              transition: "border-color .35s ease, background .35s ease",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                marginBottom: 10,
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={
                  p.iconUrl ??
                  `https://www.google.com/s2/favicons?domain=${p.domain}&sz=32`
                }
                alt={p.label}
                width={14}
                height={14}
              />
              <span
                style={{
                  fontSize: 13,
                  fontWeight: 600,
                  color: active ? "#9ba2ee" : "#555",
                  transition: "color .35s ease",
                }}
              >
                {p.label}
              </span>
              <span
                className="mono"
                style={{
                  marginLeft: "auto",
                  fontSize: 10,
                  padding: "2px 8px",
                  borderRadius: 999,
                  letterSpacing: ".04em",
                  color: active ? "#8b91e8" : "#333",
                  background: active ? "rgba(91,99,211,.12)" : "transparent",
                  border: active ? "none" : "1px solid #222",
                  transition: "all .35s ease",
                }}
              >
                {active ? "OVERRIDE ACTIVE" : "global copy"}
              </span>
            </div>
            <div
              style={{
                fontSize: 12,
                lineHeight: 1.6,
                color: active ? "#999" : "#444",
                minHeight: 38,
                transition: "color .35s ease",
              }}
            >
              {active ? (
                <>
                  {typed}
                  {phase === "typing" && (
                    <span
                      style={{
                        display: "inline-block",
                        width: 1.5,
                        height: 11,
                        background: "#5b63d3",
                        verticalAlign: "middle",
                        marginLeft: 1,
                        animation: "ph-blink .75s step-end infinite",
                      }}
                    />
                  )}
                </>
              ) : (
                p.text
              )}
            </div>
          </div>
        );
      })}
      <div
        className="mono"
        style={{ textAlign: "center", fontSize: 11, color: "#555" }}
      >
        + 2 more accounts using global copy
      </div>
    </div>
  );
}

function FirstCommentMockup() {
  const COMMENT = "#buildinpublic #saas #indiedev #productivity #scheduling";
  const [phase, setPhase] = useState<
    "post" | "delay" | "typing" | "done" | "reset"
  >("post");
  const [typed, setTyped] = useState("");

  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    if (phase === "post") {
      t = setTimeout(() => setPhase("delay"), 1800);
    } else if (phase === "delay") {
      t = setTimeout(() => setPhase("typing"), 700);
    } else if (phase === "typing") {
      if (typed.length < COMMENT.length) {
        t = setTimeout(() => setTyped(COMMENT.slice(0, typed.length + 1)), 32);
      } else {
        t = setTimeout(() => setPhase("done"), 400);
      }
    } else if (phase === "done") {
      t = setTimeout(() => setPhase("reset"), 2800);
    } else {
      t = setTimeout(() => {
        setTyped("");
        setPhase("post");
      }, 400);
    }
    return () => clearTimeout(t);
  }, [phase, typed]);

  const showComment =
    phase === "typing" || phase === "done" || phase === "reset";
  const isDone = phase === "done" || phase === "reset";

  return (
    <div
      className="feature-visual"
      style={{
        background: "#111111",
        border: "1px solid #1e1e1e",
        borderRadius: 16,
        padding: 28,
        direction: "ltr",
      }}
    >
      {/* Main post */}
      <div style={{ display: "flex", gap: 12, marginBottom: 20 }}>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
          }}
        >
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: "50%",
              background: "linear-gradient(135deg,#5b63d3,#9ba2ee)",
              flexShrink: 0,
            }}
          />
          <div
            style={{ width: 2, flex: 1, background: "#1e1e1e", marginTop: 6 }}
          />
        </div>
        <div style={{ flex: 1 }}>
          <div
            style={{
              fontSize: 13,
              fontWeight: 600,
              marginBottom: 6,
              color: "#ededed",
            }}
          >
            yourhandle{" "}
            <span style={{ fontWeight: 400, color: "#666" }}>· just now</span>
            {isDone && (
              <span
                style={{
                  marginLeft: 8,
                  fontSize: 10,
                  color: "#4ade80",
                  background: "rgba(74,222,128,.1)",
                  border: "1px solid rgba(74,222,128,.2)",
                  borderRadius: 4,
                  padding: "1px 6px",
                  fontWeight: 500,
                  verticalAlign: "middle",
                }}
              >
                ✓ posted
              </span>
            )}
          </div>
          <div style={{ fontSize: 13, color: "#bbb", lineHeight: 1.6 }}>
            Shipping 3x more content with Posthive. Async workflow means I write
            once a week, not daily.
          </div>
          <div style={{ marginTop: 10, display: "flex", gap: 16 }}>
            {[
              ["♥", "24"],
              ["↩", "6"],
              ["⇅", "3"],
            ].map(([icon, count]) => (
              <span
                key={icon}
                style={{
                  fontSize: 12,
                  color: "#555",
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                {icon} {count}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* First comment — slides in */}
      <div
        style={{
          display: "flex",
          gap: 12,
          opacity: showComment ? 1 : 0,
          transform: showComment ? "translateY(0)" : "translateY(8px)",
          transition: "opacity .3s ease, transform .3s ease",
        }}
      >
        <div
          style={{
            width: 28,
            height: 28,
            borderRadius: "50%",
            background: "linear-gradient(135deg,#5b63d3,#9ba2ee)",
            flexShrink: 0,
          }}
        />
        <div
          style={{
            flex: 1,
            background: "rgba(91,99,211,.07)",
            border: "1px solid rgba(91,99,211,.2)",
            borderRadius: 10,
            padding: "10px 14px",
          }}
        >
          <div
            className="mono"
            style={{
              fontSize: 11,
              color: "#8b91e8",
              fontWeight: 600,
              marginBottom: 6,
              letterSpacing: ".04em",
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            FIRST COMMENT · AUTO-POSTED
            {isDone && (
              <span style={{ color: "#4ade80", fontWeight: 400, fontSize: 10 }}>
                ⚡ fired instantly
              </span>
            )}
          </div>
          <div
            style={{
              fontSize: 12,
              color: "#aaa",
              lineHeight: 1.6,
              minHeight: 18,
              wordBreak: "break-word",
            }}
          >
            {typed}
            {phase === "typing" && (
              <span
                style={{
                  display: "inline-block",
                  width: 1.5,
                  height: 11,
                  background: "#5b63d3",
                  verticalAlign: "middle",
                  marginLeft: 1,
                  animation: "ph-blink .75s step-end infinite",
                }}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function InstagramMediaMockup() {
  const TABS = ["Post", "Reel", "Story"] as const;
  type Tab = (typeof TABS)[number];

  const [tabIdx, setTabIdx] = useState(1); // start on Reel
  const [slideCount, setSlideCount] = useState(0);
  const [uploadPct, setUploadPct] = useState(0);
  const [storyReady, setStoryReady] = useState(false);
  const tab: Tab = TABS[tabIdx];

  // Reset per-tab state on tab change
  useEffect(() => {
    setSlideCount(0);
    setUploadPct(0);
    setStoryReady(false);
  }, [tabIdx]);

  // Post: slides appear one by one, then move to Reel
  useEffect(() => {
    if (tab !== "Post") return;
    if (slideCount >= 3) {
      const t = setTimeout(() => setTabIdx(1), 1400);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setSlideCount((c) => c + 1), 480);
    return () => clearTimeout(t);
  }, [tab, slideCount]);

  // Reel: progress bar fills, then move to Story
  useEffect(() => {
    if (tab !== "Reel") return;
    if (uploadPct >= 100) {
      const t = setTimeout(() => setTabIdx(2), 1100);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setUploadPct((p) => Math.min(100, p + 3)), 50);
    return () => clearTimeout(t);
  }, [tab, uploadPct]);

  // Story: brief pause, image "fades in", then back to Post
  useEffect(() => {
    if (tab !== "Story") return;
    const t1 = setTimeout(() => setStoryReady(true), 500);
    const t2 = setTimeout(() => setTabIdx(0), 2800);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [tab]);

  const SLIDE_COLORS = [
    "rgba(91,99,211,.18)",
    "rgba(225,48,108,.14)",
    "rgba(255,184,0,.12)",
  ];

  return (
    <div
      className="feature-visual"
      style={{
        background: "#111111",
        border: "1px solid #1e1e1e",
        borderRadius: 16,
        padding: 28,
        direction: "ltr",
      }}
    >
      {/* Tab strip */}
      <div style={{ marginBottom: 20 }}>
        <div
          className="mono"
          style={{
            fontSize: 11,
            color: "#666",
            marginBottom: 10,
            letterSpacing: ".08em",
          }}
        >
          POST TYPE
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {TABS.map((t) => {
            const active = t === tab;
            return (
              <div
                key={t}
                style={{
                  flex: 1,
                  textAlign: "center",
                  padding: "10px 0",
                  borderRadius: 8,
                  fontSize: 13,
                  border: active
                    ? "1px solid rgba(91,99,211,.4)"
                    : "1px solid #1e1e1e",
                  background: active ? "rgba(91,99,211,.1)" : "transparent",
                  color: active ? "#9ba2ee" : "#555",
                  fontWeight: active ? 600 : 400,
                  transition: "all .3s ease",
                }}
              >
                {t}
              </div>
            );
          })}
        </div>
      </div>

      {/* Drop zone */}
      <div
        style={{
          border:
            tab === "Reel" && uploadPct > 0 && uploadPct < 100
              ? "1px dashed rgba(91,99,211,.6)"
              : "1px dashed #2a2a2a",
          borderRadius: 10,
          height: 110,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          marginBottom: 20,
          position: "relative",
          overflow: "hidden",
          transition: "border-color .3s ease",
          background:
            tab === "Story" && storyReady
              ? "rgba(225,48,108,.06)"
              : "transparent",
        }}
      >
        {/* Post tab: placeholder */}
        {tab === "Post" && (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 6,
            }}
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
              <rect
                x="3"
                y="3"
                width="7"
                height="7"
                rx="1.5"
                stroke="#333"
                strokeWidth="1.4"
              />
              <rect
                x="14"
                y="3"
                width="7"
                height="7"
                rx="1.5"
                stroke="#333"
                strokeWidth="1.4"
              />
              <rect
                x="3"
                y="14"
                width="7"
                height="7"
                rx="1.5"
                stroke="#333"
                strokeWidth="1.4"
              />
              <rect
                x="14"
                y="14"
                width="7"
                height="7"
                rx="1.5"
                stroke="#333"
                strokeWidth="1.4"
              />
            </svg>
            <span className="mono" style={{ fontSize: 11, color: "#555" }}>
              Carousel / single image
            </span>
          </div>
        )}

        {/* Reel tab: upload progress */}
        {tab === "Reel" && (
          <>
            {uploadPct < 100 ? (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 10,
                  width: "100%",
                  padding: "0 28px",
                  boxSizing: "border-box",
                }}
              >
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  style={{ opacity: 0.7 }}
                >
                  <path
                    d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12"
                    stroke="#5b63d3"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <div
                  style={{
                    width: "100%",
                    height: 4,
                    background: "#1e1e1e",
                    borderRadius: 2,
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      height: "100%",
                      width: `${uploadPct}%`,
                      background: "linear-gradient(90deg,#5b63d3,#9ba2ee)",
                      borderRadius: 2,
                      transition: "width .05s linear",
                    }}
                  />
                </div>
                <span className="mono" style={{ fontSize: 10, color: "#555" }}>
                  Uploading… {uploadPct}%
                </span>
              </div>
            ) : (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
                  <rect
                    x="2"
                    y="2"
                    width="24"
                    height="24"
                    rx="4"
                    stroke="#333"
                    strokeWidth="1.5"
                  />
                  <path
                    d="M9 14l3.5 3.5 6-7"
                    stroke="#4ade80"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span
                  className="mono"
                  style={{ fontSize: 11, color: "#4ade80" }}
                >
                  Upload complete
                </span>
              </div>
            )}
          </>
        )}

        {/* Story tab: portrait frame */}
        {tab === "Story" && (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 8,
            }}
          >
            <div
              style={{
                width: 38,
                height: 60,
                borderRadius: 5,
                border: storyReady
                  ? "1.5px solid rgba(225,48,108,.7)"
                  : "1.5px dashed #333",
                background: storyReady ? "rgba(225,48,108,.1)" : "transparent",
                transition: "all .4s ease",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {storyReady && (
                <div
                  style={{
                    width: 18,
                    height: 28,
                    borderRadius: 3,
                    background: "rgba(225,48,108,.25)",
                  }}
                />
              )}
            </div>
            <span
              className="mono"
              style={{
                fontSize: 10,
                color: storyReady ? "#e1306c" : "#555",
                transition: "color .4s",
              }}
            >
              9:16 · 15s max
            </span>
          </div>
        )}
      </div>

      {/* Thumbnail strip */}
      <div style={{ display: "flex", gap: 8 }}>
        {[0, 1, 2].map((n) => (
          <div
            key={n}
            style={{
              flex: 1,
              height: 48,
              borderRadius: 6,
              background:
                tab === "Post" && slideCount > n
                  ? SLIDE_COLORS[n]
                  : "rgba(255,255,255,.03)",
              border: "1px solid #1e1e1e",
              transition: "background .35s ease",
            }}
          >
            {tab === "Post" && slideCount > n && (
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <div
                  style={{
                    width: 16,
                    height: 16,
                    borderRadius: 3,
                    background: SLIDE_COLORS[n]
                      .replace(".18", "1")
                      .replace(".14", "1")
                      .replace(".12", "1"),
                    opacity: 0.4,
                  }}
                />
              </div>
            )}
          </div>
        ))}
        <div
          style={{
            width: 48,
            height: 48,
            borderRadius: 6,
            border: "1px dashed #2a2a2a",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            opacity: tab === "Post" && slideCount >= 3 ? 1 : 0.3,
            transition: "opacity .4s ease",
          }}
        >
          <span style={{ color: "#444", fontSize: 20, lineHeight: 1 }}>+</span>
        </div>
      </div>
    </div>
  );
}

function ComposeTypingMockup() {
  const TEXT =
    "Just shipped a new feature 🚀 Thread-safe scheduling across all your favorite platforms. No more copy-paste marathons.";
  const MAX = 300;
  const PLATFORMS = [
    {
      domain: "bsky.app",
      label: "bsky",
      iconUrl: undefined as string | undefined,
    },
    {
      domain: "threads.net",
      label: "threads",
      iconUrl: undefined as string | undefined,
    },
    {
      domain: "instagram.com",
      label: "instagram",
      iconUrl: undefined as string | undefined,
    },
  ];

  const [displayed, setDisplayed] = useState("");
  const [pillsVisible, setPillsVisible] = useState(0);
  const [phase, setPhase] = useState<
    "typing" | "pills" | "ready" | "scheduled" | "clearing"
  >("typing");

  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    if (phase === "typing") {
      if (displayed.length < TEXT.length) {
        t = setTimeout(
          () => setDisplayed(TEXT.slice(0, displayed.length + 1)),
          36,
        );
      } else {
        t = setTimeout(() => setPhase("pills"), 400);
      }
    } else if (phase === "pills") {
      if (pillsVisible < PLATFORMS.length) {
        t = setTimeout(() => setPillsVisible((v) => v + 1), 260);
      } else {
        t = setTimeout(() => setPhase("ready"), 500);
      }
    } else if (phase === "ready") {
      t = setTimeout(() => setPhase("scheduled"), 1100);
    } else if (phase === "scheduled") {
      t = setTimeout(() => setPhase("clearing"), 1400);
    } else {
      t = setTimeout(() => {
        setDisplayed("");
        setPillsVisible(0);
        setPhase("typing");
      }, 500);
    }
    return () => clearTimeout(t);
  }, [phase, displayed, pillsVisible]);

  const isReady =
    phase === "ready" || phase === "scheduled" || phase === "clearing";
  const isScheduled = phase === "scheduled" || phase === "clearing";

  return (
    <div
      className="feature-visual"
      style={{
        background: "#111111",
        border: "1px solid #1e1e1e",
        borderRadius: 16,
        padding: 28,
      }}
    >
      <style>{`@keyframes ph-blink { 0%,100%{opacity:1} 50%{opacity:0} }`}</style>

      {/* Compose box */}
      <div
        style={{
          background: "#0a0a0a",
          borderRadius: 10,
          border: "1px solid #1e1e1e",
          padding: 20,
          marginBottom: 16,
          minHeight: 100,
        }}
      >
        <div
          style={{
            fontSize: 13,
            color: "#ededed",
            lineHeight: 1.65,
            minHeight: 80,
            wordBreak: "break-word",
          }}
        >
          {displayed}
          {phase === "typing" && (
            <span
              style={{
                display: "inline-block",
                width: 1.5,
                height: 13,
                background: "#5b63d3",
                verticalAlign: "middle",
                marginLeft: 1,
                animation: "ph-blink .75s step-end infinite",
              }}
            />
          )}
        </div>
      </div>

      {/* Platform pills */}
      <div
        style={{
          display: "flex",
          gap: 8,
          flexWrap: "wrap",
          marginBottom: 16,
          minHeight: 30,
        }}
      >
        {PLATFORMS.map((p, i) => (
          <div
            key={p.domain}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "4px 10px",
              borderRadius: 6,
              fontSize: 12,
              background: "rgba(91,99,211,.1)",
              border: "1px solid rgba(91,99,211,.2)",
              opacity: pillsVisible > i ? 1 : 0,
              transform: pillsVisible > i ? "translateY(0)" : "translateY(5px)",
              transition: "opacity .22s ease, transform .22s ease",
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={
                p.iconUrl ??
                `https://www.google.com/s2/favicons?domain=${p.domain}&sz=32`
              }
              alt={p.label}
              width={12}
              height={12}
            />
            <span style={{ color: "#9ba2ee" }}>{p.label}</span>
          </div>
        ))}
      </div>

      {/* Footer */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <span
          className="mono"
          style={{
            fontSize: 12,
            color: displayed.length > MAX * 0.9 ? "#e1306c" : "#888",
          }}
        >
          {displayed.length} / {MAX} chars
        </span>
        <div
          style={{
            fontSize: 12,
            fontWeight: 600,
            padding: "7px 18px",
            borderRadius: 8,
            background: isScheduled
              ? "rgba(74,222,128,.12)"
              : isReady
                ? "#5b63d3"
                : "#1e1e1e",
            color: isScheduled ? "#4ade80" : "#fff",
            boxShadow:
              isReady && !isScheduled ? "0 0 18px rgba(91,99,211,.45)" : "none",
            transition:
              "background .35s ease, color .35s ease, box-shadow .35s ease",
          }}
        >
          {isScheduled ? "✓ Scheduled!" : "Schedule"}
        </div>
      </div>
    </div>
  );
}

function DragCalendarMockup() {
  // Row geometry is fixed pixels; column geometry is percentage-based (fills container)
  const CELL_H = 36;
  const GAP = 3;
  const ROWS = 5;

  // SRC = cell index 2  → row 0, col 2  (Jun 3)
  // DST = cell index 18 → row 2, col 4  (Jun 19)
  const SRC_COL = 2;
  const SRC_ROW = 0;
  const DST_COL = 4;
  const DST_ROW = 2;

  // Percentage X-centers of each column (7 columns, gaps negligible for %)
  const pct = (col: number) => `${((col + 0.5) / 7) * 100}%`;
  // Pixel Y-centers of each row
  const rowY = (row: number) => row * (CELL_H + GAP) + CELL_H / 2;

  const srcX = pct(SRC_COL);
  const srcY = rowY(SRC_ROW); // 18px
  const dstX = pct(DST_COL);
  const dstY = rowY(DST_ROW); // 92px

  // Card: left edge of source cell in % (same percentage scheme)
  const srcCellLeft = `${(SRC_COL / 7) * 100}%`;
  const dstCellLeft = `${(DST_COL / 7) * 100}%`;
  const srcCellTop = SRC_ROW * (CELL_H + GAP) + 12;
  const dstCellTop = DST_ROW * (CELL_H + GAP) + 12;

  const gridH = ROWS * (CELL_H + GAP) - GAP;

  const days = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
  const dots: Record<number, string> = {
    5: "#5b63d3",
    8: "#e1306c",
    11: "#0085ff",
    14: "#5b63d3",
    23: "#e1306c",
    27: "#0085ff",
  };

  return (
    <div
      className="feature-visual"
      style={{
        background: "#111111",
        border: "1px solid #1e1e1e",
        borderRadius: 16,
        padding: 24,
        overflow: "hidden",
      }}
    >
      <style>{`
        @keyframes ph-card {
          0%,15%   { left:${srcCellLeft}; top:${srcCellTop}px; }
          40%,65%  { left:${dstCellLeft}; top:${dstCellTop}px; }
          90%,100% { left:${srcCellLeft}; top:${srcCellTop}px; }
        }
        @keyframes ph-ghost {
          0%,18%   { opacity:0; }
          22%,65%  { opacity:0.3; }
          88%,100% { opacity:0; }
        }
        @keyframes ph-cursor {
          0%,12%   { left:${srcX}; top:${srcY}px; transform:scale(1); }
          15%      { left:${srcX}; top:${srcY}px; transform:scale(0.78); }
          19%      { left:${srcX}; top:${srcY}px; transform:scale(1); }
          42%,65%  { left:${dstX}; top:${dstY}px; transform:scale(1); }
          68%      { left:${dstX}; top:${dstY}px; transform:scale(0.78); }
          71%      { left:${dstX}; top:${dstY}px; transform:scale(1); }
          90%,100% { left:${srcX}; top:${srcY}px; transform:scale(1); }
        }
        @keyframes ph-glow {
          0%,55%   { box-shadow:none; background:rgba(255,255,255,.015); }
          60%,70%  { box-shadow:0 0 0 2px #5b63d3; background:rgba(91,99,211,.14); }
          85%,100% { box-shadow:none; background:rgba(255,255,255,.015); }
        }
        @keyframes ph-toast {
          0%,65%   { opacity:0; transform:translateY(5px); }
          72%,78%  { opacity:1; transform:translateY(0); }
          88%,100% { opacity:0; transform:translateY(5px); }
        }
      `}</style>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 12,
        }}
      >
        <span style={{ fontSize: 13, fontWeight: 600, color: "#ededed" }}>
          June 2026
        </span>
        <span style={{ fontSize: 11, color: "#555" }}>Month</span>
      </div>

      {/* Day headers — percentage columns, fills full width */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(7,1fr)",
          gap: GAP,
          marginBottom: GAP,
        }}
      >
        {days.map((d) => (
          <div
            key={d}
            style={{
              textAlign: "center",
              fontSize: 9,
              color: "#555",
              padding: "3px 0",
            }}
          >
            {d}
          </div>
        ))}
      </div>

      {/* Grid — percentage columns, fixed row heights, position:relative for overlays */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(7,1fr)",
          gap: GAP,
          position: "relative",
          height: gridH,
        }}
      >
        {Array.from({ length: 35 }, (_, i) => {
          const col = i % 7;
          const row = Math.floor(i / 7);
          const num = i + 1;
          const isToday = num === 21;
          const isDst = col === DST_COL && row === DST_ROW;
          return (
            <div
              key={i}
              style={{
                height: CELL_H,
                borderRadius: 6,
                padding: "3px 4px",
                boxSizing: "border-box",
                background: isToday
                  ? "rgba(91,99,211,.18)"
                  : "rgba(255,255,255,.015)",
                border: isToday
                  ? "1px solid rgba(91,99,211,.4)"
                  : "1px solid transparent",
                animation: isDst
                  ? "ph-glow 3.8s ease-in-out infinite"
                  : undefined,
              }}
            >
              <span
                style={{
                  fontSize: 8,
                  display: "block",
                  textAlign: "right",
                  lineHeight: 1,
                  color: isToday ? "#9ba2ee" : num > 30 ? "#2a2a2a" : "#555",
                }}
              >
                {num <= 30 ? num : num - 30}
              </span>
              {dots[i] && !(col === SRC_COL && row === SRC_ROW) && (
                <div
                  style={{
                    height: 3,
                    marginTop: 3,
                    borderRadius: 2,
                    background: dots[i],
                  }}
                />
              )}
            </div>
          );
        })}

        {/* Ghost dot — stays at source */}
        <div
          style={{
            position: "absolute",
            pointerEvents: "none",
            left: srcCellLeft,
            top: srcCellTop,
            width: "calc(100% / 7 - 4px)",
            height: 3,
            borderRadius: 2,
            background: "#0085ff",
            opacity: 0,
            animation: "ph-ghost 3.8s ease-in-out infinite",
          }}
        />

        {/* Dragging card dot */}
        <div
          style={{
            position: "absolute",
            pointerEvents: "none",
            zIndex: 10,
            left: srcCellLeft,
            top: srcCellTop,
            width: "calc(100% / 7 - 4px)",
            height: 3,
            borderRadius: 2,
            background: "#0085ff",
            boxShadow: "0 4px 12px rgba(0,133,255,.55)",
            animation: "ph-card 3.8s ease-in-out infinite",
          }}
        />

        {/* Cursor — left/top animated directly so percentages work */}
        <div
          style={{
            position: "absolute",
            pointerEvents: "none",
            zIndex: 20,
            left: srcX,
            top: srcY,
            transformOrigin: "3px 2px",
            animation: "ph-cursor 3.8s ease-in-out infinite",
            marginLeft: -8,
            marginTop: -6,
          }}
        >
          <svg width="16" height="20" viewBox="0 0 16 20" fill="none">
            <path
              d="M1 1l4.5 14 2.5-4.5 4.5-2.5L1 1z"
              fill="white"
              stroke="#1a1a1a"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </div>

      {/* Toast */}
      <div
        style={{
          marginTop: 10,
          padding: "6px 12px",
          borderRadius: 8,
          background: "rgba(91,99,211,.12)",
          border: "1px solid rgba(91,99,211,.25)",
          fontSize: 11.5,
          color: "#9ba2ee",
          display: "flex",
          alignItems: "center",
          gap: 6,
          opacity: 0,
          animation: "ph-toast 3.8s ease-in-out infinite",
        }}
      >
        <span>✓</span> Post rescheduled to Jun 19 — saved instantly
      </div>
    </div>
  );
}

function CheckCircleIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      style={{ flexShrink: 0, marginTop: 1 }}
    >
      <circle cx="8" cy="8" r="7" stroke="#5b63d3" strokeWidth="1.2" />
      <path
        d="M5 8l2 2 4-4"
        stroke="#5b63d3"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function LayersIcon() {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
    >
      <path d="M12 3l9 5-9 5-9-5 9-5z" />
      <path d="M3 12l9 5 9-5" />
      <path d="M3 16.5l9 5 9-5" />
    </svg>
  );
}
function PlayIcon() {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M10 8.5l5 3.5-5 3.5z" fill="currentColor" stroke="none" />
    </svg>
  );
}
function CalGridIcon() {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
    >
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 9.5h18M8 3v4M16 3v4" />
      <rect
        x="7"
        y="13"
        width="5"
        height="4"
        rx="1"
        fill="currentColor"
        stroke="none"
      />
    </svg>
  );
}
function ChatIcon() {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
    >
      <path d="M21 11.5a8 8 0 0 1-11.5 7.2L4 20l1.3-4.8A8 8 0 1 1 21 11.5z" />
    </svg>
  );
}
function PenIcon() {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" />
    </svg>
  );
}
function ServerIcon() {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
    >
      <rect x="3" y="4" width="18" height="7" rx="2" />
      <rect x="3" y="13" width="18" height="7" rx="2" />
      <path d="M7 7.5h.01M7 16.5h.01" />
    </svg>
  );
}
function CsvIcon() {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
    >
      <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="8" y1="13" x2="16" y2="13" />
      <line x1="8" y1="17" x2="16" y2="17" />
      <line x1="8" y1="9" x2="10" y2="9" />
    </svg>
  );
}
function RssIcon() {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
    >
      <path d="M4 11a9 9 0 019 9M4 4a16 16 0 0116 16" strokeLinecap="round" />
      <circle cx="5" cy="19" r="1.5" />
    </svg>
  );
}
function MediaIcon() {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
    >
      <path d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14M14 8h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function McpIcon() {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
    >
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3" />
      <path d="M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" />
    </svg>
  );
}
function RepeatIcon() {
  return (
    <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 1l4 4-4 4" />
      <path d="M3 11V9a4 4 0 0 1 4-4h14" />
      <path d="M7 23l-4-4 4-4" />
      <path d="M21 13v2a4 4 0 0 1-4 4H3" />
    </svg>
  );
}
function SparklesIcon() {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .962 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.582a.5.5 0 0 1 0 .962L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.962 0z" />
      <path d="M20 3v4M22 5h-4M4 17v2M5 18H3" />
    </svg>
  );
}
