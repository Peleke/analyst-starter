import { AskOutput, type AskInput, type Caller } from "./contract.ts";
import type { AskHandler } from "./ask.ts";
import { workspaceFor } from "./caller.ts";
import fixture from "../../../fixtures/mrr-by-tier.json" with { type: "json" };

const recorded = AskOutput.parse(fixture.response);

/**
 * Stub handler: returns the recorded fixture for any question, in any workspace
 * the caller holds. A workspace the caller doesn't hold is refused (`forbidden`).
 * Otherwise it only reacts to `chart`. The data and agent loop replace it later.
 */
export const stubHandler: AskHandler = {
  name: "stub (replays fixtures/mrr-by-tier.json)",
  async ask(input: AskInput, caller: Caller) {
    workspaceFor(input, caller);
    const { chartSpec: _ignored, ...base } = recorded;
    if (input.chart === "bar" || input.chart === "line") {
      return { ...base, chartSpec: { type: input.chart, ...fixture.chartAxes } };
    }
    return base;
  },
};
