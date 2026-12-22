package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
	_ "time/tzdata" // the server image has no time zones of its own

	"github.com/forzenson/transformator/internal/db"
	"github.com/jackc/pgx/v5/pgtype"
)

// Apple gives websites no access to Apple Watch data: it lives in the Health
// app on the iPhone. So the iPhone sends it: a Shortcut the participant sets
// up once posts the day's totals with their personal key.

// appleDays is how much of the data is kept, shown and given to the coach.
const appleDays = 28

type Apple struct {
	Connected  bool       `json:"connected"`
	SetAt      *time.Time `json:"set_at"`
	LastDataAt *time.Time `json:"last_data_at"` // null until the Shortcut has run
}

// AppleDay is one day's totals; null for what the Shortcut does not send.
type AppleDay struct {
	Date        string `json:"date"`
	Steps       *int32 `json:"steps"`
	DistanceM   *int32 `json:"distance_m"`
	ExerciseMin *int32 `json:"exercise_min"`
	EnergyKcal  *int32 `json:"energy_kcal"`
}

// createAppleKey makes a new key, replacing any earlier one. This answer is
// the only time the key is shown. The time zone tells which day it is where
// the participant lives.
func (s *Server) createAppleKey(w http.ResponseWriter, r *http.Request, u db.User) {
	var in struct {
		TimeZone string `json:"time_zone"`
	}
	if !decode(w, r, &in) {
		return
	}
	if _, err := time.LoadLocation(in.TimeZone); err != nil || in.TimeZone == "" || in.TimeZone == "Local" {
		in.TimeZone = "UTC"
	}
	key := "tfm_" + newToken()
	user, err := s.q.SetAppleKey(r.Context(), db.SetAppleKeyParams{ID: u.ID, AppleKeyHash: hashToken(key), AppleTimeZone: in.TimeZone})
	if err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"user": toUser(user), "key": key})
}

// clearAppleKey disconnects the watch and deletes the data it sent.
func (s *Server) clearAppleKey(w http.ResponseWriter, r *http.Request, u db.User) {
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		internalError(w, r, err)
		return
	}
	defer tx.Rollback(r.Context())
	q := s.q.WithTx(tx)
	user, err := q.ClearAppleKey(r.Context(), u.ID)
	if err == nil {
		err = q.DeleteAppleDays(r.Context(), u.ID)
	}
	if err == nil {
		err = tx.Commit(r.Context())
	}
	if err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, toUser(user))
}

func (s *Server) listAppleDays(w http.ResponseWriter, r *http.Request, u db.User) {
	days, err := s.appleData(r.Context(), u)
	if err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"days": days})
}

func (s *Server) appleData(ctx context.Context, u db.User) ([]AppleDay, error) {
	out := []AppleDay{}
	if u.AppleKeyHash == nil {
		return out, nil
	}
	rows, err := s.q.ListAppleDays(ctx, db.ListAppleDaysParams{UserID: u.ID, Day: pgDate(appleToday(u).AddDate(0, 0, 1-appleDays))})
	if err != nil {
		return nil, err
	}
	for _, d := range rows {
		out = append(out, AppleDay{
			Date: d.Day.Time.Format(dateLayout), Steps: d.Steps, DistanceM: d.DistanceM, ExerciseMin: d.ExerciseMin, EnergyKcal: d.EnergyKcal,
		})
	}
	return out, nil
}

// coachApple is the watch data for the coach, or nil. It never fails the chat.
func (s *Server) coachApple(ctx context.Context, u db.User) any {
	days, err := s.appleData(ctx, u)
	if err != nil {
		slog.WarnContext(ctx, "apple watch data for the coach", "err", err)
	}
	if len(days) == 0 {
		return nil
	}
	return days
}

func pgDate(t time.Time) pgtype.Date { return pgtype.Date{Time: t, Valid: true} }

// appleToday is the participant's current date.
func appleToday(u db.User) time.Time {
	loc, err := time.LoadLocation(u.AppleTimeZone)
	if err != nil {
		loc = time.UTC
	}
	y, m, d := time.Now().In(loc).Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
}

