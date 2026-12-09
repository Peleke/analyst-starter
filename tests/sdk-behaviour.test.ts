// Two behaviours of the MCP SDK (v2) the starter relies on, pinned so an SDK upgrade that changes
// them fails here rather than in a surface test.
//  1. McpServer checks a tool result's structuredContent against the tool's outputSchema, and turns
//     a mismatch into an isError result (packages/server/src/server/mcp.ts, validateToolOutput).
//  2. createMcpHandler answers GET with 405 Allow: POST: a stateless handler keeps no SSE stream
//     (packages/server/src/server/createMcpHandler.ts, the legacy stateless fallback).
import { afterEach, describe, expect, test } from "bun:test";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { AskInput, AskOutput } from "@analyst/core";

const textOf = (r: Awaited<ReturnType<Client["callTool"]>>) =>
  (r.content as Array<{ type: string; text?: string }>).find((c) => c.type === "text")?.text ?? "";

/** A bare McpServer whose ask tool returns `result`, and a client connected to it in process. */
async function serverReturning(result: unknown) {
  const server = new McpServer({ name: "sdk-behaviour", version: "0.0.0" });
  server.registerTool("ask", { inputSchema: AskInput, outputSchema: AskOutput }, async () => result as never);
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const client = new Client({ name: "sdk-behaviour-client", version: "0.0.0" });
  await client.connect(clientSide);
  return client;
}

let open: Client[] = [];
afterEach(async () => {
  await Promise.all(open.map((c) => c.close()));
  open = [];
});

describe("McpServer validates structuredContent against outputSchema", () => {
  test("structuredContent that doesn't match AskOutput comes back as isError", async () => {
    const client = await serverReturning({ content: [{ type: "text", text: "{}" }], structuredContent: { answer: 1 } });
    open.push(client);
    const r = await client.callTool({ name: "ask", arguments: { question: "q" } });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toStartWith("Output validation error: Invalid structured content for tool ask: ");
  });

  test("a result without structuredContent, for a tool with an outputSchema, comes back as isError", async () => {
    const client = await serverReturning({ content: [{ type: "text", text: "no structure" }] });
    open.push(client);
    const r = await client.callTool({ name: "ask", arguments: { question: "q" } });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toBe("Output validation error: Tool ask has an output schema but no structured content was provided");
  });
});

describe("createMcpHandler", () => {
  const handler = createMcpHandler(() => new McpServer({ name: "sdk-behaviour", version: "0.0.0" }));

  for (const method of ["GET", "DELETE"]) {
    test(`${method} is 405 Allow: POST, with a JSON-RPC error body`, async () => {
      const res = await handler.fetch(new Request("http://localhost/mcp", { method }));
      expect(res.status).toBe(405);
      expect(res.headers.get("allow")).toBe("POST");
      expect(await res.json()).toEqual({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed." }, id: null });
    });
  }
});
