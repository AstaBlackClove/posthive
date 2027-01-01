import { test } from "node:test";
import assert from "node:assert/strict";
import { corsOptionsFor, isPublicCorsPath } from "./cors.js";

const ALLOWED = ["http://localhost:3000", "https://posthive.co"];

test("a third-party browser client reaching /mcp gets its origin reflected, without credentials", () => {
  const d = corsOptionsFor("/mcp", "https://manus.im", ALLOWED);
  assert.equal(d.origin, true);
  assert.equal(d.credentials, false, "reflecting an arbitrary origin must never carry cookies");
});

test("the key-in-URL MCP route is public too", () => {
  assert.equal(corsOptionsFor("/mcp/ph_abc123", "https://manus.im", ALLOWED).credentials, false);
  assert.equal(corsOptionsFor("/mcp/ph_abc123", "https://manus.im", ALLOWED).origin, true);
});

test("OAuth discovery and endpoints are public", () => {
  for (const url of ["/.well-known/oauth-authorization-server", "/oauth/register", "/oauth/token"]) {
    assert.equal(corsOptionsFor(url, "https://claude.ai", ALLOWED).origin, true, url);
    assert.equal(corsOptionsFor(url, "https://claude.ai", ALLOWED).credentials, false, url);
  }
});

test("our own pages keep credentials on /oauth/approve, which /mcp-connect posts to with cookies", () => {
  const d = corsOptionsFor("/oauth/approve", "https://posthive.co", ALLOWED);
  assert.equal(d.origin, true);
  assert.equal(d.credentials, true, "/mcp-connect cannot read the response without this");
});

test("an unknown origin on a cookie-authenticated route is refused, not thrown", () => {
  const d = corsOptionsFor("/accounts", "https://evil.example", ALLOWED);
  assert.equal(d.origin, false, "no allow-origin header, so the browser blocks the read");
  // Returning an Error here instead made Fastify answer 500 to every
  // cross-origin request, which is what broke the Manus connector.
});

test("a request with no Origin header is a server-to-server call and is allowed", () => {
  const d = corsOptionsFor("/accounts", undefined, ALLOWED);
  assert.equal(d.origin, true);
});

test("a path that merely starts with the same letters is not public", () => {
  assert.equal(isPublicCorsPath("/mcp-admin"), false);
  assert.equal(isPublicCorsPath("/mcpanything"), false);
  assert.equal(isPublicCorsPath("/oauthorize"), false);
  // and the real ones still are
  assert.equal(isPublicCorsPath("/mcp"), true);
  assert.equal(isPublicCorsPath("/mcp?session=1"), true);
  assert.equal(isPublicCorsPath("/mcp/ph_key"), true);
});

test("an unknown origin on /mcp-admin would get no CORS headers, not open access", () => {
  const d = corsOptionsFor("/mcp-admin", "https://evil.example", ALLOWED);
  assert.equal(d.origin, false);
});
