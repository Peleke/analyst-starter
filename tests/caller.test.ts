// Every call runs as a caller, and is answered only from the caller's workspaces.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { ContractRefusal, devCaller, runAsk, stubHandler, workspaceFor, type ContractError } from "@analyst/core";
import { callJson, inProcessClient } from "@analyst/mcp";

const question = "What was MRR by tier last month?";
const userA = { id: "user-a", workspaces: ["workspace-a"] };

/** The contract error workspaceFor refuses with, or undefined if it returns a workspace. */
function refusal(run: () => string): ContractError | undefined {
  try {
    run();
    return undefined;
  } catch (err) {
    if (err instanceof ContractRefusal) return err.payload;
    throw err;
  }
}

describe("a caller's workspaces (core)", () => {
  test("a workspace the caller holds is the one answered from", () => {
    expect(workspaceFor({ question, workspace: "workspace-a" }, userA)).toBe("workspace-a");
  });

  test("no workspace named: the caller's first is used", () => {
    expect(workspaceFor({ question }, userA)).toBe("workspace-a");
  });

  test("a workspace the caller doesn't hold is refused with forbidden", () => {
    expect(refusal(() => workspaceFor({ question, workspace: "workspace-b" }, userA))).toEqual({
      error: {
        code: "forbidden",
        message: "Caller user-a does not hold workspace workspace-b.",
        issues: [{ path: "workspace", message: "Not one of the caller's workspaces." }],
      },
    });
  });

  test("a caller with no workspaces is refused", () => {
    expect(refusal(() => workspaceFor({ question }, { id: "nobody", workspaces: [] }))?.error.code).toBe("forbidden");
  });

  test("the local dev caller holds the demo workspace only", () => {
    expect(workspaceFor({ question }, devCaller)).toBe("demo");
    expect(refusal(() => workspaceFor({ question, workspace: "workspace-a" }, devCaller))?.error.code).toBe("forbidden");
  });
});

describe("runAsk answers as the caller (core)", () => {
  test("a workspace the caller doesn't hold comes back as the forbidden contract error", async () => {
    const r = await runAsk({ question, workspace: "workspace-b" }, userA, stubHandler);
    expect(r).toEqual({
      ok: false,
      error: {
        error: {
          code: "forbidden",
          message: "Caller user-a does not hold workspace workspace-b.",
          issues: [{ path: "workspace", message: "Not one of the caller's workspaces." }],
        },
      },
    });
  });
});

describe("the MCP server answers as the caller its transport gives it", () => {
  let asA: Awaited<ReturnType<typeof inProcessClient>>;
  beforeAll(async () => {
    asA = await inProcessClient({ caller: userA });
  });
  afterAll(async () => {
    await asA.close();
  });

  test("user A asking about workspace A is answered", async () => {
    expect((await callJson(asA, "ask", { question, workspace: "workspace-a" })).ok).toBe(true);
  });

  test("user A asking about workspace B gets forbidden", async () => {
    const r = await callJson(asA, "ask", { question, workspace: "workspace-b" });
    expect([r.ok, (r.payload as ContractError).error.code]).toEqual([false, "forbidden"]);
  });
});
