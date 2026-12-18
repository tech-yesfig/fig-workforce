output "selfhosted_llm_base_url" {
  description = "Set as SELFHOSTED_LLM_BASE_URL on the control plane."
  value       = "http://${digitalocean_droplet.gpu.ipv4_address_private}:8000/v1"
}

output "gpu_public_ip" {
  description = "For SSH only (firewalled to admin_cidrs)."
  value       = digitalocean_droplet.gpu.ipv4_address
}

output "control_public_ip" {
  value = digitalocean_droplet.control.ipv4_address
}

output "database_private_uri" {
  description = "Use as WORKFORCE_DATABASE_URL after replacing postgresql:// with postgresql+asyncpg:// (and sslmode with ssl)."
  value       = var.create_managed_postgres ? digitalocean_database_cluster.pg[0].private_uri : null
  sensitive   = true
}
