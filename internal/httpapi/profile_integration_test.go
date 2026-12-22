package httpapi_test

import (
	"bytes"
	"context"
	"crypto/rand"
	"errors"
	"io"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"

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

func TestOnlyTheSignInThatMadeTheAccountSaysSo(t *testing.T) {
	srv := newServer(t)
	anon := client{t: t, base: srv.URL}
	post := func(path string, body map[string]string) any {
		return anon.do("POST", "/api/auth/"+path, body, 200)["new_user"]
	}
	google := map[string]string{"credential": "ok:" + rand.Text() + ":a@example.com:Ann"}
	password := map[string]string{"email": rand.Text() + "@example.com", "password": "1"}
	if post("google", google) != true || post("google", google) != false {
		t.Fatal("Google: new only the first time")
	}
	if post("register", map[string]string{"email": password["email"], "password": "1", "display_name": "Ann"}) != true || post("login", password) != false {
		t.Fatal("password: new only when registering")
	}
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
	complete(t, ann, scored["id"].(string))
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

func TestProfileDetailsRoundTrip(t *testing.T) {
	srv := newServer(t)
	c := signIn(t, srv.URL, "Ann "+rand.Text())
	me := c.do("PATCH", "/api/me", map[string]any{
		"country": " Ukraine ", "city": "Kyiv", "about": "Runner", "height_cm": 168, "weight_kg": 60, "age": 34,
		"sex": "female", "goals_public": false,
	}, 200)
	if me["country"] != "Ukraine" || me["height_cm"] != float64(168) || me["weight_kg"] != float64(60) ||
		me["age"] != float64(34) || me["sex"] != "female" || me["goals_public"] != false {
		t.Fatalf("me: %v", me)
	}
	// Leaving a field out keeps it; null clears a number.
	me = c.do("PATCH", "/api/me", map[string]any{"weight_kg": nil}, 200)
	if me["weight_kg"] != nil || me["height_cm"] != float64(168) || me["age"] != float64(34) || me["country"] != "Ukraine" {
		t.Fatalf("after clearing weight: %v", me)
	}
	for _, bad := range []map[string]any{
		{"height_cm": 20}, {"weight_kg": 1000}, {"age": 3}, {"age": 30.5}, {"age": "30"},
		{"sex": "robot"}, {"country": strings.Repeat("я", 81)},
	} {
		c.do("PATCH", "/api/me", bad, 400)
	}
	if got := c.do("GET", "/api/me", nil, 200); got["age"] != float64(34) || got["sex"] != "female" {
		t.Fatalf("a refused patch changed the profile: %v", got)
	}
}

// A tiny valid PNG.
var pngBytes = []byte{
	0x89, 'P', 'N', 'G', 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 'I', 'H', 'D', 'R', 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0,
	0x1f, 0x15, 0xc4, 0x89, 0, 0, 0, 0x0a, 'I', 'D', 'A', 'T', 0x78, 0x9c, 0x63, 0, 1, 0, 0, 5, 0, 1, 0x0d, 0x0a, 0x2d,
	0xb4, 0, 0, 0, 0, 'I', 'E', 'N', 'D', 0xae, 0x42, 0x60, 0x82,
}

func TestAvatarUpload(t *testing.T) {
	srv := newServer(t)
	ann := signIn(t, srv.URL, "Ann "+rand.Text())
	bob := signIn(t, srv.URL, "Bob "+rand.Text())

	me := ann.body("PUT", "/api/me/avatar", "image/png", pngBytes, 200)
	url, _ := me["avatar_url"].(string)
	if me["custom_avatar"] != true || !strings.HasPrefix(url, "/api/avatars/"+me["id"].(string)+"/") {
		t.Fatalf("me: %v", me)
	}
	// The picture loads without a token (as in <img>), with our own type.
	res, err := http.Get(srv.URL + url)
	if err != nil {
		t.Fatal(err)
	}
	got, _ := io.ReadAll(res.Body)
	res.Body.Close()
	if res.StatusCode != 200 || res.Header.Get("Content-Type") != "image/png" || !bytes.Equal(got, pngBytes) ||
		res.Header.Get("X-Content-Type-Options") != "nosniff" || res.Header.Get("Content-Security-Policy") != "default-src 'none'" ||
		!strings.Contains(res.Header.Get("Cache-Control"), "immutable") {
		t.Fatalf("avatar: %d %v %d bytes", res.StatusCode, res.Header, len(got))
	}
	// The Rating shows it to others.
	scored := chatGoal(t, ann, "I want to swim 1 km")
	complete(t, ann, scored["id"].(string))
	if p := participant(t, bob, me["id"].(string)); p["avatar_url"] != url {
		t.Fatalf("rating avatar: %v, want %s", p["avatar_url"], url)
	}

	// Only the current version is served: a new upload retires the old URL.
	if r, _ := http.Get(srv.URL + url + "1"); r.StatusCode != 404 {
		t.Fatalf("a made-up version served: %d", r.StatusCode)
	}
	time.Sleep(5 * time.Millisecond) // the version is in milliseconds
	again := ann.body("PUT", "/api/me/avatar", "image/png", pngBytes, 200)["avatar_url"].(string)
	if again == url {
		t.Fatal("a new upload must change the URL")
	}
	if r, _ := http.Get(srv.URL + url); r.StatusCode != 404 {
		t.Fatalf("old version still served: %d", r.StatusCode)
	}
	url = again

	// Not a picture: refused, whatever the header says.
	ann.body("PUT", "/api/me/avatar", "image/png", []byte("<svg onload=alert(1)>"), 400)
	ann.body("PUT", "/api/me/avatar", "image/jpeg", bytes.Repeat([]byte{0xff}, 600<<10), 413)

	// Bob removing his (absent) avatar leaves Ann's.
	bob.do("DELETE", "/api/me/avatar", nil, 200)
	if r, _ := http.Get(srv.URL + url); r.StatusCode != 200 {
		t.Fatalf("Bob's delete removed Ann's avatar: %d", r.StatusCode)
	}
	cleared := ann.do("DELETE", "/api/me/avatar", nil, 200)
	if cleared["custom_avatar"] != false || cleared["avatar_url"] != "" {
		t.Fatalf("after delete: %v", cleared)
	}
	if r, _ := http.Get(srv.URL + url); r.StatusCode != 404 {
		t.Fatalf("deleted avatar still served: %d", r.StatusCode)
	}
}

func TestPrivateGoalsHideAchievements(t *testing.T) {
	srv := newServer(t)
	ann := signIn(t, srv.URL, "Ann "+rand.Text())
	bob := signIn(t, srv.URL, "Bob "+rand.Text())
	g := chatGoal(t, ann, "I want to read 2 books")
	complete(t, ann, g["id"].(string))
	annID := ann.do("GET", "/api/me", nil, 200)["id"].(string)

	if n := len(bob.do("GET", "/api/rating/"+annID, nil, 200)["achievements"].([]any)); n != 1 {
		t.Fatalf("public: %d achievements", n)
	}
	ann.do("PATCH", "/api/me", map[string]any{"goals_public": false}, 200)
	card := bob.do("GET", "/api/rating/"+annID, nil, 200)
	p := card["participant"].(map[string]any)
	if len(card["achievements"].([]any)) != 0 || p["goals_private"] != true || p["points"] != float64(10) {
		t.Fatalf("private, as Bob sees it: %v", card)
	}
	if body := bob.raw("GET", "/api/rating/"+annID); strings.Contains(body, g["title"].(string)) {
		t.Fatalf("private title leaked: %s", body)
	}
	// Ann still sees her own.
	if n := len(ann.do("GET", "/api/rating/"+annID, nil, 200)["achievements"].([]any)); n != 1 {
		t.Fatalf("Ann's own card: %d achievements", n)
	}
	if participant(t, bob, annID)["goals_private"] != true {
		t.Fatal("the Rating row must say the goals are private")
	}
}
