package httpapi

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"sync"
	"time"

	"github.com/forzenson/transformator/internal/db"
	"github.com/forzenson/transformator/internal/garmin"
	"github.com/google/uuid"
)

// How long a participant's Garmin data is reused before it is read again,
// and how long a failed read is remembered so a struggling Garmin does not
// slow every chat message.
const (
	garminFresh   = 30 * time.Minute
	garminBackoff = 5 * time.Minute
)

// errGarminSlow is the cause of our own deadline on a Garmin read.
var errGarminSlow = errors.New("garmin took too long")

// coachGarminWait is how long a chat message waits for Garmin data. A
// variable so tests can shorten it.
var coachGarminWait = 4 * time.Second

// garminCache keeps each participant's last Garmin snapshot, tied to the key
// it was read with.
type garminCache struct {
	mu sync.Mutex
	m  map[uuid.UUID]garminEntry
}

type garminEntry struct {
	key  string // the sealed key, so a new key reads afresh
	at   time.Time
	snap garmin.Snapshot
	err  error // a failed read, kept for garminBackoff
}

// garminSnapshot reads the participant's recent Garmin data, from the cache
// while it is fresh. ok is false when they have no usable key. A key Garmin
// refuses is marked, so Profile can say so.
func (s *Server) garminSnapshot(ctx context.Context, u db.User) (snap garmin.Snapshot, ok bool, err error) {
	if s.garmin == nil || s.garminAPI == nil || u.GarminKeyEnc == nil || u.GarminKeyRejectedAt != nil {
		return garmin.Snapshot{}, false, nil
	}
	sealed := string(u.GarminKeyEnc)
	s.garminCache.mu.Lock()
	e, hit := s.garminCache.m[u.ID]
	s.garminCache.mu.Unlock()
	if hit && e.key == sealed {
		if e.err != nil && time.Since(e.at) < garminBackoff {
			return garmin.Snapshot{}, false, e.err
		}
		if e.err == nil && time.Since(e.at) < garminFresh {
			return e.snap, true, nil
		}
	}
	key, err := s.garmin.Open(u.GarminKeyEnc, u.ID[:])
	if err != nil {
		// Sealed under another GARMIN_ENCRYPTION_KEY: unusable until saved
		// again, which Profile asks for as for a refused key.
		slog.WarnContext(ctx, "opening a sealed Garmin key", "err", err)
		err = garmin.ErrKeyRejected
	} else {
		snap, err = s.garminAPI.Snapshot(ctx, string(key), time.Now())
	}
	if errors.Is(err, garmin.ErrKeyRejected) {
		if mErr := s.q.MarkGarminKeyRejected(context.WithoutCancel(ctx), db.MarkGarminKeyRejectedParams{ID: u.ID, GarminKeyEnc: u.GarminKeyEnc}); mErr != nil {
			slog.ErrorContext(ctx, "marking a rejected Garmin key", "err", mErr)
		}
		return garmin.Snapshot{}, false, err
	}
	if err != nil {
		// Remember Garmin's trouble, including our own deadline running out,
		// but not the caller giving up (a closed page).
		if ctx.Err() == nil || errors.Is(context.Cause(ctx), errGarminSlow) {
			s.garminCache.mu.Lock()
			s.garminCache.m[u.ID] = garminEntry{key: sealed, at: time.Now(), err: err}
			s.garminCache.mu.Unlock()
		}
		return garmin.Snapshot{}, false, err
	}
	s.garminCache.mu.Lock()
	s.garminCache.m[u.ID] = garminEntry{key: sealed, at: time.Now(), snap: snap}
	s.garminCache.mu.Unlock()
	return snap, true, nil
}

// coachGarmin is the Garmin data for the coach, or nil. It never fails the
// chat: Garmin trouble is logged and the coach goes without.
func (s *Server) coachGarmin(ctx context.Context, u db.User) any {
	ctx, cancel := context.WithTimeoutCause(ctx, coachGarminWait, errGarminSlow)
	defer cancel()
	snap, ok, err := s.garminSnapshot(ctx, u)
	if err != nil {
		slog.WarnContext(ctx, "garmin data for the coach", "err", err)
	}
	if !ok {
		return nil
	}
	return snap
}

// garminActivity shows the participant what the coach gets from Garmin.
func (s *Server) garminActivity(w http.ResponseWriter, r *http.Request, u db.User) {
	if u.GarminKeyEnc == nil {
		writeError(w, http.StatusNotFound, "not_found", "no Garmin key saved")
		return
	}
	ctx, cancel := context.WithTimeoutCause(r.Context(), 15*time.Second, errGarminSlow)
	defer cancel()
	snap, ok, err := s.garminSnapshot(ctx, u)
	switch {
	case errors.Is(err, garmin.ErrKeyRejected) || (err == nil && !ok && u.GarminKeyRejectedAt != nil):
		writeError(w, http.StatusConflict, "garmin_rejected", "Garmin refused the saved key; it may have expired. Create a new key and save it.")
	case err != nil:
		slog.WarnContext(r.Context(), "garmin activity", "err", err)
		writeError(w, http.StatusBadGateway, "garmin_unavailable", "Garmin did not answer. Try again later.")
	case !ok:
		writeError(w, http.StatusServiceUnavailable, "unavailable", "Garmin is not set up on this server")
	default:
		writeJSON(w, http.StatusOK, snap)
	}
}
