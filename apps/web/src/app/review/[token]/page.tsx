"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { apiFetch } from "../../../lib/api";
import { PlatformIcon } from "../../../components/PlatformIcon";

interface ReviewTarget {
  platform: string;
  displayName: string;
  avatarUrl: string | null;
}

interface ReviewData {
  resolved: false;
  text: string;
  mediaUrls: string[];
  commentText: string | null;
  scheduledFor: string | null;
  targets: ReviewTarget[];
}

interface ResolvedData {
  resolved: true;
  result: "approved" | "rejected";
  resolvedAt: string;
}

type Phase = "loading" | "ready" | "error" | "approved" | "rejected";

export default function ReviewPage() {
  const { token } = useParams<{ token: string }>();
  const [phase, setPhase] = useState<Phase>("loading");
  const [error, setError] = useState("");
  const [data, setData] = useState<ReviewData | null>(null);
  const [resolvedAt, setResolvedAt] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [showNote, setShowNote] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    apiFetch<ReviewData | ResolvedData>(`/public/review/${token}`)
      .then((d) => {
        if (d.resolved) { setResolvedAt(d.resolvedAt); setPhase(d.result); return; }
        setData(d);
        setPhase("ready");
      })
      .catch((e) => { setError(String(e.message ?? e)); setPhase("error"); });
  }, [token]);

  async function approve() {
    setSubmitting(true);
    try {
      await apiFetch(`/public/review/${token}/approve`, { method: "POST" });
      setPhase("approved");
    } catch (e) {
      setError(String((e as Error).message ?? e));
    } finally {
      setSubmitting(false);
    }
  }

  async function reject() {
    setSubmitting(true);
    try {
      await apiFetch(`/public/review/${token}/reject`, {
        method: "POST",
        body: JSON.stringify({ note: note.trim() || undefined }),
      });
      setPhase("rejected");
    } catch (e) {
      setError(String((e as Error).message ?? e));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-12" style={{ backgroundColor: "#0a0a0a" }}>
      <div className="w-full max-w-lg">
        <div className="flex items-center justify-center gap-2 mb-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/posthivemain.png" alt="Posthive" width={22} height={22} style={{ objectFit: "contain" }} />
          <span className="text-sm font-semibold" style={{ color: "#ededed" }}>Posthive</span>
          <span className="text-xs" style={{ color: "#444" }}>·</span>
          <span className="text-xs" style={{ color: "#666" }}>Post review</span>
        </div>

        {phase === "loading" && (
          <div className="rounded-xl overflow-hidden animate-pulse" style={{ backgroundColor: "#111111", border: "1px solid #2a2a2a" }}>
            <div className="px-5 pt-5 pb-4" style={{ borderBottom: "1px solid #1a1a1a" }}>
              <div className="h-3 w-24 rounded mb-3" style={{ backgroundColor: "#1a1a1a" }} />
              <div className="flex gap-2">
                <div className="h-7 w-24 rounded-full" style={{ backgroundColor: "#1a1a1a" }} />
                <div className="h-7 w-20 rounded-full" style={{ backgroundColor: "#1a1a1a" }} />
              </div>
            </div>
            <div className="px-5 py-4" style={{ borderBottom: "1px solid #1a1a1a" }}>
              <div className="h-3 w-full rounded mb-2" style={{ backgroundColor: "#1a1a1a" }} />
              <div className="h-3 w-3/4 rounded mb-3" style={{ backgroundColor: "#1a1a1a" }} />
              <div className="flex gap-2">
                <div className="w-20 h-20 rounded-lg" style={{ backgroundColor: "#1a1a1a" }} />
                <div className="w-20 h-20 rounded-lg" style={{ backgroundColor: "#1a1a1a" }} />
              </div>
            </div>
            <div className="px-5 py-4 flex gap-2">
              <div className="flex-1 h-10 rounded-lg" style={{ backgroundColor: "#1a1a1a" }} />
              <div className="flex-1 h-10 rounded-lg" style={{ backgroundColor: "#1a1a1a" }} />
            </div>
          </div>
        )}

        {phase === "error" && (
          <div className="rounded-xl p-8 text-center" style={{ backgroundColor: "#111111", border: "1px solid #2a2a2a" }}>
            <div className="w-10 h-10 rounded-full flex items-center justify-center mx-auto mb-3" style={{ backgroundColor: "rgba(248,113,113,0.1)" }}>
              <svg className="w-5 h-5" fill="none" stroke="#f87171" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
              </svg>
            </div>
            <p className="text-sm" style={{ color: "#ededed" }}>{error}</p>
          </div>
        )}

        {phase === "approved" && (
          <div className="rounded-xl p-8 text-center" style={{ backgroundColor: "#111111", border: "1px solid #2a2a2a" }}>
            <div className="w-10 h-10 rounded-full flex items-center justify-center mx-auto mb-3" style={{ backgroundColor: "rgba(74,222,128,0.1)" }}>
              <svg className="w-5 h-5" fill="none" stroke="#4ade80" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M4.5 12.75l6 6 9-13.5" />
              </svg>
            </div>
            <p className="text-sm font-semibold" style={{ color: "#ededed" }}>{resolvedAt ? "Already approved" : "Approved"}</p>
            <p className="text-xs mt-1" style={{ color: "#666" }}>
              {resolvedAt
                ? `This post was approved and scheduled on ${new Date(resolvedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}.`
                : "This post is now scheduled."}
            </p>
          </div>
        )}

        {phase === "rejected" && (
          <div className="rounded-xl p-8 text-center" style={{ backgroundColor: "#111111", border: "1px solid #2a2a2a" }}>
            <div className="w-10 h-10 rounded-full flex items-center justify-center mx-auto mb-3" style={{ backgroundColor: "rgba(245,158,11,0.1)" }}>
              <svg className="w-5 h-5" fill="none" stroke="#f59e0b" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 9.75l4.5 4.5m0-4.5l-4.5 4.5M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <p className="text-sm font-semibold" style={{ color: "#ededed" }}>{resolvedAt ? "Already reviewed" : "Feedback sent"}</p>
            <p className="text-xs mt-1" style={{ color: "#666" }}>
              {resolvedAt
                ? `Changes were requested on this post on ${new Date(resolvedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}.`
                : "This post was not approved."}
            </p>
          </div>
        )}

        {phase === "ready" && data && (
          <div className="rounded-xl overflow-hidden" style={{ backgroundColor: "#111111", border: "1px solid #2a2a2a", boxShadow: "0 8px 30px rgba(0,0,0,0.3)" }}>
            <div className="px-5 pt-5 pb-4" style={{ borderBottom: "1px solid #1a1a1a" }}>
              <p className="text-xs font-semibold mb-3" style={{ color: "#555" }}>POSTING TO</p>
              <div className="flex flex-wrap gap-2">
                {data.targets.map((t, i) => (
                  <span key={i} className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold"
                    style={{ backgroundColor: "#1a1a1a", color: "#ededed", border: "1px solid #2a2a2a" }}>
                    <PlatformIcon platform={t.platform} size={12} />
                    {t.displayName}
                  </span>
                ))}
              </div>
            </div>

            <div className="px-5 py-4" style={{ borderBottom: "1px solid #1a1a1a" }}>
              <p className="text-sm whitespace-pre-wrap" style={{ color: "#ededed" }}>{data.text}</p>
              {data.commentText && (
                <p className="mt-2 text-xs flex items-start gap-1" style={{ color: "#666" }}>
                  <span>↳</span><span className="italic">{data.commentText}</span>
                </p>
              )}
              {data.mediaUrls.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {data.mediaUrls.map((url, i) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={i} src={url} alt="" className="w-20 h-20 rounded-lg object-cover" style={{ border: "1px solid #2a2a2a" }} />
                  ))}
                </div>
              )}
            </div>

            {data.scheduledFor && (
              <div className="px-5 py-3 text-xs" style={{ borderBottom: "1px solid #1a1a1a", color: "#666" }}>
                Scheduled for {new Date(data.scheduledFor).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
              </div>
            )}

            <div className="px-5 py-4">
              {!showNote ? (
                <div className="flex gap-2">
                  <button
                    onClick={approve}
                    disabled={submitting}
                    className="flex-1 py-2.5 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60"
                    style={{ backgroundColor: "#ffffff", color: "#0a0a0a" }}
                  >
                    {submitting && <Spinner color="#0a0a0a" />}
                    Approve
                  </button>
                  <button
                    onClick={() => setShowNote(true)}
                    disabled={submitting}
                    className="flex-1 py-2.5 rounded-lg text-sm font-semibold disabled:opacity-60"
                    style={{ backgroundColor: "#1a1a1a", color: "#ededed", border: "1px solid #2a2a2a" }}
                  >
                    Request changes
                  </button>
                </div>
              ) : (
                <div>
                  <textarea
                    placeholder="What should change? (optional)"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    rows={3}
                    className="w-full bg-transparent text-sm resize-none focus:outline-none rounded-lg p-3 mb-3"
                    style={{ color: "#ededed", border: "1px solid #2a2a2a" }}
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={reject}
                      disabled={submitting}
                      className="flex-1 py-2.5 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60"
                      style={{ backgroundColor: "#f59e0b", color: "#0a0a0a" }}
                    >
                      {submitting && <Spinner color="#0a0a0a" />}
                      Send feedback
                    </button>
                    <button
                      onClick={() => setShowNote(false)}
                      disabled={submitting}
                      className="py-2.5 px-4 rounded-lg text-sm font-semibold"
                      style={{ backgroundColor: "#1a1a1a", color: "#ededed", border: "1px solid #2a2a2a" }}
                    >
                      Back
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Spinner({ color }: { color: string }) {
  return (
    <svg className="w-3.5 h-3.5 animate-spin" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke={color} strokeWidth="3" />
      <path className="opacity-90" fill={color} d="M4 12a8 8 0 018-8v3a5 5 0 00-5 5H4z" />
    </svg>
  );
}
