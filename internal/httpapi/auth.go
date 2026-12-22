package httpapi

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"net/http"
	"strings"
	"time"

	"github.com/forzenson/transformator/internal/db"
)

const sessionTTL = 30 * 24 * time.Hour

func newToken() string {
	b := make([]byte, 32)
	_, _ = rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

func hashToken(t string) []byte {
	h := sha256.Sum256([]byte(t))
	return h[:]
}

// devLogin creates a user with the given name and signs them in. It is for
// local development and tests; it is off unless DEV_LOGIN_ENABLED=true.
func (s *Server) devLogin(w http.ResponseWriter, r *http.Request) {
	if !s.cfg.DevLoginEnabled {
		writeError(w, http.StatusNotFound, "not_found", "dev login is disabled")
		return
	}
	var in struct {
		DisplayName string `json:"display_name"`
	}
	if !decode(w, r, &in) {
		return
	}
	name := strings.TrimSpace(in.DisplayName)
	if name == "" || len([]rune(name)) > 80 {
		writeError(w, http.StatusBadRequest, "invalid", "display_name must be 1–80 characters")
		return
	}
	user, err := s.q.CreateUser(r.Context(), name)
	if err != nil {
		internalError(w, r, err)
		return
	}
	s.startSession(w, r, user, true)
}

func (s *Server) requireUser(h func(http.ResponseWriter, *http.Request, db.User)) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		token, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		if !ok || token == "" {
			writeError(w, http.StatusUnauthorized, "unauthenticated", "sign in first")
			return
		}
		user, err := s.q.GetSessionUser(r.Context(), hashToken(token))
		if isNotFound(err) {
			writeError(w, http.StatusUnauthorized, "unauthenticated", "session expired")
			return
		}
		if err != nil {
			internalError(w, r, err)
			return
		}
		h(w, r, user)
	})
}
