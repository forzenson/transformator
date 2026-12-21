package httpapi

import (
	"encoding/json"
	"fmt"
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
	var category *string
	if c := strings.TrimSpace(r.URL.Query().Get("category")); c != "" {
		category = &c
	}
	gs, err := s.q.ListGoals(r.Context(), db.ListGoalsParams{OwnerID: u.ID, Category: category})
	if err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"goals": toGoals(gs)})
}

func (s *Server) listCategories(w http.ResponseWriter, r *http.Request, u db.User) {
	cs, err := s.q.ListCategories(r.Context(), u.ID)
	if err != nil {
		internalError(w, r, err)
		return
	}
	if cs == nil {
		cs = []string{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"categories": cs})
}

// cleanCategory trims a category and reports whether it fits.
func cleanCategory(c string) (string, bool) {
	c = strings.TrimSpace(c)
	return c, len([]rune(c)) <= 60
}

func (s *Server) createGoal(w http.ResponseWriter, r *http.Request, u db.User) {
	var in struct {
		Title       string  `json:"title"`
		Description string  `json:"description"`
		TargetDate  *string `json:"target_date"`
		Category    string  `json:"category"`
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
	category, ok := cleanCategory(in.Category)
	if !ok {
		writeError(w, http.StatusBadRequest, "invalid", "category must be at most 60 characters")
		return
	}
	// A goal added by hand earns no points: points come from the coach, who
	// checks that the goal is realistic first.
	g, err := s.q.CreateGoal(r.Context(), db.CreateGoalParams{
		OwnerID: u.ID, Category: category, Title: in.Title, Description: in.Description, TargetDate: date,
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
	out := toGoal(g)
	if g.Status == "done" {
		pr, err := s.q.GetProof(r.Context(), db.GetProofParams{GoalID: id, OwnerID: u.ID})
		if err != nil && !isNotFound(err) {
			internalError(w, r, err)
			return
		}
		if err == nil {
			out.Proof = &Proof{Text: pr.Text, HasPhoto: pr.HasPhoto}
		}
	}
	writeJSON(w, http.StatusOK, out)
}

// updateGoal applies a partial update. For target_date an explicit null
// clears the value and a missing key leaves it alone. Points are not
// editable: the coach sets them, and changing the title, description or
// deadline of a scored goal drops them to 0.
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
			writeError(w, http.StatusBadRequest, "invalid", "status changes only through /complete or /abandon")
			return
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
		case "steps":
			// null leaves the steps as they are, like the other fields.
			if err = json.Unmarshal(val, &p.Steps); err == nil && p.Steps != nil {
				var ok bool
				if p.Steps, ok = cleanSteps(p.Steps); !ok {
					writeError(w, http.StatusBadRequest, "invalid", fmt.Sprintf("steps: at most %d, each 1–%d characters", maxSteps, maxStepLen))
					return
				}
			}
		case "steps_done":
			err = json.Unmarshal(val, &p.StepsDone)
		case "category":
			err = json.Unmarshal(val, &p.Category)
			if err == nil && p.Category != nil {
				c, ok := cleanCategory(*p.Category)
				if !ok {
					writeError(w, http.StatusBadRequest, "invalid", "category must be at most 60 characters")
					return
				}
				p.Category = &c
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
	if p.StepsDone != nil && p.Steps != nil && len(p.StepsDone) != len(p.Steps) {
		writeError(w, http.StatusBadRequest, "invalid", "steps_done needs one entry per step")
		return
	}
	g, err := s.q.UpdateGoal(r.Context(), p)
	if isNotFound(err) {
		s.notActive(w, r, id, u, p.StepsDone != nil)
		return
	}
	if err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, toGoal(g))
}

// notActive answers a change to a goal that is not the user's (404), whose
// ticks no longer match its steps (409 steps_changed) or that is no longer
// active (409: done and abandoned goals stay as they are).
func (s *Server) notActive(w http.ResponseWriter, r *http.Request, id uuid.UUID, u db.User, ticks bool) {
	g, err := s.q.GetGoal(r.Context(), db.GetGoalParams{ID: id, OwnerID: u.ID})
	switch {
	case isNotFound(err):
		writeError(w, http.StatusNotFound, "not_found", "no such goal")
	case err != nil:
		internalError(w, r, err)
	case ticks && g.Status == "active":
		writeError(w, http.StatusConflict, "steps_changed", "the steps changed meanwhile: reload the goal")
	default:
		writeError(w, http.StatusConflict, "not_active", "this goal is finished and can no longer change")
	}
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

const (
	maxSteps   = 10
	maxStepLen = 300
)

// cleanSteps trims each step and checks the limits.
func cleanSteps(steps []string) ([]string, bool) {
	if len(steps) > maxSteps {
		return nil, false
	}
	out := make([]string, len(steps))
	for i, st := range steps {
		t := strings.TrimSpace(st)
		if t == "" || len([]rune(t)) > maxStepLen {
			return nil, false
		}
		out[i] = t
	}
	return out, true
}

// coachSteps fits the coach's steps to the limits a participant edits them
// under: trimmed, empty ones dropped, each cut to maxStepLen, at most maxSteps.
func coachSteps(steps []string) []string {
	out := []string{}
	for _, st := range steps {
		t := strings.TrimSpace(st)
		if rs := []rune(t); len(rs) > maxStepLen {
			t = strings.TrimSpace(string(rs[:maxStepLen]))
		}
		if t != "" && len(out) < maxSteps {
			out = append(out, t)
		}
	}
	return out
}
