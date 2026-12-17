package httpapi

import (
	"testing"

	"github.com/forzenson/transformator/internal/db"
)

func TestTiesShareARank(t *testing.T) {
	rows := []db.ListRatingRow{{Points: 50}, {Points: 30}, {Points: 30}, {Points: 10}}
	got := toParticipants(rows)
	want := []int{1, 2, 2, 4}
	if len(got) != len(want) {
		t.Fatalf("got %d participants, want %d", len(got), len(want))
	}
	for i, p := range got {
		if p.Rank != want[i] {
			t.Fatalf("ranks: got %v at %d, want %v", p.Rank, i, want)
		}
	}
}
