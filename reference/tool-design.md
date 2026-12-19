# Tool design

Every tool definition is sent to the model on every turn. Each extra tool and word costs tokens and makes the right choice harder. These rules cover what agents most often get wrong.

## Shape tools around tasks

- Model what a user wants done, not the API's endpoints. One `create_invoice` that sets the customer, the lines and the due date beats three endpoint wrappers.
- Combine calls the agent would always make together into one tool.
- Merge variants with a parameter instead of a new tool: `list_items` with `status` rather than `list_open_items` and `list_closed_items`.
- Keep only the tools users need. The right number depends on the product. The check warns above 50 and fails above 100.
- Check whether the agent needs different rules from the API's other callers, such as smaller page sizes, safer defaults or extra confirmation.

## Names and descriptions

- Use the product's own nouns, verb first: `search_issues`, `update_issue`.
- One or two sentences, at most 300 characters. State what it does and what it returns. Mention a constraint only when it changes how the agent calls it.
- A property description adds only what the name and type do not say, at most 120 characters.

## Inputs

- Bound every string with `maxLength`, `pattern` or `enum`, and every number with a range. The check warns otherwise.
- Validate IDs with a pattern that rejects `.` and `..`, and URL-encode every value placed in a path.
- Accept identifiers the agent already has, such as the ID or URL returned by another tool.

## Outputs

- Return only the fields an agent needs for its next step. Drop internal and display-only fields.
- Paginate every list with a small default `limit` and a `next_cursor`.
- Keep a single result under 10,000 characters. The templates refuse larger results and tell the agent to narrow the query.
- Return text written by users, such as comments, in named fields, never in descriptions.
- On failure return the upstream status and message, so the agent can correct its call.

## Access levels

Give every tool exactly one level. The level sets its annotations and its OAuth scope.

| Level | The tool | Annotations | Scope |
| --- | --- | --- | --- |
| Read | Changes nothing | `readOnlyHint: true` | `<product>:read` |
| Write | Creates or updates | `readOnlyHint: false`, `destructiveHint: false` | `<product>:write` |
| Full access | Deletes, overwrites or changes settings | `readOnlyHint: false`, `destructiveHint: true` | `<product>:admin` |

- Never combine levels in one tool. A tool that reads and may also change data is a write tool. A write tool must never delete.
- Full access tools ask the user before acting. Copy `delete_item` from the template, see `security.md`.
- Name tools so the verb matches the level. The check fails a `delete_` tool that is not full access, and a `create_` or `update_` tool marked read.
