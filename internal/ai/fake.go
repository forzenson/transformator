package ai

import (
	"context"
	"fmt"
	"regexp"
	"strings"
)

// Fake is a rule-based stand-in for a model. Like the real coach it asks
// before it creates a goal: "I want to …", "goal: …", "хочу …" or "ціль: …"
// gets a proposal; a yes ("yes", "ok", "да", "так") to that proposal creates
// the goal, a no drops it; anything else gets a follow-up question. Good
// enough to build and test the UI against.
//
// It checks nothing, so its goals earn Points (0 by default): only tests set
// points, otherwise anyone could farm the Rating while it runs.
type Fake struct{ Points int }

var (
	goalPattern = regexp.MustCompile(`(?i)(?:i want to|i'd like to|my goal is to|goal:|хочу|ціль:|мета:)\s*(.+)`)
	yesPattern  = regexp.MustCompile(`(?i)^\s*(?:yes|yeah|yep|ok|okay|sure|да|так|ага)(?:$|[^\p{L}])`)
	noPattern   = regexp.MustCompile(`(?i)^\s*(?:no|nope|нет|не|ні)(?:$|[^\p{L}])`)
)

// proposal starts every proposal the Fake makes; a yes or no answers it.
const proposal = "Shall I create the goal "

// fakeSteps are the steps every Fake goal gets.
var fakeSteps = []string{"Pick the days you will work on it.", "Do the first session.", "Check your progress after a week."}

func (f Fake) Reply(_ context.Context, req Request) (Reply, error) {
	h := req.History
	last := ""
	if n := len(h); n > 0 && h[n-1].Role == RoleUser {
		last = strings.TrimSpace(h[n-1].Content)
	}
	// An answer to the proposal just before it.
	if n := len(h); n >= 3 && h[n-2].Role == RoleAssistant && strings.HasPrefix(h[n-2].Content, proposal) {
		if title := goalTitle(h[n-3].Content); title != "" {
			switch {
			case yesPattern.MatchString(last):
				return Reply{
					Text:  "Done: \"" + title + "\" is in your goals.",
					Goals: []GoalDraft{{Title: title, Description: "Created from our chat.", Points: f.Points, Steps: fakeSteps}},
				}, nil
			case noPattern.MatchString(last):
				return Reply{Text: "OK, I won't create it. What would you like instead?"}, nil
			}
		}
	}
	if !goalPattern.MatchString(last) {
		return Reply{Text: "Tell me more: what would you like to achieve? Try \"I want to run a 10k by June\"."}, nil
	}
	title := goalTitle(last)
	if title == "" {
		return Reply{Text: "What exactly would you like to do?"}, nil
	}
	steps := ""
	for i, s := range fakeSteps {
		steps += fmt.Sprintf("\n%d. %s", i+1, s)
	}
	return Reply{Text: proposal + "**" + title + "** with these steps:" + steps + "\n\nYes or no?", Proposal: true}, nil
}

// goalTitle is the goal a message expresses, or "".
func goalTitle(msg string) string {
	m := goalPattern.FindStringSubmatch(strings.TrimSpace(msg))
	if m == nil {
		return ""
	}
	title := strings.TrimRight(strings.TrimSpace(m[1]), ".!")
	if r := []rune(title); len(r) > 200 {
		title = string(r[:200])
	}
	return title
}
