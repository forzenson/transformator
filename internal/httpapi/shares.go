package httpapi

import (
	"crypto/rand"
	"encoding/base64"
	"net/http"
	"strings"

	"github.com/google/uuid"

	"github.com/forzenson/transformator/internal/db"
)

func newShareToken() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

// createShare makes a read-only public link to one of the user's goals or
// folders. Anyone with the link sees it until the owner revokes it.
func (s *Server) createShare(w http.ResponseWriter, r *http.Request, u db.User) {
	var in struct {
		GoalID   *uuid.UUID `json:"goal_id"`
		FolderID *uuid.UUID `json:"folder_id"`
	}
	if !decode(w, r, &in) {
		return
	}
	if (in.GoalID == nil) == (in.FolderID == nil) {
		writeError(w, http.StatusBadRequest, "invalid", "give exactly one of goal_id and folder_id")
		return
	}
	ctx := r.Context()
	if in.GoalID != nil {
		if _, err := s.q.GetGoal(ctx, db.GetGoalParams{ID: *in.GoalID, OwnerID: u.ID}); err != nil {
			if isNotFound(err) {
				writeError(w, http.StatusNotFound, "not_found", "no such goal")
			} else {
				internalError(w, r, err)
			}
			return
		}
	} else if _, err := s.q.GetFolder(ctx, db.GetFolderParams{ID: *in.FolderID, OwnerID: u.ID}); err != nil {
		if isNotFound(err) {
			writeError(w, http.StatusNotFound, "not_found", "no such folder")
		} else {
			internalError(w, r, err)
		}
		return
	}
	sh, err := s.q.CreateShare(ctx, db.CreateShareParams{
		Token: newShareToken(), OwnerID: u.ID, GoalID: in.GoalID, FolderID: in.FolderID,
	})
	if err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{
		"token": sh.Token,
		"url":   s.origin(r) + "/s/" + sh.Token,
	})
}

func (s *Server) revokeShare(w http.ResponseWriter, r *http.Request, u db.User) {
	n, err := s.q.RevokeShare(r.Context(), db.RevokeShareParams{Token: r.PathValue("token"), OwnerID: u.ID})
	if err != nil {
		internalError(w, r, err)
		return
	}
	if n == 0 {
		writeError(w, http.StatusNotFound, "not_found", "no such share")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// getPublicShare needs no sign-in: the token is the permission.
func (s *Server) getPublicShare(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	sh, err := s.q.GetActiveShare(ctx, r.PathValue("token"))
	if isNotFound(err) {
		writeError(w, http.StatusNotFound, "not_found", "this link was revoked or never existed")
		return
	}
	if err != nil {
		internalError(w, r, err)
		return
	}
	owner, err := s.q.GetUser(ctx, sh.OwnerID)
	if err != nil {
		internalError(w, r, err)
		return
	}
	if sh.GoalID != nil {
		g, err := s.q.GetGoalByID(ctx, *sh.GoalID)
		if err != nil {
			internalError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"kind": "goal", "owner": owner.DisplayName, "goal": toGoal(g)})
		return
	}
	f, err := s.q.GetFolderByID(ctx, *sh.FolderID)
	if err != nil {
		internalError(w, r, err)
		return
	}
	gs, err := s.q.ListGoalsInFolder(ctx, &f.ID)
	if err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"kind":   "folder",
		"owner":  owner.DisplayName,
		"folder": Folder{ID: f.ID, Name: f.Name, GoalCount: int32(len(gs)), CreatedAt: f.CreatedAt},
		"goals":  toGoals(gs),
	})
}

// origin is where share links point: PUBLIC_BASE_URL, or else the origin the
// request came in on (Cloud Run terminates TLS and sets X-Forwarded-Proto).
func (s *Server) origin(r *http.Request) string {
	if s.cfg.PublicBaseURL != "" {
		return strings.TrimRight(s.cfg.PublicBaseURL, "/")
	}
	scheme := "http"
	if r.TLS != nil || r.Header.Get("X-Forwarded-Proto") == "https" {
		scheme = "https"
	}
	return scheme + "://" + r.Host
}
