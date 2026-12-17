# Deploy to GCP

One Terraform root: Cloud Run (the API serving the SPA), Cloud SQL Postgres 18, Artifact Registry,
Secret Manager (the `DATABASE_URL`) and Workload Identity Federation so GitHub Actions deploys
without keys.

## First time

You need `gcloud` (signed in: `gcloud auth login && gcloud auth application-default login`) and a
GCP project with billing. Terraform is pinned and installed by make into `bin/`.

```bash
PROJECT=my-transformator-project
gcloud config set project $PROJECT

# 1. a bucket for the Terraform state (once)
gcloud storage buckets create gs://$PROJECT-tfstate --location=europe-west1 --uniform-bucket-level-access
gcloud storage buckets update gs://$PROJECT-tfstate --versioning

# 2. settings
cp terraform/backend.hcl.example terraform/backend.hcl          # bucket = "<project>-tfstate"
cp terraform/terraform.tfvars.example terraform/terraform.tfvars # project_id, region

# 3. create everything (Cloud SQL takes ~10 minutes)
make tf-init
make tf-plan     # read the plan
make tf-apply
```

The first apply deploys Google's hello image. Then:

4. `bin/terraform-1.16.4 -chdir=terraform output github_variables` and put the four values into the
   GitHub repo: Settings → Secrets and variables → Actions → **Variables**
   (`GCP_PROJECT_ID`, `GCP_REGION`, `GCP_WIF_PROVIDER`, `GCP_DEPLOY_SA`).
5. Push to `main` (or run the Deploy workflow by hand): it builds the image, pushes it to Artifact
   Registry and deploys it to Cloud Run. Migrations run on start (`MIGRATE_ON_START=true`).
6. `terraform output url` is the app.

## Later

- New images come from CI only; Terraform ignores the image so a plan never rolls back a deploy.
- Change env, scaling or the DB tier in `main.tf` / `terraform.tfvars`, then `make tf-plan tf-apply`.
- Set `google_client_id` (OAuth web client, origins include the app URL); dev sign-in is off by default (`dev_login_enabled`). Before real users: a bigger `db_tier`;
  a custom domain (Cloud Run domain mapping or a load balancer) and `public_base_url`.
- An AI key goes into Secret Manager the same way as `DATABASE_URL`.
- The Cloud SQL instance has `deletion_protection = true`: `terraform destroy` will refuse until
  you set it to false.
