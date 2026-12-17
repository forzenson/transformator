package httpapi_test

import (
	"crypto/rand"
	"testing"
)

func TestDeletingAChatKeepsItsGoals(t *testing.T) {
	srv := newServer(t)
	ann := signIn(t, srv.URL, "Ann "+rand.Text())
	bob := signIn(t, srv.URL, "Bob "+rand.Text())
	conv := ann.do("POST", "/api/conversations", map[string]any{}, 201)
	id := conv["id"].(string)
	g := ann.do("POST", "/api/conversations/"+id+"/messages", map[string]string{"content": "I want to read 3 books"}, 200)["created_goals"].([]any)[0].(map[string]any)
	other := ann.do("POST", "/api/conversations", map[string]any{}, 201)

	// Bob cannot delete Ann's chat.
	bob.do("DELETE", "/api/conversations/"+id, nil, 404)
	ann.do("GET", "/api/conversations/"+id+"/messages", nil, 200)

	ann.do("DELETE", "/api/conversations/"+id, nil, 204)
	ann.do("GET", "/api/conversations/"+id+"/messages", nil, 404)
	ann.do("DELETE", "/api/conversations/"+id, nil, 404)
	list := ann.do("GET", "/api/conversations", nil, 200)["conversations"].([]any)
	if len(list) != 1 || list[0].(map[string]any)["id"] != other["id"] {
		t.Fatalf("chats after deleting one: %v", list)
	}

	kept := ann.do("GET", "/api/goals/"+g["id"].(string), nil, 200)
	if kept["from_chat"] != true || kept["points"] != g["points"] || kept["status"] != "active" {
		t.Fatalf("goal after its chat was deleted: %v", kept)
	}
}
