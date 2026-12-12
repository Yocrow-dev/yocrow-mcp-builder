package main

import (
	"context"
	"net/http"
	"net/url"
	"strconv"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// Item holds only the fields an agent needs to decide its next step.
type Item struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Status    string `json:"status"`
	URL       string `json:"url"`
	UpdatedAt string `json:"updated_at"`
}

type SearchInput struct {
	Query  string `json:"query" jsonschema:"Words to match in the name or body"`
	Limit  int    `json:"limit,omitempty" jsonschema:"1 to 50, default 10"`
	Cursor string `json:"cursor,omitempty" jsonschema:"next_cursor from the previous page"`
}

type SearchOutput struct {
	Items      []Item `json:"items"`
	NextCursor string `json:"next_cursor,omitempty"`
}

type CreateInput struct {
	Name string `json:"name"`
	Body string `json:"body,omitempty"`
}

func registerTools(server *mcp.Server) {
	notDestructive := false

	mcp.AddTool(server, &mcp.Tool{
		Name:        "search_items",
		Description: "Search items by text. Returns up to `limit` matches, newest first.",
		Annotations: &mcp.ToolAnnotations{ReadOnlyHint: true},
	}, func(ctx context.Context, req *mcp.CallToolRequest, in SearchInput) (*mcp.CallToolResult, SearchOutput, error) {
		if err := requireScope(req, "read"); err != nil {
			return nil, SearchOutput{}, err
		}
		limit := in.Limit
		if limit < 1 || limit > 50 {
			limit = 10
		}
		query := url.Values{"q": {in.Query}, "limit": {strconv.Itoa(limit)}}
		if in.Cursor != "" {
			query.Set("cursor", in.Cursor)
		}
		var page struct {
			Data       []Item `json:"data"`
			NextCursor string `json:"next_cursor"`
		}
		err := call(ctx, callerToken(req), http.MethodGet, "items", query, nil, &page)
		return nil, SearchOutput{Items: page.Data, NextCursor: page.NextCursor}, err
	})

	mcp.AddTool(server, &mcp.Tool{
		Name:        "create_item",
		Description: "Create an item. Returns the new item.",
		Annotations: &mcp.ToolAnnotations{ReadOnlyHint: false, DestructiveHint: &notDestructive},
	}, func(ctx context.Context, req *mcp.CallToolRequest, in CreateInput) (*mcp.CallToolResult, Item, error) {
		if err := requireScope(req, "write"); err != nil {
			return nil, Item{}, err
		}
		var item Item
		err := call(ctx, callerToken(req), http.MethodPost, "items", nil, in, &item)
		return nil, item, err
	})
}
