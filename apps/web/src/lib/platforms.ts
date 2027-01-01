/**
 * Every platform Posthive publishes to. One list, used by the nav, the footer,
 * the landing grid, /pricing and /agent.
 *
 * Lives here rather than in LandingNav because that file is "use client":
 * importing a non-component value from a client module into a Server
 * Component yields a client-reference proxy, not the array, and calling
 * .map on it throws at runtime.
 *
 * `label`/`desc` read as nav copy, footer copy and the landing tile
 * caption. `iconUrl` overrides the favicon lookup.
 */
export interface Platform {
  platform: string;
  label: string;
  desc: string;
  domain: string;
  iconUrl?: string;
}

export const PLATFORMS_NAV: Platform[] = [
  { platform: "bluesky", label: "Bluesky", desc: "300 chars, AT Protocol", domain: "bsky.app" },
  { platform: "threads", label: "Threads", desc: "500 chars, Meta OAuth", domain: "threads.net" },
  { platform: "instagram", label: "Instagram", desc: "Posts, Reels & Stories", domain: "instagram.com" },
  { platform: "tiktok", label: "TikTok", desc: "Videos, Content Posting API", domain: "tiktok.com" },
  { platform: "facebook", label: "Facebook Pages", desc: "Pages, Graph API", domain: "facebook.com" },
  { platform: "linkedin", label: "LinkedIn", desc: "3,000 chars, professional", domain: "linkedin.com" },
  { platform: "twitter", label: "X (Twitter)", desc: "100 tweets/mo, Pro & Team", domain: "x.com" },
  { platform: "mastodon", label: "Mastodon", desc: "500 chars, federated", domain: "mastodon.social" },
  { platform: "pixelfed", label: "Pixelfed", desc: "2,001 chars, photo-first, fediverse", domain: "pixelfed.social" },
  { platform: "youtube", label: "YouTube", desc: "Shorts & video, Google OAuth", domain: "youtube.com" },
  { platform: "pinterest", label: "Pinterest", desc: "Pins, image required", domain: "pinterest.com" },
  { platform: "telegram", label: "Telegram", desc: "4,096 chars, Bot API", domain: "telegram.org" },
  { platform: "nostr", label: "Nostr", desc: "Keypair, decentralized", domain: "nostr.com", iconUrl: "/Nostr.svg" },
  { platform: "discord", label: "Discord", desc: "2,000 chars, Bot + webhook", domain: "discord.com" },
  { platform: "tumblr", label: "Tumblr", desc: "4,096 chars, OAuth 1.0a", domain: "tumblr.com" },
  { platform: "lemmy", label: "Lemmy", desc: "Federated, username + password", domain: "join-lemmy.org" },
  { platform: "googlebusiness", label: "Google Business", desc: "1,500 chars, Google OAuth", domain: "business.google.com" },
];
