import * as z from "zod/v4";

/**
 * The contract. Every surface (CLI, MCP, HTTP) is derived from this file.
 * Add a capability here and each surface must expose it; expose something
 * that isn't here and that surface's file in `tests/capabilities/` fails.
 */

export const ChartKind = z.enum(["bar", "line", "none"]);

export const AskInput = z.object({
  question: z.string().min(1).describe("The question, in plain language."),
  workspace: z.string().min(1).optional().describe("Workspace (tenant) to answer from."),
  chart: ChartKind.optional().describe("Ask for a chart spec alongside the rows."),
});

export const ChartSpec = z.object({
  type: z.enum(["bar", "line"]),
  x: z.string().describe("Column for the x axis."),
  y: z.string().describe("Column for the y axis."),
  series: z.string().optional().describe("Column that splits the marks into one series per value (grouped bars, one line each)."),
});

export const AskOutput = z.object({
  answer: z.string().describe("One-paragraph answer."),
  sql: z.string().describe("The SQL that produced the rows."),
  datasetId: z.string().describe("The dataset the SQL ran against."),
  freshness: z.iso.datetime().describe("When the dataset was last loaded (ISO 8601)."),
  grain: z.string().describe("What one row means."),
  rows: z.array(z.record(z.string(), z.union([z.string(), z.number(), z.null()]))),
  chartSpec: ChartSpec.optional(),
});

export type AskInput = z.infer<typeof AskInput>;
export type AskOutput = z.infer<typeof AskOutput>;
export type ChartSpec = z.infer<typeof ChartSpec>;

/** The capability list. Surfaces enumerate this; they never add to it. */
export const capabilities = {
  ask: {
    description: "Answer a question about the data, with the SQL, rows and freshness behind it.",
    input: AskInput,
    output: AskOutput,
  },
} as const;

export type CapabilityName = keyof typeof capabilities;
export const capabilityNames = Object.keys(capabilities) as CapabilityName[];

/**
 * Who is asking. Every call runs as a caller, never as a service account:
 * the handler answers only from the caller's workspaces. Surfaces build the
 * caller (MCP from the request's auth); it is not part of the tool's input.
 */
export const Caller = z.object({
  id: z.string().min(1),
  workspaces: z.array(z.string().min(1)),
});
export type Caller = z.infer<typeof Caller>;

/** One error shape for every surface. */
export const ContractError = z.object({
  error: z.object({
    code: z.enum(["invalid_input", "forbidden", "internal_error"]),
    message: z.string(),
    issues: z.array(z.object({ path: z.string(), message: z.string() })),
  }),
});
export type ContractError = z.infer<typeof ContractError>;
