package httpapi_test

import (
	"crypto/rand"
	"reflect"
	"strings"
	"testing"
)

func TestEditingAndTickingSteps(t *testing.T) {
	srv := newServer(t)
	ann := signIn(t, srv.URL, "Ann "+rand.Text())
	bob := signIn(t, srv.URL, "Bob "+rand.Text())
	g := chatGoal(t, ann, "I want to run a marathon")
	path := "/api/goals/" + g["id"].(string)
	points := g["points"]
	steps := g["steps"].([]any)
	if len(steps) == 0 || len(g["steps_done"].([]any)) != len(steps) {
		t.Fatalf("a coach goal has steps and one tick per step: %v", g)
	}

	// Ticking keeps the steps and the points.
	ticks := make([]bool, len(steps))
	ticks[0] = true
	got := ann.do("PATCH", path, map[string]any{"steps_done": ticks}, 200)
	if !reflect.DeepEqual(got["steps"], g["steps"]) || got["steps_done"].([]any)[0] != true || got["points"] != points {
		t.Fatalf("after a tick: %v", got)
	}
	// Ticks must match the steps.
	if e := ann.do("PATCH", path, map[string]any{"steps_done": []bool{true}}, 409); errCode(e) != "steps_changed" {
		t.Fatalf("ticks against other steps: %v", e)
	}
	// null leaves steps and ticks alone.
	if got := ann.do("PATCH", path, map[string]any{"steps": nil, "steps_done": nil}, 200); !reflect.DeepEqual(got["steps"], g["steps"]) {
		t.Fatalf("null steps: %v", got)
	}
	ann.do("PATCH", path, map[string]any{"steps": []string{"a", "b"}, "steps_done": []bool{true}}, 400)

	// Editing the steps keeps the points; new steps start unticked unless
	// ticks come along.
	got = ann.do("PATCH", path, map[string]any{"steps": []string{"  Buy shoes ", "Run 5 km"}}, 200)
	if !reflect.DeepEqual(got["steps"], []any{"Buy shoes", "Run 5 km"}) ||
		!reflect.DeepEqual(got["steps_done"], []any{false, false}) || got["points"] != points {
		t.Fatalf("after editing steps: %v", got)
	}
	got = ann.do("PATCH", path, map[string]any{"steps": []string{"Buy shoes", "Run 5 km", "Run 10 km"}, "steps_done": []bool{true, false, false}}, 200)
	if !reflect.DeepEqual(got["steps_done"], []any{true, false, false}) {
		t.Fatalf("steps with ticks: %v", got)
	}
	if again := ann.do("GET", path, nil, 200); !reflect.DeepEqual(again["steps_done"], got["steps_done"]) {
		t.Fatalf("stored ticks: %v", again)
	}

	// Limits.
	ann.do("PATCH", path, map[string]any{"steps": []string{"ok", "  "}}, 400)
	ann.do("PATCH", path, map[string]any{"steps": []string{strings.Repeat("x", 301)}}, 400)
	ann.do("PATCH", path, map[string]any{"steps": make([]string, 11)}, 400)
	got = ann.do("PATCH", path, map[string]any{"steps": []string{}}, 200)
	if len(got["steps"].([]any)) != 0 || len(got["steps_done"].([]any)) != 0 {
		t.Fatalf("all steps removed: %v", got)
	}

	// Bob can't touch them.
	bob.do("PATCH", path, map[string]any{"steps": []string{"mine now"}}, 404)
	bob.do("PATCH", path, map[string]any{"steps_done": []bool{}}, 404)

	// A finished goal's steps stay as they are.
	ann.do("PATCH", path, map[string]any{"steps": []string{"Run"}}, 200)
	ann.do("POST", path+"/abandon", nil, 200)
	for _, body := range []map[string]any{{"steps": []string{"Walk"}}, {"steps_done": []bool{true}}} {
		if e := ann.do("PATCH", path, body, 409); errCode(e) != "not_active" {
			t.Fatalf("%v on a finished goal: %v", body, e)
		}
	}
}

func errCode(body map[string]any) string {
	e, _ := body["error"].(map[string]any)
	code, _ := e["code"].(string)
	return code
}
