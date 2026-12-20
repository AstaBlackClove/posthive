interface Props {
  youtubeSelectedWithNoVideo: boolean;
  pinterestSelectedWithNoImage: boolean;
  pixelfedSelectedWithNoImage: boolean;
  tiktokSelectedWithNoVideo?: boolean;
  instagramSelectedWithNoMedia?: boolean;
  instagramStoryWithNoImage?: boolean;
  instagramTooManyHashtags?: boolean;
  twitterHasLink: boolean;
  twitterLinkBlocked?: boolean;
  blueskyFirstCommentTooLong?: boolean;
  youtubePrivateWithComment?: boolean;
  igMediaType?: "post" | "reel" | "story";
  className?: string;
}

export function WarningsBar({
  youtubeSelectedWithNoVideo,
  pinterestSelectedWithNoImage,
  pixelfedSelectedWithNoImage,
  tiktokSelectedWithNoVideo,
  instagramSelectedWithNoMedia,
  instagramStoryWithNoImage,
  instagramTooManyHashtags,
  twitterHasLink,
  twitterLinkBlocked,
  blueskyFirstCommentTooLong,
  youtubePrivateWithComment,
  igMediaType,
  className,
}: Props) {
  const hasAny =
    instagramSelectedWithNoMedia ||
    instagramStoryWithNoImage ||
    instagramTooManyHashtags ||
    youtubeSelectedWithNoVideo ||
    pinterestSelectedWithNoImage ||
    pixelfedSelectedWithNoImage ||
    tiktokSelectedWithNoVideo ||
    twitterHasLink ||
    blueskyFirstCommentTooLong ||
    youtubePrivateWithComment;

  if (!hasAny) return null;

  return (
    <div
      className={`flex flex-wrap gap-x-6 gap-y-1 px-4 py-2 ${className ?? ""}`}
      style={{ borderTop: "1px solid #2a2a2a", backgroundColor: "#0d0d0d" }}
    >
      {instagramSelectedWithNoMedia && (
        <p className="text-xs font-medium" style={{ color: "#f59e0b" }}>
          ⚠️ {igMediaType === "reel" ? "Add a video for this Reel" : "Instagram requires an image"}
        </p>
      )}
      {instagramStoryWithNoImage && (
        <p className="text-xs font-medium" style={{ color: "#f59e0b" }}>
          ⚠️ Add an image for the Instagram Story
        </p>
      )}
      {instagramTooManyHashtags && (
        <p className="text-xs font-medium" style={{ color: "#ef4444" }}>
          ⚠️ Instagram allows at most 30 hashtags per caption or comment, one of these has more and will be rejected at publish time
        </p>
      )}
      {youtubeSelectedWithNoVideo && (
        <p className="text-xs font-medium" style={{ color: "#ef4444" }}>
          ⚠️ YouTube requires a video before you can schedule this post
        </p>
      )}
      {tiktokSelectedWithNoVideo && (
        <p className="text-xs font-medium" style={{ color: "#ef4444" }}>
          ⚠️ TikTok requires a video — attach an mp4 or mov file before scheduling
        </p>
      )}
      {pinterestSelectedWithNoImage && (
        <p className="text-xs font-medium" style={{ color: "#f59e0b" }}>
          ⚠️ Pinterest requires an image add one or the Pin will be skipped
        </p>
      )}
      {pixelfedSelectedWithNoImage && (
        <p className="text-xs font-medium" style={{ color: "#f59e0b" }}>
          ⚠️ Pixelfed requires at least one image
        </p>
      )}
      {twitterHasLink && twitterLinkBlocked && (
        <p className="text-xs font-medium" style={{ color: "#ef4444" }}>
          ⚠️ X/Twitter charges $0.20 per tweet containing a link — remove the URL, or upgrade to Pro/Team to post it anyway
        </p>
      )}
      {twitterHasLink && !twitterLinkBlocked && (
        <p className="text-xs font-medium" style={{ color: "#f59e0b" }}>
          ⚠️ This tweet contains a link — X/Twitter will charge $0.20 to post it
        </p>
      )}
      {blueskyFirstCommentTooLong && (
        <p className="text-xs font-medium" style={{ color: "#f59e0b" }}>
          ⚠️ Bluesky first comment exceeds 300 characters — use &quot;Customize per platform&quot; to set a shorter version for Bluesky
        </p>
      )}
      {youtubePrivateWithComment && (
        <p className="text-xs font-medium" style={{ color: "#f59e0b" }}>
          ⚠️ YouTube private videos can&apos;t receive comments — the first comment will be skipped
        </p>
      )}
    </div>
  );
}
