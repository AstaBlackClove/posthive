import { AGENT_TOOLS } from "./agentTools";
import { PLATFORMS_NAV } from "./platforms";

/**
 * The plan cards shown on the landing page and on /pricing.
 *
 * One copy so the two pages cannot drift. These are marketing strings; the
 * limits they describe are enforced by apps/api/src/lib/plans.ts, which is
 * the source of truth. Change a limit there and update the copy here.
 */
export const INCLUDED_IN_ALL = [
  `All ${PLATFORMS_NAV.length} platforms`,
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

export const PLANS = [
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
      { text: "Instagram comment-keyword auto-DM", included: false },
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
      { text: "X/Twitter posting (100/mo)", included: true },
      { text: "Instagram comment-keyword auto-DM", included: true },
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
