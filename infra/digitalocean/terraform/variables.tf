variable "region" {
  description = "US region. ATL1 has the cheapest MI300X; NYC2 has H100/H200/MI325X (research_notes/.../digitalocean_self_hosting.md)."
  type        = string
  default     = "atl1"
}

variable "vpc_cidr" {
  type    = string
  default = "10.124.0.0/20"
}

variable "ssh_key_fingerprints" {
  description = "Fingerprints of SSH keys already added to the DigitalOcean team."
  type        = list(string)
}

variable "admin_cidrs" {
  description = "Office/VPN egress IPs allowed to reach SSH and the dashboard, e.g. [\"203.0.113.10/32\"]."
  type        = list(string)
}

# ---------------------------------------------------------------- GPU inference node

variable "gpu_vendor" {
  description = "amd (MI300X/MI325X, ROCm) or nvidia (H100/H200, CUDA). Must match gpu_size."
  type        = string
  default     = "amd"
  validation {
    condition     = contains(["amd", "nvidia"], var.gpu_vendor)
    error_message = "gpu_vendor must be amd or nvidia."
  }
}

variable "gpu_size" {
  description = "gpu-mi300x1-192gb (default), gpu-h100x1-80gb, gpu-h200x1-141gb, gpu-mi325x1-256gb. 8x sizes for the escalation tier."
  type        = string
  default     = "gpu-mi300x1-192gb"
}

variable "gpu_image" {
  description = "DigitalOcean's AI/ML-ready GPU image for the vendor (ships drivers, Docker and the container runtime). Look it up with: doctl compute image list --public | grep -i gpu"
  type        = string
}

variable "vllm_version" {
  type    = string
  default = "v0.35.0"
}

variable "model" {
  description = "Hugging Face model id. Default: Qwen3.6-35B-A3B FP8 (Apache-2.0, strong tool use, fits one GPU)."
  type        = string
  default     = "Qwen/Qwen3.6-35B-A3B-FP8"
}

variable "served_model_name" {
  description = "Must match `model:` of the self-hosted alias in config/models.yaml."
  type        = string
  default     = "workforce-default"
}

variable "tool_call_parser" {
  description = "qwen3_coder (Qwen3.5/3.6), qwen4, openai (gpt-oss), glm47, deepseek_v4."
  type        = string
  default     = "qwen3_coder"
}

variable "reasoning_parser" {
  description = "qwen3 for Qwen, empty for models without one."
  type        = string
  default     = "qwen3"
}

variable "max_model_len" {
  type    = number
  default = 131072
}

variable "vllm_extra_args" {
  type    = string
  default = "--enable-prefix-caching --tool-strict-level parameter"
}

# ---------------------------------------------------------------- control plane

variable "control_size" {
  type    = string
  default = "s-4vcpu-8gb"
}

variable "control_image" {
  type    = string
  default = "ubuntu-24-04-x64"
}

variable "create_managed_postgres" {
  description = "Managed Postgres (BAA-eligible) instead of the Postgres container."
  type        = bool
  default     = true
}

variable "postgres_version" {
  type    = string
  default = "17"
}
