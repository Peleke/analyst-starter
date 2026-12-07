import { expect, test } from "bun:test";
import { contract, drift } from "./drift.ts";

test("drift() flags an extra capability (self-check of the capability tests)", () => {
  expect(drift(["ask", "delete_everything"], contract)).toEqual({ extra: ["delete_everything"], missing: [] });
  expect(drift([], contract)).toEqual({ extra: [], missing: ["ask"] });
});
