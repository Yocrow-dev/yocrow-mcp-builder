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

const MAX_RESULT = 10_000;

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

// Rejects "." and ".." segments, which would let a call escape the repository path.
const repo = z.string().regex(/^(?!\.{1,2}\/)[\w.-]+\/(?!\.{1,2}$)[\w.-]+$/).describe("owner/name");

const issueSummary = z.object({
  number: z.number(),
  title: z.string(),
  state: z.string(),
  author: z.string().nullable(),
  labels: z.array(z.string()),
  comments: z.number(),
  url: z.string(),
  updated_at: z.string(),
});

const summary = (issue: Issue): z.infer<typeof issueSummary> => ({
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
        query: z.string().max(256).default("").describe("Search terms, for example is:open label:bug"),
        limit: z.number().int().min(1).max(50).default(10),
        page: z.number().int().min(1).default(1),
      }),
      outputSchema: z.object({ total: z.number(), issues: z.array(issueSummary), next_page: z.number().nullable() }),
      annotations: { readOnlyHint: true, openWorldHint: true },
      scopeChallenge: requireScopes(SCOPES.read),
    },
    async ({ repo, query, limit, page }, ctx) => {
      try {
        const params = new URLSearchParams({ q: `repo:${repo} ${query}`.trim(), per_page: String(limit), page: String(page) });
        const found = await api<{ total_count: number; items: Issue[] }>("GET", `search/issues?${params}`, ctx.http?.authInfo);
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
      outputSchema: issueSummary.extend({ body: z.string() }),
      annotations: { readOnlyHint: true, openWorldHint: true },
      scopeChallenge: requireScopes(SCOPES.read),
    },
    async ({ repo, number }, ctx) => {
      try {
        const issue = await api<Issue>("GET", `repos/${repo}/issues/${number}`, ctx.http?.authInfo);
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
      outputSchema: z.object({ number: z.number(), url: z.string() }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      scopeChallenge: requireScopes(SCOPES.write),
    },
    async ({ repo, ...fields }, ctx) => {
      try {
        const issue = await api<Issue>("POST", `repos/${repo}/issues`, ctx.http?.authInfo, fields);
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
      outputSchema: z.object({ url: z.string() }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      scopeChallenge: requireScopes(SCOPES.write),
    },
    async ({ repo, number, body }, ctx) => {
      try {
        const comment = await api<{ html_url: string }>("POST", `repos/${repo}/issues/${number}/comments`, ctx.http?.authInfo, { body });
        return result({ url: comment.html_url });
      } catch (error) {
        return failure(error);
      }
    },
  );
}
