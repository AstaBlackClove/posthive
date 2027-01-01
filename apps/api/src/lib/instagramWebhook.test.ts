import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { verifyWebhookSignature, parseCommentEvents, keywordMatches, selectMatchingRule, type CommentEvent } from "./instagramWebhook.js";

const SECRET = "test_app_secret";

function sign(body: string, secret = SECRET): string {
  return "sha256=" + crypto.createHmac("sha256", secret).update(body).digest("hex");
}

test("a correctly signed body verifies", () => {
  const body = '{"object":"instagram"}';
  assert.equal(verifyWebhookSignature(body, sign(body), SECRET), true);
});

test("a body signed with the wrong secret is rejected", () => {
  const body = '{"object":"instagram"}';
  assert.equal(verifyWebhookSignature(body, sign(body, "wrong_secret"), SECRET), false);
});

test("a tampered body is rejected even with a real-looking signature", () => {
  const body = '{"object":"instagram"}';
  const sig = sign(body);
  assert.equal(verifyWebhookSignature(body + "x", sig, SECRET), false);
});

test("a missing or malformed header is rejected, not thrown", () => {
  assert.equal(verifyWebhookSignature("{}", undefined, SECRET), false);
  assert.equal(verifyWebhookSignature("{}", "not-even-close", SECRET), false);
});

test("parses the Instagram Login shape (field/value directly on entry)", () => {
  const payload = {
    object: "instagram",
    entry: [{
      id: "IG_ACCOUNT_1",
      time: 123,
      field: "comments",
      value: { id: "COMMENT_1", from: { id: "USER_1", username: "u" }, text: "send me the CODE", media: { id: "MEDIA_1" } },
    }],
  };
  const events = parseCommentEvents(payload);
  assert.equal(events.length, 1);
  assert.deepEqual(events[0], {
    igAccountId: "IG_ACCOUNT_1", commentId: "COMMENT_1", text: "send me the CODE",
    fromUserId: "USER_1", mediaId: "MEDIA_1",
  });
});

test("parses the Unified shape (entry[].changes[] with field/value)", () => {
  const payload = {
    object: "instagram",
    entry: [{
      id: "IG_ACCOUNT_1",
      changes: [{ field: "comments", value: { comment_id: "COMMENT_2", from: { id: "USER_2" }, text: "CODE please" } }],
    }],
  };
  const events = parseCommentEvents(payload);
  assert.equal(events.length, 1);
  assert.equal(events[0].commentId, "COMMENT_2");
  assert.equal(events[0].fromUserId, "USER_2");
});

test("ignores entries for other webhook fields, e.g. live_comments", () => {
  const payload = { entry: [{ id: "A", field: "live_comments", value: { id: "X", text: "hi" } }] };
  assert.equal(parseCommentEvents(payload).length, 0);
});

test("ignores malformed payloads instead of throwing", () => {
  assert.deepEqual(parseCommentEvents(null), []);
  assert.deepEqual(parseCommentEvents({}), []);
  assert.deepEqual(parseCommentEvents({ entry: "not an array" }), []);
  assert.deepEqual(parseCommentEvents({ entry: [{ id: "A" }] }), []);
});

test("keyword matching is case-insensitive substring", () => {
  assert.equal(keywordMatches("Send me the CODE please", "code"), true);
  assert.equal(keywordMatches("nothing relevant here", "code"), false);
});

test("an empty or blank keyword never matches, so a blank rule can't fire on everything", () => {
  assert.equal(keywordMatches("anything at all", ""), false);
  assert.equal(keywordMatches("anything at all", "   "), false);
});

function event(overrides: Partial<CommentEvent> = {}): CommentEvent {
  return { igAccountId: "IG1", commentId: "C1", text: "please send the code", fromUserId: "U1", mediaId: "MEDIA_A", ...overrides };
}

test("an account-wide rule (mediaId null) matches a comment on any post", () => {
  const rules = [{ id: "r1", keyword: "code", mediaId: null }];
  assert.equal(selectMatchingRule(rules, event())?.id, "r1");
  assert.equal(selectMatchingRule(rules, event({ mediaId: "MEDIA_B" }))?.id, "r1");
});

test("a post-specific rule never matches a comment on a different post", () => {
  const rules = [{ id: "r1", keyword: "code", mediaId: "MEDIA_A" }];
  assert.equal(selectMatchingRule(rules, event({ mediaId: "MEDIA_B" })), undefined);
  assert.equal(selectMatchingRule(rules, event({ mediaId: "MEDIA_A" }))?.id, "r1");
});

test("a post-specific rule never matches when the event has no media id at all", () => {
  const rules = [{ id: "r1", keyword: "code", mediaId: "MEDIA_A" }];
  assert.equal(selectMatchingRule(rules, event({ mediaId: undefined })), undefined);
});

test("when both an account-wide and a post-specific rule match, the post-specific one wins", () => {
  const rules = [
    { id: "account-wide", keyword: "code", mediaId: null },
    { id: "post-specific", keyword: "code", mediaId: "MEDIA_A" },
  ];
  assert.equal(selectMatchingRule(rules, event({ mediaId: "MEDIA_A" }))?.id, "post-specific");
  // on a different post, only the account-wide rule is even a candidate
  assert.equal(selectMatchingRule(rules, event({ mediaId: "MEDIA_B" }))?.id, "account-wide");
});

test("no rule matching keyword returns undefined", () => {
  const rules = [{ id: "r1", keyword: "giveaway", mediaId: null }];
  assert.equal(selectMatchingRule(rules, event()), undefined);
});
