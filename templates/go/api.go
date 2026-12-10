package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"time"
)

var (
	baseURL    = os.Getenv("SAAS_API_URL")
	apiKey     = os.Getenv("SAAS_API_KEY")
	httpClient = &http.Client{Timeout: 15 * time.Second}
)

// call sends one request to the SaaS API and decodes the JSON response into out.
func call(ctx context.Context, method, path string, query url.Values, body, out any) error {
	if baseURL == "" || apiKey == "" {
		return errors.New("set SAAS_API_URL and SAAS_API_KEY")
	}
	target, err := url.JoinPath(baseURL, path)
	if err != nil {
		return err
	}
	if len(query) > 0 {
		target += "?" + query.Encode()
	}
	var reader io.Reader
	if body != nil {
		encoded, err := json.Marshal(body)
		if err != nil {
			return err
		}
		reader = bytes.NewReader(encoded)
	}
	request, err := http.NewRequestWithContext(ctx, method, target, reader)
	if err != nil {
		return err
	}
	request.Header.Set("Authorization", "Bearer "+apiKey)
	request.Header.Set("Content-Type", "application/json")
	response, err := httpClient.Do(request)
	if err != nil {
		return err
	}
	defer response.Body.Close()
	if response.StatusCode >= 400 {
		// The upstream message is what lets the agent correct its next call.
		detail, _ := io.ReadAll(io.LimitReader(response.Body, 500))
		return fmt.Errorf("%s: %s", response.Status, detail)
	}
	if out == nil || response.StatusCode == http.StatusNoContent {
		return nil
	}
	return json.NewDecoder(response.Body).Decode(out)
}
