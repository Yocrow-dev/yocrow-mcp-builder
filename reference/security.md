# Security

An agent will call the server with whatever a prompt, a document or another tool puts in front of it. Treat every input as untrusted, give every token the least access, and make the server the boundary that holds when the model is fooled. The templates implement the rules marked "Template". Apply the rest while building the tools.

Sources: the MCP [Security Best Practices](https://modelcontextprotocol.io/docs/tutorials/security/security_best_practices) and [authorization spec](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization).

## Tokens and access

| Risk | Rule | Where |
| --- | --- | --- |
| Token passthrough. A token issued for the MCP server is sent on to the API, so a stolen token works against both. The spec forbids it. | Exchange the MCP token for one issued for the API (RFC 8693), or call the product's own service layer with the verified user ID. Never send the MCP token upstream. | Template |
| Tokens for another service. | Accept only tokens whose audience is this server's URL. Check issuer and expiry on every request. | Template |
| Broad scopes. A stolen token reaches everything. | One scope per access level. Ask for read first and request more only when a tool needs it. Never use wildcard scopes. | Template |
| Acting outside the caller's account. | Scope every API call to the verified user. Never take an account or user ID from tool arguments as proof of identity. | Tools |
| State handles. A guessed or leaked cart or workflow ID gives access to another user's state. | Generate handles with a secure random generator, store them keyed by the verified user ID, and reject a handle from anyone else. | Tools |

## Inputs

| Risk | Rule | Where |
| --- | --- | --- |
| Path traversal. An ID such as `../..` escapes the intended API path. | Validate every ID with a pattern that rejects `.` and `..`, and URL-encode each value placed in a path. | Tools, check |
| Unbounded input. | Give every string a `maxLength`, `pattern` or `enum`, and every number a range. | Tools, check |
| Injection. Arguments are passed to SQL, a shell or a template. | Use parameterized queries. Never pass arguments to a shell. Prefer the product's API over direct database access. | Tools |
| SSRF. A tool fetches a URL the agent supplies, reaching internal services or cloud metadata. | Avoid URL inputs. If needed, allow only the product's own hosts over HTTPS, block private and link-local ranges, and do not follow redirects. Use a vetted library, not a hand-written IP check. | Tools, check |

## Outputs

| Risk | Rule | Where |
| --- | --- | --- |
| Prompt injection through results. Text written by users, such as an issue body, can carry instructions aimed at the agent. | Return user content as data in named fields, never as instructions. Keep descriptions static. Keep write and full access tools behind approval. | Tools |
| Tool poisoning. Descriptions that change at runtime or come from user data can steer the agent. | Write descriptions as constants in code. Change them only in a new release. | Tools |
| Context flooding. Huge results crowd out the task and cost tokens. | Paginate, return only the fields needed, and refuse results over 10,000 characters with a message to narrow the query. | Template |
| Leaked secrets. Upstream errors can echo tokens or keys. | Redact credential-shaped text from upstream errors. Never return stack traces. | Template |

## Rate limits and reliability

| Risk | Rule | Where |
| --- | --- | --- |
| One user or a runaway agent exhausts the API quota. | Limit calls per user per minute (`RATE_LIMIT_PER_MINUTE`, default 60) and tell the agent when to retry. | Template |
| Upstream 429 and outages. | Retry reads on 429, 502, 503 and 504, up to 2 times, waiting for `Retry-After` or backing off with jitter. Give up when the wait is over 10 seconds. | Template |
| Duplicate writes. A retried write can apply twice. | Retry a write only on 429, which means nothing ran. After a timeout or network error, report that the change may or may not have been applied. | Template |
| Floods before authentication. | Put the hosted server behind the platform's load balancer or firewall rate limit. The in-process limit counts per instance; use a shared store such as Redis for several instances. | Deployment |
| Hanging calls. | Time out every upstream request. The templates use 15 seconds. | Template |

## Destructive actions

- Mark them full access with `destructiveHint: true` and the `admin` scope.
- Ask the user with form elicitation when the client supports it. The question goes to the user, not the model, so a prompt injection cannot confirm it. The templates' `delete_item` does this and ignores the agent's `confirm` in that case.
- Otherwise require a `confirm: true` argument, so an agent cannot delete as a side effect of another call. Here the model sets the flag, so the client's own approval prompt is the real safeguard. The check warns when `confirm` is missing.
- Set `REQUIRE_ELICITATION=true` to refuse full access actions on clients that cannot ask the user. This closes the gap above, at the cost of those clients not being able to delete at all.
- The question starts with the box ticked, so the user confirms with one click. Set `CONFIRM_TICKED=false` to make the user tick it first.
- Set `CONFIRM_DELETES=approval` to skip the question and rely on the app's own approval prompt. This removes the second click but loses the protection when users auto-approve tools. Use it only when the app always shows its prompt.
- Return why nothing happened. The templates answer `reason: "declined"` or `reason: "cancelled"`, so the agent can tell a refusal from a dismissed question.
- Make the description and the question say exactly what is deleted and that it cannot be undone.
- The answer comes back on a retried call. Python carries it in an encrypted `requestState`. Set `REQUEST_STATE_KEY` to the same secret of at least 32 bytes on every instance, or a question asked by one instance fails on another. TypeScript and Go keep no state between the two calls.

## Local servers

- Use stdio for a server on the user's computer. Only the editor that started it can talk to it.
- A local HTTP server must listen on `127.0.0.1` with DNS rebinding protection on. The templates do both.

## Logging

- Log the tool name, the user ID, the outcome and the duration, to standard error on stdio servers.
- Never log tokens, keys, arguments or results.

## Supply chain

- Use the dependency and vulnerability scanning the project already has. Add one only if there is none.
