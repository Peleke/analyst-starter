// E1: the analyst as an MCP server. Spawns the server over stdio (the way an AI app runs a local
// server), lists its tools, calls `ask`, then sends a bad call: the SDK rejects it before the
// handler runs and returns the rejection as a tool result (isError), not as a protocol error.
import { stdioClient, callJson } from "../apps/mcp/src/client.ts";

const client = await stdioClient();
try {
  const { tools } = await client.listTools();
  console.log(`tools/list → ${tools.length} tool(s)`);
  for (const t of tools) {
    const props = Object.keys((t.inputSchema as { properties?: object }).properties ?? {});
    const out = Object.keys((t.outputSchema as { properties?: object } | undefined)?.properties ?? {});
    console.log(`  ${t.name}: ${t.description}\n    input:  ${props.join(", ")}\n    output: ${out.join(", ")}`);
  }

  const question = "What was MRR last month, by usage tier?";
  console.log(`\ntools/call ask { question: "${question}", chart: "bar" }`);
  const ok = await callJson(client, "ask", { question, chart: "bar" });
  const a = ok.payload as Record<string, unknown>;
  console.log(`  ok=${ok.ok}\n  answer:    ${a.answer}\n  sql:       ${a.sql}\n  dataset:   ${a.datasetId}\n  freshness: ${a.freshness}\n  grain:     ${a.grain}`);

  console.log(`\ntools/call ask { question: "" }   (bad input)`);
  const bad = await callJson(client, "ask", { question: "" });
  console.log(`  ok=${bad.ok}  isError text: ${String(bad.payload)}`);
  if (!ok.ok || bad.ok) process.exitCode = 1;
} finally {
  await client.close();
}
