package httpapi

import (
	"net/http/httptest"
	"testing"
)

func TestAppLanguage(t *testing.T) {
	for header, want := range map[string]string{
		"": "en", "en": "en", "ru": "ru", "uk": "uk", "uk-UA,ru;q=0.8": "uk", "RU-ru;q=0.9, en": "ru",
		// The first is the one that counts, and only the app's own.
		"de,uk": "en", "*": "en",
	} {
		r := httptest.NewRequest("POST", "/", nil)
		r.Header.Set("Accept-Language", header)
		if got := appLanguage(r); got != want {
			t.Errorf("%q: got %q, want %q", header, got, want)
		}
	}
}
