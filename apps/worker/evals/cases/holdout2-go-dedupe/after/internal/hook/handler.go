package hook

import (
	"io"
	"net/http"
)

const maxBody = 1 << 20

// Handler receives deliveries from the source system.
type Handler struct {
	Process func(body []byte) error
	seen    map[string]bool
}

// New returns a handler that processes every delivery once.
func New(process func(body []byte) error) *Handler {
	return &Handler{Process: process, seen: make(map[string]bool)}
}

func (h *Handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	id := r.Header.Get("X-Delivery-Id")
	if id == "" {
		http.Error(w, "missing delivery id", http.StatusBadRequest)
		return
	}
	if h.seen[id] {
		w.WriteHeader(http.StatusOK)
		return
	}

	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBody))
	if err != nil {
		http.Error(w, "body too large", http.StatusRequestEntityTooLarge)
		return
	}
	if err := h.Process(body); err != nil {
		http.Error(w, "try again", http.StatusInternalServerError)
		return
	}
	h.seen[id] = true
	w.WriteHeader(http.StatusOK)
}
