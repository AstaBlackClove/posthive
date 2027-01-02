import type { MetadataRoute } from "next";
import { CHAR_LIMIT_PLATFORMS } from "../lib/characterLimits";
import { IMAGE_SIZE_PLATFORMS } from "../lib/imageSizes";

const FEATURE_SLUGS = [
  "multi-platform-posting",
  "instagram-reels-scheduler",
  "drag-to-reschedule",
  "first-comment",
  "per-platform-overrides",
  "bulk-csv-scheduling",
  "self-hostable",
];

const PLATFORM_SLUGS = [
  "bluesky",
  "threads",
  "instagram",
  "linkedin",
  "mastodon",
  "pixelfed",
  "youtube",
  "facebook",
  "twitter",
  "pinterest",
  "telegram",
  "nostr",
  "discord",
  "tumblr",
  "lemmy",
];

export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.NEXT_PUBLIC_WEB_URL ?? "https://posthive.co";
  const now = new Date();

  return [
    { url: base,                  lastModified: now, changeFrequency: "weekly",  priority: 1.0 },
    { url: `${base}/pricing`,     lastModified: now, changeFrequency: "monthly", priority: 0.9 },
    { url: `${base}/docs`,        lastModified: now, changeFrequency: "weekly",  priority: 0.8 },
    { url: `${base}/blog`,        lastModified: now, changeFrequency: "weekly",  priority: 0.7 },
    { url: `${base}/blog/introducing-posthive`,                      lastModified: now, changeFrequency: "monthly", priority: 0.6 },
    { url: `${base}/blog/best-social-media-scheduler`,               lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${base}/blog/how-to-schedule-instagram-reels`,           lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${base}/blog/automate-short-form-video-reels-tiktok-shorts`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${base}/blog/canva-social-media-scheduler-alternative`,  lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${base}/blog/buffer-alternative-open-source`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${base}/blog/hootsuite-alternative`,                        lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${base}/blog/how-to-schedule-first-comment-instagram`,     lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${base}/blog/storrito-alternative`,                        lastModified: now, changeFrequency: "monthly", priority: 0.7 },
    { url: `${base}/blog/open-source-social-media-scheduler`,          lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${base}/blog/postiz-alternative-open-source`,              lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${base}/for-developers`,                   lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${base}/agent`,                            lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${base}/privacy`,     lastModified: now, changeFrequency: "yearly",  priority: 0.3 },
    { url: `${base}/terms`,       lastModified: now, changeFrequency: "yearly",  priority: 0.3 },
    ...FEATURE_SLUGS.map(slug => ({
      url: `${base}/features/${slug}`,
      lastModified: now,
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
    ...PLATFORM_SLUGS.map(slug => ({
      url: `${base}/platforms/${slug}`,
      lastModified: now,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
    { url: `${base}/tools/character-counter`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    ...CHAR_LIMIT_PLATFORMS.map(p => ({
      url: `${base}/tools/character-counter/${p.id}`,
      lastModified: now,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
    { url: `${base}/tools/image-size-guide`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    ...IMAGE_SIZE_PLATFORMS.map(p => ({
      url: `${base}/tools/image-size-guide/${p.id}`,
      lastModified: now,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
    { url: `${base}/login`,       lastModified: now, changeFrequency: "yearly",  priority: 0.4 },
    { url: `${base}/register`,    lastModified: now, changeFrequency: "yearly",  priority: 0.5 },
  ];
}
