// CLI surface: the route map must name exactly the contract's capabilities, and
// `ask`'s parameters must be exactly the contract's input fields.
import { expect, test } from "bun:test";
import { AskInput } from "@analyst/core";
import { app as cliApp, askCommand } from "@analyst/cli";
import { contract, drift, none } from "./drift.ts";

test("CLI: commands", () => {
  const root = cliApp.root as { getAllEntries?: () => readonly { name: { original: string } }[] };
  const names = root.getAllEntries!().map((e) => e.name.original);
  expect(drift(names, contract)).toEqual(none);
});

test("CLI: `ask` parameters are exactly the contract's input fields", () => {
  const flags = Object.keys(askCommand.parameters.flags ?? {});
  expect(drift(["question", ...flags], Object.keys(AskInput.shape))).toEqual(none);
});
