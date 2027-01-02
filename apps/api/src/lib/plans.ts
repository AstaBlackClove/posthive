export type PlanId = "trialing" | "creator" | "pro" | "team" | "cancelled";
export type BillingInterval = "monthly" | "yearly";

export interface Plan {
  id: PlanId;
  name: string;
  maxAccounts: number;                    // connected social accounts
  maxSeats: number;                       // team members (future)
  maxPostsPerMonth: number | null;        // null = unlimited
  allowReels: boolean;                    // Instagram Reels & Stories
  allowOverrides: boolean;                // per-platform text/comment overrides
  allowClientApproval: boolean;            // shareable unauthenticated review link for drafts
  allowAutoDm: boolean;                    // Instagram comment-keyword auto-DM (Pro & Team only)
  maxImagesPerPost: number;               // max carousel images per post
  allowTwitter: boolean;                  // X/Twitter posting (Pro & Team only)
  maxTwitterPostsPerMonth: number | null; // null = unlimited; 0 = blocked
  dodoProductId: string;                  // monthly product
  dodoProductIdYearly: string;            // yearly product — 2 months free vs. monthly x12
  // Content Library limits
  maxLibraries: number;                   // 0 = feature blocked
  maxLibraryItems: number;                // total items across all libraries
  maxDripPerDay: number;                  // hard cap on postsPerDay drip setting
  maxMediaAssets: number;                 // Media Library — total assets per workspace
  maxMediaStorageMb: number;               // Media Library — total storage across all assets
}

export const PLANS: Record<PlanId, Plan> = {
  trialing: {
    id: "trialing",
    name: "Free Trial",
    maxAccounts: 3,
    maxSeats: 1,
    maxPostsPerMonth: 30,
    allowReels: true,
    allowOverrides: true,
    allowClientApproval: false,
    allowAutoDm: false,
    maxImagesPerPost: 4,
    allowTwitter: false,
    maxTwitterPostsPerMonth: 0,
    dodoProductId: "",
    dodoProductIdYearly: "",
    maxLibraries: 0,
    maxLibraryItems: 0,
    maxDripPerDay: 0,
    maxMediaAssets: 50,
    maxMediaStorageMb: 500,
  },
  creator: {
    id: "creator",
    name: "Creator",
    maxAccounts: 5,
    maxSeats: 2,
    maxPostsPerMonth: 400,
    allowReels: true,
    allowOverrides: true,
    allowClientApproval: false,
    allowAutoDm: false,
    maxImagesPerPost: 4,
    allowTwitter: false,
    maxTwitterPostsPerMonth: 0,
    dodoProductId: process.env.DODO_PRODUCT_CREATOR ?? "",
    dodoProductIdYearly: process.env.DODO_PRODUCT_CREATOR_YEARLY ?? "",
    maxLibraries: 2,
    maxLibraryItems: 1000,
    maxDripPerDay: 10,
    maxMediaAssets: 500,
    maxMediaStorageMb: 1_000,
  },
  pro: {
    id: "pro",
    name: "Pro",
    maxAccounts: 15,
    maxSeats: 3,
    maxPostsPerMonth: null,
    allowReels: true,
    allowOverrides: true,
    allowClientApproval: true,
    allowAutoDm: true,
    maxImagesPerPost: 10,
    allowTwitter: true,
    maxTwitterPostsPerMonth: 100,
    dodoProductId: process.env.DODO_PRODUCT_PRO ?? "",
    dodoProductIdYearly: process.env.DODO_PRODUCT_PRO_YEARLY ?? "",
    maxLibraries: 5,
    maxLibraryItems: 20000,
    maxDripPerDay: 40,
    maxMediaAssets: 5000,
    maxMediaStorageMb: 5_000,
  },
  team: {
    id: "team",
    name: "Team",
    maxAccounts: 50,
    maxSeats: 4,
    maxPostsPerMonth: null,
    allowReels: true,
    allowOverrides: true,
    allowClientApproval: true,
    allowAutoDm: true,
    maxImagesPerPost: 10,
    allowTwitter: true,
    maxTwitterPostsPerMonth: 100,
    dodoProductId: process.env.DODO_PRODUCT_TEAM ?? "",
    dodoProductIdYearly: process.env.DODO_PRODUCT_TEAM_YEARLY ?? "",
    maxLibraries: 20,
    maxLibraryItems: 100000,
    maxDripPerDay: 100,
    maxMediaAssets: 20000,
    maxMediaStorageMb: 10_000,
  },
  cancelled: {
    id: "cancelled",
    name: "Cancelled",
    maxAccounts: 0,
    maxSeats: 0,
    maxPostsPerMonth: 0,
    allowReels: false,
    allowOverrides: false,
    allowClientApproval: false,
    allowAutoDm: false,
    maxImagesPerPost: 0,
    allowTwitter: false,
    maxTwitterPostsPerMonth: 0,
    dodoProductId: "",
    dodoProductIdYearly: "",
    maxLibraries: 0,
    maxLibraryItems: 0,
    maxDripPerDay: 0,
    maxMediaAssets: 0,
    maxMediaStorageMb: 0,
  },
};

export const TRIAL_DAYS = 14;

export function getPlan(planId: string): Plan {
  return PLANS[planId as PlanId] ?? PLANS.cancelled;
}

export function dodoProductIdFor(plan: Plan, interval: BillingInterval): string {
  return interval === "yearly" ? plan.dodoProductIdYearly : plan.dodoProductId;
}

/** Resolve a (planId, interval) pair from a Dodo product_id — checks both monthly and yearly IDs. */
export function resolvePlanByDodoProductId(productId: string): { planId: PlanId; interval: BillingInterval } | null {
  for (const [id, plan] of Object.entries(PLANS) as [PlanId, Plan][]) {
    if (plan.dodoProductId && plan.dodoProductId === productId) return { planId: id, interval: "monthly" };
    if (plan.dodoProductIdYearly && plan.dodoProductIdYearly === productId) return { planId: id, interval: "yearly" };
  }
  return null;
}
