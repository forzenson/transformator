package garmin_test

import (
	"context"
	"errors"
	"testing"
	"time"

	. "github.com/forzenson/transformator/internal/garmin"
	"github.com/forzenson/transformator/internal/garmin/garmintest"
)

func TestSnapshotReadsActivitiesAndSteps(t *testing.T) {
	f := garmintest.NewFake("my-personal-key-123")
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
	if want := "/activitylist-service/activities/search/activities?endDate=2026-12-17&limit=40&start=0&startDate=2026-11-20"; f.FirstQuery() != want {
		t.Fatalf("query %q, want %q", f.FirstQuery(), want)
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
	f := garmintest.NewFake("good-key-0000000")
	defer f.Close()
	_, err := New(f.URL).Snapshot(context.Background(), "wrong-key-000000", time.Now())
	if !errors.Is(err, ErrKeyRejected) {
		t.Fatalf("err: %v", err)
	}
}

func TestAStaleTokenIsRenewedNotTheKeyRejected(t *testing.T) {
	f := garmintest.NewFake("my-personal-key-123")
	defer f.Close()
	c := New(f.URL)
	if _, err := c.Snapshot(context.Background(), "my-personal-key-123", time.Now()); err != nil {
		t.Fatal(err)
	}
	f.RevokeToken.Store(true)
	if _, err := c.Snapshot(context.Background(), "my-personal-key-123", time.Now()); err != nil {
		t.Fatalf("one refused token must be renewed: %v", err)
	}
	if n := f.TokenCalls.Load(); n != 2 {
		t.Fatalf("token calls: %d, want 2", n)
	}
}

func TestOnlyARefusedExchangeRejectsTheKey(t *testing.T) {
	f := garmintest.NewFake("my-personal-key-123")
	defer f.Close()
	c := New(f.URL)
	f.TokenStatus.Store(403) // a firewall, not Garmin judging the key
	if _, err := c.Snapshot(context.Background(), "my-personal-key-123", time.Now()); err == nil || errors.Is(err, ErrKeyRejected) {
		t.Fatalf("403: %v", err)
	}
	f.TokenStatus.Store(0)
	f.QuotedToken.Store(true)
	if _, err := c.Snapshot(context.Background(), "my-personal-key-123", time.Now()); err == nil || errors.Is(err, ErrKeyRejected) {
		t.Fatalf("quoted token: %v", err)
	}
	if f.FirstQuery() != "" {
		t.Fatalf("a quoted token was sent on: %s", f.FirstQuery())
	}
}

func TestASnapshotCutShortIsNotKept(t *testing.T) {
	f := garmintest.NewFake("my-personal-key-123")
	defer f.Close()
	f.StallSteps.Store(int64(5 * time.Second))
	ctx, cancel := context.WithTimeout(context.Background(), 300*time.Millisecond)
	defer cancel()
	if _, err := New(f.URL).Snapshot(ctx, "my-personal-key-123", time.Now()); err == nil {
		t.Fatal("a snapshot whose steps ran out of time came back as complete")
	}
}
