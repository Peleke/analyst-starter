// L5 The transport doesn't change the answer: the same call over stdio, in-process (the SDK's
// in-memory transport) and Streamable HTTP returns the same payload, for a good call and a bad one.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { canonicalJson, sha256 } from "@analyst/core";
import { callJson, httpClient, inProcessClient, serveMcpHttp, stdioClient } from "@analyst/mcp";

let http: ReturnType<typeof serveMcpHttp>;
let clients: Awaited<ReturnType<typeof stdioClient>>[];
beforeAll(async () => {
  http = serveMcpHttp(0);
  clients = await Promise.all([
    stdioClient(),
    inProcessClient(),
    httpClient(`http://127.0.0.1:${http.port}/mcp`, "dev-token-a"),
  ]);
});
afterAll(async () => {
  await Promise.all(clients.map((c) => c.close()));
  await http.stop(true);
});

const hashOf = (payload: unknown) => sha256(canonicalJson(payload));

for (const args of [
  { question: "What was MRR by tier last month?", chart: "bar" },
  { question: "What was MRR by tier last month?" },
  { question: "" },
  { question: "q", chart: "pie" },
]) {
  test(`stdio = in-process = HTTP: ${JSON.stringify(args)}`, async () => {
    const replies = await Promise.all(clients.map((c) => callJson(c, "ask", args)));
    expect(new Set(replies.map((r) => r.ok)).size).toBe(1);
    expect(new Set(replies.map((r) => hashOf(r.payload))).size).toBe(1);
  });
}
