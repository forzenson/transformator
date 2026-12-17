# Run every target from the repo root.
-include .env
export

TERRAFORM_VERSION := 1.16.4
TERRAFORM := bin/terraform-$(TERRAFORM_VERSION)

.PHONY: help db db-down db-reset migrate api web web-install dev test test-integration lint sqlc sqlc-check build docker tf-init tf-plan tf-apply

help: ## Show targets
	@grep -E '^[a-zA-Z_-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  %-18s %s\n", $$1, $$2}'

db: ## Start local Postgres (docker compose) and wait for it
	docker compose up -d --wait postgres

db-down: ## Stop local Postgres
	docker compose down

db-reset: ## Drop local data and start Postgres again
	docker compose down -v && $(MAKE) db

migrate: ## Apply migrations to DATABASE_URL
	go run ./cmd/api migrate

api: ## Run the Go API on :8080
	go run ./cmd/api

web-install: ## Install web dependencies
	cd web && npm ci

web: ## Run the Vite dev server on :5173 (proxies /api to :8080)
	cd web && npm run dev

dev: db ## Postgres + API + web together (Ctrl+C stops both)
	@trap 'kill 0' INT TERM; go run ./cmd/api & (cd web && npm run dev) & wait

test: ## Unit tests (Go + web)
	go test ./...
	cd web && npm test

test-integration: db ## API tests against the local Postgres
	INTEGRATION=1 go test -count=1 ./internal/httpapi/...

lint: ## go vet + web typecheck/lint
	go vet ./...
	cd web && npm run lint && npm run typecheck

sqlc: ## Regenerate internal/db from db/query and db/migration
	go tool sqlc generate

sqlc-check: ## Fail when internal/db is stale
	go tool sqlc diff

build: ## Build the web app and the api binary
	cd web && npm run build
	CGO_ENABLED=0 go build -o bin/api ./cmd/api

docker: ## Build the production image (API + SPA)
	docker build -t transformator:local .

$(TERRAFORM):
	./scripts/install-terraform.sh $(TERRAFORM_VERSION) $(TERRAFORM)

tf-init: $(TERRAFORM) ## terraform init (needs -backend-config, see terraform/README.md)
	$(TERRAFORM) -chdir=terraform init -backend-config=backend.hcl

tf-plan: $(TERRAFORM) ## terraform plan
	$(TERRAFORM) -chdir=terraform plan -out=tfplan

tf-apply: $(TERRAFORM) ## terraform apply the saved plan
	$(TERRAFORM) -chdir=terraform apply tfplan && rm -f terraform/tfplan
