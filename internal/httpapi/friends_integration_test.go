package httpapi_test

import (
	"crypto/rand"
	"net/http"
	"slices"
	"strings"
	"sync"
	"testing"

	"github.com/forzenson/transformator/internal/config"
)

// friendIDs are the ids in one of the user's friend lists.
func friendIDs(t *testing.T, c client, list string) []string {
	t.Helper()
	out := []string{}
	for _, p := range c.do("GET", "/api/friends", nil, 200)[list].([]any) {
		out = append(out, p.(map[string]any)["id"].(string))
	}
	return out
}

func newUsername() string { return "u_" + strings.ToLower(rand.Text()[:16]) }

func TestAUsernameFindsAPerson(t *testing.T) {
	srv := newServer(t)
	ann, bob := signIn(t, srv.URL, "Ann"), signIn(t, srv.URL, "Bob")
	first := ann.do("GET", "/api/me", nil, 200)["username"].(string)
	if first == "" || first == bob.do("GET", "/api/me", nil, 200)["username"] {
		t.Fatalf("a new account's username: %q", first)
	}
	name := newUsername()
	if got := ann.do("PATCH", "/api/me", map[string]string{"username": " @" + strings.ToUpper(name)}, 200)["username"]; got != name {
		t.Fatalf("saved %v, want %v", got, name)
	}
	for _, bad := range []string{"", "ab", "has space", "кот", strings.Repeat("a", 21)} {
		ann.do("PATCH", "/api/me", map[string]string{"username": bad}, 400)
	}
	if e := bob.do("PATCH", "/api/me", map[string]string{"username": name}, 409); errCode(e) != "username_taken" {
		t.Fatalf("a taken username: %v", e)
	}
	got := bob.do("GET", "/api/users/@"+strings.ToUpper(name), nil, 200)
	if got["relation"] != "none" || got["username"] != name || got["person"].(map[string]any)["id"] != idOf(t, ann) {
		t.Fatalf("Bob finds %v", got)
	}
	if len(got["person"].(map[string]any)) != 3 {
		t.Fatalf("a person shows more than id, name and picture: %v", got)
	}
	bob.do("GET", "/api/users/"+first, nil, 404) // no longer hers
	if got := ann.do("GET", "/api/users/"+name, nil, 200); got["relation"] != "self" {
		t.Fatalf("herself: %v", got)
	}
}

func TestBothSidesAgreeToBeFriends(t *testing.T) {
	srv := newServer(t)
	ann, bob, cat := signIn(t, srv.URL, "Ann"), signIn(t, srv.URL, "Bob"), signIn(t, srv.URL, "Cat")
	annID, bobID := idOf(t, ann), idOf(t, bob)
	ask := func(c client, id string, want int) map[string]any {
		t.Helper()
		return c.do("POST", "/api/friends", map[string]string{"user_id": id}, want)
	}
	ask(ann, annID, 400)
	ask(ann, "00000000-0000-0000-0000-000000000001", 404)
	ask(ann, bobID, 204)
	ask(ann, bobID, 409)
	if !slices.Contains(friendIDs(t, ann, "outgoing"), bobID) || !slices.Contains(friendIDs(t, bob, "incoming"), annID) ||
		len(friendIDs(t, ann, "friends")) != 0 {
		t.Fatal("the request is not where it belongs")
	}
	ann.do("POST", "/api/friends/"+bobID+"/accept", nil, 404) // Bob decides
	cat.do("POST", "/api/friends/"+annID+"/accept", nil, 404)
	cat.do("DELETE", "/api/friends/"+annID, nil, 404)

	// Declined, asked again, taken back; then each asks the other: friends.
	bob.do("DELETE", "/api/friends/"+annID, nil, 204)
	ask(ann, bobID, 204)
	ann.do("DELETE", "/api/friends/"+bobID, nil, 204)
	bob.do("POST", "/api/friends/"+annID+"/accept", nil, 404)
	ask(ann, bobID, 204)
	ask(bob, annID, 204)
	if !slices.Contains(friendIDs(t, ann, "friends"), bobID) || !slices.Contains(friendIDs(t, bob, "friends"), annID) {
		t.Fatal("they are not friends")
	}

	// A friend without a scored goal has a card; for others there is none.
	card := ann.do("GET", "/api/rating/"+bobID, nil, 200)
	if card["relation"] != "friend" || card["participant"].(map[string]any)["rank"] != float64(0) {
		t.Fatalf("Bob's card: %v", card)
	}
	cat.do("GET", "/api/rating/"+bobID, nil, 404)

	// Removing ends open proposals; the other may ask again.
	id := chatGoal(t, ann, "I want to run a marathon")["id"].(string)
	ann.do("POST", "/api/goals/"+id+"/invite", map[string]string{"user_id": bobID}, 204)
	bob.do("DELETE", "/api/friends/"+annID, nil, 204)
	if len(requests(t, bob, id)) != 0 || len(friendIDs(t, ann, "friends")) != 0 {
		t.Fatal("something is left of the friendship")
	}
	ask(ann, bobID, 204)
}

