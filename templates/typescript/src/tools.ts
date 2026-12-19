import { acceptedContent, inputRequired, inputResponse, type McpServer, requireScopes } from "@modelcontextprotocol/server";
import { z } from "zod";
import { api, ApiError } from "./api.ts";
import { SCOPES } from "./scopes.ts";

const MAX_RESULT = 10_000;
// Refuses full access actions on clients that cannot ask the user.
const requireElicitation = process.env.REQUIRE_ELICITATION === "true";
// "approval" skips the question and relies on the app's own approval prompt.
const askUser = process.env.CONFIRM_DELETES !== "approval";

// Only the fields an agent needs to decide its next step.
const item = z.object({ id: z.string(), name: z.string(), status: z.string(), url: z.string(), updated_at: z.string() });
type Item = z.infer<typeof item>;
const compact = ({ id, name, status, url, updated_at }: Item): Item => ({ id, name, status, url, updated_at });

// IDs go into URL paths, so they may not contain "/" or ".".
const itemId = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/).describe("The item's id");
// Ticked by default, so the user confirms with one click. CONFIRM_TICKED=false makes the user tick it.
const ticked = process.env.CONFIRM_TICKED !== "false";
const confirmation = z.object({ confirm: z.boolean().default(ticked).meta({ title: "Delete permanently" }) });

// The SDK adds the same JSON as text for clients that read only text.
const result = <T extends Record<string, unknown>>(value: T) => {
  const size = JSON.stringify(value).length;
  if (size > MAX_RESULT) return failure(new ApiError(0, `The result is ${size} characters, over the ${MAX_RESULT} limit. Narrow the query or lower limit.`));
  return { structuredContent: value };
};
const failure = (error: unknown) => ({
  isError: true as const,
  content: [{ type: "text" as const, text: error instanceof ApiError ? error.message : "Request failed." }],
});

export function registerTools(server: McpServer): void {
  // A form elicitation reaches the user directly, so the model cannot confirm on their behalf.
  const canAskUser = () => {
    const elicitation = server.server.getClientCapabilities()?.elicitation;
    return askUser && elicitation !== undefined && (elicitation.form !== undefined || elicitation.url === undefined);
  };

  server.registerTool(
    "search_items",
    {
      description: "Search items by text. Returns up to `limit` matches, newest first.",
      inputSchema: z.object({
        query: z.string().min(1).max(200).describe("Words to match in the name or body"),
        limit: z.number().int().min(1).max(50).default(10),
        cursor: z.string().max(500).optional().describe("next_cursor from the previous page"),
      }),
      outputSchema: z.object({ items: z.array(item), next_cursor: z.string().nullable() }),
      annotations: { readOnlyHint: true, openWorldHint: true },
      scopeChallenge: requireScopes(SCOPES.read),
    },
    async ({ query, limit, cursor }, ctx) => {
      try {
        const params = new URLSearchParams({ q: query, limit: String(limit), ...(cursor ? { cursor } : {}) });
        const page = await api<{ data: Item[]; next_cursor?: string }>("GET", `items?${params}`, ctx.http?.authInfo);
        return result({ items: page.data.map(compact), next_cursor: page.next_cursor ?? null });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "create_item",
    {
      description: "Create an item. Returns the new item.",
      inputSchema: z.object({
        name: z.string().min(1).max(200),
        body: z.string().max(10_000).optional(),
      }),
      outputSchema: item,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      scopeChallenge: requireScopes(SCOPES.write),
    },
    async (input, ctx) => {
      try {
        return result(compact(await api<Item>("POST", "items", ctx.http?.authInfo, input)));
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "delete_item",
    {
      description: "Delete an item permanently. The user confirms first.",
      inputSchema: z.object({
        id: itemId,
        confirm: z.boolean().default(false).describe("Set to true only after the user agrees"),
      }),
      outputSchema: z.object({ id: z.string(), deleted: z.boolean(), reason: z.enum(["declined", "cancelled"]).optional() }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
      scopeChallenge: requireScopes(SCOPES.full),
    },
    async ({ id, confirm }, ctx) => {
      try {
        if (canAskUser()) {
          const answer = inputResponse(ctx.mcpReq.inputResponses, "confirm");
          if (answer.kind === "missing") {
            return inputRequired({
              inputRequests: {
                confirm: inputRequired.elicit({ message: `Delete item ${id}? This cannot be undone.`, requestedSchema: confirmation }),
              },
            });
          }
          if (answer.kind === "elicit" && answer.action === "cancel") return result({ id, deleted: false, reason: "cancelled" });
          if (acceptedContent(ctx.mcpReq.inputResponses, "confirm", confirmation)?.confirm !== true) return result({ id, deleted: false, reason: "declined" });
        } else if (requireElicitation) {
          return failure(new ApiError(0, "This client cannot ask the user to confirm, so deleting is turned off."));
        } else if (!confirm) {
          return failure(new ApiError(0, "Ask the user to confirm, then call again with confirm: true."));
        }
        await api("DELETE", `items/${encodeURIComponent(id)}`, ctx.http?.authInfo);
        return result({ id, deleted: true });
      } catch (error) {
        return failure(error);
      }
    },
  );
}
