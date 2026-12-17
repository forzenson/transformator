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

// devLogin creates a user with the given name and signs them in. It exists so
// the app can be built before real sign-in (e.g. Google) is chosen; it is off
// unless DEV_LOGIN_ENABLED=true.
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
	token := newToken()
	if err := s.q.CreateSession(r.Context(), db.CreateSessionParams{
		TokenHash: hashToken(token), UserID: user.ID, ExpiresAt: time.Now().Add(sessionTTL),
	}); err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"token": token, "user": toUser(user)})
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

func (s *Server) me(w http.ResponseWriter, r *http.Request, u db.User) {
	writeJSON(w, http.StatusOK, toUser(u))
}