func TestTwoRequestsAtOnceMakeFriends(t *testing.T) {
	srv := newServer(t)
	for range 10 {
		a, b := signIn(t, srv.URL, "Ann"), signIn(t, srv.URL, "Bob")
		aID, bID := idOf(t, a), idOf(t, b)
		var wg sync.WaitGroup
		wg.Go(func() { status(t, a, "POST", "/api/friends", `{"user_id":"`+bID+`"}`) })
		wg.Go(func() { status(t, b, "POST", "/api/friends", `{"user_id":"`+aID+`"}`) })
		wg.Wait()
		if !slices.Contains(friendIDs(t, a, "friends"), bID) {
			t.Fatal("both asked, but they are not friends")
		}
	}
}

func TestABlockHidesTwoPeopleFromEachOther(t *testing.T) {
	srv := newServer(t)
	ann, bob, cat := signIn(t, srv.URL, "Ann"), signIn(t, srv.URL, "Bob"), signIn(t, srv.URL, "Cat")
	annID, bobID, catID := idOf(t, ann), idOf(t, bob), idOf(t, cat)
	befriend(t, ann, bob, cat)
	befriend(t, bob, cat)
	shared := chatGoal(t, ann, "I want to run a marathon")["id"].(string)
	share(t, ann, bob, shared)
	proposed := chatGoal(t, ann, "I want to swim")["id"].(string)
	ann.do("POST", "/api/goals/"+proposed+"/invite", map[string]string{"user_id": bobID}, 204)
	withCat := chatGoal(t, ann, "I want to ski")["id"].(string)
	share(t, ann, cat, withCat)
	submitProof(t, ann, withCat, "Down the hill", pngBytes, 200)
	complete(t, cat, withCat)
	bobs := chatGoal(t, bob, "I want to row")["id"].(string)
	if code, _ := photoOf(t, bob, withCat); code != 200 {
		t.Fatalf("before the block: %d", code)
	}

	ann.do("PUT", "/api/blocks/"+annID, nil, 400)
	ann.do("PUT", "/api/blocks/00000000-0000-0000-0000-000000000001", nil, 404)
	ann.do("PUT", "/api/blocks/"+bobID, nil, 204)
	ann.do("PUT", "/api/blocks/"+bobID, nil, 204)

	if !slices.Equal(friendIDs(t, ann, "blocked"), []string{bobID}) || slices.Contains(friendIDs(t, bob, "friends"), annID) ||
		len(friendIDs(t, bob, "blocked")) != 0 {
		t.Fatal("the lists after a block")
	}
	bob.do("GET", "/api/goals/"+shared, nil, 404)
	if g := ann.do("GET", "/api/goals/"+shared, nil, 200); g["partner"] != nil || g["status"] != "active" {
		t.Fatalf("Ann's goal: %v", g)
	}
	if len(requests(t, bob, proposed)) != 0 {
		t.Fatal("an invitation from someone who blocked him")
	}
	inRating := func(c client, id string) bool {
		for _, p := range c.do("GET", "/api/rating", nil, 200)["participants"].([]any) {
			if p.(map[string]any)["id"] == id {
				return true
			}
		}
		return false
	}
	if inRating(ann, bobID) || inRating(bob, annID) || !inRating(cat, annID) || !inRating(cat, bobID) {
		t.Fatal("who sees whom in the Rating")
	}
	ann.do("GET", "/api/rating/"+bobID, nil, 404)
	bob.do("GET", "/api/rating/"+annID, nil, 404)
	// Nor through someone they share a goal with, a photo or a reaction.
	if achievement(t, bob, catID, withCat) != nil || achievement(t, cat, catID, withCat) == nil {
		t.Fatal("Ann's goal on Cat's card")
	}
	if code, _ := photoOf(t, bob, withCat); code != 404 {
		t.Fatalf("Ann's photo: %d", code)
	}
	bob.do("PUT", "/api/achievements/"+proposed+"/reaction", map[string]string{"kind": "up"}, 404)
	ann.do("PUT", "/api/achievements/"+bobs+"/reaction", map[string]string{"kind": "up"}, 404)
	// No requests either way. Bob is not told of the block.
	bob.do("POST", "/api/friends", map[string]string{"user_id": annID}, 404)
	bob.do("GET", "/api/users/"+ann.do("GET", "/api/me", nil, 200)["username"].(string), nil, 404)
	bob.do("POST", "/api/goals/"+proposed+"/join", nil, 404)
	if e := ann.do("POST", "/api/friends", map[string]string{"user_id": bobID}, 409); errCode(e) != "blocked" {
		t.Fatalf("asking someone one has blocked: %v", e)
	}

	// Blocking her back tells him nothing more about her than her name.
	bob.do("PUT", "/api/blocks/"+annID, nil, 204)
	if b := bob.do("GET", "/api/friends", nil, 200)["blocked"].([]any)[0].(map[string]any); b["username"] != "" || b["points"] != float64(0) {
		t.Fatalf("blocked back: %v", b)
	}

	// Bob cannot lift it; Ann can, and then they are strangers.
	bob.do("DELETE", "/api/blocks/"+annID, nil, 204)
	bob.do("GET", "/api/rating/"+annID, nil, 404)
	ann.do("DELETE", "/api/blocks/"+bobID, nil, 204)
	if got := bob.do("GET", "/api/rating/"+annID, nil, 200)["relation"]; got != "none" {
		t.Fatalf("after the block: %v", got)
	}
	bob.do("POST", "/api/friends", map[string]string{"user_id": annID}, 204)
}

