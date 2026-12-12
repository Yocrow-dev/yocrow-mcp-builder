import { type McpServer, requireScopes } from "@modelcontextprotocol/server";
import { z } from "zod";
import { api, ApiError } from "./api.ts";
import { SCOPES } from "./scopes.ts";

type Issue = {
  number: number;
  title: string;
  state: string;
  html_url: string;
  updated_at: string;
  user: { login: string } | null;
  labels: { name: string }[];
  comments: number;
  body?: string | null;
};

const result = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value) }] });
const failure = (error: unknown) => ({
  isError: true,
  content: [{ type: "text" as const, text: error instanceof ApiError ? error.message : "Request failed." }],
});

const repo = z.string().regex(/^[\w.-]+\/[\w.-]+$/).describe("owner/name");

const summary = (issue: Issue) => ({
  number: issue.number,
  title: issue.title,
  state: issue.state,
  author: issue.user?.login ?? null,
  labels: issue.labels.map((label) => label.name),
  comments: issue.comments,
  url: issue.html_url,
  updated_at: issue.updated_at,
});

export function registerTools(server: McpServer): void {
  server.registerTool(
    "search_issues",
    {
      description: "Search issues and pull requests in one repository with GitHub search syntax.",
      inputSchema: z.object({
        repo,
        query: z.string().default("").describe("Search terms, for example is:open label:bug"),
        limit: z.number().int().min(1).max(50).default(10),
        page: z.number().int().min(1).default(1),
      }),
      annotations: { readOnlyHint: true, openWorldHint: true },
      scopeChallenge: requireScopes(SCOPES.read),
    },
    async ({ repo, query, limit, page }, ctx) => {
      try {
        const params = new URLSearchParams({ q: `repo:${repo} ${query}`.trim(), per_page: String(limit), page: String(page) });
        const found = await api<{ total_count: number; items: Issue[] }>("GET", `search/issues?${params}`, undefined, ctx.http?.authInfo?.token);
        return result({ total: found.total_count, issues: found.items.map(summary), next_page: page * limit < found.total_count ? page + 1 : null });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "get_issue",
    {
      description: "Get one issue with its body, truncated to 4,000 characters.",
      inputSchema: z.object({ repo, number: z.number().int().min(1) }),
      annotations: { readOnlyHint: true, openWorldHint: true },
      scopeChallenge: requireScopes(SCOPES.read),
    },
    async ({ repo, number }, ctx) => {
      try {
        const issue = await api<Issue>("GET", `repos/${repo}/issues/${number}`, undefined, ctx.http?.authInfo?.token);
        const body = issue.body ?? "";
        return result({ ...summary(issue), body: body.length > 4000 ? `${body.slice(0, 4000)} [truncated]` : body });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "create_issue",
    {
      description: "Open an issue. Returns its number and URL.",
      inputSchema: z.object({
        repo,
        title: z.string().min(1).max(256),
        body: z.string().max(65_536).optional(),
        labels: z.array(z.string()).max(10).optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      scopeChallenge: requireScopes(SCOPES.write),
    },
    async ({ repo, ...fields }, ctx) => {
      try {
        const issue = await api<Issue>("POST", `repos/${repo}/issues`, fields, ctx.http?.authInfo?.token);
        return result({ number: issue.number, url: issue.html_url });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "comment_on_issue",
    {
      description: "Add a comment to an issue or pull request. Returns the comment URL.",
      inputSchema: z.object({ repo, number: z.number().int().min(1), body: z.string().min(1).max(65_536) }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      scopeChallenge: requireScopes(SCOPES.write),
    },
    async ({ repo, number, body }, ctx) => {
      try {
        const comment = await api<{ html_url: string }>("POST", `repos/${repo}/issues/${number}/comments`, { body }, ctx.http?.authInfo?.token);
        return result({ url: comment.html_url });
      } catch (error) {
        return failure(error);
      }
    },
  );
}
