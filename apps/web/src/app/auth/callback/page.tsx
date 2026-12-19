"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import posthog from "posthog-js";
import { useAuth } from "../../../context/AuthContext";
import { safeReturnTo } from "../../../lib/safeReturnTo";

const ANALYTICS_ENABLED = process.env.NEXT_PUBLIC_ENABLE_ANALYTICS === "true" && !!process.env.NEXT_PUBLIC_POSTHOG_KEY;

function CallbackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refresh } = useAuth();
  const ran = useRef(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;

    const returnTo = safeReturnTo(searchParams.get("returnTo"), "/compose");
    const [returnPath, returnQuery] = returnTo.split("?");
    const returnParams = new URLSearchParams(returnQuery);
    const isNewSignup = returnParams.get("signedUp") === "1";
    returnParams.delete("signedUp");
    const remaining = returnParams.toString();
    const cleanReturnTo = isNewSignup ? (remaining ? `${returnPath}?${remaining}` : returnPath) : returnTo;

    // API already set cookies (both local and Supabase PKCE modes).
    // Just refresh the auth context and navigate.
    refresh()
      .then(() => {
        if (isNewSignup && ANALYTICS_ENABLED) posthog.capture("signed_up", { method: "google" });
        router.replace(cleanReturnTo);
      })
      .catch(() => setFailed(true));
  }, [refresh, router, searchParams]);

  if (failed) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#0a0a0a" }}>
        <div style={{ textAlign: "center" }}>
          <p style={{ fontSize: 14, color: "#f87171", marginBottom: 12 }}>Sign-in failed. Please try again.</p>
          <a href="/login" style={{ fontSize: 13, color: "#5b63d3" }}>Back to login</a>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#0a0a0a" }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16 }}>
        <div style={{
          width: 32, height: 32, border: "2px solid #2a2a2a", borderTopColor: "#5b63d3",
          borderRadius: "50%", animation: "spin 0.7s linear infinite",
        }} />
        <p style={{ fontSize: 13, color: "#555" }}>Signing you in…</p>
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

export default function AuthCallbackPage() {
  return (
    <Suspense fallback={null}>
      <CallbackContent />
    </Suspense>
  );
}
