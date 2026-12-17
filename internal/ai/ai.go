// Package ai is the seam between the chat and a language model.
//
// The chat handler sends the conversation so far and gets back the
// assistant's text plus the goals it decided to create. A real provider
// (Claude, OpenAI, Gemini…) implements Provider with tool calling: it offers
// the model the create_goal tool described by CreateGoalTool and turns each
// tool call into a GoalDraft. Until one is chosen, the Fake provider stands in
// so the whole flow works locally without an API key.
package ai

import (
	"context"
	"fmt"
	"time"
)

type Role string

const (
	RoleUser      Role = "user"
	RoleAssistant Role = "assistant"
)

type Message struct {
	Role    Role
	Content string
}

// GoalDraft is a goal the model wants to create.
type GoalDraft struct {
	Title       string
	Description string
	TargetDate  *time.Time
	// Category is a theme the model suggests (Health, Career, Learning…).
	Category string
	// Points is how hard the goal is, 10–100; the participant earns them in
	// the Rating when the goal is done.
	Points int
}

type Reply struct {
	Text  string
	Goals []GoalDraft
}

type Provider interface {
	Reply(ctx context.Context, history []Message) (Reply, error)
}

// SystemPrompt is what a real provider sends as the system message.
const SystemPrompt = `You are a friendly goal coach inside a mobile app.
Talk with the user about what they want to achieve. When a concrete goal
emerges, call create_goal once per goal: a short title, a description with
the "why" and first steps, a target_date if the user gave one, points for its difficulty, and a category
if the goal clearly belongs to a theme (Health, Career, Learning…).
Do not invent goals the user did not express. Keep replies short.`

// CreateGoalTool is the JSON schema of the create_goal tool.
var CreateGoalTool = map[string]any{
	"name":        "create_goal",
	"description": "Create a goal for the user from the conversation.",
	"input_schema": map[string]any{
		"type": "object",
		"properties": map[string]any{
			"title":       map[string]any{"type": "string", "maxLength": 200},
			"description": map[string]any{"type": "string"},
			"target_date": map[string]any{"type": "string", "format": "date"},
			"category":    map[string]any{"type": "string", "maxLength": 60},
			"points":      map[string]any{"type": "integer", "minimum": 10, "maximum": 100},
		},
		"required": []string{"title", "points"},
	},
}

// New returns the provider named by AI_PROVIDER.
func New(name string) (Provider, error) {
	switch name {
	case "fake", "":
		return Fake{}, nil
	default:
		return nil, fmt.Errorf("unknown AI_PROVIDER %q (only \"fake\" is built in yet)", name)
	}
}
