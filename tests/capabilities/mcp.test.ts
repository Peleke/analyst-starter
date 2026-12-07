// L1 One contract: the tool's schema is the contract's Zod schema; nothing else defines it.
// tools/list must name exactly the contract's capabilities, and the schemas it lists must be
// the JSON Schema of the contract's Zod schemas, as Zod itself emits them.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { AskInput, AskOutput, canonicalJson } from "@analyst/core";
import { inProcessClient } from "@analyst/mcp";
import { contract, drift, none } from "./drift.ts";

let mcp: Awaited<ReturnType<typeof inProcessClient>>;
beforeAll(async () => {
  mcp = await inProcessClient();
});
afterAll(async () => {
  await mcp.close();
});

const target = "draft-2020-12";

test("MCP: tools/list names exactly the contract's capabilities", async () => {
  const { tools } = await mcp.listTools();
  expect(drift(tools.map((t) => t.name), contract)).toEqual(none);
});

test("MCP: the listed inputSchema is the JSON Schema of the contract's AskInput", async () => {
  const [ask] = (await mcp.listTools()).tools;
  expect(canonicalJson(ask!.inputSchema)).toBe(canonicalJson(AskInput.toJSONSchema({ io: "input", target })));
});

test("MCP: the listed outputSchema is the JSON Schema of the contract's AskOutput", async () => {
  const [ask] = (await mcp.listTools()).tools;
  expect(canonicalJson(ask!.outputSchema)).toBe(canonicalJson(AskOutput.toJSONSchema({ io: "output", target })));
});
