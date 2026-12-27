package words

import "strings"

// Count returns how often each word appears in one text.
func Count(text string) map[string]int {
	counts := make(map[string]int)
	for _, w := range strings.Fields(strings.ToLower(text)) {
		counts[w]++
	}
	return counts
}
