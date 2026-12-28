package httpapi

import (
	"context"
	"net/http"
	"time"

	"github.com/google/uuid"

	"github.com/forzenson/transformator/internal/db"
)

// A goal can be done by two people: its owner and one partner. They share its
// steps, each finishes it with a proof of their own, and then each gets 1.5
// times the points. Either side proposes it, the other one accepts.

// Person is what everyone signed in may see of someone else.
type Person struct {
	ID          uuid.UUID `json:"id"`
	DisplayName string    `json:"display_name"`
	AvatarURL   string    `json:"avatar_url"`
}

func toPerson(id *uuid.UUID, name, avatar string, setAt *time.Time) *Person {
	if id == nil {
		return nil
	}
	return &Person{ID: *id, DisplayName: name, AvatarURL: avatarURL(*id, avatar, setAt)}
}

// GoalRequest is a proposal to do a goal together that waits for an answer.
type GoalRequest struct {
	ID uuid.UUID `json:"id"`
	// Kind: invite (the goal's owner proposes) or ask (the other person does).
	Kind string `json:"kind"`
	// Incoming: made to the user, who accepts or declines it.
	Incoming  bool               `json:"incoming"`
	Person    Person             `json:"person"` // the other side
	Goal      GoalRequestSubject `json:"goal"`
	CreatedAt time.Time          `json:"created_at"`
}

type GoalRequestSubject struct {
	ID       uuid.UUID `json:"id"`
	Title    string    `json:"title"`
	Category string    `json:"category"`
	// Visibility: the partner's card shows it as widely as the owner chose.
	Visibility string  `json:"visibility"`
	Points     int32   `json:"points"`      // of the whole goal
	PointsEach int32   `json:"points_each"` // for each of the two
	TargetDate *string `json:"target_date"`
}

// withPartner is what each of two people gets for a goal once both have
// finished it: 1.5 times its points, rounded up. The goal_members view counts
// the Rating the same way.
func withPartner(points int32) int32 { return (points*3 + 1) / 2 }

// canSignIn: whether the person can come back and answer a request. Accounts
// from the dev sign-in cannot once it is off.
func (s *Server) canSignIn(u db.User) bool {
	return u.GoogleSub != nil || u.PasswordHash != nil || s.cfg.DevLoginEnabled
}

func (s *Server) listGoalRequests(w http.ResponseWriter, r *http.Request, u db.User) {
	rows, err := s.q.ListGoalRequests(r.Context(), u.ID)
	if err != nil {
		internalError(w, r, err)
		return
	}
	out := make([]GoalRequest, 0, len(rows))
	for _, q := range rows {
		gr := GoalRequest{
			ID: q.ID, Kind: q.Kind, Incoming: (q.OwnerID == u.ID) == (q.Kind == "ask"),
			Person:    *toPerson(&q.OtherID, q.OtherName, q.OtherAvatarUrl, q.OtherAvatarSetAt),
			Goal:      GoalRequestSubject{ID: q.GoalID, Title: q.Title, Category: q.Category, Points: q.Points, Visibility: q.Visibility, PointsEach: withPartner(q.Points)},
			CreatedAt: q.CreatedAt,
		}
		if q.TargetDate != nil {
			d := q.TargetDate.Format(dateLayout)
			gr.Goal.TargetDate = &d
		}
		out = append(out, gr)
	}
	writeJSON(w, http.StatusOK, map[string]any{"requests": out})
}

// inviteToGoal: the owner proposes their goal to a friend.
func (s *Server) inviteToGoal(w http.ResponseWriter, r *http.Request, u db.User) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var in struct {
		UserID uuid.UUID `json:"user_id"`
	}
	if !decode(w, r, &in) {
		return
	}
	g, err := s.q.GetGoal(r.Context(), db.GetGoalParams{ID: id, UserID: u.ID})
	switch {
	case isNotFound(err):
		writeError(w, http.StatusNotFound, "not_found", "no such goal")
		return
	case err != nil:
		internalError(w, r, err)
		return
	case g.Goal.PartnerID != nil:
		writeError(w, http.StatusConflict, "shared", "this goal already has a partner")
		return
	case g.Goal.Status != "active":
		writeError(w, http.StatusConflict, "not_active", "this goal is finished and can no longer change")
		return
	case g.Goal.Parted:
		writeError(w, http.StatusConflict, "parted", "someone has already finished this goal with you, so it goes on alone")
		return
	case in.UserID == u.ID:
		writeError(w, http.StatusBadRequest, "invalid", "invite someone else")
		return
	}
	if rel, err := s.q.GetRelation(r.Context(), db.GetRelationParams{Viewer: u.ID, Person: in.UserID}); err == nil && rel.Relation != "friend" {
		writeError(w, http.StatusNotFound, "not_found", "only a friend can be invited")
		return
	} else if err != nil {
		internalError(w, r, err)
		return
	}
	n, err := s.q.InviteToGoal(r.Context(), db.InviteToGoalParams{GoalID: id, OwnerID: u.ID, Invitee: in.UserID})
	s.requested(w, r, n, err)
}

// askToJoin: a friend who sees a goal in the Rating proposes to do it together.
func (s *Server) askToJoin(w http.ResponseWriter, r *http.Request, u db.User) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	if _, err := s.q.GetJoinable(r.Context(), db.GetJoinableParams{GoalID: id, UserID: u.ID}); isNotFound(err) {
		writeError(w, http.StatusNotFound, "not_found", "no such goal to join")
		return
	} else if err != nil {
		internalError(w, r, err)
		return
	}
	n, err := s.q.AskToJoinGoal(r.Context(), db.AskToJoinGoalParams{GoalID: id, UserID: u.ID})
	s.requested(w, r, n, err)
}

