// E9: the same question through CLI, MCP and HTTP. Prints the sha256 of each
// surface's canonical JSON (keys sorted at every depth). They must be equal.
import { canonicalJson, sha256 } from "@analyst/core";
import { openSurfaces, type AskArgs } from "./lib/surfaces.ts";

const args: AskArgs = { question: "What was MRR by tier last month?", chart: "bar" };
const surfaces = await openSurfaces();
try {
  console.log(`question: ${args.question}  --chart ${args.chart}\n`);
  const replies = await surfaces.all(args);
  const hashes = replies.map((r) => {
    const canon = canonicalJson(r.payload);
    const hash = sha256(canon);
    console.log(`${r.surface.padEnd(5)} ok=${r.ok}  ${String(canon.length).padStart(4)} bytes  sha256 ${hash}`);
    return hash;
  });
  const equal = hashes.every((h) => h === hashes[0]);
  console.log(`\nidentical across surfaces: ${equal ? "yes" : "NO"}`);
  if (!equal) process.exitCode = 1;
} finally {
  await surfaces.close();
}
