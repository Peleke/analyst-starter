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

/**
 * The single entry point every surface calls. Validation lives here, so a bad
 * input is rejected with the same payload whichever surface it came through.
 */
export async function runAsk(
  raw: unknown,
  handler: AskHandler,
  onHop: (hop: Hop) => void = () => {},
): Promise<AskResult> {
  let t = performance.now();
  const hop = (name: string) => {
    const now = performance.now();
    onHop({ name, ms: now - t });
    t = now;
  };

  const parsed = AskInput.safeParse(raw);
  hop("validate input (contract)");
  if (!parsed.success) return { ok: false, error: invalidInput(parsed.error.issues) };

  let produced: unknown;
  try {
    produced = await handler.ask(parsed.data);
  } catch (err) {
    return { ok: false, error: internalError(err instanceof Error ? err.message : String(err)) };
  }
  hop(`handler: ${handler.name}`);

  const out = AskOutput.safeParse(produced);
  hop("validate output (contract)");
  if (!out.success) return { ok: false, error: internalError("Handler output does not match the contract.") };
  return { ok: true, output: out.data };
}