func (s *Server) requested(w http.ResponseWriter, r *http.Request, n int64, err error) {
	switch {
	case err != nil:
		internalError(w, r, err)
	case n == 0:
		writeError(w, http.StatusConflict, "already_requested", "there is already a request between you about this goal")
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

// acceptGoalRequest makes the two do the goal together and drops the goal's
// other requests.
func (s *Server) acceptGoalRequest(w http.ResponseWriter, r *http.Request, u db.User) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		internalError(w, r, err)
		return
	}
	defer tx.Rollback(r.Context())
	q := s.q.WithTx(tx)
	pair, err := q.GetGoalRequestPair(r.Context(), id)
	if err == nil {
		err = q.LockPair(r.Context(), db.LockPairParams{A: pair.OwnerID, B: pair.UserID})
	}
	if err != nil && !isNotFound(err) {
		internalError(w, r, err)
		return
	}
	g, err := q.AcceptGoalRequest(r.Context(), db.AcceptGoalRequestParams{ID: id, UserID: u.ID})
	if isNotFound(err) {
		writeError(w, http.StatusNotFound, "not_found", "this request is no longer open")
		return
	}
	if err == nil {
		err = q.DeleteGoalRequests(r.Context(), g.ID)
	}
	if err == nil { // nobody reacts to their own achievement
		err = q.DeleteReaction(r.Context(), db.DeleteReactionParams{GoalID: g.ID, UserID: g.PartnerID})
	}
	if err == nil {
		err = tx.Commit(r.Context())
	}
	if err != nil {
		internalError(w, r, err)
		return
	}
	s.writeGoal(w, r, g.ID, u)
}

// deleteGoalRequest declines a request made to the user or takes back theirs.
func (s *Server) deleteGoalRequest(w http.ResponseWriter, r *http.Request, u db.User) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	n, err := s.q.DeleteGoalRequest(r.Context(), db.DeleteGoalRequestParams{ID: id, UserID: u.ID})
	if err != nil {
		internalError(w, r, err)
		return
	}
	if n == 0 {
		writeError(w, http.StatusNotFound, "not_found", "this request is no longer open")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// leaveGoal: the partner stops doing a goal; its owner goes on alone. One who
// has finished it leaves through finishAlone.
func (s *Server) leaveGoal(w http.ResponseWriter, r *http.Request, u db.User) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	n, err := s.q.LeaveGoal(r.Context(), db.LeaveGoalParams{ID: id, UserID: u.ID})
	if err != nil {
		internalError(w, r, err)
		return
	}
	if n == 0 {
		if g, err := s.q.GetGoal(r.Context(), db.GetGoalParams{ID: id, UserID: u.ID}); err == nil && g.Goal.OwnerID == u.ID {
			writeError(w, http.StatusConflict, "not_partner", "only a goal's partner can leave it; its owner can abandon it")
			return
		}
		s.refusedChange(w, r, id, u, true)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// finishAlone: the user, who has finished a shared goal, stops waiting for the
// other person. It is done for the user with its plain points, and the other
// one goes on alone. Answers with the user's goal, a new one for a partner.
func (s *Server) finishAlone(w http.ResponseWriter, r *http.Request, u db.User) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	mine, waiting := id, false
	err := s.inTx(r, func(q *db.Queries) error {
		g, err := q.LockGoal(r.Context(), db.LockGoalParams{ID: id, UserID: u.ID})
		if isNotFound(err) {
			return nil
		}
		if err != nil {
			return err
		}
		done := g.OwnerDoneAt
		if g.OwnerID != u.ID {
			done = g.PartnerDoneAt
		}
		if waiting = done != nil; !waiting {
			return nil
		}
		copied, err := part(r.Context(), q, g)
		if g.OwnerID != u.ID {
			mine = copied
		}
		return err
	})
	if err != nil {
		internalError(w, r, err)
		return
	}
	if !waiting {
		g, err := s.q.GetGoal(r.Context(), db.GetGoalParams{ID: id, UserID: u.ID})
		if err == nil && g.Goal.Status == "active" {
			writeError(w, http.StatusConflict, "not_done", "finish the goal with a proof first")
			return
		}
		s.refusedChange(w, r, id, u, false)
		return
	}
	s.writeGoal(w, r, mine, u)
}

// part ends the sharing of a goal in progress, locked by the caller. It stays
// its owner's. When either has finished it, the partner gets a goal of their
// own (its id is returned), whoever has finished gets the plain points, and
// neither goal can be shared again.
func part(ctx context.Context, q *db.Queries, g db.Goal) (uuid.UUID, error) {
	var copied uuid.UUID
	if g.PartnerID != nil && (g.OwnerDoneAt != nil || g.PartnerDoneAt != nil) {
		var err error
		if copied, err = q.CopyGoalForPartner(ctx, g.ID); err != nil {
			return copied, err
		}
		if err := q.MoveProof(ctx, db.MoveProofParams{NewGoal: copied, GoalID: g.ID, UserID: *g.PartnerID}); err != nil {
			return copied, err
		}
	}
	if err := q.EndPartnership(ctx, g.ID); err != nil {
		return copied, err
	}
	return copied, q.DeleteGoalRequests(ctx, g.ID)
}
