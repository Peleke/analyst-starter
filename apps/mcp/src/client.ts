import { Client, InMemoryTransport, StreamableHTTPClientTransport, type FetchLike } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { devCaller, type AskHandler, type Caller } from "@analyst/core";
import { createServer } from "./server.ts";

const clientInfo = { name: "analyst-starter-client", version: "0.0.0" };

/**
 * An MCP client wired to an in-process server through the SDK's linked in-memory
 * transport pair (no process, no socket). The server runs as `caller`: the local
 * dev caller unless another is given.
 */
export async function inProcessClient(options: { handler?: AskHandler; caller?: Caller } = {}): Promise<Client> {
  const { handler, caller = devCaller } = options;
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createServer({ handler, caller }).connect(serverSide);
  const client = new Client(clientInfo);
  await client.connect(clientSide);
  return client;
}

/** An MCP client that spawns `bun apps/mcp/src/stdio.ts` and talks to it over stdio. */
export async function stdioClient(): Promise<Client> {
  const entry = new URL("./stdio.ts", import.meta.url).pathname;
  const client = new Client(clientInfo);
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [entry] }));
  return client;
}

/**
 * An MCP client over Streamable HTTP that sends `Authorization: Bearer <token>`
 * (the SDK's AuthProvider for a static token). `versionNegotiation: auto` speaks
 * the current protocol revision (2026-07-28) to a server that offers it: every
 * request carries its own envelope and there is no initialize handshake.
 * `fetch` replaces the network call, e.g. to spread requests over several servers.
 */
export async function httpClient(url: string | URL, token: string, fetch?: FetchLike): Promise<Client> {
  const client = new Client(clientInfo, { versionNegotiation: { mode: "auto" } });
  const transport = new StreamableHTTPClientTransport(new URL(url), {
    authProvider: { token: async () => token },
    fetch,
  });
  await client.connect(transport);
  return client;
}

/**
 * Call a tool and return its payload: structuredContent on success; on an isError
 * result, its text, parsed when it is JSON (a contract error) and as is otherwise
 * (the SDK's input validation message).
 */
export async function callJson(
  client: Client,
  name: string,
  args: Record<string, unknown>,
): Promise<{ ok: boolean; payload: unknown }> {
  const result = await client.callTool({ name, arguments: args });
  if (!result.isError) return { ok: true, payload: result.structuredContent };
  const text = (result.content as Array<{ type: string; text?: string }>).find((c) => c.type === "text")?.text ?? "";
  return { ok: false, payload: text.startsWith("{") ? JSON.parse(text) : text };
}
