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
- Use enums, minimums, maximums and lengths instead of describing them in text.
- Accept identifiers the agent already has, such as the ID or URL returned by another tool.

## Outputs

- Return only the fields an agent needs for its next step: IDs, names, status, URLs, timestamps. Drop internal and display-only fields.
- Paginate every list. Take `limit` with a small default and return `next_cursor`.
- Keep a single result under about 10,000 characters. Truncate long text fields and say so.
- On failure return the upstream status and message, so the agent can correct its call.

## Annotations

Set these on every tool. Clients use them to decide which calls need the user's approval.

| Annotation | Set it to |
| --- | --- |
| `readOnlyHint` | `true` when the tool changes nothing |
| `destructiveHint` | write tools only: `true` when it deletes or overwrites data |
| `idempotentHint` | write tools only: `true` when repeating the call has no further effect |
| `openWorldHint` | `true` when it talks to an external service, which is the normal case |

Never combine reads and writes in one tool. A tool that reads and may also change data is a write tool.
