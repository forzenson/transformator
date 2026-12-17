package goaltranslate_test

import (
	"context"
	"crypto/rand"
	"errors"
	"os"
	"strings"
	"testing"

	"github.com/forzenson/transformator/internal/ai"
	"github.com/forzenson/transformator/internal/db"
	"github.com/forzenson/transformator/internal/goaltranslate"
	"github.com/forzenson/transformator/internal/store"
)

// dictionary translates by a fixed table, and fails on "fail".
type dictionary map[string]string

// editing translates like d but first lets the owner edit one goal, as if
// they saved it while the translation ran.
type editing struct {
	dictionary
	title string
	edit  func()
}

func (e editing) TranslateGoal(ctx context.Context, g ai.GoalText) (ai.GoalText, error) {
	if g.Title == e.title {
		e.edit()
	}
	return e.dictionary.TranslateGoal(ctx, g)
}

func (d dictionary) TranslateGoal(_ context.Context, g ai.GoalText) (ai.GoalText, error) {
	if strings.Contains(g.Title, "fail") {
		return ai.GoalText{}, errors.New("declined")
	}
	tr := func(s string) string {
		if v, ok := d[s]; ok {
			return v
		}
		return s
	}
	return ai.GoalText{Title: tr(g.Title), Description: tr(g.Description), Category: tr(g.Category)}, nil
}

func TestTranslatesOnlyCyrillicGoalsAndKeepsTheRest(t *testing.T) {
	if os.Getenv("INTEGRATION") == "" {
		t.Skip("set INTEGRATION=1 and DATABASE_URL (make test-integration)")
	}
	ctx := context.Background()
	pool, err := store.Open(ctx, os.Getenv("DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	if err := store.Migrate(ctx, pool); err != nil {
		t.Fatal(err)
	}
	tag := rand.Text()
	var owner string
	if err := pool.QueryRow(ctx, `INSERT INTO users (display_name) VALUES ($1) RETURNING id`, "Ann "+tag).Scan(&owner); err != nil {
		t.Fatal(err)
	}
	add := func(title, desc, cat string, points int, status string) string {
		var id string
		if err := pool.QueryRow(ctx, `INSERT INTO goals (owner_id, title, description, category, points, status, completed_at)
			VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $6 = 'done' THEN now() END) RETURNING id`,
			owner, title, desc, cat, points, status).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	run := add("Пробежать 20 км "+tag, "Четыре пробежки "+tag, "Спорт", 40, "done")
	swim := add("Проплыть 1 км "+tag, "", "Спорт", 20, "active")
	english := add("Read 3 books "+tag, "About 900 pages", "Learning", 35, "active")
	failing := add("fail Прочитать "+tag, "", "", 10, "active")
	d := dictionary{
		"Пробежать 20 км " + tag: "Run 20 km " + tag, "Четыре пробежки " + tag: "Four runs " + tag,
		"Проплыть 1 км " + tag: "Swim 1 km " + tag, "Спорт": "Sport",
	}

	type row struct {
		title, desc, cat, status string
		points                   int
	}
	get := func(id string) row {
		var r row
		if err := pool.QueryRow(ctx, `SELECT title, description, category, status, points FROM goals WHERE id = $1`, id).
			Scan(&r.title, &r.desc, &r.cat, &r.status, &r.points); err != nil {
			t.Fatal(err)
		}
		return r
	}

	// Run covers the whole database (it is a one-off); this test's rows carry
	// a random tag and are checked one by one.
	// A dry run writes nothing.
	if _, err := goaltranslate.Run(ctx, db.New(pool), d, false); err != nil {
		t.Fatal(err)
	}
	if got := get(run); got.title != "Пробежать 20 км "+tag {
		t.Fatalf("a dry run wrote: %+v", got)
	}

	// The same category in another case, which a model might translate
	// differently, ends up as one category.
	jump := add("Прыгать "+tag, "", "спорт", 5, "active")
	d["Прыгать "+tag] = "Jump " + tag
	d["спорт"] = "Sports"
	edited := add("Отжаться 50 раз "+tag, "", "Спорт", 15, "active")
	e := editing{dictionary: d, title: "Отжаться 50 раз " + tag, edit: func() {
		if _, err := pool.Exec(ctx, `UPDATE goals SET title = $2 WHERE id = $1`, edited, "Do 60 push-ups "+tag); err != nil {
			t.Error(err)
		}
	}}
	res, err := goaltranslate.Run(ctx, db.New(pool), e, true)
	if err != nil {
		t.Fatal(err)
	}
	if res.Failed < 1 || res.Written < 2 {
		t.Fatalf("result: %+v", res)
	}
	if got := get(run); got != (row{"Run 20 km " + tag, "Four runs " + tag, "Sport", "done", 40}) {
		t.Fatalf("translated goal: %+v", got)
	}
	if got := get(swim); got != (row{"Swim 1 km " + tag, "", "Sport", "active", 20}) {
		t.Fatalf("translated goal: %+v", got)
	}
	if got := get(jump); got.cat != "Sport" {
		t.Fatalf("one category became two: %+v", got)
	}
	if got := get(english); got.title != "Read 3 books "+tag || got.points != 35 {
		t.Fatalf("an English goal changed: %+v", got)
	}
	if got := get(edited); got.title != "Do 60 push-ups "+tag || got.cat != "Спорт" {
		t.Fatalf("a goal edited during the run was overwritten: %+v", got)
	}
	if got := get(failing); got.title != "fail Прочитать "+tag {
		t.Fatalf("a failed translation wrote: %+v", got)
	}
	if _, err := pool.Exec(ctx, `DELETE FROM users WHERE id = $1`, owner); err != nil {
		t.Fatal(err)
	}
}
