package httpapi_test

import (
	"crypto/rand"
	"strings"
	"testing"
)

// reactionsOn returns the reactions of the achievement as viewer sees it on
// the owner's card.
func reactionsOn(t *testing.T, viewer client, ownerID, goalID string) map[string]any {
	t.Helper()
	for _, a := range viewer.do("GET", "/api/rating/"+ownerID, nil, 200)["achievements"].([]any) {
		if a := a.(map[string]any); a["id"] == goalID {
			return a["reactions"].(map[string]any)
		}
	}
	t.Fatalf("achievement %s not on the card", goalID)
	return nil
}

func TestReactionsToAchievements(t *testing.T) {
	srv := newServer(t)
	ann := signIn(t, srv.URL, "Ann "+rand.Text())
	bob := signIn(t, srv.URL, "Bob "+rand.Text())
	cat := signIn(t, srv.URL, "Cat "+rand.Text())
	annID := ann.do("GET", "/api/me", nil, 200)["id"].(string)
	g := chatGoal(t, ann, "I want to read 2 books")
	path := "/api/achievements/" + g["id"].(string) + "/reaction"

	// In progress: on the card, and takes reactions; they stay once it is done.
	if got := cat.do("PUT", path, map[string]string{"kind": "up"}, 200); got["up"] != float64(1) {
		t.Fatalf("Cat's big up on a goal in progress: %v", got)
	}
	cat.do("PUT", path, map[string]string{"kind": ""}, 200)
	complete(t, ann, g["id"].(string))

	if got := bob.do("PUT", path, map[string]string{"kind": "up"}, 200); got["up"] != float64(1) || got["mine"] != "up" {
		t.Fatalf("Bob's big up: %v", got)
	}
	bob.do("PUT", path, map[string]string{"kind": "up"}, 200) // the same again stays one
	cat.do("PUT", path, map[string]string{"kind": "poop"}, 200)
	if r := reactionsOn(t, bob, annID, g["id"].(string)); r["up"] != float64(1) || r["poop"] != float64(1) || r["mine"] != "up" {
		t.Fatalf("as Bob sees it: %v", r)
	}
	if r := reactionsOn(t, ann, annID, g["id"].(string)); r["mine"] != "" {
		t.Fatalf("as Ann sees it: %v", r)
	}
	// Switch, then take back.
	if got := bob.do("PUT", path, map[string]string{"kind": "poop"}, 200); got["up"] != float64(0) || got["poop"] != float64(2) {
		t.Fatalf("after switching: %v", got)
	}
	if got := bob.do("PUT", path, map[string]string{"kind": ""}, 200); got["poop"] != float64(1) || got["mine"] != "" {
		t.Fatalf("after taking back: %v", got)
	}
	// Reactions never change points.
	if p := participant(t, bob, annID); p["points"] != float64(10) {
		t.Fatalf("points: %v", p["points"])
	}

	ann.do("PUT", path, map[string]string{"kind": "up"}, 404) // not on your own
	bob.do("PUT", path, map[string]string{"kind": "love"}, 400)
	bob.do("PUT", "/api/achievements/"+annID+"/reaction", map[string]string{"kind": "up"}, 404)

	// Private achievements take no reactions.
	ann.do("PUT", "/api/goals/"+strings.Split(path, "/")[3]+"/visibility", map[string]string{"visibility": "me"}, 200)
	bob.do("PUT", path, map[string]string{"kind": "up"}, 404)
	// Taking back works, but shows no counts of a private achievement:
	// Cat's poop is still there.
	if got := bob.do("PUT", path, map[string]string{"kind": ""}, 200); got["poop"] != float64(0) || got["up"] != float64(0) {
		t.Fatalf("counts of a private achievement: %v", got)
	}
	if got := cat.do("PUT", path, map[string]string{"kind": ""}, 200); got["poop"] != float64(0) {
		t.Fatalf("taking back on a private achievement: %v", got)
	}
}

func TestAbandonedGoalsLeaveTheRating(t *testing.T) {
	srv := newServer(t)
	ann := signIn(t, srv.URL, "Ann "+rand.Text())
	bob := signIn(t, srv.URL, "Bob "+rand.Text())
	annID := ann.do("GET", "/api/me", nil, 200)["id"].(string)
	g := chatGoal(t, ann, "I want to swim 1 km")
	id := g["id"].(string)
	path := "/api/achievements/" + id + "/reaction"
	bob.do("PUT", path, map[string]string{"kind": "poop"}, 200)

	ann.do("POST", "/api/goals/"+id+"/abandon", nil, 200)
	bob.do("PUT", path, map[string]string{"kind": "up"}, 404)
	if as := bob.do("GET", "/api/rating/"+annID, nil, 200)["achievements"].([]any); len(as) != 0 {
		t.Fatalf("an abandoned goal on the card: %v", as)
	}
	bob.do("PUT", path, map[string]string{"kind": ""}, 200) // taking back still works
}
