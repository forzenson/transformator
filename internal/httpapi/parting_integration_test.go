package httpapi_test

import (
	"crypto/rand"
	"sync"
	"testing"
)

// A goal someone has finished with a friend is not shared again: they would
// get its points once more each time.
func TestAGoalPartedOnceIsNotSharedAgain(t *testing.T) {
	srv := newServer(t)
	ann, bob := signIn(t, srv.URL, "Ann "+rand.Text()), signIn(t, srv.URL, "Bob "+rand.Text())
	annID, bobID := idOf(t, ann), idOf(t, bob)
	befriend(t, ann, bob)
	for _, tc := range []struct {
		name       string
		done, left client // who finishes alone, and who goes on
		doneID     string
		leftID     string
	}{{"the partner finished", bob, ann, bobID, annID}, {"the owner finished", ann, bob, annID, bobID}} {
		id := chatGoal(t, ann, "I want to run "+rand.Text())["id"].(string)
		setPoints(t, id, 100)
		share(t, ann, bob, id)
		complete(t, tc.done, id)
		tc.done.do("POST", "/api/goals/"+id+"/finish-alone", nil, 200)
		// The old id leads the partner to their own goal.
		g := tc.left.do("GET", "/api/goals/"+id, nil, 200)
		if g["parted"] != true || g["status"] != "active" || g["owner"] != true || (g["id"] == id) != (tc.leftID == annID) {
			t.Fatalf("%s: the other one goes on with %v", tc.name, g)
		}
		left := g["id"].(string)
		if e := tc.left.do("POST", "/api/goals/"+left+"/invite", map[string]string{"user_id": tc.doneID}, 409); errCode(e) != "parted" {
			t.Fatalf("%s: invited again: %v", tc.name, e)
		}
		if a := achievement(t, tc.done, tc.leftID, left); a["join"] != "" {
			t.Fatalf("%s: the card offers to join: %v", tc.name, a)
		}
		tc.done.do("POST", "/api/goals/"+left+"/join", nil, 404)
	}
	cat := signIn(t, srv.URL, "Cat")
	cat.do("GET", "/api/goals/"+chatGoal(t, ann, "I want to swim")["id"].(string), nil, 404)
}

// Whichever comes first, two people with a block between them share nothing.
func TestABlockAndAnAcceptAtOnce(t *testing.T) {
	srv := newServer(t)
	for range 12 {
		ann, bob := signIn(t, srv.URL, "Ann "+rand.Text()), signIn(t, srv.URL, "Bob "+rand.Text())
		annID, bobID := idOf(t, ann), idOf(t, bob)
		befriend(t, ann, bob)
		id := chatGoal(t, ann, "I want to run")["id"].(string)
		ann.do("POST", "/api/goals/"+id+"/invite", map[string]string{"user_id": bobID}, 204)
		accept := "/api/goal-requests/" + requests(t, bob, id)[0]["id"].(string) + "/accept"
		var wg sync.WaitGroup
		wg.Go(func() { status(t, bob, "POST", accept, "") })
		wg.Go(func() { status(t, ann, "PUT", "/api/blocks/"+bobID, "") })
		wg.Wait()
		if g := ann.do("GET", "/api/goals/"+id, nil, 200); g["partner"] != nil {
			t.Fatalf("blocked, and still sharing a goal: %v", g)
		}
		// Neither does a request to be friends outlive the block.
		ann.do("DELETE", "/api/blocks/"+bobID, nil, 204)
		wg.Go(func() { status(t, bob, "POST", "/api/friends", `{"user_id":"`+annID+`"}`) })
		wg.Go(func() { status(t, ann, "PUT", "/api/blocks/"+bobID, "") })
		wg.Wait()
		ann.do("DELETE", "/api/blocks/"+bobID, nil, 204)
		if in := friendIDs(t, ann, "incoming"); len(in) != 0 {
			t.Fatalf("a request outlived the block: %v", in)
		}
	}
}

// A web app cached before each goal had its visibility has one switch for all.
func TestAnOlderWebAppKeepsItsPrivacySwitch(t *testing.T) {
	srv := newServer(t)
	c, bob := signIn(t, srv.URL, "Ann"), signIn(t, srv.URL, "Bob")
	id := chatGoal(t, c, "I want to run")["id"]
	theirs := chatGoal(t, bob, "I want to run")["id"]
	if achievement(t, bob, idOf(t, c), id) == nil {
		t.Fatal("public at first")
	}
	cat := signIn(t, srv.URL, "Cat")
	both := chatGoal(t, cat, "I want to ski")["id"].(string)
	share(t, cat, c, both)
	if achievement(t, bob, idOf(t, cat), both) == nil {
		t.Fatal("the shared one is public at first")
	}
	for _, tc := range []struct {
		send map[string]any
		want string
	}{
		{map[string]any{"goals_public": false, "city": "Kyiv"}, "me"},
		{map[string]any{"goals_public": true}, "everyone"},
		{map[string]any{"goal_visibility": "friends"}, "friends"},
		{map[string]any{"goals_public": true}, "friends"}, // on already: friends stays
	} {
		u := c.do("PATCH", "/api/me", tc.send, 200)
		if u["goal_visibility"] != tc.want || u["goals_public"] != (tc.want != "me") {
			t.Fatalf("after %v: %v, public %v, want %s", tc.send, u["goal_visibility"], u["goals_public"], tc.want)
		}
		// Hidden at once, and not shown again by the switch.
		if achievement(t, bob, idOf(t, c), id) != nil {
			t.Fatalf("after %v a stranger sees the goal", tc.send)
		}
		if achievement(t, bob, idOf(t, cat), both) != nil {
			t.Fatalf("after %v a stranger sees the shared goal", tc.send)
		}
	}
	if achievement(t, c, idOf(t, bob), theirs) == nil {
		t.Fatal("it hid someone else's goal")
	}
}
