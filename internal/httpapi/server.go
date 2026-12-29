// Package httpapi is the REST API under /api and, in production, the server
// of the built SPA. See docs/api.md for the contract.
package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/forzenson/transformator/internal/ai"
	"github.com/forzenson/transformator/internal/config"
	"github.com/forzenson/transformator/internal/db"
	"github.com/forzenson/transformator/internal/garmin"
	"github.com/forzenson/transformator/internal/secret"
	"github.com/google/uuid"
)

type Server struct {
	cfg    config.Config
	pool   *pgxpool.Pool
	q      *db.Queries
	ai     ai.Provider
	google GoogleVerifier // nil: no Google sign-in
	garmin *secret.Box    // nil: Garmin keys cannot be saved

	garminAPI   *garmin.Client
	garminCache garminCache
}

func New(cfg config.Config, pool *pgxpool.Pool, provider ai.Provider) *Server {
	s := &Server{
		cfg: cfg, pool: pool, q: db.New(pool), ai: provider,
		garminAPI: garmin.New(cfg.GarminAPIURL), garminCache: garminCache{m: map[uuid.UUID]garminEntry{}},
	}
	if cfg.GoogleClientID != "" {
		s.google = newGoogleVerifier(cfg.GoogleClientID)
	}
	if cfg.GarminKeySecret != "" {
		// config.Load has checked the key.
		s.garmin, _ = secret.New(cfg.GarminKeySecret)
	}
	return s
}

// WithGoogle replaces the Google token verifier (tests).
func (s *Server) WithGoogle(v GoogleVerifier) *Server {
	s.google = v
	return s
}

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		if err := s.pool.Ping(r.Context()); err != nil {
			http.Error(w, "db down", http.StatusServiceUnavailable)
			return
		}
		w.Write([]byte("ok"))
	})

	mux.HandleFunc("GET /api/config", s.publicConfig)
	mux.HandleFunc("POST /api/auth/dev-login", s.devLogin)
	mux.HandleFunc("POST /api/auth/google", s.googleLogin)
	mux.HandleFunc("POST /api/auth/register", s.register)
	mux.HandleFunc("POST /api/auth/login", s.passwordLogin)
	// Pictures load in <img>, which sends no token; the path is only known to
	// signed-in users (Rating) and changes with every upload.
	mux.HandleFunc("GET /api/avatars/{id}/{version}", s.getAvatar)

	auth := func(h func(http.ResponseWriter, *http.Request, db.User)) http.Handler {
		return s.requireUser(h)
	}
	mux.Handle("GET /api/me", auth(s.me))
	mux.Handle("PATCH /api/me", auth(s.updateMe))
	mux.Handle("PUT /api/me/avatar", auth(s.setAvatar))
	mux.Handle("DELETE /api/me/avatar", auth(s.clearAvatar))
	mux.Handle("PUT /api/me/garmin", auth(s.setGarminKey))
	mux.Handle("DELETE /api/me/garmin", auth(s.clearGarminKey))
	mux.Handle("GET /api/me/garmin/activity", auth(s.garminActivity))

	mux.Handle("PUT /api/me/apple", auth(s.createAppleKey))
	mux.Handle("DELETE /api/me/apple", auth(s.clearAppleKey))
	mux.Handle("GET /api/me/apple", auth(s.listAppleDays))
	// The iPhone Shortcut signs in with the participant's own key.
	mux.HandleFunc("POST /api/health/apple", s.receiveAppleHealth)

	mux.Handle("GET /api/conversations", auth(s.listConversations))
	mux.Handle("POST /api/conversations", auth(s.createConversation))
	mux.Handle("DELETE /api/conversations/{id}", auth(s.deleteConversation))
	mux.Handle("GET /api/conversations/deleted", auth(s.listDeletedConversations))
	mux.Handle("POST /api/conversations/{id}/restore", auth(s.restoreConversation))
	mux.Handle("DELETE /api/conversations/{id}/forever", auth(s.deleteConversationForever))
	mux.Handle("GET /api/conversations/{id}/messages", auth(s.listMessages))
	mux.Handle("POST /api/conversations/{id}/messages", auth(s.postMessage))

	mux.Handle("GET /api/goals", auth(s.listGoals))
	mux.Handle("POST /api/goals", auth(s.createGoal))
	mux.Handle("GET /api/goals/{id}", auth(s.getGoal))
	mux.Handle("PATCH /api/goals/{id}", auth(s.updateGoal))
	mux.Handle("DELETE /api/goals/{id}", auth(s.deleteGoal))
	mux.Handle("POST /api/goals/{id}/complete", auth(s.completeGoal))
	mux.Handle("POST /api/goals/{id}/abandon", auth(s.abandonGoal))
	mux.Handle("POST /api/goals/{id}/extend", auth(s.extendGoal))
	mux.Handle("PUT /api/goals/{id}/visibility", auth(s.setVisibility))
	mux.Handle("GET /api/goals/{id}/proof/photo", auth(s.proofPhoto))

	mux.Handle("POST /api/goals/{id}/invite", auth(s.inviteToGoal))
	mux.Handle("POST /api/goals/{id}/join", auth(s.askToJoin))
	mux.Handle("POST /api/goals/{id}/leave", auth(s.leaveGoal))
	mux.Handle("POST /api/goals/{id}/finish-alone", auth(s.finishAlone))
	mux.Handle("GET /api/goal-requests", auth(s.listGoalRequests))
	mux.Handle("POST /api/goal-requests/{id}/accept", auth(s.acceptGoalRequest))
	mux.Handle("DELETE /api/goal-requests/{id}", auth(s.deleteGoalRequest))

	mux.Handle("GET /api/friends", auth(s.listFriends))
	mux.Handle("GET /api/people", auth(s.listPeople))
	mux.Handle("POST /api/friends", auth(s.askFriend))
	mux.Handle("POST /api/friends/{id}/accept", auth(s.acceptFriend))
	mux.Handle("DELETE /api/friends/{id}", auth(s.removeFriend))
	mux.Handle("PUT /api/blocks/{id}", auth(s.blockUser))
	mux.Handle("DELETE /api/blocks/{id}", auth(s.unblockUser))
	mux.Handle("GET /api/users/{username}", auth(s.findUser))

	mux.Handle("GET /api/categories", auth(s.listCategories))

	mux.Handle("GET /api/rating", auth(s.listRating))
	mux.Handle("GET /api/rating/{id}", auth(s.getParticipant))
	mux.Handle("PUT /api/achievements/{id}/reaction", auth(s.setReaction))

	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		writeError(w, http.StatusNotFound, "not_found", "no such endpoint")
	})
	if s.cfg.StaticDir != "" {
		mux.Handle("/", spa(s.cfg.StaticDir))
	}
	return logRequests(mux)
}

