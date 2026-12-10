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
