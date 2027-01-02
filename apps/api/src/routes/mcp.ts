/**
 * Posthive MCP — HTTP/SSE connector endpoint
 *
 * Implements the MCP Streamable HTTP transport so Claude.ai custom connectors,
 * Cursor, and any HTTP-capable MCP client can drive Posthive without a local
 * binary.
 *
 * Endpoint: POST /mcp
 * Auth:     Authorization: Bearer ph_...  (same API key as REST API)
 *
 * All agent-created posts default to draft=true. Nothing publishes without
 * the user's explicit approval in the Posthive review queue.
 */

import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { prisma } from "../lib/prisma.js";
import { schedulePostJob } from "../lib/queue.js";
import { validateStoredContent, type StoredContent } from "../lib/platformValidation.js";
import { imageLimitError, enforcePlan } from "../lib/enforcePlan.js";
import { findDeadMediaUrl } from "../lib/mediaFormat.js";
import { withApiKey, canUseApi } from "../lib/auth/withApiKey.js";
import { getOwnedInstagramAccount, resolveMediaTarget, validateCreateRuleInput, MAX_MESSAGE_LENGTH, type CreateRuleInput } from "./autoReplyRules.js";

async function withMcpGate(req: FastifyRequest, reply: FastifyReply): Promise<void> {
  const user = req.apiKeyUser!;
  if (!canUseApi(user.plan, user.planStatus)) {
    return reply.status(403).send({
      error: "MCP access requires a Pro or Team plan. Upgrade at posthive.co/billing",
    });
  }
}

// ─── Tools ────────────────────────────────────────────────────────────────────

