package httpapi

import "testing"

func TestClampPoints(t *testing.T) {
	for in, want := range map[int]int32{-5: 0, 0: 0, 9: 0, 10: 10, 55: 55, 100: 100, 500: 100} {
		if got := clampPoints(in); got != want {
			t.Errorf("clampPoints(%d) = %d, want %d", in, got, want)
		}
	}
}
