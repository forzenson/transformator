package httpapi

import (
	"net/http"
	"strings"

	"github.com/forzenson/transformator/internal/db"
)

func folderName(w http.ResponseWriter, name string) (string, bool) {
	name = strings.TrimSpace(name)
	if name == "" || len([]rune(name)) > 120 {
		writeError(w, http.StatusBadRequest, "invalid", "name must be 1–120 characters")
		return "", false
	}
	return name, true
}

func (s *Server) listFolders(w http.ResponseWriter, r *http.Request, u db.User) {
	rows, err := s.q.ListFolders(r.Context(), u.ID)
	if err != nil {
		internalError(w, r, err)
		return
	}
	out := make([]Folder, 0, len(rows))
	for _, f := range rows {
		out = append(out, Folder{ID: f.ID, Name: f.Name, GoalCount: f.GoalCount, CreatedAt: f.CreatedAt})
	}
	writeJSON(w, http.StatusOK, map[string]any{"folders": out})
}

func (s *Server) createFolder(w http.ResponseWriter, r *http.Request, u db.User) {
	var in struct {
		Name string `json:"name"`
	}
	if !decode(w, r, &in) {
		return
	}
	name, ok := folderName(w, in.Name)
	if !ok {
		return
	}
	f, err := s.q.CreateFolder(r.Context(), db.CreateFolderParams{OwnerID: u.ID, Name: name})
	if err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, Folder{ID: f.ID, Name: f.Name, CreatedAt: f.CreatedAt})
}

// getFolder answers the folder with its goals.
func (s *Server) getFolder(w http.ResponseWriter, r *http.Request, u db.User) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	f, err := s.q.GetFolder(r.Context(), db.GetFolderParams{ID: id, OwnerID: u.ID})
	if isNotFound(err) {
		writeError(w, http.StatusNotFound, "not_found", "no such folder")
		return
	}
	if err != nil {
		internalError(w, r, err)
		return
	}
	gs, err := s.q.ListGoals(r.Context(), db.ListGoalsParams{OwnerID: u.ID, FolderID: &f.ID})
	if err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"folder": Folder{ID: f.ID, Name: f.Name, GoalCount: int32(len(gs)), CreatedAt: f.CreatedAt},
		"goals":  toGoals(gs),
	})
}

func (s *Server) renameFolder(w http.ResponseWriter, r *http.Request, u db.User) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var in struct {
		Name string `json:"name"`
	}
	if !decode(w, r, &in) {
		return
	}
	name, ok := folderName(w, in.Name)
	if !ok {
		return
	}
	f, err := s.q.RenameFolder(r.Context(), db.RenameFolderParams{ID: id, OwnerID: u.ID, Name: name})
	if isNotFound(err) {
		writeError(w, http.StatusNotFound, "not_found", "no such folder")
		return
	}
	if err != nil {
		internalError(w, r, err)
		return
	}
	n, err := s.q.CountGoalsInFolder(r.Context(), &f.ID)
	if err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, Folder{ID: f.ID, Name: f.Name, GoalCount: n, CreatedAt: f.CreatedAt})
}

// deleteFolder removes the folder; its goals stay, outside any folder.
func (s *Server) deleteFolder(w http.ResponseWriter, r *http.Request, u db.User) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	n, err := s.q.DeleteFolder(r.Context(), db.DeleteFolderParams{ID: id, OwnerID: u.ID})
	if err != nil {
		internalError(w, r, err)
		return
	}
	if n == 0 {
		writeError(w, http.StatusNotFound, "not_found", "no such folder")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
