package httpapi

import (
	"net/http"
	"strings"

	"github.com/forzenson/transformator/internal/db"
)

func (s *Server) me(w http.ResponseWriter, r *http.Request, u db.User) {
	writeJSON(w, http.StatusOK, toUser(u))
}

// updateMe edits the user's own profile: display_name, city, about. Email
// and picture come from Google.
func (s *Server) updateMe(w http.ResponseWriter, r *http.Request, u db.User) {
	var in struct {
		DisplayName *string `json:"display_name"`
		City        *string `json:"city"`
		About       *string `json:"about"`
	}
	if !decode(w, r, &in) {
		return
	}
	p := db.UpdateProfileParams{ID: u.ID}
	if in.DisplayName != nil {
		n := strings.TrimSpace(*in.DisplayName)
		if n == "" || len([]rune(n)) > 80 {
			writeError(w, http.StatusBadRequest, "invalid", "display_name must be 1–80 characters")
			return
		}
		p.DisplayName = &n
	}
	if in.City != nil {
		c := strings.TrimSpace(*in.City)
		if len([]rune(c)) > 80 {
			writeError(w, http.StatusBadRequest, "invalid", "city must be at most 80 characters")
			return
		}
		p.City = &c
	}
	if in.About != nil {
		a := strings.TrimSpace(*in.About)
		if len([]rune(a)) > 500 {
			writeError(w, http.StatusBadRequest, "invalid", "about must be at most 500 characters")
			return
		}
		p.About = &a
	}
	user, err := s.q.UpdateProfile(r.Context(), p)
	if err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, toUser(user))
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
