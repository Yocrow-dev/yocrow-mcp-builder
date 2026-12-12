# Authentication

Pick one model. The templates implement both. Never write OAuth flows, token parsing or signature checks by hand: use the SDK helpers and JWT libraries the templates already use.

## API key

Use it when the product only issues API keys, or for a server that runs on the user's computer.

- The templates read the key from `SAAS_API_KEY` and send `Authorization: Bearer <key>`. Change the header if the API expects another one.
- Tell the user to create a key with the least access the tasks need.

## OAuth 2.1, for hosted servers

The MCP server is an OAuth resource server. The product's existing authorization server issues the tokens. The MCP server only verifies them, then calls the API with the same token on the user's behalf.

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

The templates then:

1. Serve Protected Resource Metadata at `/.well-known/oauth-protected-resource/mcp`.
2. Answer a missing or invalid token with `401` and a `WWW-Authenticate` header pointing to that metadata.
3. Check each token's signature, issuer, audience and expiry, then each tool's scope.
4. Pass the verified token to the API client, so each user acts with their own access.

| Language | Where | SDK helpers used |
| --- | --- | --- |
| TypeScript | `src/auth.ts`, `src/scopes.ts` | `verifyBearerToken`, `bearerAuthChallengeResponse`, `buildOAuthProtectedResourceMetadata`, `requireScopes` |
| Python | `src/saas_mcp/auth.py`, `src/saas_mcp/scopes.py` | `AuthSettings` and a `token_verifier` passed to `MCPServer`, `get_access_token` |
| Go | `auth.go`, `scopes.go` | `auth.RequireBearerToken`, `auth.ProtectedResourceMetadataHandler` |

If the product issues opaque tokens instead of JWTs, replace only the verify function with a call to its token introspection endpoint. A failed check must stay an invalid-token result, or clients get a `500` instead of a `401`: raise `OAuthError(OAuthErrorCode.InvalidToken)` in TypeScript, return `None` in Python, wrap `auth.ErrInvalidToken` in Go.

## Checklist

The server is not done until all of these hold:

- [ ] No credential in code, logs, errors or tool results.
- [ ] Secrets come from environment variables or a secret manager.
- [ ] Hosted servers use HTTPS only.
- [ ] OAuth tokens are checked for issuer, audience and expiry on every request.
- [ ] Scopes or key permissions grant only what the tools need.
- [ ] Write tools cannot act on resources outside the caller's account.