// An account from the dev sign-in has no way back in once that is off: nobody
// would see a request made to it.
func TestOnlyPeopleWhoCanSignInAreAskedToBeFriends(t *testing.T) {
	dev := newServer(t)
	srv := newServerWith(t, config.Config{GoogleClientID: "test-client"})
	ghost := signIn(t, dev.URL, "Ghost")
	ghostID, ghostName := idOf(t, ghost), ghost.do("GET", "/api/me", nil, 200)["username"].(string)
	chatGoal(t, ghost, "I want to run a marathon")
	ann, _ := googleSignIn(t, srv.URL, "ok:"+rand.Text()+":ann@example.com:Ann")
	_, gail := googleSignIn(t, srv.URL, "ok:"+rand.Text()+":gail@example.com:Gail")
	paul := client{t: t, base: srv.URL}.do("POST", "/api/auth/register",
		map[string]string{"email": strings.ToLower(rand.Text()) + "@example.com", "password": "1", "display_name": "Paul"}, 200)["user"].(map[string]any)

	ann.do("POST", "/api/friends", map[string]any{"user_id": gail["id"]}, 204)
	ann.do("POST", "/api/friends", map[string]any{"user_id": paul["id"]}, 204)
	ann.do("POST", "/api/friends", map[string]any{"user_id": ghostID}, 404)
	ann.do("GET", "/api/users/"+ghostName, nil, 404)
	if got := ann.do("GET", "/api/rating/"+ghostID, nil, 200)["relation"]; got != "" {
		t.Fatalf("the ghost's card offers %q", got)
	}
	// While the dev sign-in is on, such accounts are like any other.
	if code := status(t, signIn(t, dev.URL, "Dee"), "POST", "/api/friends", `{"user_id":"`+ghostID+`"}`); code != http.StatusNoContent {
		t.Fatalf("with dev sign-in: %d", code)
	}
}

