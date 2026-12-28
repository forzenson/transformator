package httpapi

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/forzenson/transformator/internal/db"
)

func (s *Server) me(w http.ResponseWriter, r *http.Request, u db.User) {
	writeJSON(w, http.StatusOK, toUser(u))
}

// updateMe edits the user's own profile. Every field is optional; email and
// the Google photo come from Google. Numbers take null to clear them.
func (s *Server) updateMe(w http.ResponseWriter, r *http.Request, u db.User) {
	var in struct {
		DisplayName    *string         `json:"display_name"`
		Username       *string         `json:"username"`
		Country        *string         `json:"country"`
		City           *string         `json:"city"`
		About          *string         `json:"about"`
		Sex            *string         `json:"sex"`
		GoalVisibility *string         `json:"goal_visibility"`
		GoalsPublic    *bool           `json:"goals_public"` // from web apps cached before goal_visibility
		HeightCM       json.RawMessage `json:"height_cm"`
		WeightKG       json.RawMessage `json:"weight_kg"`
		Age            json.RawMessage `json:"age"`
	}
	if !decode(w, r, &in) {
		return
	}
	p := db.UpdateProfileParams{ID: u.ID, GoalVisibility: in.GoalVisibility}
	if !validVisibility(w, in.GoalVisibility) {
		return
	}
	hide := false
	if in.GoalsPublic != nil && in.GoalVisibility == nil && *in.GoalsPublic != (u.GoalVisibility != "me") {
		// That switch hid the goals there were, not only new ones. Turned on
		// again it leaves them hidden: they may have been hidden one by one.
		hide = !*in.GoalsPublic
		v := "me"
		if *in.GoalsPublic {
			v = "everyone"
		}
		p.GoalVisibility = &v
	}
	if in.DisplayName != nil {
		n := strings.TrimSpace(*in.DisplayName)
		if n == "" || len([]rune(n)) > 80 {
			writeError(w, http.StatusBadRequest, "invalid", "display_name must be 1–80 characters")
			return
		}
		p.DisplayName = &n
	}
	if in.Username != nil {
		n, ok := cleanUsername(*in.Username)
		if !ok {
			writeError(w, http.StatusBadRequest, "invalid", "username must be 3–20 letters a–z, digits or _")
			return
		}
		p.Username = &n
	}
	for _, f := range []struct {
		name string
		in   *string
		out  **string
		max  int
	}{{"country", in.Country, &p.Country, 80}, {"city", in.City, &p.City, 80}, {"about", in.About, &p.About, 500}} {
		if f.in == nil {
			continue
		}
		v := strings.TrimSpace(*f.in)
		if len([]rune(v)) > f.max {
			writeError(w, http.StatusBadRequest, "invalid", fmt.Sprintf("%s must be at most %d characters", f.name, f.max))
			return
		}
		*f.out = &v
	}
	if in.Sex != nil {
		switch *in.Sex {
		case "", "male", "female", "other":
			p.Sex = in.Sex
		default:
			writeError(w, http.StatusBadRequest, "invalid", "sex (gender) must be male, female, other or empty")
			return
		}
	}
	for _, f := range []struct {
		name     string
		raw      json.RawMessage
		set      *bool
		out      **int16
		min, max int16
	}{
		{"height_cm", in.HeightCM, &p.SetHeight, &p.HeightCm, 50, 260},
		{"weight_kg", in.WeightKG, &p.SetWeight, &p.WeightKg, 20, 400},
		{"age", in.Age, &p.SetAge, &p.Age, 5, 120},
	} {
		if len(f.raw) == 0 {
			continue
		}
		*f.set = true
		if string(f.raw) == "null" {
			continue
		}
		var v int16
		if err := json.Unmarshal(f.raw, &v); err != nil || v < f.min || v > f.max {
			writeError(w, http.StatusBadRequest, "invalid", fmt.Sprintf("%s must be a whole number from %d to %d, or null", f.name, f.min, f.max))
			return
		}
		*f.out = &v
	}
	var user db.User
	err := s.inTx(r, func(q *db.Queries) (err error) {
		if user, err = q.UpdateProfile(r.Context(), p); err == nil && hide {
			err = q.HideGoals(r.Context(), u.ID)
		}
		return err
	})
	if e := (*pgconn.PgError)(nil); errors.As(err, &e) && e.ConstraintName == "users_username_idx" {
		writeError(w, http.StatusConflict, "username_taken", "someone else has this username")
		return
	}
	if err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, toUser(user))
}

