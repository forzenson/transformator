// Package config reads the api's settings from the environment.
package config

import (
	"encoding/hex"
	"fmt"
	"os"
	"strconv"
)

type Config struct {
	Port            string // PORT, Cloud Run sets it
	DatabaseURL     string // DATABASE_URL, a pgx connection string
	StaticDir       string // STATIC_DIR: the built SPA (web/dist) to serve; empty = API only
	PublicBaseURL   string // PUBLIC_BASE_URL: origin of share links; empty = the request's own origin
	AIProvider      string // AI_PROVIDER: "claude" (needs ANTHROPIC_API_KEY) or "fake" (default)
	AIModel         string // AI_MODEL: the Claude model; empty = ai.DefaultClaudeModel
	DevLoginEnabled bool   // DEV_LOGIN_ENABLED: POST /api/auth/dev-login without a password
	GoogleClientID  string // GOOGLE_CLIENT_ID: OAuth web client id; empty = no Google sign-in
	GarminKeySecret string // GARMIN_ENCRYPTION_KEY: 64 hex chars; empty = participants cannot save a Garmin key
	GarminAPIURL    string // GARMIN_API_URL: the Personal API; empty = Garmin's own (tests point it elsewhere)
	MigrateOnStart  bool   // MIGRATE_ON_START: apply migrations before serving
}

func Load() (Config, error) {
	c := Config{
		Port:            env("PORT", "8080"),
		DatabaseURL:     os.Getenv("DATABASE_URL"),
		StaticDir:       os.Getenv("STATIC_DIR"),
		PublicBaseURL:   os.Getenv("PUBLIC_BASE_URL"),
		AIProvider:      env("AI_PROVIDER", "fake"),
		AIModel:         os.Getenv("AI_MODEL"),
		GoogleClientID:  os.Getenv("GOOGLE_CLIENT_ID"),
		GarminKeySecret: os.Getenv("GARMIN_ENCRYPTION_KEY"),
		GarminAPIURL:    os.Getenv("GARMIN_API_URL"),
	}
	var err error
	if c.DevLoginEnabled, err = boolEnv("DEV_LOGIN_ENABLED", false); err != nil {
		return c, err
	}
	if c.MigrateOnStart, err = boolEnv("MIGRATE_ON_START", false); err != nil {
		return c, err
	}
	if c.GarminKeySecret != "" {
		if b, err := hex.DecodeString(c.GarminKeySecret); err != nil || len(b) != 32 {
			return c, fmt.Errorf("GARMIN_ENCRYPTION_KEY must be 64 hex characters")
		}
	}
	if c.DatabaseURL == "" {
		return c, fmt.Errorf("DATABASE_URL is required")
	}
	return c, nil
}

func env(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

func boolEnv(key string, def bool) (bool, error) {
	v := os.Getenv(key)
	if v == "" {
		return def, nil
	}
	b, err := strconv.ParseBool(v)
	if err != nil {
		return false, fmt.Errorf("%s: %w", key, err)
	}
	return b, nil
}
