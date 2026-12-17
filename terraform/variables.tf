variable "project_id" {
  description = "GCP project to deploy into."
  type        = string
}

variable "region" {
  description = "Region for Cloud Run, Cloud SQL and Artifact Registry."
  type        = string
  default     = "europe-west1"
}

variable "github_repo" {
  description = "owner/name of the GitHub repo whose Actions may deploy (Workload Identity Federation)."
  type        = string
  default     = "forzenson/transformator"
}

variable "image" {
  description = "Container image for the first apply. CI deploys new images afterwards, so Terraform ignores later changes."
  type        = string
  default     = "us-docker.pkg.dev/cloudrun/container/hello"
}

variable "db_tier" {
  description = "Cloud SQL machine tier. db-f1-micro is the cheapest; move up before real traffic."
  type        = string
  default     = "db-f1-micro"
}

variable "public_base_url" {
  description = "Origin used in share links, e.g. https://goals.example.com. Empty = the Cloud Run URL the request came in on."
  type        = string
  default     = ""
}

variable "dev_login_enabled" {
  description = "Allow password-less dev sign-in. Turn off once real sign-in exists."
  type        = bool
  default     = true
}
