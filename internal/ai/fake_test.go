package ai

import (
	"context"
	"testing"
)

func TestFakeReply(t *testing.T) {
	cases := []struct {
		in        string
		wantTitle string
	}{
		{"I want to run a 10k by June.", "run a 10k by June"},
		{"хочу вивчити іспанську", "вивчити іспанську"},
		{"Goal: read 12 books", "read 12 books"},
		{"hello there", ""},
	}
	for _, c := range cases {
		r, err := Fake{Points: 10}.Reply(context.Background(), Request{History: []Message{{Role: RoleUser, Content: c.in}}})
		if err != nil {
			t.Fatal(err)
		}
		if c.wantTitle == "" {
			if len(r.Goals) != 0 {
				t.Errorf("%q: want no goal, got %+v", c.in, r.Goals)
			}
			continue
		}
		if len(r.Goals) != 1 || r.Goals[0].Title != c.wantTitle {
			t.Errorf("%q: want title %q, got %+v", c.in, c.wantTitle, r.Goals)
		}
	}
}
