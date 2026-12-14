# Transports

The templates target MCP specification 2026-07-28, where the protocol is stateless. Each request carries everything the server needs, so no session state is kept.

| Transport | Use when | Template setting |
| --- | --- | --- |
| stdio | The server runs on the user's computer, started by their editor or the Yocrow Companion | default |
| Streamable HTTP | The server is hosted for many users | `MCP_TRANSPORT=http`, optional `PORT` |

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

## Streamable HTTP

- Serve one endpoint, `/mcp`.
- The templates listen on `127.0.0.1` for local testing. In production, bind to the address your platform requires and put the server behind HTTPS.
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
