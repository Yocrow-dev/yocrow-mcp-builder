import json
from typing import Annotated, Any

from mcp.server.mcpserver import MCPServer
from mcp.types import ToolAnnotations
from pydantic import Field

from .api import api
from .errors import ApiError
from .scopes import require


MAX_RESULT = 10_000


def capped(value: dict[str, Any]) -> dict[str, Any]:
    size = len(json.dumps(value))
    if size > MAX_RESULT:
        raise ApiError(f"The result is {size} characters, over the {MAX_RESULT} limit. Narrow the query or lower limit.")
    return value


def compact(item: dict[str, Any]) -> dict[str, Any]:
    # Only the fields an agent needs to decide its next step.
    return {key: item.get(key) for key in ("id", "name", "status", "url", "updated_at")}


def register_tools(server: MCPServer) -> None:
    @server.tool(
        description="Search items by text. Returns up to `limit` matches, newest first.",
        annotations=ToolAnnotations(read_only_hint=True, open_world_hint=True),
    )
    async def search_items(
        query: Annotated[str, Field(min_length=1, max_length=200, description="Words to match in the name or body")],
        limit: Annotated[int, Field(ge=1, le=50)] = 10,
        cursor: Annotated[str | None, Field(max_length=500, description="next_cursor from the previous page")] = None,
    ) -> dict[str, Any]:
        require("read")
        params = {"q": query, "limit": limit} | ({"cursor": cursor} if cursor else {})
        page = await api("GET", "items", params=params)
        return capped({"items": [compact(item) for item in page["data"]], "next_cursor": page.get("next_cursor")})

    @server.tool(
        description="Create an item. Returns the new item.",
        annotations=ToolAnnotations(
            read_only_hint=False, destructive_hint=False, idempotent_hint=False, open_world_hint=True
        ),
    )
    async def create_item(
        name: Annotated[str, Field(min_length=1, max_length=200)],
        body: Annotated[str | None, Field(max_length=10_000)] = None,
    ) -> dict[str, Any]:
        require("write")
        return capped(compact(await api("POST", "items", body={"name": name, "body": body})))
