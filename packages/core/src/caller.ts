import type { AskInput, Caller } from "./contract.ts";
import { ContractRefusal, forbidden } from "./errors.ts";

/**
 * The local dev caller. The CLI and the HTTP API have no sign-in yet, and the
 * stdio MCP server has no transport auth (the MCP spec has stdio servers take
 * credentials from their environment), so all three run as this caller for now.
 * It holds one workspace, `demo`, the one the stub's fixture describes.
 */
export const devCaller: Caller = { id: "local-dev", workspaces: ["demo"] };

/**
 * The workspace a call answers from: the one it names, or the caller's first.
 * Throws a `forbidden` refusal if the caller doesn't hold it.
 */
export function workspaceFor(input: AskInput, caller: Caller): string {
  const workspace = input.workspace ?? caller.workspaces[0];
  if (workspace === undefined) {
    throw new ContractRefusal(forbidden(`Caller ${caller.id} holds no workspace.`));
  }
  if (!caller.workspaces.includes(workspace)) {
    throw new ContractRefusal(forbidden(`Caller ${caller.id} does not hold workspace ${workspace}.`));
  }
  return workspace;
}
