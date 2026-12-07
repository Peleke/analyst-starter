import { AskInput, AskOutput, type ContractError } from "./contract.ts";
import { internalError, invalidInput } from "./errors.ts";

/** What answers a question. The stub replays a fixture; the real agent replaces it later. */
export interface AskHandler {
  readonly name: string;
  ask(input: AskInput): Promise<AskOutput>;
}

export type AskResult = { ok: true; output: AskOutput } | { ok: false; error: ContractError };

export interface Hop {
  readonly name: string;
  readonly ms: number;
}

/** A stopwatch that reports the time since its last lap as one named hop. */
function stopwatch(onHop: (hop: Hop) => void) {
  let t = performance.now();
  return (name: string) => {
    const now = performance.now();
    onHop({ name, ms: now - t });
    t = now;
  };
}

/**
 * Validates raw input against the contract, then answers it. A surface that
 * receives unvalidated input calls this. The MCP server calls `answer` instead:
 * the MCP SDK has already validated the input against the same schema
 * (`AskInput`) before its tool handler runs.
 */
export async function runAsk(raw: unknown, handler: AskHandler, onHop: (hop: Hop) => void = () => {}): Promise<AskResult> {
  const lap = stopwatch(onHop);
  const parsed = AskInput.safeParse(raw);
  lap("validate input (contract)");
  if (!parsed.success) return { ok: false, error: invalidInput(parsed.error.issues) };
  return answer(parsed.data, handler, onHop);
}

/** Answers input that is already valid: runs the handler and checks its output against the contract. */
export async function answer(input: AskInput, handler: AskHandler, onHop: (hop: Hop) => void = () => {}): Promise<AskResult> {
  const lap = stopwatch(onHop);
  let produced: unknown;
  try {
    produced = await handler.ask(input);
  } catch (err) {
    return { ok: false, error: internalError(err instanceof Error ? err.message : String(err)) };
  }
  lap(`handler: ${handler.name}`);

  const out = AskOutput.safeParse(produced);
  lap("validate output (contract)");
  if (!out.success) return { ok: false, error: internalError("Handler output does not match the contract.") };
  return { ok: true, output: out.data };
}
