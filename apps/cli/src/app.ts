import {
  buildApplication,
  buildCommand,
  buildRouteMap,
  type Command,
  type CommandContext,
  type StricliProcess,
} from "@stricli/core";
import { devCaller, runAsk, stubHandler, type AskHandler, type Caller, type CapabilityName } from "@analyst/core";

export interface AnalystContext extends CommandContext {
  readonly process: StricliProcess;
  readonly handler?: AskHandler;
  /** Who is asking. The CLI has no sign-in yet, so it runs as the local dev caller. */
  readonly caller?: Caller;
}

interface AskFlags {
  readonly workspace?: string;
  readonly chart?: string;
}

/**
 * `analyst ask "<question>" [--workspace W] [--chart bar|line|none]`
 * Flags are passed through as strings; the contract in core validates them,
 * so a bad --chart is rejected with the same payload as on MCP and HTTP.
 */
export const askCommand = buildCommand({
  async func(this: AnalystContext, flags: AskFlags, question: string) {
    const input = { question, workspace: flags.workspace, chart: flags.chart };
    const result = await runAsk(input, this.caller ?? devCaller, this.handler ?? stubHandler);
    if (result.ok) {
      this.process.stdout.write(JSON.stringify(result.output, null, 2) + "\n");
    } else {
      this.process.stderr.write(JSON.stringify(result.error, null, 2) + "\n");
      this.process.exitCode = 1;
    }
  },
  parameters: {
    positional: {
      kind: "tuple",
      parameters: [{ brief: "The question, in plain language", parse: String, placeholder: "question" }],
    },
    flags: {
      workspace: { kind: "parsed", parse: String, brief: "Workspace (tenant) to answer from", optional: true },
      chart: { kind: "parsed", parse: String, brief: "Chart spec to return: bar | line | none", optional: true },
    },
  },
  docs: { brief: "Answer a question about the data, with the SQL, rows and freshness behind it" },
});

/** One route per contract capability; `satisfies` fails the build if the two drift. */
export const routes = { ask: askCommand } satisfies Record<CapabilityName, Command<AnalystContext>>;

export const app = buildApplication(
  buildRouteMap({ routes, docs: { brief: "analyst-starter: one contract, three surfaces" } }),
  { name: "analyst" },
);
