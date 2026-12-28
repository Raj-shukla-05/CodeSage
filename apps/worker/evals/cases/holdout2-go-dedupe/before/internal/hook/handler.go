package hook

import "net/http"

// Handler receives deliveries from the source system.
type Handler struct {
	Process func(body []byte) error
}

func (h *Handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.WriteHeader(http.StatusNotImplemented)
}