const maxAvatarBytes = 512 << 10

// setAvatar stores an uploaded picture (the raw image as the body; the web
// app sends a small square JPEG). The type is taken from the bytes, not the
// header.
func (s *Server) setAvatar(w http.ResponseWriter, r *http.Request, u db.User) {
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxAvatarBytes))
	var tooBig *http.MaxBytesError
	if errors.As(err, &tooBig) {
		writeError(w, http.StatusRequestEntityTooLarge, "too_large", "the picture must be at most 512 KB")
		return
	}
	if err != nil {
		writeError(w, http.StatusBadRequest, "bad_body", "could not read the picture")
		return
	}
	ct := http.DetectContentType(data)
	if ct != "image/jpeg" && ct != "image/png" && ct != "image/webp" {
		writeError(w, http.StatusBadRequest, "invalid", "the picture must be a JPEG, PNG or WebP image")
		return
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		internalError(w, r, err)
		return
	}
	defer tx.Rollback(r.Context())
	q := s.q.WithTx(tx)
	if err := q.PutAvatar(r.Context(), db.PutAvatarParams{UserID: u.ID, ContentType: ct, Data: data}); err != nil {
		internalError(w, r, err)
		return
	}
	user, err := q.MarkAvatarSet(r.Context(), u.ID)
	if err != nil {
		internalError(w, r, err)
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, toUser(user))
}

// clearAvatar goes back to the Google photo (or the initial).
func (s *Server) clearAvatar(w http.ResponseWriter, r *http.Request, u db.User) {
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		internalError(w, r, err)
		return
	}
	defer tx.Rollback(r.Context())
	q := s.q.WithTx(tx)
	if err := q.DeleteAvatar(r.Context(), u.ID); err != nil {
		internalError(w, r, err)
		return
	}
	user, err := q.MarkAvatarCleared(r.Context(), u.ID)
	if err != nil {
		internalError(w, r, err)
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, toUser(user))
}

func (s *Server) getAvatar(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(r.PathValue("id"))
	if err != nil {
		writeError(w, http.StatusNotFound, "not_found", "no such picture")
		return
	}
	a, err := s.q.GetAvatar(r.Context(), id)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "not_found", "no such picture")
		return
	}
	if err != nil {
		internalError(w, r, err)
		return
	}
	// Only the current version: an old URL must not cache the new picture.
	if a.AvatarSetAt == nil || r.PathValue("version") != strconv.FormatInt(a.AvatarSetAt.UnixMilli(), 10) {
		writeError(w, http.StatusNotFound, "not_found", "no such picture")
		return
	}
	w.Header().Set("Content-Type", a.ContentType)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Security-Policy", "default-src 'none'")
	// The version in the path changes with each upload.
	w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	_, _ = w.Write(a.Data)
}

// setGarminKey stores the participant's Garmin Connect personal API key,
// encrypted. The answer shows only its last four characters.
func (s *Server) setGarminKey(w http.ResponseWriter, r *http.Request, u db.User) {
	if s.garmin == nil {
		writeError(w, http.StatusServiceUnavailable, "unavailable", "saving Garmin keys is not configured on this server")
		return
	}
	var in struct {
		APIKey string `json:"api_key"`
	}
	if !decode(w, r, &in) {
		return
	}
	key := strings.TrimSpace(in.APIKey)
	if len(key) < 16 || len(key) > 512 || !printableASCII(key) {
		writeError(w, http.StatusBadRequest, "invalid", "api_key must be 16–512 printable ASCII characters without spaces")
		return
	}
	user, err := s.q.SetGarminKey(r.Context(), db.SetGarminKeyParams{
		ID: u.ID, GarminKeyEnc: s.garmin.Seal([]byte(key), u.ID[:]), GarminKeyLast4: key[len(key)-4:],
	})
	if err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, toUser(user))
}

func (s *Server) clearGarminKey(w http.ResponseWriter, r *http.Request, u db.User) {
	user, err := s.q.ClearGarminKey(r.Context(), u.ID)
	if err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, toUser(user))
}

func printableASCII(s string) bool {
	for i := 0; i < len(s); i++ {
		if s[i] <= ' ' || s[i] > '~' {
			return false
		}
	}
	return true
}
