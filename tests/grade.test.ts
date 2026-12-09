// The exercise grader (exercises/e1/grade.ts): the consent gate around the brief, and the
// keyword map that reports which ledger rules a brief states.
import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import {
  CONSENT_PROMPT,
  analyzeBrief,
  loadRules,
  normalize,
  readBriefWithConsent,
  repoRoot,
} from "../exercises/e1/grade.ts";

const rules = await loadRules("e1");
const throwingRead = async (path: string): Promise<string> => {
  throw new Error(`the brief was read: ${path}`);
};
// A path that throws if anything opens it: nothing exists there.
const missing = join(repoRoot, "exercises/e1/does-not-exist/brief.md");

describe("consent gate", () => {
  for (const answer of ["", "n", "N", "no", "yes", " ", "yy"]) {
    test(`answer ${JSON.stringify(answer)}: the brief is never read`, async () => {
      const prompts: string[] = [];
      const gate = await readBriefWithConsent({
        path: missing,
        yes: false,
        ask: async (p) => (prompts.push(p), answer),
        read: throwingRead,
      });
      expect(gate).toEqual({ consented: false });
      expect(prompts).toEqual([CONSENT_PROMPT]);
    });
  }

  for (const answer of ["y", "Y", " y\n"]) {
    test(`answer ${JSON.stringify(answer)}: the brief is read`, async () => {
      const gate = await readBriefWithConsent({ path: "b.md", yes: false, ask: async () => answer, read: async () => "text" });
      expect(gate).toEqual({ consented: true, text: "text" });
    });
  }

  test("--yes reads without asking", async () => {
    const gate = await readBriefWithConsent({
      path: "b.md",
      yes: true,
      ask: async () => {
        throw new Error("asked");
      },
      read: async () => "text",
    });
    expect(gate).toEqual({ consented: true, text: "text" });
  });

  test("the prompt text is exact", () => {
    expect(CONSENT_PROMPT).toBe("Read your brief to check which rules you stated? It stays on this machine. [y/N] ");
  });

  test("CLI: answering n on stdin leaves a missing brief unopened and exits 0", async () => {
    const proc = Bun.spawn([process.execPath, join(repoRoot, "exercises/e1/grade.ts"), "e1", "--brief", missing, "--no-tests"], {
      stdin: new TextEncoder().encode("n\n"),
      stdout: "pipe",
      stderr: "pipe",
    });
    const [out, err, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
    expect(code).toBe(0);
    expect(err).toBe("");
    expect(out).toContain(CONSENT_PROMPT);
    expect(out).toContain("not read: no consent");
  });
});

describe("keyword map", () => {
  test("every rule is marked pending calibration and maps to at least one test and several phrasings", () => {
    expect(rules.rules.map((r) => r.id)).toEqual(["L1", "L2", "L3", "L4", "L5"]);
    for (const r of rules.rules) {
      expect(r.graded).toBe("pending-calibration");
      expect(r.tests.length).toBeGreaterThan(0);
      expect(r.phrases.length).toBeGreaterThanOrEqual(5);
    }
  });

  test("every phrase, alone, states its own rule", () => {
    for (const r of rules.rules) {
      for (const p of r.phrases) {
        const finding = analyzeBrief(p, rules.rules).find((f) => f.id === r.id)!;
        expect({ phrase: p, stated: finding.stated }).toEqual({ phrase: p, stated: true });
      }
    }
  });

  test("the example brief states 5/5", async () => {
    const text = await Bun.file(join(repoRoot, "exercises/e1/brief.example.md")).text();
    const findings = analyzeBrief(text, rules.rules);
    expect(findings.filter((f) => f.stated).map((f) => f.id)).toEqual(["L1", "L2", "L3", "L4", "L5"]);
  });

  test("an empty brief states nothing", () => {
    expect(analyzeBrief("", rules.rules).some((f) => f.stated)).toBe(false);
  });

  test("a brief that only asks for statelessness states L4 only", () => {
    const findings = analyzeBrief("Build an MCP server. Make the HTTP transport **stateless**.", rules.rules);
    expect(findings.filter((f) => f.stated).map((f) => f.id)).toEqual(["L4"]);
  });

  test("matching ignores case, curly quotes, contractions and markdown emphasis", () => {
    expect(normalize("The Transport **Doesn’t** change the `answer`")).toBe("the transport does not change the answer");
    const findings = analyzeBrief("The Transport **Doesn’t** Change The Answer.", rules.rules);
    expect(findings.find((f) => f.id === "L5")!.stated).toBe(true);
  });
});
