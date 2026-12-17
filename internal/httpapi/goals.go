package httpapi

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/forzenson/transformator/internal/db"
)

func pathID(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	id, err := uuid.Parse(r.PathValue("id"))
	if err != nil {
		writeError(w, http.StatusNotFound, "not_found", "not found")
		return uuid.Nil, false
	}
	return id, true
}

// ownsFolder reports whether folder id belongs to user, answering 400 if not.
func (s *Server) ownsFolder(ctx context.Context, w http.ResponseWriter, r *http.Request, id, user uuid.UUID) bool {
	_, err := s.q.GetFolder(ctx, db.GetFolderParams{ID: id, OwnerID: user})
	if isNotFound(err) {
		writeError(w, http.StatusBadRequest, "invalid", "folder_id: no such folder")
		return false
	}
	if err != nil {
		internalError(w, r, err)
		return false
	}
	return true
}

func parseDate(s *string) (*time.Time, bool) {
	if s == nil {
		return nil, true
	}
	t, err := time.Parse(dateLayout, *s)
	if err != nil {
		return nil, false
	}
	return &t, true
}

func (s *Server) listGoals(w http.ResponseWriter, r *http.Request, u db.User) {
	var folder *uuid.UUID
	if f := r.URL.Query().Get("folder_id"); f != "" {
		id, err := uuid.Parse(f)
		if err != nil {
			writeError(w, http.StatusBadRequest, "invalid", "folder_id")
			return
		}
		folder = &id
	}
	gs, err := s.q.ListGoals(r.Context(), db.ListGoalsParams{OwnerID: u.ID, FolderID: folder})
	if err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"goals": toGoals(gs)})
}

func (s *Server) createGoal(w http.ResponseWriter, r *http.Request, u db.User) {
	var in struct {
		Title       string     `json:"title"`
		Description string     `json:"description"`
		TargetDate  *string    `json:"target_date"`
		FolderID    *uuid.UUID `json:"folder_id"`
	}
	if !decode(w, r, &in) {
		return
	}
	in.Title = strings.TrimSpace(in.Title)
	if in.Title == "" || len([]rune(in.Title)) > 200 {
		writeError(w, http.StatusBadRequest, "invalid", "title must be 1–200 characters")
		return
	}
	date, ok := parseDate(in.TargetDate)
	if !ok {
		writeError(w, http.StatusBadRequest, "invalid", "target_date must be YYYY-MM-DD")
		return
	}
	if in.FolderID != nil && !s.ownsFolder(r.Context(), w, r, *in.FolderID, u.ID) {
		return
	}
	g, err := s.q.CreateGoal(r.Context(), db.CreateGoalParams{
		OwnerID: u.ID, FolderID: in.FolderID, Title: in.Title, Description: in.Description, TargetDate: date,
	})
	if err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, toGoal(g))
}

func (s *Server) getGoal(w http.ResponseWriter, r *http.Request, u db.User) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	g, err := s.q.GetGoal(r.Context(), db.GetGoalParams{ID: id, OwnerID: u.ID})
	if isNotFound(err) {
		writeError(w, http.StatusNotFound, "not_found", "no such goal")
		return
	}
	if err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, toGoal(g))
}

// updateGoal applies a partial update. For target_date and folder_id, an
// explicit null clears the value and a missing key leaves it alone.
func (s *Server) updateGoal(w http.ResponseWriter, r *http.Request, u db.User) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var raw map[string]json.RawMessage
	r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
	if err := json.NewDecoder(r.Body).Decode(&raw); err != nil {
		writeError(w, http.StatusBadRequest, "bad_json", err.Error())
		return
	}
	p := db.UpdateGoalParams{ID: id, OwnerID: u.ID}
	for key, val := range raw {
		var err error
		switch key {
		case "title":
			err = json.Unmarshal(val, &p.Title)
			if err == nil && p.Title != nil {
				t := strings.TrimSpace(*p.Title)
				if t == "" || len([]rune(t)) > 200 {
					writeError(w, http.StatusBadRequest, "invalid", "title must be 1–200 characters")
					return
				}
				p.Title = &t
			}
		case "description":
			err = json.Unmarshal(val, &p.Description)
		case "status":
			err = json.Unmarshal(val, &p.Status)
			if err == nil && p.Status != nil && *p.Status != "active" && *p.Status != "done" && *p.Status != "archived" {
				writeError(w, http.StatusBadRequest, "invalid", "status must be active, done or archived")
				return
			}
		case "target_date":
			var d *string
			if err = json.Unmarshal(val, &d); err == nil {
				var ok bool
				if p.TargetDate, ok = parseDate(d); !ok {
					writeError(w, http.StatusBadRequest, "invalid", "target_date must be YYYY-MM-DD")
					return
				}
				p.SetTargetDate = true
			}
		case "folder_id":
			if err = json.Unmarshal(val, &p.FolderID); err == nil {
				if p.FolderID != nil && !s.ownsFolder(r.Context(), w, r, *p.FolderID, u.ID) {
					return
				}
				p.SetFolderID = true
			}
		default:
			writeError(w, http.StatusBadRequest, "invalid", "unknown field "+key)
			return
		}
		if err != nil {
			writeError(w, http.StatusBadRequest, "invalid", key+": "+err.Error())
			return
		}
	}
	g, err := s.q.UpdateGoal(r.Context(), p)
	if isNotFound(err) {
		writeError(w, http.StatusNotFound, "not_found", "no such goal")
		return
	}
	if err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, toGoal(g))
}

func (s *Server) deleteGoal(w http.ResponseWriter, r *http.Request, u db.User) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	n, err := s.q.DeleteGoal(r.Context(), db.DeleteGoalParams{ID: id, OwnerID: u.ID})
	if err != nil {
		internalError(w, r, err)
		return
	}
	if n == 0 {
		writeError(w, http.StatusNotFound, "not_found", "no such goal")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
