# Self-hosted model on DigitalOcean: runbook

This sets up YesFig's own model server and the workforce control plane in one private VPC:

- **GPU node:** vLLM, OpenAI-compatible, private IP only, with an API key.
- **Control plane:** API, worker and office dashboard.
- **Database:** managed Postgres (optional).

Read `docs/12-virtual-office-and-self-hosting.md` section 5 first, for prices, model choice and BAA scope.

> Status: written against DigitalOcean's and vLLM's documentation as of December 2026. Not yet applied: run `terraform validate` and a plan review before the first `apply`.

## 0. Before you start

1. **DigitalOcean account and team.** Create an API token with write scope and export it as `DIGITALOCEAN_TOKEN`. Never write it to a file in this repo.
2. **GPU quota.** Request it in Control Panel → Resource Limits ("Request an increase"). The default quota is undocumented, so ask early.
3. **BAA**, if health/ACA lead data will reach the model: contact DigitalOcean Sales. Covered products include GPU Droplets, VPC, Firewalls, Volumes, Spaces and Managed Postgres. Gradient / Inference Hub is not covered. Ask about the support-plan requirement.
4. **Tools:** `terraform` ≥ 1.6 (or OpenTofu) and `doctl`.
5. **Image slug.** Find the AI/ML-ready GPU image for your vendor:

   ```bash
   doctl compute image list --public | grep -i gpu
   ```

## 1. Choose hardware and model

| Use | `gpu_vendor` | `gpu_size` | `region` | Model | `tool_call_parser` |
|---|---|---|---|---|---|
| Default (cheapest, 192 GB) | `amd` | `gpu-mi300x1-192gb` | `atl1` | `Qwen/Qwen3.6-35B-A3B-FP8` | `qwen3_coder` |
| NVIDIA alternative | `nvidia` | `gpu-h100x1-80gb` | `nyc2` | same | `qwen3_coder` |
| Text-only alternative | either | either | | `openai/gpt-oss-120b` | `openai` (set `reasoning_parser = ""`) |
| Non-Chinese / non-OpenAI shortlist | either | MI300X for Mistral | | `google/gemma-4-31b-it`, Mistral Small 4 | per the vLLM tool-calling docs |

Check each model's Hugging Face card for the exact repository id and recommended vLLM flags before applying.

## 2. Provision

```bash
cd infra/digitalocean/terraform
cp terraform.tfvars.example terraform.tfvars   # fill in; *.tfvars is git-ignored
terraform init
terraform validate
terraform plan -out plan.out
terraform apply plan.out
terraform output selfhosted_llm_base_url
```

Store Terraform state somewhere private, such as a DigitalOcean Spaces backend with restricted keys. State is git-ignored here.

First boot of the GPU node:
1. Cloud-init generates the vLLM API key into `/etc/vllm/key.env` (mode 600). It never passes through Terraform state.
2. Cloud-init starts `vllm.service`.
3. The first start downloads the model weights into `/mnt/models`, which takes several minutes.

## 3. Check the model server (from the control-plane Droplet)

```bash
ssh root@<gpu_public_ip> 'journalctl -u vllm -f'                 # watch it load
ssh root@<gpu_public_ip> 'cat /etc/vllm/key.env'                  # copy the key into the control plane's secrets
```

On the control-plane Droplet (the only host the firewall lets in):

```bash
curl -s http://<gpu_private_ip>:8000/v1/models -H "Authorization: Bearer $SELFHOSTED_LLM_API_KEY"
```

`vllm` reads the key from the `VLLM_API_KEY` environment variable. If your vLLM version ignores it, the endpoint answers without a key. Re-check with a wrong key: it must return 401.

## 4. Control plane

On the control-plane Droplet:

```bash
git clone <your private repo> /opt/workforce/app && cd /opt/workforce/app
cp infra/.env.example infra/.env   # fill in secrets; chmod 600 infra/.env
docker compose -f infra/docker-compose.yml --env-file infra/.env up -d --build
```

Settings in `infra/.env`:
- `WORKFORCE_DATABASE_URL`: from `terraform output -raw database_private_uri`. Change `postgresql://` to `postgresql+asyncpg://`.
- `SELFHOSTED_LLM_BASE_URL`: from Terraform.
- `SELFHOSTED_LLM_API_KEY`: from the GPU node.
- `WORKFORCE_API_TOKEN`: generate with `openssl rand -hex 32`.
- `WORKFORCE_CORS_ORIGINS`: the dashboard URL as browsers see it, e.g. `["http://203.0.113.20:8080"]`. The API refuses WebSocket connections from any other origin.

The dashboard listens on port 8080. The firewall admits only `admin_cidrs`. Prefer reaching it over a VPN (Tailscale or WireGuard) and add TLS before wider use.

## 5. Move agents to the self-hosted model

```bash
cd api
uv run workforce eval --model haiku --model qwen-selfhosted --out ../data/compare.json
```

For each agent that passes its golden tasks:
1. Edit `agents/<dept>/<ID>.yaml`:

   ```yaml
   model: { primary: qwen-selfhosted, effort: low, max_tokens: 8000 }
   data_policy: { allow_external_llm: false, ... }   # never falls back to an external model
   ```

2. Run `uv run workforce validate`.
3. Deploy.

Order: INS-02 → FIN-02 → EXE-01 → ENG-01 → MKT-03 / BD-02. When no agent uses `haiku` any more, delete `ANTHROPIC_API_KEY` from `infra/.env`.

## 6. Operations

- **Billing.** A powered-off GPU Droplet still bills. To pause spending, run `terraform destroy -target=digitalocean_droplet.gpu`, then re-apply later. Weights download again unless you keep them on a Volume.
- **Pinning.**
  - Pin the vLLM image by digest after the first good run.
  - Pin the model revision with `--revision <sha>` in `vllm_extra_args`.
  - Upgrade only through the eval gate.
- **Monitoring.** DigitalOcean monitoring is on. Add GPU utilisation and vLLM `/metrics` scraping when you add Prometheus. The cost ledger (`/api/usage`) shows calls per agent; self-hosted calls cost $0 per token, and the GPU's hourly price is the real cost.
- **Scaling.**
  - Add GPU Droplets behind LiteLLM or an internal load balancer, or move to a DOKS GPU node pool, which can autoscale to zero for batch windows.
  - For an escalation model, use one 8x node (`gpu-mi300x8-1536gb`) with a second alias in `config/models.yaml`.