// receiveAppleHealth takes today's totals from the participant's Shortcut:
// any of steps, distance, exercise and energy, as Shortcuts writes them (a
// number, or text with a unit in the phone's language).
func (s *Server) receiveAppleHealth(w http.ResponseWriter, r *http.Request) {
	key, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	key = strings.TrimSpace(key)
	if !ok || key == "" {
		writeError(w, http.StatusUnauthorized, "unauthenticated", "add the header Authorization with Bearer and your key")
		return
	}
	var in struct {
		Steps    json.RawMessage `json:"steps"`
		Distance json.RawMessage `json:"distance"`
		Exercise json.RawMessage `json:"exercise"`
		Energy   json.RawMessage `json:"energy"`
	}
	// Extra fields are fine: people build the Shortcut by hand.
	r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, http.StatusBadRequest, "bad_json", "set Request Body to JSON")
		return
	}

	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		internalError(w, r, err)
		return
	}
	defer tx.Rollback(r.Context())
	q := s.q.WithTx(tx)
	u, err := q.GetUserByAppleKey(r.Context(), hashToken(key))
	if isNotFound(err) {
		writeError(w, http.StatusUnauthorized, "unauthenticated", "this key is not valid any more: create a new one in your TRANSFORMATOR profile")
		return
	}
	if err != nil {
		internalError(w, r, err)
		return
	}
	day := db.PutAppleDayParams{}
	got := false
	for _, f := range []struct {
		name string
		raw  json.RawMessage
		kind quantity
		into **int32
	}{
		{"steps", in.Steps, steps, &day.Steps},
		{"distance", in.Distance, distance, &day.DistanceM},
		{"exercise", in.Exercise, minutes, &day.ExerciseMin},
		{"energy", in.Energy, energy, &day.EnergyKcal},
	} {
		n, present, err := readHealth(f.raw, f.kind)
		if err != nil {
			writeError(w, http.StatusBadRequest, "invalid", f.name+": "+err.Error())
			return
		}
		if present {
			*f.into = &n
			got = true
		}
	}
	if !got {
		writeError(w, http.StatusBadRequest, "invalid", "nothing to save: send steps, distance, exercise or energy; Health may have no data for today yet")
		return
	}
	today := appleToday(u)
	day.UserID, day.Day = u.ID, pgDate(today)
	err = q.PutAppleDay(r.Context(), day)
	if err == nil {
		err = q.DeleteOldAppleDays(r.Context(), db.DeleteOldAppleDaysParams{UserID: u.ID, Day: pgDate(today.AddDate(0, 0, 1-appleDays))})
	}
	if err == nil {
		err = q.MarkAppleData(r.Context(), u.ID)
	}
	if err == nil {
		err = tx.Commit(r.Context())
	}
	if err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, AppleDay{
		Date: today.Format(dateLayout), Steps: day.Steps, DistanceM: day.DistanceM, ExerciseMin: day.ExerciseMin, EnergyKcal: day.EnergyKcal,
	})
}

// quantity is how one kind of number is read. units maps a unit to its size in
// what is stored; "" is a number without one.
type quantity struct {
	units map[string]float64
	max   float64
	// anyUnit: whatever the unit is called, it is one (steps, in any language).
	anyUnit bool
	// total: a lone 1,234 is a day's total with a thousands separator, not 1.234.
	total bool
	// whole: every sample is a whole number, so 1,234 is thousands on any line.
	whole bool
}

var (
	steps    = quantity{units: map[string]float64{"": 1}, max: 200_000, anyUnit: true, whole: true}
	distance = quantity{max: 500_000, units: units(map[float64]string{
		1:        "m м метр метра метров метри метрів meter meters metre metres",
		1000:     " km км километр километра километров кілометр кілометра кілометри кілометрів kilometer kilometers kilometre kilometres",
		1609.344: "mi mile miles миля мили миль миля милі",
		0.3048:   "ft foot feet",
	})}
	minutes = quantity{max: 24 * 60, units: units(map[float64]string{
		1:       " min mins minute minutes мин минута минуту минуты минут хв хвилина хвилини хвилин",
		60:      "h hr hrs hour hours ч час годину часа часов год година години годин",
		1. / 60: "s sec secs second seconds с сек секунда секунды секунд секунди",
	})}
	energy = quantity{max: 10_000, total: true, units: units(map[float64]string{
		1:         " kcal cal calories kilocalorie kilocalories ккал кал калория калории калорий калорія калорії калорій килокалория килокалории килокалорий кілокалорія кілокалорії кілокалорій",
		1 / 4.184: "kj kilojoule kilojoules кдж килоджоуль килоджоуля килоджоулей кілоджоуль кілоджоуля кілоджоулів",
	})}
)

