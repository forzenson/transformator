package httpapi_test

import (
	"bytes"
	"crypto/rand"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"strings"
	"testing"
)

// submitProof posts the proof form for a goal and decodes the answer.
func submitProof(t *testing.T, c client, id, text string, photo []byte, wantStatus int) map[string]any {
	t.Helper()
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	if text != "\x00" {
		_ = mw.WriteField("text", text)
	}
	if photo != nil {
		fw, _ := mw.CreateFormFile("photo", "proof.png")
		_, _ = fw.Write(photo)
	}
	_ = mw.Close()
	req, _ := http.NewRequest("POST", c.base+"/api/goals/"+id+"/complete", &body)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	req.Header.Set("Authorization", "Bearer "+c.token)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	out := map[string]any{}
	_ = json.NewDecoder(res.Body).Decode(&out)
	if res.StatusCode != wantStatus {
		t.Fatalf("complete %s: status %d, want %d: %v", id, res.StatusCode, wantStatus, out)
	}
	return out
}

// complete marks a goal done with a short proof.
func complete(t *testing.T, c client, id string) map[string]any {
	t.Helper()
	return submitProof(t, c, id, "Did it, see my watch", nil, 200)
}

func photoOf(t *testing.T, c client, goalID string) (int, []byte) {
	t.Helper()
	return photoBy(t, c, goalID, "")
}

// photoBy gets the proof photo of one of the two people of a shared goal.
func photoBy(t *testing.T, c client, goalID, by string) (int, []byte) {
	t.Helper()
	req, _ := http.NewRequest("GET", c.base+"/api/goals/"+goalID+"/proof/photo?by="+by, nil)
	req.Header.Set("Authorization", "Bearer "+c.token)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	b, _ := io.ReadAll(res.Body)
	return res.StatusCode, b
}

func TestStatusesMoveOneWayAndDoneNeedsProof(t *testing.T) {
	srv := newServer(t)
	ann := signIn(t, srv.URL, "Ann "+rand.Text())
	bob := signIn(t, srv.URL, "Bob "+rand.Text())
	annID := ann.do("GET", "/api/me", nil, 200)["id"].(string)
	g := chatGoal(t, ann, "I want to run 10 km")
	id := g["id"].(string)

	// No proof, no done; status never changes through PATCH.
	submitProof(t, ann, id, "   ", nil, 400)
	submitProof(t, ann, id, "\x00", nil, 400)
	submitProof(t, ann, id, strings.Repeat("я", 1001), nil, 400)
	submitProof(t, ann, id, "ran it", []byte("<svg onload=alert(1)>"), 400)
	submitProof(t, ann, id, "ran\x00it", nil, 400)
	submitProof(t, ann, id, "ran it", []byte{}, 400)
	submitProof(t, ann, id, "ran it", append(append([]byte{}, pngBytes...), make([]byte, 1<<20)...), 413)
	submitProof(t, ann, id, "ran \xff it", nil, 400)
	ann.do("PATCH", "/api/goals/"+id, map[string]string{"status": "done"}, 400)
	// Bob cannot finish Ann's goal.
	submitProof(t, bob, id, "it was me", nil, 404)
	bob.do("POST", "/api/goals/"+id+"/abandon", nil, 404)

	done := submitProof(t, ann, id, "10.2 km in 58 min", pngBytes, 200)
	if done["status"] != "done" || done["completed_at"] == nil || done["proof"].(map[string]any)["has_photo"] != true {
		t.Fatalf("done: %v", done)
	}
	// Then it stays done.
	submitProof(t, ann, id, "again", nil, 409)
	ann.do("POST", "/api/goals/"+id+"/abandon", nil, 409)
	ann.do("PATCH", "/api/goals/"+id, map[string]string{"description": "x"}, 409)
	if got := ann.do("GET", "/api/goals/"+id, nil, 200); got["proof"].(map[string]any)["text"] != "10.2 km in 58 min" {
		t.Fatalf("own goal: %v", got)
	}

	// The proof shows in the Rating, photo included.
	card := bob.do("GET", "/api/rating/"+annID, nil, 200)
	proof := card["achievements"].([]any)[0].(map[string]any)["proof"].(map[string]any)
	if proof["text"] != "10.2 km in 58 min" || proof["has_photo"] != true {
		t.Fatalf("proof in the Rating: %v", proof)
	}
	if code, b := photoOf(t, bob, id); code != 200 || !bytes.Equal(b, pngBytes) {
		t.Fatalf("Bob gets the photo: %d", code)
	}
	// A goal added by hand is not on the card, and neither is its photo.
	hand := ann.do("POST", "/api/goals", map[string]string{"title": "Walk the dog"}, 201)
	submitProof(t, ann, hand["id"].(string), "walked", pngBytes, 200)
	if code, _ := photoOf(t, bob, hand["id"].(string)); code != 404 {
		t.Fatalf("Bob gets the photo of a goal added by hand: %d", code)
	}
	// Private: only Ann sees her photo.
	show(t, ann, id, "me")
	if code, _ := photoOf(t, bob, id); code != 404 {
		t.Fatalf("Bob gets a private photo: %d", code)
	}
	if code, _ := photoOf(t, ann, id); code != 200 {
		t.Fatalf("Ann's own photo: %d", code)
	}

	// Abandoned: no points, no proof, no way back.
	quit := chatGoal(t, ann, "I want to swim 2 km")
	if got := ann.do("POST", "/api/goals/"+quit["id"].(string)+"/abandon", nil, 200); got["status"] != "abandoned" {
		t.Fatalf("abandoned: %v", got)
	}
	submitProof(t, ann, quit["id"].(string), "did it after all", nil, 409)
	if p := participant(t, ann, annID); p["points"] != float64(10) {
		t.Fatalf("points after abandoning: %v", p["points"])
	}
}
