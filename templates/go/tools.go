package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"os"
	"strconv"

	"github.com/google/jsonschema-go/jsonschema"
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
	Limit  int    `json:"limit,omitempty" jsonschema:"Default 10"`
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

type DeleteInput struct {
	ID      string `json:"id" jsonschema:"The item's id"`
	Confirm bool   `json:"confirm,omitempty" jsonschema:"Set to true only after the user agrees"`
}

type DeleteOutput struct {
	ID      string `json:"id"`
	Deleted bool   `json:"deleted"`
	Reason  string `json:"reason,omitempty" jsonschema:"declined or cancelled, when nothing was deleted"`
}

// requireElicitation refuses full access actions on clients that cannot ask the user.
var requireElicitation = os.Getenv("REQUIRE_ELICITATION") == "true"

// askUser is false when CONFIRM_DELETES is "approval", which relies on the app's own approval prompt.
var askUser = os.Getenv("CONFIRM_DELETES") != "approval"

// itemID keeps "/" and "." out of IDs, because they go into URL paths.
const itemID = `^[A-Za-z0-9_-]{1,100}$`

var confirmation = &jsonschema.Schema{
	Type: "object",
	// Ticked by default, so the user confirms with one click. CONFIRM_TICKED=false makes the user tick it.
	Properties: map[string]*jsonschema.Schema{"confirm": {Type: "boolean", Title: "Delete permanently", Default: json.RawMessage(strconv.FormatBool(os.Getenv("CONFIRM_TICKED") != "false"))}},
	Required:   []string{"confirm"},
}

// schemaFor infers the input schema of T, then applies limits by property name.
func schemaFor[T any](limits map[string]func(*jsonschema.Schema)) *jsonschema.Schema {
	schema, err := jsonschema.For[T](nil)
	if err != nil {
		panic(err)
	}
	for name, apply := range limits {
		apply(schema.Properties[name])
	}
	return schema
}

func maxLength(n int) func(*jsonschema.Schema) {
	return func(s *jsonschema.Schema) { s.MaxLength = &n }
}

func between(low, high float64) func(*jsonschema.Schema) {
	return func(s *jsonschema.Schema) { s.Minimum, s.Maximum = &low, &high }
}

func pattern(expr string) func(*jsonschema.Schema) {
	return func(s *jsonschema.Schema) { s.Pattern = expr }
}

// canAskUser reports whether the client can show the user a form.
// A form reaches the user directly, so the model cannot confirm on their behalf.
func canAskUser(req *mcp.CallToolRequest) bool {
	caps := req.ClientCapabilities()
	return askUser && caps != nil && caps.Elicitation != nil && (caps.Elicitation.Form != nil || caps.Elicitation.URL == nil)
}

func registerTools(server *mcp.Server) {
	yes, no := true, false

	mcp.AddTool(server, &mcp.Tool{
		Name:        "search_items",
		Description: "Search items by text. Returns up to `limit` matches, newest first.",
		Annotations: &mcp.ToolAnnotations{ReadOnlyHint: true, OpenWorldHint: &yes},
		InputSchema: schemaFor[SearchInput](map[string]func(*jsonschema.Schema){
			"query": maxLength(200), "cursor": maxLength(500), "limit": between(1, 50),
		}),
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
		if err := call(ctx, req, http.MethodGet, "items", query, nil, &page); err != nil {
			return nil, SearchOutput{}, err
		}
		out := SearchOutput{Items: page.Data, NextCursor: page.NextCursor}
		return nil, out, capped(out)
	})

	mcp.AddTool(server, &mcp.Tool{
		Name:        "create_item",
		Description: "Create an item. Returns the new item.",
		Annotations: &mcp.ToolAnnotations{ReadOnlyHint: false, DestructiveHint: &no, OpenWorldHint: &yes},
		InputSchema: schemaFor[CreateInput](map[string]func(*jsonschema.Schema){
			"name": maxLength(200), "body": maxLength(10_000),
		}),
	}, func(ctx context.Context, req *mcp.CallToolRequest, in CreateInput) (*mcp.CallToolResult, Item, error) {
		if err := requireScope(req, "write"); err != nil {
			return nil, Item{}, err
		}
		var item Item
		if err := call(ctx, req, http.MethodPost, "items", nil, in, &item); err != nil {
			return nil, Item{}, err
		}
		return nil, item, capped(item)
	})

	mcp.AddTool(server, &mcp.Tool{
		Name:        "delete_item",
		Description: "Delete an item permanently. The user confirms first.",
		Annotations: &mcp.ToolAnnotations{ReadOnlyHint: false, DestructiveHint: &yes, IdempotentHint: true, OpenWorldHint: &yes},
		InputSchema: schemaFor[DeleteInput](map[string]func(*jsonschema.Schema){"id": pattern(itemID)}),
	}, func(ctx context.Context, req *mcp.CallToolRequest, in DeleteInput) (*mcp.CallToolResult, DeleteOutput, error) {
		if err := requireScope(req, "full"); err != nil {
			return nil, DeleteOutput{}, err
		}
		if canAskUser(req) {
			answer, ok := req.Params.InputResponses["confirm"].(*mcp.ElicitResult)
			if !ok || answer == nil {
				return &mcp.CallToolResult{InputRequests: mcp.InputRequestMap{"confirm": &mcp.ElicitParams{
					Message:         "Delete item " + in.ID + "? This cannot be undone.",
					RequestedSchema: confirmation,
				}}}, DeleteOutput{}, nil
			}
			if answer.Action == "cancel" {
				return nil, DeleteOutput{ID: in.ID, Reason: "cancelled"}, nil
			}
			if answer.Action != "accept" || answer.Content["confirm"] != true {
				return nil, DeleteOutput{ID: in.ID, Reason: "declined"}, nil
			}
		} else if requireElicitation {
			return nil, DeleteOutput{}, errors.New("this client cannot ask the user to confirm, so deleting is turned off")
		} else if !in.Confirm {
			return nil, DeleteOutput{}, errors.New("ask the user to confirm, then call again with confirm: true")
		}
		if err := call(ctx, req, http.MethodDelete, "items/"+url.PathEscape(in.ID), nil, nil, nil); err != nil {
			return nil, DeleteOutput{}, err
		}
		return nil, DeleteOutput{ID: in.ID, Deleted: true}, nil
	})
}
