# Python template

Requires Python 3.11 or later.

```sh
python -m venv .venv && . .venv/bin/activate
pip install -e .
saas-mcp-server                          # stdio
MCP_TRANSPORT=http saas-mcp-server       # Streamable HTTP on 127.0.0.1:8000/mcp
```

Tools live in `src/saas_mcp/tools.py`. The API client is `src/saas_mcp/api.py`.
