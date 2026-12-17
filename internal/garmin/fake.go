package garmin

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"time"
)

// Fake is a stand-in Personal API for tests: it accepts Key, issues tokens,
// and answers activities and steps with fixed records.
type Fake struct {
	*httptest.Server
	Key         string
	TokenCalls  atomic.Int32
	Activities  []map[string]any
	LastQueries []string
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
	mux.HandleFunc("POST "+tokenPath, func(w http.ResponseWriter, r *http.Request) {
		f.TokenCalls.Add(1)
		if r.Header.Get("Authorization") != "ApiKey "+f.Key {
			http.Error(w, "", http.StatusUnauthorized)
			return
		}
		w.Header().Set("Content-Type", "text/plain")
		_, _ = w.Write([]byte(tok + "\n"))
	})
	authed := func(h http.HandlerFunc) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if r.Header.Get("Authorization") != "Bearer "+tok {
				http.Error(w, "", http.StatusUnauthorized)
				return
			}
			f.LastQueries = append(f.LastQueries, r.URL.RequestURI())
			h(w, r)
		}
	}
	mux.HandleFunc("GET /activitylist-service/activities/search/activities", authed(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(f.Activities)
	}))
	mux.HandleFunc("GET /usersummary-service/stats/steps/daily/{from}/{to}", authed(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode([]map[string]any{{"calendarDate": r.PathValue("to"), "totalSteps": 9120.0, "stepGoal": 8000.0, "values": []int{1}}})
	}))
	f.Server = httptest.NewServer(mux)
	return f
}

func jsonNum(n int64) string { b, _ := json.Marshal(n); return string(b) }
