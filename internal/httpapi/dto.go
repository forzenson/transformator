package httpapi

import (
	"fmt"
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
	// Username finds them among friends; made up until they choose one.
	Username string `json:"username"`
	Email    string `json:"email"`
	// AvatarURL is the uploaded picture if there is one, else the Google photo.
	AvatarURL    string `json:"avatar_url"`
	CustomAvatar bool   `json:"custom_avatar"`
	Country      string `json:"country"`
	City         string `json:"city"`
	About        string `json:"about"`
	HeightCM     *int16 `json:"height_cm"`
	WeightKG     *int16 `json:"weight_kg"`
	Age          *int16 `json:"age"`
	Sex          string `json:"sex"` // '' | male | female | other
	// GoalVisibility is what new goals start with.
	GoalVisibility string `json:"goal_visibility"`
	// GoalsPublic is for web apps cached before goal_visibility: whether new goals show at all.
	GoalsPublic bool   `json:"goals_public"`
	Garmin      Garmin `json:"garmin"`
	Apple       Apple  `json:"apple"`
}

// avatarURL is where a participant's picture is: our own copy of an upload
// (the time in the path changes with each upload, so it caches forever), or
// the Google photo.
func avatarURL(id uuid.UUID, google string, setAt *time.Time) string {
	if setAt != nil {
		return fmt.Sprintf("/api/avatars/%s/%d", id, setAt.UnixMilli())
	}
	return google
}

type Garmin struct {
	Connected bool       `json:"connected"`
	Last4     string     `json:"last4"`
	SetAt     *time.Time `json:"set_at"`
	// Rejected: Garmin refused the key (expired or deleted); save a new one.
	Rejected bool `json:"rejected"`
}

type Goal struct {
	ID          uuid.UUID `json:"id"`
	Category    string    `json:"category"`
	Title       string    `json:"title"`
	Description string    `json:"description"`
	Status      string    `json:"status"`
	TargetDate  *string   `json:"target_date"` // YYYY-MM-DD
	// Visibility: who else sees it: everyone, the owner's friends, or me (nobody else).
	Visibility string `json:"visibility"`
	Points     int32  `json:"points"`
	// PointsEach is what each person gets: Points, or 1.5 times as many for
	// doing it together (Bonus); half on shared goals done before the bonus.
	PointsEach int32 `json:"points_each"`
	Bonus      bool  `json:"bonus"`
	// Owner: the user made this goal; false when they are its partner.
	Owner   bool    `json:"owner"`
	Partner *Person `json:"partner"` // the other person of a shared goal
	// Whether each of the two has finished a shared goal; it is done once both have.
	MeDone      bool `json:"me_done"`
	PartnerDone bool `json:"partner_done"`
	// Parted: it was shared until one of the two finished it alone; it cannot be shared again.
	Parted      bool       `json:"parted"`
	CompletedAt *time.Time `json:"completed_at"`
	// CheckInUntil: past its target date, the goal waits for an answer until
	// then and moves to abandoned without one. Null until that date is
	// over everywhere on Earth and the hourly job has run.
	CheckInUntil *time.Time `json:"check_in_until"`
	// Expired: it moved to abandoned that way, and can still be done or extended.
	Expired   bool      `json:"expired"`
	FromChat  bool      `json:"from_chat"`
	Steps     []string  `json:"steps"`      // the goal's steps, in order
	StepsDone []bool    `json:"steps_done"` // ticked steps, one entry per step
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
	// On GET /api/goals/{id}: the user's proof and the other person's.
	Proof        *Proof `json:"proof,omitempty"`
	PartnerProof *Proof `json:"partner_proof,omitempty"`
}

// Proof is what the participant showed when they finished a goal; the photo
// is at /api/goals/{id}/proof/photo?by={user id}.
type Proof struct {
	Text     string `json:"text"`
	HasPhoto bool   `json:"has_photo"`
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
	Bonus       bool       `json:"bonus"` // the points are 1.5 times the goal's, for doing it together
	Visibility  string     `json:"visibility"`
	Status      string     `json:"status"`      // active (in progress) or done
	TargetDate  *string    `json:"target_date"` // YYYY-MM-DD
	CompletedAt *time.Time `json:"completed_at"`
	Reactions   Reactions  `json:"reactions"`
	Proof       *Proof     `json:"proof"`   // this participant's; null until done, and for goals finished before proofs
	Partner     *Person    `json:"partner"` // who it is shared with
	// Join: whether the viewer, a friend, may do it together with its owner: '' (no),
	// open, asked (they did, waiting) or invited (the owner proposed it).
	Join string `json:"join"`
}

