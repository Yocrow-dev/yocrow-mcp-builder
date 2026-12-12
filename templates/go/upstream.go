package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"
)

var (
	tokenURL           = os.Getenv("OAUTH_TOKEN_URL")
	clientID           = os.Getenv("OAUTH_CLIENT_ID")
	clientSecret       = os.Getenv("OAUTH_CLIENT_SECRET")
	apiAudience        = os.Getenv("SAAS_API_AUDIENCE")
	exchangeConfigured = tokenURL != "" && clientID != "" && clientSecret != "" && apiAudience != ""

	exchangeMu    sync.Mutex
	exchangeCache = map[string]cachedToken{}
)

type cachedToken struct {
	token   string
	expires time.Time
}

// credential returns the token to send to the API.
// The MCP token was issued for this server, so it must never reach the API (MCP spec: no token passthrough).
// It is exchanged for a token issued for the API (RFC 8693). With API keys, the server's own key is used.
func credential(ctx context.Context, mcpToken string) (string, error) {
	if mcpToken == "" {
		if apiKey == "" {
			return "", errors.New("set SAAS_API_KEY")
		}
		return apiKey, nil
	}
	sum := sha256.Sum256([]byte(mcpToken))
	key := hex.EncodeToString(sum[:])
	exchangeMu.Lock()
	hit, ok := exchangeCache[key]
	exchangeMu.Unlock()
	if ok && time.Until(hit.expires) > 30*time.Second {
		return hit.token, nil
	}

	form := url.Values{
		"grant_type":         {"urn:ietf:params:oauth:grant-type:token-exchange"},
		"subject_token":      {mcpToken},
		"subject_token_type": {"urn:ietf:params:oauth:token-type:access_token"},
		"audience":           {apiAudience},
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, tokenURL, strings.NewReader(form.Encode()))
	if err != nil {
		return "", err
	}
	request.SetBasicAuth(url.QueryEscape(clientID), url.QueryEscape(clientSecret))
	request.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	response, err := httpClient.Do(request)
	if err != nil {
		return "", errors.New("the token exchange for the API failed")
	}
	defer response.Body.Close()
	var body struct {
		AccessToken string `json:"access_token"`
		ExpiresIn   int    `json:"expires_in"`
	}
	if response.StatusCode != http.StatusOK || json.NewDecoder(response.Body).Decode(&body) != nil || body.AccessToken == "" {
		return "", errors.New("the token exchange for the API failed")
	}
	if body.ExpiresIn <= 0 {
		body.ExpiresIn = 300
	}
	exchangeMu.Lock()
	if len(exchangeCache) > 10_000 {
		clear(exchangeCache)
	}
	exchangeCache[key] = cachedToken{token: body.AccessToken, expires: time.Now().Add(time.Duration(body.ExpiresIn) * time.Second)}
	exchangeMu.Unlock()
	return body.AccessToken, nil
}
