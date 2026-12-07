import { McpServer } from "@modelcontextprotocol/server";
import { AskInput, AskOutput, answer, capabilities, devCaller, stubHandler, type AskHandler, type ContractError } from "@analyst/core";

export interface ServerOptions {
  /** What answers `ask`. Defaults to the stub. */
  handler?: AskHandler;
}

/** A refusal as tool-result data: the contract's error payload, marked isError. */
const refused = (error: ContractError) => ({
  content: [{ type: "text" as const, text: JSON.stringify(error) }],
  isError: true as const,
});

/**
 * The MCP server: one McpServer with one tool per contract capability.
 *
 * `inputSchema` is the contract's Zod schema, and it is the only schema the
 * tool has. From it the SDK derives the JSON Schema that tools/list shows,
 * validates every call's arguments before the handler runs (a bad call comes
 * back as an isError result naming the field), and types the handler's input.
 * `outputSchema` is the contract's output schema: the SDK lists it and checks
 * each result's structuredContent against it.
 *
 * Because the SDK has validated the input, the handler calls core's `answer`,
 * not `runAsk` (which validates again).
 *
 * For now every MCP call runs as the local dev caller; the next steps take the
 * caller from the transport.
 */
export function createServer({ handler = stubHandler }: ServerOptions = {}): McpServer {
  const server = new McpServer({ name: "analyst-starter", version: "0.0.0" });

  server.registerTool(
    "ask",
    { description: capabilities.ask.description, inputSchema: AskInput, outputSchema: AskOutput },
    async (input) => {
      const result = await answer(input, devCaller, handler);
      if (!result.ok) return refused(result.error);
      return { content: [{ type: "text", text: JSON.stringify(result.output) }], structuredContent: result.output };
    },
  );

  return server;
}
