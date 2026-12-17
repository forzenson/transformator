package httpapi

import (
	"context"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"testing"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
	"github.com/go-jose/go-jose/v4"
	"github.com/go-jose/go-jose/v4/jwt"
)

// The real Google verifier, offline: tokens signed with a local key that
// stands in for Google's published keys.
func TestGoogleVerifierChecksTheToken(t *testing.T) {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 12, 17, 10, 0, 0, 0, time.UTC)
	v := verifierWithKeys("our-client", &oidc.StaticKeySet{PublicKeys: []crypto.PublicKey{&key.PublicKey}}, func() time.Time { return now })

	sign := func(alg jose.SignatureAlgorithm, k any, claims map[string]any) string {
		s, err := jose.NewSigner(jose.SigningKey{Algorithm: alg, Key: k}, nil)
		if err != nil {
			t.Fatal(err)
		}
		raw, err := jwt.Signed(s).Claims(claims).Serialize()
		if err != nil {
			t.Fatal(err)
		}
		return raw
	}
	claims := func(over map[string]any) map[string]any {
		c := map[string]any{
			"iss": "https://accounts.google.com", "aud": "our-client", "sub": "1234",
			"exp": now.Add(time.Hour).Unix(), "iat": now.Add(-time.Minute).Unix(),
			"email": "ann@example.com", "email_verified": true, "name": "Ann", "picture": "https://x/p.png",
		}
		for k, v := range over {
			c[k] = v
		}
		return c
	}

	for _, iss := range []string{"https://accounts.google.com", "accounts.google.com"} {
		id, err := v.Verify(context.Background(), sign(jose.RS256, key, claims(map[string]any{"iss": iss})))
		if err != nil || id.Subject != "1234" || id.Email != "ann@example.com" || id.Name != "Ann" {
			t.Fatalf("issuer %s: %+v %v", iss, id, err)
		}
	}
	id, err := v.Verify(context.Background(), sign(jose.RS256, key, claims(map[string]any{"email_verified": false})))
	if err != nil || id.Email != "" {
		t.Fatalf("an unverified email must not be kept: %+v %v", id, err)
	}

	other, _ := rsa.GenerateKey(rand.Reader, 2048)
	bad := map[string]string{
		"another site's token": sign(jose.RS256, key, claims(map[string]any{"aud": "someone-else"})),
		"expired":              sign(jose.RS256, key, claims(map[string]any{"exp": now.Add(-time.Minute).Unix()})),
		"foreign issuer":       sign(jose.RS256, key, claims(map[string]any{"iss": "https://evil.example"})),
		"not Google's key":     sign(jose.RS256, other, claims(nil)),
		"HMAC":                 sign(jose.HS256, []byte("0123456789abcdef0123456789abcdef"), claims(nil)),
		"garbage":              "not.a.token",
	}
	for name, raw := range bad {
		if _, err := v.Verify(context.Background(), raw); err == nil {
			t.Errorf("%s: accepted", name)
		}
	}
}
