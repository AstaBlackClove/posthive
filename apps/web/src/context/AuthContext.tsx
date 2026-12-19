"use client";

import { createContext, useContext, useEffect, useState, useCallback } from "react";
import posthog from "posthog-js";
import { getSession, logout as apiLogout, type AuthUser } from "../lib/auth";

const ANALYTICS_ENABLED = process.env.NEXT_PUBLIC_ENABLE_ANALYTICS === "true" && !!process.env.NEXT_PUBLIC_POSTHOG_KEY;

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null, loading: true,
  refresh: async () => {}, logout: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const u = await getSession();
    setUser(u);
    setLoading(false);
    if (ANALYTICS_ENABLED && u) posthog.identify(u.id, { email: u.email, name: u.name });
  }, []);

  const logout = useCallback(async () => {
    await apiLogout();
    setUser(null);
    if (ANALYTICS_ENABLED) posthog.reset();
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  // Activation funnel — these two custom events already fire wherever an
  // account connect or a real (non-dry-run) post schedule succeeds; this is
  // the one place that turns them into PostHog events for the funnel.
  useEffect(() => {
    if (!ANALYTICS_ENABLED) return;
    const onAccountConnected = () => posthog.capture("account_connected");
    const onPostScheduled = (e: Event) =>
      posthog.capture("post_scheduled", { platforms: (e as CustomEvent<{ platforms?: string[] }>).detail?.platforms });
    window.addEventListener("ph:account-connected", onAccountConnected);
    window.addEventListener("ph:post-scheduled", onPostScheduled);
    return () => {
      window.removeEventListener("ph:account-connected", onAccountConnected);
      window.removeEventListener("ph:post-scheduled", onPostScheduled);
    };
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, refresh, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
