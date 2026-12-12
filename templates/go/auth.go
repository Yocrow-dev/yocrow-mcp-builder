package main

import (
	"context"
	"fmt"
	"net/http"
	"os"
	"strings"

	"github.com/MicahParks/keyfunc/v3"
	"github.com/golang-jwt/jwt/v5"
	"github.com/modelcontextprotocol/go-sdk/auth"
	"github.com/modelcontextprotocol/go-sdk/mcp"
	"github.com/modelcontextprotocol/go-sdk/oauthex"
)

// OAuth is on when OAUTH_ISSUER is set. MCP_RESOURCE_URL is this server's public /mcp URL.
var oauthIssuer = os.Getenv("OAUTH_ISSUER")

// withOAuth serves Protected Resource Metadata and requires a valid bearer token on /mcp.
func withOAuth(ctx context.Context, mux *http.ServeMux, mcpHandler http.Handler) error {
	resource, jwksURL := os.Getenv("MCP_RESOURCE_URL"), os.Getenv("OAUTH_JWKS_URL")
	if resource == "" || jwksURL == "" {
		return fmt.Errorf("OAuth needs OAUTH_JWKS_URL and MCP_RESOURCE_URL")
	}
	if !exchangeConfigured {
		return fmt.Errorf("OAuth needs OAUTH_TOKEN_URL, OAUTH_CLIENT_ID, OAUTH_CLIENT_SECRET and SAAS_API_AUDIENCE for the token exchange")
	}
	keys, err := keyfunc.NewDefaultCtx(ctx, []string{jwksURL})
	if err != nil {
		return err
	}
	metadataPath := "/.well-known/oauth-protected-resource/mcp"
	metadataURL := strings.TrimSuffix(resource, "/mcp") + metadataPath

	verify := func(_ context.Context, token string, _ *http.Request) (*auth.TokenInfo, error) {
		claims := jwt.MapClaims{}
		_, err := jwt.ParseWithClaims(token, claims, keys.Keyfunc,
			jwt.WithIssuer(oauthIssuer), jwt.WithAudience(resource), jwt.WithExpirationRequired(),
			jwt.WithValidMethods([]string{"RS256", "ES256"}))
		if err != nil {
			return nil, fmt.Errorf("%w: %v", auth.ErrInvalidToken, err)
		}
		expires, _ := claims.GetExpirationTime()
		subject, _ := claims.GetSubject()
		scope, _ := claims["scope"].(string)
		// The raw token rides along so tools can call the API on the user's behalf.
		return &auth.TokenInfo{Scopes: strings.Fields(scope), Expiration: expires.Time, UserID: subject, Extra: map[string]any{"token": token}}, nil
	}

	mux.Handle(metadataPath, auth.ProtectedResourceMetadataHandler(&oauthex.ProtectedResourceMetadata{
		Resource:             resource,
		AuthorizationServers: []string{oauthIssuer},
		ScopesSupported:      []string{scopes["read"], scopes["write"], scopes["full"]},
	}))
	mux.Handle("/mcp", auth.RequireBearerToken(verify, &auth.RequireBearerTokenOptions{ResourceMetadataURL: metadataURL})(mcpHandler))
	return nil
}

// callerID identifies the caller for rate limiting: the token's subject, or "local" without OAuth.
func callerID(req *mcp.CallToolRequest) string {
	if req == nil || req.Extra == nil || req.Extra.TokenInfo == nil || req.Extra.TokenInfo.UserID == "" {
		return "local"
	}
	return req.Extra.TokenInfo.UserID
}

// callerToken returns the caller's OAuth access token, or "" when OAuth is off.
func callerToken(req *mcp.CallToolRequest) string {
	if req == nil || req.Extra == nil || req.Extra.TokenInfo == nil {
		return ""
	}
	token, _ := req.Extra.TokenInfo.Extra["token"].(string)
	return token
}
