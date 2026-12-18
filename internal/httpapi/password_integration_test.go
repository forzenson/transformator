package httpapi_test

import (
	"crypto/rand"
	"strings"
	"testing"
)

func TestSignUpAndInWithEmailAndPassword(t *testing.T) {
	srv := newServer(t)
	anon := client{t: t, base: srv.URL}
	email := "ann." + strings.ToLower(rand.Text()) + "@example.com"

	// Any password will do.
	out := anon.do("POST", "/api/auth/register", map[string]string{"email": " " + email + " ", "password": "1", "display_name": "Ann"}, 200)
	if out["token"] == "" || out["user"].(map[string]any)["email"] != email {
		t.Fatalf("register: %v", out)
	}
	if _, leaked := out["user"].(map[string]any)["password_hash"]; leaked {
		t.Fatalf("the hash leaks: %v", out)
	}
	ann := client{t: t, base: srv.URL, token: out["token"].(string)}
	id := ann.do("GET", "/api/me", nil, 200)["id"]

	// One password account per email, case ignored.
	anon.do("POST", "/api/auth/register", map[string]string{"email": strings.ToUpper(email), "password": "x", "display_name": "Eve"}, 409)

	in := anon.do("POST", "/api/auth/login", map[string]string{"email": strings.ToUpper(email), "password": "1"}, 200)
	if in["user"].(map[string]any)["id"] != id {
		t.Fatalf("signed in as someone else: %v", in)
	}
	wrong := anon.do("POST", "/api/auth/login", map[string]string{"email": email, "password": "2"}, 401)
	nobody := anon.do("POST", "/api/auth/login", map[string]string{"email": "nobody." + email, "password": "1"}, 401)
	if wrong["error"].(map[string]any)["message"] != nobody["error"].(map[string]any)["message"] {
		t.Fatalf("a wrong email and a wrong password answer differently: %v / %v", wrong, nobody)
	}

	anon.do("POST", "/api/auth/register", map[string]string{"email": "not-an-email", "password": "1", "display_name": "A"}, 400)
	anon.do("POST", "/api/auth/register", map[string]string{"email": "b" + email, "password": "", "display_name": "A"}, 400)
	anon.do("POST", "/api/auth/register", map[string]string{"email": "b" + email, "password": "1", "display_name": " "}, 400)
	anon.do("POST", "/api/auth/login", map[string]string{"email": email, "password": strings.Repeat("a", 73)}, 400)
}

func TestAGoogleAccountIsNotAPasswordAccount(t *testing.T) {
	srv := newServer(t)
	anon := client{t: t, base: srv.URL}
	email := "g." + strings.ToLower(rand.Text()) + "@example.com"
	_, google := googleSignIn(t, srv.URL, "ok:"+rand.Text()+":"+email+":Gail")

	// The Google account has no password: no password opens it.
	anon.do("POST", "/api/auth/login", map[string]string{"email": email, "password": ""}, 400)
	anon.do("POST", "/api/auth/login", map[string]string{"email": email, "password": "x"}, 401)

	// The same email can make a password account; it is a user of its own.
	reg := anon.do("POST", "/api/auth/register", map[string]string{"email": email, "password": "x", "display_name": "Gail"}, 200)
	in := anon.do("POST", "/api/auth/login", map[string]string{"email": email, "password": "x"}, 200)
	if in["user"].(map[string]any)["id"] != reg["user"].(map[string]any)["id"] || reg["user"].(map[string]any)["id"] == google["id"] {
		t.Fatalf("google %v, registered %v, signed in %v", google["id"], reg["user"], in["user"])
	}
}