// Reactions to an achievement: counts, and the viewer's own (” | up | poop).
type Reactions struct {
	Up   int32  `json:"up"`
	Poop int32  `json:"poop"`
	Mine string `json:"mine"`
}

type Conversation struct {
	ID        uuid.UUID `json:"id"`
	Title     string    `json:"title"`
	CreatedAt time.Time `json:"created_at"`
	// Set while the chat is in Recently deleted.
	DeletedAt *time.Time `json:"deleted_at,omitempty"`
}

type Message struct {
	ID      uuid.UUID `json:"id"`
	Role    string    `json:"role"`
	Content string    `json:"content"`
	// The coach proposes a goal and asks whether to create it.
	Proposal  bool      `json:"proposal"`
	CreatedAt time.Time `json:"created_at"`
}

const dateLayout = "2006-01-02"

func toUser(u db.User) User {
	return User{
		ID: u.ID, DisplayName: u.DisplayName, Username: u.Username, Email: u.Email,
		AvatarURL: avatarURL(u.ID, u.AvatarUrl, u.AvatarSetAt), CustomAvatar: u.AvatarSetAt != nil,
		Country: u.Country, City: u.City, About: u.About,
		HeightCM: u.HeightCm, WeightKG: u.WeightKg, Age: u.Age, Sex: u.Sex, GoalVisibility: u.GoalVisibility, GoalsPublic: u.GoalVisibility != "me",
		Garmin: Garmin{Connected: u.GarminKeyEnc != nil, Last4: u.GarminKeyLast4, SetAt: u.GarminKeySetAt, Rejected: u.GarminKeyRejectedAt != nil},
		Apple:  Apple{Connected: u.AppleKeyHash != nil, SetAt: u.AppleKeySetAt, LastDataAt: u.AppleDataAt},
	}
}

// toGoal is a goal its owner does alone; toSharedGoal adds the partner.
func toGoal(g db.Goal) Goal {
	out := Goal{
		Owner: true, PointsEach: g.Points,
		ID: g.ID, Category: g.Category, Title: g.Title, Description: g.Description,
		Status: g.Status, Visibility: g.Visibility, Points: g.Points, Parted: g.Parted, CompletedAt: g.CompletedAt, FromChat: g.FromChat, CreatedAt: g.CreatedAt, UpdatedAt: g.UpdatedAt,
		Steps: g.Steps,
	}
	if out.Steps == nil {
		out.Steps = []string{}
	}
	out.StepsDone = make([]bool, len(out.Steps))
	copy(out.StepsDone, g.StepsDone)
	out.Expired = g.ExpiredAt != nil
	if g.Status == "active" && g.CheckInAt != nil {
		until := g.CheckInAt.Add(checkInFor)
		out.CheckInUntil = &until
	}
	if g.TargetDate != nil {
		d := g.TargetDate.Format(dateLayout)
		out.TargetDate = &d
	}
	return out
}

func toSharedGoal(row db.GetGoalRow, viewer uuid.UUID) Goal {
	out := toGoal(row.Goal)
	out.Owner = row.Goal.OwnerID == viewer
	if out.Partner = toPerson(row.OtherID, row.OtherName, row.OtherAvatarUrl, row.OtherAvatarSetAt); out.Partner != nil {
		out.PointsEach, out.Bonus = withPartner(out.Points), out.Points > 0
		if row.Goal.SplitPoints {
			out.PointsEach, out.Bonus = (out.Points+1)/2, false
		}
		me, other := row.Goal.OwnerDoneAt, row.Goal.PartnerDoneAt
		if !out.Owner {
			me, other = other, me
		}
		// Those done before each gave a proof have no times.
		done := out.Status == "done"
		out.MeDone, out.PartnerDone = done || me != nil, done || other != nil
	}
	return out
}

func toGoals(gs []db.ListGoalsRow, viewer uuid.UUID) []Goal {
	out := make([]Goal, 0, len(gs))
	for _, g := range gs {
		out = append(out, toSharedGoal(db.GetGoalRow(g), viewer))
	}
	return out
}

func toMessage(m db.Message) Message {
	return Message{ID: m.ID, Role: m.Role, Content: m.Content, Proposal: m.Proposal, CreatedAt: m.CreatedAt}
}

func toConversation(c db.Conversation) Conversation {
	return Conversation{ID: c.ID, Title: c.Title, CreatedAt: c.CreatedAt, DeletedAt: c.DeletedAt}
}
