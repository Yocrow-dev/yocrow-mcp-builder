import os

from mcp.server.mcpserver import MCPServer

from .auth import auth_options
from .tools import register_tools

server = MCPServer("saas-mcp-server", version="0.1.0", **auth_options())
register_tools(server)


def main() -> None:
    if os.environ.get("MCP_TRANSPORT") == "http":
        server.run("streamable-http", host="127.0.0.1", port=int(os.environ.get("PORT", "8000")), stateless_http=True)
    else:
        server.run()


if __name__ == "__main__":
    main()
