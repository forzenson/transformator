// Package garmintest is a stand-in Garmin Personal API for tests.
package garmintest

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/forzenson/transformator/internal/garmin"
)

// Fake is a stand-in Personal API for tests: it accepts Key, issues tokens,
// and answers activities and steps with fixed records.
type Fake struct {
	*httptest.Server
	Key        string
	TokenCalls atomic.Int32
	Activities []map[string]any

	mu      sync.Mutex
	queries []string
	// RevokeToken makes data calls refuse the bearer token once, as after a
	// key rotation.
	RevokeToken atomic.Bool
	// TokenStatus, when set, is what the token exchange answers instead
	// (e.g. 403 from a firewall, 503 when Garmin is down).
	TokenStatus atomic.Int32
	// QuotedToken makes the exchange answer the token in JSON quotes.
	QuotedToken atomic.Bool
	// Stall delays every data call by this much (or until the caller gives up).
	Stall atomic.Int64 // nanoseconds
	// StallSteps delays only the steps call.
	StallSteps atomic.Int64 // nanoseconds
	// DataCalls counts data calls.
	DataCalls atomic.Int32
}

// FirstQuery is the request URI of the first data call.
func (f *Fake) FirstQuery() string {
	f.mu.Lock()
	defer f.mu.Unlock()
	if len(f.queries) == 0 {
		return ""
	}
	return f.queries[0]
}

func NewFake(key string) *Fake {
	f := &Fake{Key: key, Activities: []map[string]any{{
		"activityId": 1, "activityName": "Morning Run", "activityType": map[string]any{"typeKey": "running", "typeId": 1},
		"startTimeLocal": "2026-12-15 07:10:00", "distance": 8012.5, "duration": 2700.2, "averageHR": 151.0,
		"summaryPolyline": strings.Repeat("x", 500),
	}}}
	tok := "eyJhbGciOiJub25lIn0." + base64.RawURLEncoding.EncodeToString(
		[]byte(`{"exp":`+jsonNum(time.Now().Add(24*time.Hour).Unix())+`}`)) + ".sig"
	mux := http.NewServeMux()
	mux.HandleFunc("POST "+garmin.TokenPath, func(w http.ResponseWriter, r *http.Request) {
		f.TokenCalls.Add(1)
		if code := f.TokenStatus.Load(); code != 0 {
			http.Error(w, "", int(code))
			return
		}
		if r.Header.Get("Authorization") != "ApiKey "+f.Key {
			http.Error(w, "", http.StatusUnauthorized)
			return
		}
		w.Header().Set("Content-Type", "text/plain")
		if f.QuotedToken.Load() {
			_, _ = w.Write([]byte(`"` + tok + `"`))
			return
		}
		_, _ = w.Write([]byte(tok + "\n"))
	})
	authed := func(h http.HandlerFunc) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if r.Header.Get("Authorization") != "Bearer "+tok || f.RevokeToken.CompareAndSwap(true, false) {
				http.Error(w, "", http.StatusUnauthorized)
				return
			}
			f.DataCalls.Add(1)
			if d := time.Duration(f.Stall.Load()); d > 0 {
				select {
				case <-time.After(d):
				case <-r.Context().Done():
					return
				}
			}
			f.mu.Lock()
			f.queries = append(f.queries, r.URL.RequestURI())
			f.mu.Unlock()
			h(w, r)
		}
	}
	mux.HandleFunc("GET /activitylist-service/activities/search/activities", authed(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(f.Activities)
	}))
	mux.HandleFunc("GET /usersummary-service/stats/steps/daily/{from}/{to}", authed(func(w http.ResponseWriter, r *http.Request) {
		if d := time.Duration(f.StallSteps.Load()); d > 0 {
			select {
			case <-time.After(d):
			case <-r.Context().Done():
				return
			}
		}
		_ = json.NewEncoder(w).Encode([]map[string]any{{"calendarDate": r.PathValue("to"), "totalSteps": 9120.0, "stepGoal": 8000.0, "values": []int{1}}})
	}))
	f.Server = httptest.NewServer(mux)
	return f
}

func jsonNum(n int64) string { b, _ := json.Marshal(n); return string(b) }
