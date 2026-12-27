import { test } from "node:test";
import assert from "node:assert/strict";
import { getCharLimit } from "./PlatformPreview";

test("getCharLimit: twitter with no known subscription falls back to 280 (free)", () => {
  assert.equal(getCharLimit({ id: "a", platform: "twitter", displayName: "x", charLimit: null }, "twitter"), 280);
});

test("getCharLimit: twitter with a confirmed Premium limit uses it", () => {
  assert.equal(getCharLimit({ id: "a", platform: "twitter", displayName: "x", charLimit: 25000 }, "twitter"), 25000);
});

test("getCharLimit: non-twitter platforms use the shared PLATFORM_LIMIT table", () => {
  assert.equal(getCharLimit({ id: "a", platform: "bluesky", displayName: "x" }, "bluesky"), 300);
});
