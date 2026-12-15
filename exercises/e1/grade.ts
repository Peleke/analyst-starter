// Grades an exercise attempt against the episode's constraint ledger.
//
//   bun run grade e1                                grade this checkout with its own tests
//   bun run grade e1 --dir ../e1-attempt            grade another checkout with the reference tests
//   bun run grade e1 --brief brief.md               also read your brief (asks first)
//   bun run grade e1 --brief brief.md --yes         the same, without the question (non-interactive)
//   bun run grade e1 --brief brief.md --no-tests    the brief analysis only
//
// The grade is the tests: each ledger id maps to test files and a test-name filter
// (exercises/<episode>/rules.json), and passes when every mapped test passes.
// The brief analysis is a keyword match per ledger id. It is feedback, not a grade, and the
// brief is read only after you answer y to the question below.
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

export const CONSENT_PROMPT = "Read your brief to check which rules you stated? It stays on this machine. [y/N] ";

export interface LedgerTest {
  file: string;
  filter?: string;
}
export interface Rule {
  id: string;
  rule: string;
  graded: string;
  tests: LedgerTest[];
  phrases: string[];
}
export interface Rules {
  episode: string;
  title: string;
  start: string;
  reference: string;
  support: string[];
  rules: Rule[];
}

const decode = (b: Uint8Array) => new TextDecoder().decode(b);

