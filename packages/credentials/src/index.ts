/**
 * Credentials for customer databases. Refresh workers only.
 *
 * Placeholder: there is no vault, no secret and no refresh worker in the
 * starter. The module exists so the boundary it marks can be tested: the
 * credentials that reach a customer's database live here, the refresh worker
 * decrypts one at the moment of a refresh, and the MCP server never imports
 * this package, directly or through anything it imports.
 * `tests/boundaries.test.ts` fails the build if `apps/mcp` can reach it.
 */

/** What a refresh worker asks for: the source to connect to, for one workspace. */
export interface SourceCredentialRequest {
  readonly workspace: string;
  readonly savedQueryId: string;
}

/** Always throws: the placeholder holds nothing to hand out. */
export async function credentialForRefresh(request: SourceCredentialRequest): Promise<never> {
  throw new Error(
    `No credential for ${request.workspace}/${request.savedQueryId}: the starter has no vault (refresh workers only).`,
  );
}
