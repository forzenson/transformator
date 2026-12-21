package httpapi

import (
	"errors"
	"io"
	"mime/multipart"
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/forzenson/transformator/internal/db"
)

const (
	maxProofText  = 1000
	maxProofPhoto = 1 << 20
)

// completeGoal marks an active goal done with its proof: multipart form
// fields "text" (required) and "photo" (optional JPEG, PNG or WebP; the web
// app sends a resized JPEG). The goal can never change status again.
func (s *Server) completeGoal(w http.ResponseWriter, r *http.Request, u db.User) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxProofPhoto+64<<10)
	if err := r.ParseMultipartForm(maxProofPhoto + 64<<10); err != nil {
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			writeError(w, http.StatusRequestEntityTooLarge, "too_large", "the photo must be at most 1 MB")
			return
		}
		writeError(w, http.StatusBadRequest, "bad_form", "send the proof as a multipart form")
		return
	}
	defer r.MultipartForm.RemoveAll()
	text := strings.TrimSpace(r.FormValue("text"))
	if text == "" || len([]rune(text)) > maxProofText || !utf8.ValidString(text) || strings.ContainsRune(text, 0) {
		writeError(w, http.StatusBadRequest, "invalid", "describe how you did it (1–1000 characters)")
		return
	}
	var photo []byte
	photoType := ""
	if f, _, err := r.FormFile("photo"); err == nil {
		photo, err = readPhoto(f)
		f.Close()
		if err != nil {
			writeError(w, http.StatusRequestEntityTooLarge, "too_large", "the photo must be at most 1 MB")
			return
		}
		photoType = http.DetectContentType(photo)
		if len(photo) == 0 || photoType != "image/jpeg" && photoType != "image/png" && photoType != "image/webp" {
			writeError(w, http.StatusBadRequest, "invalid", "the photo must be a JPEG, PNG or WebP image")
			return
		}
	} else if !errors.Is(err, http.ErrMissingFile) {
		writeError(w, http.StatusBadRequest, "bad_form", "could not read the photo")
		return
	}

	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		internalError(w, r, err)
		return
	}
	defer tx.Rollback(r.Context())
	q := s.q.WithTx(tx)
	g, err := q.CompleteGoal(r.Context(), db.CompleteGoalParams{ID: id, OwnerID: u.ID})
	if isNotFound(err) {
		s.notActive(w, r, id, u, false)
		return
	}
	if err != nil {
		internalError(w, r, err)
		return
	}
	if err := q.InsertProof(r.Context(), db.InsertProofParams{GoalID: id, Text: text, Photo: photo, PhotoType: photoType}); err != nil {
		internalError(w, r, err)
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		internalError(w, r, err)
		return
	}
	out := toGoal(g)
	out.Proof = &Proof{Text: text, HasPhoto: photo != nil}
	writeJSON(w, http.StatusOK, out)
}

func readPhoto(f multipart.File) ([]byte, error) {
	b, err := io.ReadAll(io.LimitReader(f, maxProofPhoto+1))
	if err != nil {
		return nil, err
	}
	if len(b) > maxProofPhoto {
		return nil, errors.New("photo size")
	}
	return b, nil
}

// abandonGoal gives up an active goal: no points, no proof, no way back.
func (s *Server) abandonGoal(w http.ResponseWriter, r *http.Request, u db.User) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	g, err := s.q.AbandonGoal(r.Context(), db.AbandonGoalParams{ID: id, OwnerID: u.ID})
	if isNotFound(err) {
		s.notActive(w, r, id, u, false)
		return
	}
	if err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, toGoal(g))
}

// proofPhoto serves a proof photo to its owner, or to anyone signed in when
// the achievement shows in the Rating. The page loads it with the token and
// shows it from a blob.
func (s *Server) proofPhoto(w http.ResponseWriter, r *http.Request, u db.User) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	p, err := s.q.GetProofPhoto(r.Context(), db.GetProofPhotoParams{GoalID: id, Viewer: u.ID})
	if isNotFound(err) {
		writeError(w, http.StatusNotFound, "not_found", "no such photo")
		return
	}
	if err != nil {
		internalError(w, r, err)
		return
	}
	w.Header().Set("Content-Type", p.PhotoType)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Security-Policy", "default-src 'none'")
	w.Header().Set("Cache-Control", "private, max-age=3600")
	_, _ = w.Write(p.Photo)
}