// spa serves the built web app and falls back to index.html so client-side
// routes (/goals/123, /rating/abc) load the app.
func spa(dir string) http.Handler {
	files := http.FileServer(http.Dir(dir))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := filepath.Join(dir, filepath.Clean("/"+r.URL.Path))
		if st, err := os.Stat(p); err == nil && !st.IsDir() {
			if strings.HasPrefix(r.URL.Path, "/assets/") {
				w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
			}
			files.ServeHTTP(w, r)
			return
		}
		w.Header().Set("Cache-Control", "no-cache")
		http.ServeFile(w, r, filepath.Join(dir, "index.html"))
	})
}

func logRequests(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		rw := &statusWriter{ResponseWriter: w, status: 200}
		next.ServeHTTP(rw, r)
		if r.URL.Path != "/healthz" {
			slog.Info("http", "method", r.Method, "path", r.URL.Path, "status", rw.status)
		}
	})
}

type statusWriter struct {
	http.ResponseWriter
	status int
}

func (w *statusWriter) WriteHeader(code int) {
	w.status = code
	w.ResponseWriter.WriteHeader(code)
}

type apiError struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, code, msg string) {
	writeJSON(w, status, map[string]apiError{"error": {Code: code, Message: msg}})
}

// internalError logs err and answers 500 without leaking it.
func internalError(w http.ResponseWriter, r *http.Request, err error) {
	if errors.Is(err, context.Canceled) {
		return
	}
	slog.Error("internal error", "path", r.URL.Path, "err", err)
	writeError(w, http.StatusInternalServerError, "internal", "something went wrong")
}

func decode(w http.ResponseWriter, r *http.Request, v any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		writeError(w, http.StatusBadRequest, "bad_json", err.Error())
		return false
	}
	return true
}

func isNotFound(err error) bool { return errors.Is(err, pgx.ErrNoRows) }
