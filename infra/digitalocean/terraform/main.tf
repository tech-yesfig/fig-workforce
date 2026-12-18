# YesFig AI workforce on DigitalOcean: a private VPC with
#   * one GPU Droplet running vLLM (YesFig's own model; no prompt leaves this VPC),
#   * one control-plane Droplet (API + office dashboard),
#   * optional managed Postgres.
# The model endpoint has no public exposure: vLLM binds to the private IP and the cloud firewall
# only admits the control plane on port 8000.

resource "digitalocean_vpc" "workforce" {
  name     = "yesfig-workforce"
  region   = var.region
  ip_range = var.vpc_cidr
}

resource "digitalocean_tag" "control" {
  name = "workforce-control"
}

resource "digitalocean_tag" "gpu" {
  name = "workforce-gpu"
}

locals {
  vllm_image = var.gpu_vendor == "amd" ? "vllm/vllm-openai-rocm:${var.vllm_version}" : "vllm/vllm-openai:${var.vllm_version}"
}

resource "digitalocean_droplet" "gpu" {
  name       = "workforce-llm-1"
  region     = var.region
  size       = var.gpu_size
  image      = var.gpu_image
  vpc_uuid   = digitalocean_vpc.workforce.id
  ssh_keys   = var.ssh_key_fingerprints
  tags       = [digitalocean_tag.gpu.id]
  monitoring = true
  user_data = templatefile("${path.module}/../cloud-init-gpu.yaml.tftpl", {
    vllm_image        = local.vllm_image
    gpu_vendor        = var.gpu_vendor
    model             = var.model
    served_model_name = var.served_model_name
    tool_call_parser  = var.tool_call_parser
    reasoning_parser  = var.reasoning_parser
    max_model_len     = var.max_model_len
    extra_args        = var.vllm_extra_args
    run_script        = file("${path.module}/../run-vllm.sh")
  })
}

resource "digitalocean_droplet" "control" {
  name       = "workforce-control-1"
  region     = var.region
  size       = var.control_size
  image      = var.control_image
  vpc_uuid   = digitalocean_vpc.workforce.id
  ssh_keys   = var.ssh_key_fingerprints
  tags       = [digitalocean_tag.control.id]
  monitoring = true
  user_data  = file("${path.module}/../cloud-init-control.yaml")
}

resource "digitalocean_firewall" "gpu" {
  name = "workforce-gpu"
  tags = [digitalocean_tag.gpu.id]

  inbound_rule {
    protocol    = "tcp"
    port_range  = "8000"
    source_tags = [digitalocean_tag.control.id]
  }
  inbound_rule {
    protocol         = "tcp"
    port_range       = "22"
    source_addresses = var.admin_cidrs
  }
  # Outbound is needed to pull the container image and model weights, and for OS updates.
  # Once the model is cached on the volume you can narrow this to DNS + package mirrors.
  outbound_rule {
    protocol              = "tcp"
    port_range            = "1-65535"
    destination_addresses = ["0.0.0.0/0", "::/0"]
  }
  outbound_rule {
    protocol              = "udp"
    port_range            = "53"
    destination_addresses = ["0.0.0.0/0", "::/0"]
  }
}

resource "digitalocean_firewall" "control" {
  name = "workforce-control"
  tags = [digitalocean_tag.control.id]

  inbound_rule {
    protocol         = "tcp"
    port_range       = "22"
    source_addresses = var.admin_cidrs
  }
  inbound_rule {
    protocol         = "tcp"
    port_range       = "8080"
    source_addresses = var.admin_cidrs
  }
  outbound_rule {
    protocol              = "tcp"
    port_range            = "1-65535"
    destination_addresses = ["0.0.0.0/0", "::/0"]
  }
  outbound_rule {
    protocol              = "udp"
    port_range            = "53"
    destination_addresses = ["0.0.0.0/0", "::/0"]
  }
}

resource "digitalocean_database_cluster" "pg" {
  count                = var.create_managed_postgres ? 1 : 0
  name                 = "workforce-pg"
  engine               = "pg"
  version              = var.postgres_version
  size                 = "db-s-1vcpu-2gb"
  region               = var.region
  node_count           = 1
  private_network_uuid = digitalocean_vpc.workforce.id
}

resource "digitalocean_database_firewall" "pg" {
  count      = var.create_managed_postgres ? 1 : 0
  cluster_id = digitalocean_database_cluster.pg[0].id
  rule {
    type  = "tag"
    value = digitalocean_tag.control.id
  }
}
