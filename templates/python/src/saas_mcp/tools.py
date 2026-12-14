from typing import Annotated, TypeVar
from urllib.parse import quote

from mcp.server.mcpserver import AcceptedElicitation, Context, Elicit, ElicitationResult, MCPServer, Resolve
from mcp.server.mcpserver.exceptions import ToolError
from mcp.types import ToolAnnotations
from pydantic import BaseModel, Field

from .api import api
from .errors import ApiError
from .scopes import require


MAX_RESULT = 10_000

# IDs go into URL paths, so they may not contain "/" or ".".
ItemId = Annotated[str, Field(pattern=r"^[A-Za-z0-9_-]{1,100}$", description="The item's id")]


# Only the fields an agent needs to decide its next step. Validation drops every other field.
class Item(BaseModel):
    id: str
    name: str
    status: str
    url: str
    updated_at: str


class ItemPage(BaseModel):
    items: list[Item]
    next_cursor: str | None


class Deletion(BaseModel):
    id: str
    deleted: bool


class Confirmation(BaseModel):
    confirm: bool = Field(title="Delete permanently")


Result = TypeVar("Result", bound=BaseModel)


def capped(value: Result) -> Result:
    size = len(value.model_dump_json())
    if size > MAX_RESULT:
        raise ApiError(f"The result is {size} characters, over the {MAX_RESULT} limit. Narrow the query or lower limit.")
    return value


def ask_to_delete(id: str, confirm: bool, ctx: Context) -> Elicit[Confirmation] | Confirmation:
    """Checks the scope, then asks the user through a form when the client can show one.

    A form reaches the user directly, so the model cannot confirm on their behalf.
    """
    require("full")
    elicitation = ctx.client_capabilities.elicitation if ctx.client_capabilities else None
    if elicitation is not None and (elicitation.form is not None or elicitation.url is None):
        return Elicit(f"Delete item {id}? This cannot be undone.", Confirmation)
    if not confirm:
        raise ToolError("Ask the user to confirm, then call again with confirm: true.")
    return Confirmation(confirm=True)


def register_tools(server: MCPServer) -> None:
    @server.tool(
        description="Search items by text. Returns up to `limit` matches, newest first.",
        annotations=ToolAnnotations(read_only_hint=True, open_world_hint=True),
    )
    async def search_items(
        query: Annotated[str, Field(min_length=1, max_length=200, description="Words to match in the name or body")],
        limit: Annotated[int, Field(ge=1, le=50)] = 10,
        cursor: Annotated[str | None, Field(max_length=500, description="next_cursor from the previous page")] = None,
    ) -> ItemPage:
        require("read")
        params = {"q": query, "limit": limit} | ({"cursor": cursor} if cursor else {})
        page = await api("GET", "items", params=params)
        return capped(ItemPage(items=page["data"], next_cursor=page.get("next_cursor")))

    @server.tool(
        description="Create an item. Returns the new item.",
        annotations=ToolAnnotations(
            read_only_hint=False, destructive_hint=False, idempotent_hint=False, open_world_hint=True
        ),
    )
    async def create_item(
        name: Annotated[str, Field(min_length=1, max_length=200)],
        body: Annotated[str | None, Field(max_length=10_000)] = None,
    ) -> Item:
        require("write")
        return capped(Item.model_validate(await api("POST", "items", body={"name": name, "body": body})))

    @server.tool(
        description="Delete an item permanently. The user confirms first.",
        annotations=ToolAnnotations(
            read_only_hint=False, destructive_hint=True, idempotent_hint=True, open_world_hint=True
        ),
    )
    async def delete_item(
        id: ItemId,
        answer: Annotated[ElicitationResult[Confirmation], Resolve(ask_to_delete)],
        confirm: Annotated[bool, Field(description="Set to true only after the user agrees")] = False,
    ) -> Deletion:
        if not (isinstance(answer, AcceptedElicitation) and answer.data.confirm):
            return Deletion(id=id, deleted=False)
        await api("DELETE", f"items/{quote(id, safe='')}")
        return Deletion(id=id, deleted=True)
