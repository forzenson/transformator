package httpapi_test

import (
	"context"
	"crypto/rand"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/forzenson/transformator/internal/ai"
	"github.com/forzenson/transformator/internal/config"
	"github.com/forzenson/transformator/internal/httpapi"
	"github.com/forzenson/transformator/internal/store"
)

func TestTheCoachIsToldTheAppsLanguage(t *testing.T) {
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
	conv := ann.do("POST", "/api/conversations", map[string]any{}, 201)

	// 4000 letters fit in any alphabet, though these take two bytes each.
	req, _ := http.NewRequest("POST", srv.URL+"/api/conversations/"+conv["id"].(string)+"/messages", strings.NewReader(`{"content":"`+strings.Repeat("я", 4000)+`"}`))
	req.Header.Set("Authorization", "Bearer "+ann.token)
	req.Header.Set("Accept-Language", "uk")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != 200 || len(seen) != 1 || seen[0].Language != "uk" {
		t.Fatalf("status %d, the coach saw %+v", resp.StatusCode, seen)
	}
}
