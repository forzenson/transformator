package httpapi_test

import (
	"bytes"
	"context"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/forzenson/transformator/internal/httpapi"
	"github.com/forzenson/transformator/internal/store"
)

func dayFromNow(n int) string { return time.Now().UTC().AddDate(0, 0, n).Format("2006-01-02") }

// setGoal changes a goal behind the API's back, such as its dates.
func setGoal(t *testing.T, id, set string, args ...any) {
	t.Helper()
	ctx := context.Background()
	pool, err := store.Open(ctx, os.Getenv("DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	tag, err := pool.Exec(ctx, "UPDATE goals SET "+set+" WHERE id = $1", append([]any{id}, args...)...)
	if err != nil || tag.RowsAffected() != 1 {
		t.Fatalf("set %s: %v %v", set, tag, err)
	}
}

func overdue(t *testing.T, id string, points int) {
	t.Helper()
	setGoal(t, id, "target_date = current_date - 3, created_at = now() - interval '20 days', points = $2", points)
}

// checkIn runs the hourly job once.
func checkIn(t *testing.T) {
	t.Helper()
	ctx := context.Background()
	pool, err := store.Open(ctx, os.Getenv("DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	if err := httpapi.CheckIn(ctx, pool); err != nil {
		t.Fatal(err)
	}
}

// expireNow lets the 14 days pass for a goal that waits for an answer.
func expireNow(t *testing.T, id string) {
	t.Helper()
	checkIn(t)
	setGoal(t, id, "check_in_at = check_in_at - interval '14 days'")
	checkIn(t)
}

// completeOn finishes a goal with a proof and the day it was done.
func completeOn(t *testing.T, c client, id, day string, want int) map[string]any {
	t.Helper()
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	_ = mw.WriteField("text", "Did it")
	_ = mw.WriteField("done_on", day)
	_ = mw.Close()
	req, _ := http.NewRequest("POST", c.base+"/api/goals/"+id+"/complete", &body)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	req.Header.Set("Authorization", "Bearer "+c.token)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	out := map[string]any{}
	_ = json.NewDecoder(res.Body).Decode(&out)
	if res.StatusCode != want {
		t.Fatalf("complete on %s: %d, want %d: %v", day, res.StatusCode, want, out)
	}
	return out
}

func TestAnUnansweredGoalExpiresAfter14DaysAndCanComeBack(t *testing.T) {
	ann := signIn(t, newServer(t).URL, "Ann")
	late, onTime := chatGoal(t, ann, "I want to run")["id"].(string), chatGoal(t, ann, "I want to swim")["id"].(string)
	overdue(t, late, 25)
	setGoal(t, onTime, "target_date = current_date + 1")
	get := func(id string) map[string]any { return ann.do("GET", "/api/goals/"+id, nil, 200) }

	checkIn(t)
	if g := get(late); g["status"] != "active" || g["check_in_until"] == nil {
		t.Fatalf("overdue: %v", g)
	}
	if g := get(onTime); g["check_in_until"] != nil {
		t.Fatalf("not due yet: %v", g)
	}
	setGoal(t, late, "check_in_at = now() - interval '13 days 23 hours'")
	checkIn(t)
	if g := get(late); g["status"] != "active" {
		t.Fatalf("expired early: %v", g)
	}
	expireNow(t, late)
	if g := get(late); g["status"] != "abandoned" || g["expired"] != true || g["points"] != float64(25) {
		t.Fatalf("unanswered: %v", g)
	}

	// Back with a new date, for half the points rounded up, and a fresh wait.
	g := ann.do("POST", "/api/goals/"+late+"/extend", map[string]string{"target_date": dayFromNow(9)}, 200)
	if g["status"] != "active" || g["expired"] != false || g["points"] != float64(13) || g["target_date"] != dayFromNow(9) || g["check_in_until"] != nil {
		t.Fatalf("extended: %v", g)
	}
	ann.do("POST", "/api/goals/"+late+"/extend", map[string]string{"target_date": dayFromNow(19)}, 409)

	// Or done from there, on the day it was.
	overdue(t, late, 13)
	expireNow(t, late)
	if g := completeOn(t, ann, late, dayFromNow(-5), 200); g["status"] != "done" || g["expired"] != false || !strings.HasPrefix(g["completed_at"].(string), dayFromNow(-5)) {
		t.Fatalf("done from abandoned: %v", g)
	}
}

func TestExtendAndDoneOnRefuseWhatMakesNoSense(t *testing.T) {
	srv := newServer(t)
	ann, bob := signIn(t, srv.URL, "Ann"), signIn(t, srv.URL, "Bob")
	id := chatGoal(t, ann, "I want to run")["id"].(string)
	extend := func(c client, day string, want int) {
		t.Helper()
		c.do("POST", "/api/goals/"+id+"/extend", map[string]string{"target_date": day}, want)
	}
	setGoal(t, id, "target_date = current_date + 5")
	extend(ann, dayFromNow(9), 409) // not past its date
	overdue(t, id, 40)
	extend(ann, dayFromNow(-2), 400)
	extend(ann, "soon", 400)
	extend(bob, dayFromNow(9), 404)
	completeOn(t, bob, id, dayFromNow(-1), 404)
	completeOn(t, ann, id, dayFromNow(-30), 400) // before it was set
	completeOn(t, ann, id, dayFromNow(3), 400)

	// A goal given up on purpose stays so.
	ann.do("POST", "/api/goals/"+id+"/abandon", nil, 200)
	extend(ann, dayFromNow(9), 409)
	completeOn(t, ann, id, dayFromNow(-1), 409)
}

func TestANewDateStartsTheWaitAnew(t *testing.T) {
	ann := signIn(t, newServer(t).URL, "Ann")
	id := chatGoal(t, ann, "I want to run")["id"].(string)
	overdue(t, id, 40)
	checkIn(t)
	setGoal(t, id, "check_in_at = now() - interval '15 days'")
	ann.do("PATCH", "/api/goals/"+id, map[string]any{"target_date": dayFromNow(-2)}, 200)
	checkIn(t)
	if g := ann.do("GET", "/api/goals/"+id, nil, 200); g["status"] != "active" {
		t.Fatalf("expired by the wait for the old date: %v", g)
	}
}

func TestSharedGoalsCheckIn(t *testing.T) {
	srv := newServer(t)
	ann, bob := signIn(t, srv.URL, "Ann"), signIn(t, srv.URL, "Bob")
	shared := func() string {
		id := chatGoal(t, ann, "I want to run")["id"].(string)
		setGoal(t, id, "points = 40")
		if len(ann.do("GET", "/api/friends", nil, 200)["friends"].([]any)) == 0 {
			befriend(t, ann, bob)
		}
		share(t, ann, bob, id)
		overdue(t, id, 40)
		return id
	}

	// Bob finished, Ann did not answer: his is done with plain points, hers expires.
	id := shared()
	complete(t, bob, id)
	ann.do("POST", "/api/goals/"+id+"/extend", map[string]string{"target_date": dayFromNow(9)}, 409) // not at his cost
	expireNow(t, id)
	if g := ann.do("GET", "/api/goals/"+id, nil, 200); g["status"] != "abandoned" || g["expired"] != true || g["partner"] != nil {
		t.Fatalf("Ann's: %v", g)
	}
	if g := bob.do("GET", "/api/goals/"+id, nil, 200); g["status"] != "done" || g["points_each"] != float64(40) {
		t.Fatalf("Bob's: %v", g)
	}

	// The other way round: the partner's own copy is what expires.
	id = shared()
	complete(t, ann, id)
	expireNow(t, id)
	if g := ann.do("GET", "/api/goals/"+id, nil, 200); g["status"] != "done" || g["points_each"] != float64(40) {
		t.Fatalf("Ann's: %v", g)
	}
	if g := bob.do("GET", "/api/goals/"+id, nil, 200); g["status"] != "abandoned" || g["expired"] != true || g["id"] == id {
		t.Fatalf("Bob's: %v", g)
	}
	// His open screen still knows it by the old id.
	if g := completeOn(t, bob, id, dayFromNow(-1), 200); g["status"] != "done" || g["points_each"] != float64(40) {
		t.Fatalf("Bob's, done after all: %v", g)
	}

	// Neither answered; one of them did it after all: the other is asked anew.
	id = shared()
	expireNow(t, id)
	bob.do("POST", "/api/goals/"+id+"/extend", map[string]string{"target_date": dayFromNow(9)}, 403) // the owner's to do
	if g := completeOn(t, bob, id, dayFromNow(-4), 200); g["status"] != "active" || g["me_done"] != true || g["expired"] != false {
		t.Fatalf("done by one: %v", g)
	}
	if g := completeOn(t, ann, id, dayFromNow(-6), 200); g["status"] != "done" || !strings.HasPrefix(g["completed_at"].(string), dayFromNow(-4)) {
		t.Fatalf("done by both, on the later day: %v", g)
	}

	// A block ends the sharing of an expired goal too, and does not revive it.
	id = shared()
	expireNow(t, id)
	bob.do("PUT", "/api/blocks/"+idOf(t, ann), nil, 204)
	if g := ann.do("GET", "/api/goals/"+id, nil, 200); g["partner"] != nil || g["status"] != "abandoned" || g["expired"] != true {
		t.Fatalf("after a block: %v", g)
	}
	bob.do("GET", "/api/goals/"+id, nil, 404)
}

// A stamp left behind by a date moved without clearing it does not count.
func TestAGoalThatIsNotDueNeverExpires(t *testing.T) {
	ann := signIn(t, newServer(t).URL, "Ann")
	id := chatGoal(t, ann, "I want to run")["id"].(string)
	setGoal(t, id, "target_date = current_date + 30, check_in_at = now() - interval '15 days'")
	checkIn(t)
	if g := ann.do("GET", "/api/goals/"+id, nil, 200); g["status"] != "active" || g["check_in_until"] != nil {
		t.Fatalf("not due: %v", g)
	}
}

func TestJoiningAnOverdueGoalStartsTheWaitAnew(t *testing.T) {
	srv := newServer(t)
	ann, bob := signIn(t, srv.URL, "Ann"), signIn(t, srv.URL, "Bob")
	id := chatGoal(t, ann, "I want to run")["id"].(string)
	overdue(t, id, 40)
	checkIn(t)
	setGoal(t, id, "check_in_at = now() - interval '15 days'")
	befriend(t, ann, bob)
	share(t, ann, bob, id)
	checkIn(t)
	if g := bob.do("GET", "/api/goals/"+id, nil, 200); g["status"] != "active" {
		t.Fatalf("expired right after joining: %v", g)
	}
}
