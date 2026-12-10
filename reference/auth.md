# Authentication

Pick one model. Use only the SDK helpers named here and the product's own authorization server. Never write OAuth flows, token parsing or signature checks by hand.

## API key

Use it when the product only issues API keys, or for a server that runs on the user's computer.

- Read the key from an environment variable. The templates use `SAAS_API_KEY`.
- Send it the way the API expects, usually `Authorization: Bearer <key>`.
- Tell the user to create a key with the least access the tasks need.

## OAuth 2.1, for hosted servers

The MCP server is an OAuth resource server. The product's existing authorization server issues the tokens. The MCP server only verifies them.

1. Serve Protected Resource Metadata at `/.well-known/oauth-protected-resource`, naming the authorization server and the scopes.
2. Reject requests without a valid token with `401` and a `WWW-Authenticate` header that points to that metadata.
3. Verify each token's signature, expiry, issuer and audience. The audience must be this server's URL.
4. Call the product's API with the user's token, or exchange it for one. Never pass the client's token to a different service.

SDK helpers for steps 1 to 3:

| Language | Metadata | Token check |
| --- | --- | --- |
| TypeScript | `mcpAuthMetadataRouter` from `@modelcontextprotocol/express` | `requireBearerAuth` with a `verifyAccessToken` function |
| Python | `AuthSettings` from `mcp.server.auth.settings`, passed to `MCPServer(auth=...)` | `token_verifier` passed to `MCPServer` |
| Go | `auth.ProtectedResourceMetadataHandler` from `github.com/modelcontextprotocol/go-sdk/auth` | `auth.RequireBearerToken` with a `TokenVerifier` |

Implement the verifier with the product's JWT library or token introspection endpoint.

## Checklist

The server is not done until all of these hold:

- [ ] No credential in code, logs, errors or tool results.
- [ ] Secrets come from environment variables or a secret manager.
- [ ] Hosted servers use HTTPS only.
- [ ] OAuth tokens are checked for audience, issuer and expiry on every request.
- [ ] Scopes or key permissions grant only what the tools need.
- [ ] Write tools cannot act on resources outside the caller's account.
