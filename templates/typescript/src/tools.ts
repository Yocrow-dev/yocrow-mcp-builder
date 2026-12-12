import { type McpServer, requireScopes } from "@modelcontextprotocol/server";
import { z } from "zod";
import { api, ApiError } from "./api.ts";
import { SCOPES } from "./scopes.ts";

type Item = { id: string; name: string; status: string; url: string; updated_at: string };

const MAX_RESULT = 10_000;

const text = (value: unknown) => {
  const json = JSON.stringify(value);
  if (json.length <= MAX_RESULT) return { content: [{ type: "text" as const, text: json }] };
  return failure(new ApiError(0, `The result is ${json.length} characters, over the ${MAX_RESULT} limit. Narrow the query or lower limit.`));
};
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
        query: z.string().min(1).max(200).describe("Words to match in the name or body"),
        limit: z.number().int().min(1).max(50).default(10),
        cursor: z.string().max(500).optional().describe("next_cursor from the previous page"),
      }),
      annotations: { readOnlyHint: true, openWorldHint: true },
      scopeChallenge: requireScopes(SCOPES.read),
    },
    async ({ query, limit, cursor }, ctx) => {
      try {
        const params = new URLSearchParams({ q: query, limit: String(limit), ...(cursor ? { cursor } : {}) });
        const page = await api<{ data: Item[]; next_cursor?: string }>("GET", `items?${params}`, ctx.http?.authInfo);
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
        return text(compact(await api<Item>("POST", "items", ctx.http?.authInfo, input)));
      } catch (error) {
        return failure(error);
      }
    },
  );
}
