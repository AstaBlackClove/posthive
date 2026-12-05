import { test } from "node:test";
import assert from "node:assert/strict";
import { encrypt } from "../lib/encryption.js";
import { prisma } from "../lib/prisma.js";
import { getFreshAccessToken } from "./storage.js";

function connWith(expiresAt: number, accessToken = "old-token") {
  return {
    id: "conn1",
    credentials: encrypt(JSON.stringify({ accessToken, refreshToken: "refresh1", expiresAt })),
  };
}

test("getFreshAccessToken returns the stored token without a network call when it has not expired", async () => {
  const originalFetch = global.fetch;
  let fetchCalled = false;
  global.fetch = (async () => { fetchCalled = true; throw new Error("should not be called"); }) as typeof fetch;

  try {
    const token = await getFreshAccessToken(connWith(Date.now() + 10 * 60 * 1000, "still-fresh"));
    assert.equal(token, "still-fresh");
    assert.equal(fetchCalled, false);
  } finally {
    global.fetch = originalFetch;
  }
});

test("getFreshAccessToken refreshes and persists a new token when the stored one is expired", async () => {
  const originalFetch = global.fetch;
  const originalUpdate = prisma.storageConnection.update;
  let updatedCredentials: string | undefined;

  global.fetch = (async () => ({
    ok: true,
    json: async () => ({ access_token: "new-token", expires_in: 3600 }),
  })) as unknown as typeof fetch;
  // @ts-expect-error — test double, only the fields getFreshAccessToken reads are implemented
  prisma.storageConnection.update = async ({ data }: { data: { credentials: string } }) => {
    updatedCredentials = data.credentials;
    return {};
  };

  try {
    const token = await getFreshAccessToken(connWith(Date.now() - 1000, "expired-token"));
    assert.equal(token, "new-token");
    assert.ok(updatedCredentials, "expected the refreshed token to be persisted");
  } finally {
    global.fetch = originalFetch;
    prisma.storageConnection.update = originalUpdate;
  }
});
