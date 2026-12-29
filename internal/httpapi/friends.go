package httpapi

import (
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/forzenson/transformator/internal/db"
)

// Friends are picked from the participants or found by username (or a link
// that carries it), and both sides agree. Only friends do goals together. A
// block ends all of that and hides the two from each other.

// Friend is someone in the user's friend lists.
type Friend struct {
	Person
	Username string `json:"username"`
	Points   int32  `json:"points"` // earned in the Rating; they make the rank
}

func toFriend(id uuid.UUID, username, name, avatar string, setAt *time.Time, points int32) Friend {
	return Friend{Person: *toPerson(&id, name, avatar, setAt), Username: username, Points: points}
}

var usernameRule = regexp.MustCompile(`^[a-z0-9_]{3,20}$`)

// cleanUsername lowers and trims a username, without the @ people put before
// it, and reports whether it is allowed.
func cleanUsername(s string) (string, bool) {
	s = strings.ToLower(strings.TrimPrefix(strings.TrimSpace(s), "@"))
	return s, usernameRule.MatchString(s)
}

// What one person is to another: self, friend, incoming (they asked), outgoing
// (the user asked), blocked (by the user), none, or "" when they cannot be
// asked because nobody can sign in to their account.
func (s *Server) relation(r *http.Request, u, person db.User) (relation string, hidden bool, err error) {
	if u.ID == person.ID {
		return "self", false, nil
	}
	rel, err := s.q.GetRelation(r.Context(), db.GetRelationParams{Viewer: u.ID, Person: person.ID})
	if err != nil {
		return "", false, err
	}
	if rel.Relation == "none" && !s.canSignIn(person) {
		return "", rel.Hidden, nil
	}
	return rel.Relation, rel.Hidden, nil
}

func (s *Server) listFriends(w http.ResponseWriter, r *http.Request, u db.User) {
	rows, err := s.q.ListFriendships(r.Context(), u.ID)
	if err != nil {
		internalError(w, r, err)
		return
	}
	blocked, err := s.q.ListBlocked(r.Context(), u.ID)
	if err != nil {
		internalError(w, r, err)
		return
	}
	out := map[string][]Friend{"friends": {}, "incoming": {}, "outgoing": {}, "blocked": {}}
	for _, f := range rows {
		list := "incoming"
		if f.Accepted {
			list = "friends"
		} else if f.Mine {
			list = "outgoing"
		}
		out[list] = append(out[list], toFriend(f.ID, f.Username, f.DisplayName, f.AvatarUrl, f.AvatarSetAt, f.Points))
	}
	for _, b := range blocked {
		out["blocked"] = append(out["blocked"], toFriend(b.ID, b.Username, b.DisplayName, b.AvatarUrl, b.AvatarSetAt, b.Points))
	}
	writeJSON(w, http.StatusOK, out)
}

// listPeople is whom the user may still add, to pick from. Usernames stay out:
// they show only to friends and to whoever looks one up.
func (s *Server) listPeople(w http.ResponseWriter, r *http.Request, u db.User) {
	rows, err := s.q.ListPeople(r.Context(), db.ListPeopleParams{UserID: u.ID, AnyAccount: s.cfg.DevLoginEnabled})
	if err != nil {
		internalError(w, r, err)
		return
	}
	type found struct {
		Person   Person `json:"person"`
		Relation string `json:"relation"`
	}
	people := make([]found, 0, len(rows))
	for _, p := range rows {
		people = append(people, found{*toPerson(&p.ID, p.DisplayName, p.AvatarUrl, p.AvatarSetAt), p.Relation})
	}
	writeJSON(w, http.StatusOK, map[string]any{"people": people})
}

// findUser looks a person up by their exact username, to add them.
func (s *Server) findUser(w http.ResponseWriter, r *http.Request, u db.User) {
	name, ok := cleanUsername(r.PathValue("username"))
	if !ok {
		writeError(w, http.StatusNotFound, "not_found", "nobody has this username")
		return
	}
	p, err := s.q.GetUserByUsername(r.Context(), name)
	if err != nil && !isNotFound(err) {
		internalError(w, r, err)
		return
	}
	relation, hidden := "", true
	if err == nil {
		if relation, hidden, err = s.relation(r, u, p); err != nil {
			internalError(w, r, err)
			return
		}
	}
	if hidden || relation == "" {
		writeError(w, http.StatusNotFound, "not_found", "nobody has this username")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"person": toPerson(&p.ID, p.DisplayName, p.AvatarUrl, p.AvatarSetAt), "username": p.Username, "relation": relation,
	})
}

