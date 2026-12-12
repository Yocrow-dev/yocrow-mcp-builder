# Go template

Requires Go 1.25 or later.

```sh
go build -o saas-mcp-server .
./saas-mcp-server                        # stdio
MCP_TRANSPORT=http ./saas-mcp-server     # Streamable HTTP on 127.0.0.1:8080/mcp
OAUTH_ISSUER=... OAUTH_JWKS_URL=... MCP_RESOURCE_URL=... MCP_TRANSPORT=http ./saas-mcp-server   # with OAuth
```

Tools live in `tools.go`, OAuth in `auth.go` and the API client in `api.go`.

OAuth also needs `OAUTH_TOKEN_URL`, `OAUTH_CLIENT_ID`, `OAUTH_CLIENT_SECRET` and `SAAS_API_AUDIENCE`, see `reference/auth.md`. `RATE_LIMIT_PER_MINUTE` sets the per-user limit, default 60.
