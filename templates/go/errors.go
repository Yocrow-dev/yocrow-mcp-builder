package main

import (
	"encoding/json"
	"fmt"
	"regexp"
)

var (
	labelledSecret = regexp.MustCompile(`(?i)(bearer|basic|token|key|secret|password)(["':=\s]+)[^\s"',}]+`)
	longSecret     = regexp.MustCompile(`[A-Za-z0-9_\-.]{40,}`)
)

// redact strips anything shaped like a credential before text reaches the agent or a log.
func redact(text string) string {
	return longSecret.ReplaceAllString(labelledSecret.ReplaceAllString(text, "$1$2[redacted]"), "[redacted]")
}

const maxResult = 10_000

// capped refuses a result that would flood the agent's context.
func capped(value any) error {
	encoded, err := json.Marshal(value)
	if err != nil {
		return err
	}
	if len(encoded) > maxResult {
		return fmt.Errorf("the result is %d characters, over the %d limit, narrow the query or lower limit", len(encoded), maxResult)
	}
	return nil
}
