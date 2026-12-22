package httpapi_test

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"net/http"
	"os"
	"reflect"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/forzenson/transformator/internal/config"
	"github.com/forzenson/transformator/internal/store"
)

func idOf(t *testing.T, c client) string {
	t.Helper()
	return c.do("GET", "/api/me", nil, 200)["id"].(string)
}

// requests are the user's open requests about one goal.
func requests(t *testing.T, c client, goalID any) []map[string]any {
	t.Helper()
	var out []map[string]any
	for _, q := range c.do("GET", "/api/goal-requests", nil, 200)["requests"].([]any) {
		if q := q.(map[string]any); q["goal"].(map[string]any)["id"] == goalID {
			out = append(out, q)
		}
	}
	return out
}

// share makes bob the partner of ann's goal by her invitation.
func share(t *testing.T, ann, bob client, goalID string) map[string]any {
	t.Helper()
	ann.do("POST", "/api/goals/"+goalID+"/invite", map[string]string{"user_id": idOf(t, bob)}, 204)
	return bob.do("POST", "/api/goal-requests/"+requests(t, bob, goalID)[0]["id"].(string)+"/accept", nil, 200)
}

// achievement finds a goal on a participant's card, nil when it is not there.
func achievement(t *testing.T, viewer client, ownerID string, goalID any) map[string]any {
	t.Helper()
	for _, a := range viewer.do("GET", "/api/rating/"+ownerID, nil, 200)["achievements"].([]any) {
		if a := a.(map[string]any); a["id"] == goalID {
			return a
		}
	}
	return nil
}

func TestInvitingSomeoneToAGoal(t *testing.T) {
	srv := newServer(t)
	ann, bob, cat := signIn(t, srv.URL, "Ann "+rand.Text()), signIn(t, srv.URL, "Bob "+rand.Text()), signIn(t, srv.URL, "Cat "+rand.Text())
	annID, bobID, catID := idOf(t, ann), idOf(t, bob), idOf(t, cat)
	g := chatGoal(t, ann, "I want to run a marathon")
	id := g["id"].(string)
	path := "/api/goals/" + id
	if g["owner"] != true || g["partner"] != nil || g["points_each"] != g["points"] {
		t.Fatalf("a goal of one's own: %v", g)
	}

	// Everyone but the user can be invited.
	names := map[any]bool{}
	for _, p := range ann.do("GET", "/api/people", nil, 200)["people"].([]any) {
		p := p.(map[string]any)
		names[p["id"]] = true
		if len(p) != 3 {
			t.Fatalf("a person shows more than id, name and picture: %v", p)
		}
	}
	if names[annID] {
		t.Fatal("Ann can invite herself")
	}

	ann.do("POST", path+"/invite", map[string]string{"user_id": annID}, 400)
	ann.do("POST", path+"/invite", map[string]string{"user_id": id}, 404)
	bob.do("POST", path+"/invite", map[string]string{"user_id": catID}, 404)
	ann.do("POST", path+"/invite", map[string]string{"user_id": bobID}, 204)
	ann.do("POST", path+"/invite", map[string]string{"user_id": catID}, 204)
	if e := ann.do("POST", path+"/invite", map[string]string{"user_id": bobID}, 409); errCode(e) != "already_requested" {
		t.Fatalf("a second invitation: %v", e)
	}

	// Nothing is shared before the other side agrees.
	bob.do("GET", path, nil, 404)
	toBob, fromAnn := requests(t, bob, id), requests(t, ann, id)
	if len(toBob) != 1 || toBob[0]["incoming"] != true || toBob[0]["kind"] != "invite" ||
		toBob[0]["person"].(map[string]any)["id"] != annID || len(fromAnn) != 2 || fromAnn[0]["incoming"] != false {
		t.Fatalf("requests: Bob %v, Ann %v", toBob, fromAnn)
	}
	accept := "/api/goal-requests/" + toBob[0]["id"].(string)
	ann.do("POST", accept+"/accept", nil, 404) // not hers to accept
	cat.do("POST", accept+"/accept", nil, 404)
	cat.do("DELETE", accept, nil, 404)

	got := bob.do("POST", accept+"/accept", nil, 200)
	if got["owner"] != false || got["partner"].(map[string]any)["id"] != annID || got["title"] != g["title"] {
		t.Fatalf("Bob's view: %v", got)
	}
	if hers := ann.do("GET", path, nil, 200); hers["owner"] != true || hers["partner"].(map[string]any)["id"] != bobID {
		t.Fatalf("Ann's view: %v", hers)
	}
	// One partner: the other invitation is gone.
	if n := len(requests(t, cat, id)); n != 0 {
		t.Fatalf("Cat still has %d requests", n)
	}
	if e := ann.do("POST", path+"/invite", map[string]string{"user_id": catID}, 409); errCode(e) != "shared" {
		t.Fatalf("a third person: %v", e)
	}
	inList := false
	for _, x := range bob.do("GET", "/api/goals", nil, 200)["goals"].([]any) {
		inList = inList || x.(map[string]any)["id"] == id
	}
	if !inList {
		t.Fatal("the goal is not among Bob's")
	}
}

