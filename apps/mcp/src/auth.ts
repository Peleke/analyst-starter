import { OAuthError, OAuthErrorCode, requireBearerAuth, type AuthInfo } from "@modelcontextprotocol/server";
import { Caller } from "@analyst/core";

/**
 * Dev tokens: a static map from bearer token to caller. There is no OAuth
 * server in the starter. For a remote server the MCP spec bases sign-in on
 * OAuth 2.1; a deployment verifies the token there and builds the caller from
 * its claims, in place of this map. These tokens grant nothing outside the stub.
 */
export const devTokens: Readonly<Record<string, Caller>> = {
  "dev-token-a": { id: "user-a", workspaces: ["workspace-a"] },
  "dev-token-b": { id: "user-b", workspaces: ["workspace-b"] },
};

/** How long a verified dev token is reported as valid. The SDK refuses a token without an expiry. */
const DEV_TOKEN_TTL_S = 3600;

/** The SDK's AuthInfo for a verified caller; the caller rides in `extra`. */
export function authInfoFor(caller: Caller, token: string): AuthInfo {
  const expiresAt = Math.floor(Date.now() / 1000) + DEV_TOKEN_TTL_S;
  return { token, clientId: caller.id, scopes: [], expiresAt, extra: { caller } };
}

/** A bearer token's AuthInfo, or undefined if the token is unknown. */
export function verifyToken(token: string): AuthInfo | undefined {
  const caller = devTokens[token];
  return caller ? authInfoFor(caller, token) : undefined;
}

/**
 * The bearer check in front of the MCP handler: the SDK's `requireBearerAuth`
 * with the dev token map as its verifier. It resolves to the verified AuthInfo,
 * or to the 401 challenge Response for a missing or unknown token.
 */
export const bearerGate = requireBearerAuth({
  verifier: {
    async verifyAccessToken(token) {
      const info = verifyToken(token);
      if (!info) throw new OAuthError(OAuthErrorCode.InvalidToken, "Unknown or expired token.");
      return info;
    },
  },
});

/** The caller a request's AuthInfo carries, if any. */
export function callerFromAuth(authInfo: AuthInfo | undefined): Caller | undefined {
  const parsed = Caller.safeParse(authInfo?.extra?.caller);
  return parsed.success ? parsed.data : undefined;
}
