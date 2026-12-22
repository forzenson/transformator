package httpapi

import (
	"encoding/json"
	"testing"
)

func TestReadingHealthNumbersAsShortcutsWritesThem(t *testing.T) {
	for _, c := range []struct {
		raw  string
		q    quantity
		want int32
	}{
		{`8432`, steps, 8432},
		{`8432.6`, steps, 8433},
		{`"8432"`, steps, 8432},
		{`"8432.123 count"`, steps, 8432},
		{`"8,432"`, steps, 8432},
		{`"8.432"`, steps, 8432},
		{`"8 432 шагов"`, steps, 8432},
		{"\"8\u00a0432,5\"", steps, 8433},
		{`"1200\n800\n5"`, steps, 2005},
		{`["1200", 800]`, steps, 2000},
		{`0`, steps, 0},
		{`5.3`, distance, 5300},
		{`"5,312 km"`, distance, 5312},
		{`"5.3 км"`, distance, 5300},
		{`"3 mi"`, distance, 4828},
		{`"850 m"`, distance, 850},
		{`"1 hr 5 min"`, minutes, 65},
		{`"35 min"`, minutes, 35},
		{`"1,234 kcal"`, energy, 1234},
		{`"1,234.567 kcal"`, energy, 1235},
		{`"345.678 kcal"`, energy, 346},
		{`"412,357 ккал"`, energy, 412},
		{`"0.543 kcal"`, energy, 1},
		{`"1.143\n2.210"`, energy, 3},
		{`["1.143 kcal", "2.210 kcal"]`, energy, 3},
		{`"432.123 count"`, steps, 432},
		{`"12.345.678 m"`, quantity{units: distance.units, max: 1e8}, 12345678},
		{`"5,312 m"`, distance, 5312},
		{`"312.456 m"`, distance, 312},
		{`"345.678 ft"`, distance, 105},
		{`"1,234 count\n2,345 count"`, steps, 3579},
		{`"1,200\n800"`, steps, 2000},
		{`"512 kilocalories"`, energy, 512},
		{`"300 килокалорий"`, energy, 300},
		{`"1 годину"`, minutes, 60},
		{`"100 метров"`, distance, 100},
		{`"5 миль"`, distance, 8047},
		{`"1 час"`, minutes, 60},
		{`"2 години 5 хв."`, minutes, 125},
		{`"35.250"`, minutes, 35},
		{`"1000 kJ"`, energy, 239},
	} {
		n, ok, err := readHealth(json.RawMessage(c.raw), c.q)
		if err != nil || !ok || n != c.want {
			t.Errorf("%s: %d %v %v, want %d", c.raw, n, ok, err, c.want)
		}
	}
	for raw, q := range map[string]quantity{`"1:05"`: minutes, `"3 versts"`: distance, `"7 apples"`: energy} {
		if n, _, err := readHealth(json.RawMessage(raw), q); err == nil {
			t.Errorf("%s: read as %d, want an error", raw, n)
		}
	}
	for _, raw := range []string{``, `null`, `""`, `" "`, `[]`} {
		if n, ok, err := readHealth(json.RawMessage(raw), steps); ok || err != nil {
			t.Errorf("%q: %d %v %v, want nothing", raw, n, ok, err)
		}
	}
	for _, raw := range []string{`"none"`, `-5`, `300000`, `{"a":1}`, `true`, `1e300`, `"-5"`, `"8432 count 22 Dec 2026 10:00"`, `[[1]]`, `[{}]`} {
		if n, _, err := readHealth(json.RawMessage(raw), steps); err == nil {
			t.Errorf("%s: read as %d, want an error", raw, n)
		}
	}
}
