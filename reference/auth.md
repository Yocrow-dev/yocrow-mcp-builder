# Authentication

Pick one model. The templates implement both. Never write OAuth flows, token parsing or signature checks by hand: use the SDK helpers and JWT libraries the templates already use.

## API key

Use it when the product only issues API keys, or for a server that runs on the user's computer.

- The templates read the key from `SAAS_API_KEY` and send `Authorization: Bearer <key>`. Rename the variable and change the header to match the product.
- Tell the user to create a key with the least access the tasks need.

## OAuth 2.1, for hosted servers

The MCP server is an OAuth resource server. The product's existing authorization server issues the tokens and the MCP server verifies them. It never sends that token to the API: the MCP spec forbids token passthrough. It exchanges it for a token issued for the API instead.

### Scopes

Each access level from `tool-design.md` has one scope. Rename `saas` to the product's name in the `scopes` file of the template.

| Level | Scope | Grant for this level |
| --- | --- | --- |
| Read | `saas:read` | `saas:read` |
| Write | `saas:write` | `saas:read saas:write` |
| Full access | `saas:admin` | all three |

Every tool requires its own level's scope. A call without it is refused: TypeScript answers `403 insufficient_scope` so the client can ask the user for more access, and Python and Go return a tool error naming the missing scope. Calls with an API key are not scope-checked, because the key's own permissions apply.

Register the three scopes, with the descriptions from `SCOPES.md`, in the authorization server. Hosted providers such as Clerk, Auth0 and WorkOS show those descriptions on their consent screen, so no consent page is built here.

### Settings

Turn it on by setting these with `MCP_TRANSPORT=http`:

| Variable | Value |
| --- | --- |
| `OAUTH_ISSUER` | The authorization server's issuer URL, exactly as in its tokens |
| `OAUTH_JWKS_URL` | The URL of its signing keys (JWKS) |
| `MCP_RESOURCE_URL` | This server's public URL, ending in `/mcp`. Tokens must carry it as their audience. |
| `OAUTH_TOKEN_URL` | The authorization server's token endpoint, used for the token exchange |
| `OAUTH_CLIENT_ID`, `OAUTH_CLIENT_SECRET` | This MCP server's own client credentials at the authorization server |
| `SAAS_API_AUDIENCE` | The audience of the API, requested in the token exchange |

The server refuses to start in OAuth mode until all of these are set.

The templates then:

1. Serve Protected Resource Metadata at `/.well-known/oauth-protected-resource/mcp`.
2. Answer a missing or invalid token with `401` and a `WWW-Authenticate` header pointing to that metadata.
3. Check each token's signature, issuer, audience and expiry, then each tool's scope.
4. Exchange the verified token for an API token with OAuth 2.0 Token Exchange (RFC 8693), cache it until it expires, and call the API with it. Each user still acts with their own access.

The authorization server must support RFC 8693 token exchange. Keycloak does, and `scripts/test-oauth.mjs` tests all three templates against it. Check your provider's documentation before relying on it.

If the MCP server runs inside the product, replace the `credential` function in the `upstream` file with a call to the product's service layer, passing the verified user ID. Do not forward the MCP token instead.

| Language | Where | SDK helpers used |
| --- | --- | --- |
| TypeScript | `src/auth.ts`, `src/scopes.ts`, `src/upstream.ts` | `verifyBearerToken`, `bearerAuthChallengeResponse`, `buildOAuthProtectedResourceMetadata`, `requireScopes` |
| Python | `src/saas_mcp/auth.py`, `src/saas_mcp/scopes.py`, `src/saas_mcp/upstream.py` | `AuthSettings` and a `token_verifier` passed to `MCPServer`, `get_access_token` |
| Go | `auth.go`, `scopes.go`, `upstream.go` | `auth.RequireBearerToken`, `auth.ProtectedResourceMetadataHandler` |

If the product issues opaque tokens instead of JWTs, replace only the verify function with a call to its token introspection endpoint. A failed check must stay an invalid-token result, or clients get a `500` instead of a `401`: raise `OAuthError(OAuthErrorCode.InvalidToken)` in TypeScript, return `None` in Python, wrap `auth.ErrInvalidToken` in Go.

## Third-party accounts: URL elicitation

Use this only when a tool needs an account the MCP sign-in does not cover, such as the user's account at another service, and token exchange is not possible. The templates do not implement it, because it needs per-user storage and a web page.

- Return a URL elicitation that opens a page on this server, such as `https://mcp.example.com/connect`. The page checks the user's own sign-in, then starts the other service's OAuth flow.
- The page must confirm that the person who opens it is the user who triggered it, for example by comparing the signed-in `sub` with the one bound to the request. Otherwise a shared link lets one user take over another's account.
- Store the other service's tokens on the server, keyed by the verified user. Never return them to the client or put them in the URL.
- Never ask for passwords, API keys or payment details in a form elicitation. Form answers pass through the client and can reach the model.
- On the retried call, check whether the account is connected. If not, ask again.

## Checklist

The server is not done until all of these hold:

- [ ] No credential in code, logs, errors or tool results.
- [ ] Secrets come from environment variables or a secret manager.
- [ ] Hosted servers use HTTPS only.
- [ ] OAuth tokens are checked for issuer, audience and expiry on every request.
- [ ] The MCP token is never sent to the API.
- [ ] Scopes or key permissions grant only what the tools need.
- [ ] Write tools cannot act on resources outside the caller's account.
