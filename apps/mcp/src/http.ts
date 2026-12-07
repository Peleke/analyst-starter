// MCP over Streamable HTTP, stateless, mounted on Bun at /mcp.
//
// In front of the SDK's handler, in order: the path, the Host and Origin guards, and the bearer
// check. The handler checks none of these itself: on a localhost bind the Host check is what stops
// DNS rebinding, and the bearer check hands the handler the verified AuthInfo as
// `fetch(request, { authInfo })`.
import {
  createMcpHandler,
  hostHeaderValidationResponse,
  localhostAllowedHostnames,
  localhostAllowedOrigins,
  originValidationResponse,
} from "@modelcontextprotocol/server";
import { bearerGate, callerFromAuth } from "./auth.ts";
import { createServer } from "./server.ts";

export const MCP_PATH = "/mcp";

/**
 * The MCP handler. The factory makes it stateless: createMcpHandler calls it once per request, so a
 * fresh McpServer serves each request and nothing is kept between requests (no session ID is issued;
 * any copy can answer).
 * The factory receives the request's AuthInfo, so each server answers as that request's caller.
 *
 * Each reply is one JSON body by default, because the handler sends no notifications in the middle of
 * a call. The SDK would switch a reply to an SSE stream only if it did.
 */
export function createHttpHandler() {
  return createMcpHandler(({ authInfo }) => createServer({ caller: callerFromAuth(authInfo) }));
}

/** Path, then Host and Origin, then the bearer token, then MCP. */
export function mcpFetch(mcp: ReturnType<typeof createHttpHandler>) {
  return async (request: Request): Promise<Response> => {
    if (new URL(request.url).pathname !== MCP_PATH) return Response.json({ error: "not_found" }, { status: 404 });
    const rejected =
      hostHeaderValidationResponse(request, localhostAllowedHostnames()) ??
      originValidationResponse(request, localhostAllowedOrigins());
    if (rejected) return rejected;
    const auth = await bearerGate(request);
    if (auth instanceof Response) return auth;
    return mcp.fetch(request, { authInfo: auth });
  };
}

/** Starts the HTTP transport on 127.0.0.1. Port 0 picks a free port. */
export function serveMcpHttp(port: number) {
  return Bun.serve({ port, hostname: "127.0.0.1", fetch: mcpFetch(createHttpHandler()) });
}

if (import.meta.main) {
  const server = serveMcpHttp(Number(process.env.PORT ?? 8788));
  console.log(`analyst MCP (Streamable HTTP, stateless) on http://127.0.0.1:${server.port}${MCP_PATH}`);
}
