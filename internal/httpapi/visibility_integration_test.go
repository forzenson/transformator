package httpapi_test

import "testing"

// show sets who sees a goal of its owner's.
func show(t *testing.T, owner client, goalID any, visibility string) {
	t.Helper()
	g := owner.do("PUT", "/api/goals/"+goalID.(string)+"/visibility", map[string]string{"visibility": visibility}, 200)
	if g["visibility"] != visibility {
		t.Fatalf("visibility: %v, want %v", g["visibility"], visibility)
	}
}

// Every way to a goal of someone else follows its visibility.
func TestWhoSeesAGoal(t *testing.T) {
	srv := newServer(t)
	ann, bob, cat, dan := signIn(t, srv.URL, "Ann"), signIn(t, srv.URL, "Bob"), signIn(t, srv.URL, "Cat"), signIn(t, srv.URL, "Dan")
	annID, bobID := idOf(t, ann), idOf(t, bob)
	befriend(t, ann, bob, cat) // Dan is Bob's friend, not Ann's
	befriend(t, bob, dan)
	alone := chatGoal(t, ann, "I want to run a marathon")["id"].(string)
	done := chatGoal(t, ann, "I want to swim")["id"].(string)
	share(t, ann, bob, done)
	submitProof(t, ann, done, "there and back", pngBytes, 200)
	complete(t, bob, done)

	for _, c := range []struct {
		visibility  string
		friend, dan bool
	}{{"everyone", true, true}, {"friends", true, false}, {"me", false, false}, {"everyone", true, true}} {
		show(t, ann, alone, c.visibility)
		show(t, ann, done, c.visibility)
		for _, v := range []struct {
			name string
			c    client
			sees bool
		}{{"Cat", cat, c.friend}, {"Dan", dan, c.dan}} {
			want := map[bool]int{true: 200, false: 404}[v.sees]
			if got := achievement(t, v.c, annID, alone) != nil; got != v.sees {
				t.Errorf("%s: %s sees the goal in progress: %v", c.visibility, v.name, got)
			}
			// The shared one is on both cards, as its owner chose.
			for _, card := range []string{annID, bobID} {
				if got := achievement(t, v.c, card, done) != nil; got != v.sees {
					t.Errorf("%s: %s sees the shared goal: %v", c.visibility, v.name, got)
				}
			}
			if code, _ := photoOf(t, v.c, done); code != want {
				t.Errorf("%s: %s gets the photo: %d", c.visibility, v.name, code)
			}
			if code := status(t, v.c, "PUT", "/api/achievements/"+alone+"/reaction", `{"kind":"up"}`); code != want {
				t.Errorf("%s: %s reacts: %d", c.visibility, v.name, code)
			}
			// The points count whoever sees the goal.
			if p := participant(t, v.c, annID); p["completed"] != float64(1) || p["active"] != float64(1) {
				t.Errorf("%s: %s sees Ann's row %v", c.visibility, v.name, p)
			}
		}
		for _, own := range []client{ann, bob} {
			if achievement(t, own, annID, done) == nil {
				t.Errorf("%s: hidden from those who did it", c.visibility)
			}
		}
	}

	// No longer a friend: goals for friends are gone.
	show(t, ann, alone, "friends")
	cat.do("DELETE", "/api/friends/"+annID, nil, 204)
	if achievement(t, cat, annID, alone) != nil {
		t.Error("Cat still sees a goal for friends")
	}
	// Only the owner decides, and only among the three.
	bob.do("PUT", "/api/goals/"+done+"/visibility", map[string]string{"visibility": "everyone"}, 403)
	cat.do("PUT", "/api/goals/"+alone+"/visibility", map[string]string{"visibility": "everyone"}, 404)
	ann.do("PUT", "/api/goals/"+alone+"/visibility", map[string]string{"visibility": "nobody"}, 400)
}

func TestANewGoalStartsWithItsVisibility(t *testing.T) {
	srv := newServer(t)
	ann := signIn(t, srv.URL, "Ann")
	if v := chatGoal(t, ann, "I want to run a marathon")["visibility"]; v != "everyone" {
		t.Fatalf("by default: %v", v)
	}
	ann.do("PATCH", "/api/me", map[string]string{"goal_visibility": "friends"}, 200)
	ann.do("PATCH", "/api/me", map[string]string{"goal_visibility": "nobody"}, 400)
	if v := chatGoal(t, ann, "I want to swim")["visibility"]; v != "friends" {
		t.Fatalf("the user's own default: %v", v)
	}
	// What is chosen in the chat wins.
	path := "/api/conversations/" + ann.do("POST", "/api/conversations", nil, 201)["id"].(string) + "/messages"
	ann.do("POST", path, map[string]string{"content": "I want to ski", "visibility": "nobody"}, 400)
	ann.do("POST", path, map[string]string{"content": "I want to ski"}, 200)
	got := ann.do("POST", path, map[string]string{"content": "yes", "visibility": "me"}, 200)["created_goals"].([]any)[0].(map[string]any)
	if got["visibility"] != "me" {
		t.Fatalf("chosen in the chat: %v", got)
	}
}
