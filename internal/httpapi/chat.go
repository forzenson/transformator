package httpapi

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"time"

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

// deleteConversation moves one of the user's chats to Recently deleted, where
// it can be restored for 30 days.
func (s *Server) deleteConversation(w http.ResponseWriter, r *http.Request, u db.User) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	n, err := s.q.TrashConversation(r.Context(), db.TrashConversationParams{ID: id, OwnerID: u.ID})
	if err != nil {
		internalError(w, r, err)
		return
	}
	if n == 0 {
		writeError(w, http.StatusNotFound, "not_found", "no such conversation")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) listDeletedConversations(w http.ResponseWriter, r *http.Request, u db.User) {
	cs, err := s.q.ListDeletedConversations(r.Context(), u.ID)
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

// restoreConversation brings a chat back from Recently deleted.
func (s *Server) restoreConversation(w http.ResponseWriter, r *http.Request, u db.User) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	c, err := s.q.RestoreConversation(r.Context(), db.RestoreConversationParams{ID: id, OwnerID: u.ID})
	if isNotFound(err) {
		writeError(w, http.StatusNotFound, "not_found", "no such chat in Recently deleted")
		return
	}
	if err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, toConversation(c))
}

// deleteConversationForever deletes a chat in Recently deleted with its
// messages. The goals the coach created in it stay, still marked as from the chat.
func (s *Server) deleteConversationForever(w http.ResponseWriter, r *http.Request, u db.User) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	n, err := s.q.DeleteConversationForever(r.Context(), db.DeleteConversationForeverParams{ID: id, OwnerID: u.ID})
	if err != nil {
		internalError(w, r, err)
		return
	}
	if n == 0 {
		writeError(w, http.StatusNotFound, "not_found", "no such chat in Recently deleted")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// PurgeDeletedConversations deletes, every hour until ctx ends, the chats
// that have been in Recently deleted for 30 days.
func PurgeDeletedConversations(ctx context.Context, q *db.Queries) {
	for {
		if n, err := q.PurgeDeletedConversations(ctx); err != nil {
			if ctx.Err() == nil {
				slog.Error("purge deleted chats", "err", err)
			}
		} else if n > 0 {
			slog.Info("purged deleted chats", "count", n)
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(time.Hour):
		}
	}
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
		// Visibility of the goals this message creates; the user's usual one without it.
		Visibility *string `json:"visibility"`
	}
	if !decode(w, r, &in) || !validVisibility(w, in.Visibility) {
		return
	}
	content := strings.TrimSpace(in.Content)
	if content == "" || len([]rune(content)) > 4000 {
		writeError(w, http.StatusBadRequest, "invalid", "content must be 1–4000 characters")
		return
	}
	ctx := r.Context()
	userMsg, err := s.q.CreateMessage(ctx, db.CreateMessageParams{ConversationID: c.ID, Role: "user", Content: content, Proposal: false})
	if err != nil {
		internalError(w, r, err)
		return
	}

	// Until the reply is stored, a failure forgets the message too, so
	// resending it leaves no copy without an answer.
	answered := false
	defer func() {
		if answered {
			return
		}
		if err := s.q.DeleteMessage(context.WithoutCancel(ctx), db.DeleteMessageParams{ID: userMsg.ID, ConversationID: c.ID}); err != nil {
			slog.Error("delete unanswered message", "err", err)
		}
	}()

	ms, err := s.q.ListMessages(ctx, c.ID)
	if err != nil {
		internalError(w, r, err)
		return
	}
	req, err := s.coachRequest(ctx, u, ms)
	if err != nil {
		internalError(w, r, err)
		return
	}
	req.Language = appLanguage(r)
	// Answer in time even when the provider is slow; the user can resend.
	aiCtx, cancel := context.WithTimeout(ctx, 90*time.Second)
	reply, err := s.ai.Reply(aiCtx, req)
	cancel()
	if errors.Is(err, context.Canceled) {
		slog.Debug("client left during the reply", "err", err)
		return
	}
	if errors.Is(err, ai.ErrUnavailable) {
		slog.Warn("ai unavailable", "err", err)
		writeError(w, http.StatusServiceUnavailable, "unavailable", "The coach is busy right now. Try again in a minute.")
		return
	}
	if err != nil {
		internalError(w, r, err)
		return
	}

	// The reply is paid for: store it even if the client has gone.
	ctx = context.WithoutCancel(ctx)
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		internalError(w, r, err)
		return
	}
	defer tx.Rollback(ctx)
	q := s.q.WithTx(tx)
	// The first answered message titles the conversation.
	title := []rune(content)
	if len(title) > 60 {
		title = append(title[:60], '…')
	}
	if err := q.SetConversationTitleIfEmpty(ctx, db.SetConversationTitleIfEmptyParams{ID: c.ID, Title: string(title)}); err != nil {
		internalError(w, r, err)
		return
	}
	assistantMsg, err := q.CreateMessage(ctx, db.CreateMessageParams{
		ConversationID: c.ID, Role: "assistant", Content: reply.Text, Proposal: reply.Proposal && len(reply.Goals) == 0,
	})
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
			TargetDate: d.TargetDate, SourceMessageID: &userMsg.ID, Steps: coachSteps(d.Steps), Visibility: in.Visibility,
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
	answered = true
	writeJSON(w, http.StatusOK, map[string]any{
		"messages":      []Message{toMessage(userMsg), toMessage(assistantMsg)},
		"created_goals": created,
	})
}

// clampPoints keeps the contract's 10-100; anything below 10 scores nothing.
func clampPoints(p int) int32 {
	if p < 10 {
		return 0
	}
	return int32(min(p, 100))
}

// appLanguage is the language the app is used in: the web app sends it as
// Accept-Language. English for any the app does not speak.
func appLanguage(r *http.Request) string {
	first, _, _ := strings.Cut(r.Header.Get("Accept-Language"), ",")
	first, _, _ = strings.Cut(first, ";")
	lang, _, _ := strings.Cut(strings.ToLower(strings.TrimSpace(first)), "-")
	switch lang {
	case "ru", "uk":
		return lang
	}
	return "en"
}

// coachRequest is the conversation plus the user's goals in progress, so
// the coach never creates one twice, in this conversation or another.
func (s *Server) coachRequest(ctx context.Context, u db.User, ms []db.Message) (ai.Request, error) {
	open, err := s.q.ListOpenGoals(ctx, u.ID)
	if err != nil {
		return ai.Request{}, err
	}
	req := ai.Request{History: make([]ai.Message, 0, len(ms)), Profile: coachProfile(u), Garmin: s.coachGarmin(ctx, u), AppleWatch: s.coachApple(ctx, u)}
	for _, m := range ms {
		req.History = append(req.History, ai.Message{Role: ai.Role(m.Role), Content: m.Content})
	}
	for _, g := range open {
		o := ai.OpenGoal{Title: g.Title, Points: int(g.Points), Expired: g.Expired}
		if g.TargetDate != nil {
			o.TargetDate = g.TargetDate.Format(dateLayout)
		}
		req.OpenGoals = append(req.OpenGoals, o)
	}
	return req, nil
}

// coachProfile is what the participant filled in, for the coach.
func coachProfile(u db.User) ai.Profile {
	p := ai.Profile{Name: u.DisplayName, Gender: u.Sex, Country: u.Country, City: u.City, About: u.About}
	if u.Age != nil {
		p.Age = int(*u.Age)
	}
	if u.HeightCm != nil {
		p.HeightCM = int(*u.HeightCm)
	}
	if u.WeightKg != nil {
		p.WeightKG = int(*u.WeightKg)
	}
	return p
}
