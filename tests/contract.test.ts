import { describe, expect, test } from "bun:test";
import {
  AskInput,
  AskOutput,
  canonicalJson,
  devCaller,
  openApiDocument,
  runAsk,
  sha256,
  stubHandler,
} from "@analyst/core";
import fixture from "../fixtures/mrr-by-tier.json" with { type: "json" };

describe("contract", () => {
  test("fixture output survives a JSON round trip through the contract", () => {
    const parsed = AskOutput.parse(fixture.response);
    const again = AskOutput.parse(JSON.parse(JSON.stringify(parsed)));
    expect(again).toEqual(parsed);
    expect(canonicalJson(again)).toBe(canonicalJson(fixture.response));
  });

  test("input round trip keeps every field", () => {
    const input = { question: "What was MRR by tier last month?", workspace: "demo", chart: "line" as const };
    expect(AskInput.parse(JSON.parse(JSON.stringify(input)))).toEqual(input);
  });

  test("invalid inputs are rejected", () => {
    for (const bad of [{}, { question: "" }, { question: "q", chart: "pie" }, { question: 42 }, { question: "q", workspace: "" }]) {
      expect(AskInput.safeParse(bad).success).toBe(false);
    }
  });

  test("freshness must be an ISO 8601 datetime", () => {
    expect(AskOutput.safeParse({ ...fixture.response, freshness: "last Tuesday" }).success).toBe(false);
  });

  test("canonical JSON ignores key order", () => {
    expect(canonicalJson({ b: 1, a: { d: 2, c: [{ f: 1, e: 2 }] } })).toBe(
      canonicalJson({ a: { c: [{ e: 2, f: 1 }], d: 2 }, b: 1 }),
    );
    expect(sha256("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  test("the fixture is labelled synthetic", () => {
    expect(fixture._synthetic).toMatch(/^SYNTHETIC/);
  });
});

describe("stub handler", () => {
  test("returns a chart spec only for bar and line", async () => {
    for (const chart of ["bar", "line"] as const) {
      const r = await runAsk({ question: "q", chart }, devCaller, stubHandler);
      expect(r.ok && r.output.chartSpec).toEqual({ type: chart, x: "snapshot_month", y: "mrr_usd", series: "tier" });
    }
    for (const chart of ["none", undefined]) {
      const r = await runAsk({ question: "q", chart }, devCaller, stubHandler);
      expect(r.ok && r.output.chartSpec).toBeUndefined();
    }
  });

  test("runAsk reports one hop per stage", async () => {
    const hops: string[] = [];
    await runAsk({ question: "q" }, devCaller, stubHandler, (h) => hops.push(h.name));
    expect(hops).toEqual(["validate input (contract)", `handler: ${stubHandler.name}`, "validate output (contract)"]);
  });

  test("a handler that breaks the output contract is caught", async () => {
    const r = await runAsk({ question: "q" }, devCaller, { name: "bad", ask: async () => ({ answer: 1 }) as never });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error.error.code).toBe("internal_error");
  });
});

describe("openapi.json", () => {
  test("the committed file matches what the contract emits (run `bun run gen` if this fails)", async () => {
    const committed = await Bun.file(new URL("../apps/api/openapi.json", import.meta.url)).json();
    expect(committed).toEqual(openApiDocument());
  });
});
