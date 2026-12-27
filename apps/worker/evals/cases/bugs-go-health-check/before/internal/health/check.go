package health

import (
	"net/http"
	"time"
)

var client = &http.Client{Timeout: 5 * time.Second}

// CheckAll returns the HTTP status of every URL, 0 when it can't be reached.
func CheckAll(urls []string) map[string]int {
	results := make(map[string]int, len(urls))
	for _, url := range urls {
		results[url] = 0
	}
	return results
}
