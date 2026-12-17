package httpapi

import "time"

// SetCoachGarminWait shortens how long the chat waits for Garmin, for tests.
func SetCoachGarminWait(d time.Duration) (restore func()) {
	old := coachGarminWait
	coachGarminWait = d
	return func() { coachGarminWait = old }
}
