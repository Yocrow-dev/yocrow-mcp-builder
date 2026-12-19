# Transports

The templates target MCP specification 2026-07-28, where the protocol is stateless. Each request carries everything the server needs, so no session state is kept.

| Transport | Use when | Template setting |
| --- | --- | --- |
| Streamable HTTP | A SaaS serves its users. This is the usual case. | `MCP_TRANSPORT=http`, optional `PORT` |
| stdio | The server runs on the user's computer, started by their editor or the Yocrow Companion | default |

## Hosted: embedded or separate

Ask the user which one fits.

| Option | Choose it when | How |
| --- | --- | --- |
| Embedded in the API | The API's code and data are easy to reach, and one deployment is simpler | Mount the template's handler on the existing web server, then call the product's service layer instead of the HTTP API. See `auth.md`. |
| Separate service | The API is in another language, owned by another team, or must stay unchanged | Deploy the template as it is. It calls the API over HTTP with an exchanged token. |

Mounting the handler in an existing server:

| Language | Handler | Mount it in |
| --- | --- | --- |
| TypeScript | `createMcpHandler(build)` returns a fetch handler | Express, Fastify or Hono, converting the request with `toWebRequest` from `@modelcontextprotocol/node` |
| Python | `server.streamable_http_app()` returns an ASGI app | FastAPI or Starlette with `app.mount(...)` |
| Go | `mcp.NewStreamableHTTPHandler(...)` returns an `http.Handler` | the existing `http.ServeMux` or router |

## Streamable HTTP

- Serve one endpoint. Use the project's path convention, such as `/mcp` or `/v2/mcp`, and match `MCP_RESOURCE_URL` to it.
- The templates listen on `127.0.0.1` for local testing. In production, bind to the address the platform requires and serve over HTTPS.
- Turn on OAuth from `auth.md` before exposing it.
- Keep no per-user state in memory. Store anything that must persist in the product's own backend.
- Python only: when several instances serve one URL, set `REQUEST_STATE_KEY` to the same secret on each, so a user's confirmation works on any instance. Generate one with `python -c "import secrets; print(secrets.token_hex(32))"`.

Editor config:

```json
{
  "mcpServers": {
    "my-saas": { "url": "https://mcp.example.com/mcp" }
  }
}
```

## stdio

- Write logs to standard error only. Standard output carries protocol messages.
- Read credentials from environment variables set in the editor's MCP config.

Editor config:

```json
{
  "mcpServers": {
    "my-saas": {
      "command": "<command that starts the server>",
      "env": { "SAAS_API_URL": "https://api.example.com/v1/", "SAAS_API_KEY": "<key>" }
    }
  }
}
```

## MCP Registry

`templates/server.json` lists a hosted server in the official [MCP Registry](https://registry.modelcontextprotocol.io), where clients and directories find it.

- `name` is reverse DNS of a domain the user owns, such as `com.example/saas`, or `io.github.<user>/<name>`. The registry checks ownership at login.
- `description` is at most 100 characters.
- `remotes[0].url` is the public URL of the endpoint.
- Validate with `mcp-publisher validate`. To publish, log in with `mcp-publisher login github` for an `io.github.` name, or `mcp-publisher login dns` for a domain name after adding the DNS record from the [authentication guide](https://github.com/modelcontextprotocol/registry/blob/main/docs/modelcontextprotocol-io/authentication.mdx). Then run `mcp-publisher publish`.
- Install the CLI with `brew install mcp-publisher` or from the [registry releases](https://github.com/modelcontextprotocol/registry/releases).
