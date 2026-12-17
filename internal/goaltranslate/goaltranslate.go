// Package goaltranslate puts goals written before goals were kept in English
// (#23) into English, once. Points, status and dates stay as they are.
package goaltranslate

import (
	"context"
	"log/slog"
	"strings"

	"github.com/forzenson/transformator/internal/ai"
	"github.com/forzenson/transformator/internal/db"
)

// Translator turns a goal's wording into English (ai.Claude does).
type Translator interface {
	TranslateGoal(ctx context.Context, g ai.GoalText) (ai.GoalText, error)
}

// Result counts what a run did.
type Result struct {
	Found, Translated, Written, Failed int
}

// Run translates every goal with Cyrillic in it. Without apply it only logs
// each goal before and after; with apply it also writes the translation,
// unless the goal changed since it was read. One category gets one
// translation, so goals filed together stay together.
func Run(ctx context.Context, q *db.Queries, t Translator, apply bool) (Result, error) {
	goals, err := q.ListGoalsToTranslate(ctx)
	if err != nil {
		return Result{}, err
	}
	res := Result{Found: len(goals)}
	categories := map[string]string{}
	for _, g := range goals {
		before := ai.GoalText{Title: g.Title, Description: g.Description, Category: g.Category}
		after, err := t.TranslateGoal(ctx, before)
		if err != nil {
			res.Failed++
			slog.WarnContext(ctx, "translate goal", "id", g.ID, "err", err)
			continue
		}
		// Categories are grouped ignoring case, so translate them that way.
		if c, ok := categories[strings.ToLower(g.Category)]; ok {
			after.Category = c
		} else {
			categories[strings.ToLower(g.Category)] = after.Category
		}
		res.Translated++
		written := false
		if apply {
			n, err := q.TranslateGoal(ctx, db.TranslateGoalParams{
				ID: g.ID, OwnerID: g.OwnerID,
				OldTitle: g.Title, OldDescription: g.Description, OldCategory: g.Category,
				NewTitle: after.Title, NewDescription: after.Description, NewCategory: after.Category,
			})
			if err != nil {
				return res, err
			}
			written = n == 1
			if written {
				res.Written++
			}
		}
		slog.InfoContext(ctx, "translate goal", "id", g.ID, "written", written,
			"before_title", before.Title, "after_title", after.Title,
			"before_category", before.Category, "after_category", after.Category,
			"before_description", before.Description, "after_description", after.Description)
	}
	slog.InfoContext(ctx, "translate goals done", "apply", apply, "found", res.Found,
		"translated", res.Translated, "written", res.Written, "failed", res.Failed)
	return res, nil
}
