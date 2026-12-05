import { test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "./prisma.js";
import { checkMediaStorageQuota } from "./enforcePlan.js";

test("checkMediaStorageQuota is a no-op when billing is disabled", async () => {
  const original = process.env.ENABLE_BILLING;
  delete process.env.ENABLE_BILLING;
  try {
    assert.equal(await checkMediaStorageQuota("ws1", 999_999_999_999), null);
  } finally {
    if (original !== undefined) process.env.ENABLE_BILLING = original;
  }
});

test("checkMediaStorageQuota blocks when the new file would exceed the plan's storage cap", async () => {
  const originalEnabled = process.env.ENABLE_BILLING;
  const originalFindUnique = prisma.workspace.findUnique;
  const originalAggregate = prisma.mediaAsset.aggregate;
  process.env.ENABLE_BILLING = "true";
  // @ts-expect-error — test double, only the fields checkMediaStorageQuota reads are implemented
  prisma.workspace.findUnique = async () => ({ plan: "creator" }); // creator = 1,000 MB cap
  // @ts-expect-error — test double
  prisma.mediaAsset.aggregate = async () => ({ _sum: { size: 999_000_000 } });

  try {
    const blocked = await checkMediaStorageQuota("ws1", 2_000_000);
    assert.ok(blocked, "expected the quota check to block an upload that pushes past the cap");
    assert.equal(blocked?.code, "PLAN_LIMIT");

    const allowed = await checkMediaStorageQuota("ws1", 500_000);
    assert.equal(allowed, null);
  } finally {
    process.env.ENABLE_BILLING = originalEnabled;
    prisma.workspace.findUnique = originalFindUnique;
    prisma.mediaAsset.aggregate = originalAggregate;
  }
});
