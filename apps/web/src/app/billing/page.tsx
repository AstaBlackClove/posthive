"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { apiFetch } from "../../lib/api";
import { useToast } from "../../components/Toast";
import { trackEvent } from "../../lib/track";
import { useAuth } from "../../context/AuthContext";

interface BillingStatus {
  plan: string;
  planStatus: string;
  billingInterval: string;
  planName: string;
  maxAccounts: number;
  maxSeats: number;
  maxPostsPerMonth: number | null;
  accountsUsed: number;
  postsThisMonth: number;
  trialDaysLeft: number;
  trialExpired: boolean;
  trialEndsAt: string | null;
  hasDodoSub: boolean;
  onHoldSince: string | null;
  workspaceId: string;
  workspaceName: string;
}

const PLANS = [
  {
    id: "creator",
    name: "Creator",
    priceInr: "₹550",
    priceUsd: "$9",
    priceInrYearly: "₹5,500",
    priceUsdYearly: "$90",
    period: "/mo",
    description: "For solo creators building their audience",
    color: "#5b63d3",
    maxAccounts: 5,
    maxPostsPerMonth: 400,
    features: [
      { text: "5 connected accounts", included: true },
      { text: "400 posts / month", included: true },
      { text: "Multi platforms", included: true },
      { text: "Bulk CSV scheduling", included: true },
      { text: "Post templates", included: true },
      { text: "Calendar & drag-reschedule", included: true },
      { text: "First comment automation", included: true },
      { text: "1 team member", included: true },
      { text: "Reels & Stories", included: true },
      { text: "Per-platform overrides", included: true },
      { text: "Content Library + RSS auto-post (1,000 items)", included: true },
      { text: "Media Library (500 assets, 1 GB)", included: true },
      { text: "X/Twitter posting", included: false },
      { text: "API access & MCP", included: false },
      { text: "Webhook outbound", included: false },
    ],
  },
  {
    id: "pro",
    name: "Pro",
    priceInr: "₹1,700",
    priceUsd: "$29",
    priceInrYearly: "₹17,000",
    priceUsdYearly: "$290",
    period: "/mo",
    description: "For power users who post without limits",
    color: "#7c3aed",
    maxAccounts: 15,
    maxPostsPerMonth: null,
    popular: true,
    features: [
      { text: "15 connected accounts", included: true },
      { text: "Unlimited posts", included: true },
      { text: "Multi platforms", included: true },
      { text: "Bulk CSV scheduling", included: true },
      { text: "Post templates", included: true },
      { text: "Calendar & drag-reschedule", included: true },
      { text: "First comment automation", included: true },
      { text: "2 team members", included: true },
      { text: "Reels & Stories", included: true },
      { text: "Per-platform overrides", included: true },
      { text: "Content Library + RSS auto-post (20,000 items)", included: true },
      { text: "Media Library (5,000 assets, 5 GB)", included: true },
      { text: "X/Twitter posting (100/mo)", included: true },
      { text: "API access & MCP", included: true },
      { text: "Webhook outbound", included: true },
    ],
  },
  {
    id: "team",
    name: "Team",
    priceInr: "₹2,600",
    priceUsd: "$49",
    priceInrYearly: "₹26,000",
    priceUsdYearly: "$490",
    period: "/mo",
    description: "For agencies & small teams",
    color: "#0891b2",
    maxAccounts: 50,
    maxPostsPerMonth: null,
    features: [
      { text: "50 connected accounts", included: true },
      { text: "Unlimited posts", included: true },
      { text: "Multi platforms", included: true },
      { text: "Bulk CSV scheduling", included: true },
      { text: "Post templates", included: true },
      { text: "Calendar & drag-reschedule", included: true },
      { text: "First comment automation", included: true },
      { text: "4 team members", included: true },
      { text: "Reels & Stories", included: true },
      { text: "Per-platform overrides", included: true },
      { text: "Content Library + RSS auto-post (100,000 items)", included: true },
      { text: "Media Library (20,000 assets, 10 GB)", included: true },
      { text: "X/Twitter posting (100/mo)", included: true },
      { text: "API access & MCP", included: true },
      { text: "Webhook outbound", included: true },
    ],
  },
];

