package httpapi

import (
	"net/http"

	"github.com/forzenson/transformator/internal/db"
)

// listRating ranks every participant who has a scored goal by the points of
// their done goals. Ties share a rank.
func (s *Server) listRating(w http.ResponseWriter, r *http.Request, _ db.User) {
	rows, err := s.q.ListRating(r.Context())
	if err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"participants": toParticipants(rows)})
}

func toParticipants(rows []db.ListRatingRow) []Participant {
	out := make([]Participant, 0, len(rows))
	for i, row := range rows {
		rank := i + 1
		if i > 0 && row.Points == rows[i-1].Points {
			rank = out[i-1].Rank
		}
		out = append(out, Participant{
			ID: row.ID, DisplayName: row.DisplayName, AvatarURL: avatarURL(row.ID, row.AvatarUrl, row.AvatarSetAt),
			GoalsPrivate: !row.GoalsPublic, Rank: rank,
			Points: row.Points, Completed: row.Completed, Active: row.Active,
		})
	}
	return out
}

// getParticipant shows one participant's card: their place in the Rating and
// their done goals. Active goals stay private, and so do all achievements of
// a participant who made their goals private (except to themselves).
func (s *Server) getParticipant(w http.ResponseWriter, r *http.Request, u db.User) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	rows, err := s.q.ListRating(r.Context())
	if err != nil {
		internalError(w, r, err)
		return
	}
	var found *Participant
	for _, p := range toParticipants(rows) {
		if p.ID == id {
			found = &p
			break
		}
	}
	if found == nil {
		writeError(w, http.StatusNotFound, "not_found", "no such participant")
		return
	}
	out := []Achievement{}
	if found.GoalsPrivate && id != u.ID {
		writeJSON(w, http.StatusOK, map[string]any{"participant": found, "achievements": out})
		return
	}
	as, err := s.q.ListAchievements(r.Context(), id)
	if err != nil {
		internalError(w, r, err)
		return
	}
	for _, a := range as {
		out = append(out, Achievement{ID: a.ID, Title: a.Title, Category: a.Category, Points: a.Points, CompletedAt: a.CompletedAt})
	}
	writeJSON(w, http.StatusOK, map[string]any{"participant": found, "achievements": out})
}
