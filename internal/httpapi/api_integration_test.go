package httpapi_test

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/forzenson/transformator/internal/ai"
	"github.com/forzenson/transformator/internal/config"
	"github.com/forzenson/transformator/internal/httpapi"
	"github.com/forzenson/transformator/internal/store"
)

// These tests run against a real Postgres: `make test-integration`.
func newServer(t *testing.T) *httptest.Server {
	t.Helper()
	return newServerWith(t, config.Config{
		DevLoginEnabled: true,
		GoogleClientID:  "test-client", GarminKeySecret: strings.Repeat("0f", 32),
	})
}

func newServerWith(t *testing.T, cfg config.Config) *httptest.Server {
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
	api := httpapi.New(cfg, pool, ai.Fake{Points: 10})
	if cfg.GoogleClientID != "" {
		api = api.WithGoogle(fakeGoogle{})
	}
	srv := httptest.NewServer(api.Handler())
	t.Cleanup(srv.Close)
	return srv
}

type client struct {
	name  string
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

// body sends raw bytes with a content type and decodes the JSON answer.
func (c client) body(method, path, contentType string, data []byte, wantStatus int) map[string]any {
	c.t.Helper()
	req, _ := http.NewRequest(method, c.base+path, bytes.NewReader(data))
	req.Header.Set("Content-Type", contentType)
	req.Header.Set("Authorization", "Bearer "+c.token)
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

// raw returns the response body as text.
func (c client) raw(method, path string) string {
	c.t.Helper()
	req, _ := http.NewRequest(method, c.base+path, nil)
	req.Header.Set("Authorization", "Bearer "+c.token)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		c.t.Fatal(err)
	}
	defer res.Body.Close()
	b, _ := io.ReadAll(res.Body)
	if res.StatusCode != http.StatusOK {
		c.t.Fatalf("%s %s: status %d: %s", method, path, res.StatusCode, b)
	}
	return string(b)
}

func signIn(t *testing.T, base, name string) client {
	c := client{t: t, base: base, name: name}
	out := c.do("POST", "/api/auth/dev-login", map[string]string{"display_name": name}, 200)
	c.token = out["token"].(string)
	return c
}

func TestChatCreatesGoal(t *testing.T) {
	srv := newServer(t)
	ann := signIn(t, srv.URL, "Ann "+rand.Text())

	conv := ann.do("POST", "/api/conversations", map[string]any{}, 201)
	path := "/api/conversations/" + conv["id"].(string) + "/messages"
	// The coach asks first; a no creates nothing, a yes creates the goal.
	ask := ann.do("POST", path, map[string]string{"content": "I want to learn to swim"}, 200)
	if n := len(ask["created_goals"].([]any)); n != 0 {
		t.Fatalf("created %d goals before asking", n)
	}
	// The proposal is marked, so the app can offer Yes / No; the question is not.
	if msgs := ask["messages"].([]any); msgs[0].(map[string]any)["proposal"] != false || msgs[1].(map[string]any)["proposal"] != true {
		t.Fatalf("proposal flags: %v", msgs)
	}
	if n := len(ann.do("POST", path, map[string]string{"content": "no"}, 200)["created_goals"].([]any)); n != 0 {
		t.Fatalf("a no created %d goals", n)
	}
	ann.do("POST", path, map[string]string{"content": "I want to learn to swim"}, 200)
	reply := ann.do("POST", path, map[string]string{"content": "yes"}, 200)
	goals := reply["created_goals"].([]any)
	if len(goals) != 1 {
		t.Fatalf("want 1 created goal, got %v", reply)
	}
	if reply["messages"].([]any)[1].(map[string]any)["proposal"] != false {
		t.Fatalf("the reply that created the goal is marked a proposal: %v", reply)
	}
	stored := ann.do("GET", path, nil, 200)["messages"].([]any)
	if len(stored) != 8 || stored[1].(map[string]any)["proposal"] != true || stored[3].(map[string]any)["proposal"] != false {
		t.Fatalf("stored proposal flags: %v", stored)
	}
	if n := len(ann.do("GET", "/api/goals", nil, 200)["goals"].([]any)); n != 1 {
		t.Fatalf("goals after a no and a yes: %d", n)
	}
	goal := goals[0].(map[string]any)
	steps, _ := goal["steps"].([]any)
	if len(steps) != 3 || strings.Contains(goal["description"].(string), steps[0].(string)) {
		t.Fatalf("chat goal steps: %v", goal)
	}
	hand := ann.do("POST", "/api/goals", map[string]string{"title": "By hand"}, 201)
	if steps, ok := hand["steps"].([]any); !ok || len(steps) != 0 {
		t.Fatalf("a goal by hand: %v", hand)
	}
	goalID := goal["id"].(string)
	if goal["points"] != float64(10) || goal["from_chat"] != true {
		t.Fatalf("chat goal: %v", goal)
	}

	ann.do("PATCH", "/api/goals/"+goalID, map[string]any{"category": "  Health "}, 200)
	cats := ann.do("GET", "/api/categories", nil, 200)["categories"].([]any)
	if len(cats) != 1 || cats[0] != "Health" {
		t.Fatalf("categories: %v", cats)
	}
	if n := len(ann.do("GET", "/api/goals?category=health", nil, 200)["goals"].([]any)); n != 1 {
		t.Fatalf("goals in health: %d", n)
	}
	if n := len(ann.do("GET", "/api/goals?category=Career", nil, 200)["goals"].([]any)); n != 0 {
		t.Fatalf("goals in career: %d", n)
	}
	ann.do("PATCH", "/api/goals/"+goalID, map[string]any{"points": 100}, 400)
}

func TestShareLinksAreGone(t *testing.T) {
	srv := newServer(t)
	ann := signIn(t, srv.URL, "Ann "+rand.Text())
	goal := ann.do("POST", "/api/goals", map[string]string{"title": "x"}, 201)
	ann.do("POST", "/api/shares", map[string]string{"goal_id": goal["id"].(string)}, 404)
	client{t: t, base: srv.URL}.do("GET", "/api/public/shares/abc", nil, 404)
}

func participant(t *testing.T, c client, id string) map[string]any {
	t.Helper()
	for _, p := range c.do("GET", "/api/rating", nil, 200)["participants"].([]any) {
		if p := p.(map[string]any); p["id"] == id {
			return p
		}
	}
	return nil
}

func chatGoal(t *testing.T, c client, content string) map[string]any {
	t.Helper()
	conv := c.do("POST", "/api/conversations", map[string]any{}, 201)
	return chatGoalIn(t, c, conv["id"].(string), content)
}

// chatGoalIn asks the coach for a goal in a conversation and says yes.
func chatGoalIn(t *testing.T, c client, convID, content string) map[string]any {
	t.Helper()
	path := "/api/conversations/" + convID + "/messages"
	c.do("POST", path, map[string]string{"content": content}, 200)
	return c.do("POST", path, map[string]string{"content": "yes"}, 200)["created_goals"].([]any)[0].(map[string]any)
}

func TestRatingCountsDoneGoalsFromTheCoach(t *testing.T) {
	srv := newServer(t)
	ann := signIn(t, srv.URL, "Ann "+rand.Text())
	bob := signIn(t, srv.URL, "Bob "+rand.Text())
	annID := ann.do("GET", "/api/me", nil, 200)["id"].(string)

	books := chatGoal(t, ann, "I want to read 3 books")
	run := chatGoal(t, ann, "I want to run 5 km")
	handGoal := ann.do("POST", "/api/goals", map[string]string{"title": "Secret plan", "description": "private"}, 201)
	if handGoal["from_chat"] != false {
		t.Fatalf("a goal made by hand is marked as from the chat: %v", handGoal)
	}
	if handGoal["points"] != float64(0) {
		t.Fatalf("a goal added by hand must earn nothing: %v", handGoal)
	}

	p := participant(t, bob, annID)
	if p == nil || p["points"] != float64(0) || p["active"] != float64(2) || p["completed"] != float64(0) {
		t.Fatalf("Ann before: %v", p)
	}

	done := complete(t, ann, books["id"].(string))
	if done["completed_at"] == nil {
		t.Fatalf("done goal has no completed_at: %v", done)
	}
	complete(t, ann, handGoal["id"].(string))

	p = participant(t, bob, annID)
	if p == nil || p["points"] != float64(10) || p["completed"] != float64(1) || p["active"] != float64(1) {
		t.Fatalf("Ann after: %v", p)
	}
	card := bob.do("GET", "/api/rating/"+annID, nil, 200)
	achievements := card["achievements"].([]any)
	// Scored goals only, in progress first: not the one added by hand.
	if len(achievements) != 2 || achievements[0].(map[string]any)["id"] != run["id"] ||
		achievements[0].(map[string]any)["status"] != "active" ||
		achievements[1].(map[string]any)["id"] != books["id"] || achievements[1].(map[string]any)["status"] != "done" {
		t.Fatalf("Ann's achievements: %v", card)
	}
	for _, a := range achievements {
		if _, leaked := a.(map[string]any)["description"]; leaked {
			t.Fatalf("an achievement leaks its description: %v", a)
		}
	}

	// A done goal cannot be reopened.
	ann.do("PATCH", "/api/goals/"+books["id"].(string), map[string]string{"status": "active"}, 400)
	ann.do("PATCH", "/api/goals/"+books["id"].(string), map[string]string{"title": "x"}, 409)
	if p = participant(t, bob, annID); p["points"] != float64(10) {
		t.Fatalf("Ann after trying to reopen: %v", p)
	}

	bob.do("GET", "/api/rating/"+uuid.NewString(), nil, 404)
}

func TestEditingAScoredGoalDropsItsPoints(t *testing.T) {
	srv := newServer(t)
	ann := signIn(t, srv.URL, "Ann "+rand.Text())
	g := chatGoal(t, ann, "I want to run a marathon")
	id := g["id"].(string)

	// The web app sends title, description and date on every save.
	kept := ann.do("PATCH", "/api/goals/"+id, map[string]any{
		"category": "Sport", "title": g["title"], "description": g["description"], "target_date": g["target_date"],
	}, 200)
	if kept["points"] != float64(10) {
		t.Fatalf("category or an unchanged title must keep the points: %v", kept)
	}
	if got := ann.do("PATCH", "/api/goals/"+id, map[string]string{"title": "Walk to the shop"}, 200); got["points"] != float64(0) {
		t.Fatalf("a new title must drop the points: %v", got)
	}
	// A status-only change keeps the points of a goal with a date.
	dated := chatGoal(t, ann, "I want to cycle 50 km")
	pool, err := store.Open(context.Background(), os.Getenv("DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	if _, err := pool.Exec(context.Background(), "UPDATE goals SET target_date = '2030-06-01' WHERE id = $1", dated["id"]); err != nil {
		t.Fatal(err)
	}
	if got := complete(t, ann, dated["id"].(string)); got["points"] != float64(10) {
		t.Fatalf("a status change must keep the points of a dated goal: %v", got)
	}
	for _, patch := range []map[string]any{{"description": "easier"}, {"target_date": "2030-01-01"}} {
		g := chatGoal(t, ann, "I want to swim 1 km")
		if got := ann.do("PATCH", "/api/goals/"+g["id"].(string), patch, 200); got["points"] != float64(0) {
			t.Fatalf("%v must drop the points: %v", patch, got)
		}
	}
}

func TestCategoriesIgnoreCase(t *testing.T) {
	srv := newServer(t)
	ann := signIn(t, srv.URL, "Ann "+rand.Text())
	ann.do("POST", "/api/goals", map[string]string{"title": "a", "category": "Health"}, 201)
	ann.do("POST", "/api/goals", map[string]string{"title": "b", "category": "health"}, 201)
	ann.do("POST", "/api/goals", map[string]string{"title": "c", "category": "Career"}, 201)
	cats := ann.do("GET", "/api/categories", nil, 200)["categories"].([]any)
	if len(cats) != 2 || cats[0] != "Career" || cats[1] != "Health" {
		t.Fatalf("categories: %v", cats)
	}
}

func TestUsersCannotTouchEachOthersData(t *testing.T) {
	srv := newServer(t)
	ann := signIn(t, srv.URL, "Ann "+rand.Text())
	bob := signIn(t, srv.URL, "Bob "+rand.Text())

	goal := ann.do("POST", "/api/goals", map[string]string{"title": "Ann's goal", "category": "Ann only"}, 201)

	bob.do("GET", "/api/goals/"+goal["id"].(string), nil, 404)
	bob.do("PATCH", "/api/goals/"+goal["id"].(string), map[string]string{"title": "x"}, 404)
	bob.do("DELETE", "/api/goals/"+goal["id"].(string), nil, 404)
	if n := len(bob.do("GET", "/api/goals?category=Ann%20only", nil, 200)["goals"].([]any)); n != 0 {
		t.Fatalf("Bob sees Ann's goals by category: %d", n)
	}
	if n := len(bob.do("GET", "/api/categories", nil, 200)["categories"].([]any)); n != 0 {
		t.Fatalf("Bob sees Ann's categories: %d", n)
	}
}

// recorder answers like the fake provider and keeps what the coach was sent;
// busy makes it answer as an overloaded provider.
type recorder struct {
	ai.Fake
	seen *[]ai.Request
	busy *bool
	// broken returns a goal the database refuses (empty title).
	broken *bool
}

func (r recorder) Reply(ctx context.Context, req ai.Request) (ai.Reply, error) {
	*r.seen = append(*r.seen, req)
	if *r.busy {
		return ai.Reply{}, fmt.Errorf("%w: overloaded", ai.ErrUnavailable)
	}
	if r.broken != nil && *r.broken {
		return ai.Reply{Text: "ok", Goals: []ai.GoalDraft{{Title: "", Points: 20}}}, nil
	}
	return r.Fake.Reply(ctx, req)
}

func TestTheCoachSeesOnlyTheParticipantsOpenGoals(t *testing.T) {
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
	busy, broken := false, false
	cfg := config.Config{DevLoginEnabled: true}
	srv := httptest.NewServer(httpapi.New(cfg, pool, recorder{Fake: ai.Fake{Points: 20}, seen: &seen, busy: &busy, broken: &broken}).Handler())
	t.Cleanup(srv.Close)

	ann := signIn(t, srv.URL, "Ann "+rand.Text())
	bob := signIn(t, srv.URL, "Bob "+rand.Text())
	book := "read book " + rand.Text()
	chatGoal(t, ann, "I want to "+book)
	done := chatGoal(t, ann, "I want to run 5 km")
	complete(t, ann, done["id"].(string))
	chatGoal(t, bob, "I want to swim 1 km")

	conv := ann.do("POST", "/api/conversations", map[string]any{}, 201)
	path := "/api/conversations/" + conv["id"].(string) + "/messages"
	ann.do("POST", "/api/goals", map[string]any{"title": "hand-added " + rand.Text()}, 201)
	ann.do("POST", path, map[string]string{"content": "what next?"}, 200)
	last := seen[len(seen)-1]
	if last.Language != "en" {
		t.Fatalf("language without the header: %q", last.Language)
	}
	if len(last.OpenGoals) != 1 || last.OpenGoals[0] != (ai.OpenGoal{Title: book, Points: 20}) {
		t.Fatalf("open goals: %+v, want only the scored %q", last.OpenGoals, book)
	}
	if last.Profile.Name != ann.name || last.Profile.Age != 0 {
		t.Fatalf("profile before filling it in: %+v", last.Profile)
	}
	ann.do("PATCH", "/api/me", map[string]any{"age": 34, "height_cm": 168, "weight_kg": 60, "sex": "female", "country": "Ukraine", "about": "Never ran"}, 200)
	ann.do("POST", path, map[string]string{"content": "and now?"}, 200)
	if got, want := seen[len(seen)-1].Profile, (ai.Profile{Name: ann.name, Age: 34, Gender: "female", HeightCM: 168, WeightKG: 60, Country: "Ukraine", About: "Never ran"}); got != want {
		t.Fatalf("profile for the coach: %+v, want %+v", got, want)
	}
	last = seen[len(seen)-2]
	if len(last.History) != 1 || last.History[0].Content != "what next?" {
		t.Fatalf("history: %+v", last.History)
	}
	if conv := ann.do("GET", "/api/conversations", nil, 200)["conversations"].([]any)[0].(map[string]any); conv["title"] != "what next?" {
		t.Fatalf("title: %v", conv)
	}

	busy = true
	out := ann.do("POST", path, map[string]string{"content": "hello?"}, 503)
	if out["error"].(map[string]any)["code"] != "unavailable" {
		t.Fatalf("busy: %v", out)
	}
	// A reply the database refuses also leaves no unanswered message.
	busy, broken = false, true
	ann.do("POST", path, map[string]string{"content": "hello again?"}, 500)
	if msgs := ann.do("GET", path, nil, 200)["messages"].([]any); len(msgs) != 4 {
		t.Fatalf("messages after a failed write: %v", msgs)
	}
	busy, broken = true, false
	// The unanswered message is not kept, so a resend leaves no orphan,
	// and a conversation whose first message failed keeps no title.
	fresh := ann.do("POST", "/api/conversations", map[string]any{}, 201)
	ann.do("POST", "/api/conversations/"+fresh["id"].(string)+"/messages", map[string]string{"content": "lost words"}, 503)
	for _, c := range ann.do("GET", "/api/conversations", nil, 200)["conversations"].([]any) {
		if c.(map[string]any)["title"] == "lost words" {
			t.Fatalf("a failed message titled the conversation: %v", c)
		}
	}
	if msgs := ann.do("GET", path, nil, 200)["messages"].([]any); len(msgs) != 4 {
		t.Fatalf("messages after a busy reply: %v", msgs)
	}

	busy = false
	// One that expired unanswered can still be done, so the coach must not make it anew.
	list := ann.do("GET", "/api/goals", nil, 200)["goals"].([]any)
	for _, g := range list {
		if g := g.(map[string]any); g["title"] == book {
			setGoal(t, g["id"].(string), "status = 'abandoned', expired_at = now()")
		}
	}
	other := ann.do("POST", "/api/conversations", map[string]any{}, 201)["id"].(string)
	ann.do("POST", "/api/conversations/"+other+"/messages", map[string]string{"content": "and now?"}, 200)
	if open := seen[len(seen)-1].OpenGoals; len(open) != 1 || open[0] != (ai.OpenGoal{Title: book, Points: 20, Expired: true}) {
		t.Fatalf("expired goals: %+v", open)
	}
}
