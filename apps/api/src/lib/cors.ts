/**
 * Which CORS headers a request gets, by path and origin.
 *
 * Separate from index.ts so it can be tested: index.ts runs main() on import,
 * which would boot Fastify, Prisma and Redis.
 */

const METHODS = ["GET", "HEAD", "PUT", "PATCH", "POST", "DELETE"];

/** Matched exactly so a future /mcp-admin does not inherit open CORS. */
export function isPublicCorsPath(url = ""): boolean {
  return (
    url === "/mcp" ||
    url.startsWith("/mcp/") ||
    url.startsWith("/mcp?") ||
    url.startsWith("/oauth/") ||
    url.startsWith("/.well-known/")
  );
}

export function corsOptionsFor(
  url: string | undefined,
  origin: string | undefined,
  allowedOrigins: string[],
) {
  const isOwnOrigin = !origin || allowedOrigins.includes(origin);

  // Reflecting an arbitrary origin is only safe because credentials are off:
  // MCP and OAuth authenticate by token, never by cookie.
  if (isPublicCorsPath(url) && !isOwnOrigin) {
    return { origin: true, credentials: false, methods: METHODS };
  }

  // origin:false omits the headers and the browser blocks the read. Never
  // return an Error here — Fastify turns that into a 500, which is what broke
  // every browser-based MCP client.
  return { origin: isOwnOrigin, credentials: true, methods: METHODS };
}
