// Positive control for tests/boundaries.test.ts: a file that does reach the credentials
// package, so the walker is shown to flag it. Not imported by anything.
import { credentialForRefresh } from "../../packages/credentials/src/index.ts";

export const probe = credentialForRefresh;
