package httpapi

import (
	"net/http"
	"strings"

	"github.com/forzenson/transformator/internal/ai"
	"github.com/forzenson/transformator/internal/db"
)

func (s *Server) listConversations(w http.ResponseWriter, r *http.Request, u db.User) {
	cs, err := s.q.ListConversations(r.Context(), u.ID)
	if err != nil {
		internalError(w, r, err)
		return
	}
	out := make([]Conversation, 0, len(cs))
	for _, c := range cs {
		out = append(out, toConversation(c))
	}
	writeJSON(w, http.StatusOK, map[string]any{"conversations": out})
}

func (s *Server) createConversation(w http.ResponseWriter, r *http.Request, u db.User) {
	c, err := s.q.CreateConversation(r.Context(), db.CreateConversationParams{OwnerID: u.ID})
	if err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, toConversation(c))
}

func (s *Server) conversation(w http.ResponseWriter, r *http.Request, u db.User) (db.Conversation, bool) {
	id, ok := pathID(w, r)
	if !ok {
		return db.Conversation{}, false
	}
	c, err := s.q.GetConversation(r.Context(), db.GetConversationParams{ID: id, OwnerID: u.ID})
	if isNotFound(err) {
		writeError(w, http.StatusNotFound, "not_found", "no such conversation")
		return c, false
	}
	if err != nil {
		internalError(w, r, err)
		return c, false
	}
	return c, true
}

func (s *Server) listMessages(w http.ResponseWriter, r *http.Request, u db.User) {
	c, ok := s.conversation(w, r, u)
	if !ok {
		return
	}
	ms, err := s.q.ListMessages(r.Context(), c.ID)
	if err != nil {
		internalError(w, r, err)
		return
	}
	out := make([]Message, 0, len(ms))
	for _, m := range ms {
		out = append(out, toMessage(m))
	}
	writeJSON(w, http.StatusOK, map[string]any{"messages": out})
}

// postMessage stores the user's message, asks the model for a reply and
// creates the goals it proposed with the category and points it chose.
func (s *Server) postMessage(w http.ResponseWriter, r *http.Request, u db.User) {
	c, ok := s.conversation(w, r, u)
	if !ok {
		return
	}
	var in struct {
		Content string `json:"content"`
	}
	if !decode(w, r, &in) {
		return
	}
	content := strings.TrimSpace(in.Content)
	if content == "" || len(content) > 4000 {
		writeError(w, http.StatusBadRequest, "invalid", "content must be 1–4000 characters")
		return
	}
	ctx := r.Context()
	userMsg, err := s.q.CreateMessage(ctx, db.CreateMessageParams{ConversationID: c.ID, Role: "user", Content: content})
	if err != nil {
		internalError(w, r, err)
		return
	}
	title := []rune(content)
	if len(title) > 60 {
		title = append(title[:60], '…')
	}
	if err := s.q.SetConversationTitleIfEmpty(ctx, db.SetConversationTitleIfEmptyParams{ID: c.ID, Title: string(title)}); err != nil {
		internalError(w, r, err)
		return
	}

	ms, err := s.q.ListMessages(ctx, c.ID)
	if err != nil {
		internalError(w, r, err)
		return
	}
	history := make([]ai.Message, 0, len(ms))
	for _, m := range ms {
		history = append(history, ai.Message{Role: ai.Role(m.Role), Content: m.Content})
	}
	reply, err := s.ai.Reply(ctx, history)
	if err != nil {
		internalError(w, r, err)
		return
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		internalError(w, r, err)
		return
	}
	defer tx.Rollback(ctx)
	q := s.q.WithTx(tx)
	assistantMsg, err := q.CreateMessage(ctx, db.CreateMessageParams{ConversationID: c.ID, Role: "assistant", Content: reply.Text})
	if err != nil {
		internalError(w, r, err)
		return
	}
	created := make([]Goal, 0, len(reply.Goals))
	for _, d := range reply.Goals {
		category := d.Category
		if rs := []rune(category); len(rs) > 60 {
			category = string(rs[:60])
		}
		category, _ = cleanCategory(category)
		g, err := q.CreateGoal(ctx, db.CreateGoalParams{
			OwnerID: u.ID, Category: category, Points: clampPoints(d.Points), Title: d.Title, Description: d.Description,
			TargetDate: d.TargetDate, SourceMessageID: &userMsg.ID,
		})
		if err != nil {
			internalError(w, r, err)
			return
		}
		created = append(created, toGoal(g))
	}
	if err := tx.Commit(ctx); err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"messages":      []Message{toMessage(userMsg), toMessage(assistantMsg)},
		"created_goals": created,
	})
}

// clampPoints keeps the model's points inside what the database accepts.
// clampPoints keeps the contract's 10-100; anything below 10 scores nothing.
func clampPoints(p int) int32 {
	if p < 10 {
		return 0
	}
	return int32(min(p, 100))
}
