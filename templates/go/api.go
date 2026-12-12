package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math/rand/v2"
	"net/http"
	"net/url"
	"os"
	"slices"
	"strconv"
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

const (
	retries = 2
	maxWait = 10 * time.Second
)

var (
	baseURL    = os.Getenv("SAAS_API_URL")
	apiKey     = os.Getenv("SAAS_API_KEY")
	httpClient = &http.Client{Timeout: 15 * time.Second}
)

// call sends one request to the SaaS API for the caller of req and decodes the JSON response into out.
func call(ctx context.Context, req *mcp.CallToolRequest, method, path string, query url.Values, body, out any) error {
	if baseURL == "" {
		return errors.New("set SAAS_API_URL")
	}
	if err := rateLimit(callerID(req)); err != nil {
		return err
	}
	token, err := credential(ctx, callerToken(req))
	if err != nil {
		return err
	}
	target, err := url.JoinPath(baseURL, path)
	if err != nil {
		return err
	}
	if len(query) > 0 {
		target += "?" + query.Encode()
	}
	var payload []byte
	if body != nil {
		if payload, err = json.Marshal(body); err != nil {
			return err
		}
	}
	read := method == http.MethodGet

	for attempt := 0; ; attempt++ {
		request, err := http.NewRequestWithContext(ctx, method, target, bytes.NewReader(payload))
		if err != nil {
			return err
		}
		request.Header.Set("Authorization", "Bearer "+token)
		request.Header.Set("Content-Type", "application/json")
		response, err := httpClient.Do(request)
		if err != nil {
			var timeout interface{ Timeout() bool }
			timedOut := errors.As(err, &timeout) && timeout.Timeout()
			if read && !timedOut && attempt < retries {
				time.Sleep(backoff(attempt))
				continue
			}
			if read {
				return errors.New("the API did not respond")
			}
			return errors.New("the API did not respond, the change may or may not have been applied")
		}
		if response.StatusCode < 400 {
			defer response.Body.Close()
			if out == nil || response.StatusCode == http.StatusNoContent {
				return nil
			}
			return json.NewDecoder(response.Body).Decode(out)
		}
		// A 429 means nothing ran, so even writes may retry. Other failures retry only for reads.
		retryable := response.StatusCode == http.StatusTooManyRequests || (read && slices.Contains([]int{502, 503, 504}, response.StatusCode))
		wait := retryAfter(response, attempt)
		if retryable && attempt < retries && wait <= maxWait {
			response.Body.Close()
			time.Sleep(wait)
			continue
		}
		// The upstream message is what lets the agent correct its next call.
		detail, _ := io.ReadAll(io.LimitReader(response.Body, 500))
		response.Body.Close()
		return fmt.Errorf("%s: %s", response.Status, redact(string(detail)))
	}
}

func retryAfter(response *http.Response, attempt int) time.Duration {
	value := response.Header.Get("Retry-After")
	if seconds, err := strconv.Atoi(value); err == nil {
		return time.Duration(seconds) * time.Second
	}
	if at, err := http.ParseTime(value); err == nil {
		return max(0, time.Until(at))
	}
	return backoff(attempt)
}

func backoff(attempt int) time.Duration {
	return time.Duration(500<<attempt)*time.Millisecond + time.Duration(rand.IntN(250))*time.Millisecond
}
