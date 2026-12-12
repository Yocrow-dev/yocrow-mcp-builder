# Permissions

This page lists what an AI app can do with each permission when it connects to GitHub through this MCP server.

## Access levels

| Access level | Scopes to grant | What the app can do |
| --- | --- | --- |
| Read | `github:read` | Search and read issues and pull requests. |
| Write | `github:read` `github:write` | Read, open issues and add comments. |

This server has no full access tools, so `github:admin` is never requested.

## Tools

| Tool | Access level | Scope | What it does |
| --- | --- | --- | --- |
| `search_issues` | Read | `github:read` | Search issues and pull requests in a repository. |
| `get_issue` | Read | `github:read` | Read one issue with its body. |
| `create_issue` | Write | `github:write` | Open an issue. |
| `comment_on_issue` | Write | `github:write` | Comment on an issue or pull request. |

## Scope descriptions

| Scope | Description |
| --- | --- |
| `github:read` | Read your issues and pull requests |
| `github:write` | Open issues and add comments |

With an API key, the key's own permissions apply. Create a fine-grained token with Issues read access for Read, or read and write access for Write.
