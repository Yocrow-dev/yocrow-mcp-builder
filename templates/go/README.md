# Go template

Requires Go 1.25 or later.

```sh
go build -o saas-mcp-server .
./saas-mcp-server                        # stdio
MCP_TRANSPORT=http ./saas-mcp-server     # Streamable HTTP on 127.0.0.1:8080/mcp
```

Tools live in `tools.go`. The API client is `api.go`.
