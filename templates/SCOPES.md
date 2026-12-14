# Permissions

This page lists what an AI app can do with each permission when it connects to <Product> through MCP. You choose the permission when you approve the connection.

## Access levels

| Access level | Scopes to grant | What the app can do |
| --- | --- | --- |
| Read | `saas:read` | View your <items>. It cannot change anything. |
| Write | `saas:read` `saas:write` | View, create and update your <items>. |
| Full access | `saas:read` `saas:write` `saas:admin` | Everything above, and delete or overwrite <items>. |

## Tools

| Tool | Access level | Scope | What it does |
| --- | --- | --- | --- |
| `search_items` | Read | `saas:read` | Search items by text. |
| `create_item` | Write | `saas:write` | Create an item. |
| `delete_item` | Full access | `saas:admin` | Delete an item permanently, after you confirm. |

## Scope descriptions

Add these to your authorization server, so its consent screen shows them:

| Scope | Description |
| --- | --- |
| `saas:read` | View your <items> |
| `saas:write` | Create and update your <items> |
| `saas:admin` | Delete and overwrite your <items> |

You can revoke access at any time from <where users manage connected apps>.
