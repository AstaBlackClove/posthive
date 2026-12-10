// PostHog client init — fires only when both flags are set, so self-hosters
// collect no data by default and never need a PostHog account to deploy.
import posthog from "posthog-js";

if (process.env.NEXT_PUBLIC_ENABLE_ANALYTICS === "true" && process.env.NEXT_PUBLIC_POSTHOG_KEY) {
  posthog.init(process.env.NEXT_PUBLIC_POSTHOG_KEY, {
    api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://us.i.posthog.com",
    capture_pageview: "history_change",
    person_profiles: "identified_only",
  });
}
