package health

import (
	"net/http"
	"sync"
	"time"
)

var client = &http.Client{Timeout: 5 * time.Second}

// CheckAll returns the HTTP status of every URL, 0 when it can't be reached.
func CheckAll(urls []string) map[string]int {
	results := make(map[string]int, len(urls))
	var wg sync.WaitGroup
	for _, url := range urls {
		wg.Add(1)
		go func(target string) {
			defer wg.Done()
			results[target] = status(target)
		}(url)
	}
	wg.Wait()
	return results
}

func status(url string) int {
	resp, err := client.Get(url)
	if err != nil {
		return 0
	}
	return resp.StatusCode
}
