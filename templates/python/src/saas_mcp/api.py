import os
from typing import Any

import httpx2
from mcp.server.mcpserver.exceptions import ToolError

BASE_URL = os.environ.get("SAAS_API_URL", "")
API_KEY = os.environ.get("SAAS_API_KEY", "")


class ApiError(ToolError):
    """Raised for upstream failures. The message is returned to the agent."""


async def api(method: str, path: str, *, params: dict[str, Any] | None = None, body: Any = None) -> Any:
    if not BASE_URL or not API_KEY:
        raise ApiError("Set SAAS_API_URL and SAAS_API_KEY.")
    async with httpx2.AsyncClient(base_url=BASE_URL, timeout=15) as client:
        response = await client.request(
            method, path, params=params, json=body, headers={"Authorization": f"Bearer {API_KEY}"}
        )
    if response.is_error:
        # The upstream message is what lets the agent correct its next call.
        raise ApiError(f"{response.status_code} {response.reason_phrase}: {response.text[:500]}")
    return None if response.status_code == 204 else response.json()
