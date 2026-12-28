package httpapi

import (
	"errors"
	"net/http"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/forzenson/transformator/internal/db"
)

// listRating ranks every participant who has a scored goal by the points of
// their done goals. Ties share a rank.
func (s *Server) listRating(w http.ResponseWriter, r *http.Request, u db.User) {
	rows, err := s.q.ListRating(r.Context(), u.ID)
	if err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"participants": toParticipants(rows)})
}

// toParticipants leaves out people hidden from the viewer; their place stays
// empty.
func toParticipants(rows []db.ListRatingRow) []Participant {
	out := make([]Participant, 0, len(rows))
	rank := 0
	for i, row := range rows {
		if i == 0 || row.Points != rows[i-1].Points {
			rank = i + 1
		}
		if row.Hidden {
			continue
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
// their scored goals, in progress first, then done. A participant who made
// their goals private shows none of them (except to themselves). A friend has a
// card even before their first scored goal, with rank 0.
func (s *Server) getParticipant(w http.ResponseWriter, r *http.Request, u db.User) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	person, err := s.q.GetUser(r.Context(), id)
	if isNotFound(err) {
		writeError(w, http.StatusNotFound, "not_found", "no such participant")
		return
	}
	if err != nil {
		internalError(w, r, err)
		return
	}
	relation, _, err := s.relation(r, u, person)
	if err != nil {
		internalError(w, r, err)
		return
	}
	rows, err := s.q.ListRating(r.Context(), u.ID)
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
	if found == nil && relation == "friend" {
		found = &Participant{
			ID: id, DisplayName: person.DisplayName, AvatarURL: avatarURL(id, person.AvatarUrl, person.AvatarSetAt),
			GoalsPrivate: !person.GoalsPublic,
		}
	}
	if found == nil {
		writeError(w, http.StatusNotFound, "not_found", "no such participant")
		return
	}
	out := []Achievement{}
	if found.GoalsPrivate && id != u.ID {
		writeJSON(w, http.StatusOK, map[string]any{"participant": found, "relation": relation, "achievements": out})
		return
	}
	as, err := s.q.ListAchievements(r.Context(), db.ListAchievementsParams{Viewer: u.ID, Participant: id})
	if err != nil {
		internalError(w, r, err)
		return
	}
	for _, a := range as {
		out = append(out, Achievement{
			ID: a.ID, Title: a.Title, Category: a.Category, Points: a.Points, Status: a.Status, CompletedAt: a.CompletedAt,
			Reactions: Reactions{Up: a.Ups, Poop: a.Poops, Mine: a.Mine},
			Partner:   toPerson(a.OtherID, a.OtherName, a.OtherAvatarUrl, a.OtherAvatarSetAt),
			Join:      joinState(a, u.ID, relation == "friend"),
		})
		if a.TargetDate != nil {
			d := a.TargetDate.Format(dateLayout)
			out[len(out)-1].TargetDate = &d
		}
		if a.ProofText != "" {
			out[len(out)-1].Proof = &Proof{Text: a.ProofText, HasPhoto: a.ProofPhoto}
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"participant": found, "relation": relation, "achievements": out})
}

func joinState(a db.ListAchievementsRow, viewer uuid.UUID, friend bool) string {
	switch {
	case a.Status != "active" || a.OtherID != nil || a.OwnerID == viewer:
		return ""
	case a.Request == "ask":
		return "asked"
	case a.Request == "invite":
		return "invited"
	case !friend:
		return ""
	default:
		return "open"
	}
}

// setReaction gives, switches or takes back the user's reaction to someone
// else's achievement: kind is "up", "poop", or "" to take it back. Only
// achievements visible in the Rating take reactions; taking one back always
// works. Reactions never change points.
func (s *Server) setReaction(w http.ResponseWriter, r *http.Request, u db.User) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var in struct {
		Kind string `json:"kind"`
	}
	if !decode(w, r, &in) {
		return
	}
	if in.Kind != "" && in.Kind != "up" && in.Kind != "poop" {
		writeError(w, http.StatusBadRequest, "invalid", "kind must be up, poop or empty")
		return
	}
	_, err := s.q.GetReactable(r.Context(), db.GetReactableParams{GoalID: id, Reactor: u.ID})
	visible := err == nil
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		internalError(w, r, err)
		return
	}
	switch {
	case in.Kind == "":
		if err := s.q.DeleteReaction(r.Context(), db.DeleteReactionParams{GoalID: id, UserID: u.ID}); err != nil {
			internalError(w, r, err)
			return
		}
		if !visible { // taken back, but its counts are not the user's to see
			writeJSON(w, http.StatusOK, Reactions{})
			return
		}
	case !visible:
		writeError(w, http.StatusNotFound, "not_found", "no such achievement to react to")
		return
	default:
		if err := s.q.PutReaction(r.Context(), db.PutReactionParams{GoalID: id, UserID: u.ID, Kind: in.Kind}); err != nil {
			internalError(w, r, err)
			return
		}
	}
	c, err := s.q.CountReactions(r.Context(), db.CountReactionsParams{Viewer: u.ID, GoalID: id})
	if err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, Reactions{Up: c.Ups, Poop: c.Poops, Mine: c.Mine})
}
