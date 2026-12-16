// Package migration embeds the goose migrations so the api binary can apply
// them itself (`api migrate`, or on start with MIGRATE_ON_START=true).
package migration

import "embed"

//go:embed *.sql
var FS embed.FS
