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
		ask := []Message{{Role: RoleUser, Content: c.in}}
		r, err := Fake{Points: 10}.Reply(context.Background(), Request{History: ask})
		if err != nil {
			t.Fatal(err)
		}
		if len(r.Goals) != 0 {
			t.Errorf("%q: created a goal before asking: %+v", c.in, r.Goals)
		}
		if r.Proposal != (c.wantTitle != "") {
			t.Errorf("%q: proposal %v", c.in, r.Proposal)
		}
		answer := func(a string) Reply {
			h := append(append([]Message{}, ask...), Message{Role: RoleAssistant, Content: r.Text}, Message{Role: RoleUser, Content: a})
			out, err := Fake{Points: 10}.Reply(context.Background(), Request{History: h})
			if err != nil {
				t.Fatal(err)
			}
			return out
		}
		if got := answer("не)"); len(got.Goals) != 0 {
			t.Errorf("%q: a no created %+v", c.in, got.Goals)
		}
		// The app's quick answers.
		if got := answer("No, I want to change something"); len(got.Goals) != 0 {
			t.Errorf("%q: the No button created %+v", c.in, got.Goals)
		}
		if got := answer("Yes, create goal"); (len(got.Goals) == 1) != (c.wantTitle != "") {
			t.Errorf("%q: the Yes button gave %+v", c.in, got.Goals)
		}
		yes := answer("так!👍")
		if c.wantTitle == "" {
			if len(yes.Goals) != 0 {
				t.Errorf("%q: want no goal, got %+v", c.in, yes.Goals)
			}
			continue
		}
		if len(yes.Goals) != 1 || yes.Goals[0].Title != c.wantTitle || len(yes.Goals[0].Steps) == 0 {
			t.Errorf("%q: want title %q with steps, got %+v", c.in, c.wantTitle, yes.Goals)
		}
	}
}
