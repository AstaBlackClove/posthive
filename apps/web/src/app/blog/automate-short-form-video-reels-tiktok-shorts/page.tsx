import Link from "next/link";
import type { Metadata } from "next";
import { BlogCtaBanner } from "../../../components/BlogCtaBanner";

const WEB_URL = process.env.NEXT_PUBLIC_WEB_URL ?? "https://posthive.co";
const SLUG = "automate-short-form-video-reels-tiktok-shorts";

const articleSchema = {
  "@context": "https://schema.org",
  "@type": "Article",
  headline: "How to Automate Short-Form Video on Instagram Reels, TikTok and YouTube Shorts",
  description: "Official platform limits for Reels, TikTok and YouTube Shorts side by side, what a scheduling tool can and cannot automate, and why scheduled videos fail to publish.",
  datePublished: "2027-01-02",
  dateModified: "2027-01-02",
  image: `${WEB_URL}/og/landingogimage.jpg`,
  author: { "@type": "Person", name: "Guna", url: "https://x.com/gunaa_dev" },
  publisher: { "@type": "Organization", name: "Posthive", url: WEB_URL },
  url: `${WEB_URL}/blog/${SLUG}`,
};

const faqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: [
    {
      "@type": "Question",
      name: "Can I schedule Reels, TikTok and Shorts at the same time?",
      acceptedAnswer: { "@type": "Answer", text: "Yes. A tool that connects to all three platforms can hold one video and publish it to Instagram, TikTok and YouTube at a chosen time, with separate text for each platform. The file still needs to meet each platform's own format rules." },
    },
    {
      "@type": "Question",
      name: "Do I need a business account for Instagram?",
      acceptedAnswer: { "@type": "Answer", text: "Yes. Instagram's Content Publishing API only works with a Business or Creator account. A personal account cannot be scheduled to through the API." },
    },
    {
      "@type": "Question",
      name: "Why was my scheduled video not posted?",
      acceptedAnswer: { "@type": "Answer", text: "The most common reasons are a file outside the platform's format rules, a token that needs reconnecting, an account type the platform does not allow for automated publishing, or the platform's own daily limit. See the failure-reasons section below for the exact codes each platform returns." },
    },
    {
      "@type": "Question",
      name: "Can an AI assistant schedule videos for me?",
      acceptedAnswer: { "@type": "Answer", text: "With an MCP-compatible tool, yes: an assistant such as Claude can create a scheduled post through a small set of commands. Posthive's MCP server creates drafts by default, so nothing publishes until a time is confirmed." },
    },
  ],
};

