package httpapi_test

import (
	"context"
	"crypto/rand"
	"errors"
	"os"
	"strings"
	"testing"

	"github.com/forzenson/transformator/internal/config"
	"github.com/forzenson/transformator/internal/httpapi"
	"github.com/forzenson/transformator/internal/store"
)

// fakeGoogle accepts "ok:<sub>:<email>:<name>" as a verified ID token.
type fakeGoogle struct{}

func (fakeGoogle) Verify(_ context.Context, raw string) (httpapi.GoogleIdentity, error) {
	parts := strings.Split(raw, ":")
	if len(parts) != 4 || parts[0] != "ok" {
		return httpapi.GoogleIdentity{}, errors.New("bad token")
	}
	return httpapi.GoogleIdentity{Subject: parts[1], Email: parts[2], Name: parts[3], Picture: "https://example.com/" + parts[1] + ".png"}, nil
}

func googleSignIn(t *testing.T, base, credential string) (client, map[string]any) {
	c := client{t: t, base: base}
	out := c.do("POST", "/api/auth/google", map[string]string{"credential": credential}, 200)
	c.token = out["token"].(string)
	return c, out["user"].(map[string]any)
}

func TestGoogleAccountIsOneUser(t *testing.T) {
	srv := newServer(t)
	sub := rand.Text()
	email := "ann-" + sub + "@example.com"

	first, u1 := googleSignIn(t, srv.URL, "ok:"+sub+":"+email+":Ann")
	if u1["email"] != email || u1["display_name"] != "Ann" || u1["avatar_url"] == "" {
		t.Fatalf("user: %v", u1)
	}
	first.do("PATCH", "/api/me", map[string]any{"display_name": "Annie", "city": "Kyiv", "about": "Runner"}, 200)

	// Signing in again keeps the same user and the name they chose.
	again, u2 := googleSignIn(t, srv.URL, "ok:"+sub+":"+email+":Ann Smith")
	if u2["id"] != u1["id"] || u2["display_name"] != "Annie" {
		t.Fatalf("second sign-in: %v, first: %v", u2, u1)
	}
	me := again.do("GET", "/api/me", nil, 200)
	if me["city"] != "Kyiv" || me["about"] != "Runner" {
		t.Fatalf("me: %v", me)
	}

	// Another Google account is another user.
	_, other := googleSignIn(t, srv.URL, "ok:"+rand.Text()+":bob@example.com:Bob")
	if other["id"] == u1["id"] {
		t.Fatal("two Google accounts became one user")
	}

	anon := client{t: t, base: srv.URL}
	anon.do("POST", "/api/auth/google", map[string]string{"credential": "forged"}, 401)
	cfg := anon.do("GET", "/api/config", nil, 200)
	if cfg["google_client_id"] != "test-client" {
		t.Fatalf("config: %v", cfg)
	}
}

func TestProfileValidation(t *testing.T) {
	srv := newServer(t)
	c := signIn(t, srv.URL, "Ann "+rand.Text())
	c.do("PATCH", "/api/me", map[string]any{"display_name": "  "}, 400)
	c.do("PATCH", "/api/me", map[string]any{"about": strings.Repeat("a", 501)}, 400)
	c.do("PATCH", "/api/me", map[string]any{"city": strings.Repeat("я", 81)}, 400)
	c.do("PATCH", "/api/me", map[string]any{"email": "x@example.com"}, 400)
	me := c.do("PATCH", "/api/me", map[string]any{"city": "  Lviv  "}, 200)
	if me["city"] != "Lviv" || !strings.HasPrefix(me["display_name"].(string), "Ann ") {
		t.Fatalf("me: %v", me)
	}
}

func TestGarminKeyIsEncryptedAndMasked(t *testing.T) {
	srv := newServer(t)
	ann := signIn(t, srv.URL, "Ann "+rand.Text())
	bob := signIn(t, srv.URL, "Bob "+rand.Text())
	key := "garmin-" + rand.Text()

	me := ann.do("PUT", "/api/me/garmin", map[string]string{"api_key": key}, 200)
	g := me["garmin"].(map[string]any)
	if g["connected"] != true || g["last4"] != key[len(key)-4:] {
		t.Fatalf("garmin: %v", g)
	}
	if body := ann.raw("GET", "/api/me"); strings.Contains(body, key) {
		t.Fatalf("/api/me returns the key: %s", body)
	}
	// In the Rating Ann shows only her name and photo: no key, email, city or about.
	city := "City" + rand.Text()[:8]
	ann.do("PATCH", "/api/me", map[string]any{"city": city, "about": "about-" + city}, 200)
	scored := chatGoal(t, ann, "I want to read 2 books")
	ann.do("PATCH", "/api/goals/"+scored["id"].(string), map[string]string{"status": "done"}, 200)
	for _, path := range []string{"/api/rating", "/api/rating/" + me["id"].(string)} {
		body := bob.raw("GET", path)
		if !strings.Contains(body, me["display_name"].(string)) {
			t.Fatalf("%s does not list Ann: %s", path, body)
		}
		for _, private := range []string{key, key[len(key)-4:] + `"`, city, "ann@"} {
			if strings.Contains(body, private) {
				t.Fatalf("%s leaks %q: %s", path, private, body)
			}
		}
	}
	// At rest it is ciphertext.
	pool, err := store.Open(context.Background(), os.Getenv("DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	var enc []byte
	if err := pool.QueryRow(context.Background(), "SELECT garmin_key_enc FROM users WHERE id = $1", me["id"]).Scan(&enc); err != nil {
		t.Fatal(err)
	}
	if len(enc) == 0 || strings.Contains(string(enc), key) {
		t.Fatalf("stored key is not encrypted: %q", enc)
	}

	// Bob's actions never touch Ann's key.
	bob.do("DELETE", "/api/me/garmin", nil, 200)
	if ann.do("GET", "/api/me", nil, 200)["garmin"].(map[string]any)["connected"] != true {
		t.Fatal("Bob removed Ann's key")
	}
	ann.do("PUT", "/api/me/garmin", map[string]string{"api_key": "short-key-123"}, 400)
	ann.do("PUT", "/api/me/garmin", map[string]string{"api_key": "ключ-ключ-ключ-ключ"}, 400)
	ann.do("PUT", "/api/me/garmin", map[string]string{"api_key": "has space inside"}, 400)
	gone := ann.do("DELETE", "/api/me/garmin", nil, 200)["garmin"].(map[string]any)
	if gone["connected"] != false || gone["last4"] != "" {
		t.Fatalf("after delete: %v", gone)
	}
}

func TestGarminKeyNeedsTheServerKey(t *testing.T) {
	srv := newServerWith(t, config.Config{DevLoginEnabled: true})
	c := signIn(t, srv.URL, "Ann "+rand.Text())
	c.do("PUT", "/api/me/garmin", map[string]string{"api_key": "garmin-" + rand.Text()}, 503)
	c.do("POST", "/api/auth/google", map[string]string{"credential": "ok:1:a@b.c:A"}, 404)
}
