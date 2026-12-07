// MCP over Streamable HTTP, stateless, mounted on Bun at /mcp.
//
// No auth yet: anyone who can reach the port can call `ask`, and every request runs as the local
// dev caller. The next step puts a bearer check in front and takes the caller from the token.
// In front of the SDK's handler: the path, then the Host and Origin guards. The handler checks neither
// header itself; on a localhost bind the Host check is what stops DNS rebinding.
import {
  createMcpHandler,
  hostHeaderValidationResponse,
  localhostAllowedHostnames,
  localhostAllowedOrigins,
  originValidationResponse,
} from "@modelcontextprotocol/server";
import { devCaller } from "@analyst/core";
import { createServer } from "./server.ts";

export const MCP_PATH = "/mcp";

/**
 * The MCP handler. The factory makes it stateless: createMcpHandler calls it once per request, so a
 * fresh McpServer serves each request and nothing is kept between requests (no session ID is issued;
 * any copy can answer).
 *
 * Each reply is one JSON body by default, because the handler sends no notifications in the middle of
 * a call. The SDK would switch a reply to an SSE stream only if it did.
 */
export function createHttpHandler() {
  return createMcpHandler(() => createServer({ caller: devCaller }));
}

/** Path, then Host and Origin, then MCP. */
export function mcpFetch(mcp: ReturnType<typeof createHttpHandler>) {
  return async (request: Request): Promise<Response> => {
    if (new URL(request.url).pathname !== MCP_PATH) return Response.json({ error: "not_found" }, { status: 404 });
    const rejected =
      hostHeaderValidationResponse(request, localhostAllowedHostnames()) ??
      originValidationResponse(request, localhostAllowedOrigins());
    return rejected ?? mcp.fetch(request);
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
