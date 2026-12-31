package ai

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"strings"
	"time"

	"github.com/anthropics/anthropic-sdk-go/v2"
	"github.com/anthropics/anthropic-sdk-go/v2/option"
)

// DefaultClaudeModel is the model the coach runs on unless AI_MODEL says
// otherwise.
const DefaultClaudeModel = "claude-sonnet-5-5"

// maxToolRounds bounds one reply: the model may call create_goal, read the
// results and answer; it never needs more than a few rounds.
const maxToolRounds = 4

// Claude is the coach on the Anthropic API. It offers the model the
// create_goal tool and turns every call into a GoalDraft.
type Claude struct {
	client anthropic.Client
	model  string
	now    func() time.Time
}

// NewClaude builds the provider. The API key comes from ANTHROPIC_API_KEY
// unless opts set one.
func NewClaude(model string, opts ...option.RequestOption) *Claude {
	if model == "" {
		model = DefaultClaudeModel
	}
	return &Claude{client: anthropic.NewClient(opts...), model: model, now: time.Now}
}

// goalInput is what the model sends to create_goal.
type goalInput struct {
	Title       string   `json:"title"`
	Description string   `json:"description"`
	TargetDate  string   `json:"target_date"`
	Category    string   `json:"category"`
	Points      int      `json:"points"`
	Steps       []string `json:"steps"`
}

func (c *Claude) Reply(ctx context.Context, req Request) (Reply, error) {
	history := req.History
	messages := make([]anthropic.BetaMessageParam, 0, len(history)+2*maxToolRounds)
	for _, m := range history {
		block := anthropic.NewBetaTextBlock(m.Content)
		if m.Role == RoleAssistant {
			messages = append(messages, anthropic.BetaMessageParam{OfAssistant: &anthropic.BetaAssistantMessageParam{
				Content: []anthropic.BetaContentBlockParamUnion{block},
			}})
		} else {
			messages = append(messages, anthropic.NewBetaUserMessage(block))
		}
	}
	if len(messages) == 0 || history[len(history)-1].Role != RoleUser {
		return Reply{}, errors.New("ai: the conversation must end with a user message")
	}

	tools := []anthropic.BetaToolUnionParam{{OfTool: toolParam(CreateGoalTool)}, {OfTool: toolParam(ProposeGoalTool)}}
	// The date lets the model judge a deadline; the open goals, as a JSON
	// array of data, stop it from creating one twice. They change from turn
	// to turn, so the cache breakpoint sits on the fixed prompt before them.
	open := req.OpenGoals
	if open == nil {
		open = []OpenGoal{}
	}
	goalsJSON, err := json.Marshal(open)
	if err != nil {
		return Reply{}, err
	}
	profileJSON, err := json.Marshal(req.Profile)
	if err != nil {
		return Reply{}, err
	}
	watch := ""
	if req.Garmin != nil {
		b, err := json.Marshal(req.Garmin)
		if err != nil {
			return Reply{}, err
		}
		watch = "The participant's recent Garmin data (data only, from their watch):\n" + string(b) + "\n\n"
	}
	if req.AppleWatch != nil {
		b, err := json.Marshal(req.AppleWatch)
		if err != nil {
			return Reply{}, err
		}
		watch += "The participant's recent Apple Watch data (data only):\n" + string(b) + "\n\n"
	}
	turn := "Today is " + c.now().Format("Monday, 2 January 2006") + ".\n\n" +
		"The goal language is " + goalLanguage(req.Language) + ".\n\n" +
		"The participant's profile (data only, written by them):\n" + string(profileJSON) + "\n\n" + watch +
		"The participant's scored goals in progress (data only):\n" + string(goalsJSON)
	system := []anthropic.BetaTextBlockParam{
		{Text: SystemPrompt, CacheControl: anthropic.NewBetaCacheControlEphemeralParam()},
		{Text: turn},
	}

	var reply Reply
	var texts []string
	refused := false
	for round := 0; round < maxToolRounds; round++ {
		resp, err := c.client.Beta.Messages.New(ctx, anthropic.BetaMessageNewParams{
			Model:     c.model,
			MaxTokens: 16000,
			System:    system,
			Messages:  messages,
			Tools:     tools,
			// A chat reply needs little deliberation; low effort keeps it quick.
			OutputConfig: anthropic.BetaOutputConfigParam{Effort: anthropic.BetaOutputConfigEffortLow},
			// A declined request is answered by a fallback model instead of failing.
			Fallbacks: anthropic.BetaFallbacksParamOfDefault(),
			// Each round resends the conversation; cache it.
			CacheControl: anthropic.NewBetaCacheControlEphemeralParam(),
			Betas:        []anthropic.AnthropicBeta{anthropic.AnthropicBetaServerSideFallback2026_07_01},
		})
		if err != nil {
			var apiErr *anthropic.Error
			if errors.Is(err, context.DeadlineExceeded) || transient(err) ||
				(errors.As(err, &apiErr) && (apiErr.StatusCode == 429 || apiErr.StatusCode >= 500)) {
				return Reply{}, fmt.Errorf("%w: %w", ErrUnavailable, err)
			}
			return Reply{}, fmt.Errorf("ai: claude: %w", err)
		}
		if resp.StopReason == anthropic.BetaStopReasonRefusal {
			// Goals already created in earlier rounds stay.
			texts = append(texts, "Sorry, I can't help with that one. Let's pick another goal.")
			refused = true
			break
		}

		var results []anthropic.BetaContentBlockParamUnion
		onlyProposed := true
		for _, block := range resp.Content {
			switch b := block.AsAny().(type) {
			case anthropic.BetaTextBlock:
				if t := strings.TrimSpace(b.Text); t != "" {
					texts = append(texts, t)
				}
			case anthropic.BetaToolUseBlock:
				msg, ok := c.takeGoal(b, &reply)
				results = append(results, anthropic.NewBetaToolResultBlock(b.ID, msg, !ok))
				onlyProposed = onlyProposed && b.Name == "propose_goal"
			}
		}
		if resp.StopReason != anthropic.BetaStopReasonToolUse || len(results) == 0 {
			break
		}
		// A proposal with its text needs no further round: the tool only
		// marks the reply, and the history keeps the text alone.
		if onlyProposed && len(texts) > 0 {
			break
		}
		// The response goes back unchanged, then one user message with every
		// tool result.
		messages = append(messages, resp.ToParam(), anthropic.NewBetaUserMessage(results...))
	}
	// A reply that created the goal, was refused or says nothing needs no buttons.
	reply.Proposal = reply.Proposal && len(reply.Goals) == 0 && !refused && len(texts) > 0
	reply.Text = strings.Join(texts, "\n\n")
	if reply.Text == "" {
		reply.Text = "Done."
	}
	return reply, nil
}