func TestAskingToJoinAGoal(t *testing.T) {
	srv := newServer(t)
	ann, bob := signIn(t, srv.URL, "Ann "+rand.Text()), signIn(t, srv.URL, "Bob "+rand.Text())
	annID := idOf(t, ann)
	g := chatGoal(t, ann, "I want to run a marathon")
	id := g["id"].(string)
	hand := ann.do("POST", "/api/goals", map[string]string{"title": "Private"}, 201)

	bob.do("POST", "/api/goals/"+hand["id"].(string)+"/join", nil, 404) // not in the Rating
	ann.do("POST", "/api/goals/"+id+"/join", nil, 404)                  // her own
	if a := achievement(t, bob, annID, id); a["join"] != "open" {
		t.Fatalf("before asking: %v", a)
	}
	if a := achievement(t, ann, annID, id); a["join"] != "" {
		t.Fatalf("her own: %v", a)
	}
	bob.do("PUT", "/api/achievements/"+id+"/reaction", map[string]string{"kind": "up"}, 200)
	bob.do("POST", "/api/goals/"+id+"/join", nil, 204)
	bob.do("POST", "/api/goals/"+id+"/join", nil, 409)
	if a := achievement(t, bob, annID, id); a["join"] != "asked" {
		t.Fatalf("after asking: %v", a)
	}
	q := requests(t, bob, id)[0]
	bob.do("POST", "/api/goal-requests/"+q["id"].(string)+"/accept", nil, 404) // Ann decides

	// Declined, then asked again and taken back, then accepted.
	ann.do("DELETE", "/api/goal-requests/"+q["id"].(string), nil, 204)
	bob.do("POST", "/api/goals/"+id+"/join", nil, 204)
	bob.do("DELETE", "/api/goal-requests/"+requests(t, bob, id)[0]["id"].(string), nil, 204)
	bob.do("POST", "/api/goals/"+id+"/join", nil, 204)
	in := requests(t, ann, id)
	if len(in) != 1 || in[0]["incoming"] != true || in[0]["kind"] != "ask" {
		t.Fatalf("Ann's requests: %v", in)
	}
	ann.do("POST", "/api/goal-requests/"+in[0]["id"].(string)+"/accept", nil, 200)
	a := achievement(t, ann, annID, id)
	if a["join"] != "" || a["reactions"].(map[string]any)["up"] != float64(0) {
		t.Fatalf("Bob's reaction to what is now his goal too stays: %v", a)
	}
	bob.do("PUT", "/api/achievements/"+id+"/reaction", map[string]string{"kind": "up"}, 404)

	// A private participant's goals cannot be asked for.
	other := chatGoal(t, ann, "I want to swim")
	bob.do("POST", "/api/goals/"+other["id"].(string)+"/join", nil, 204)
	ann.do("PATCH", "/api/me", map[string]any{"goals_public": false}, 200)
	if n := len(requests(t, bob, other["id"])); n != 0 {
		t.Fatal("Bob's request still shows a goal Ann hid")
	}
	third := chatGoal(t, ann, "I want to swim 5 km")
	bob.do("POST", "/api/goals/"+third["id"].(string)+"/join", nil, 404)
}

