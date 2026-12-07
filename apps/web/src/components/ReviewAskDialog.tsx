"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";

const accent = "#5b63d3";

export function ReviewAskDialog() {
  const [open, setOpen] = useState(false);
  const [reviewUrl, setReviewUrl] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    apiFetch<{ shouldAsk: boolean; reviewUrl: string | null }>("/user/review-prompt")
      .then((res) => {
        if (res.shouldAsk) {
          setReviewUrl(res.reviewUrl);
          setOpen(true);
        }
      })
      .catch(() => {});
  }, []);

  if (!open) return null;

  function respond(action: "dismiss" | "optout") {
    apiFetch("/user/review-prompt/respond", {
      method: "POST",
      body: JSON.stringify({ action }),
    }).catch(() => {});
    setOpen(false);
  }

  async function sendTestimonial() {
    if (!message.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      await apiFetch("/user/review-prompt/respond", {
        method: "POST",
        body: JSON.stringify({ action: "testimonial", message }),
      });
      setSent(true);
    } catch {
      setError("Couldn't send that — your message is still here, try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-md rounded-xl border p-6" style={{ backgroundColor: "#111111", borderColor: "#2a2a2a" }}>
        {sent ? (
          <>
            <p className="text-lg font-semibold" style={{ color: "#ededed" }}>Thank you!</p>
            <p className="mt-2 text-sm" style={{ color: "#888888" }}>We read every word of this.</p>
            <button
              onClick={() => setOpen(false)}
              className="mt-4 rounded-lg px-4 py-2 text-sm font-medium"
              style={{ backgroundColor: "#ffffff", color: "#0a0a0a" }}
            >
              Close
            </button>
          </>
        ) : (
          <>
            <p className="text-lg font-semibold" style={{ color: "#ededed" }}>Enjoying Posthive?</p>
            <p className="mt-2 text-sm" style={{ color: "#888888" }}>
              A quick word from you helps other people find us. Takes 30 seconds.
            </p>

            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="What's it been like using Posthive?"
              rows={3}
              className="mt-4 w-full rounded-lg border p-3 text-sm outline-none"
              style={{ backgroundColor: "#0a0a0a", borderColor: "#2a2a2a", color: "#ededed" }}
            />

            {error && (
              <p className="mt-2 text-xs" style={{ color: "#f87171" }}>{error}</p>
            )}

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                onClick={sendTestimonial}
                disabled={sending || !message.trim()}
                className="rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-50"
                style={{ backgroundColor: "#ffffff", color: "#0a0a0a" }}
              >
                {sending ? "Sending…" : "Send"}
              </button>
              {reviewUrl && (
                <a
                  href={reviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => respond("dismiss")}
                  className="rounded-lg border px-4 py-2 text-sm font-medium"
                  style={{ borderColor: accent, color: accent }}
                >
                  Leave a review instead →
                </a>
              )}
              <button
                onClick={() => respond("dismiss")}
                className="rounded-lg px-4 py-2 text-sm"
                style={{ color: "#888888" }}
              >
                Maybe later
              </button>
            </div>

            <button
              onClick={() => respond("optout")}
              className="mt-3 block text-xs underline"
              style={{ color: "#888888" }}
            >
              Don't ask me again
            </button>
          </>
        )}
      </div>
    </div>
  );
}
