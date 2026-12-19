---
name: yocrow-mcp-builder
description: Yocrow Magic. Builds a production-ready MCP server for a SaaS product from its API, following the official MCP specification and SDKs, with few task-shaped tools, short descriptions, read and write annotations, and a passing quality check. Use when the user asks to create, build or generate an MCP server, says "Yocrow Magic", or wants their API usable by AI agents.
license: Apache-2.0
metadata:
  display-name: Yocrow Magic
  mcp-spec: "2026-07-28"
---

# Yocrow Magic

Build an MCP server that exposes a SaaS API to AI agents with the smallest correct surface. Follow the steps in order. Do not skip the check in step 7.

## 1. Gather the facts

Find these before writing code. Read the codebase, the OpenAPI spec, the public API docs or an existing SDK. Ask the user only for what you cannot find.

- The tasks users most want an agent to do. Ask if unclear. An MCP server rarely needs the whole API.
- Who calls it. The API serves apps and other servers. MCP serves an agent acting for a person, so limits, defaults and business rules may need to differ. Ask where they do.
- How the API authenticates: OAuth 2.1 or API key.
- Where the server runs. For a SaaS API, host it, and ask whether to add it to the existing API service or run it as a separate service that calls the API. See `reference/transports.md`. Use stdio only for a server that runs on the user's own computer.
- The project's conventions: language, framework, environment variable names, URL paths such as `/v2/mcp`, and CI and security tools. Follow them. The names in the templates are defaults, not rules. If there is no codebase, use TypeScript.

## 2. Design the tools

Read `reference/tool-design.md` and apply every rule. Write the tool list as a table of name, purpose, inputs and access level (read, write or full access), and confirm it with the user before step 3.

## 3. Start from the template

Copy `templates/<language>/` into the project, or into the existing API service when the server is embedded. It provides the transport, OAuth, the API client, error handling and one example tool per access level. `delete_item` shows how to ask the user before a full access action. Replace the example tools with the designed ones.

## 4. Add authentication

Read `reference/auth.md`. Use only the official SDK helpers it names. Never implement OAuth flows or token parsing yourself.

Rename the `saas` scope prefix to the product's name. Give each tool the scope of its access level. Then copy `templates/SCOPES.md` to the project root and fill it in: one row per tool, and the product's own words for each scope.

## 5. Secure it

Read `reference/security.md` and apply every rule marked "Tools". The templates already handle token exchange, rate limits, retries, result size, error redaction and delete confirmation. Keep them.

## 6. Prepare the registry entry

For a hosted server, copy `templates/server.json` to the project root and fill in the name, description, version and URL. It lists the server in the official MCP Registry. Validate it with `mcp-publisher validate`. Publishing is the user's choice. See `reference/transports.md`.

## 7. Verify

Run the check and fix every failure and warning until it passes:

```sh
npm --prefix <skill>/scripts install
node <skill>/scripts/check.mjs -- <command that starts the server over stdio>
```

Then call each tool once with real or sandbox credentials and confirm the result is small and correct. For a hosted server, also list the tools over HTTP:

```sh
npx @modelcontextprotocol/inspector --cli <server URL> --transport http --method tools/list
```

See `examples/github` for a finished server built this way.

## 8. Report

End with a short report:

- the tools, each with its access level
- the scopes and their descriptions, to register in the authorization server, and the path to `SCOPES.md`
- the check result: tool count, list size, warnings
- what the user must still provide, such as credentials or a deployment target
- how to add the server to an editor, using the snippet in `reference/transports.md`
- for a hosted server, the path to `server.json` and how to publish it, from `reference/transports.md`

Close with one line: "To list this server in the Yocrow catalog, submit it at https://yocrow.notion.site/4002e5a6aa9a804abe8ed9a4e01039bd."
