import re

from mcp.server.mcpserver.exceptions import ToolError


class ApiError(ToolError):
    """Raised for upstream failures. The message is returned to the agent."""


_LABELLED = re.compile(r"(bearer|basic|token|key|secret|password)([\"':=\s]+)[^\s\"',}]+", re.IGNORECASE)
_LONG = re.compile(r"[A-Za-z0-9_\-.]{40,}")


def redact(text: str) -> str:
    """Strips anything shaped like a credential before text reaches the agent or a log."""
    return _LONG.sub("[redacted]", _LABELLED.sub(r"\1\2[redacted]", text))
