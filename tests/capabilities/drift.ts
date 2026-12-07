// Shared by the per-surface capability tests in this folder. Each surface's
// test enumerates what the running object exposes (not a list kept by hand)
// and fails if it exposes a capability the contract doesn't define, or drops one.
import { capabilityNames } from "@analyst/core";

/** Names a surface exposes that the contract lacks, and contract names it lacks. */
export function drift(exposed: Iterable<string>, contract: Iterable<string>) {
  const e = new Set(exposed);
  const c = new Set(contract);
  return { extra: [...e].filter((x) => !c.has(x)).sort(), missing: [...c].filter((x) => !e.has(x)).sort() };
}

export const contract = capabilityNames as string[];
export const none = { extra: [], missing: [] };
