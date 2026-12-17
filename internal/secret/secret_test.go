package secret

import (
	"bytes"
	"strings"
	"testing"
)

func TestSealOpen(t *testing.T) {
	b, err := New(strings.Repeat("ab", 32))
	if err != nil {
		t.Fatal(err)
	}
	sealed := b.Seal([]byte("garmin-key"))
	if bytes.Contains(sealed, []byte("garmin-key")) {
		t.Fatal("sealed value contains the plain text")
	}
	got, err := b.Open(sealed)
	if err != nil || string(got) != "garmin-key" {
		t.Fatalf("open: %q %v", got, err)
	}
	sealed[len(sealed)-1] ^= 1
	if _, err := b.Open(sealed); err == nil {
		t.Fatal("a tampered value must not open")
	}
	other, _ := New(strings.Repeat("cd", 32))
	if _, err := other.Open(b.Seal([]byte("x"))); err == nil {
		t.Fatal("another key must not open it")
	}
	if _, err := New("short"); err == nil {
		t.Fatal("a short key must be refused")
	}
}
