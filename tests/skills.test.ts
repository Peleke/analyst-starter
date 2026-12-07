import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";

// Every skills/<dir>/SKILL.md follows the Agent Skills spec (agentskills.io/specification):
// YAML frontmatter with `name` (1-64 chars, a-z 0-9 and single hyphens, equal to the
// directory name) and `description` (1-1024 chars); optional `metadata` is a map of
// string to string. This starter also requires `metadata.version`.

type Frontmatter = Record<string, string | Record<string, string>>;

/**
 * A minimal frontmatter reader for the subset SKILL.md uses: `key: value` lines and one
 * level of indented `key: value` under a bare `key:`. Quotes around a value are removed.
 * Anything else (lists, multi-line strings, deeper nesting) is an error, not a guess.
 */
function parseFrontmatter(text: string): Frontmatter {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!m) throw new Error("no frontmatter: the file must start with a --- block");
  const out: Frontmatter = {};
  let parent: Record<string, string> | undefined;
  for (const line of m[1]!.split("\n")) {
    if (line.trim() === "" || line.trimStart().startsWith("#")) continue;
    const kv = /^( *)([A-Za-z0-9_-]+):(?: (.*))?$/.exec(line);
    if (!kv) throw new Error(`unsupported frontmatter line: ${line}`);
    const [, indent, key, raw] = kv;
    const value = raw?.trim().replace(/^"(.*)"$/, "$1").replace(/^'(.*)'$/, "$1");
    if (indent!.length === 0) {
      if (value === undefined || value === "") out[key!] = parent = {};
      else {
        out[key!] = value;
        parent = undefined;
      }
    } else {
      if (!parent || value === undefined) throw new Error(`unsupported frontmatter line: ${line}`);
      parent[key!] = value;
    }
  }
  return out;
}

/** The spec's required fields, plus metadata.version. Returns the problems found. */
function validateSkill(fm: Frontmatter, dir: string): string[] {
  const problems: string[] = [];
  const { name, description, metadata } = fm;
  if (typeof name !== "string" || name.length === 0) problems.push("name is required");
  else {
    if (name.length > 64) problems.push("name is longer than 64 characters");
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) problems.push("name must be a-z, 0-9 and single inner hyphens");
    if (name !== dir) problems.push(`name ${name} must equal the directory name ${dir}`);
  }
  if (typeof description !== "string" || description.length === 0) problems.push("description is required");
  else if (description.length > 1024) problems.push("description is longer than 1024 characters");
  if (metadata === undefined || typeof metadata === "string") problems.push("metadata must be a map");
  else if (!metadata.version) problems.push("metadata.version is required");
  return problems;
}

const root = new URL("../skills/", import.meta.url);
const dirs = readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);

describe("skills", () => {
  test("skills/metric exists", () => {
    expect(dirs).toContain("metric");
  });

  for (const dir of dirs) {
    test(`skills/${dir}/SKILL.md has valid frontmatter`, async () => {
      const fm = parseFrontmatter(await Bun.file(new URL(`${dir}/SKILL.md`, root)).text());
      expect(validateSkill(fm, dir)).toEqual([]);
    });
  }

  test("the validator rejects a skill with a required field missing", () => {
    const ok = parseFrontmatter('---\nname: metric\ndescription: d\nmetadata:\n  version: "1.0"\n---\n');
    expect(validateSkill(ok, "metric")).toEqual([]);
    const { name: _n, ...noName } = ok;
    const { description: _d, ...noDescription } = ok;
    const { metadata: _m, ...noMetadata } = ok;
    expect(validateSkill(noName, "metric")).toEqual(["name is required"]);
    expect(validateSkill(noDescription, "metric")).toEqual(["description is required"]);
    expect(validateSkill(noMetadata, "metric")).toEqual(["metadata must be a map"]);
    expect(validateSkill({ ...ok, metadata: {} }, "metric")).toEqual(["metadata.version is required"]);
    expect(validateSkill({ ...ok, name: "Metric--x" }, "metric")).toHaveLength(2);
    expect(() => parseFrontmatter("# no frontmatter\n")).toThrow();
  });
});
