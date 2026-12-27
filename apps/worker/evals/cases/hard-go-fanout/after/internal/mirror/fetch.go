package mirror

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"

	"example.com/app/internal/config"
)

const maxBytes = 10 << 20

var errNoMirrors = errors.New("no mirrors configured")

type result struct {
	body []byte
	err  error
}

// Fetch asks every mirror at once and returns the first good answer.
func Fetch(ctx context.Context, cfg config.Config, path string) ([]byte, error) {
	if len(cfg.Mirrors) == 0 {
		return nil, errNoMirrors
	}
	ctx, cancel := context.WithTimeout(ctx, time.Duration(cfg.TimeoutSeconds)*time.Millisecond)
	defer cancel()

	results := make(chan result)
	for _, mirror := range cfg.Mirrors {
		go func(base string) {
			body, err := download(ctx, base+path)
			results <- result{body: body, err: err}
		}(mirror)
	}

	var lastErr error
	for range cfg.Mirrors {
		r := <-results
		if r.err == nil {
			return r.body, nil
		}
		lastErr = r.err
	}
	return nil, fmt.Errorf("all mirrors failed: %w", lastErr)
}

func download(ctx context.Context, url string) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("%s answered %d", url, resp.StatusCode)
	}
	return io.ReadAll(io.LimitReader(resp.Body, maxBytes))
}
