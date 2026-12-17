// Package garmin reads a participant's recent activity from the Garmin
// Connect Personal API, with the personal API key they saved.
//
// The key is exchanged for a bearer token (a JWT, valid up to 24 hours) at
// the token endpoint; data calls carry the token. Garmin publishes no
// response schema for the Personal API, so Snapshot keeps the fields that
// matter to a coach when it finds them and otherwise a few plain fields of
// each record, for the coach to read as data.
package garmin

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

// DefaultBaseURL is where the Personal API lives.
const DefaultBaseURL = "https://personal.connectapi.garmin.com"

// TokenPath is where a personal API key is exchanged for a bearer token.
const TokenPath = "/personalapitoken-service/personal-api/personal-api-key/token"

// ErrKeyRejected means Garmin refused the key: expired, deleted or wrong.
var ErrKeyRejected = errors.New("garmin rejected the personal API key")

// Client talks to the Personal API and caches tokens in memory.
type Client struct {
	BaseURL string
	HTTP    *http.Client
	now     func() time.Time

	mu     sync.Mutex
	tokens map[[32]byte]token
}

type token struct {
	value   string
	expires time.Time
}

func New(baseURL string) *Client {
	if baseURL == "" {
		baseURL = DefaultBaseURL
	}
	return &Client{
		BaseURL: strings.TrimRight(baseURL, "/"),
		HTTP:    &http.Client{Timeout: 10 * time.Second},
		now:     time.Now,
		tokens:  map[[32]byte]token{},
	}
}

// token returns a bearer token for the key, from the cache while it has more
// than an hour left.
func (c *Client) token(ctx context.Context, key string) (string, error) {
	id := sha256.Sum256([]byte(key))
	c.mu.Lock()
	t, ok := c.tokens[id]
	c.mu.Unlock()
	if ok && t.expires.Sub(c.now()) > time.Hour {
		return t.value, nil
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.BaseURL+TokenPath, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("Accept", "*/*")
	req.Header.Set("Authorization", "ApiKey "+key)
	res, err := c.HTTP.Do(req)
	if err != nil {
		return "", fmt.Errorf("garmin token: %w", err)
	}
	defer res.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(res.Body, 64<<10))
	switch {
	case res.StatusCode == http.StatusUnauthorized:
		// Only a 401 from the exchange says the key itself is bad; a 403 may
		// be a firewall in front of Garmin.
		return "", ErrKeyRejected
	case res.StatusCode != http.StatusOK:
		return "", fmt.Errorf("garmin token: status %d", res.StatusCode)
	}
	value := strings.TrimSpace(string(body))
	if strings.ContainsAny(value, "\" \t\r\n") {
		return "", errors.New("garmin token: not a bare JWT")
	}
	exp, err := jwtExpiry(value)
	if err != nil {
		return "", fmt.Errorf("garmin token: %w", err)
	}
	c.mu.Lock()
	c.tokens[id] = token{value: value, expires: exp}
	c.mu.Unlock()
	return value, nil
}

// jwtExpiry reads the exp claim without checking the signature: the token
// came straight from Garmin over TLS and is only sent back to Garmin.
func jwtExpiry(jwt string) (time.Time, error) {
	parts := strings.Split(jwt, ".")
	if len(parts) != 3 {
		return time.Time{}, errors.New("not a JWT")
	}
	payload, err := base64.RawURLEncoding.DecodeString(strings.TrimRight(parts[1], "="))
	if err != nil {
		return time.Time{}, errors.New("not a JWT")
	}
	var claims struct {
		Exp float64 `json:"exp"`
	}
	if json.Unmarshal(payload, &claims) != nil || claims.Exp == 0 {
		return time.Time{}, errors.New("JWT without exp")
	}
	return time.Unix(int64(claims.Exp), 0), nil
}

// get reads one endpoint. A 401 drops the cached token and tries once more
// with a fresh one: only the exchange decides that the key is bad.
func (c *Client) get(ctx context.Context, key, path string, q url.Values) (any, error) {
	out, err := c.getOnce(ctx, key, path, q)
	if errors.Is(err, errStaleToken) {
		c.mu.Lock()
		delete(c.tokens, sha256.Sum256([]byte(key)))
		c.mu.Unlock()
		out, err = c.getOnce(ctx, key, path, q)
		if errors.Is(err, errStaleToken) {
			return nil, fmt.Errorf("garmin %s: refused a fresh token", path)
		}
	}
	return out, err
}

var errStaleToken = errors.New("garmin refused the bearer token")

