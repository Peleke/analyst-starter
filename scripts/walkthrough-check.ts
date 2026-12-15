// Checks docs/walkthrough/*.md against the build path. For every section
// `## §N · <title> (step NN) (video …)`:
//   - sections are numbered §1, §2, … and their steps are consecutive and in order;
//   - its `git checkout path/NN-slug` (or `step/NN-slug`) resolves to the commit carrying the
//     manifest step's `Step:` trailer;
//   - its Files table lists exactly the files in `git diff --name-only <previous step> <this step>`, each
//     marked shown / explained / not shown: <reason>;
//   - its Run block equals the manifest's `run` for the step;
//   - every line of its Expected output block (except lines starting with …) is a line of the step's golden;
//   - its Establishes line names ledger ids defined in docs/ledger/<episode>.md.
//
//   bun run walkthrough:check
import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

interface Step {
  id: string;
  run: string;
  golden: string;
}

const decode = (b: Uint8Array) => new TextDecoder().decode(b);
function git(args: string[], cwd: string): { code: number; out: string } {
  const p = Bun.spawnSync(["git", ...args], { cwd, stdout: "pipe", stderr: "pipe" });
  return { code: p.exitCode ?? 1, out: decode(p.stdout).trim() };
}

const root = git(["rev-parse", "--show-toplevel"], process.cwd()).out;
const steps = ((await Bun.file(join(root, "path.manifest.json")).json()) as { steps: Step[] }).steps;
const nn = (i: number) => String(i + 1).padStart(2, "0");

/** NN → commit, from the `Step:` trailers on HEAD's first-parent line. */
const commitOf = new Map<string, string>();
{
  const log = git(["log", "--first-parent", "--format=%H%x09%(trailers:key=Step,valueonly,separator=%x2C)", "HEAD"], root).out;
  const byId = new Map<string, string>();
  for (const line of log.split("\n")) {
    const [sha, id] = line.split("\t");
    if (sha && id?.trim()) byId.set(id.trim(), sha);
  }
  steps.forEach((s, i) => {
    const sha = byId.get(s.id);
    if (sha) commitOf.set(nn(i), sha);
  });
}

function resolveTag(tag: string): string | undefined {
  const r = git(["rev-parse", "--verify", "--quiet", `${tag}^{commit}`], root);
  return r.code === 0 ? r.out : undefined;
}

/** The body of the first fenced block with this language after the line containing `marker`. */
function fenceAfter(body: string, marker: string, lang: string): string | undefined {
  const at = body.indexOf(marker);
  if (at < 0) return undefined;
  const m = new RegExp("```" + lang + "\\n([\\s\\S]*?)\\n```").exec(body.slice(at));
  return m?.[1];
}

function ledgerIds(episode: string): Set<string> {
  const text = readFileSync(join(root, "docs/ledger", `${episode}.md`), "utf8");
  return new Set([...text.matchAll(/^\| (L\d+) \|/gm)].map((m) => m[1]!));
}

const heading = /^## §(\d+) · (.+) \(step (\d{2})\) \(video [^)]+\)$/;
const TREATMENT = /^(shown|explained|not shown: \S.*)/;