func TestTwoPeopleShareStepsAndHalveThePoints(t *testing.T) {
	srv := newServer(t)
	ann, bob, cat := signIn(t, srv.URL, "Ann "+rand.Text()), signIn(t, srv.URL, "Bob "+rand.Text()), signIn(t, srv.URL, "Cat "+rand.Text())
	annID, bobID := idOf(t, ann), idOf(t, bob)
	g := chatGoal(t, ann, "I want to run a marathon")
	id := g["id"].(string)
	path := "/api/goals/" + id
	share(t, ann, bob, id)
	steps := g["steps"].([]any)
	tick := func(n int, done bool) map[string]any {
		return map[string]any{"tick": map[string]any{"step": n, "text": steps[n-1], "done": done}}
	}

	// Ticks at the same moment keep each other.
	var wg sync.WaitGroup
	for i, c := range []client{ann, bob} {
		body, _ := json.Marshal(tick(i+1, true))
		wg.Go(func() {
			if code := status(t, c, "PATCH", path, string(body)); code != 200 {
				t.Errorf("tick %d: status %d", i+1, code)
			}
		})
	}
	wg.Wait()
	got := ann.do("GET", path, nil, 200)
	if !reflect.DeepEqual(got["steps_done"], []any{true, true, false}) {
		t.Fatalf("ticks: %v", got["steps_done"])
	}
	if got = bob.do("PATCH", path, tick(1, false), 200); !reflect.DeepEqual(got["steps_done"], []any{false, true, false}) {
		t.Fatalf("unticked: %v", got["steps_done"])
	}
	cat.do("PATCH", path, tick(1, true), 404)
	for _, bad := range []map[string]any{{"step": 1, "text": "another step", "done": true}, {"step": 9, "text": "", "done": true}} {
		if e := ann.do("PATCH", path, map[string]any{"tick": bad}, 409); errCode(e) != "steps_changed" {
			t.Fatalf("a tick on a moved step: %v", e)
		}
	}
	ann.do("PATCH", path, map[string]any{"tick": map[string]any{"step": 1, "text": steps[0], "done": true}, "title": "x"}, 400)

	// Bob changes the steps, but not what the goal is.
	base := map[string]any{"steps": steps, "steps_done": []bool{false, true, false}}
	bob.do("PATCH", path, map[string]any{"steps": []string{"Run"}, "steps_done": []bool{true}, "base": base}, 200)
	for _, body := range []map[string]any{{"title": "Easier"}, {"description": "x"}, {"category": "x"}, {"target_date": nil}} {
		if e := bob.do("PATCH", path, body, 403); errCode(e) != "owner_only" {
			t.Fatalf("%v by the partner: %v", body, e)
		}
	}
	// Ann edited the steps as they were before: refused, not overwritten.
	if e := ann.do("PATCH", path, map[string]any{"steps": []string{"Swim"}, "base": base}, 409); errCode(e) != "steps_changed" {
		t.Fatalf("an edit of old steps: %v", e)
	}
	if e := ann.do("PATCH", path, map[string]any{"steps": []string{"Swim"}, "base": map[string]any{"steps": []string{"Run"}, "steps_done": []bool{false}}}, 409); errCode(e) != "steps_changed" {
		t.Fatalf("an edit from old ticks: %v", e)
	}

	// An odd number of points rounds up for both.
	setPoints(t, id, 25)
	if e := bob.do("POST", path+"/abandon", nil, 403); errCode(e) != "owner_only" {
		t.Fatalf("abandoned by the partner: %v", e)
	}
	if e := ann.do("DELETE", path, nil, 409); errCode(e) != "shared" {
		t.Fatalf("deleted under the partner: %v", e)
	}
	bob.do("DELETE", path, nil, 409)
	done := complete(t, bob, id)
	if done["points_each"] != float64(13) || done["proof"] == nil {
		t.Fatalf("done: %v", done)
	}
	if p := ann.do("GET", path, nil, 200); p["status"] != "done" || !reflect.DeepEqual(p["proof"], done["proof"]) {
		t.Fatalf("Ann's view when Bob finished it: %v", p)
	}
	for _, who := range []string{annID, bobID} {
		p := participant(t, cat, who)
		a := achievement(t, cat, who, id)
		if p["points"] != float64(13) || p["completed"] != float64(1) || a["points"] != float64(13) || a["partner"] == nil {
			t.Fatalf("%s in the Rating: %v %v", who, p, a)
		}
	}
	// Neither deletes the other's result, and nobody leaves a finished goal.
	ann.do("DELETE", path, nil, 409)
	bob.do("POST", path+"/leave", nil, 409)

	// One of them hides their goals: the shared one hides on both cards.
	bob.do("PATCH", "/api/me", map[string]any{"goals_public": false}, 200)
	if a := achievement(t, cat, annID, id); a != nil {
		t.Fatalf("Bob is private, but Ann's card shows him: %v", a)
	}
	if a := achievement(t, bob, annID, id); a == nil {
		t.Fatal("Bob does not see his own goal on Ann's card")
	}
	cat.do("PUT", "/api/achievements/"+id+"/reaction", map[string]string{"kind": "up"}, 404)
	if p := participant(t, cat, annID); p["points"] != float64(13) {
		t.Fatalf("Ann's points: %v", p)
	}
}

