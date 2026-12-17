package garmin

import (
	"context"
	"errors"
	"testing"
	"time"
)

func TestSnapshotReadsActivitiesAndSteps(t *testing.T) {
	f := NewFake("my-personal-key-123")
	defer f.Close()
	c := New(f.URL)
	today := time.Date(2026, 12, 17, 9, 0, 0, 0, time.UTC)

	s, err := c.Snapshot(context.Background(), "my-personal-key-123", today)
	if err != nil {
		t.Fatal(err)
	}
	if s.From != "2026-11-20" || s.To != "2026-12-17" || len(s.Activities) != 1 || len(s.DailySteps) != 1 {
		t.Fatalf("snapshot: %+v", s)
	}
	a := s.Activities[0]
	if a["activityType"] != "running" || a["distance"] != 8012.5 || a["activityName"] != "Morning Run" {
		t.Fatalf("activity: %v", a)
	}
	if _, ok := a["summaryPolyline"]; ok {
		t.Fatalf("kept a field the coach does not need: %v", a)
	}
	if s.DailySteps[0]["totalSteps"] != 9120.0 || s.DailySteps[0]["values"] != nil {
		t.Fatalf("steps: %v", s.DailySteps[0])
	}
	if want := "/activitylist-service/activities/search/activities?endDate=2026-12-17&limit=40&start=0&startDate=2026-11-20"; f.LastQueries[0] != want {
		t.Fatalf("query %q, want %q", f.LastQueries[0], want)
	}

	// The token is reused.
	if _, err := c.Snapshot(context.Background(), "my-personal-key-123", today); err != nil {
		t.Fatal(err)
	}
	if n := f.TokenCalls.Load(); n != 1 {
		t.Fatalf("token calls: %d", n)
	}
}

func TestRejectedKey(t *testing.T) {
	f := NewFake("good-key-0000000")
	defer f.Close()
	_, err := New(f.URL).Snapshot(context.Background(), "wrong-key-000000", time.Now())
	if !errors.Is(err, ErrKeyRejected) {
		t.Fatalf("err: %v", err)
	}
}

func TestTrimFallsBackToTellingFields(t *testing.T) {
	got := trim(map[string]any{"sportName": "cycling", "distanceKm": 40.0, "blob": map[string]any{"x": 1}, "id": 7.0}, activityFields)
	if got["sportName"] != "cycling" || got["distanceKm"] != 40.0 || len(got) != 2 {
		t.Fatalf("fallback: %v", got)
	}
}

func TestJWTExpiry(t *testing.T) {
	if _, err := jwtExpiry("not-a-jwt"); err == nil {
		t.Fatal("accepted a non-JWT")
	}
	if _, err := jwtExpiry("a.eyJmb28iOjF9.c"); err == nil {
		t.Fatal("accepted a JWT without exp")
	}
}
