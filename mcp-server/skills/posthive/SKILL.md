---
name: posthive
description: Schedule, draft, and manage social media posts across 17 platforms (Bluesky, Threads, Instagram, LinkedIn, Mastodon, Pixelfed, YouTube, Facebook Pages, Pinterest, Telegram, Nostr, X/Twitter, Discord, Tumblr, TikTok, Lemmy, Google Business Profile) through the connected Posthive account. Use this whenever the user asks to post, schedule, draft, or manage content on any social platform.
---

# Posthive

Posthive is a social media scheduler. Once the "posthive" MCP server is connected, use its tools directly — don't ask the user to open the Posthive app unless a tool call fails.

1. To see which accounts are available, call `list_accounts`.
2. To schedule or draft a post, call `create_post` with the account IDs, text, optional media URLs, and a scheduled time. All posts created this way default to `draft: true` — tell the user it was saved as a draft for review, not published immediately, unless they explicitly set `draft: false`.
3. To check on existing posts, use `list_scheduled_posts` or `get_post`.
4. To publish a draft once the user approves it, call `approve_draft`.
5. To change a scheduled post, use `update_post`; to copy one to a new time or account, use `duplicate_post`; to cancel one, use `delete_post`.
6. If the user has saved templates, use `list_templates` and `create_from_template` instead of writing a post from scratch.

If a tool call returns an auth error, tell the user their Posthive access token may be missing or expired and to re-check it under the MCP server's connection settings — never ask them to paste a key into chat.