func TestLeavingAndAbandoningASharedGoal(t *testing.T) {
	srv := newServer(t)
	ann, bob := signIn(t, srv.URL, "Ann "+rand.Text()), signIn(t, srv.URL, "Bob "+rand.Text())
	id := chatGoal(t, ann, "I want to run a marathon")["id"].(string)
	path := "/api/goals/" + id
	share(t, ann, bob, id)

	if e := ann.do("POST", path+"/leave", nil, 409)["error"].(map[string]any); e["code"] != "not_partner" {
		t.Fatalf("the owner leaving: %v", e)
	}
	// A request that landed just after the accept must not come back to life.
	cat := signIn(t, srv.URL, "Cat "+rand.Text())
	pool, err := store.Open(context.Background(), os.Getenv("DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	if _, err := pool.Exec(context.Background(), "INSERT INTO goal_requests (goal_id, user_id, kind) VALUES ($1, $2, 'invite')", id, idOf(t, cat)); err != nil {
		t.Fatal(err)
	}
	bob.do("POST", path+"/leave", nil, 204)
	if q := requests(t, cat, id); len(q) != 0 {
		t.Fatalf("a late request came back: %v", q)
	}
	bob.do("GET", path, nil, 404)
	bob.do("PATCH", path, map[string]any{"steps": []string{"x"}}, 404)
	if g := ann.do("GET", path, nil, 200); g["partner"] != nil || g["points_each"] != g["points"] {
		t.Fatalf("Ann alone again: %v", g)
	}

	share(t, ann, bob, id)
	ann.do("POST", path+"/abandon", nil, 200)
	if g := bob.do("GET", path, nil, 200); g["status"] != "abandoned" {
		t.Fatalf("Bob's view: %v", g)
	}
	ann.do("DELETE", path, nil, 204)
}

func TestAPartnersViewReachesPhotosCategoriesAndTheCoach(t *testing.T) {
	srv := newServer(t)
	ann, bob, cat := signIn(t, srv.URL, "Ann "+rand.Text()), signIn(t, srv.URL, "Bob "+rand.Text()), signIn(t, srv.URL, "Cat "+rand.Text())
	id := chatGoal(t, ann, "I want to run a marathon")["id"].(string)
	category := "Own " + rand.Text()
	ann.do("PATCH", "/api/goals/"+id, map[string]any{"category": category}, 200)
	share(t, ann, bob, id)
	if got := bob.do("GET", "/api/categories", nil, 200)["categories"].([]any); !slices.Contains(got, any(category)) {
		t.Fatalf("Bob's categories: %v", got)
	}
	submitProof(t, ann, id, "42 km", pngBytes, 200)
	photos := func() (out [3]int) {
		for i, c := range []client{ann, bob, cat} {
			out[i], _ = photoOf(t, c, id)
		}
		return out
	}
	if got := photos(); got != [3]int{200, 200, 200} {
		t.Fatalf("both public: %v", got)
	}
	// Either of the two going private hides it from everyone else.
	for _, c := range []client{bob, ann} {
		c.do("PATCH", "/api/me", map[string]any{"goals_public": false}, 200)
		if got := photos(); got != [3]int{200, 200, 404} {
			t.Fatalf("one private: %v", got)
		}
		c.do("PATCH", "/api/me", map[string]any{"goals_public": true}, 200)
	}
}

func TestTwoAcceptsMakeOnePartner(t *testing.T) {
	srv := newServer(t)
	ann, bob, cat := signIn(t, srv.URL, "Ann "+rand.Text()), signIn(t, srv.URL, "Bob "+rand.Text()), signIn(t, srv.URL, "Cat "+rand.Text())
	id := chatGoal(t, ann, "I want to run a marathon")["id"].(string)
	paths := make([]string, 2)
	for i, c := range []client{bob, cat} {
		ann.do("POST", "/api/goals/"+id+"/invite", map[string]string{"user_id": idOf(t, c)}, 204)
		paths[i] = "/api/goal-requests/" + requests(t, c, id)[0]["id"].(string) + "/accept"
	}
	// Hold the goal until both accepts wait for it.
	ctx := context.Background()
	pool, err := store.Open(ctx, os.Getenv("DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, "SELECT 1 FROM goals WHERE id = $1 FOR UPDATE", id); err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	codes := make([]int, 2)
	for i, c := range []client{bob, cat} {
		wg.Go(func() { codes[i] = status(t, c, "POST", paths[i], "") })
	}
	for waiting, i := 0, 0; waiting < 2; i++ {
		if i == 500 {
			t.Error("the accepts do not wait for the goal")
			break
		}
		time.Sleep(10 * time.Millisecond)
		if err := pool.QueryRow(ctx, `SELECT count(*) FROM pg_stat_activity
			WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE '%AcceptGoalRequest%'`).Scan(&waiting); err != nil {
			t.Error(err)
			break
		}
	}
	tx.Rollback(ctx)
	wg.Wait()
	if codes[0]+codes[1] != 200+404 {
		t.Fatalf("two accepts: %v, want one 200 and one 404", codes)
	}
}

// status sends a request and returns only its status: safe off the test's
// goroutine, unlike do.
func status(t *testing.T, c client, method, path string, body string) int {
	req, _ := http.NewRequest(method, c.base+path, strings.NewReader(body))
	req.Header.Set("Authorization", "Bearer "+c.token)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Error(err)
		return 0
	}
	res.Body.Close()
	return res.StatusCode
}

// setPoints gives a goal points the fake coach never gives.
func setPoints(t *testing.T, goalID string, points int) {
	t.Helper()
	pool, err := store.Open(context.Background(), os.Getenv("DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	if _, err := pool.Exec(context.Background(), "UPDATE goals SET points = $2 WHERE id = $1", goalID, points); err != nil {
		t.Fatal(err)
	}
}

// An account from the dev sign-in has no way back in once that is off: nobody
// would see a request made to it.
func TestOnlyPeopleWhoCanSignInAreAskedToShareAGoal(t *testing.T) {
	dev := newServer(t)
	srv := newServerWith(t, config.Config{GoogleClientID: "test-client"})
	ghost := signIn(t, dev.URL, "Ghost")
	ghostID := idOf(t, ghost)
	ghostGoal := chatGoal(t, ghost, "I want to run a marathon")["id"].(string)
	ann, _ := googleSignIn(t, srv.URL, "ok:"+rand.Text()+":ann@example.com:Ann")
	_, gail := googleSignIn(t, srv.URL, "ok:"+rand.Text()+":gail@example.com:Gail")
	paul := client{t: t, base: srv.URL}.do("POST", "/api/auth/register",
		map[string]string{"email": strings.ToLower(rand.Text()) + "@example.com", "password": "1", "display_name": "Paul"}, 200)["user"].(map[string]any)

	listed := map[any]bool{}
	for _, p := range ann.do("GET", "/api/people", nil, 200)["people"].([]any) {
		listed[p.(map[string]any)["id"]] = true
	}
	if !listed[gail["id"]] || !listed[paul["id"]] || listed[ghostID] {
		t.Fatalf("Gail %v, Paul %v, ghost %v", listed[gail["id"]], listed[paul["id"]], listed[ghostID])
	}
	mine := "/api/goals/" + chatGoal(t, ann, "I want to run a marathon")["id"].(string) + "/invite"
	ann.do("POST", mine, map[string]any{"user_id": ghostID}, 404)
	ann.do("POST", mine, map[string]any{"user_id": paul["id"]}, 204)

	ann.do("POST", "/api/goals/"+ghostGoal+"/join", nil, 404)
	join := func(c client) any {
		return c.do("GET", "/api/rating/"+ghostID, nil, 200)["achievements"].([]any)[0].(map[string]any)["join"]
	}
	if got := join(ann); got != "" {
		t.Fatalf("join a goal nobody answers for: %v", got)
	}
	// While the dev sign-in is on, such accounts are like any other.
	if got := join(signIn(t, dev.URL, "Dee")); got != "open" {
		t.Fatalf("join with dev sign-in: %v", got)
	}
}
