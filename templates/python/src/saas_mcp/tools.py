import os
from typing import Annotated, Literal, TypeVar
from urllib.parse import quote

from mcp.server.mcpserver import AcceptedElicitation, Context, Elicit, ElicitationResult, MCPServer, Resolve
from mcp.server.mcpserver.exceptions import ToolError
from mcp.types import ToolAnnotations
from pydantic import BaseModel, Field

from .api import api
from .errors import ApiError
from .scopes import require


MAX_RESULT = 10_000
# Refuses full access actions on clients that cannot ask the user.
REQUIRE_ELICITATION = os.environ.get("REQUIRE_ELICITATION") == "true"
# "approval" skips the question and relies on the app's own approval prompt.
ASK_USER = os.environ.get("CONFIRM_DELETES") != "approval"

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
    reason: Literal["declined", "cancelled"] | None = None


# Ticked by default, so the user confirms with one click. CONFIRM_TICKED=false makes the user tick it.
class Confirmation(BaseModel):
    confirm: bool = Field(default=os.environ.get("CONFIRM_TICKED") != "false", title="Delete permanently")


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
    if ASK_USER and elicitation is not None and (elicitation.form is not None or elicitation.url is None):
        return Elicit(f"Delete item {id}? This cannot be undone.", Confirmation)
    if REQUIRE_ELICITATION:
        raise ToolError("This client cannot ask the user to confirm, so deleting is turned off.")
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
        if not isinstance(answer, AcceptedElicitation):
            return Deletion(id=id, deleted=False, reason="cancelled" if answer.action == "cancel" else "declined")
        if not answer.data.confirm:
            return Deletion(id=id, deleted=False, reason="declined")
        await api("DELETE", f"items/{quote(id, safe='')}")
        return Deletion(id=id, deleted=True)