func (c *Client) getOnce(ctx context.Context, key, path string, q url.Values) (any, error) {
	tok, err := c.token(ctx, key)
	if err != nil {
		return nil, err
	}
	u := c.BaseURL + path
	if len(q) > 0 {
		u += "?" + q.Encode()
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Authorization", "Bearer "+tok)
	res, err := c.HTTP.Do(req)
	if err != nil {
		return nil, fmt.Errorf("garmin %s: %w", path, err)
	}
	defer res.Body.Close()
	if res.StatusCode == http.StatusUnauthorized {
		return nil, errStaleToken
	}
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("garmin %s: status %d", path, res.StatusCode)
	}
	var out any
	if err := json.NewDecoder(io.LimitReader(res.Body, 4<<20)).Decode(&out); err != nil && !errors.Is(err, io.EOF) {
		return nil, fmt.Errorf("garmin %s: %w", path, err)
	}
	return out, nil
}

// Snapshot is the participant's recent Garmin data for the coach.
type Snapshot struct {
	From       string           `json:"from"`
	To         string           `json:"to"`
	Activities []map[string]any `json:"activities"`
	DailySteps []map[string]any `json:"daily_steps,omitempty"`
}

const (
	activityDays   = 28
	maxActivities  = 40
	stepDays       = 7
	maxFieldsPlain = 12
)

// Snapshot reads the activities of the last four weeks and the steps of the
// last week. Steps are best effort: Garmin failing them leaves them out.
func (c *Client) Snapshot(ctx context.Context, key string, today time.Time) (Snapshot, error) {
	day := func(t time.Time) string { return t.Format("2006-01-02") }
	from := today.AddDate(0, 0, -activityDays+1)
	s := Snapshot{From: day(from), To: day(today), Activities: []map[string]any{}}
	raw, err := c.get(ctx, key, "/activitylist-service/activities/search/activities", url.Values{
		"start": {"0"}, "limit": {fmt.Sprint(maxActivities)}, "startDate": {day(from)}, "endDate": {day(today)},
	})
	if err != nil {
		return Snapshot{}, err
	}
	for _, rec := range records(raw, maxActivities) {
		s.Activities = append(s.Activities, trim(rec, activityFields))
	}
	path := "/usersummary-service/stats/steps/daily/" + day(today.AddDate(0, 0, -stepDays+1)) + "/" + day(today)
	if raw, err := c.get(ctx, key, path, nil); err == nil {
		for _, rec := range records(raw, stepDays) {
			s.DailySteps = append(s.DailySteps, trim(rec, stepFields))
		}
	} else if errors.Is(err, ErrKeyRejected) || ctx.Err() != nil {
		// A refused key, or no time left: not a snapshot worth keeping.
		return Snapshot{}, err
	}
	return s, nil
}

// records finds the list of records in a response: the response itself, or
// the first list among its fields.
func records(raw any, max int) []map[string]any {
	var list []any
	switch v := raw.(type) {
	case []any:
		list = v
	case map[string]any:
		keys := make([]string, 0, len(v))
		for k := range v {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		for _, k := range keys {
			if l, ok := v[k].([]any); ok {
				list = l
				break
			}
		}
	}
	out := []map[string]any{}
	for _, item := range list {
		if m, ok := item.(map[string]any); ok && len(out) < max {
			out = append(out, m)
		}
	}
	return out
}

// Fields worth a coach's time, as Garmin Connect names them elsewhere.
var (
	activityFields = []string{
		"activityName", "activityType", "startTimeLocal", "distance", "duration", "movingDuration",
		"averageHR", "maxHR", "calories", "elevationGain", "averageSpeed", "steps",
	}
	stepFields = []string{"calendarDate", "totalSteps", "stepGoal", "totalDistance"}
	// A plain field name a coach can make sense of.
	usefulName = regexp.MustCompile(`(?i)name|type|date|time|distance|duration|steps|calor|speed|pace|hr|heart|elevation|goal`)
)

// trim keeps the known fields of a record; when none is there (another
// schema), it keeps up to a dozen plain fields with telling names.
// activityType {typeKey: "running"} becomes "running".
func trim(rec map[string]any, known []string) map[string]any {
	out := map[string]any{}
	for _, k := range known {
		if v, ok := rec[k]; ok && v != nil {
			out[k] = plain(v)
		}
	}
	if len(out) > 0 {
		return out
	}
	keys := make([]string, 0, len(rec))
	for k := range rec {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	for _, k := range keys {
		if len(out) == maxFieldsPlain {
			break
		}
		if v := plain(rec[k]); v != nil && usefulName.MatchString(k) {
			out[k] = v
		}
	}
	return out
}

// plain turns a value into a string, number or bool, or nil for anything
// bigger; a type object becomes its key.
func plain(v any) any {
	switch t := v.(type) {
	case string:
		if r := []rune(t); len(r) > 80 {
			return string(r[:80])
		}
		return t
	case float64, bool:
		return t
	case map[string]any:
		if k, ok := t["typeKey"].(string); ok {
			return k
		}
	}
	return nil
}
