package httpapi

import (
	"reflect"
	"strings"
	"testing"
)

func TestCoachStepsFitTheLimits(t *testing.T) {
	long := strings.Repeat("é", 305)
	in := []string{"  Buy shoes ", "", "   ", long}
	for i := 0; i < 12; i++ {
		in = append(in, "x")
	}
	got := coachSteps(in)
	if len(got) != maxSteps || got[0] != "Buy shoes" || got[1] != strings.Repeat("é", maxStepLen) {
		t.Fatalf("coachSteps: %q", got)
	}
	if got := coachSteps(nil); got == nil || len(got) != 0 {
		t.Fatalf("no steps: %#v", got)
	}
	if !reflect.DeepEqual(coachSteps([]string{"a"}), []string{"a"}) {
		t.Fatal("a plain step changed")
	}
}
