# Illustrative, for demo purposes: not deployed, run or tested by analyst-starter. See examples/illustrative/README.md.
# E0: "Tenants and secrets" and "Everything in Git". OpenTofu, AWS provider 6.x (registry latest 6.75.0, checked 2026-12-07).

terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.75"
    }
  }
}

variable "tenants" {
  type    = set(string)
  default = ["acme", "globex"]
}

resource "aws_s3_bucket" "datasets" {
  bucket = "example-analyst-datasets"
}

# One key per tenant: a tenant's datasets are encrypted with its own key.
resource "aws_kms_key" "tenant" {
  for_each    = var.tenants
  description = "analyst datasets, tenant ${each.key}"
}