// listed is what the user sees of a person in the list to pick from, or nil.
func listed(t *testing.T, c client, id string) map[string]any {
	t.Helper()
	for _, p := range c.do("GET", "/api/people", nil, 200)["people"].([]any) {
		if p := p.(map[string]any); p["person"].(map[string]any)["id"] == id {
			return p
		}
	}
	return nil
}

func TestPeopleToPickFrom(t *testing.T) {
	srv := newServer(t)
	ann, bob := signIn(t, srv.URL, "Ann"), signIn(t, srv.URL, "Bob")
	annID, bobID := idOf(t, ann), idOf(t, bob)
	is := func(c client, id, want string) {
		t.Helper()
		got := listed(t, c, id)
		if want == "" && got != nil || want != "" && (got == nil || got["relation"] != want) {
			t.Fatalf("listed as %v, want %q", got, want)
		}
	}
	is(ann, annID, "")
	is(ann, bobID, "none")
	if p := listed(t, ann, bobID); len(p) != 2 || len(p["person"].(map[string]any)) != 3 {
		t.Fatalf("a person shows more than id, name, picture and relation: %v", p)
	}
	ann.do("POST", "/api/friends", map[string]string{"user_id": bobID}, 204)
	is(ann, bobID, "outgoing")
	is(bob, annID, "incoming")
	bob.do("POST", "/api/friends/"+annID+"/accept", nil, 204)
	is(ann, bobID, "")
	is(bob, annID, "")
	ann.do("DELETE", "/api/friends/"+bobID, nil, 204)
	is(ann, bobID, "none")
	bob.do("PUT", "/api/blocks/"+annID, nil, 204)
	is(ann, bobID, "")
	is(bob, annID, "")
}

func TestOnlyPeopleWhoCanSignInAreListed(t *testing.T) {
	ghost := signIn(t, newServer(t).URL, "Dev")
	dev := idOf(t, ghost)
	srv := newServerWith(t, config.Config{GoogleClientID: "test-client"})
	ann, _ := googleSignIn(t, srv.URL, "ok:"+rand.Text()+":ann@example.com:Ann")
	gail, _ := googleSignIn(t, srv.URL, "ok:"+rand.Text()+":gail@example.com:Gail")
	paul := client{t: t, base: srv.URL}.do("POST", "/api/auth/register",
		map[string]string{"email": strings.ToLower(rand.Text()) + "@example.com", "password": "1", "display_name": "Paul"}, 200)["user"].(map[string]any)
	if listed(t, ann, dev) != nil || listed(t, ann, idOf(t, gail)) == nil || listed(t, ann, paul["id"].(string)) == nil {
		t.Fatal("want Gail and Paul listed and the dev account not")
	}
	// A request from before the dev sign-in went off can still be answered.
	ghost.do("POST", "/api/friends", map[string]string{"user_id": idOf(t, ann)}, 204)
	if p := listed(t, ann, dev); p == nil || p["relation"] != "incoming" {
		t.Fatalf("the dev account asked, listed as %v", p)
	}
}
