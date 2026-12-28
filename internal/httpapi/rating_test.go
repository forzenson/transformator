package httpapi

import (
	"testing"

	"github.com/forzenson/transformator/internal/db"
)

func TestAHiddenParticipantKeepsTheirPlace(t *testing.T) {
	got := toParticipants([]db.ListRatingRow{{Points: 50, Hidden: true}, {Points: 50}, {Points: 30, Hidden: true}, {Points: 10}})
	if len(got) != 2 || got[0].Rank != 1 || got[1].Rank != 4 {
		t.Fatalf("got %+v, want places 1 and 4", got)
	}
}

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
