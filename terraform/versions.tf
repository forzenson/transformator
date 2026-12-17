terraform {
  required_version = ">= 1.16"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 7.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.7"
    }
  }
  # State lives in a GCS bucket you create once (see README.md); its name
  # goes in backend.hcl: bucket = "<project>-tfstate".
  backend "gcs" {
    prefix = "transformator"
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
}
