package garmin

import "testing"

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
