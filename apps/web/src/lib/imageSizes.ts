// Shared by /tools/image-size-guide (overview) and its per-platform pages.
// One canonical "main feed post" size per platform — not every format (story,
// cover, banner) to keep scope matched to the character-counter tool.
export interface ImageSizePlatform {
  id: string;
  name: string;
  width: number;
  height: number;
  label: string; // human description of the format this size is for
  ratio: string; // the named ratio this size approximates — not derived from
                  // the raw pixel fraction, real-world specs (e.g. LinkedIn's
                  // 1200x627) are approximations of a named ratio, not exact
                  // small-integer fractions, so reducing them mathematically
                  // produces nonsense like "400:209"
}

export const IMAGE_SIZE_PLATFORMS: ImageSizePlatform[] = [
  { id: "instagram", name: "Instagram",      width: 1080, height: 1350, label: "Feed post (4:5 portrait)", ratio: "4:5" },
  { id: "twitter",   name: "X (Twitter)",    width: 1600, height: 900,  label: "Post image (16:9)",        ratio: "16:9" },
  { id: "linkedin",  name: "LinkedIn",       width: 1200, height: 627,  label: "Post image (landscape)",   ratio: "1.91:1" },
  { id: "facebook",  name: "Facebook",       width: 1200, height: 630,  label: "Feed image",                ratio: "1.91:1" },
  { id: "threads",   name: "Threads",        width: 1080, height: 1350, label: "Feed post (4:5 portrait)", ratio: "4:5" },
  { id: "bluesky",   name: "Bluesky",        width: 1200, height: 675,  label: "Feed image (16:9)",         ratio: "16:9" },
  { id: "mastodon",  name: "Mastodon",       width: 1200, height: 675,  label: "Feed image (16:9)",         ratio: "16:9" },
  { id: "tiktok",    name: "TikTok",         width: 1080, height: 1920, label: "Full-screen video (9:16)", ratio: "9:16" },
  { id: "youtube",   name: "YouTube",        width: 1280, height: 720,  label: "Thumbnail (16:9)",          ratio: "16:9" },
  { id: "pinterest", name: "Pinterest",      width: 1000, height: 1500, label: "Pin image (2:3)",           ratio: "2:3" },
  { id: "telegram",  name: "Telegram",       width: 1280, height: 720,  label: "Shared image (16:9)",       ratio: "16:9" },
  { id: "discord",   name: "Discord",        width: 1920, height: 1080, label: "Embed image (16:9)",        ratio: "16:9" },
];
