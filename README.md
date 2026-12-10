# Yocrow Magic

Yocrow Magic is an agent skill that builds an MCP server for your product. MCP is the standard way AI assistants such as Claude, Cursor and Kiro use other software. Install the skill, then ask your AI assistant:

```text
Use Yocrow Magic and create an MCP server for my SaaS.
```

The assistant reads your API, proposes the tools, writes the server and checks it before handing it over.

## Why it matters

AI assistants read every tool description on every request. Servers with dozens of tools and long descriptions cost more and pick the wrong tool more often. Yocrow Magic keeps your server small and correct:

- **Few, task-shaped tools.** One tool per job a user wants done, not one per API endpoint.
- **Short descriptions.** Length limits on every tool and input.
- **Safe by default.** Every tool is marked read or write, so assistants can ask before changing data.
- **Official MCP.** Uses the official SDKs and the latest specification, 2026-07-28.
- **Checked.** A built-in check fails the build if a rule is broken.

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

## What you get

- An MCP server in TypeScript, Python or Go, matching your codebase.
- Local use over stdio, or hosting over HTTP.
- API key or OAuth sign-in, using the SDKs' own security helpers.
- A report listing the tools, the check result and anything left for you to set up.

See [examples/github](examples/github) for a server built with the skill.

## Check any MCP server

The check works on any MCP server that runs over stdio, including ones not built with this skill. It needs Node.js 24 or later.

```sh
npm --prefix scripts install
node scripts/check.mjs -- <command that starts your server>
```

## License

Apache 2.0. See [LICENSE](LICENSE).

## About Yocrow

[Yocrow](https://yocrow.dev) connects your AI assistant to 40 products, such as GitHub, Linear, Notion and Supabase, through one connection. Calls run on your computer, so your data never reaches our servers. [Try it for free](https://yocrow.dev/signup).

Yocrow is built by a team of three. [Sponsor us](https://docs.yocrow.dev/sponsors) to help us spend more time building it.
