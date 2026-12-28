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
	gs, err := s.q.ListGoals(r.Context(), db.ListGoalsParams{UserID: u.ID, Category: category})
	if err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"goals": toGoals(gs, u.ID)})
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
		Visibility  *string `json:"visibility"`
	}
	if !decode(w, r, &in) || !validVisibility(w, in.Visibility) {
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
		Visibility: in.Visibility,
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
	// Someone who still has the shared goal open after the two parted gets
	// the copy that is theirs since.
	if copied, err := s.q.GetPartedCopy(r.Context(), db.GetPartedCopyParams{ID: id, UserID: u.ID}); err == nil {
		id = copied
	} else if !isNotFound(err) {
		internalError(w, r, err)
		return
	}
	s.writeGoal(w, r, id, u)
}

// writeGoal answers with the goal as the user sees it now, with its proofs.
func (s *Server) writeGoal(w http.ResponseWriter, r *http.Request, id uuid.UUID, u db.User) {
	g, err := s.q.GetGoal(r.Context(), db.GetGoalParams{ID: id, UserID: u.ID})
	if isNotFound(err) {
		writeError(w, http.StatusNotFound, "not_found", "no such goal")
		return
	}
	if err != nil {
		internalError(w, r, err)
		return
	}
	out := toSharedGoal(g, u.ID)
	proofs, err := s.q.ListProofs(r.Context(), db.ListProofsParams{GoalID: id, UserID: u.ID})
	if err != nil {
		internalError(w, r, err)
		return
	}
	for _, p := range proofs {
		if p.UserID == nil || *p.UserID == u.ID {
			out.Proof = &Proof{Text: p.Text, HasPhoto: p.HasPhoto}
		} else {
			out.PartnerProof = &Proof{Text: p.Text, HasPhoto: p.HasPhoto}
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
	p := db.UpdateGoalParams{ID: id, UserID: u.ID}
	var tick *stepTick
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
		case "tick":
			err = json.Unmarshal(val, &tick)
		case "base":
			var b struct {
				Steps     []string `json:"steps"`
				StepsDone []bool   `json:"steps_done"`
			}
			err = json.Unmarshal(val, &b)
			p.BaseSteps, p.BaseDone = b.Steps, b.StepsDone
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
	var n int64
	var err error
	if tick != nil {
		if len(raw) > 1 {
			writeError(w, http.StatusBadRequest, "invalid", "send tick alone")
			return
		}
		n, err = s.q.TickStep(r.Context(), db.TickStepParams{ID: id, UserID: u.ID, Step: tick.Step, Text: tick.Text, Done: tick.Done})
	} else {
		n, err = s.q.UpdateGoal(r.Context(), p)
	}
	if err != nil {
		internalError(w, r, err)
		return
	}
	if n == 0 {
		details := p.Title != nil || p.Description != nil || p.Category != nil || p.SetTargetDate
		s.refusedChange(w, r, id, u, details)
		return
	}
	s.writeGoal(w, r, id, u)
}

// validVisibility answers 400 for anything but the three choices; nil, none
// made, is fine.
func validVisibility(w http.ResponseWriter, v *string) bool {
	if v == nil || *v == "everyone" || *v == "friends" || *v == "me" {
		return true
	}
	writeError(w, http.StatusBadRequest, "invalid", "visibility must be everyone, friends or me")
	return false
}

// setVisibility changes who sees a goal, a finished one too. Points stay.
func (s *Server) setVisibility(w http.ResponseWriter, r *http.Request, u db.User) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var in struct {
		Visibility string `json:"visibility"`
	}
	if !decode(w, r, &in) || !validVisibility(w, &in.Visibility) {
		return
	}
	n, err := s.q.SetGoalVisibility(r.Context(), db.SetGoalVisibilityParams{ID: id, OwnerID: u.ID, Visibility: in.Visibility})
	if err != nil {
		internalError(w, r, err)
		return
	}
	if n == 0 {
		if _, err := s.q.GetGoal(r.Context(), db.GetGoalParams{ID: id, UserID: u.ID}); err == nil {
			writeError(w, http.StatusForbidden, "owner_only", "only the person who made this goal can do that")
			return
		}
	}
	s.writeGoal(w, r, id, u)
}

// stepTick ticks or unticks one step: its number from 1, and its text as the
// user saw it, so a tick never lands on a step that moved meanwhile.
type stepTick struct {
	Step int32  `json:"step"`
	Text string `json:"text"`
	Done bool   `json:"done"`
}

// refusedChange says why a change to a goal was refused: it is not the user's
// (404), it is finished (409: done and abandoned goals stay as they are), one of
// its two people has finished it (409), only its owner may do that (403), or its
// steps changed meanwhile (409). what: the change is to the goal, not its steps.
func (s *Server) refusedChange(w http.ResponseWriter, r *http.Request, id uuid.UUID, u db.User, what bool) {
	g, err := s.q.GetGoal(r.Context(), db.GetGoalParams{ID: id, UserID: u.ID})
	switch {
	case isNotFound(err):
		writeError(w, http.StatusNotFound, "not_found", "no such goal")
	case err != nil:
		internalError(w, r, err)
	case g.Goal.Status != "active":
		writeError(w, http.StatusConflict, "not_active", "this goal is finished and can no longer change")
	case what && (g.Goal.OwnerDoneAt != nil || g.Goal.PartnerDoneAt != nil):
		writeError(w, http.StatusConflict, "already_done", "one of you has finished this goal, so it can no longer change")
	case what && g.Goal.OwnerID != u.ID:
		writeError(w, http.StatusForbidden, "owner_only", "only the person who made this goal can do that")
	default:
		writeError(w, http.StatusConflict, "steps_changed", "the steps changed meanwhile: reload the goal")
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
		if _, err := s.q.GetGoal(r.Context(), db.GetGoalParams{ID: id, UserID: u.ID}); err == nil {
			writeError(w, http.StatusConflict, "shared", "two people share this goal, so it cannot be deleted")
		} else if isNotFound(err) {
			writeError(w, http.StatusNotFound, "not_found", "no such goal")
		} else {
			internalError(w, r, err)
		}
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