const TOOLS = [
  {
    name: "list_accounts",
    description:
      "List all connected social media accounts for this Posthive workspace. " +
      "Returns account IDs, platforms, and display names. Use these IDs when creating posts.",
    inputSchema: { type: "object" as const, properties: {}, required: [] },
    outputSchema: {
      type: "object" as const,
      properties: {
        accounts: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id:          { type: "string" },
              platform:    { type: "string" },
              displayName: { type: "string" },
              avatarUrl:   { type: ["string", "null"] },
              createdAt:   { type: "string" },
            },
          },
        },
      },
    },
    annotations: { title: "List Accounts", readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  {
    name: "create_post",
    description:
      "Create a post in Posthive. " +
      "BY DEFAULT posts are saved as DRAFTS and require manual approval in the Posthive review queue before anything is published. " +
      "Nothing is published automatically unless schedule_directly is explicitly set to true with a future scheduled_time. " +
      "Use list_accounts to get valid account IDs before calling this tool. " +
      "Each platform has its own character limit for both the post text and the first_comment — the request is rejected with a 400 if either exceeds it for any selected account: " +
      "Bluesky 300, Threads/Mastodon/Pinterest 500, Instagram/TikTok 2200, Discord 2000, LinkedIn 3000, Telegram/Tumblr 4096, YouTube 5000, Nostr/Lemmy 10000, Twitter/X 25000, Facebook 63206. " +
      "Check the content and first_comment length against the shortest limit among the selected platforms before calling, and warn the user if a caption (especially a long hashtag block) would be rejected. " +
      "Required media, also rejected if missing: YouTube and Instagram Reels need a video in media_urls; TikTok needs an .mp4/.mov video plus tiktok_privacy_level; Instagram posts/stories, Pinterest and Pixelfed need at least one image; Bluesky and Threads need text.",
    inputSchema: {
      type: "object" as const,
      properties: {
        content: { type: "string", description: "The post text content." },
        account_ids: {
          type: "array",
          items: { type: "string" },
          description: "Array of account IDs. Use list_accounts to get IDs.",
        },
        media_urls: {
          type: "array",
          items: { type: "string" },
          description: "Array of already-uploaded media URLs (images or video). Upload via POST /api/v1/upload first to get URLs.",
        },
        media_type: {
          type: "string",
          enum: ["post", "reel", "story"],
          description: "Instagram media type. 'post' = feed image/carousel, 'reel' = video reel, 'story' = story. Only relevant for Instagram accounts.",
        },
        instagram_trial_reel: {
          type: "boolean",
          description: "Instagram: publish this Reel as a Trial Reel, shown to non-followers first instead of going straight to followers. Only valid when media_type is 'reel'. Requires the account to have at least 200 followers (Meta's own requirement, not enforced by Posthive).",
        },
        instagram_trial_graduation: {
          type: "string",
          enum: ["MANUAL", "SS_PERFORMANCE"],
          description: "Instagram: how a Trial Reel graduates to followers. 'MANUAL' = you promote it yourself in the Instagram app later. 'SS_PERFORMANCE' = Instagram promotes it automatically if it performs well. Defaults to 'MANUAL'. Only used when instagram_trial_reel is true.",
        },
        instagram_cover_url: {
          type: "string",
          description: "Instagram: custom cover image URL for a Reel. Upload via POST /api/v1/upload first to get a URL. Only valid when media_type is 'reel'.",
        },
        youtube_type: {
          type: "string",
          enum: ["short", "video"],
          description: "YouTube video type. 'short' = YouTube Short (vertical, ≤60s), 'video' = standard upload. Only relevant for YouTube accounts.",
        },
        first_comment: { type: "string", description: "Optional first comment to fire after the post goes live." },
        tiktok_privacy_level: {
          type: "string",
          enum: ["PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS", "FOLLOWER_OF_CREATOR", "SELF_ONLY"],
          description: "Required for TikTok accounts: who can view the video.",
        },
        tiktok_title: { type: "string", description: "Optional TikTok title/caption override." },
        tiktok_disable_comment: { type: "boolean", description: "TikTok: turn off comments." },
        tiktok_disable_duet: { type: "boolean", description: "TikTok: turn off duets." },
        tiktok_disable_stitch: { type: "boolean", description: "TikTok: turn off stitches." },
        tiktok_branded_content: { type: "boolean", description: "TikTok: disclose as paid partnership (branded content)." },
        tiktok_your_brand: { type: "boolean", description: "TikTok: disclose as promoting your own brand." },
        scheduled_time: {
          type: "string",
          description: "ISO 8601 datetime for publish time. Required when schedule_directly is true.",
        },
        schedule_directly: {
          type: "boolean",
          description:
            "When true, post is scheduled directly and publishes at scheduled_time without manual approval. " +
            "Requires scheduled_time. Defaults to false (saves as draft).",
        },
        per_account: {
          type: "object",
          description: "Per-account content overrides. Keys are account IDs.",
          additionalProperties: {
            type: "object",
            properties: { text: { type: "string" }, commentText: { type: "string" } },
          },
        },
        dry_run: { type: "boolean", description: "Full pipeline test without real API calls." },
        repeat_interval: {
          type: "string",
          enum: ["daily", "weekly", "monthly"],
          description: "Repeat this post automatically after each successful publish. Spawns the next occurrence at the same time.",
        },
        repeat_ends_at: {
          type: "string",
          description: "ISO 8601 datetime after which no more repeat occurrences are created. Omit for indefinite repeating.",
        },
      },
      required: ["content", "account_ids"],
    },
    outputSchema: {
      type: "object" as const,
      properties: {
        id:          { type: "string" },
        status:      { type: "string", enum: ["draft", "pending", "done", "failed"] },
        draft:       { type: "boolean" },
        scheduledFor:{ type: ["string", "null"] },
        targets:     { type: "array", items: { type: "object", properties: { id: { type: "string" }, accountId: { type: "string" }, status: { type: "string" } } } },
        _note:       { type: "string" },
      },
    },
    annotations: { title: "Create Post", readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  },
  {
    name: "get_post",
    description: "Get full details of a single post by ID, including per-platform publish status.",
    inputSchema: {
      type: "object" as const,
      properties: {
        post_id: { type: "string", description: "Post ID from list_scheduled_posts or create_post." },
      },
      required: ["post_id"],
    },
    outputSchema: {
      type: "object" as const,
      properties: {
        id:          { type: "string" },
        status:      { type: "string" },
        draft:       { type: "boolean" },
        scheduledFor:{ type: ["string", "null"] },
        content:     { type: "string" },
        firstComment:{ type: ["string", "null"] },
        perAccount:  { type: ["object", "null"] },
        createdAt:   { type: "string" },
        targets: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id:          { type: "string" },
              platform:    { type: "string" },
              displayName: { type: "string" },
              status:      { type: "string" },
              error:       { type: ["string", "null"] },
            },
          },
        },
      },
    },
    annotations: { title: "Get Post", readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  {
    name: "list_scheduled_posts",
    description: "List upcoming scheduled posts and drafts in the queue.",
    inputSchema: {
      type: "object" as const,
      properties: {
        status: {
          type: "string",
          enum: ["pending", "draft", "done", "failed"],
          description: "Filter by status. Omit to return all.",
        },
        limit: { type: "number", description: "Max results (default 20, max 100)." },
      },
      required: [],
    },
    outputSchema: {
      type: "object" as const,
      properties: {
        posts: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id:          { type: "string" },
              status:      { type: "string" },
              scheduledFor:{ type: ["string", "null"] },
              draft:       { type: "boolean" },
              content:     { type: "string" },
              platforms:   { type: "array", items: { type: "string" } },
            },
          },
        },
      },
    },
    annotations: { title: "List Scheduled Posts", readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  {
    name: "approve_draft",
    description:
      "Approve a draft post and schedule it for publishing at a specific time. " +
      "This promotes a draft to the scheduled queue — it will publish at scheduled_time without further approval needed. " +
      "Only works on posts with status 'draft'.",
    inputSchema: {
      type: "object" as const,
      properties: {
        post_id: { type: "string", description: "Post ID of the draft to approve." },
        scheduled_time: { type: "string", description: "ISO 8601 datetime when to publish. Must be in the future." },
      },
      required: ["post_id", "scheduled_time"],
    },
    outputSchema: {
      type: "object" as const,
      properties: {
        id:          { type: "string" },
        status:      { type: "string" },
        scheduledFor:{ type: "string" },
        _note:       { type: "string" },
      },
    },
    annotations: { title: "Approve Draft", readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  },
  {
    name: "update_post",
    description: "Update content or scheduled time of a queued or draft post. Only pending/draft posts can be updated.",
    inputSchema: {
      type: "object" as const,
      properties: {
        post_id: { type: "string", description: "Post ID from list_scheduled_posts." },
        content: { type: "string" },
        scheduled_time: { type: "string", description: "New scheduled time (ISO 8601)." },
        first_comment: { type: "string" },
        per_account: {
          type: "object",
          additionalProperties: {
            type: "object",
            properties: { text: { type: "string" }, commentText: { type: "string" } },
          },
        },
      },
      required: ["post_id"],
    },
    outputSchema: {
      type: "object" as const,
      properties: {
        id:          { type: "string" },
        status:      { type: "string" },
        scheduledFor:{ type: ["string", "null"] },
      },
    },
    annotations: { title: "Update Post", readOnlyHint: false, destructiveHint: true, openWorldHint: false },
  },
  {
    name: "duplicate_post",
    description: "Clone an existing post as a new draft. Copies content, accounts, and per-account overrides.",
    inputSchema: {
      type: "object" as const,
      properties: {
        post_id: { type: "string", description: "Post ID to duplicate." },
      },
      required: ["post_id"],
    },
    outputSchema: {
      type: "object" as const,
      properties: {
        id:          { type: "string" },
        status:      { type: "string" },
        draft:       { type: "boolean" },
        scheduledFor:{ type: "null" },
        targets:     { type: "array", items: { type: "object", properties: { id: { type: "string" }, accountId: { type: "string" }, status: { type: "string" } } } },
        _note:       { type: "string" },
      },
    },
    annotations: { title: "Duplicate Post", readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  {
    name: "delete_post",
    description: "Delete a pending or draft post from the queue.",
    inputSchema: {
      type: "object" as const,
      properties: {
        post_id: { type: "string", description: "Post ID from list_scheduled_posts." },
      },
      required: ["post_id"],
    },
    outputSchema: {
      type: "object" as const,
      properties: {
        ok:      { type: "boolean" },
        deleted: { type: "string" },
      },
    },
    annotations: { title: "Delete Post", readOnlyHint: false, destructiveHint: true, openWorldHint: false },
  },
  {
    name: "list_templates",
    description: "List all saved post templates in this Posthive workspace.",
    inputSchema: { type: "object" as const, properties: {}, required: [] },
    outputSchema: {
      type: "object" as const,
      properties: {
        templates: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id:           { type: "string" },
              name:         { type: "string" },
              text:         { type: "string" },
              firstComment: { type: ["string", "null"] },
              createdAt:    { type: "string" },
              updatedAt:    { type: "string" },
            },
          },
        },
      },
    },
    annotations: { title: "List Templates", readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  {
    name: "create_from_template",
    description:
      "Create a draft post using a saved template as the base content. " +
      "You can override the text and other fields before saving. " +
      "Use list_templates to get template IDs.",
    inputSchema: {
      type: "object" as const,
      properties: {
        template_id: { type: "string", description: "Template ID from list_templates." },
        account_ids: {
          type: "array",
          items: { type: "string" },
          description: "Account IDs to post to. Use list_accounts to get IDs.",
        },
        content_override: { type: "string", description: "Override the template text. Leave blank to use template text as-is." },
        first_comment_override: { type: "string", description: "Override the template first comment." },
        schedule_directly: {
          type: "boolean",
          description: "When true, schedule immediately instead of saving as draft. Requires scheduled_time.",
        },
        scheduled_time: { type: "string", description: "ISO 8601 publish time. Required when schedule_directly is true." },
      },
      required: ["template_id", "account_ids"],
    },
    outputSchema: {
      type: "object" as const,
      properties: {
        id:           { type: "string" },
        status:       { type: "string" },
        draft:        { type: "boolean" },
        scheduledFor: { type: ["string", "null"] },
        templateUsed: { type: "string" },
        targets:      { type: "array", items: { type: "object", properties: { id: { type: "string" }, accountId: { type: "string" }, status: { type: "string" } } } },
        _note:        { type: "string" },
      },
    },
    annotations: { title: "Create from Template", readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  },
  {
    name: "list_auto_reply_rules",
    description:
      "List Instagram comment-keyword auto-DM rules for a connected Instagram account. " +
      "When a commenter's text matches a rule's keyword, Posthive sends them a DM and/or replies to the comment. " +
      "Use list_accounts to get the account_id.",
    inputSchema: {
      type: "object" as const,
      properties: { account_id: { type: "string", description: "Instagram account ID from list_accounts." } },
      required: ["account_id"],
    },
    outputSchema: {
      type: "object" as const,
      properties: {
        rules: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" }, keyword: { type: "string" }, enabled: { type: "boolean" },
              dmEnabled: { type: "boolean" }, dmMessage: { type: "string" },
              replyEnabled: { type: "boolean" }, replyMessage: { type: ["string", "null"] },
              mediaId: { type: ["string", "null"] }, createdAt: { type: "string" },
            },
          },
        },
      },
    },
    annotations: { title: "List Auto-DM Rules", readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  },
  {
    name: "create_auto_reply_rule",
    description:
      "Create an Instagram comment-keyword auto-DM rule. When someone comments with text containing the keyword " +
      "(case-insensitive substring match) on this account's posts, Posthive sends them a DM and/or replies to the comment. " +
      "Requires the instagram_business_manage_messages permission to actually be approved for this app — creating the " +
      "rule always works, but sends will fail until that permission is live. " +
      "Set media_id to scope the rule to one specific post (from list_accounts's account, fetch via the Posthive UI) or leave it unset for account-wide.",
    inputSchema: {
      type: "object" as const,
      properties: {
        account_id: { type: "string", description: "Instagram account ID from list_accounts." },
        keyword: { type: "string", description: "Substring to match against comment text, case-insensitive. Max 100 chars." },
        dm_enabled: { type: "boolean", description: "Send a DM to the commenter when matched. Defaults to true." },
        dm_message: { type: "string", description: `The DM text to send. Required when dm_enabled is true. Max ${MAX_MESSAGE_LENGTH} chars.` },
        reply_enabled: { type: "boolean", description: "Also post a public reply to the comment when matched. Defaults to false." },
        reply_message: { type: "string", description: `The public reply text. Required when reply_enabled is true. Max ${MAX_MESSAGE_LENGTH} chars.` },
        media_id: { type: "string", description: "Scope this rule to one specific post's media ID instead of the whole account. Must be one of this account's recent posts." },
      },
      required: ["account_id", "keyword"],
    },
    outputSchema: {
      type: "object" as const,
      properties: {
        id: { type: "string" }, keyword: { type: "string" }, dmEnabled: { type: "boolean" },
        replyEnabled: { type: "boolean" }, mediaId: { type: ["string", "null"] },
      },
    },
    annotations: { title: "Create Auto-DM Rule", readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  {
    name: "update_auto_reply_rule",
    description: "Update an existing Instagram auto-DM rule. Only the fields provided are changed.",
    inputSchema: {
      type: "object" as const,
      properties: {
        rule_id: { type: "string", description: "Rule ID from list_auto_reply_rules." },
        keyword: { type: "string" },
        enabled: { type: "boolean", description: "Turn the whole rule on or off." },
        dm_enabled: { type: "boolean" },
        dm_message: { type: "string" },
        reply_enabled: { type: "boolean" },
        reply_message: { type: "string" },
      },
      required: ["rule_id"],
    },
    outputSchema: {
      type: "object" as const,
      properties: { id: { type: "string" }, keyword: { type: "string" }, enabled: { type: "boolean" } },
    },
    annotations: { title: "Update Auto-DM Rule", readOnlyHint: false, destructiveHint: true, openWorldHint: false },
  },
  {
    name: "delete_auto_reply_rule",
    description: "Delete an Instagram auto-DM rule.",
    inputSchema: {
      type: "object" as const,
      properties: { rule_id: { type: "string", description: "Rule ID from list_auto_reply_rules." } },
      required: ["rule_id"],
    },
    outputSchema: {
      type: "object" as const,
      properties: { ok: { type: "boolean" }, deleted: { type: "string" } },
    },
    annotations: { title: "Delete Auto-DM Rule", readOnlyHint: false, destructiveHint: true, openWorldHint: false },
  },
];

// ─── Tool handler ─────────────────────────────────────────────────────────────

function ok(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] };
}

async function handleTool(
  name: string,
  args: Record<string, unknown>,
  userId: string,
  workspaceId: string
) {
  switch (name) {
    case "list_accounts": {
      const accounts = await prisma.account.findMany({
        where: { workspaceId },
        select: { id: true, platform: true, displayName: true, avatarUrl: true, createdAt: true },
        orderBy: { createdAt: "asc" },
      });
      return ok({ accounts });
    }

    case "create_post": {
      const scheduleDirectly = args.schedule_directly === true;
      const scheduledTimeStr = args.scheduled_time as string | undefined;

      if (scheduleDirectly && !scheduledTimeStr) {
        throw new Error("scheduled_time is required when schedule_directly is true");
      }

      let scheduledFor: Date;
      if (scheduleDirectly && scheduledTimeStr) {
        scheduledFor = new Date(scheduledTimeStr);
        if (isNaN(scheduledFor.getTime()) || scheduledFor <= new Date()) {
          throw new Error("scheduled_time must be a future ISO date string");
        }
      } else {
        scheduledFor = new Date(0);
      }

      const accountIds = args.account_ids as string[];
      const accounts = await prisma.account.findMany({
        where: { id: { in: accountIds }, workspaceId },
        select: { id: true, platform: true },
      });
      if (accounts.length !== accountIds.length) {
        throw new Error("One or more account_ids are invalid or do not belong to your workspace");
      }

      const isDraft = !scheduleDirectly;
      const content = {
        text: args.content,
        mediaUrls: (args.media_urls as string[] | undefined) ?? [],
        ...(args.media_type ? { mediaType: args.media_type } : {}),
        ...(args.instagram_trial_reel !== undefined ? { instagramTrialReel: args.instagram_trial_reel } : {}),
        ...(args.instagram_trial_graduation ? { instagramTrialGraduation: args.instagram_trial_graduation } : {}),
        ...(args.instagram_cover_url ? { instagramCoverUrl: args.instagram_cover_url } : {}),
        ...(args.youtube_type ? { youtubeType: args.youtube_type } : {}),
        ...(args.per_account ? { perAccount: args.per_account } : {}),
        ...(args.tiktok_privacy_level ? { tiktokPrivacyLevel: args.tiktok_privacy_level } : {}),
        ...(args.tiktok_title ? { tiktokTitle: args.tiktok_title } : {}),
        ...(args.tiktok_disable_comment !== undefined ? { tiktokDisableComment: args.tiktok_disable_comment } : {}),
        ...(args.tiktok_disable_duet !== undefined ? { tiktokDisableDuet: args.tiktok_disable_duet } : {}),
        ...(args.tiktok_disable_stitch !== undefined ? { tiktokDisableStitch: args.tiktok_disable_stitch } : {}),
        ...(args.tiktok_branded_content !== undefined ? { tiktokBrandedContent: args.tiktok_branded_content } : {}),
        ...(args.tiktok_your_brand !== undefined ? { tiktokYourBrand: args.tiktok_your_brand } : {}),
      };
      // checked even for drafts: the agent gets the error now, not the user at publish time
      const invalid = validateStoredContent(accounts, content as StoredContent, args.first_comment as string | undefined);
      if (invalid) throw new Error(invalid);
      const imgErr = await imageLimitError(workspaceId, content.mediaUrls.length);
      if (imgErr) throw new Error(imgErr.error);
      if (content.mediaUrls.length) {
        const deadUrl = await findDeadMediaUrl(content.mediaUrls);
        if (deadUrl) throw new Error(`This image or video is no longer available: ${deadUrl}`);
      }
      const contentPayload = JSON.stringify(content);

      const job = await prisma.postJob.create({
        data: {
          userId,
          workspaceId,
          scheduledFor,
          status: isDraft ? "draft" : "pending",
          content: contentPayload,
          commentText: (args.first_comment as string | undefined) ?? null,
          dryRun: args.dry_run === true,
          repeatInterval: (args.repeat_interval as string | undefined) ?? null,
          repeatEndsAt: args.repeat_ends_at ? new Date(args.repeat_ends_at as string) : null,
          targets: { create: accountIds.map((accountId) => ({ accountId })) },
        },
        include: { targets: { select: { id: true, accountId: true, status: true } } },
      });

      if (!isDraft) await schedulePostJob(job.id, scheduledFor);

      // Mark uploaded files as claimed so the orphan cron leaves them alone — matches
      // POST /jobs and POST /api/v1/posts. Missing this let an MCP-created post's media
      // get auto-deleted within ~24h even though all MCP posts default to draft and may
      // sit unapproved (or scheduled far out) well past that.
      // Best-effort: the post above is already created and scheduled — a failure here must
      // not throw, or the calling agent sees an error and may retry, duplicating the post.
      try {
        if (content.mediaUrls.length) {
          await prisma.upload.updateMany({
            where: { url: { in: content.mediaUrls } },
            data: { claimedAt: new Date() },
          });
        }
      } catch (err) {
        console.warn(`[mcp] failed to mark media claimed for job ${job.id}:`, err);
      }

      return ok({
        id: job.id,
        status: job.status,
        draft: isDraft,
        scheduledFor: isDraft ? null : job.scheduledFor,
        targets: job.targets,
        _note: isDraft
          ? "Post saved as DRAFT. Open Posthive → Posts to review and schedule, or use approve_draft to schedule it now."
          : "Post scheduled — will publish at scheduled_time.",
      });
    }

    case "get_post": {
      const postId = args.post_id as string;
      const job = await prisma.postJob.findUnique({
        where: { id: postId },
        include: {
          targets: {
            select: {
              id: true,
              status: true,
              error: true,
              account: { select: { platform: true, displayName: true } },
            },
          },
        },
      });
      if (!job || job.workspaceId !== workspaceId) throw new Error("Post not found");

      const parsed = (() => { try { return JSON.parse(job.content) as Record<string, unknown>; } catch { return {}; } })();
      return ok({
        id: job.id,
        status: job.status,
        draft: job.status === "draft",
        scheduledFor: job.status === "draft" ? null : job.scheduledFor,
        content: (parsed.text as string) ?? "",
        firstComment: job.commentText,
        perAccount: parsed.perAccount ?? null,
        createdAt: job.createdAt,
        targets: job.targets.map((t) => ({
          id: t.id,
          platform: t.account.platform,
          displayName: t.account.displayName,
          status: t.status,
          error: t.error ?? null,
        })),
      });
    }

    case "list_scheduled_posts": {
      const status = args.status as string | undefined;
      const take = Math.min(Number(args.limit ?? 20), 100);
      const jobs = await prisma.postJob.findMany({
        where: { workspaceId, ...(status ? { status } : {}) },
        orderBy: { scheduledFor: "desc" },
        take,
        include: {
          targets: {
            select: {
              id: true, status: true,
              account: { select: { platform: true, displayName: true } },
            },
          },
        },
      });
      return ok({
        posts: jobs.map((j) => ({
          id: j.id,
          status: j.status,
          scheduledFor: j.status === "draft" ? null : j.scheduledFor,
          draft: j.status === "draft",
          content: (() => { try { return (JSON.parse(j.content) as { text?: string }).text ?? ""; } catch { return ""; } })(),
          platforms: j.targets.map((t) => t.account.platform),
          targets: j.targets,
        })),
      });
    }

    case "approve_draft": {
      const postId = args.post_id as string;
      const scheduledTimeStr = args.scheduled_time as string;

      const scheduledFor = new Date(scheduledTimeStr);
      if (isNaN(scheduledFor.getTime()) || scheduledFor <= new Date()) {
        throw new Error("scheduled_time must be a future ISO date string");
      }

      const job = await prisma.postJob.findUnique({
        where: { id: postId },
        include: { targets: { select: { accountId: true, account: { select: { platform: true } } } } },
      });
      if (!job || job.workspaceId !== workspaceId) throw new Error("Post not found");
      if (job.status !== "draft") {
        throw new Error(`Post status is '${job.status}' — only drafts can be approved`);
      }
      const approveContent = JSON.parse(job.content) as StoredContent;
      const invalid = validateStoredContent(
        job.targets.map((t) => ({ id: t.accountId, platform: t.account.platform })),
        approveContent,
        job.commentText,
      );
      if (invalid) throw new Error(`Can't schedule this draft yet: ${invalid}`);
      if (approveContent.mediaUrls?.length) {
        const deadUrl = await findDeadMediaUrl(approveContent.mediaUrls);
        if (deadUrl) throw new Error(`This image or video is no longer available: ${deadUrl}`);
      }

      const updated = await prisma.postJob.update({
        where: { id: postId },
        data: { status: "pending", scheduledFor },
      });
      await schedulePostJob(updated.id, scheduledFor);

      return ok({
        id: updated.id,
        status: updated.status,
        scheduledFor: updated.scheduledFor,
        _note: "Draft approved and scheduled. It will publish at the specified time.",
      });
    }

    case "update_post": {
      const postId = args.post_id as string;
      const job = await prisma.postJob.findUnique({ where: { id: postId } });
      if (!job || job.workspaceId !== workspaceId) throw new Error("Post not found");
      if (job.status !== "pending" && job.status !== "draft") {
        throw new Error(`Cannot update a post with status '${job.status}'. Only pending or draft posts can be updated.`);
      }

      const existing = (() => { try { return JSON.parse(job.content) as Record<string, unknown>; } catch { return {} as Record<string, unknown>; } })();
      const updateData: Record<string, unknown> = {};

      if (args.content !== undefined) {
        updateData.content = JSON.stringify({ ...existing, text: args.content });
      }
      if (args.per_account !== undefined) {
        if (args.per_account && Object.keys(args.per_account as Record<string, unknown>).length > 0) {
          const overrideBlocked = await enforcePlan(userId, workspaceId, "overrides");
          if (overrideBlocked) throw new Error(overrideBlocked.error);
        }
        const parsed = (() => { try { return JSON.parse(job.content) as Record<string, unknown>; } catch { return {} as Record<string, unknown>; } })();
        updateData.content = JSON.stringify({ ...parsed, perAccount: args.per_account });
      }
      if (args.first_comment !== undefined) updateData.commentText = args.first_comment;
      if (args.scheduled_time !== undefined) {
        const d = new Date(args.scheduled_time as string);
        if (isNaN(d.getTime()) || d <= new Date()) throw new Error("scheduled_time must be a future date");
        updateData.scheduledFor = d;
      }

      if (Object.keys(updateData).length === 0) {
        throw new Error("Provide at least one field to update");
      }
      if (job.status === "pending") {
        const targets = await prisma.postJobTarget.findMany({
          where: { postJobId: postId },
          select: { accountId: true, account: { select: { platform: true } } },
        });
        const invalid = validateStoredContent(
          targets.map((t) => ({ id: t.accountId, platform: t.account.platform })),
          JSON.parse((updateData.content as string | undefined) ?? job.content) as StoredContent,
          updateData.commentText !== undefined ? (updateData.commentText as string) : job.commentText,
        );
        if (invalid) throw new Error(invalid);
      }

      const updated = await prisma.postJob.update({ where: { id: postId }, data: updateData });
      return ok({ id: updated.id, status: updated.status, scheduledFor: updated.scheduledFor });
    }

    case "duplicate_post": {
      const postId = args.post_id as string;
      const job = await prisma.postJob.findUnique({
        where: { id: postId },
        include: { targets: { select: { accountId: true } } },
      });
      if (!job || job.workspaceId !== workspaceId) throw new Error("Post not found");

      const duplicate = await prisma.postJob.create({
        data: {
          userId,
          workspaceId,
          scheduledFor: new Date(0),
          status: "draft",
          content: job.content,
          commentText: job.commentText,
          dryRun: false,
          targets: { create: job.targets.map((t) => ({ accountId: t.accountId })) },
        },
        include: { targets: { select: { id: true, accountId: true, status: true } } },
      });

      return ok({
        id: duplicate.id,
        status: duplicate.status,
        draft: true,
        scheduledFor: null,
        targets: duplicate.targets,
        _note: "Post duplicated as a new draft. Use approve_draft to schedule it.",
      });
    }

    case "delete_post": {
      const postId = args.post_id as string;
      const job = await prisma.postJob.findUnique({ where: { id: postId } });
      if (!job || job.workspaceId !== workspaceId) throw new Error("Post not found");
      if (job.status !== "pending" && job.status !== "draft") {
        throw new Error(`Cannot delete a post with status '${job.status}'. Only pending or draft posts can be deleted.`);
      }
      await prisma.postJob.delete({ where: { id: postId } });
      return ok({ ok: true, deleted: postId });
    }

    case "list_templates": {
      const templates = await prisma.template.findMany({
        where: { workspaceId },
        orderBy: { updatedAt: "desc" },
        select: { id: true, name: true, content: true, createdAt: true, updatedAt: true },
      });
      return ok({
        templates: templates.map((t) => {
          const c = (() => { try { return JSON.parse(t.content) as Record<string, unknown>; } catch { return {}; } })();
          return {
            id: t.id,
            name: t.name,
            text: (c.text as string) ?? "",
            firstComment: (c.commentText as string) ?? null,
            createdAt: t.createdAt,
            updatedAt: t.updatedAt,
          };
        }),
      });
    }

    case "create_from_template": {
      const templateId = args.template_id as string;
      const template = await prisma.template.findFirst({ where: { id: templateId, workspaceId } });
      if (!template) throw new Error("Template not found");

      const tc = (() => { try { return JSON.parse(template.content) as Record<string, unknown>; } catch { return {}; } })();

      const scheduleDirectly = args.schedule_directly === true;
      const scheduledTimeStr = args.scheduled_time as string | undefined;

      if (scheduleDirectly && !scheduledTimeStr) {
        throw new Error("scheduled_time is required when schedule_directly is true");
      }

      let scheduledFor: Date;
      if (scheduleDirectly && scheduledTimeStr) {
        scheduledFor = new Date(scheduledTimeStr);
        if (isNaN(scheduledFor.getTime()) || scheduledFor <= new Date()) {
          throw new Error("scheduled_time must be a future ISO date string");
        }
      } else {
        scheduledFor = new Date(0);
      }

      const accountIds = args.account_ids as string[];
      const accounts = await prisma.account.findMany({
        where: { id: { in: accountIds }, workspaceId },
        select: { id: true, platform: true },
      });
      if (accounts.length !== accountIds.length) {
        throw new Error("One or more account_ids are invalid or do not belong to your workspace");
      }

      const isDraft = !scheduleDirectly;
      const text = (args.content_override as string | undefined) ?? (tc.text as string) ?? "";
      const commentText = (args.first_comment_override as string | undefined) ?? (tc.commentText as string | undefined) ?? null;

      const templateContent = { ...tc, text, commentText };
      const invalid = validateStoredContent(accounts, templateContent as StoredContent, commentText);
      if (invalid) throw new Error(invalid);
      const templateMediaUrls = (tc.mediaUrls as string[] | undefined) ?? [];
      const imgErr = await imageLimitError(workspaceId, templateMediaUrls.length);
      if (imgErr) throw new Error(imgErr.error);
      if (templateMediaUrls.length) {
        const deadUrl = await findDeadMediaUrl(templateMediaUrls);
        if (deadUrl) throw new Error(`This image or video is no longer available: ${deadUrl}`);
      }
      const contentPayload = JSON.stringify(templateContent);

      const job = await prisma.postJob.create({
        data: {
          userId,
          workspaceId,
          scheduledFor,
          status: isDraft ? "draft" : "pending",
          content: contentPayload,
          commentText,
          dryRun: false,
          targets: { create: accountIds.map((accountId) => ({ accountId })) },
        },
        include: { targets: { select: { id: true, accountId: true, status: true } } },
      });

      if (!isDraft) await schedulePostJob(job.id, scheduledFor);

      // Mark uploaded files as claimed so the orphan cron leaves them alone — matches
      // POST /jobs, POST /api/v1/posts, and MCP's create_post. Best-effort, same reason:
      // the post is already created and scheduled above, a failure here must not throw.
      try {
        if (templateMediaUrls.length) {
          await prisma.upload.updateMany({
            where: { url: { in: templateMediaUrls } },
            data: { claimedAt: new Date() },
          });
        }
      } catch (err) {
        console.warn(`[mcp] failed to mark media claimed for job ${job.id}:`, err);
      }

      return ok({
        id: job.id,
        status: job.status,
        draft: isDraft,
        scheduledFor: isDraft ? null : job.scheduledFor,
        templateUsed: template.name,
        targets: job.targets,
        _note: isDraft
          ? "Post created from template as DRAFT. Use approve_draft to schedule it."
          : "Post created from template and scheduled.",
      });
    }

    case "list_auto_reply_rules": {
      const accountId = args.account_id as string;
      const account = await getOwnedInstagramAccount(accountId, workspaceId);
      if (!account) throw new Error("Instagram account not found");
      const rules = await prisma.autoReplyRule.findMany({ where: { accountId }, orderBy: { createdAt: "asc" } });
      return ok({ rules });
    }

    case "create_auto_reply_rule": {
      const accountId = args.account_id as string;
      const account = await getOwnedInstagramAccount(accountId, workspaceId);
      if (!account) throw new Error("Instagram account not found");

      const planErr = await enforcePlan(userId, workspaceId, "autoDm");
      if (planErr) throw new Error(planErr.error);

      const input: CreateRuleInput = {
        keyword: args.keyword as string | undefined,
        dmEnabled: args.dm_enabled as boolean | undefined,
        dmMessage: args.dm_message as string | undefined,
        replyEnabled: args.reply_enabled as boolean | undefined,
        replyMessage: args.reply_message as string | null | undefined,
        mediaId: args.media_id as string | null | undefined,
      };
      const validated = validateCreateRuleInput(input);
      if (!validated.ok) throw new Error(validated.error);

      const target = await resolveMediaTarget(account, input.mediaId);
      if (!target.ok) throw new Error(target.error);

      const rule = await prisma.autoReplyRule.create({
        data: {
          accountId, keyword: validated.keyword, dmEnabled: validated.dmEnabled, dmMessage: validated.dmMessage,
          replyEnabled: validated.replyEnabled, replyMessage: validated.replyMessage,
          mediaId: target.mediaId, mediaCaption: target.mediaCaption, mediaThumbnail: target.mediaThumbnail,
        },
      });
      return ok(rule);
    }

    case "update_auto_reply_rule": {
      const ruleId = args.rule_id as string;
      const existing = await prisma.autoReplyRule.findUnique({ where: { id: ruleId }, include: { account: true } });
      if (!existing || existing.account.workspaceId !== workspaceId) throw new Error("Rule not found");

      const data: Record<string, unknown> = {};
      if (args.keyword !== undefined) {
        const keyword = (args.keyword as string).trim();
        if (!keyword) throw new Error("keyword cannot be empty");
        if (keyword.length > 100) throw new Error("keyword is too long");
        data.keyword = keyword;
      }
      if (args.enabled !== undefined) data.enabled = args.enabled;
      if (args.dm_enabled !== undefined) data.dmEnabled = args.dm_enabled;
      if (args.dm_message !== undefined) {
        if ((args.dm_message as string).length > MAX_MESSAGE_LENGTH) throw new Error("dm_message is too long");
        data.dmMessage = (args.dm_message as string).trim();
      }
      if (args.reply_enabled !== undefined) data.replyEnabled = args.reply_enabled;
      if (args.reply_message !== undefined) {
        const replyMessage = (args.reply_message as string)?.trim() || null;
        if (replyMessage && replyMessage.length > MAX_MESSAGE_LENGTH) throw new Error("reply_message is too long");
        data.replyMessage = replyMessage;
      }

      const dmEnabled = (data.dmEnabled as boolean | undefined) ?? existing.dmEnabled;
      const replyEnabled = (data.replyEnabled as boolean | undefined) ?? existing.replyEnabled;
      const dmMessage = (data.dmMessage as string | undefined) ?? existing.dmMessage;
      const replyMessage = (data.replyMessage as string | null | undefined) ?? existing.replyMessage;
      if (dmEnabled && !dmMessage) throw new Error("dm_message is required when the DM action is on");
      if (replyEnabled && !replyMessage) throw new Error("reply_message is required when the comment-reply action is on");
      if (!dmEnabled && !replyEnabled) throw new Error("Turn on at least one action (DM or comment reply)");

      const updated = await prisma.autoReplyRule.update({ where: { id: ruleId }, data });
      return ok(updated);
    }

    case "delete_auto_reply_rule": {
      const ruleId = args.rule_id as string;
      const existing = await prisma.autoReplyRule.findUnique({ where: { id: ruleId }, include: { account: true } });
      if (!existing || existing.account.workspaceId !== workspaceId) throw new Error("Rule not found");
      await prisma.autoReplyRule.delete({ where: { id: ruleId } });
      return ok({ ok: true, deleted: ruleId });
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

// ─── Shared MCP handler ───────────────────────────────────────────────────────

async function serveMcp(req: FastifyRequest, reply: FastifyReply, userId: string, workspaceId: string) {
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });

  const server = new Server(
    { name: "posthive", version: "0.1.0" },
    { capabilities: { tools: {} } }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

  server.setRequestHandler(CallToolRequestSchema, async (mcpReq) => {
    const { name, arguments: args } = mcpReq.params;
    const a = (args ?? {}) as Record<string, unknown>;
    try {
      return await handleTool(name, a, userId, workspaceId);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        content: [{ type: "text" as const, text: `Error: ${message}` }],
        isError: true,
      };
    }
  });

  // Some MCP clients (e.g. Glama health check) omit Accept header.
  // StreamableHTTPServerTransport requires application/json or text/event-stream — inject if missing.
  if (!req.raw.headers["accept"]) {
    req.raw.headers["accept"] = "application/json, text/event-stream";
  }

  reply.hijack();
  await server.connect(transport);
  await transport.handleRequest(req.raw, reply.raw, req.body);
}

// ─── Routes ───────────────────────────────────────────────────────────────────

export async function mcpRoutes(app: FastifyInstance): Promise<void> {
  // ── POST /mcp — Bearer token auth (used by Claude.ai OAuth connector) ────────
  // Unauthenticated tools/list is allowed so OpenAI's scanner bot (which doesn't
  // forward the Bearer token) can discover tools without hitting a 401.
  app.post(
    "/mcp",
    { config: { rawBody: true, rateLimit: { max: 60, timeWindow: "1 minute" } } },
    async (req: FastifyRequest, reply: FastifyReply) => {
      const body = req.body as Record<string, unknown> | null;
      const method = body?.method as string | undefined;
      const hasAuth = !!req.headers.authorization;

      // Allow unauthenticated initialize + tools/list — OpenAI scanner doesn't forward Bearer tokens.
      // Scanner must complete initialize → tools/list handshake before auth gate.
      if (!hasAuth) {
        if (method === "initialize") {
          return reply.send({
            jsonrpc: "2.0",
            id: body?.id ?? null,
            result: {
              protocolVersion: "2024-11-05",
              capabilities: { tools: {} },
              serverInfo: { name: "posthive", version: "0.1.0" },
            },
          });
        }
        if (method === "tools/list") {
          return reply.send({
            jsonrpc: "2.0",
            id: body?.id ?? null,
            result: { tools: TOOLS },
          });
        }
      }

      await withApiKey(req, reply);
      if (reply.sent) return;
      await withMcpGate(req, reply);
      if (reply.sent) return;
      await serveMcp(req, reply, req.apiKeyUser!.id, req.apiKeyUser!.workspaceId);
    }
  );

  // ── POST /mcp/:apiKey — key-in-URL (Cursor, Claude Code, any HTTP MCP client)
  // One URL to copy-paste — no headers, no config files beyond the URL itself.
  app.post(
    "/mcp/:apiKey",
    { config: { rawBody: true, rateLimit: { max: 60, timeWindow: "1 minute" } } },
    async (req: FastifyRequest, reply: FastifyReply) => {
      const { apiKey } = req.params as { apiKey: string };

      // Reuse withApiKey logic by injecting the key as a Bearer header on the raw request
      req.headers.authorization = `Bearer ${apiKey}`;
      await withApiKey(req, reply);
      if (reply.sent) return; // withApiKey already replied with 401

      await withMcpGate(req, reply);
      if (reply.sent) return;

      await serveMcp(req, reply, req.apiKeyUser!.id, req.apiKeyUser!.workspaceId);
    }
  );

  app.get("/mcp", async (_req, reply) => {
    return reply.send({
      name: "Posthive MCP",
      transport: "streamable-http",
      endpoints: {
        bearer: "POST /mcp  (Authorization: Bearer ph_...)",
        url_key: "POST /mcp/:apiKey",
      },
      docs: "https://posthive.co/docs#mcp-overview",
    });
  });

  app.get("/mcp/:apiKey", async (_req, reply) => {
    return reply.send({
      name: "Posthive MCP",
      transport: "streamable-http",
      endpoint: "POST /mcp/:apiKey",
      docs: "https://posthive.co/docs#mcp-overview",
    });
  });
}
