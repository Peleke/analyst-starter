import { AskOutput, type AskInput } from "./contract.ts";
import type { AskHandler } from "./ask.ts";
import fixture from "../../../fixtures/mrr-by-tier.json" with { type: "json" };

const recorded = AskOutput.parse(fixture.response);

/**
 * Stub handler: returns the recorded fixture for any question and workspace.
 * It only reacts to `chart`. The data and agent loop replace it in a later episode.
 */
export const stubHandler: AskHandler = {
  name: "stub (replays fixtures/mrr-by-tier.json)",
  async ask(input: AskInput) {
    const { chartSpec: _ignored, ...base } = recorded;
    if (input.chart === "bar" || input.chart === "line") {
      return { ...base, chartSpec: { type: input.chart, ...fixture.chartAxes } };
    }
    return base;
  },
};
