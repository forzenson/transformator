package ai

import (
	"context"
	"strings"
	"testing"
)

func TestTranslateGoal(t *testing.T) {
	c, got := fakeAnthropic(t, message("end_turn",
		`{"type":"text","text":"`+"```json\\n"+`{\"title\":\"Run 20 km a week\",\"description\":\"Four runs of 5 km\",\"category\":\"Sport\"}`+"\\n```"+`"}`))
	out, err := c.TranslateGoal(context.Background(), GoalText{Title: "Пробежать 20 км", Description: "Четыре пробежки", Category: "Спорт"})
	if err != nil {
		t.Fatal(err)
	}
	if out != (GoalText{Title: "Run 20 km a week", Description: "Four runs of 5 km", Category: "Sport"}) {
		t.Fatalf("translation: %+v", out)
	}
	msgs := (*got)[0]["messages"].([]any)
	if !strings.Contains(msgs[0].(map[string]any)["content"].([]any)[0].(map[string]any)["text"].(string), "Пробежать 20 км") {
		t.Fatalf("the goal was not sent: %v", msgs)
	}
}

func TestParseGoalTextRefusesALossyAnswer(t *testing.T) {
	orig := GoalText{Title: "Пробежать", Description: "Описание", Category: "Спорт"}
	for _, s := range []string{
		`not json`,
		`{"title":"","description":"x","category":"Sport"}`,
		`{"title":"Run","description":"","category":"Sport"}`,
		`{"title":"Run","description":"x","category":""}`,
		`{"title":"` + strings.Repeat("a", 201) + `","description":"x","category":"Sport"}`,
	} {
		if _, err := parseGoalText(s, orig); err == nil {
			t.Errorf("accepted %s", s)
		}
	}
}
