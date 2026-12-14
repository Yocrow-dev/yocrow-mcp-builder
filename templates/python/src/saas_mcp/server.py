import os

from mcp.server.mcpserver import MCPServer, RequestStateSecurity

from .auth import auth_options
from .tools import register_tools

# Instances behind one URL need the same key, or a confirmation asked by one fails on another.
state_key = os.environ.get("REQUEST_STATE_KEY")
server = MCPServer(
    "saas-mcp-server",
    version="0.1.0",
    request_state_security=RequestStateSecurity(keys=[state_key]) if state_key else None,
    **auth_options(),
)
register_tools(server)


def main() -> None:
    if os.environ.get("MCP_TRANSPORT") == "http":
        server.run("streamable-http", host="127.0.0.1", port=int(os.environ.get("PORT", "8000")), stateless_http=True)
    else:
        server.run()


if __name__ == "__main__":
    main()