function checkFile(path: string): string[] {
  const episode = basename(path, ".md");
  const errors: string[] = [];
  const text = readFileSync(path, "utf8");
  const ids = ledgerIds(episode);

  const starts: { n: number; step: string; title: string; from: number }[] = [];
  let offset = 0;
  text.split("\n").forEach((line, i) => {
    if (line.startsWith("## ")) {
      const m = heading.exec(line);
      if (!m) errors.push(`line ${i + 1}: section heading must be "## §N · <title> (step NN) (video mm:ss)": ${line}`);
      else starts.push({ n: Number(m[1]), title: m[2]!, step: m[3]!, from: offset });
    }
    offset += line.length + 1;
  });
  if (starts.length === 0) errors.push("no sections");

  starts.forEach((s, k) => {
    const where = `§${s.n} (step ${s.step})`;
    const body = text.slice(s.from, starts[k + 1]?.from ?? text.length);
    if (s.n !== k + 1) errors.push(`${where}: expected §${k + 1}`);
    if (k > 0 && Number(s.step) !== Number(starts[k - 1]!.step) + 1) errors.push(`${where}: steps must be consecutive`);

    const index = Number(s.step) - 1;
    const step = steps[index];
    const sha = commitOf.get(s.step);
    const prev = commitOf.get(nn(index - 1));
    if (!step || !sha || !prev) {
      errors.push(`${where}: no manifest step ${s.step} with a Step trailer on HEAD (and a previous step)`);
      return;
    }

    // checkout line
    const co = /```sh\ngit checkout ((?:path|step)\/(\d{2})-[a-z0-9-]+)\n```/.exec(body);
    if (!co) errors.push(`${where}: no \`git checkout path/NN-slug\` block`);
    else if (co[2] !== s.step) errors.push(`${where}: checks out ${co[1]}, not step ${s.step}`);
    else if (resolveTag(co[1]!) !== sha) errors.push(`${where}: ${co[1]} does not point at step ${step.id} (${sha.slice(0, 7)})`);

    // files
    const changed = git(["diff", "--name-only", prev, sha], root).out.split("\n").filter(Boolean);
    const listed = new Map<string, string>();
    for (const m of body.matchAll(/^\| `([^`]+)` \| (.*) \|$/gm)) listed.set(m[1]!, m[2]!);
    for (const f of changed) if (!listed.has(f)) errors.push(`${where}: ${f} is in the step's diff but missing from its Files table`);
    for (const [f, t] of listed) {
      if (!changed.includes(f)) errors.push(`${where}: ${f} is listed but not in the step's diff`);
      if (!TREATMENT.test(t)) errors.push(`${where}: ${f} must be marked shown / explained / not shown: <reason>, got "${t}"`);
    }

    // run command
    const run = fenceAfter(body, "**Run**", "sh");
    if (run === undefined) errors.push(`${where}: no Run block`);
    else if (run.trim() !== step.run) errors.push(`${where}: Run block differs from path.manifest.json (${step.id}):\n    doc:      ${run.trim()}\n    manifest: ${step.run}`);

    // expected output
    if (!body.includes(`\`${step.golden}\``)) errors.push(`${where}: Expected output must cite ${step.golden}`);
    const expected = fenceAfter(body, "**Expected output**", "text");
    if (expected === undefined) errors.push(`${where}: no Expected output block`);
    else {
      const golden = new Set(readFileSync(join(root, step.golden), "utf8").split("\n").map((l) => l.trim()));
      for (const l of expected.split("\n")) {
        if (l.trim() === "" || l.trim().startsWith("…")) continue;
        if (!golden.has(l.trim())) errors.push(`${where}: expected-output line not in ${step.golden}: ${l.trim()}`);
      }
    }

    // ledger ids
    const est = /^\*\*Establishes:\*\* (.*)$/m.exec(body);
    if (!est) errors.push(`${where}: no Establishes line`);
    else {
      const named = [...est[1]!.matchAll(/\bL\d+\b/g)].map((m) => m[0]);
      if (named.length === 0) errors.push(`${where}: Establishes names no ledger id`);
      for (const id of named) if (!ids.has(id)) errors.push(`${where}: ${id} is not in docs/ledger/${episode}.md`);
    }
  });
  return errors;
}

const dir = join(root, "docs/walkthrough");
const files = readdirSync(dir).filter((f) => f.endsWith(".md")).sort();
let failed = 0;
for (const f of files) {
  const errors = checkFile(join(dir, f));
  const sections = [...readFileSync(join(dir, f), "utf8").matchAll(/^## §\d+/gm)].length;
  if (errors.length) {
    failed++;
    console.log(`FAIL  docs/walkthrough/${f}`);
    for (const e of errors) console.log(`      ${e}`);
  } else console.log(`PASS  docs/walkthrough/${f}  ${sections} sections: files = step diffs, commands = manifest, output lines in goldens`);
}
if (files.length === 0) console.log("no walkthroughs in docs/walkthrough");
if (failed) process.exitCode = 1;
