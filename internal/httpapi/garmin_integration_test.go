package httpapi_test

import (
	"context"
	"crypto/rand"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/forzenson/transformator/internal/ai"
	"github.com/forzenson/transformator/internal/config"
	"github.com/forzenson/transformator/internal/garmin"
	"github.com/forzenson/transformator/internal/garmin/garmintest"
	"github.com/forzenson/transformator/internal/httpapi"
	"github.com/forzenson/transformator/internal/store"
)

func TestTheCoachSeesGarminData(t *testing.T) {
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
	key := "garmin-key-" + rand.Text()
	fake := garmintest.NewFake(key)
	t.Cleanup(fake.Close)
	var seen []ai.Request
	busy := false
	cfg := config.Config{DevLoginEnabled: true, GarminKeySecret: strings.Repeat("0f", 32), GarminAPIURL: fake.URL}
	srv := httptest.NewServer(httpapi.New(cfg, pool, recorder{Fake: ai.Fake{Points: 20}, seen: &seen, busy: &busy}).Handler())
	t.Cleanup(srv.Close)

	ann := signIn(t, srv.URL, "Ann "+rand.Text())
	bob := signIn(t, srv.URL, "Bob "+rand.Text())
	conv := ann.do("POST", "/api/conversations", map[string]any{}, 201)
	path := "/api/conversations/" + conv["id"].(string) + "/messages"

	// No key: the coach gets no Garmin data.
	ann.do("POST", path, map[string]string{"content": "hi"}, 200)
	if seen[len(seen)-1].Garmin != nil {
		t.Fatalf("Garmin data without a key: %v", seen[len(seen)-1].Garmin)
	}
	ann.do("GET", "/api/me/garmin/activity", nil, 404)

	ann.do("PUT", "/api/me/garmin", map[string]string{"api_key": key}, 200)
	ann.do("POST", path, map[string]string{"content": "what can I do?"}, 200)
	snap, ok := seen[len(seen)-1].Garmin.(garmin.Snapshot)
	if !ok || len(snap.Activities) != 1 || snap.Activities[0]["activityType"] != "running" {
		t.Fatalf("Garmin data for the coach: %#v", seen[len(seen)-1].Garmin)
	}
	if act := ann.do("GET", "/api/me/garmin/activity", nil, 200); len(act["activities"].([]any)) != 1 {
		t.Fatalf("activity for Profile: %v", act)
	}
	// Bob has no key and sees nothing of Ann's; with a key Garmin refuses he
	// still gets nothing of hers.
	bob.do("GET", "/api/me/garmin/activity", nil, 404)
	bob.do("PUT", "/api/me/garmin", map[string]string{"api_key": "bobs-key-" + rand.Text()}, 200)
	bob.do("GET", "/api/me/garmin/activity", nil, 409)
	bob.do("POST", "/api/conversations/"+conv["id"].(string)+"/messages", map[string]string{"content": "x"}, 404)

	// Garmin refuses the key: the chat still works, the coach goes without,
	// and Profile says the key was refused.
	other := "garmin-key-" + rand.Text()
	ann.do("PUT", "/api/me/garmin", map[string]string{"api_key": other}, 200)
	ann.do("POST", path, map[string]string{"content": "and now?"}, 200)
	if seen[len(seen)-1].Garmin != nil {
		t.Fatalf("Garmin data from a refused key: %v", seen[len(seen)-1].Garmin)
	}
	if me := ann.do("GET", "/api/me", nil, 200); me["garmin"].(map[string]any)["rejected"] != true {
		t.Fatalf("refused key not marked: %v", me["garmin"])
	}
	ann.do("GET", "/api/me/garmin/activity", nil, 409)
	// A new key clears the mark.
	if me := ann.do("PUT", "/api/me/garmin", map[string]string{"api_key": key}, 200); me["garmin"].(map[string]any)["rejected"] != false {
		t.Fatalf("new key still marked: %v", me["garmin"])
	}
	ann.do("GET", "/api/me/garmin/activity", nil, 200)

	// Garmin down: the failure is remembered, so Garmin is not asked on every
	// message, and the key is not marked refused. Saving a key reads afresh.
	cat := signIn(t, srv.URL, "Cat "+rand.Text())
	cat.do("PUT", "/api/me/garmin", map[string]string{"api_key": key}, 200)
	fake.RevokeToken.Store(true) // the cached token is refused, and the exchange fails
	fake.TokenStatus.Store(503)
	cat.do("GET", "/api/me/garmin/activity", nil, 502)
	calls := fake.TokenCalls.Load()
	fake.TokenStatus.Store(0)
	cat.do("GET", "/api/me/garmin/activity", nil, 502)
	if fake.TokenCalls.Load() != calls {
		t.Fatal("Garmin asked again right after it failed")
	}
	if me := cat.do("GET", "/api/me", nil, 200); me["garmin"].(map[string]any)["rejected"] != false {
		t.Fatalf("Garmin being down marked the key: %v", me["garmin"])
	}
	cat.do("PUT", "/api/me/garmin", map[string]string{"api_key": key}, 200)
	cat.do("GET", "/api/me/garmin/activity", nil, 200)

	// Garmin too slow for the chat: the chat waits once, then goes without
	// for a while instead of waiting on every message.
	t.Cleanup(httpapi.SetCoachGarminWait(300 * time.Millisecond))
	fake.Stall.Store(int64(5 * time.Second))
	t.Cleanup(func() { fake.Stall.Store(0) })
	dan := signIn(t, srv.URL, "Dan "+rand.Text())
	dan.do("PUT", "/api/me/garmin", map[string]string{"api_key": key}, 200)
	danConv := dan.do("POST", "/api/conversations", map[string]any{}, 201)
	danPath := "/api/conversations/" + danConv["id"].(string) + "/messages"
	before := fake.DataCalls.Load()
	dan.do("POST", danPath, map[string]string{"content": "one"}, 200)
	dan.do("POST", danPath, map[string]string{"content": "two"}, 200)
	if n := fake.DataCalls.Load() - before; n != 1 {
		t.Fatalf("Garmin data calls for two messages while slow: %d, want 1", n)
	}
	if seen[len(seen)-1].Garmin != nil {
		t.Fatalf("Garmin data although Garmin was too slow: %v", seen[len(seen)-1].Garmin)
	}
}
