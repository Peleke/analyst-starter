// Credentials stay out of the MCP layer. This walks every import reachable from
// apps/mcp/src/* (following workspace packages and relative files, not third-party
// code) and fails if packages/credentials is anywhere in that graph.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";

const root = realpathSync(join(import.meta.dir, ".."));
const credentialsDir = join(root, "packages", "credentials") + sep;
const CREDENTIALS_PACKAGE = "@analyst/credentials";
const transpiler = new Bun.Transpiler({ loader: "ts" });

/** Our own source: inside the repo, not under node_modules. Third-party code isn't walked. */
const isOurs = (file: string) => file.startsWith(root + sep) && !file.split(sep).includes("node_modules");

interface Graph {
  /** Every file reached, mapped to the file that first imported it. */
  parent: Map<string, string | undefined>;
  /** Imports that reach the credentials package: "importer → specifier". */
  hits: string[];
  unresolved: string[];
}

/** Walks the runtime import graph from `entries` (type-only imports carry no code and are skipped). */
function walk(entries: string[]): Graph {
  const parent = new Map<string, string | undefined>();
  const hits: string[] = [];
  const unresolved: string[] = [];
  const queue = entries.map((e) => realpathSync(e));
  for (const e of queue) parent.set(e, undefined);
  while (queue.length > 0) {
    const file = queue.shift()!;
    if (!/\.(ts|tsx|js|mjs)$/.test(file)) continue;
    for (const { path: spec } of transpiler.scanImports(readFileSync(file, "utf8"))) {
      const where = `${relative(root, file)} → ${spec}`;
      if (spec === CREDENTIALS_PACKAGE || spec.startsWith(`${CREDENTIALS_PACKAGE}/`)) hits.push(where);
      let target: string;
      try {
        target = realpathSync(Bun.resolveSync(spec, dirname(file)));
      } catch {
        if (spec.startsWith(".") || spec.startsWith("@analyst/")) unresolved.push(where);
        continue;
      }
      if (target.startsWith(credentialsDir)) hits.push(where);
      if (isOurs(target) && !parent.has(target)) {
        parent.set(target, file);
        queue.push(target);
      }
    }
  }
  return { parent, hits: [...new Set(hits)], unresolved };
}

const mcpDir = join(root, "apps", "mcp", "src");
const mcpEntries = readdirSync(mcpDir)
  .filter((f) => f.endsWith(".ts"))
  .map((f) => join(mcpDir, f));

describe("boundaries", () => {
  const graph = walk(mcpEntries);

  test("apps/mcp cannot reach packages/credentials", () => {
    expect(graph.hits).toEqual([]);
  });

  test("every workspace and relative import from apps/mcp resolves (none is skipped)", () => {
    expect(graph.unresolved).toEqual([]);
  });

  test("the walk follows workspace packages (self-check)", () => {
    const reached = [...graph.parent.keys()].map((f) => relative(root, f));
    expect(mcpEntries.length).toBeGreaterThan(0);
    expect(reached).toContain(join("packages", "core", "src", "index.ts"));
    expect(reached).toContain(join("packages", "core", "src", "guard.ts"));
  });

  test("the walk flags the credentials package when it is reachable (self-check)", () => {
    const probe = walk([join(import.meta.dir, "fixtures", "imports-credentials.ts")]);
    expect(probe.hits.length).toBeGreaterThan(0);
  });
});
