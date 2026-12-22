package httpapi

import (
	"errors"
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"golang.org/x/crypto/bcrypt"

	"github.com/forzenson/transformator/internal/db"
)

// dummyHash is compared against when no account has the email, so a wrong
// email takes as long as a wrong password.
var dummyHash, _ = bcrypt.GenerateFromPassword([]byte("no such account"), bcrypt.DefaultCost)

type credentials struct {
	Email       string `json:"email"`
	Password    string `json:"password"`
	DisplayName string `json:"display_name"`
}

// checkCredentials trims the email and checks what any sign-in needs: an
// email that looks like one and a password bcrypt can take. Any password
// will do: no strength rules, by design.
func checkCredentials(w http.ResponseWriter, in *credentials) bool {
	in.Email = strings.TrimSpace(in.Email)
	switch {
	case len(in.Email) > 254 || !strings.Contains(in.Email, "@") || strings.ContainsAny(in.Email, " \t\r\n"):
		writeError(w, http.StatusBadRequest, "invalid", "enter a valid email")
	case in.Password == "":
		writeError(w, http.StatusBadRequest, "invalid", "enter a password")
	case len(in.Password) > 72:
		writeError(w, http.StatusBadRequest, "invalid", "the password must be at most 72 bytes")
	default:
		return true
	}
	return false
}

// register creates a password account and signs it in.
func (s *Server) register(w http.ResponseWriter, r *http.Request) {
	var in credentials
	if !decode(w, r, &in) || !checkCredentials(w, &in) {
		return
	}
	name := strings.TrimSpace(in.DisplayName)
	if name == "" || len([]rune(name)) > 80 {
		writeError(w, http.StatusBadRequest, "invalid", "display_name must be 1-80 characters")
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(in.Password), bcrypt.DefaultCost)
	if err != nil {
		internalError(w, r, err)
		return
	}
	h := string(hash)
	user, err := s.q.CreatePasswordUser(r.Context(), db.CreatePasswordUserParams{
		DisplayName: name, Email: in.Email, PasswordHash: &h,
	})
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		writeError(w, http.StatusConflict, "email_taken", "an account with this email already exists; sign in instead")
		return
	}
	if err != nil {
		internalError(w, r, err)
		return
	}
	s.startSession(w, r, user, true)
}

// passwordLogin signs in with an email and a password. A wrong email and a
// wrong password get the same answer.
func (s *Server) passwordLogin(w http.ResponseWriter, r *http.Request) {
	var in credentials
	if !decode(w, r, &in) || !checkCredentials(w, &in) {
		return
	}
	user, err := s.q.GetPasswordUserByEmail(r.Context(), in.Email)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		internalError(w, r, err)
		return
	}
	hash := dummyHash
	if err == nil && user.PasswordHash != nil {
		hash = []byte(*user.PasswordHash)
	}
	if bcrypt.CompareHashAndPassword(hash, []byte(in.Password)) != nil || err != nil {
		writeError(w, http.StatusUnauthorized, "unauthenticated", "wrong email or password")
		return
	}
	s.startSession(w, r, user, false)
}
