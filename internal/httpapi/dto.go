package httpapi

import (
	"time"

	"github.com/google/uuid"

	"github.com/forzenson/transformator/internal/db"
)

// API shapes. They are kept apart from the sqlc models so the database can
// change without changing the contract in docs/api.md.

// User is the signed-in user's own profile. It never carries the Garmin key,
// only whether one is saved and its last four characters.
type User struct {
	ID          uuid.UUID `json:"id"`
	DisplayName string    `json:"display_name"`
	Email       string    `json:"email"`
	AvatarURL   string    `json:"avatar_url"`
	City        string    `json:"city"`
	About       string    `json:"about"`
	Garmin      Garmin    `json:"garmin"`
}

type Garmin struct {
	Connected bool       `json:"connected"`
	Last4     string     `json:"last4"`
	SetAt     *time.Time `json:"set_at"`
}

type Goal struct {
	ID          uuid.UUID  `json:"id"`
	Category    string     `json:"category"`
	Title       string     `json:"title"`
	Description string     `json:"description"`
	Status      string     `json:"status"`
	TargetDate  *string    `json:"target_date"` // YYYY-MM-DD
	Points      int32      `json:"points"`
	CompletedAt *time.Time `json:"completed_at"`
	FromChat    bool       `json:"from_chat"`
	CreatedAt   time.Time  `json:"created_at"`
	UpdatedAt   time.Time  `json:"updated_at"`
}

// Participant is a row of the Rating: what every signed-in user may see
// about another one.
type Participant struct {
	ID          uuid.UUID `json:"id"`
	DisplayName string    `json:"display_name"`
	AvatarURL   string    `json:"avatar_url"`
	Rank        int       `json:"rank"`
	Points      int32     `json:"points"`
	Completed   int32     `json:"completed"`
	Active      int32     `json:"active"`
}

type Achievement struct {
	ID          uuid.UUID  `json:"id"`
	Title       string     `json:"title"`
	Category    string     `json:"category"`
	Points      int32      `json:"points"`
	CompletedAt *time.Time `json:"completed_at"`
}

type Conversation struct {
	ID        uuid.UUID `json:"id"`
	Title     string    `json:"title"`
	CreatedAt time.Time `json:"created_at"`
}

type Message struct {
	ID        uuid.UUID `json:"id"`
	Role      string    `json:"role"`
	Content   string    `json:"content"`
	CreatedAt time.Time `json:"created_at"`
}

const dateLayout = "2006-01-02"

func toUser(u db.User) User {
	return User{
		ID: u.ID, DisplayName: u.DisplayName, Email: u.Email, AvatarURL: u.AvatarUrl, City: u.City, About: u.About,
		Garmin: Garmin{Connected: u.GarminKeyEnc != nil, Last4: u.GarminKeyLast4, SetAt: u.GarminKeySetAt},
	}
}

func toGoal(g db.Goal) Goal {
	out := Goal{
		ID: g.ID, Category: g.Category, Title: g.Title, Description: g.Description,
		Status: g.Status, Points: g.Points, CompletedAt: g.CompletedAt, FromChat: g.SourceMessageID != nil, CreatedAt: g.CreatedAt, UpdatedAt: g.UpdatedAt,
	}
	if g.TargetDate != nil {
		d := g.TargetDate.Format(dateLayout)
		out.TargetDate = &d
	}
	return out
}

func toGoals(gs []db.Goal) []Goal {
	out := make([]Goal, 0, len(gs))
	for _, g := range gs {
		out = append(out, toGoal(g))
	}
	return out
}

func toMessage(m db.Message) Message {
	return Message{ID: m.ID, Role: m.Role, Content: m.Content, CreatedAt: m.CreatedAt}
}

func toConversation(c db.Conversation) Conversation {
	return Conversation{ID: c.ID, Title: c.Title, CreatedAt: c.CreatedAt}
}
