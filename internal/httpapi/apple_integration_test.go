package httpapi_test

import (
	"context"
	"crypto/rand"
	"net/http"
	"net/http/httptest"
	"os"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/forzenson/transformator/internal/ai"
	"github.com/forzenson/transformator/internal/config"
	"github.com/forzenson/transformator/internal/httpapi"
	"github.com/forzenson/transformator/internal/store"
)

func TestAnIPhoneSendsAppleWatchData(t *testing.T) {
	srv := newServer(t)
	ann, bob := signIn(t, srv.URL, "Ann "+rand.Text()), signIn(t, srv.URL, "Bob "+rand.Text())
	days := func(c client) []any { return c.do("GET", "/api/me/apple", nil, 200)["days"].([]any) }

	made := ann.do("PUT", "/api/me/apple", map[string]string{"time_zone": "Pacific/Kiritimati"}, 200)
	first := made["key"].(string)
	apple := made["user"].(map[string]any)["apple"].(map[string]any)
	if apple["connected"] != true || apple["last_data_at"] != nil {
		t.Fatalf("a new key: %v", apple)
	}
	if strings.Contains(ann.raw("GET", "/api/me"), first) {
		t.Fatal("the profile shows the key again")
	}
	phone := func(key string) client { return client{t: t, base: srv.URL, token: key} }
	const path = "/api/health/apple"
	phone(first).do("POST", path, map[string]any{"steps": "5 000", "exercise": "20 min", "name": "extra"}, 200)
	// Later the same day; what is not sent stays.
	phone(first).do("POST", path, map[string]any{"steps": 8432.4, "distance": "6,1 km"}, 200)
	// The day is the participant's, not the server's.
	loc, _ := time.LoadLocation("Pacific/Kiritimati")
	want := map[string]any{
		"date": time.Now().In(loc).Format("2006-01-02"), "steps": 8432., "distance_m": 6100., "exercise_min": 20., "energy_kcal": nil,
	}
	if got := days(ann); len(got) != 1 || !reflect.DeepEqual(got[0], want) {
		t.Fatalf("days: %v, want %v", got, want)
	}
	if me := ann.do("GET", "/api/me", nil, 200)["apple"].(map[string]any); me["last_data_at"] == nil {
		t.Fatalf("after data: %v", me)
	}
	if n := len(days(bob)); n != 0 {
		t.Fatalf("Bob sees %d of Ann's days", n)
	}

	phone(first).do("POST", path, map[string]any{}, 400)
	phone(first).do("POST", path, map[string]any{"steps": "a lot"}, 400)
	phone("").do("POST", path, map[string]any{"steps": 1}, 401)
	phone("tfm_wrong").do("POST", path, map[string]any{"steps": 1}, 401)
	// The key only adds data, and a sign-in is not a key.
	phone(first).do("GET", "/api/me", nil, 401)
	ann.do("POST", path, map[string]any{"steps": 1}, 401)

	// A new key replaces the old one and keeps the data.
	second := ann.do("PUT", "/api/me/apple", map[string]string{"time_zone": "nowhere"}, 200)["key"].(string)
	phone(first).do("POST", path, map[string]any{"steps": 1}, 401)
	phone(second).do("POST", path, map[string]any{"steps": 1}, 200)

	// Removing it deletes the data too.
	off := ann.do("DELETE", "/api/me/apple", nil, 200)["apple"].(map[string]any)
	if off["connected"] != false || off["last_data_at"] != nil || len(days(ann)) != 0 {
		t.Fatalf("after removing: %v", off)
	}
	phone(second).do("POST", path, map[string]any{"steps": 1}, 401)
	ann.do("PUT", "/api/me/apple", map[string]string{"time_zone": "UTC"}, 200)
	if n := len(days(ann)); n != 0 {
		t.Fatalf("%d removed days came back", n)
	}
}

func TestTheCoachSeesAppleWatchData(t *testing.T) {
	if os.Getenv("INTEGRATION") == "" {
		t.Skip("set INTEGRATION=1 and DATABASE_URL (make test-integration)")
	}
	ctx := context.Background()
	pool, err := store.Open(ctx, os.Getenv("DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	if err := store.Migrate(ctx, pool); err != nil {
		t.Fatal(err)
	}
	var seen []ai.Request
	busy := false
	srv := httptest.NewServer(httpapi.New(config.Config{DevLoginEnabled: true}, pool, recorder{seen: &seen, busy: &busy}).Handler())
	t.Cleanup(srv.Close)
	ann := signIn(t, srv.URL, "Ann "+rand.Text())
	say := func() any {
		conv := ann.do("POST", "/api/conversations", map[string]any{}, 201)
		ann.do("POST", "/api/conversations/"+conv["id"].(string)+"/messages", map[string]string{"content": "hi"}, 200)
		return seen[len(seen)-1].AppleWatch
	}
	if got := say(); got != nil {
		t.Fatalf("without a watch: %v", got)
	}
	key := ann.do("PUT", "/api/me/apple", map[string]string{"time_zone": "UTC"}, 200)["key"].(string)
	if code := status(t, client{base: srv.URL, token: key}, http.MethodPost, "/api/health/apple", `{"steps": 9000}`); code != 200 {
		t.Fatalf("sending: %d", code)
	}
	// 28 days are kept: today is one of them.
	if _, err := pool.Exec(ctx, `INSERT INTO apple_health_days (user_id, day, steps)
		SELECT $1, (now() AT TIME ZONE 'UTC')::date - n, 1 FROM (VALUES (27), (28)) v(n)`, idOf(t, ann)); err != nil {
		t.Fatal(err)
	}
	if code := status(t, client{base: srv.URL, token: key}, http.MethodPost, "/api/health/apple", `{"steps": 9000}`); code != 200 {
		t.Fatalf("sending again: %d", code)
	}
	var kept int
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM apple_health_days WHERE user_id = $1", idOf(t, ann)).Scan(&kept); err != nil || kept != 2 {
		t.Fatalf("%d days kept, want 2 (%v)", kept, err)
	}
	got, _ := say().([]httpapi.AppleDay)
	if len(got) != 2 || *got[0].Steps != 9000 {
		t.Fatalf("the coach gets %+v", got)
	}
}
