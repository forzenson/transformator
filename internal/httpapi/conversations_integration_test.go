package httpapi_test

import (
	"context"
	"crypto/rand"
	"os"
	"testing"
	"time"

	"github.com/forzenson/transformator/internal/db"
	"github.com/forzenson/transformator/internal/httpapi"
	"github.com/forzenson/transformator/internal/store"
)

func TestDeletingAChatKeepsItsGoals(t *testing.T) {
	srv := newServer(t)
	ann := signIn(t, srv.URL, "Ann "+rand.Text())
	bob := signIn(t, srv.URL, "Bob "+rand.Text())
	conv := ann.do("POST", "/api/conversations", map[string]any{}, 201)
	id := conv["id"].(string)
	g := chatGoalIn(t, ann, id, "I want to read 3 books")
	other := ann.do("POST", "/api/conversations", map[string]any{}, 201)

	// Bob cannot delete Ann's chat.
	bob.do("DELETE", "/api/conversations/"+id, nil, 404)
	ann.do("GET", "/api/conversations/"+id+"/messages", nil, 200)

	ann.do("DELETE", "/api/conversations/"+id, nil, 204)
	ann.do("GET", "/api/conversations/"+id+"/messages", nil, 404)
	ann.do("DELETE", "/api/conversations/"+id, nil, 404)
	ann.do("DELETE", "/api/conversations/"+id+"/forever", nil, 204)
	list := ann.do("GET", "/api/conversations", nil, 200)["conversations"].([]any)
	if len(list) != 1 || list[0].(map[string]any)["id"] != other["id"] {
		t.Fatalf("chats after deleting one: %v", list)
	}

	kept := ann.do("GET", "/api/goals/"+g["id"].(string), nil, 200)
	if kept["from_chat"] != true || kept["points"] != g["points"] || kept["status"] != "active" {
		t.Fatalf("goal after its chat was deleted: %v", kept)
	}
}

func TestRecentlyDeletedChats(t *testing.T) {
	srv := newServer(t)
	ann := signIn(t, srv.URL, "Ann "+rand.Text())
	bob := signIn(t, srv.URL, "Bob "+rand.Text())
	id := ann.do("POST", "/api/conversations", map[string]any{}, 201)["id"].(string)
	path := "/api/conversations/" + id
	ann.do("POST", path+"/messages", map[string]string{"content": "hello"}, 200)

	ann.do("DELETE", path, nil, 204)
	// Gone from the list, takes no messages, waits in Recently deleted.
	if n := len(ann.do("GET", "/api/conversations", nil, 200)["conversations"].([]any)); n != 0 {
		t.Fatalf("chats after delete: %d", n)
	}
	ann.do("POST", path+"/messages", map[string]string{"content": "still there?"}, 404)
	deleted := ann.do("GET", "/api/conversations/deleted", nil, 200)["conversations"].([]any)
	if len(deleted) != 1 || deleted[0].(map[string]any)["id"] != id || deleted[0].(map[string]any)["deleted_at"] == nil {
		t.Fatalf("recently deleted: %v", deleted)
	}

	// Bob sees none of it and can neither restore nor delete it.
	if n := len(bob.do("GET", "/api/conversations/deleted", nil, 200)["conversations"].([]any)); n != 0 {
		t.Fatalf("bob sees %d of ann's deleted chats", n)
	}
	bob.do("POST", path+"/restore", nil, 404)
	bob.do("DELETE", path+"/forever", nil, 404)

	// A chat in use cannot be deleted forever; a restored one is back whole.
	restored := ann.do("POST", path+"/restore", nil, 200)
	if restored["id"] != id || restored["deleted_at"] != nil {
		t.Fatalf("restored: %v", restored)
	}
	ann.do("POST", path+"/restore", nil, 404)
	ann.do("DELETE", path+"/forever", nil, 404)
	if n := len(ann.do("GET", path+"/messages", nil, 200)["messages"].([]any)); n != 2 {
		t.Fatalf("messages after restore: %d", n)
	}

	ann.do("DELETE", path, nil, 204)
	ann.do("DELETE", path+"/forever", nil, 204)
	ann.do("POST", path+"/restore", nil, 404)
	if n := len(ann.do("GET", "/api/conversations/deleted", nil, 200)["conversations"].([]any)); n != 0 {
		t.Fatalf("recently deleted after delete forever: %d", n)
	}
}

func TestDeletedChatsArePurgedAfter30Days(t *testing.T) {
	srv := newServer(t)
	ann := signIn(t, srv.URL, "Ann "+rand.Text())
	old := ann.do("POST", "/api/conversations", map[string]any{}, 201)["id"].(string)
	recent := ann.do("POST", "/api/conversations", map[string]any{}, 201)["id"].(string)
	g := chatGoalIn(t, ann, old, "I want to read 3 books")
	ann.do("DELETE", "/api/conversations/"+old, nil, 204)
	ann.do("DELETE", "/api/conversations/"+recent, nil, 204)

	ctx := context.Background()
	pool, err := store.Open(ctx, os.Getenv("DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	if _, err := pool.Exec(ctx, "UPDATE conversations SET deleted_at = now() - interval '30 days 1 minute' WHERE id = $1", old); err != nil {
		t.Fatal(err)
	}
	// Past 30 days it can no longer be restored, even before the purge runs.
	ann.do("POST", "/api/conversations/"+old+"/restore", nil, 404)

	pctx, cancel := context.WithCancel(ctx)
	done := make(chan struct{})
	go func() { httpapi.PurgeDeletedConversations(pctx, db.New(pool)); close(done) }()
	deadline := time.Now().Add(5 * time.Second)
	for {
		var n int
		if err := pool.QueryRow(ctx, "SELECT count(*) FROM conversations WHERE id = $1", old).Scan(&n); err != nil {
			t.Fatal(err)
		}
		if n == 0 {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("the old chat was not purged")
		}
		time.Sleep(50 * time.Millisecond)
	}
	cancel()
	<-done

	deleted := ann.do("GET", "/api/conversations/deleted", nil, 200)["conversations"].([]any)
	if len(deleted) != 1 || deleted[0].(map[string]any)["id"] != recent {
		t.Fatalf("recently deleted after the purge: %v", deleted)
	}
	if kept := ann.do("GET", "/api/goals/"+g["id"].(string), nil, 200); kept["from_chat"] != true {
		t.Fatalf("goal after its chat was purged: %v", kept)
	}
}
