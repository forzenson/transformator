output "url" {
  description = "The app's Cloud Run URL."
  value       = google_cloud_run_v2_service.app.uri
}

output "image_repository" {
  description = "Push images here: <repository>/app:<tag>."
  value       = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.images.repository_id}"
}

# The four values below go into the GitHub repo's Actions variables.
output "github_variables" {
  value = {
    GCP_PROJECT_ID   = var.project_id
    GCP_REGION       = var.region
    GCP_WIF_PROVIDER = google_iam_workload_identity_pool_provider.github.name
    GCP_DEPLOY_SA    = google_service_account.deploy.email
  }
}