export const metadata: Metadata = {
  title: "Automate Short-Form Video on Reels, TikTok and Shorts | Posthive",
  description: "Limits, captions, scheduling and common failures for Instagram Reels, TikTok and YouTube Shorts, checked against each platform's own documentation.",
  keywords: ["automate short form video", "schedule reels tiktok and shorts", "post to reels tiktok and shorts at the same time", "cross post video to tiktok instagram youtube shorts", "reels tiktok shorts video specs", "instagram reel failed to publish"],
  alternates: { canonical: `${WEB_URL}/blog/${SLUG}` },
  openGraph: {
    title: "Automate Short-Form Video on Reels, TikTok and Shorts | Posthive",
    description: "Official limits for Reels, TikTok and Shorts side by side, and why scheduled videos fail to publish.",
    url: `${WEB_URL}/blog/${SLUG}`,
    images: [{ url: "/api/og?layout=post&title=Automate+Short-Form+Video&desc=Reels%2C+TikTok+and+Shorts+limits+compared&badge=Guide&date=January+2%2C+2027", width: 1200, height: 630 }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Automate Short-Form Video on Reels, TikTok and Shorts | Posthive",
    description: "Official limits for Reels, TikTok and Shorts side by side, and why scheduled videos fail to publish.",
  },
};

function BlogNav() {
  return (
    <nav style={{
      position: "fixed", top: 0, left: 0, right: 0, zIndex: 50,
      height: 64, background: "#0a0a0a", borderBottom: "1px solid #1a1a1a",
      display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 32px",
    }}>
      <Link href="/" style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none" }}>
        <img src="/posthivemain.png" alt="Posthive" style={{ height: 28 }} />
      </Link>
      <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
        <Link href="/blog" style={{ fontSize: 14, color: "#888", textDecoration: "none" }}>Blog</Link>
        <Link href="/pricing" style={{ fontSize: 14, color: "#888", textDecoration: "none" }}>Pricing</Link>
        <Link href="/docs" style={{ fontSize: 14, color: "#888", textDecoration: "none" }}>Docs</Link>
        <Link href="/register" style={{ fontSize: 14, fontWeight: 600, padding: "8px 16px", borderRadius: 8, background: "#5b63d3", color: "#fff", textDecoration: "none" }}>Get started</Link>
      </div>
    </nav>
  );
}

function Callout({ children, color = "#5b63d3" }: { children: React.ReactNode; color?: string }) {
  return (
    <div style={{ background: `${color}11`, border: `1px solid ${color}33`, borderLeft: `3px solid ${color}`, borderRadius: 8, padding: "14px 18px", margin: "28px 0" }}>
      {children}
    </div>
  );
}

function StepCard({ n, title, desc }: { n: number; title: string; desc: string }) {
  return (
    <div style={{ display: "flex", gap: 18, marginBottom: 24 }}>
      <div style={{ width: 36, height: 36, borderRadius: 10, background: "rgba(91,99,211,.15)", border: "1px solid rgba(91,99,211,.3)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <span style={{ fontSize: 13, fontWeight: 900, color: "#9ba2ee" }}>0{n}</span>
      </div>
      <div>
        <p style={{ fontSize: 15, fontWeight: 700, color: "#ededed", margin: "0 0 6px" }}>{title}</p>
        <p style={{ fontSize: 14, color: "#666", lineHeight: 1.75, margin: 0 }}>{desc}</p>
      </div>
    </div>
  );
}

const H2 = { fontSize: 24, fontWeight: 700, color: "#ededed", margin: "48px 0 16px", letterSpacing: "-0.02em" } as const;
const H3 = { fontSize: 18, fontWeight: 700, color: "#ededed", margin: "32px 0 12px", letterSpacing: "-0.01em" } as const;
const P = { marginBottom: 24 } as const;
const TH = { textAlign: "left" as const, padding: "10px 14px", borderBottom: "1px solid #1e1e1e", color: "#555", fontWeight: 700, fontSize: 12 };
const TD = { padding: "10px 14px", color: "#aaa", fontSize: 13 };

function SpecTable() {
  const rows: [string, string, string, string][] = [
    ["Video codec", "H.264 or HEVC", "H.264 (recommended), H.265, VP8, VP9", "Not stated by YouTube"],
    ["Frame rate", "23 to 60 fps", "23 to 60 fps", "Not stated by YouTube"],
    ["Aspect ratio", "9:16 recommended", "Height and width 360 to 4,096 px", "Square or vertical counts as a Short"],
    ["Length", "3 seconds to 15 minutes", "Up to 10 minutes (per-creator cap varies)", "Up to 3 minutes for uploads since Oct 15, 2024"],
    ["File size", "300 MB maximum", "4 GB maximum", "256 GiB maximum (Data API)"],
  ];
  return (
    <div style={{ overflowX: "auto", marginBottom: 12 }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead>
          <tr style={{ background: "#111" }}>
            {["Item", "Instagram Reels", "TikTok", "YouTube Shorts"].map((h) => (
              <th key={h} style={TH}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([item, ig, tt, yt]) => (
            <tr key={item} style={{ borderBottom: "1px solid #111" }}>
              <td style={{ ...TD, color: "#ededed", fontWeight: 600 }}>{item}</td>
              <td style={TD}>{ig}</td>
              <td style={TD}>{tt}</td>
              <td style={TD}>{yt}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TextTable() {
  const rows: [string, string, string, string][] = [
    ["Main text", "Caption up to 2,200 characters", "Title up to 2,200 UTF-16 characters", "Title 100 characters, description 5,000"],
    ["Hashtags", "Up to 30 per caption (API)", "Recognised when separated by spaces, no stated cap", "Tags field: 500 characters total"],
    ["Mentions", "Up to 20 per caption (API)", "Recognised when separated by spaces", "Not covered"],
  ];
  return (
    <div style={{ overflowX: "auto", marginBottom: 12 }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead>
          <tr style={{ background: "#111" }}>
            {["Item", "Instagram", "TikTok", "YouTube"].map((h) => (
              <th key={h} style={TH}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([item, ig, tt, yt]) => (
            <tr key={item} style={{ borderBottom: "1px solid #111" }}>
              <td style={{ ...TD, color: "#ededed", fontWeight: 600 }}>{item}</td>
              <td style={TD}>{ig}</td>
              <td style={TD}>{tt}</td>
              <td style={TD}>{yt}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function AutomateShortFormVideoPage() {
  return (
    <div className="mkt" style={{ background: "#0a0a0a", minHeight: "100vh", color: "#ededed", fontFamily: "var(--font-figtree), system-ui, sans-serif" }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(articleSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }} />
      <BlogNav />

      <div style={{ maxWidth: 720, margin: "0 auto", padding: "120px 24px 100px" }}>

        <Link href="/blog" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, color: "#555", textDecoration: "none", marginBottom: 40 }}>
          All posts
        </Link>

        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: "#5cb88a", background: "rgba(92,184,138,.1)", borderRadius: 6, padding: "3px 9px", letterSpacing: ".04em" }}>Guide</span>
          <span style={{ fontSize: 12, color: "#444" }}>January 2, 2027</span>
          <span style={{ fontSize: 12, color: "#444" }}>· 11 min read</span>
        </div>

        <h1 style={{ fontSize: 36, fontWeight: 800, letterSpacing: "-0.03em", lineHeight: 1.18, margin: "0 0 24px", color: "#ededed" }}>
          How to Automate Short-Form Video on Instagram Reels, TikTok and YouTube Shorts
        </h1>

        <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "16px 0", borderTop: "1px solid #1e1e1e", borderBottom: "1px solid #1e1e1e", marginBottom: 40 }}>
          <img src="/founder.jpg" alt="Founder" style={{ width: 36, height: 36, borderRadius: "50%", objectFit: "cover" }} />
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, color: "#ededed" }}>Guna</div>
            <div style={{ fontSize: 12, color: "#555" }}>Founder, Posthive</div>
          </div>
        </div>

        <BlogCtaBanner />

        <div style={{ fontSize: 16, lineHeight: 1.85, color: "#888" }}>

          <div style={{ background: "#111", border: "1px solid #2a2a2a", borderLeft: "3px solid #5b63d3", borderRadius: 8, padding: "18px 20px", marginBottom: 32 }}>
            <p style={{ fontSize: 12, fontWeight: 700, color: "#5b63d3", letterSpacing: ".06em", textTransform: "uppercase", margin: "0 0 10px" }}>Quick answer</p>
            <p style={{ fontSize: 15, color: "#ccc", lineHeight: 1.7, margin: 0 }}>
              <strong style={{ color: "#ededed" }}>One vertical video can go to Reels, TikTok and YouTube Shorts from a single schedule.</strong> Each platform still applies its own file, caption and rate rules, so a file that passes on one platform is not guaranteed to pass on another. The limits below come from each platform's own documentation, checked on January 2, 2027.
            </p>
          </div>

          <p style={P}>
            One vertical video, three platforms, three sets of rules. That is the real shape of the problem. This guide covers what it actually takes to prepare and publish one short-form video to Instagram Reels, TikTok and YouTube Shorts without repeating the work for each platform, using limits checked against each platform's own documentation on the date above. Limits change, so check the platform directly before relying on an exact number for something important.
          </p>

          <h2 style={H2}>What &ldquo;automating&rdquo; short-form video means</h2>

          <p style={P}>
            Automating short-form video has three separate parts: making the file, preparing the per-platform text, and publishing it at a chosen time. This guide covers the last two, plus the file checks that happen before them. It does not cover making the video itself, that is a separate step with its own tools.
          </p>

          <p style={P}>
            Some things stay native to each app no matter what scheduling tool is used, trending audio selection is one example, and this guide does not claim otherwise.
          </p>

          <h2 style={H2}>One file that works on all three platforms</h2>

          <p style={P}>
            A safe master file for all three platforms: MP4, H.264 video, AAC audio, 9:16 aspect ratio, 23 to 60 fps, exported under the smallest size limit in use. Here is how the three platforms&apos; own specifications compare:
          </p>

          <SpecTable />

          <p style={{ fontSize: 12, color: "#555", marginBottom: 24 }}>
            Instagram&apos;s Stories format has a separate 60-second, 100 MB limit, do not confuse it with the Reels specification above.
          </p>

          <Callout color="#e86b6b">
            <p style={{ fontSize: 14, color: "#e86b6b", fontWeight: 700, margin: "0 0 6px" }}>The practical limit</p>
            <p style={{ fontSize: 14, color: "#aaa", margin: 0 }}>
              Posthive accepts MP4 and MOV video up to 100 MB per file, below Instagram&apos;s 300 MB and TikTok&apos;s 4 GB limits. Export under 100 MB if the same file needs to reach all three platforms through Posthive. Posthive checks that the right media type is attached and that the file still exists at publish time, it does not check aspect ratio, duration or codec, so a file outside a platform&apos;s own spec is rejected by that platform after the scheduled time, not by Posthive before it.
            </p>
          </Callout>

          <h2 style={H2}>Captions, titles and hashtags for each platform</h2>

          <p style={P}>
            Each platform treats the text differently. Here is what each one allows:
          </p>

          <TextTable />

          <p style={{ ...P, marginTop: 16 }}>
            A tool built for all three needs to map one idea into three fields: Instagram&apos;s caption, TikTok&apos;s separate title field, and YouTube&apos;s title plus description (commonly the first line of the text becomes the title, the rest becomes the description). Per-account text overrides let the same base idea read naturally on each platform instead of one caption stretched across three different character limits.
          </p>

          <p style={P}>
            No official source states a &ldquo;best&rdquo; hashtag count for any of the three platforms, so none is given here. A caption rewrite feature (fixing grammar, shortening or expanding text) is a different thing from hashtag suggestions, some tools offer one and not the other.
          </p>

          <h2 style={H2}>Scheduling: native, a connected tool, or an API</h2>

          <p style={P}>
            Each app can schedule one video at a time on its own. TikTok&apos;s own published scheduling lead time varies between sources, so check TikTok&apos;s own interface rather than relying on a number quoted elsewhere. YouTube&apos;s help documentation states that a scheduled video must first be set to private or scheduled visibility, and that a Community Guidelines strike can stop a scheduled video from publishing. Through the Data API, a video is set to <code>private</code> with a future <code>publishAt</code> time, a past time publishes immediately instead of scheduling.
          </p>

          <h3 style={H3}>Through a connected tool</h3>

          <p style={P}>
            A connected tool holds the video, lets an account be picked for each platform, and uploads at the chosen time. Posthive stores the time in UTC and uploads to each connected account at that time, it does not use YouTube&apos;s own <code>publishAt</code> field, the video is held and uploaded by Posthive at the set time instead.
          </p>

          <h3 style={H3}>Through an API or an AI assistant</h3>

          <p style={P}>
            The same schedule can run through code or through an AI assistant using an ISO 8601 time. Posthive&apos;s MCP server creates a draft by default, a post only publishes once a future time is confirmed with a separate instruction. MCP does not currently include a video-upload command, the video is uploaded through the REST upload endpoint first, then the resulting URL is passed to the post. This is available on Posthive&apos;s Pro and Team plans.
          </p>

          <p style={P}>
            Scheduling many videos at once from a spreadsheet is a separate path, covered on Posthive&apos;s <Link href="/features/bulk-csv-scheduling" style={{ color: "#5b63d3", textDecoration: "none" }}>bulk CSV scheduling page</Link>.
          </p>

          <h2 style={H2}>Posting one video to all three platforms</h2>

          <p style={P}>
            Here is the general shape of publishing one video to Reels, TikTok and Shorts at once through a connected tool:
          </p>

          <StepCard n={1} title="Connect the accounts" desc="Instagram needs a Business or Creator account for the Content Publishing API, a personal account cannot be scheduled to. TikTok needs the creator to authorise video publishing. YouTube needs a connected channel." />
          <StepCard n={2} title="Upload the video once" desc="One file, one upload, used for every connected platform." />
          <StepCard n={3} title="Write a base caption" desc="Write the core idea once, for example a short tutorial description, used as the starting point for each platform's own text." />
          <StepCard n={4} title="Override the text per account" desc="Adjust length and tone for Instagram's caption, TikTok's title field, and YouTube's title and description, where the tool supports per-account overrides." />
          <StepCard n={5} title="Set the platform-specific choices" desc="TikTok requires a privacy level and, where relevant, paid-partnership and own-brand disclosure toggles. Posthive defaults comment, duet and stitch permissions to off unless turned on." />
          <StepCard n={6} title="Set the time" desc="Pick one publish time for every connected platform, or stagger them if the tool allows per-account times." />
          <StepCard n={7} title="Review and schedule" desc="Check the preview for each platform, then schedule. Each platform publishes independently at the set time." />

          <p style={P}>
            Instagram&apos;s Trial Reels (testing a Reel with a smaller audience before it counts toward the main feed) and first comment are supported extras on Posthive for Instagram specifically. Collaborator tags and share-to-feed controls are not built today.
          </p>

          <h2 style={H2}>API limits that matter</h2>

          <p style={P}>
            Each platform enforces its own rate limit, separately from whatever tool is used to schedule through it:
          </p>

          <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 12 }}>
            {[
              { platform: "Instagram", limit: "100 API-published posts per account in a rolling 24-hour window. A carousel counts as one post." },
              { platform: "TikTok", limit: "6 Direct Post initialisation requests per minute per user token, plus a daily cap per user and a daily quota of active publishing users per app (TikTok does not publish the exact numbers)." },
              { platform: "YouTube", limit: "A default of 100 video.insert calls per day and 100 per minute per project, resetting at midnight Pacific Time." },
            ].map((row) => (
              <div key={row.platform} style={{ background: "#111", border: "1px solid #1e1e1e", borderRadius: 10, padding: "14px 18px" }}>
                <p style={{ fontSize: 14, fontWeight: 700, color: "#ededed", margin: "0 0 6px" }}>{row.platform}</p>
                <p style={{ fontSize: 13, color: "#666", lineHeight: 1.65, margin: 0 }}>{row.limit}</p>
              </div>
            ))}
          </div>

          <p style={{ ...P, marginTop: 16 }}>
            Posthive does not track these quotas itself, a post that exceeds a platform&apos;s own limit is rejected by that platform.
          </p>

          <h2 style={H2}>Common reasons a post fails, and what to do</h2>

          <p style={P}>
            A scheduled video can fail for reasons specific to each platform, and for a few reasons common to any scheduling tool:
          </p>

          <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 24 }}>
            {[
              { platform: "Instagram", reason: "The upload container returns an ERROR or EXPIRED status, the file is outside spec (codec, audio, frame rate, size), the account is not a Business or Creator account, the daily publish limit was reached, or the media was no longer available when Instagram tried to fetch it at publish time." },
              { platform: "TikTok", reason: "Official statuses include access_token_invalid, scope_not_authorized, privacy_level_option_mismatch, spam_risk_too_many_posts, spam_risk_user_banned_from_posting, unaudited_client_can_only_post_to_private_accounts, url_ownership_unverified and rate_limit_exceeded, alongside file checks that fail on format, codec, frame rate, picture size or length." },
              { platform: "YouTube", reason: "Quota exceeded for the day, the upload is still processing, the channel is not verified for custom thumbnails, or a Community Guidelines strike is freezing scheduled publishing." },
              { platform: "A scheduling tool in general", reason: "The media file was deleted or moved before the scheduled time, the connected account's token expired and needs reconnecting, or the workspace's subscription is on hold." },
            ].map((row) => (
              <div key={row.platform} style={{ background: "#111", border: "1px solid #1e1e1e", borderRadius: 10, padding: "14px 18px" }}>
                <p style={{ fontSize: 14, fontWeight: 700, color: "#ededed", margin: "0 0 6px" }}>{row.platform}</p>
                <p style={{ fontSize: 13, color: "#666", lineHeight: 1.65, margin: 0 }}>{row.reason}</p>
              </div>
            ))}
          </div>

          <p style={P}>
            A short checklist before scheduling a batch of videos: confirm the file is still where the tool expects it to stay until publish time, confirm every connected account still shows as connected (not needing reconnection), and confirm the account type each platform requires (Business or Creator for Instagram, an authorised creator account for TikTok, a connected channel for YouTube).
          </p>

          <h2 style={H2}>When to post</h2>

          <p style={P}>
            None of the three platforms publish an official single best time to post, so none is stated here as fact. Each platform's own audience-activity view (for example Instagram Insights) reflects a specific account's real audience, which is more useful than a generic chart. Posthive shows a heatmap of a user's own average views by day of week and 3-hour window, built from that account's past posts in UTC, a record of what already happened, not a prediction of what will happen next.
          </p>

          <p style={P}>
            Universal &ldquo;best time&rdquo; charts from third parties come from different samples and often disagree with each other, so treat any specific time quoted elsewhere as a starting point to test, not a guarantee.
          </p>

          <h2 style={H2}>What Posthive can and cannot do today</h2>

          <p style={P}>
            Built today: scheduling a Reel, TikTok video or YouTube Short for a future time, one post targeting several connected accounts with per-account text overrides, Instagram Reels with a custom cover image and Trial Reels, TikTok Direct Post with required privacy level and disclosure toggles, YouTube Shorts with title, description, tags and privacy, AI caption rewriting, queue retries with token refresh, and a REST API plus MCP server on Pro and Team plans.
          </p>

          <p style={P}>
            Not built today: hashtag suggestions, a best-time-to-post recommendation, aspect ratio or duration checks before upload, TikTok analytics inside Posthive, and MCP commands for video upload or YouTube-specific fields (these go through the REST API instead). Posthive runs a 14-day free trial, check the current offer on the pricing page before relying on it.
          </p>

          <h2 style={H2}>Frequently asked questions</h2>

          <div style={{ display: "flex", flexDirection: "column", gap: 0, marginBottom: 32 }}>
            {faqSchema.mainEntity.map((item) => (
              <div key={item.name} style={{ borderBottom: "1px solid #1a1a1a", padding: "22px 0" }}>
                <p style={{ fontSize: 15, fontWeight: 700, color: "#ededed", margin: "0 0 10px" }}>{item.name}</p>
                <p style={{ fontSize: 14, color: "#666", lineHeight: 1.75, margin: 0 }}>{item.acceptedAnswer.text}</p>
              </div>
            ))}
          </div>

          <div style={{ background: "#111", border: "1px solid #1e1e1e", borderRadius: 16, padding: "32px 28px", textAlign: "center", marginTop: 48 }}>
            <p style={{ fontSize: 20, fontWeight: 700, color: "#ededed", margin: "0 0 10px" }}>Schedule one video to Reels, TikTok and Shorts</p>
            <p style={{ fontSize: 14, color: "#666", margin: "0 0 24px" }}>14-day free trial. No credit card required.</p>
            <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
              <Link href="/register" style={{ fontSize: 14, fontWeight: 700, padding: "12px 24px", borderRadius: 10, background: "#5b63d3", color: "#fff", textDecoration: "none" }}>
                Start your 14-day free trial
              </Link>
              <Link href="/features/multi-platform-posting" style={{ fontSize: 14, fontWeight: 700, padding: "12px 24px", borderRadius: 10, background: "#111", color: "#888", textDecoration: "none", border: "1px solid #2a2a2a" }}>
                See multi-platform posting
              </Link>
            </div>
          </div>

          <div style={{ borderTop: "1px solid #1e1e1e", marginTop: 48, paddingTop: 36 }}>
            <p style={{ fontSize: 12, fontWeight: 700, color: "#555", letterSpacing: ".08em", textTransform: "uppercase", marginBottom: 16 }}>Related reading</p>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {[
                { href: "/features/instagram-reels-scheduler", label: "Instagram Reels, Stories and carousel scheduling" },
                { href: "/platforms/tiktok", label: "TikTok scheduler: Direct Post from one composer" },
                { href: "/platforms/youtube", label: "Schedule YouTube Shorts without opening YouTube Studio" },
                { href: "/features/multi-platform-posting", label: "Write once, post to every connected platform" },
                { href: "/blog/how-to-schedule-instagram-reels", label: "How to schedule Instagram Reels, step by step" },
                { href: "/docs#mcp-overview", label: "Schedule posts from Claude or Cursor with MCP" },
              ].map(({ href, label }) => (
                <Link key={href} href={href} style={{ fontSize: 14, color: "#5b63d3", textDecoration: "none", display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ color: "#333" }}>→</span> {label}
                </Link>
              ))}
            </div>
          </div>

          <p style={{ fontSize: 12, color: "#444", marginTop: 40 }}>
            Limits last checked: January 2, 2027. Sources: Meta&apos;s Instagram Platform content publishing guide and IG User media reference, TikTok for Developers&apos; Direct Post, Get Started and Media Requirements pages, and YouTube Help and Data API documentation for video uploads, Shorts classification and scheduling.
          </p>

        </div>
      </div>

      <footer style={{ borderTop: "1px solid rgba(255,255,255,.06)", padding: "40px 24px", textAlign: "center" }}>
        <div style={{ display: "flex", gap: 24, justifyContent: "center", flexWrap: "wrap", marginBottom: 16 }}>
          {([["Privacy", "/privacy"], ["Terms", "/terms"], ["Docs", "/docs"], ["Pricing", "/pricing"], ["Blog", "/blog"]] as [string, string][]).map(([label, href]) => (
            <Link key={label} href={href} style={{ fontSize: 13, color: "#555", textDecoration: "none" }}>{label}</Link>
          ))}
        </div>
        <p style={{ fontSize: 12, color: "#444" }}>© {new Date().getFullYear()} Posthive · AGPL-3.0</p>
      </footer>
    </div>
  );
}
