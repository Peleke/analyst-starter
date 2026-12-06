import type { ContractError } from "./contract.ts";

/** Standard Schema issue shape: Zod issues and openapi-ts-router issues both fit it. */
export interface SchemaIssue {
  readonly message: string;
  readonly path?: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }> | undefined;
}

function pathString(path: SchemaIssue["path"]): string {
  if (!path) return "";
  return path.map((p) => String(typeof p === "object" && p !== null ? p.key : p)).join(".");
}

export function invalidInput(issues: ReadonlyArray<SchemaIssue>): ContractError {
  return {
    error: {
      code: "invalid_input",
      message: "Input does not match the contract.",
      issues: issues.map((i) => ({ path: pathString(i.path), message: i.message })),
    },
  };
}

export function internalError(message: string): ContractError {
  return { error: { code: "internal_error", message, issues: [] } };
}
