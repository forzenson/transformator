package httpapi

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"

	"github.com/forzenson/transformator/internal/db"
)

// GoogleIdentity is what a verified Google ID token says about the person.
type GoogleIdentity struct {
	Subject string
	Email   string
	Name    string
	Picture string
}

// GoogleVerifier checks a Google ID token (the "credential" Google Identity
// Services gives the web app) and returns who it belongs to.
type GoogleVerifier interface {
	Verify(ctx context.Context, idToken string) (GoogleIdentity, error)
}

type oidcGoogle struct{ v *oidc.IDTokenVerifier }

// newGoogleVerifier checks signature (Google's published keys), audience
// (our client id), expiry and issuer.
func newGoogleVerifier(clientID string) GoogleVerifier {
	keys := oidc.NewRemoteKeySet(context.Background(), "https://www.googleapis.com/oauth2/v3/certs")
	return verifierWithKeys(clientID, keys, time.Now)
}

func verifierWithKeys(clientID string, keys oidc.KeySet, now func() time.Time) GoogleVerifier {
	// Google issues tokens as either of two issuers, so the check is ours.
	v := oidc.NewVerifier("https://accounts.google.com", keys, &oidc.Config{ClientID: clientID, SkipIssuerCheck: true, Now: now})
	return oidcGoogle{v: v}
}

func (g oidcGoogle) Verify(ctx context.Context, raw string) (GoogleIdentity, error) {
	tok, err := g.v.Verify(ctx, raw)
	if err != nil {
		return GoogleIdentity{}, err
	}
	if tok.Issuer != "https://accounts.google.com" && tok.Issuer != "accounts.google.com" {
		return GoogleIdentity{}, errors.New("not a Google token")
	}
	var c struct {
		Email         string `json:"email"`
		EmailVerified bool   `json:"email_verified"`
		Name          string `json:"name"`
		Picture       string `json:"picture"`
	}
	if err := tok.Claims(&c); err != nil {
		return GoogleIdentity{}, err
	}
	if !c.EmailVerified {
		c.Email = ""
	}
	return GoogleIdentity{Subject: tok.Subject, Email: c.Email, Name: c.Name, Picture: c.Picture}, nil
}

// publicConfig tells the web app which sign-in methods are on, so one build
// serves every environment.
func (s *Server) publicConfig(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"google_client_id":  s.cfg.GoogleClientID,
		"dev_login_enabled": s.cfg.DevLoginEnabled,
	})
}

// googleLogin signs in with a Google ID token: the same Google account is
// always the same user.
func (s *Server) googleLogin(w http.ResponseWriter, r *http.Request) {
	if s.google == nil {
		writeError(w, http.StatusNotFound, "not_found", "Google sign-in is not configured")
		return
	}
	var in struct {
		Credential string `json:"credential"`
	}
	if !decode(w, r, &in) {
		return
	}
	id, err := s.google.Verify(r.Context(), in.Credential)
	if err != nil || id.Subject == "" {
		writeError(w, http.StatusUnauthorized, "unauthenticated", "Google could not confirm this sign-in")
		return
	}
	// The name is public (Rating), so never derive it from the email.
	name := strings.TrimSpace(id.Name)
	if name == "" {
		name = "Participant"
	}
	if r := []rune(name); len(r) > 80 {
		name = string(r[:80])
	}
	row, err := s.q.UpsertGoogleUser(r.Context(), db.UpsertGoogleUserParams{
		GoogleSub: &id.Subject, DisplayName: name, Email: id.Email, AvatarUrl: id.Picture,
	})
	if err != nil {
		internalError(w, r, err)
		return
	}
	s.startSession(w, r, row.User, row.Created)
}

// startSession answers a sign-in. created: the account was made just now, so
// the app shows how it works first.
func (s *Server) startSession(w http.ResponseWriter, r *http.Request, user db.User, created bool) {
	token := newToken()
	if err := s.q.CreateSession(r.Context(), db.CreateSessionParams{
		TokenHash: hashToken(token), UserID: user.ID, ExpiresAt: time.Now().Add(sessionTTL),
	}); err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"token": token, "user": toUser(user), "new_user": created})
}
