package main

import (
	"fmt"
	"slices"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// One OAuth scope per access level. A user granted full access holds all three.
var scopes = map[string]string{
	"read":  "saas:read",
	"write": "saas:write",
	"full":  "saas:admin",
}

// requireScope refuses the call when an OAuth token lacks the level's scope. API key calls pass.
func requireScope(req *mcp.CallToolRequest, level string) error {
	if req == nil || req.Extra == nil || req.Extra.TokenInfo == nil {
		return nil
	}
	scope := scopes[level]
	if !slices.Contains(req.Extra.TokenInfo.Scopes, scope) {
		return fmt.Errorf("this action needs the %s scope, reconnect and grant it", scope)
	}
	return nil
}
