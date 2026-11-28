import type { Account } from "@prisma/client";

export type { Account };

/**
 * What createPost returns. platformPostId is stored on PostJobTarget so we
 * never re-post after a crash. replyContext is whatever the platform needs
 * to target a reply — passed straight back into createComment.
 */
export interface PostResult {
  platformPostId: string;
  replyContext: unknown; // stored as JSON in PostJobTarget.replyContext
  permalink?: string; // direct link to the live post, when the platform exposes one
}

export interface CommentResult {
  platformCommentId: string | null;
}

export interface AnalyticsResult {
  likes?: number;
  reposts?: number;
  replies?: number;
  saves?: number;        // bookmarks/saves (platform-specific; Instagram only for now)
  views?: number;       // impressions / views (platform-specific)
  fetchedAt: string;   // ISO timestamp
}

/**
 * Every platform adapter must implement this interface.
 * The runner talks to adapters only through these four members.
 */
export interface PlatformAdapter {
  /** Lowercase platform identifier, matches Account.platform */
  name: string;

  /**
   * Called before every API call. Should check token expiry and refresh if
   * needed. Returns the (possibly updated) account record so the caller can
   * persist new tokens.
   */
  refreshTokenIfNeeded(account: Account): Promise<Account>;

  /**
   * Publish the post. Must be idempotent-safe: the runner persists
   * platformPostId immediately after this resolves, so on a crash-resume
   * this won't be called again for the same target.
   */
  createPost(
    account: Account,
    content: {
      text: string;
      mediaUrls: string[];
      altTexts?: string[];
      mediaType?: "post" | "reel" | "story";
      youtubeType?: "short" | "video"; // YouTube: upload as a Short (default) or a regular video
      youtubeVideoUrl?: string;        // YouTube: external video URL (no extension needed — bypasses isVideoUrl check)
      youtubeThumbnailUrl?: string;    // YouTube: custom thumbnail image URL (requires phone-verified channel)
      youtubeVisibility?: "public" | "unlisted" | "private"; // YouTube: privacy status
      youtubeTags?: string[];          // YouTube: search tags (max 500 chars total)
      youtubeMadeForKids?: boolean;    // YouTube: self-declared made for kids
      youtubePaidPromotion?: boolean; // YouTube: self-declared paid product placement / sponsorship
      locationId?: string;           // Instagram: Facebook Place ID for location tagging
      userTags?: string[];           // Instagram: usernames to tag in the post
      collaborators?: string[];      // Instagram: usernames to add as collaborators
      instagramTrialReel?: boolean;  // Instagram: publish as a Trial Reel (shown to non-followers first)
      instagramTrialGraduation?: "MANUAL" | "SS_PERFORMANCE"; // Instagram: how the trial reel graduates to followers
      instagramCoverUrl?: string;    // Instagram: custom cover image for a Reel
      pixelfedSensitive?: boolean;   // Pixelfed: blur media behind content warning
      pixelfedVisibility?: "public" | "unlisted" | "private"; // Pixelfed: audience
      linkedinVisibility?: "PUBLIC" | "CONNECTIONS"; // LinkedIn: post audience
      blueskyLanguage?: string;          // Bluesky: BCP-47 language tag e.g. "en"
      blueskyContentWarning?: string;    // Bluesky: self-label e.g. "sexual", "nudity", "porn", "gore"
    }
  ): Promise<PostResult>;

  /**
   * Publish a reply to the post created by createPost.
   * replyContext is the exact value returned from createPost — cast it to
   * whatever shape your platform needs.
   */
  createComment(
    account: Account,
    replyContext: unknown,
    comment: string
  ): Promise<CommentResult>;

  getAnalytics?(
    account: Account,
    platformPostId: string
  ): Promise<AnalyticsResult>;
}
