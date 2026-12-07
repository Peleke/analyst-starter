// The remote MCP transport: stateless Streamable HTTP, with the Host and Origin guards in front
// of the SDK's handler. Two servers in this process stand in for two pods; demo:e1:http runs
// two real processes.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { canonicalJson, sha256 } from "@analyst/core";
import { callJson, httpClient, serveMcpHttp } from "@analyst/mcp";
import { roundRobinFetch } from "../scripts/lib/round-robin.ts";

let pods: ReturnType<typeof serveMcpHttp>[];
let urls: { label: string; url: string }[];
beforeAll(() => {
  pods = [serveMcpHttp(0), serveMcpHttp(0)];
  urls = pods.map((p, i) => ({ label: "ab"[i]!, url: `http://127.0.0.1:${p.port}` }));
});
afterAll(async () => {
  await Promise.all(pods.map((p) => p.stop(true)));
});

const question = "What was MRR by tier last month?";
const post = (url: string, headers: Record<string, string> = {}) =>
  fetch(`${url}/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });

describe("L4: any copy answers", () => {
  test("one client, requests alternating between two servers: both answer, identically", async () => {
    const rr = roundRobinFetch(urls);
    const client = await httpClient(`${urls[0]!.url}/mcp`, rr.fetch);
    try {
      const first = await callJson(client, "ask", { question });
      const second = await callJson(client, "ask", { question });
      expect([first.ok, second.ok]).toEqual([true, true]);
      expect(sha256(canonicalJson(first.payload))).toBe(sha256(canonicalJson(second.payload)));
      const asks = rr.routed.filter((r) => r.method === "tools/call ask").map((r) => r.server);
      expect(new Set(asks)).toEqual(new Set(["a", "b"]));
    } finally {
      await client.close();
      await rr.settle();
    }
  });

  test("no session ID is issued, and each reply is one JSON body", async () => {
    const rr = roundRobinFetch(urls);
    const client = await httpClient(`${urls[0]!.url}/mcp`, rr.fetch);
    try {
      await callJson(client, "ask", { question });
      expect(rr.routed.length).toBeGreaterThan(0);
      for (const r of rr.routed) expect([r.sessionId, r.contentType]).toEqual([null, "application/json"]);
    } finally {
      await client.close();
      await rr.settle();
    }
  });

  test("GET (the optional SSE stream) is 405 Allow: POST: a stateless server keeps no stream", async () => {
    const res = await fetch(`${urls[0]!.url}/mcp`);
    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("POST");
  });
});

describe("Host and Origin guards, in front of the handler", () => {
  test("a Host that isn't localhost is 403 (DNS rebinding)", async () => {
    const res = await post(urls[0]!.url, { host: "evil.example" });
    expect(res.status).toBe(403);
  });

  test("an Origin that isn't localhost is 403", async () => {
    const res = await post(urls[0]!.url, { origin: "http://evil.example" });
    expect(res.status).toBe(403);
  });

  test("a localhost Origin passes", async () => {
    const res = await post(urls[0]!.url, { origin: "http://localhost:5173" });
    expect(res.status).toBe(200);
  });
});