// askFriend asks someone to be friends; when they have asked already, it
// accepts.
func (s *Server) askFriend(w http.ResponseWriter, r *http.Request, u db.User) {
	var in struct {
		UserID uuid.UUID `json:"user_id"`
	}
	if !decode(w, r, &in) {
		return
	}
	p, err := s.q.GetUser(r.Context(), in.UserID)
	if err != nil && !isNotFound(err) {
		internalError(w, r, err)
		return
	}
	relation, hidden := "", true
	if err == nil {
		if relation, hidden, err = s.relation(r, u, p); err != nil {
			internalError(w, r, err)
			return
		}
	}
	switch {
	case hidden || relation == "":
		writeError(w, http.StatusNotFound, "not_found", "no such person")
		return
	case relation == "self":
		writeError(w, http.StatusBadRequest, "invalid", "add someone else")
		return
	case relation == "blocked":
		writeError(w, http.StatusConflict, "blocked", "unblock this person first")
		return
	}
	var n int64
	err = s.inTx(r, func(q *db.Queries) (err error) {
		if err = q.LockPair(r.Context(), db.LockPairParams{A: u.ID, B: p.ID}); err != nil {
			return err
		}
		n, err = q.AcceptFriend(r.Context(), db.AcceptFriendParams{Requester: p.ID, UserID: u.ID})
		if err == nil && n == 0 {
			n, err = q.AskToBeFriends(r.Context(), db.AskToBeFriendsParams{RequesterID: u.ID, AddresseeID: p.ID})
		}
		return err
	})
	switch {
	case err != nil:
		internalError(w, r, err)
	case n == 0:
		writeError(w, http.StatusConflict, "already_requested", "you are friends or have asked already")
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

func (s *Server) acceptFriend(w http.ResponseWriter, r *http.Request, u db.User) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	n, err := s.q.AcceptFriend(r.Context(), db.AcceptFriendParams{Requester: id, UserID: u.ID})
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

// removeFriend ends a friendship, declines a request or takes back the user's
// own. Goals the two are doing together go on; open proposals do not.
func (s *Server) removeFriend(w http.ResponseWriter, r *http.Request, u db.User) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	n := int64(0)
	err := s.inTx(r, func(q *db.Queries) (err error) {
		if n, err = q.DeleteFriendship(r.Context(), db.DeleteFriendshipParams{UserID: u.ID, Person: id}); err != nil || n == 0 {
			return err
		}
		return q.DeleteGoalRequestsBetween(r.Context(), db.DeleteGoalRequestsBetweenParams{UserID: u.ID, Person: id})
	})
	switch {
	case err != nil:
		internalError(w, r, err)
	case n == 0:
		writeError(w, http.StatusNotFound, "not_found", "you are not friends, and there is no request")
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

// blockUser hides the two from each other and ends what they share: the
// friendship, open proposals, and goals in progress (see part).
func (s *Server) blockUser(w http.ResponseWriter, r *http.Request, u db.User) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	if id == u.ID {
		writeError(w, http.StatusBadRequest, "invalid", "you cannot block yourself")
		return
	}
	if _, err := s.q.GetUser(r.Context(), id); isNotFound(err) {
		writeError(w, http.StatusNotFound, "not_found", "no such person")
		return
	} else if err != nil {
		internalError(w, r, err)
		return
	}
	err := s.inTx(r, func(q *db.Queries) error {
		if err := q.LockPair(r.Context(), db.LockPairParams{A: u.ID, B: id}); err != nil {
			return err
		}
		if err := q.BlockUser(r.Context(), db.BlockUserParams{BlockerID: u.ID, BlockedID: id}); err != nil {
			return err
		}
		if _, err := q.DeleteFriendship(r.Context(), db.DeleteFriendshipParams{UserID: u.ID, Person: id}); err != nil {
			return err
		}
		// Goals before their requests, the order everything else locks them in.
		shared, err := q.LockSharedGoals(r.Context(), db.LockSharedGoalsParams{UserID: u.ID, Person: id})
		if err != nil {
			return err
		}
		for _, g := range shared {
			if _, err := part(r.Context(), q, g); err != nil {
				return err
			}
		}
		return q.DeleteGoalRequestsBetween(r.Context(), db.DeleteGoalRequestsBetweenParams{UserID: u.ID, Person: id})
	})
	if err != nil {
		internalError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// unblockUser lets the two see each other again; they are not friends.
func (s *Server) unblockUser(w http.ResponseWriter, r *http.Request, u db.User) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	if err := s.q.UnblockUser(r.Context(), db.UnblockUserParams{BlockerID: u.ID, BlockedID: id}); err != nil {
		internalError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// inTx runs fn in one transaction.
func (s *Server) inTx(r *http.Request, fn func(q *db.Queries) error) error {
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		return err
	}
	defer tx.Rollback(r.Context())
	if err := fn(s.q.WithTx(tx)); err != nil {
		return err
	}
	return tx.Commit(r.Context())
}
