// Syntax and label check for examples/illustrative. It does not prove any file would deploy.
import { Glob } from "bun";

const ROOT = "examples/illustrative";
const LABEL = "Illustrative, for demo purposes";
let failed = 0;
const fail = (f: string, why: string) => { failed++; console.log(`FAIL  ${f}  ${why}`); };

for await (const rel of new Glob("**/*").scan(ROOT)) {
  if (rel === "README.md") continue;
  const f = `${ROOT}/${rel}`;
  const text = await Bun.file(f).text();
  if (!text.includes(LABEL)) fail(f, "missing the illustrative label");
  try {
    if (f.endsWith(".yaml") || f.endsWith(".yml")) Bun.YAML.parse(text);
    else if (f.endsWith(".json")) JSON.parse(text);
    else if (f.endsWith(".jsonl")) text.trim().split("\n").forEach((l) => JSON.parse(l));
    else if (f.endsWith(".tf") && Bun.which("tofu")) {
      const p = Bun.spawnSync(["tofu", "fmt", "-check", "-diff", f]);
      if (p.exitCode !== 0) fail(f, "tofu fmt -check failed");
    }
  } catch (e) {
    fail(f, `does not parse: ${(e as Error).message}`);
  }
  if (!failed) console.log(`ok    ${f}`);
}
console.log(failed ? `${failed} problem(s)` : "examples: syntax and labels ok (illustrative, not deployed)");
process.exit(failed ? 1 : 0);