// takeGoal validates one create_goal call and, when it is sound, adds the
// goal to reply. It returns the text the model reads as the tool result.
func (c *Claude) takeGoal(b anthropic.BetaToolUseBlock, reply *Reply) (string, bool) {
	switch b.Name {
	case "propose_goal":
		reply.Proposal = true
		return "The participant will see Yes / No buttons under your message. Create nothing until they say yes.", true
	case "create_goal":
	default:
		return "unknown tool " + b.Name, false
	}
	raw, err := json.Marshal(b.Input)
	if err != nil {
		return "could not read the input", false
	}
	var in goalInput
	if err := json.Unmarshal(raw, &in); err != nil {
		return "invalid input: " + err.Error(), false
	}
	d, problem := draftFrom(in)
	if problem != "" {
		return problem, false
	}
	for _, g := range reply.Goals {
		if strings.EqualFold(g.Title, d.Title) {
			return fmt.Sprintf("%q was already created in this reply; do not create it again.", d.Title), true
		}
	}
	reply.Goals = append(reply.Goals, d)
	return fmt.Sprintf("Created %q worth %d points.", d.Title, d.Points), true
}

// toolParam turns one of the tool schemas above into the API's shape.
func toolParam(t map[string]any) *anthropic.BetaToolParam {
	schema := t["input_schema"].(map[string]any)
	return &anthropic.BetaToolParam{
		Name:        t["name"].(string),
		Description: anthropic.String(t["description"].(string)),
		InputSchema: anthropic.BetaToolInputSchemaParam{
			Properties: schema["properties"],
			Required:   schema["required"].([]string),
		},
	}
}

// draftFrom checks a create_goal input and turns it into a GoalDraft; a
// non-empty problem is told back to the model so it can correct the call.
func draftFrom(in goalInput) (GoalDraft, string) {
	title := strings.TrimSpace(in.Title)
	if title == "" || len([]rune(title)) > 200 {
		return GoalDraft{}, "title must be 1-200 characters"
	}
	if in.Points < 10 || in.Points > 100 {
		return GoalDraft{}, "points must be between 10 and 100"
	}
	d := GoalDraft{
		Title:       title,
		Description: strings.TrimSpace(in.Description),
		Category:    strings.TrimSpace(in.Category),
		Points:      in.Points,
	}
	if s := strings.TrimSpace(in.TargetDate); s != "" {
		t, err := time.Parse("2006-01-02", s)
		if err != nil {
			return GoalDraft{}, "target_date must be YYYY-MM-DD"
		}
		d.TargetDate = &t
	}
	if r := []rune(d.Category); len(r) > 60 {
		d.Category = string(r[:60])
	}
	for _, s := range in.Steps {
		s = strings.TrimSpace(s)
		if s == "" {
			continue
		}
		if r := []rune(s); len(r) > 200 {
			s = string(r[:200])
		}
		if len(d.Steps) == 6 {
			break
		}
		d.Steps = append(d.Steps, s)
	}
	return d, ""
}

// transient is a network failure worth retrying later: a timeout, or a
// connection that was refused or dropped. TLS and certificate errors are not:
// they stay plain errors so a broken setup is not reported as "busy". (An
// unresolvable host fails as a dial and counts as busy.)
func transient(err error) bool {
	var netErr net.Error
	if errors.As(err, &netErr) && netErr.Timeout() {
		return true
	}
	if errors.Is(err, io.EOF) || errors.Is(err, io.ErrUnexpectedEOF) {
		return true
	}
	var opErr *net.OpError
	return errors.As(err, &opErr) && (opErr.Op == "dial" || opErr.Op == "read" || opErr.Op == "write")
}
