package words

import (
	"strings"
	"sync"
)

// Count returns how often each word appears in one text.
func Count(text string) map[string]int {
	counts := make(map[string]int)
	for _, w := range strings.Fields(strings.ToLower(text)) {
		counts[w]++
	}
	return counts
}

// CountAll adds up the words of several texts, one goroutine per text.
func CountAll(texts []string) map[string]int {
	var (
		mu    sync.Mutex
		wg    sync.WaitGroup
		total = make(map[string]int)
	)
	for _, text := range texts {
		wg.Add(1)
		go func(t string) {
			defer wg.Done()
			counts := Count(t)
			mu.Lock()
			defer mu.Unlock()
			for w, n := range counts {
				total[w] += n
			}
		}(text)
	}
	wg.Wait()
	return total
}
