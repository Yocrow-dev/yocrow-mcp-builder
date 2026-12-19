<p align="center">
  <img src="assets/yocrow.svg" alt="Yocrow" width="300">
</p>

<p align="center">
  <a href="https://github.com/Yocrow-dev/yocrow-mcp-builder/actions/workflows/test.yml"><img src="https://github.com/Yocrow-dev/yocrow-mcp-builder/actions/workflows/test.yml/badge.svg" alt="Test"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache%202.0-blue" alt="Apache 2.0"></a>
</p>

# Yocrow Magic

Yocrow Magic is an agent skill that builds an MCP server for your product. MCP is the standard way AI assistants such as Claude, Cursor and Kiro use other software. Install the skill, then ask your AI assistant:

```text
Use Yocrow Magic and create an MCP server for my SaaS.
```

The assistant reads your API, proposes the tools, writes the server and checks it before handing it over.

## Why use Yocrow Magic

An AI assistant reads every tool your server offers on every request. Most MCP servers copy their API one endpoint at a time, so they ship dozens of tools with long descriptions. That makes every request slower and more expensive, and the assistant picks the wrong tool more often.

Yocrow Magic builds the server the way we run 40 of them in Yocrow:

- **Few, task-shaped tools.** One tool per job a user wants done, not one per endpoint.
- **Short descriptions.** Limits on every tool and input, enforced by a check.
- **Clear permissions.** Every tool is read, write or full access, so assistants ask before changing data and users grant only what they need.
- **You approve every delete.** Before deleting anything, the server asks you directly in your AI app, using MCP elicitation. The AI cannot approve it on your behalf. Apps that cannot show the question require the AI to confirm with you first, or you can turn deleting off for them.
- **Official MCP.** Built on the official SDKs and the latest specification, 2026-07-28.
- **Secure sign-in.** API keys or OAuth 2.1, using the SDKs' own security helpers. Nothing hand-rolled.
- **Secure by default.** Rate limits per user, safe retries, no token passthrough, input limits, result size limits and secret redaction are built in, following the official MCP security guidance.

## What it does

1. Reads your codebase, API spec or docs, and asks only what it cannot find.
2. Proposes the tools, each with its access level, for you to approve.
3. Writes the server in TypeScript, Python or Go, following your codebase's conventions, either inside your API or as its own service.
4. Adds sign-in, API keys or OAuth 2.1, and a permission check on every tool.
5. Writes `SCOPES.md` for your docs.
6. Runs the check and fixes anything that fails.
7. Hands you a report.

## What you get

- An MCP server hosted over HTTP, or running locally over stdio.
- A `server.json` file, ready to list your server in the official MCP Registry.
- A `SCOPES.md` page for your docs, listing every tool with its access level: read, write or full access. It also gives the scope descriptions to add to your sign-in provider, so users see clearly what they are allowing.
- A report with the tools, the check result and anything left for you to set up.

See [examples/github](examples/github) for a server built with the skill.

## Install

Copy this repository into your assistant's skills folder:

| Assistant | Folder |
| --- | --- |
| Claude Code | `~/.claude/skills/yocrow-mcp-builder` |
| Kiro | `~/.kiro/skills/yocrow-mcp-builder` |
| Cursor, Codex and others | `~/.agents/skills/yocrow-mcp-builder` |

```sh
git clone https://github.com/Yocrow-dev/yocrow-mcp-builder ~/.claude/skills/yocrow-mcp-builder
```

## Tested

Every change runs in CI:

- The check, against all three templates and the GitHub example.
- An OAuth 2.1 test against a real [Keycloak](https://www.keycloak.org) server. It proves that each template rejects missing, forged and wrong-audience tokens, enforces each tool's permission, exchanges the user's token instead of passing it on to your API, and deletes nothing until the user confirms.

Run the OAuth test yourself with Docker and Node.js 24:

```sh
node scripts/test-oauth.mjs
```

## Check any MCP server

The check works on any MCP server that runs over stdio, including ones not built with this skill. It needs Node.js 24 or later.

```sh
npm --prefix scripts install
node scripts/check.mjs -- <command that starts your server>
```

## License

Apache 2.0. See [LICENSE](LICENSE).

## About Yocrow

[Yocrow](https://yocrow.dev?ref=yocrow-magic) connects your AI assistant to 40 products, such as GitHub, Linear, Notion and Supabase, through one connection. Calls run on your computer, so your data never reaches our servers. [Try it for free](https://yocrow.dev/signup?ref=yocrow-magic).

Yocrow is built by a team of three. [Sponsor us](https://docs.yocrow.dev/sponsors?ref=yocrow-magic) to help us spend more time building it.