function StatusBadge({ status, trialDaysLeft, trialEndsAt }: { status: string; trialDaysLeft: number; trialEndsAt?: string | null }) {
  if (status === "active") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full"
        style={{ backgroundColor: "#052e16", color: "#4ade80", border: "1px solid #14532d" }}>
        <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
        Active
      </span>
    );
  }
  if (status === "trialing") {
    const expired = trialEndsAt ? new Date(trialEndsAt) < new Date() : false;
    if (expired) {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full"
          style={{ backgroundColor: "#1f0a0a", color: "#f87171", border: "1px solid #7f1d1d" }}>
          <span className="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse" />
          Trial ended
        </span>
      );
    }
    const urgent = trialDaysLeft <= 3;
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full"
        style={{
          backgroundColor: urgent ? "#1c1209" : "#1c1a10",
          color: urgent ? "#fb923c" : "#fbbf24",
          border: `1px solid ${urgent ? "#7c2d12" : "#78560a"}`,
        }}>
        <span className={`w-1.5 h-1.5 rounded-full ${urgent ? "bg-orange-400 animate-pulse" : "bg-amber-400"}`} />
        {trialDaysLeft === 0 ? "Trial ends today" : `${trialDaysLeft} day${trialDaysLeft === 1 ? "" : "s"} left`}
      </span>
    );
  }
  if (status === "on_hold") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full"
        style={{ backgroundColor: "#1f0a0a", color: "#f87171", border: "1px solid #7f1d1d" }}>
        <span className="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse" />
        Payment failed
      </span>
    );
  }
  if (status === "cancelling") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full"
        style={{ backgroundColor: "#1c1209", color: "#fb923c", border: "1px solid #7c2d12" }}>
        <span className="w-1.5 h-1.5 rounded-full bg-orange-400" />
        Cancels at period end
      </span>
    );
  }
  if (status === "cancelled") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full"
        style={{ backgroundColor: "#1a1a1a", color: "#666", border: "1px solid #2a2a2a" }}>
        Cancelled
      </span>
    );
  }
  return null;
}

function UsageBar({
  label, used, max, color, warningAt = 80,
}: {
  label: string; used: number; max: number | null; color: string; warningAt?: number;
}) {
  if (max === null) {
    return (
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium" style={{ color: "#aaaaaa" }}>{label}</span>
        <span className="text-xs font-semibold" style={{ color: "#ededed" }}>{used} <span style={{ color: "#444" }}>/ ∞</span></span>
      </div>
    );
  }
  const pct = max === 0 ? 100 : Math.min(100, Math.round((used / max) * 100));
  const isHigh = pct >= warningAt;
  const isFull = pct >= 100;
  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-xs font-medium" style={{ color: "#aaaaaa" }}>{label}</span>
        <span className="text-xs font-semibold tabular-nums"
          style={{ color: isFull ? "#ef4444" : isHigh ? "#fb923c" : "#ededed" }}>
          {used} <span style={{ color: "#666" }}>/ {max}</span>
        </span>
      </div>
      <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: "#1f1f1f" }}>
        <div className="h-full rounded-full transition-all duration-700"
          style={{ width: `${pct}%`, backgroundColor: isFull ? "#ef4444" : isHigh ? "#fb923c" : color }} />
      </div>
      {isFull && (
        <p className="mt-1.5 text-xs" style={{ color: "#fb923c" }}>
          Limit reached - upgrade to continue.
        </p>
      )}
    </div>
  );
}

const CANCEL_REASONS = [
  "Too expensive",
  "Missing features I need",
  "Found a better alternative",
  "Only needed it temporarily",
  "Technical issues",
  "Other",
];

