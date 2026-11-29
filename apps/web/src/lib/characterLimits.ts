// Shared by /tools/character-counter (overview) and its per-platform pages.
export interface CharLimitPlatform {
  id: string;
  name: string;
  limit: number;
}

export const CHAR_LIMIT_PLATFORMS: CharLimitPlatform[] = [
  { id: "twitter",   name: "X (Twitter)",   limit: 280 },
  { id: "instagram", name: "Instagram",      limit: 2200 },
  { id: "linkedin",  name: "LinkedIn",       limit: 3000 },
  { id: "facebook",  name: "Facebook",       limit: 63206 },
  { id: "threads",   name: "Threads",        limit: 500 },
  { id: "bluesky",   name: "Bluesky",        limit: 300 },
  { id: "mastodon",  name: "Mastodon",       limit: 500 },
  { id: "tiktok",    name: "TikTok",         limit: 2200 },
  { id: "youtube",   name: "YouTube",        limit: 5000 },
  { id: "pinterest", name: "Pinterest",      limit: 500 },
  { id: "telegram",  name: "Telegram",       limit: 4096 },
  { id: "discord",   name: "Discord",        limit: 2000 },
];
