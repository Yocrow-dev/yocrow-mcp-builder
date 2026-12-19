# Python template

Requires Python 3.11 or later.

```sh
python -m venv .venv && . .venv/bin/activate
pip install -e .
saas-mcp-server                          # stdio
MCP_TRANSPORT=http saas-mcp-server       # Streamable HTTP on 127.0.0.1:8000/mcp
OAUTH_ISSUER=... OAUTH_JWKS_URL=... MCP_RESOURCE_URL=... MCP_TRANSPORT=http saas-mcp-server   # with OAuth
```

Tools live in `src/saas_mcp/tools.py`, OAuth in `src/saas_mcp/auth.py` and the API client in `src/saas_mcp/api.py`.

OAuth also needs `OAUTH_TOKEN_URL`, `OAUTH_CLIENT_ID`, `OAUTH_CLIENT_SECRET` and `SAAS_API_AUDIENCE`, see `reference/auth.md`. `RATE_LIMIT_PER_MINUTE` sets the per-user limit, default 60. `REQUIRE_ELICITATION=true` turns deleting off on clients that cannot ask the user to confirm. `CONFIRM_TICKED=false` makes the user tick the delete box. `CONFIRM_DELETES=approval` skips the question and relies on the app's approval prompt. `REQUEST_STATE_KEY` is needed when several instances serve one URL, see `reference/transports.md`.
