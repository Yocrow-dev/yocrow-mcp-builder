from mcp.server.auth.middleware.auth_context import get_access_token
from mcp.server.mcpserver.exceptions import ToolError

# One OAuth scope per access level. A user granted full access holds all three.
SCOPES = {"read": "saas:read", "write": "saas:write", "full": "saas:admin"}


def require(level: str) -> None:
    """Refuses the call when an OAuth token lacks the level's scope. API key calls pass."""
    token = get_access_token()
    scope = SCOPES[level]
    if token is not None and scope not in token.scopes:
        raise ToolError(f"This action needs the {scope} scope. Reconnect and grant it.")
