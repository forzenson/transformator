package httpapi_test

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"

	"github.com/forzenson/transformator/internal/ai"
	"github.com/forzenson/transformator/internal/config"
	"github.com/forzenson/transformator/internal/httpapi"
	"github.com/forzenson/transformator/internal/store"
)

// These tests run against a real Postgres: `make test-integration`.
func newServer(t *testing.T) *httptest.Server {
	t.Helper()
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
	cfg := config.Config{DevLoginEnabled: true, PublicBaseURL: "http://test"}
	srv := httptest.NewServer(httpapi.New(cfg, pool, ai.Fake{}).Handler())
	t.Cleanup(srv.Close)
	return srv
}

type client struct {
	t     *testing.T
	base  string
	token string
}

func (c client) do(method, path string, body any, wantStatus int) map[string]any {
	c.t.Helper()
	var buf bytes.Buffer
	if body != nil {
		_ = json.NewEncoder(&buf).Encode(body)
	}
	req, _ := http.NewRequest(method, c.base+path, &buf)
	if c.token != "" {
		req.Header.Set("Authorization", "Bearer "+c.token)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		c.t.Fatal(err)
	}
	defer res.Body.Close()
	out := map[string]any{}
	_ = json.NewDecoder(res.Body).Decode(&out)
	if res.StatusCode != wantStatus {
		c.t.Fatalf("%s %s: status %d, want %d: %v", method, path, res.StatusCode, wantStatus, out)
	}
	return out
}

func signIn(t *testing.T, base, name string) client {
	c := client{t: t, base: base}
	out := c.do("POST", "/api/auth/dev-login", map[string]string{"display_name": name}, 200)
	c.token = out["token"].(string)
	return c
}

func TestChatCreatesGoalAndFolderShare(t *testing.T) {
	srv := newServer(t)
	ann := signIn(t, srv.URL, "Ann")

	conv := ann.do("POST", "/api/conversations", map[string]any{}, 201)
	reply := ann.do("POST", "/api/conversations/"+conv["id"].(string)+"/messages",
		map[string]string{"content": "I want to learn to swim"}, 200)
	goals := reply["created_goals"].([]any)
	if len(goals) != 1 {
		t.Fatalf("want 1 created goal, got %v", reply)
	}
	goalID := goals[0].(map[string]any)["id"].(string)

	folder := ann.do("POST", "/api/folders", map[string]string{"name": "Health"}, 201)
	folderID := folder["id"].(string)
	ann.do("PATCH", "/api/goals/"+goalID, map[string]any{"folder_id": folderID}, 200)
	renamed := ann.do("PATCH", "/api/folders/"+folderID, map[string]string{"name": "Health & sport"}, 200)
	if renamed["goal_count"] != float64(1) {
		t.Fatalf("renamed folder goal_count: %v", renamed)
	}

	share := ann.do("POST", "/api/shares", map[string]string{"folder_id": folderID}, 201)
	token := share["token"].(string)
	anon := client{t: t, base: srv.URL}
	pub := anon.do("GET", "/api/public/shares/"+token, nil, 200)
	if pub["kind"] != "folder" || len(pub["goals"].([]any)) != 1 || pub["owner"] != "Ann" {
		t.Fatalf("public share: %v", pub)
	}

	ann.do("DELETE", "/api/shares/"+token, nil, 204)
	anon.do("GET", "/api/public/shares/"+token, nil, 404)
}

func TestUsersCannotTouchEachOthersData(t *testing.T) {
	srv := newServer(t)
	ann := signIn(t, srv.URL, "Ann")
	bob := signIn(t, srv.URL, "Bob")

	goal := ann.do("POST", "/api/goals", map[string]string{"title": "Ann's goal"}, 201)
	annFolder := ann.do("POST", "/api/folders", map[string]string{"name": "Ann's"}, 201)
	bobGoal := bob.do("POST", "/api/goals", map[string]string{"title": "Bob's goal"}, 201)

	bob.do("GET", "/api/goals/"+goal["id"].(string), nil, 404)
	bob.do("PATCH", "/api/goals/"+goal["id"].(string), map[string]string{"title": "x"}, 404)
	bob.do("DELETE", "/api/goals/"+goal["id"].(string), nil, 404)
	bob.do("GET", "/api/folders/"+annFolder["id"].(string), nil, 404)
	// Filing his goal into Ann's folder would leak it through her folder share.
	bob.do("PATCH", "/api/goals/"+bobGoal["id"].(string), map[string]string{"folder_id": annFolder["id"].(string)}, 400)
	bob.do("POST", "/api/shares", map[string]string{"goal_id": goal["id"].(string)}, 404)
}
