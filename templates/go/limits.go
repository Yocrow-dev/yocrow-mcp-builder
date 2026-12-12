package main

import (
	"fmt"
	"os"
	"strconv"
	"sync"
	"time"
)

var (
	perMinute = envInt("RATE_LIMIT_PER_MINUTE", 60)
	limitMu   sync.Mutex
	windows   = map[string]*window{}
)

type window struct {
	start time.Time
	count int
}

// rateLimit counts calls per caller per minute.
// Counts are kept in memory, so each server instance limits on its own. Use a shared store such as Redis when running several instances.
func rateLimit(caller string) error {
	limitMu.Lock()
	defer limitMu.Unlock()
	now := time.Now()
	current, ok := windows[caller]
	if !ok || now.Sub(current.start) >= time.Minute {
		if len(windows) > 10_000 {
			clear(windows)
		}
		windows[caller] = &window{start: now, count: 1}
		return nil
	}
	current.count++
	if current.count > perMinute {
		wait := int(current.start.Add(time.Minute).Sub(now).Seconds()) + 1
		return fmt.Errorf("rate limit of %d calls per minute reached, retry in %d seconds", perMinute, wait)
	}
	return nil
}

func envInt(name string, fallback int) int {
	if value, err := strconv.Atoi(os.Getenv(name)); err == nil && value > 0 {
		return value
	}
	return fallback
}
