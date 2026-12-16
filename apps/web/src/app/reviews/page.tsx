"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "../../lib/api";
import { PlatformIcon } from "../../components/PlatformIcon";

interface ReviewTarget {
  accountId: string;
  account: { platform: string; displayName: string } | null;
}

interface ReviewItem {
  id: string;
  result: "approved" | "rejected";
  note: string | null;
  createdAt: string;
  postJob: {
    id: string;
    content: string;
    status: string;
    targets: ReviewTarget[];
  };
}

export default function ReviewsPage() {
  const router = useRouter();
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    apiFetch<{ items: ReviewItem[] }>("/reviews")
      .then((d) => setItems(d.items))
      .catch((e) => setError(String(e.message ?? e)))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="flex flex-col h-full overflow-hidden" style={{ backgroundColor: "#0a0a0a" }}>
      {/* Top bar */}
      <div className="flex items-center justify-between pl-16 pr-4 md:px-8 flex-shrink-0 relative"
        style={{ height: 65, borderBottom: "1px solid #2a2a2a", backgroundColor: "#111111" }}>
        <div className="min-w-0 flex items-center gap-2">
          <h1 className="text-lg font-bold" style={{ color: "#ededed" }}>Reviews</h1>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0 relative">
          <button
            onClick={() => setShowGuide((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-semibold rounded-xl transition-colors hover:opacity-80"
            style={{ backgroundColor: "#1a1a1a", color: "#888", border: "1px solid #2a2a2a" }}
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span className="hidden sm:inline">How it works</span>
          </button>

          {showGuide && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setShowGuide(false)} />
              <div className="absolute right-0 top-[52px] z-50 rounded-xl p-4 w-96 max-w-[calc(100vw-2rem)] shadow-xl text-left"
                style={{ backgroundColor: "#161618", border: "1px solid #2a2a2a" }}>
                <p className="text-xs font-semibold mb-2" style={{ color: "#5b63d3" }}>How to get a client review</p>
                <ol className="text-sm space-y-1.5 list-decimal list-inside" style={{ color: "#aaa" }}>
                  <li>Write a post in Compose, set a date/time, then click <strong style={{ color: "#ededed" }}>Save Draft</strong> (not Schedule Post).</li>
                  <li>Go to Posts → <strong style={{ color: "#ededed" }}>Drafts</strong> and click the share icon on that draft — a review link gets copied to your clipboard.</li>
                  <li>Send that link to your client. No Posthive account needed on their end.</li>
                  <li>They approve (schedules it for real) or request changes (emails you their note) — every round shows up here.</li>
                </ol>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="p-8 max-w-3xl overflow-y-auto">
        {loading && <p className="text-sm" style={{ color: "#666" }}>Loading…</p>}
        {error && <p className="text-sm" style={{ color: "#f87171" }}>{error}</p>}
        {!loading && !error && items.length === 0 && (
          <p className="text-sm" style={{ color: "#666" }}>No review activity yet.</p>
        )}

        <div className="space-y-3">
          {items.map((item) => {
            const content = JSON.parse(item.postJob.content) as { text: string };
            const isApproved = item.result === "approved";
            return (
              <div key={item.id}
                className="rounded-xl p-4 cursor-pointer hover:brightness-110 transition"
                style={{ backgroundColor: "#111111", border: "1px solid #2a2a2a" }}
                onClick={() => router.push("/jobs")}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    {item.postJob.targets.map((t, i) => (
                      <span key={i} className="flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium"
                        style={{ backgroundColor: "#1a1a1a", color: "#aaa", border: "1px solid #2a2a2a" }}>
                        <PlatformIcon platform={t.account?.platform ?? "unknown"} size={11} />
                        {t.account?.displayName ?? "unknown"}
                      </span>
                    ))}
                  </div>
                  <span className="text-xs flex-shrink-0 px-2 py-0.5 rounded-full font-semibold"
                    style={isApproved
                      ? { backgroundColor: "rgba(74,222,128,0.1)", color: "#4ade80" }
                      : { backgroundColor: "rgba(245,158,11,0.1)", color: "#f59e0b" }}>
                    {isApproved ? "Approved" : "Changes requested"}
                  </span>
                </div>

                <p className="text-sm mt-2 line-clamp-2" style={{ color: "#ededed" }}>{content.text}</p>

                {item.note && (
                  <p className="text-xs mt-2 rounded-md px-2 py-1.5 flex items-start gap-1.5"
                    style={{ backgroundColor: "#0a0a0a", color: "#bbb", border: "1px solid #1f1f1f" }}>
                    <span className="flex-shrink-0">💬</span>
                    <span>{item.note}</span>
                  </p>
                )}

                <p className="text-xs mt-2" style={{ color: "#555" }}>
                  {new Date(item.createdAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
