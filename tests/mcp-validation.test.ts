// L2 The schema is the single source of validation: the SDK validates every call against the
//    contract's schema before the tool handler runs, so a bad call never reaches the handler.
// L3 Errors are data: a bad call comes back as a tool result with isError: true whose text names
//    the failing field; not a JSON-RPC error, not a crash.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { stubHandler, type AskHandler, type AskInput } from "@analyst/core";
import { inProcessClient } from "@analyst/mcp";

/** The stub, wrapped to record every input that reaches it. */
const seen: AskInput[] = [];
const spy: AskHandler = { name: "spy", ask: (input, caller) => (seen.push(input), stubHandler.ask(input, caller)) };

let mcp: Awaited<ReturnType<typeof inProcessClient>>;
beforeAll(async () => {
  mcp = await inProcessClient({ handler: spy });
});
afterAll(async () => {
  await mcp.close();
});

/** Bad calls and the field each one gets wrong. */
const bad: Array<[Record<string, unknown>, string]> = [
  [{ question: "" }, "question"],
  [{}, "question"],
  [{ question: 42 }, "question"],
  [{ question: "q", chart: "pie" }, "chart"],
  [{ question: "q", workspace: "" }, "workspace"],
];

const textOf = (r: { content?: unknown }) =>
  (r.content as Array<{ type: string; text?: string }>).find((c) => c.type === "text")?.text ?? "";

describe("L2: the SDK validates before the handler runs", () => {
  for (const [args] of bad) {
    test(`${JSON.stringify(args)} never reaches the handler`, async () => {
      seen.length = 0;
      await mcp.callTool({ name: "ask", arguments: args }).catch(() => {}); // how it fails is L3's question
      expect(seen).toEqual([]);
    });
  }

  test("a valid call reaches the handler once, with the parsed input (control)", async () => {
    seen.length = 0;
    const r = await mcp.callTool({ name: "ask", arguments: { question: "q", chart: "bar" } });
    expect(r.isError).toBeFalsy();
    expect(seen).toEqual([{ question: "q", chart: "bar" }]);
  });
});

describe("L3: a bad call is a tool result with isError, naming the field", () => {
  for (const [args, field] of bad) {
    test(`${JSON.stringify(args)} → isError, names ${field}`, async () => {
      // callTool resolves: a JSON-RPC error would reject it, and a crash would close the connection.
      const r = await mcp.callTool({ name: "ask", arguments: args });
      expect(r.isError).toBe(true);
      expect(textOf(r)).toStartWith("Input validation error: Invalid arguments for tool ask: ");
      expect(textOf(r)).toMatch(new RegExp(`\\b${field}: `));
    });
  }

  test("the connection still answers after the bad calls", async () => {
    const r = await mcp.callTool({ name: "ask", arguments: { question: "q" } });
    expect(r.isError).toBeFalsy();
  });
});