function exec(cmd: string[], cwd: string) {
  const env = { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0" };
  const p = Bun.spawnSync(cmd, { cwd, env, stdout: "pipe", stderr: "pipe" });
  return { code: p.exitCode ?? 1, stdout: decode(p.stdout), stderr: decode(p.stderr) };
}

export const repoRoot = resolve(import.meta.dir, "../..");

export async function loadRules(episode: string, root = repoRoot): Promise<Rules> {
  const path = join(root, "exercises", episode, "rules.json");
  if (!existsSync(path)) throw new Error(`no exercise for episode "${episode}" (expected ${path})`);
  return (await Bun.file(path).json()) as Rules;
}

// ---------------------------------------------------------------- brief analysis (heuristic)

/** Lowercase, straight quotes, contractions expanded, markdown emphasis and code ticks dropped, whitespace collapsed. */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‐-—]/g, "-")
    .replace(/\bcan't\b/g, "cannot")
    .replace(/\bwon't\b/g, "will not")
    .replace(/n't\b/g, " not")
    .replace(/[*`]/g, "")
    .replace(/\s+/g, " ");
}

export interface BriefFinding {
  id: string;
  stated: boolean;
  matched: string[];
}

/** For each ledger id: stated if any of its phrases occurs in the normalized brief. */
export function analyzeBrief(text: string, rules: Rule[]): BriefFinding[] {
  const body = normalize(text);
  return rules.map((r) => {
    const matched = r.phrases.filter((p) => body.includes(normalize(p)));
    return { id: r.id, stated: matched.length > 0, matched };
  });
}

// ---------------------------------------------------------------- consent gate

export interface ConsentOptions {
  path: string;
  yes: boolean;
  /** Shows the prompt and returns the answer line. */
  ask: (prompt: string) => Promise<string>;
  /** Reads the brief. Called only after consent. */
  read: (path: string) => Promise<string>;
}

/** The brief is read only on --yes or an answer of y / Y. Anything else: not read, not opened. */
export async function readBriefWithConsent(o: ConsentOptions): Promise<{ consented: boolean; text?: string }> {
  if (!o.yes) {
    const answer = (await o.ask(CONSENT_PROMPT)).trim();
    if (answer !== "y" && answer !== "Y") return { consented: false };
  }
  return { consented: true, text: await o.read(o.path) };
}

async function askOnStdin(prompt: string): Promise<string> {
  process.stdout.write(prompt);
  let answer = "";
  for await (const line of console) {
    answer = line;
    break;
  }
  if (!process.stdin.isTTY) process.stdout.write("\n"); // piped input is not echoed
  return answer;
}

// ---------------------------------------------------------------- ledger tests

export interface EntryResult {
  test: LedgerTest;
  ok: boolean;
  pass: number;
  fail: number;
  failures: string[];
}

function runEntry(t: LedgerTest, base: string, cwd: string): EntryResult {
  const cmd = [process.execPath, "test", join(base, t.file)];
  if (t.filter) cmd.push("-t", t.filter);
  const r = exec(cmd, cwd);
  const out = r.stdout + r.stderr;
  const pass = Number(/^\s*(\d+) pass/m.exec(out)?.[1] ?? 0);
  const fail = Number(/^\s*(\d+) fail/m.exec(out)?.[1] ?? 0);
  const failures = out
    .split("\n")
    .filter((l) => /^\(fail\)|^error:/.test(l.trim()))
    .map((l) => l.trim());
  return { test: t, ok: r.code === 0 && pass > 0 && fail === 0, pass, fail, failures };
}

/**
 * The reference tests for an attempt come from the step tag: path/NN-slug (the build path on MCP
 * SDK v2), or step/NN-slug in a clone without path tags.
 */
function referenceTag(ref: string): string {
  for (const tag of [`path/${ref}`, `step/${ref}`]) {
    if (exec(["git", "rev-parse", "--verify", "--quiet", `${tag}^{commit}`], repoRoot).code === 0) return tag;
  }
  throw new Error(`no tag path/${ref} or step/${ref} in ${repoRoot}`);
}

/** Copies the reference test files into <dir>/.grade/<episode>/, keeping their relative paths. */
function materialize(rules: Rules, dir: string): { base: string; tag: string } {
  const tag = referenceTag(rules.reference);
  const base = join(dir, ".grade", rules.episode);
  rmSync(base, { recursive: true, force: true });
  const files = [...new Set([...rules.rules.flatMap((r) => r.tests.map((t) => t.file)), ...rules.support])];
  for (const f of files) {
    const r = exec(["git", "show", `${tag}:${f}`], repoRoot);
    if (r.code !== 0) throw new Error(`git show ${tag}:${f} failed: ${r.stderr.trim()}`);
    mkdirSync(dirname(join(base, f)), { recursive: true });
    writeFileSync(join(base, f), r.stdout);
  }
  return { base, tag };
}

export function runLedger(rules: Rules, dir: string, base: string) {
  return rules.rules.map((r) => {
    const entries = r.tests.map((t) => runEntry(t, base, dir));
    return { id: r.id, rule: r.rule, ok: entries.every((e) => e.ok), entries };
  });
}

// ---------------------------------------------------------------- CLI

function parseArgs(argv: string[]) {
  const valueOf = (flag: string) => {
    const i = argv.indexOf(flag);
    if (i < 0) return undefined;
    const v = argv[i + 1];
    if (!v || v.startsWith("--")) throw new Error(`${flag} needs a value`);
    return v;
  };
  const episode = argv.find((a, i) => !a.startsWith("--") && !["--brief", "--dir"].includes(argv[i - 1] ?? ""));
  return {
    episode,
    brief: valueOf("--brief"),
    dir: valueOf("--dir"),
    yes: argv.includes("--yes"),
    noTests: argv.includes("--no-tests"),
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.episode) {
    console.error("usage: bun run grade <episode> [--dir <checkout>] [--brief <path> [--yes]] [--no-tests]");
    process.exit(2);
  }
  const rules = await loadRules(args.episode);
  console.log(`grade ${rules.episode}: ${rules.title}\n`);

  if (args.brief) {
    const gate = await readBriefWithConsent({
      path: args.brief,
      yes: args.yes,
      ask: askOnStdin,
      read: (p) => Bun.file(p).text(),
    });
    console.log("brief (heuristic keyword match; calibration pending, not part of the grade)");
    if (!gate.consented) {
      console.log("  not read: no consent\n");
    } else {
      const findings = analyzeBrief(gate.text ?? "", rules.rules);
      for (const f of findings) {
        const rule = rules.rules.find((r) => r.id === f.id)!;
        const why = f.stated ? `  (matched: ${f.matched.map((m) => JSON.stringify(m)).join(", ")})` : "";
        console.log(`  ${f.id}  ${(f.stated ? "stated" : "not stated").padEnd(10)}  ${rule.rule}${why}`);
      }
      console.log(`  stated ${findings.filter((f) => f.stated).length}/${findings.length}\n`);
    }
  }

  if (args.noTests) return;

  const dir = resolve(args.dir ?? repoRoot);
  let base = dir;
  let source = "this checkout's own tests";
  let cleanup = () => {};
  if (args.dir) {
    if (!existsSync(join(dir, "node_modules"))) throw new Error(`${dir} has no node_modules: run bun install there first`);
    const m = materialize(rules, dir);
    base = m.base;
    source = `reference tests from ${m.tag}, copied into ${join(".grade", rules.episode)}/`;
    cleanup = () => rmSync(join(dir, ".grade"), { recursive: true, force: true });
  }

  console.log(`tests (the grade): ${dir}\n  using ${source}`);
  try {
    const results = runLedger(rules, dir, base);
    for (const r of results) {
      console.log(`  ${r.id}  ${(r.ok ? "pass" : "FAIL").padEnd(4)}  ${r.rule}`);
      for (const e of r.entries) {
        const name = e.test.filter ? `${e.test.file} -t "${e.test.filter}"` : e.test.file;
        console.log(`        ${e.ok ? "ok  " : "fail"}  ${name}  (${e.pass} pass, ${e.fail} fail)`);
        if (!e.ok) for (const l of e.failures.slice(0, 5)) console.log(`              ${l}`);
      }
    }
    const passed = results.filter((r) => r.ok).length;
    console.log(`  ledger tests: ${passed}/${results.length} pass`);
    if (passed !== results.length) process.exitCode = 1;
  } finally {
    cleanup();
  }
}

if (import.meta.main) {
  await main().catch((err) => {
    console.error(`grade: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(2);
  });
}
