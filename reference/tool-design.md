# Tool design

Every tool definition is sent to the model on every turn. Each extra tool and word costs tokens and makes the right choice harder. These rules keep the surface small and clear.

## Shape tools around tasks

- Model what a user wants done, not the API's endpoints. `create_invoice` that sets the customer, the lines and the due date beats three endpoint wrappers.
- Aim for 10 tools or fewer. The check fails above 15.
- Merge variants with a parameter instead of a new tool: `list_items` with `status` rather than `list_open_items` and `list_closed_items`.
- Leave out admin, billing and rarely used endpoints unless the user asks for them.

## Names

- `snake_case`, verb first: `search_issues`, `get_issue`, `update_issue`.
- Use the product's own nouns, so the agent can map the user's words.

## Descriptions

- One or two sentences, at most 300 characters. State what it does and what it returns.
- Mention a constraint only when it changes how the agent calls it, for example "Dates are ISO 8601".
- Do not repeat the name, the input schema or the annotations in prose.
- A property description adds only what the name and type do not say, at most 120 characters. Omit it when the name is clear.

## Inputs

- Mark required fields. Give optional fields defaults.
- Bound every input: `maxLength`, `pattern` or `enum` on strings, a range on numbers. The check warns otherwise.
- Validate IDs with a pattern that rejects `.` and `..`, and URL-encode every value placed in a path.
- Accept identifiers the agent already has, such as the ID or URL returned by another tool.

## Outputs

- Declare an output schema and return structured content. The templates do this, and the SDKs add the same JSON as text for clients that read only text.
- Return only the fields an agent needs for its next step: IDs, names, status, URLs, timestamps. Drop internal and display-only fields.
- Paginate every list. Take `limit` with a small default and return `next_cursor`.
- Keep a single result under 10,000 characters. The templates refuse larger results and tell the agent to narrow the query. Truncate long text fields and say so.
- Return text written by users, such as comments, in named fields. Never place it in descriptions.
- On failure return the upstream status and message, so the agent can correct its call.

## Access levels

Give every tool exactly one level. The level sets its annotations and its OAuth scope.

| Level | The tool | Annotations | Scope |
| --- | --- | --- | --- |
| Read | Changes nothing | `readOnlyHint: true` | `<product>:read` |
| Write | Creates or updates | `readOnlyHint: false`, `destructiveHint: false` | `<product>:write` |
| Full access | Deletes, overwrites or changes settings | `readOnlyHint: false`, `destructiveHint: true` | `<product>:admin` |

- Never combine levels in one tool. A tool that reads and may also change data is a write tool.
- Also set `idempotentHint: true` on write tools when repeating the call has no further effect, and `openWorldHint: true` when the tool reaches an external service.
- Full access tools ask the user before acting. Copy `delete_item` from the template: it asks through the client when it can, and otherwise requires `confirm: true`. See `security.md`.
- Name tools so the verb matches the level. The check fails a `delete_` tool that is not full access, and a `create_` or `update_` tool marked read.