// units turns size → names into name → size; a leading space names "".
func units(names map[float64]string) map[string]float64 {
	out := map[string]float64{}
	for size, list := range names {
		for name := range strings.SplitSeq(list, " ") {
			out[name] = size
		}
	}
	return out
}

var (
	amount  = regexp.MustCompile(`(\d[\d.,' ]*)(\p{L}*)\.?`)
	amounts = regexp.MustCompile(`^(?:\d[\d.,' ]*\p{L}*\.? *)+$`)
	grouped = regexp.MustCompile(`^[1-9]\d{0,2}[.,]\d{3}$`)
	spaces  = strings.NewReplacer("\u00a0", " ", "\u202f", " ", "\u2019", "'", "\r", "")
)

// readHealth reads what Shortcuts puts in a JSON field: a number, text such as
// "8 432 count", "5,3 km" or "1 hr 5 min", or several samples (lines, or a
// list), which add up. present is false for an empty field.
func readHealth(raw json.RawMessage, q quantity) (n int32, present bool, err error) {
	if len(raw) == 0 || string(raw) == "null" {
		return 0, false, nil
	}
	var values []any
	var one any
	if json.Unmarshal(raw, &values) != nil {
		if err := json.Unmarshal(raw, &one); err != nil {
			return 0, false, err
		}
		values = []any{one}
	}
	var sum float64
	var lines []string
	for _, v := range values {
		switch v := v.(type) {
		case float64:
			sum, present = sum+v*q.units[""], true
		case string:
			for line := range strings.Lines(spaces.Replace(v)) {
				if line = strings.TrimSpace(line); line != "" {
					lines = append(lines, line)
				}
			}
		default:
			return 0, false, errors.New("send a number or text")
		}
	}
	for _, line := range lines {
		if !amounts.MatchString(line) {
			return 0, false, fmt.Errorf("cannot read %q as an amount", clip(line))
		}
		for _, m := range amount.FindAllStringSubmatch(line, -1) {
			size, known := q.units[strings.ToLower(m[2])]
			if !known && !q.anyUnit {
				return 0, false, fmt.Errorf("unknown unit %q", clip(m[2]))
			}
			if !known {
				size = 1
			}
			// A day's total is the only line. Metres and feet mostly come whole;
			// over 100 km in a day it was a decimal.
			short := q.units["km"] != 0 && size <= 1
			limit := q.max / size
			if short {
				limit = 100_000 / size
			}
			v, err := readNumber(m[1], q.whole || short || q.total && len(lines) == 1, limit)
			if err != nil {
				return 0, false, fmt.Errorf("cannot read %q as an amount", clip(line))
			}
			sum, present = sum+v*size, true
		}
	}
	if sum < 0 || sum > q.max {
		return 0, false, fmt.Errorf("%.0f is out of range for one day", sum)
	}
	return int32(math.Round(sum)), present, nil
}

func clip(s string) string {
	if r := []rune(s); len(r) > 40 {
		return string(r[:40]) + "…"
	}
	return s
}

// readNumber reads 8,432 or 8 432,5 or 1.234.567. One separator before three
// digits may be either kind: it groups thousands only where they are expected
// and the result is not above limit.
func readNumber(s string, thousands bool, limit float64) (float64, error) {
	s = strings.NewReplacer(" ", "", "'", "").Replace(s)
	plain := strings.NewReplacer(".", "", ",", "")
	i := strings.LastIndexAny(s, ".,")
	if i < 0 {
		return strconv.ParseFloat(s, 64)
	}
	if strings.Count(s, s[i:i+1]) > 1 {
		return strconv.ParseFloat(plain.Replace(s), 64)
	}
	if thousands && grouped.MatchString(s) {
		if v, err := strconv.ParseFloat(plain.Replace(s), 64); err == nil && v <= limit {
			return v, nil
		}
	}
	return strconv.ParseFloat(plain.Replace(s[:i])+"."+s[i+1:], 64)
}
