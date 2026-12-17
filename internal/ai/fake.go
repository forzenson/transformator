package ai

import (
	"context"
	"regexp"
	"strings"
)

// Fake is a rule-based stand-in for a model. It turns "I want to …",
// "goal: …", "хочу …" or "ціль: …" into a goal and otherwise asks a
// follow-up question. Good enough to build and test the UI against.
//
// It checks nothing, so its goals earn Points (0 by default): only tests set
// points, otherwise anyone could farm the Rating while it runs.
type Fake struct{ Points int }

var goalPattern = regexp.MustCompile(`(?i)(?:i want to|i'd like to|my goal is to|goal:|хочу|ціль:|мета:)\s*(.+)`)

func (f Fake) Reply(_ context.Context, req Request) (Reply, error) {
	history := req.History
	var last string
	for i := len(history) - 1; i >= 0; i-- {
		if history[i].Role == RoleUser {
			last = strings.TrimSpace(history[i].Content)
			break
		}
	}
	m := goalPattern.FindStringSubmatch(last)
	if m == nil {
		return Reply{Text: "Tell me more: what would you like to achieve? Try \"I want to run a 10k by June\"."}, nil
	}
	title := strings.TrimRight(strings.TrimSpace(m[1]), ".!")
	if len([]rune(title)) > 200 {
		title = string([]rune(title)[:200])
	}
	if title == "" {
		return Reply{Text: "What exactly would you like to do?"}, nil
	}
	return Reply{
		Text:  "Great, I added the goal \"" + title + "\". Want to break it into steps or set a date?",
		Goals: []GoalDraft{{Title: title, Description: "Created from our chat.", Points: f.Points}},
	}, nil
}
