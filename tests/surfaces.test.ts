import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { canonicalJson, sha256, type ContractError } from "@analyst/core";
import { callJson, stdioClient } from "@analyst/mcp";
import { openSurfaces, type AskArgs } from "../scripts/lib/surfaces.ts";

let surfaces: Awaited<ReturnType<typeof openSurfaces>>;
beforeAll(async () => {
  surfaces = await openSurfaces();
});
afterAll(async () => {
  await surfaces.close();
});

const hashOf = (payload: unknown) => sha256(canonicalJson(payload));

describe("the three surfaces return identical canonical payloads", () => {
  const cases: AskArgs[] = [
    { question: "What was MRR by tier last month?" },
    { question: "What was MRR by tier last month?", chart: "bar" },
    { question: "Same, as a line", workspace: "demo", chart: "line" },
  ];
  for (const args of cases) {
    test(JSON.stringify(args), async () => {
      const replies = await surfaces.all(args);
      expect(replies.map((r) => r.ok)).toEqual([true, true, true]);
      expect(new Set(replies.map((r) => hashOf(r.payload))).size).toBe(1);
    });
  }
});

describe("invalid input is rejected on all three, naming the same field", () => {
  // The CLI and the HTTP API validate in core (runAsk) and return the contract's error payload,
  // byte for byte. The MCP SDK validates before the tool handler and returns its own isError
  // text, which names the same field. That is the one place the MCP payload differs.
  const cases: Array<[AskArgs, string]> = [
    [{ question: "" }, "question"],
    [{ question: "q", chart: "pie" }, "chart"],
    [{ question: "q", workspace: "" }, "workspace"],
  ];
  for (const [args, field] of cases) {
    test(JSON.stringify(args), async () => {
      const [cli, mcp, http] = await surfaces.all(args);
      expect([cli!.ok, mcp!.ok, http!.ok]).toEqual([false, false, false]);
      expect(hashOf(cli!.payload)).toBe(hashOf(http!.payload));
      const contract = cli!.payload as ContractError;
      expect(contract.error.code).toBe("invalid_input");
      expect(contract.error.issues.map((i) => i.path)).toEqual([field]);
      expect(mcp!.payload).toStartWith("Input validation error: Invalid arguments for tool ask: ");
      expect(mcp!.payload).toMatch(new RegExp(`\\b${field}: `));
    });
  }
});

test("a workspace the caller doesn't hold is refused identically on all three", async () => {
  // All three run as the local dev caller here, which holds `demo` only.
  const replies = await surfaces.all({ question: "q", workspace: "workspace-b" });
  expect(replies.map((r) => r.ok)).toEqual([false, false, false]);
  expect(new Set(replies.map((r) => hashOf(r.payload))).size).toBe(1);
  expect((replies[0]!.payload as { error: { code: string } }).error.code).toBe("forbidden");
});

test("the stdio MCP server answers with the same payload", async () => {
  const client = await stdioClient();
  try {
    const args = { question: "What was MRR by tier last month?", chart: "bar" };
    const [viaStdio, viaHttp] = await Promise.all([callJson(client, "ask", args), surfaces.http(args)]);
    expect(hashOf(viaStdio.payload)).toBe(hashOf(viaHttp.payload));
  } finally {
    await client.close();
  }
});
