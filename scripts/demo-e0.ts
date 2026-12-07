// E0: one question through the stub, with the time spent at each hop.
// No model and no database: the handler replays fixtures/mrr-by-tier.json (synthetic).
import { devCaller, runAsk, stubHandler, type Hop } from "@analyst/core";

const question = "What was MRR by tier last month?";
const hops: Hop[] = [];
const result = await runAsk({ question, chart: "bar" }, devCaller, stubHandler, (h) => hops.push(h));

console.log(`question  ${question}\n`);
console.log("trace");
const pad = Math.max(...hops.map((h) => h.name.length)) + 2;
hops.forEach((h, i) => console.log(`  ${i + 1}  ${h.name.padEnd(pad)} ${h.ms.toFixed(3).padStart(8)} ms`));
const total = hops.reduce((s, h) => s + h.ms, 0);
console.log(`     ${"total".padEnd(pad)} ${total.toFixed(3).padStart(8)} ms\n`);

if (!result.ok) {
  console.error(JSON.stringify(result.error, null, 2));
  process.exit(1);
}
const out = result.output;
console.log(`dataset   ${out.datasetId}`);
console.log(`freshness ${out.freshness}`);
console.log(`grain     ${out.grain}`);
console.log(`sql       ${out.sql}\n`);

const table = (head: string[], body: string[][]) => {
  const w = head.map((h, i) => Math.max(h.length, ...body.map((r) => r[i]!.length)));
  for (const r of [head, ...body]) console.log(("  " + r.map((v, i) => v.padEnd(w[i]!)).join("  ")).trimEnd());
};
const spec = out.chartSpec;
const series = spec?.series;
if (spec && series) {
  // A grouped chart: one line per x value, one column per series, the numbers the bars draw.
  const xs = [...new Set(out.rows.map((r) => String(r[spec.x])))];
  const ss = [...new Set(out.rows.map((r) => String(r[series])))];
  const at = (x: string, s: string) => out.rows.find((r) => String(r[spec.x]) === x && String(r[series]) === s)?.[spec.y];
  console.log(`rows      ${out.rows.length}, shown as ${spec.y} by ${spec.x} (down) and ${series} (across)`);
  table([spec.x, ...ss], xs.map((x) => [x, ...ss.map((s) => String(at(x, s) ?? ""))]));
} else {
  const cols = Object.keys(out.rows[0] ?? {});
  console.log(`rows      ${out.rows.length}`);
  table(cols, out.rows.map((r) => cols.map((c) => String(r[c]))));
}
const axes = spec ? `x=${spec.x}, y=${spec.y}${series ? `, series=${series}` : ""}` : "";
console.log(`\nchart     ${spec ? `${spec.type}: ${axes}` : "none"}`);
console.log(`answer    ${out.answer}`);
console.log("\nStub handler: the fixture is synthetic. The planner, executor and verifier hops arrive with the agent loop.");
