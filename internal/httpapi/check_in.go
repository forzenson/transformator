package httpapi

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/forzenson/transformator/internal/db"
)

// A goal past its target date stays active and waits for its people to say how
// it went: done, more time, or let go. The web app asks; without an answer for
// checkInFor the goal moves to abandoned, from where it can still come back.

// checkInFor is how long a goal waits; the queries in check_in.sql say the same.
const checkInFor = 14 * 24 * time.Hour

// The server does not know the user's time zone: a day is today if it is
// somewhere on Earth.
func firstToday() time.Time { return time.Now().UTC().Add(-12 * time.Hour).Truncate(24 * time.Hour) }
func lastToday() time.Time  { return time.Now().UTC().Add(14 * time.Hour).Truncate(24 * time.Hour) }

// finishedAt reads the form's done_on, the day the goal was done: from the day
// it was set to today, which it is when left out.
func (s *Server) finishedAt(w http.ResponseWriter, r *http.Request, id uuid.UUID, u db.User) (time.Time, bool) {
	now := time.Now()
	in := r.FormValue("done_on")
	if in == "" {
		return now, true
	}
	day, err := time.Parse(dateLayout, in)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid", "done_on must be YYYY-MM-DD")
		return now, false
	}
	g, err := s.q.GetGoal(r.Context(), db.GetGoalParams{ID: id, UserID: u.ID})
	if isNotFound(err) {
		writeError(w, http.StatusNotFound, "not_found", "no such goal")
		return now, false
	}
	if err != nil {
		internalError(w, r, err)
		return now, false
	}
	if set := g.Goal.CreatedAt.UTC().Add(-12 * time.Hour).Truncate(24 * time.Hour); day.Before(set) || day.After(lastToday()) {
		writeError(w, http.StatusBadRequest, "invalid", "done_on must be between the day the goal was set and today")
		return now, false
	}
	// Noon in UTC is the same day nearly everywhere.
	if at := day.Add(12 * time.Hour); at.Before(now) {
		return at, true
	}
	return now, true
}

// goalNow is the id the user's goal goes by: once a shared goal has parted,
// also by itself in the job below, the partner's goes on under a new one.
func (s *Server) goalNow(r *http.Request, id uuid.UUID, u db.User) uuid.UUID {
	if copied, err := s.q.GetPartedCopy(r.Context(), db.GetPartedCopyParams{ID: id, UserID: u.ID}); err == nil {
		return copied
	}
	return id
}

// extendGoal gives a goal past its target date a new one, for half its points.
func (s *Server) extendGoal(w http.ResponseWriter, r *http.Request, u db.User) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var in struct {
		TargetDate string `json:"target_date"`
	}
	if !decode(w, r, &in) {
		return
	}
	date, err := time.Parse(dateLayout, in.TargetDate)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid", "target_date must be YYYY-MM-DD")
		return
	}
	if date.Before(firstToday()) {
		writeError(w, http.StatusBadRequest, "invalid", "target_date must not be in the past")
		return
	}
	id = s.goalNow(r, id, u)
	n, err := s.q.ExtendGoal(r.Context(), db.ExtendGoalParams{ID: id, OwnerID: u.ID, TargetDate: pgDate(date), Today: pgDate(lastToday())})
	if err != nil {
		internalError(w, r, err)
		return
	}
	if n == 0 {
		g, err := s.q.GetGoal(r.Context(), db.GetGoalParams{ID: id, UserID: u.ID})
		if err == nil && g.Goal.OwnerID != u.ID && g.Goal.ExpiredAt != nil {
			writeError(w, http.StatusForbidden, "owner_only", "only the person who made this goal can do that")
			return
		}
		if err == nil && g.Goal.OwnerID == u.ID && g.Goal.Status == "active" && g.Goal.OwnerDoneAt == nil && g.Goal.PartnerDoneAt == nil {
			writeError(w, http.StatusConflict, "not_due", "this goal is not past its target date")
			return
		}
		s.refusedChange(w, r, id, u, true)
		return
	}
	s.writeGoal(w, r, id, u)
}

// RunCheckIns starts and ends the waiting for answers, every hour until ctx ends.
func RunCheckIns(ctx context.Context, pool *pgxpool.Pool) {
	for {
		if err := CheckIn(ctx, pool); err != nil && ctx.Err() == nil {
			slog.Error("goal check-ins", "err", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(time.Hour):
		}
	}
}

// CheckIn makes goals past their target date wait for an answer, and moves
// those that have waited long enough to abandoned. One goal that fails does
// not hold up the others.
func CheckIn(ctx context.Context, pool *pgxpool.Pool) error {
	q := db.New(pool)
	if err := q.ClearCheckIns(ctx); err != nil {
		return err
	}
	if err := q.StartCheckIns(ctx); err != nil {
		return err
	}
	ids, err := q.ListUnanswered(ctx)
	for _, id := range ids {
		err = errors.Join(err, expire(ctx, pool, id))
	}
	return err
}

func expire(ctx context.Context, pool *pgxpool.Pool, id uuid.UUID) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	q := db.New(tx)
	g, err := q.LockUnanswered(ctx, id)
	if isNotFound(err) { // answered meanwhile
		return nil
	}
	if err != nil {
		return err
	}
	// Whoever has finished a shared goal keeps it, done; the other one's expires.
	if g.OwnerDoneAt != nil || g.PartnerDoneAt != nil {
		copied, err := part(ctx, q, g)
		if err != nil {
			return err
		}
		if err := q.ExpireGoal(ctx, copied); err != nil {
			return err
		}
	}
	if err := q.ExpireGoal(ctx, g.ID); err != nil {
		return err
	}
	return tx.Commit(ctx)
}
