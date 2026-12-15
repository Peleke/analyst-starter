// The build path: every step of the build is one commit on the first-parent line of HEAD,
// carrying a `Step: <id>` trailer and an immutable tag `path/NN-slug` (or `step/NN-slug` in a
// clone without path tags; see TAG_PREFIX). path.manifest.json
// lists the steps in order with the command shown on screen (`run`), its golden output and
// whether the step's tests are expected to pass (`green`) or fail (`red`, a TDD red step).
//
//   bun run path --list                     the steps, from the manifest
//   bun run path --check <id>               replay one step in a temporary worktree
//   bun run path --check <from>..<to>       replay a range (ids or NN, inclusive)
//   bun run path --check-all                replay every step
//   add --update to rewrite the goldens instead of diffing against them
//
// For each step, in a fresh worktree at the step's commit: bun install --frozen-lockfile,
// bun run gen (if the step has it), git status --porcelain must be empty, tsc --noEmit,
// bun test, then `run`, whose output (masked) must equal the golden.
import { mkdtempSync, realpathSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

interface Step {
  id: string;
  run: string;
  golden: string;
  expect: "green" | "red";
}
interface Mask {
  pattern: string;
  replace: string;
}
interface Manifest {
  masks: Mask[];
  steps: Step[];
}

const bun = process.execPath;
const decode = (b: Uint8Array) => new TextDecoder().decode(b);

function exec(cmd: string[], cwd: string, env?: Record<string, string | undefined>) {
  const p = Bun.spawnSync(cmd, { cwd, env: env ?? process.env, stdout: "pipe", stderr: "pipe" });
  return { code: p.exitCode ?? 1, stdout: decode(p.stdout), stderr: decode(p.stderr) };
}

function git(args: string[], cwd: string): string {
  const r = exec(["git", ...args], cwd);
  if (r.code !== 0) throw new Error(`git ${args.join(" ")} failed: ${r.stderr.trim()}`);
  return r.stdout.trim();
}

const root = git(["rev-parse", "--show-toplevel"], process.cwd());
/**
 * Step tags are `path/NN-slug`, the build path on MCP SDK v2. A clone that has no v2 tags
 * (for instance one where `step/*` was re-pointed at the v2 commits) uses `step/NN-slug`.
 */
const TAG_PREFIX = git(["tag", "--list", "path/*"], root) ? "path/" : "step/";
const manifest = (await Bun.file(join(root, "path.manifest.json")).json()) as Manifest;
const steps = manifest.steps;
const nn = (i: number) => String(i + 1).padStart(2, "0");

function list() {
  const w = Math.max(...steps.map((s) => s.id.length));
  steps.forEach((s, i) => console.log(`${nn(i)}  ${s.id.padEnd(w)}  ${s.expect.padEnd(5)}  ${s.run}`));
}

/** Step id → commit, from the `Step:` trailers on the first-parent line of HEAD. */
function resolveCommits(): Map<string, string> {
  const log = git(["log", "--first-parent", "--reverse", "--format=%H%x09%(trailers:key=Step,valueonly,separator=%x2C)", "HEAD"], root);
  const found: { id: string; sha: string }[] = [];
  for (const line of log.split("\n")) {
    const [sha, id] = line.split("\t");
    if (sha && id) found.push({ id: id.trim(), sha });
  }
  const ids = found.map((f) => f.id);
  const want = steps.map((s) => s.id);
  if (ids.join(",") !== want.join(",")) {
    throw new Error(`Step trailers on HEAD (${ids.join(", ")}) do not match the manifest (${want.join(", ")})`);
  }
  return new Map(found.map((f) => [f.id, f.sha]));
}

/**
 * One line: steps are linear on HEAD's first-parent line, in manifest order, and every step
 * tag that exists points at its step. Steps resolve from their `Step:` trailers, so a step
 * with no tag (tags not yet pushed to this clone, e.g. unpublished steps in CI) is checked
 * without one; a tag on the wrong commit, or two tags for one step, still fails.
 */
function ancestry(commits: Map<string, string>): string {
  let prev: string | undefined;
  const untagged: string[] = [];
  steps.forEach((s, i) => {
    const sha = commits.get(s.id)!;
    const tags = git(["tag", "--list", `${TAG_PREFIX}${nn(i)}-*`], root).split("\n").filter(Boolean);
    if (tags.length > 1) throw new Error(`expected at most one tag ${TAG_PREFIX}${nn(i)}-*, found ${tags.length}`);
    if (tags.length === 0) untagged.push(nn(i));
    else {
      const tagged = git(["rev-parse", `${tags[0]}^{commit}`], root);
      if (tagged !== sha) throw new Error(`${tags[0]} points at ${tagged.slice(0, 7)}, step ${s.id} is ${sha.slice(0, 7)}`);
    }
    if (prev && exec(["git", "merge-base", "--is-ancestor", prev, sha], root).code !== 0) {
      throw new Error(`${s.id} does not descend from the previous step`);
    }
    prev = sha;
  });
  const tagged = steps.length - untagged.length;
  const tagNote = untagged.length === 0
    ? `tags ${TAG_PREFIX}01..${TAG_PREFIX}${nn(steps.length - 1)} match their Step trailers`
    : `${tagged} tags match their Step trailers; no tag for step${untagged.length === 1 ? "" : "s"} ${untagged.join(", ")} (resolved by trailer)`;
  return `ancestry: ${steps.length} steps linear on HEAD's first-parent line in manifest order; ${tagNote}: ok`;
}

function mask(text: string, worktree: string): string {
  let out = text.split(realpathSync(worktree)).join("<worktree>").split(worktree).join("<worktree>");
  for (const m of manifest.masks) out = out.replace(new RegExp(m.pattern, "g"), m.replace);
  return out;
}

function selectRange(spec: string): number[] {
  const index = (key: string) => {
    const i = /^\d+$/.test(key) ? Number(key) - 1 : steps.findIndex((s) => s.id === key);
    if (i < 0 || i >= steps.length) throw new Error(`unknown step: ${key}`);
    return i;
  };
  const [from, to] = spec.includes("..") ? spec.split("..") : [spec, spec];
  const a = index(from!);
  const b = index(to!);
  if (b < a) throw new Error(`empty range: ${spec}`);
  return Array.from({ length: b - a + 1 }, (_, k) => a + k);
}

async function check(i: number, sha: string, update: boolean): Promise<boolean> {
  const step = steps[i]!;
  const started = performance.now();
  const dir = mkdtempSync(join(tmpdir(), "analyst-path-"));
  // Goldens are what a person sees in a plain terminal. Bun changes `bun test` output when it detects
  // an AI agent (quiet: counts only) or GitHub Actions (::group:: annotations), so those variables are
  // removed for every step. Without this, goldens recorded in one place fail in the other.
  const env: Record<string, string | undefined> = { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0", TERM: "dumb", COLUMNS: "100" };
  for (const k of ["CLAUDECODE", "AGENT", "REPL_ID", "GITHUB_ACTIONS", "CI"]) delete env[k];
  const notes: string[] = [];
  let failure: string | undefined;
  let detail = "";
  git(["worktree", "add", "--detach", "--quiet", dir, sha], root);
  try {
    const install = exec([bun, "install", "--frozen-lockfile"], dir, env);
    if (install.code !== 0) throw Object.assign(new Error("install"), { detail: install.stderr });
    notes.push("install ok");

    const pkg = (await Bun.file(join(dir, "package.json")).json()) as { scripts?: Record<string, string> };
    if (pkg.scripts?.gen) {
      const gen = exec([bun, "run", "gen"], dir, env);
      if (gen.code !== 0) throw Object.assign(new Error("gen"), { detail: gen.stderr });
      notes.push("gen ok");
    } else notes.push("gen n/a");

    const dirty = git(["status", "--porcelain"], dir);
    if (dirty) throw Object.assign(new Error("tree not clean"), { detail: dirty });
    notes.push("clean");

    const tsc = exec([bun, "x", "tsc", "--noEmit"], dir, env);
    const test = exec([bun, "test"], dir, env);
    const passed = /(\d+) pass/.exec(test.stderr)?.[1] ?? "0";
    const failed = /(\d+) fail/.exec(test.stderr)?.[1] ?? "0";
    if (step.expect === "green") {
      if (tsc.code !== 0) throw Object.assign(new Error("tsc"), { detail: tsc.stdout + tsc.stderr });
      if (test.code !== 0) throw Object.assign(new Error("bun test"), { detail: test.stderr });
      notes.push("tsc ok", `test ${passed} pass`);
    } else {
      if (tsc.code === 0 && test.code === 0) throw new Error("expected red, but tsc and bun test pass");
      notes.push(`red as expected (tsc ${tsc.code === 0 ? "ok" : "fails"}, test ${failed} fail)`);
    }

    const run = exec(["sh", "-c", step.run], dir, env);
    const actual = mask(`$ ${step.run}\n--- stdout\n${run.stdout}--- stderr\n${run.stderr}--- exit ${run.code}\n`, dir);
    const goldenPath = join(root, step.golden);
    if (update) {
      mkdirSync(dirname(goldenPath), { recursive: true });
      writeFileSync(goldenPath, actual);
      notes.push("golden written");
    } else {
      const golden = await Bun.file(goldenPath).text().catch(() => undefined);
      if (golden === undefined) throw new Error(`no golden at ${step.golden} (run with --update)`);
      if (golden !== actual) {
        const tmp = join(dir, ".path-actual.txt");
        writeFileSync(tmp, actual);
        const diff = exec(["git", "diff", "--no-index", "--no-color", goldenPath, tmp], root);
        throw Object.assign(new Error("run output differs from golden"), { detail: diff.stdout });
      }
      notes.push("run = golden");
    }
  } catch (err) {
    failure = err instanceof Error ? err.message : String(err);
    detail = (err as { detail?: string }).detail ?? "";
  } finally {
    exec(["git", "worktree", "remove", "--force", dir], root);
  }
  const secs = ((performance.now() - started) / 1000).toFixed(1);
  const tag = git(["tag", "--list", `${TAG_PREFIX}${nn(i)}-*`], root) || "(no tag)";
  const head = `${nn(i)}  ${step.id}  ${tag}  ${sha.slice(0, 7)}`;
  if (failure) {
    console.log(`FAIL  ${head}  ${[...notes, failure].join(" · ")}  (${secs} s)`);
    if (detail) console.log(detail.trimEnd().replace(/^/gm, "      "));
    return false;
  }
  console.log(`PASS  ${head}  ${notes.join(" · ")}  (${secs} s)`);
  return true;
}

const args = process.argv.slice(2);
const update = args.includes("--update");
if (args.length === 0 || args.includes("--list")) {
  list();
} else {
  const at = args.indexOf("--check");
  const selected = args.includes("--check-all")
    ? steps.map((_, i) => i)
    : at >= 0 && args[at + 1]
      ? selectRange(args[at + 1]!)
      : undefined;
  if (!selected) {
    console.error("usage: bun run path [--list | --check <id|NN>[..<id|NN>] | --check-all] [--update]");
    process.exit(2);
  }
  const started = performance.now();
  const commits = resolveCommits();
  console.log(ancestry(commits));
  let ok = 0;
  for (const i of selected) if (await check(i, commits.get(steps[i]!.id)!, update)) ok++;
  const secs = ((performance.now() - started) / 1000).toFixed(1);
  const label = args.includes("--check-all") ? "--check-all" : `--check ${args[at + 1]}`;
  console.log(`path ${label}: ${ok}/${selected.length} steps pass (${secs} s)`);
  if (ok !== selected.length) process.exitCode = 1;
}