function CancelModal({ onConfirm, onClose, loading }: {
  onConfirm: (reason: string, feedback: string) => void;
  onClose: () => void;
  loading: boolean;
}) {
  const [reason, setReason] = useState("");
  const [feedback, setFeedback] = useState("");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(0,0,0,0.75)" }}>
      <div className="w-full max-w-md rounded-2xl p-6" style={{ backgroundColor: "#111111", border: "1px solid #2a2a2a" }}>
        <h2 className="text-base font-bold mb-1" style={{ color: "#ededed" }}>Cancel subscription</h2>
        <p className="text-xs mb-5" style={{ color: "#777" }}>
          You&apos;ll keep access until the end of the current billing period.
        </p>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-2">
              Why are you cancelling? <span style={{ color: "#999" }}>(optional)</span>
            </label>
            <div className="grid grid-cols-2 gap-2">
              {CANCEL_REASONS.map((r) => (
                <button key={r} onClick={() => setReason(reason === r ? "" : r)}
                  className="text-left text-xs px-3 py-2 rounded-xl transition-all"
                  style={reason === r
                    ? { backgroundColor: "#1a1a3a", color: "#ededed", border: "1px solid #5b63d350" }
                    : { backgroundColor: "#0a0a0a", color: "#999", border: "1px solid #4d4d4d" }}>
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-2">
              Anything else we should know? <span style={{ color: "#999" }}>(optional)</span>
            </label>
            <textarea
              value={feedback}
              onChange={e => setFeedback(e.target.value)}
              rows={3}
              placeholder="Help us improve Posthive…"
              className="w-full rounded-xl px-4 py-3 text-sm resize-none focus:outline-none focus:ring-1 focus:ring-white/10"
              style={{ backgroundColor: "#0a0a0a", border: "1px solid #2a2a2a", color: "#ededed" }}
            />
          </div>
        </div>

        <div className="flex gap-3 mt-5">
          <button onClick={onClose}
            className="flex-1 py-2.5 rounded-xl text-sm font-semibold transition-colors hover:bg-gray-100"
            style={{ backgroundColor: "#ffffff", color: "#0a0a0a" }}>
            Keep subscription
          </button>
          <button onClick={() => onConfirm(reason, feedback)} disabled={loading}
            className="flex-1 py-2.5 rounded-xl text-sm font-semibold transition-opacity disabled:opacity-40"
            style={{ backgroundColor: "#1a0a0a", color: "#f87171", border: "1px solid #3a1a1a" }}>
            {loading ? "Cancelling…" : "Confirm cancel"}
          </button>
        </div>
      </div>
    </div>
  );
}

function BillingContent() {
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const isOwner = !user || user.role === "owner";
  const [status, setStatus] = useState<BillingStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [checkingOut, setCheckingOut] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelDone, setCancelDone] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [confirmPlan, setConfirmPlan] = useState<string | null>(null);
  const [isIndia, setIsIndia] = useState(true);
  const [billingInterval, setBillingInterval] = useState<"monthly" | "yearly">("monthly");
  const { success: toastSuccess, error: toastError } = useToast();
  const success = searchParams.get("success");

  useEffect(() => {
    const tz = user?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    setIsIndia(tz === "Asia/Kolkata");
  }, [user?.timezone]);

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_ENABLE_BILLING !== "true") { setLoading(false); return; }
    apiFetch<BillingStatus>("/billing/status")
      .then(setStatus)
      .finally(() => setLoading(false));
  }, []);

  async function checkout(planId: string) {
    setCheckingOut(planId);
    trackEvent("checkout_clicked", { planId, isTrialing, isActive });
    try {
      // Existing subscribers (trialing, active, or cancelling) — change plan in place, no new checkout
      if (isTrialing || isActive || isCancelling) {
        const result = await apiFetch<{ ok?: boolean; url?: string }>("/billing/change-plan", {
          method: "POST",
          body: JSON.stringify({ planId, interval: billingInterval }),
        });
        if (result.url) {
          window.location.href = result.url;
          return;
        }
        // Refetch full status so planStatus, plan, and all fields are in sync
        apiFetch<BillingStatus>("/billing/status").then(setStatus).catch(() => {});
        toastSuccess("Plan updated successfully!");
        return;
      }
      // New users — open Dodo checkout
      const { url } = await apiFetch<{ url: string }>("/billing/checkout", {
        method: "POST",
        body: JSON.stringify({ planId, interval: billingInterval }),
      });
      window.location.href = url;
    } catch (err) {
      toastError(String(err));
    } finally {
      setCheckingOut(null);
    }
  }

  async function cancelSubscription(reason: string, feedback: string) {
    setCancelling(true);
    try {
      await apiFetch("/billing/cancel", {
        method: "POST",
        body: JSON.stringify({ reason: reason || undefined, feedback: feedback || undefined }),
      });
      setCancelDone(true);
      setShowCancelModal(false);
      setStatus((s) => s ? { ...s, planStatus: "cancelling" } : s);
      toastSuccess("Subscription cancelled you'll keep access until the billing period ends.");
    } catch (err) {
      toastError(String(err));
    } finally {
      setCancelling(false);
    }
  }

  const currentPlanDef = PLANS.find((p) => p.id === status?.plan);
  const isTrialing = status?.planStatus === "trialing";
  const isCancelled = status?.planStatus === "cancelled";
  const isCancelling = status?.planStatus === "cancelling";
  const isOnHold = status?.planStatus === "on_hold";
  const isActive = status?.planStatus === "active";
  const hasDodoSub = status?.hasDodoSub ?? false;

  async function openCustomerPortal() {
    try {
      const res = await apiFetch<{ url: string }>("/billing/customer-portal");
      if (res.url) {
        window.open(res.url, "_blank", "noopener");
        return;
      }
    } catch {
      // fall through to the generic Dodo customer login below
    }
    // Fallback: Dodo's business-level customer portal login (enter email to find your subscription)
    window.open("https://customer.dodopayments.com/login/bus_0NhtEy57CkK3pyIWHGUfv", "_blank", "noopener");
  }

  const billingEnabled = process.env.NEXT_PUBLIC_ENABLE_BILLING === "true";

  const now = new Date();
  const monthName = now.toLocaleString("default", { month: "long" });
  const planPrice = (plan: typeof PLANS[number]) =>
    billingInterval === "yearly"
      ? (isIndia ? plan.priceInrYearly : plan.priceUsdYearly)
      : (isIndia ? plan.priceInr : plan.priceUsd);
  const planPeriod = billingInterval === "yearly" ? "/yr" : "/mo";

  if (!billingEnabled) {
    return (
      <div className="flex flex-col h-full overflow-hidden" style={{ backgroundColor: "#0a0a0a" }}>
        <div className="flex items-center pl-16 pr-4 md:px-8 flex-shrink-0"
          style={{ height: 65, borderBottom: "1px solid #2a2a2a", backgroundColor: "#111111" }}>
          <div>
            <h1 className="text-lg font-bold" style={{ color: "#ededed" }}>Billing</h1>
            <p className="text-xs mt-0.5" style={{ color: "#888888" }}>Self-hosted instance</p>
          </div>
        </div>
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center max-w-sm">
            <div className="w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-4"
              style={{ backgroundColor: "#111111", border: "1px solid #2a2a2a" }}>
              <svg className="w-7 h-7" fill="none" stroke="#5b63d3" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                  d="M5 12h14M12 5l7 7-7 7" />
              </svg>
            </div>
            <h2 className="text-lg font-bold mb-2" style={{ color: "#ededed" }}>Self-hosted mode</h2>
            <p className="text-sm leading-relaxed" style={{ color: "#888888" }}>
              Billing is disabled on this instance. All features are unlocked with no limits.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full overflow-hidden" style={{ backgroundColor: "#0a0a0a" }}>
      {showCancelModal && (
        <CancelModal
          onConfirm={cancelSubscription}
          onClose={() => setShowCancelModal(false)}
          loading={cancelling}
        />
      )}

      {confirmPlan && (() => {
        const toPlan = PLANS.find((p) => p.id === confirmPlan)!;
        const planOrder = ["creator", "pro", "team"];
        const currentIdx = planOrder.indexOf(status?.plan ?? "");
        const thisIdx = planOrder.indexOf(confirmPlan);
        const isSameInterval = status?.billingInterval === billingInterval;
        const isSamePlanDifferentInterval = thisIdx === currentIdx && !isSameInterval;
        const isUpgrade = thisIdx > currentIdx;
        const actionLabel = isSamePlanDifferentInterval
          ? `Switch to ${billingInterval === "yearly" ? "yearly" : "monthly"} billing`
          : isUpgrade ? `Upgrade to ${toPlan.name}` : `Downgrade to ${toPlan.name}`;
        const newPrice = billingInterval === "yearly"
          ? (isIndia ? toPlan.priceInrYearly : toPlan.priceUsdYearly)
          : (isIndia ? toPlan.priceInr : toPlan.priceUsd);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
            style={{ backgroundColor: "rgba(0,0,0,0.75)" }}
            onClick={() => setConfirmPlan(null)}>
            <div className="w-full max-w-sm rounded-2xl p-6 flex flex-col gap-4"
              style={{ backgroundColor: "#111111", border: "1px solid #2a2a2a" }}
              onClick={(e) => e.stopPropagation()}>
              <div>
                <h3 className="text-base font-bold" style={{ color: "#ededed" }}>{actionLabel}</h3>
                <p className="text-sm mt-1" style={{ color: "#888" }}>
                  {isSamePlanDifferentInterval
                    ? `Your billing cycle will change to ${billingInterval} at ${newPrice}/${billingInterval === "yearly" ? "yr" : "mo"}.`
                    : `You're switching from ${currentPlanDef?.name ?? status?.plan} to ${toPlan.name} (${newPrice}/${billingInterval === "yearly" ? "yr" : "mo"}).`}
                  {" "}This takes effect immediately.
                </p>
                {!isUpgrade && !isSamePlanDifferentInterval && (
                  <p className="text-xs mt-2 px-3 py-2 rounded-lg" style={{ backgroundColor: "#1a1200", color: "#f59e0b", border: "1px solid #78350f" }}>
                    Downgrading may remove access to features and accounts above the new plan limit.
                  </p>
                )}
              </div>
              <div className="flex gap-3">
                <button onClick={() => setConfirmPlan(null)}
                  className="flex-1 py-2.5 rounded-xl text-sm font-semibold"
                  style={{ backgroundColor: "#1a1a1a", color: "#888", border: "1px solid #2a2a2a" }}>
                  Cancel
                </button>
                <button
                  onClick={() => { setConfirmPlan(null); checkout(confirmPlan); }}
                  className="flex-1 py-2.5 rounded-xl text-sm font-semibold hover:bg-gray-100 active:scale-[0.98] transition-all"
                  style={{ backgroundColor: "#ffffff", color: "#0a0a0a" }}>
                  Confirm
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Header */}
      <div className="pl-16 pr-4 md:px-8 flex-shrink-0 flex items-center" style={{ height: 65, borderBottom: "1px solid #2a2a2a" }}>
        <div className="min-w-0">
          <h1 className="text-lg font-bold" style={{ color: "#ededed" }}>Billing & Plans</h1>
          <p className="text-xs mt-0.5 truncate hidden sm:block" style={{ color: "#aaaaaa" }}>
            {status?.workspaceName ?? "Manage your subscription and usage"}
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 md:px-8 py-6 space-y-6">

        {/* Success banner */}
        {success && (
          <div className="flex items-center gap-3 px-5 py-4 rounded-2xl"
            style={{ backgroundColor: "#052e16", border: "1px solid #14532d" }}>
            <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="#4ade80" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
            <div>
              {isActive ? (
                <>
                  <p className="text-sm font-semibold" style={{ color: "#4ade80" }}>
                    {`${status?.planName} plan activated `} you&apos;re all set!
                  </p>
                  <p className="text-xs mt-0.5" style={{ color: "#86efac" }}>
                    Your subscription is now active. Start scheduling posts across all your accounts.
                  </p>
                </>
              ) : (
                <>
                  <p className="text-sm font-semibold" style={{ color: "#4ade80" }}>Trial started — you&apos;re all set!</p>
                  <p className="text-xs mt-0.5" style={{ color: "#86efac" }}>Your 14-day free trial is now active. No charge until it ends.</p>
                </>
              )}
            </div>
          </div>
        )}

        {/* Status banners */}
        {isOnHold && (() => {
          const GRACE_MS = 3 * 24 * 60 * 60 * 1000;
          const heldAt = status?.onHoldSince ? new Date(status.onHoldSince).getTime() : Date.now();
          const msLeft = Math.max(0, heldAt + GRACE_MS - Date.now());
          const hoursLeft = Math.floor(msLeft / (1000 * 60 * 60));
          const daysLeft = Math.floor(hoursLeft / 24);
          const remainingHours = hoursLeft % 24;
          const graceLabel = daysLeft > 0
            ? `${daysLeft}d ${remainingHours}h`
            : hoursLeft > 0
            ? `${hoursLeft}h`
            : "ended";
          return (
            <div className="px-5 py-4 rounded-2xl"
              style={{ backgroundColor: "#1f0a0a", border: "1px solid #7f1d1d" }}>
              <div className="flex items-start gap-3">
                <svg className="w-5 h-5 flex-shrink-0 mt-0.5" fill="none" stroke="#f87171" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                    d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold" style={{ color: "#f87171" }}>Payment failed</p>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full"
                      style={{ backgroundColor: "#3f0808", color: "#f87171" }}>
                      Grace period: {graceLabel} left
                    </span>
                  </div>
                  <p className="text-xs mt-1" style={{ color: "#888" }}>
                    We couldn&apos;t process your last payment. Posts keep publishing during your 3-day grace period.
                    Contact your bank to allow recurring transactions, or update your payment method.
                  </p>
                  <div className="flex items-center gap-2 mt-3">
                    <button onClick={openCustomerPortal}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg transition-opacity hover:opacity-80"
                      style={{ backgroundColor: "#f87171", color: "#0a0a0a", border: "none", cursor: "pointer" }}>
                      Manage subscription
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                      </svg>
                    </button>
                    <span className="text-xs" style={{ color: "#555" }}>Dodo Payments</span>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {isCancelled && (
          <div className="flex items-start gap-3 px-5 py-4 rounded-2xl"
            style={{ backgroundColor: "#1f0a0a", border: "1px solid #7f1d1d" }}>
            <svg className="w-5 h-5 flex-shrink-0 mt-0.5" fill="none" stroke="#f87171" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <div>
              <p className="text-sm font-semibold" style={{ color: "#f87171" }}>Subscription cancelled</p>
              <p className="text-xs mt-1" style={{ color: "#888" }}>
                Your access has ended. Subscribe to a plan below to continue scheduling posts.
              </p>
            </div>
          </div>
        )}

        {/* Current plan card */}
        {!loading && status && !isCancelled && (
          <div className="rounded-2xl p-6" style={{ backgroundColor: "#111111", border: "1px solid #2a2a2a" }}>
            <div className="flex items-start justify-between gap-4 mb-5">
              <div className="flex-1">
                <p className="text-[11px] font-semibold uppercase tracking-widest mb-3">
                  Current plan
                </p>
                <div className="flex items-center gap-3 flex-wrap">
                  <h2 className="text-2xl font-bold" style={{ color: "#ededed" }}>{status.planName}</h2>
                  <StatusBadge status={status.planStatus} trialDaysLeft={status.trialDaysLeft} trialEndsAt={status.trialEndsAt} />
                </div>
                {isTrialing && status.trialEndsAt && (() => {
                  const trialExpired = new Date(status.trialEndsAt) < new Date();
                  return (
                    <p className="text-xs mt-2" style={{ color: trialExpired ? "#f87171" : undefined }}>
                      {trialExpired ? (
                        <>Trial ended on{" "}
                          <span style={{ color: "#f87171", fontWeight: 600 }}>
                            {new Date(status.trialEndsAt).toLocaleDateString([], { month: "long", day: "numeric", year: "numeric" })}
                          </span>
                          {" "}— subscribe to restore access.
                        </>
                      ) : (
                        <>Trial expires{" "}
                          <span style={{ color: "#888" }}>
                            {new Date(status.trialEndsAt).toLocaleDateString([], { month: "long", day: "numeric", year: "numeric" })}
                          </span>
                          {status.trialDaysLeft <= 3 ? " subscribe now to avoid losing access." : "."}
                        </>
                      )}
                    </p>
                  );
                })()}
                {(isActive || isCancelling) && (
                  <p className="text-xs mt-1.5" style={{ color: "#555" }}>
                    {status.maxAccounts} accounts · {status.maxPostsPerMonth === null ? "unlimited posts" : `${status.maxPostsPerMonth} posts/month`}
                  </p>
                )}
              </div>
              {isActive && hasDodoSub && !isCancelling && isOwner && (
                <button onClick={openCustomerPortal}
                  className="flex-shrink-0 text-xs font-medium px-4 py-2 rounded-xl transition-opacity hover:opacity-70"
                  style={{ backgroundColor: "#161616", color: "#999", border: "1px solid #555", cursor: "pointer" }}>
                  Manage ↗
                </button>
              )}
            </div>

            {/* Cancelling notice */}
            {(isCancelling || cancelDone) && (
              <div className="flex items-start gap-3 px-4 py-3 rounded-xl mb-4"
                style={{ backgroundColor: "#1c1209", border: "1px solid #7c2d1230" }}>
                <svg className="w-4 h-4 flex-shrink-0 mt-0.5" fill="none" stroke="#fb923c" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                    d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <p className="text-xs" style={{ color: "#888" }}>
                  Your subscription will be cancelled at the end of the current billing period. You keep full access until then.
                </p>
              </div>
            )}

            {/* Usage bars */}
            <div className="pt-5 space-y-4" style={{ borderTop: "1px solid #2a2a2a" }}>
              <UsageBar
                label="Connected accounts"
                used={status.accountsUsed}
                max={status.maxAccounts}
                color={currentPlanDef?.color ?? "#5b63d3"}
              />
              <UsageBar
                label={`Scheduled posts - ${monthName}`}
                used={status.postsThisMonth}
                max={status.maxPostsPerMonth}
                color={currentPlanDef?.color ?? "#5b63d3"}
                warningAt={85}
              />
            </div>

            {/* Cancel link */}
            {isActive && hasDodoSub && !isCancelling && !cancelDone && isOwner && (
              <div className="mt-5 pt-4 flex justify-end items-center gap-4" style={{ borderTop: "1px solid #2a2a2a" }}>
                <button onClick={openCustomerPortal}
                  className="text-xs underline transition-opacity hover:opacity-70"
                  style={{ color: "#999" }}>
                  Manage subscription
                </button>
                <button onClick={() => setShowCancelModal(true)}
                  className="text-xs underline transition-opacity hover:opacity-70"
                  style={{ color: "#ef4444" }}>
                  Cancel subscription
                </button>
              </div>
            )}
          </div>
        )}

        {/* Skeleton */}
        {loading && (
          <div className="rounded-2xl p-6 animate-pulse" style={{ backgroundColor: "#111111", border: "1px solid #2a2a2a" }}>
            <div className="h-3 w-20 rounded mb-3" style={{ backgroundColor: "#2a2a2a" }} />
            <div className="h-7 w-36 rounded mb-2" style={{ backgroundColor: "#2a2a2a" }} />
            <div className="mt-5 pt-5 space-y-3" style={{ borderTop: "1px solid #2a2a2a" }}>
              <div className="h-2 w-full rounded" style={{ backgroundColor: "#2a2a2a" }} />
              <div className="h-2 w-full rounded" style={{ backgroundColor: "#2a2a2a" }} />
            </div>
          </div>
        )}

        {/* Plan cards */}
        <div>
          <div className="mb-5 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold" style={{ color: "#ededed" }}>
                {isActive ? "Switch plan" : isTrialing ? "Upgrade your plan" : isCancelling ? "Resubscribe" : "Choose a plan"}
              </h3>
              <p className="text-xs mt-1" style={{ color: "#444" }}>
                {isActive
                  ? "Switch plans changes take effect immediately"
                  : isCancelling
                  ? "Pick a plan to continue your current access stays until the billing period ends"
                  : "Subscribe to keep access after your trial ends"}
              </p>
            </div>
            <div className="flex flex-wrap sm:shrink-0 items-center gap-2">
              {/* Billing interval toggle */}
              {true && <>
                <div className="flex p-0.5 rounded-lg" style={{ backgroundColor: "#1a1a1a", border: "1px solid #2a2a2a" }}>
                  {([{ label: "Monthly", val: "monthly" }, { label: "Yearly", val: "yearly" }] as const).map(({ label, val }) => (
                    <button
                      key={val}
                      onClick={() => setBillingInterval(val)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "4px 14px",
                        borderRadius: 6,
                        fontSize: 12,
                        fontWeight: 500,
                        border: "none",
                        cursor: "pointer",
                        backgroundColor: billingInterval === val ? "#ffffff" : "transparent",
                        color: billingInterval === val ? "#0a0a0a" : "#666",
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
              </>}
              {/* Currency toggle */}
              <div className="flex p-0.5 rounded-lg" style={{ backgroundColor: "#1a1a1a", border: "1px solid #2a2a2a" }}>
                {([{ label: "INR ₹", india: true }, { label: "USD $", india: false }] as const).map(({ label, india }) => (
                  <button
                    key={label}
                    onClick={() => setIsIndia(india)}
                    style={{
                      padding: "4px 12px",
                      borderRadius: 6,
                      fontSize: 12,
                      fontWeight: 500,
                      border: "none",
                      cursor: "pointer",
                      backgroundColor: isIndia === india ? "#ffffff" : "transparent",
                      color: isIndia === india ? "#0a0a0a" : "#666",
                      transition: "all 0.15s",
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {PLANS.map((plan) => {
              const isCurrent = status?.plan === plan.id && (isActive || isTrialing || isOnHold)
                && (!isActive || status?.billingInterval === billingInterval);
              const planOrder = ["creator", "pro", "team"];
              const currentIdx = planOrder.indexOf(status?.plan ?? "");
              const thisIdx = planOrder.indexOf(plan.id);
              const isUpgrade = thisIdx > currentIdx;
              const isSamePlanDifferentInterval = thisIdx === currentIdx && status?.billingInterval !== billingInterval;
              const changeLabel = isSamePlanDifferentInterval
                ? `Switch to ${billingInterval === "yearly" ? "yearly" : "monthly"} billing`
                : isUpgrade ? `Upgrade to ${plan.name}` : `Downgrade to ${plan.name}`;

              return (
                <div key={plan.id} className="relative rounded-2xl flex flex-col overflow-hidden"
                  style={{
                    backgroundColor: "#111111",
                    border: isCurrent
                      ? `1px solid ${plan.color}60`
                      : plan.popular
                      ? `1px solid ${plan.color}35`
                      : "1px solid #2a2a2a",
                  }}>

                  {plan.popular && <div className="h-px w-full" style={{ backgroundColor: plan.color }} />}

                  <div className="p-6 flex-1 flex flex-col">
                    <div className="mb-4 h-5 flex items-center gap-2">
                      {plan.popular && (
                        <span className="text-[10px] font-bold tracking-wide px-2 py-0.5 rounded-full"
                          style={{ backgroundColor: `${plan.color}18`, color: plan.color, border: `1px solid ${plan.color}35` }}>
                          MOST POPULAR
                        </span>
                      )}
                      {isCurrent && (
                        <span className="text-[10px] font-bold tracking-wide px-2 py-0.5 rounded-full"
                          style={{ backgroundColor: "#1a1a1a", color: "#555", border: "1px solid #2a2a2a" }}>
                          CURRENT PLAN
                        </span>
                      )}
                    </div>

                    <p className="font-bold text-base" style={{ color: "#ededed" }}>{plan.name}</p>
                    <p className="text-xs mt-1 mb-4" style={{ color: "#555" }}>{plan.description}</p>

                    <div className="flex items-baseline gap-1 mb-1">
                      <span className="text-3xl font-bold tracking-tight" style={{ color: "#ededed" }}>{planPrice(plan)}</span>
                      <span className="text-sm">{planPeriod}</span>
                    </div>
                    <p className="text-[11px] mb-1">
                      {isIndia ? "billed in INR" : "billed in USD"}
                    </p>
                    {billingInterval === "yearly" && (
                      <p className="text-[11px] font-bold mb-4" style={{ color: "#4ade80" }}>2 months free</p>
                    )}
                    {billingInterval !== "yearly" && <div className="mb-4" />}

                    <div className="flex gap-2 mb-5 flex-wrap">
                      <span className="text-[11px] font-semibold px-2 py-1 rounded-lg"
                        style={{ backgroundColor: plan.color + "15", color: plan.color, border: `1px solid ${plan.color}30` }}>
                        {plan.maxAccounts} accounts
                      </span>
                      <span className="text-[11px] font-semibold px-2 py-1 rounded-lg"
                        style={{ backgroundColor: plan.color + "15", color: plan.color, border: `1px solid ${plan.color}30` }}>
                        {plan.maxPostsPerMonth === null ? "∞ posts/mo" : `${plan.maxPostsPerMonth} posts/mo`}
                      </span>
                    </div>

                    <ul className="space-y-2.5 flex-1 mb-6">
                      {plan.features.map((f) => (
                        <li key={f.text} className="flex items-start gap-2.5">
                          {f.included ? (
                            <svg className="w-4 h-4 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"
                              style={{ color: plan.color }}>
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                            </svg>
                          ) : (
                            <svg className="w-4 h-4 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"
                              style={{ color: "#3a3a3a" }}>
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                          )}
                          <span className="text-sm leading-snug" style={{ color: f.included ? "#ccc" : "#444" }}>{f.text}</span>
                        </li>
                      ))}
                    </ul>

                    {isCurrent ? (
                      <div className="flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold"
                        style={{ backgroundColor: "#161616", color: "#555", border: "1px solid #222" }}>
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                        </svg>
                        Current plan
                      </div>
                    ) : (() => {
                      const cancellingOtherPlan = isCancelling && status?.plan !== plan.id;
                      const btnDisabled = !!checkingOut || !isOwner || cancellingOtherPlan;
                      const btnTitle = !isOwner
                        ? "Only the workspace owner can manage billing"
                        : cancellingOtherPlan
                        ? "Resubscribe to your current plan first, then switch"
                        : undefined;
                      return (
                        <button onClick={() => !btnDisabled && (isTrialing || isActive || isCancelling ? setConfirmPlan(plan.id) : checkout(plan.id))} disabled={btnDisabled}
                          title={btnTitle}
                          className="w-full py-2.5 rounded-xl text-sm font-semibold transition-all disabled:opacity-40 disabled:cursor-not-allowed hover:bg-gray-100 active:scale-[0.98]"
                          style={{ backgroundColor: "#ffffff", color: "#0a0a0a" }}>
                          {checkingOut === plan.id
                            ? ((isTrialing || isActive || isCancelling) ? "Switching plan…" : "Opening checkout…")
                            : (isTrialing || isActive)
                            ? changeLabel
                            : isCancelling
                            ? `Resubscribe to ${plan.name}`
                            : isCancelled
                            ? `Subscribe to ${plan.name}`
                            : "Start free trial"}
                        </button>
                      );
                    })()}
                  </div>
                </div>
              );
            })}
          </div>

          <p className="mt-4 text-center text-xs">
            {isIndia ? "Prices in Indian Rupees (INR)" : "Prices in US Dollars (USD)"} · billed monthly
          </p>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-center gap-8 pb-4">
          {[
            { path: "M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z", text: "Secure checkout via Dodo" },
            { path: "M6 18L18 6M6 6l12 12", text: "Cancel anytime" },
          ].map(({ path, text }) => (
            <div key={text} className="flex items-center gap-2 text-xs">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={path} />
              </svg>
              {text}
            </div>
          ))}
        </div>

      </div>
    </div>
  );
}

export default function BillingPage() {
  return (
    <Suspense fallback={null}>
      <BillingContent />
    </Suspense>
  );
}
