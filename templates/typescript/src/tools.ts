import { type McpServer, requireScopes } from "@modelcontextprotocol/server";
import { z } from "zod";
import { api, ApiError } from "./api.ts";
import { SCOPES } from "./scopes.ts";

type Item = { id: string; name: string; status: string; url: string; updated_at: string };

const text = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value) }] });
const failure = (error: unknown) => ({
  isError: true,
  content: [{ type: "text" as const, text: error instanceof ApiError ? error.message : "Request failed." }],
});

// Only the fields an agent needs to decide its next step.
const compact = ({ id, name, status, url, updated_at }: Item) => ({ id, name, status, url, updated_at });

export function registerTools(server: McpServer): void {
  server.registerTool(
    "search_items",
    {
      description: "Search items by text. Returns up to `limit` matches, newest first.",
      inputSchema: z.object({
        query: z.string().min(1).describe("Words to match in the name or body"),
        limit: z.number().int().min(1).max(50).default(10),
        cursor: z.string().optional().describe("next_cursor from the previous page"),
      }),
      annotations: { readOnlyHint: true, openWorldHint: true },
      scopeChallenge: requireScopes(SCOPES.read),
    },
    async ({ query, limit, cursor }, ctx) => {
      try {
        const params = new URLSearchParams({ q: query, limit: String(limit), ...(cursor ? { cursor } : {}) });
        const page = await api<{ data: Item[]; next_cursor?: string }>("GET", `/items?${params}`, undefined, ctx.http?.authInfo?.token);
        return text({ items: page.data.map(compact), next_cursor: page.next_cursor ?? null });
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
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      scopeChallenge: requireScopes(SCOPES.write),
    },
    async (input, ctx) => {
      try {
        return text(compact(await api<Item>("POST", "/items", input, ctx.http?.authInfo?.token)));
      } catch (error) {
        return failure(error);
      }
    },
  );
}
