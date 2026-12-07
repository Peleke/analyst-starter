// E1, remote: two copies of the stateless MCP server, one client.
// Starts `bun apps/mcp/src/http.ts` twice, on two free ports, and connects one MCP client
// through a round-robin fetch, so consecutive requests land on different processes.
// Each process answers one `ask`. Then a request with no token and one with a wrong
// token, both refused with 401 by the bearer check in front of the MCP handler.
import { callJson, httpClient } from "../apps/mcp/src/client.ts";
import { canonicalJson, sha256 } from "@analyst/core";
import { roundRobinFetch } from "./lib/round-robin.ts";

const entry = new URL("../apps/mcp/src/http.ts", import.meta.url).pathname;

/** Spawns one server process on a free port and returns its base URL from its first line of output. */
async function startPod(label: string) {
  const proc = Bun.spawn([process.execPath, entry], { env: { ...process.env, PORT: "0" }, stdout: "pipe", stderr: "inherit" });
  const reader = proc.stdout.getReader();
  let out = "";
  while (!out.includes("\n")) {
    const { value, done } = await reader.read();
    if (done) throw new Error(`pod ${label} exited before listening`);
    out += new TextDecoder().decode(value);
  }
  reader.releaseLock();
  const url = /(http:\/\/\S+)\/mcp/.exec(out)?.[1];
  if (!url) throw new Error(`pod ${label}: no URL in ${JSON.stringify(out)}`);
  return { label, url, proc };
}

const pods = await Promise.all([startPod("a"), startPod("b")]);
try {
  console.log(`started 2 processes: bun apps/mcp/src/http.ts (pod a, pod b), each on its own port\n`);
  const rr = roundRobinFetch(pods);
  const client = await httpClient(`${pods[0]!.url}/mcp`, "dev-token-a", rr.fetch);
  const question = "What was MRR last month, by usage tier?";
  const era = client.getProtocolEra();
  const answers = [];
  try {
    answers.push(await callJson(client, "ask", { question, chart: "bar" }));
    answers.push(await callJson(client, "ask", { question, chart: "bar" }));
  } finally {
    await client.close();
    await rr.settle();
  }

  console.log(`one client (protocol era: ${era}), requests spread round-robin over the two processes:`);
  for (const r of rr.routed) {
    console.log(`  POST ${r.method.padEnd(16)} → pod ${r.server}  ${r.status}  ${r.contentType}  session: ${r.sessionId ?? "none"}`);
  }
  const asks = rr.routed.filter((r) => r.method === "tools/call ask").map((r) => `pod ${r.server}`);
  const hashes = answers.map((a) => sha256(canonicalJson(a.payload)));
  console.log(`\nask answered by: ${asks.join(", ")}`);
  console.log(`ok: ${answers.map((a) => a.ok).join(", ")}`);
  console.log(`same payload: ${hashes[0] === hashes[1] ? "yes" : "NO"}  sha256 ${hashes[0]}`);

  console.log("\nbearer check, in front of the MCP handler:");
  const ping = { jsonrpc: "2.0", id: 1, method: "tools/list" };
  for (const [label, auth] of [["no token", undefined], ["wrong token", "Bearer not-a-token"]] as const) {
    const res = await fetch(`${pods[1]!.url}/mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...(auth ? { authorization: auth } : {}),
      },
      body: JSON.stringify(ping),
    });
    console.log(`  ${label.padEnd(11)} → ${res.status}  www-authenticate: ${res.headers.get("www-authenticate")}`);
  }

  const ok = answers.every((a) => a.ok) && hashes[0] === hashes[1] && new Set(asks).size === 2;
  if (!ok) process.exitCode = 1;
} finally {
  for (const p of pods) p.proc.kill();
  await Promise.all(pods.map((p) => p.proc.exited));
}
