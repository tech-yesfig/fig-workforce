# Self-hosting open-weight LLMs on DigitalOcean for the YesFig agent workforce

Research date: 2026-12-13. Prices and features change often. Re-check every number marked below before you sign a contract.

Legend:
- **[V]**: verified on the cited official page this session.
- **[S]**: secondary source only, or the official page was unclear.
- **[E]**: my estimate or calculation. The assumptions are stated.
- **[U]**: not verified. Confirm with DigitalOcean (DO) sales, the vendor or counsel.

---

## 0. Executive summary

1. **Cost.** At Claude Haiku 5.5 list prices, self-hosting on DO costs more at every planned scale (8, 30 and 100 agents). The gap is about 10-18x at 8 agents and narrows to about 1-3x at 100 heavy agents with reserved AMD GPUs. The move is justified by data control, not savings. [E, section 5]
2. **Hardware.** The best fit is single-GPU droplets with large VRAM in US regions:
   - AMD MI300X (192 GB) in ATL1 at $2.59/GPU-hr on demand, or $1.91 with a 12-month reservation.
   - NVIDIA H100 (80 GB) in NYC2 at $4.41/GPU-hr.
   - NVIDIA H200 (141 GB) in NYC2 or ATL1 at $4.47/GPU-hr. [V]
3. **No small GPUs in the US.** L40S, RTX 4000 Ada and RTX 6000 Ada exist only in TOR1 (Toronto, Canada). That fails the US data-residency requirement. [V]
4. **No 2x or 4x sizes.** DO sells GPU Droplets only as 1-GPU or 8-GPU sizes. A model that needs 2-4 H100s forces you to buy an 8x droplet, so prefer models that fit one GPU. AMD's 192-256 GB GPUs can hold about 120B-parameter models at FP8 on one card. [V]
5. **Haiku-class model.** Use one of these on 1 GPU:
   - **Qwen3.6-35B-A3B-FP8.** Apache-2.0, vision, already in DO's 1-Click catalog.
   - **gpt-oss-120b.** Apache-2.0, text only, fits one 80 GB GPU.
   - Keep **Qwen4-35B-A3B** (released Dec 2026) as the candidate for the next upgrade.
6. **"Sonnet-class" escalation model.** These need an 8x droplet: Qwen3.5-397B-A17B (Apache-2.0), GLM-5.3-Flash (MIT) and DeepSeek-V4-Flash (MIT). [V]
7. **Serving stack.** Use vLLM, v0.35.0 at the time of writing, released 2026-12-08. Use the CUDA image on NVIDIA and the ROCm 10.1 image on AMD. Run it behind the existing LiteLLM gateway. SGLang 1.0.0 is the alternative. TGI is in maintenance mode, so do not use it. [V]
8. **HIPAA.**
   - DO signs a BAA. GPU Droplets, Kubernetes, Volumes, Spaces, VPC, Firewalls, Load Balancers, Managed PostgreSQL/MySQL and **1-Click Models** are HIPAA-eligible. [V]
   - The Gradient/Inference Hub products (Serverless Inference, Dedicated Inference, agents) are **not** on the eligible list. Do not send PHI to them. [V]

---

## 1. DigitalOcean GPU offerings (December 2026)

### 1.1 On-demand GPU Droplets

Sources:
- https://www.digitalocean.com/pricing/gpu-droplets (states "New pricing is effective as of August 1, 2026") [V]
- https://docs.digitalocean.com/products/droplets/details/pricing/ [V]

| GPU | VRAM/GPU | Sizes | $/GPU-hr | 8x $/hr | ~Monthly 1x (730 h) [E] | ~Monthly 8x [E] | vCPU / RAM (1x) | Disk |
|---|---|---|---|---|---|---|---|---|
| AMD MI300X | 192 GB | 1x, 8x | **$2.59** | $20.72 | $1,891 | $15,126 | 20 / 240 GiB | 720 GiB boot + 5 TiB scratch NVMe |
| AMD MI325X | 256 GB | 1x, 8x | $3.80 | $30.40 | $2,774 | $22,192 | 20 / 164 GiB | 720 GiB + 5 TiB |
| NVIDIA H100 | 80 GB | 1x, 8x | $4.41 | $35.28 | $3,219 | $25,754 | 20 / 240 GiB | 720 GiB + 5 TiB |
| NVIDIA H200 | 141 GB | 1x, 8x | $4.47 | $35.76 | $3,263 | $26,105 | 24 / 240 GiB | 720 GiB + 5 TiB |
| NVIDIA L40S | 48 GB | 1x only | $1.57 | n/a | $1,146 | n/a | 8 / 64 GiB | 500 GiB |
| NVIDIA RTX 6000 Ada | 48 GB | 1x only | $1.57 | n/a | $1,146 | n/a | 8 / 64 GiB | 500 GiB |
| NVIDIA RTX 4000 Ada | 20 GB | 1x only | $0.76 | n/a | $555 | n/a | 8 / 32 GiB | 500 GiB |

### 1.2 Spot GPU Droplets (public preview, interruptible)

Spot droplets get at least 10 minutes' notice before reclaim. "Pricing is locked at creation." [V]

| GPU | $/GPU-hr | 8x $/hr | Region |
|---|---|---|---|
| AMD MI350X | $3.00 | $24.00 | ATL1, RIC1 |
| AMD MI355X | $4.50 | $36.00 | MEM1 |
| NVIDIA B300 (air- or liquid-cooled) | $6.17 | $49.36 | RIC1 (air), MKC1 (liquid) |

### 1.3 Reserved pricing (12-month contract, "Contact sales")

Source: https://www.digitalocean.com/pricing/gpu-droplets [V]

| GPU | $/GPU-hr |
|---|---|
| MI300X | **$1.91** |
| MI325X | $2.88 |
| H100 | $3.26 |
| H200 | $3.40 |
| MI350X | $4.76 |
| B300 | $7.94 |

Contract-only sizes: MI350X and B300, 1x and 8x. [V]

### 1.4 Billing gotchas

Sources:
- https://docs.digitalocean.com/products/droplets/details/pricing/ [V]
- https://www.digitalocean.com/pricing/gpu-droplets [V]

- Billing is per second.
- The minimum charge differs by source: the docs say 60 seconds or $0.01, and the pricing page says 5 minutes. [V conflict]
- **A powered-off GPU Droplet is still billed. Only destroying it stops charges.** Scaling to zero therefore means destroy and re-create, or a DOKS autoscaler that scales the pool to 0.
- Resizing GPU Droplets is not supported.

### 1.5 Regions and US data residency

Source: https://docs.digitalocean.com/products/droplets/details/gpu-availability/ [V]

| Region | Location | On-demand GPUs |
|---|---|---|
| **NYC2** | New York, US | H100, H200, MI325X |
| **ATL1** | Atlanta, US | MI300X, MI325X, H200. MI350X as spot or contract. |
| **SFO3** | San Francisco, US | MI325X |
| RIC1 | Richmond, US | B300 spot, MI350X spot. MI350X and B300 by contract. |
| MKC1 | Kansas City, US | B300 spot (liquid-cooled) and contract |
| MEM1 | Memphis, US | MI355X spot |
| TOR1 | Toronto, **Canada** | H100, MI325X, **L40S, RTX 4000 Ada, RTX 6000 Ada (the only region with these)** |
| AMS3 | Amsterdam, **Netherlands** | H100 |

**Implication.** For US-only residency, use ATL1 as primary (cheapest MI300X) and NYC2 as secondary or DR (H100/H200/MI325X). You cannot buy a cheap 20-48 GB GPU in a US region. Small models (embeddings, gpt-oss-20b) must go on CPU or share a big GPU.

### 1.6 Limits, quota and access

Sources:
- https://docs.digitalocean.com/products/droplets/details/limits [V]
- https://docs.digitalocean.com/platform/resource-limits/ [V via search summary]

- GPU network throughput is 25 Gbps over VPC and 10 Gbps over public connections.
- Non-GPU Droplets do not support jumbo frames, so GPU-to-CPU VPC traffic uses an MTU of 1,500.
- Multi-node GPU setups must be enabled by DO support.
- Powering 8x droplets on and off can be slow. On the AI/ML image on 8x droplets, journald does not start on boot.
- The default GPU quota is not documented [U]. Request an increase in Control Panel > Resource Limits > "Request an increase". A one-time prepayment raises the trust tier fastest.
- The 8x H100 slug is `gpu-h100x8-640gb`.

### 1.7 GPU worker nodes in DOKS (managed Kubernetes)

Source: https://docs.digitalocean.com/products/kubernetes/details/supported-gpus/ [V]

- **On-demand slugs:**

  | GPU | 1x slug | 8x slug |
  |---|---|---|
  | MI300X | `gpu-mi300x1-192gb` | `gpu-mi300x8-1536gb` |
  | MI325X | `gpu-mi325x1-256gb` | `gpu-mi325x8-2048gb` |
  | H100 | `gpu-h100x1-80gb` | `gpu-h100x8-640gb` |
  | H200 | `gpu-h200x1-141gb` | `gpu-h200x8-1128gb` |
  | L40S | `gpu-l40sx1-48gb` | n/a |
  | RTX 4000 Ada | `gpu-4000adax1-20gb` | n/a |
  | RTX 6000 Ada | `gpu-6000adax1-48gb` | n/a |

  MI350X and B300 are by contract only.
- **Spot slugs** exist for MI350X, MI355X and B300, for example `gpu-mi350x1-288gb-spot` and `gpu-b300x8-2304gb-spot`.
- GPU nodes cost the same per second as GPU Droplets (https://docs.digitalocean.com/products/kubernetes/details/pricing).
- **Autoscaling:** the cluster autoscaler can scale on-demand GPU pools **to zero**. Spot pools can only be held or reduced.
- A cluster with a GPU pool must also have at least one CPU pool.
- NVIDIA nodes get the `nvidia.com/gpu:NoSchedule` taint automatically.
- **AMD on DOKS 1.36.0-do.0 and later:** ROCm is not installed on AMD nodes, so container images must bundle ROCm. On DOKS 1.37 and later, the ROCm device plugin must be enabled explicitly.
- High-speed multi-node networking (8x Mellanox 400GbE) is available for 8x H100 by contract only.

### 1.8 Bare-metal GPUs

Sources:
- https://www.digitalocean.com/products/bare-metal-gpus [V]
- https://docs.digitalocean.com/products/bare-metal-gpus/concepts/gpu-product-comparison/ [V]

- Single-tenant, no virtualization, root access, no IPMI.
- Every server has 8 GPUs, 2 Xeon CPUs, 2,048 GiB RAM and 61.44 TiB NVMe.

  | GPUs | Total VRAM | CPUs |
  |---|---|---|
  | 8x H100 | 640 GB | 2x Xeon 8468 |
  | 8x H200 | 1,128 GB | 2x Xeon 8592+ |
  | 8x MI300X | 1,536 GB | 2x Xeon 8568Y |

- Networking: up to 400 Gbps private, up to 40 Gbps public, RDMA up to 3.2 Tbps.
- **Contract only.** No public price. Billed through a Paperspace account.
- **No default firewall.**
- Regions: the product page says NYC1 and AMS3. The docs availability page says NYC3, AMS3 and ATL1. [V conflict]
- Bare metal is **not** named on the HIPAA-eligible list. [U] Overkill until about 100+ heavy agents.

---

## 2. DO managed AI offerings vs "our own model on our own server"

### 2.1 Product comparison

| Offering | What it is | Tenancy | Data terms | HIPAA-eligible? | Meets "own model, own server"? |
|---|---|---|---|---|---|
| **GPU Droplet + your own vLLM** | A VM in your account with dedicated GPU passthrough. You run everything. | GPUs dedicated. The VM runs on shared infrastructure. | Your data stays on your VM and volumes. The DPA applies. | **Yes** (GPU Droplets) [V] | **Yes**: the cleanest fit |
| **1-Click Models** (Marketplace "1-Click Inference Ready - Single GPU") | A GPU Droplet image with a `vllm-openai` container (vLLM 0.19.1). It runs `run_model.sh` and pulls a model from Hugging Face. | Same as a GPU Droplet | Same as a GPU Droplet | **Yes**: "Inference Engine: 1-Click Models" is listed [V] | **Yes**. Its endpoints on port 8000 have **no authentication by default**, so firewall them. [V] |
| **Inference Hub: Dedicated Inference** (public preview) | Managed vLLM on dedicated GPUs, Kubernetes-native, supports scale to zero | "Dedicated GPUs" (the page does not say "single-tenant") | Private VPC endpoint by default. Public endpoint is off by default. Access keys are created automatically. | **Not listed** [V] | Partly. The model and GPUs are yours, but DO operates it. It is in preview and not covered by the BAA. |
| **Inference Hub: Serverless Inference** | Shared per-token API (gpt-oss-120b, DeepSeek V4.x, GLM-5.3, Kimi, MiniMax, ...) | Multi-tenant | No training on your data. Inputs and outputs are not stored on DO infrastructure, except Signals traces, which are stored in a US region. | **Not listed** [V] | **No** |
| **Bare metal** | A physical 8-GPU server | Single-tenant | Same as above | Not listed [U] | Yes, but you need a contract |

Sources:
- Dedicated Inference how-to: https://docs.digitalocean.com/products/inference-hub/how-to/use-dedicated-inference/ [V]
- Inference Hub features: https://docs.digitalocean.com/products/inference-hub/details/features [V]
- Inference Hub pricing: https://docs.digitalocean.com/products/inference-hub/details/pricing/ [V]
- AI data privacy: https://docs.digitalocean.com/products/inference/details/data-privacy/ [V]
- 1-Click Inference Ready catalog page: https://docs.digitalocean.com/products/marketplace/catalog/1-click-inference-ready-single-gpu/ [V]
- 1-Click Models: https://docs.digitalocean.com/products/marketplace/1-click-models/ [V]

### 2.2 Dedicated Inference details

These notes cover pricing, regions and model support.

**Price per GPU-hour, with no management fee listed:**

| GPU | 1x $/hr | 8x $/hr |
|---|---|---|
| MI300X | $2.59 | $20.70 |
| MI325X | **$2.98** | $23.82 |
| H100 | $4.41 | **$30.32** |
| H200 | $4.47 | $35.78 |
| MI350X | $6.89 | n/a |
| B300 | $10.39 | $83.10 |

Some of these are cheaper than the plain droplet prices, for example MI325X and 8x H100. [V]

**Regions:** ATL1, NYC2 and TOR1 only. [V]

**Model sources and limits:**
- You can bring your own model from Hugging Face or Spaces.
- Weights must be Safetensors.
- Only some architectures are supported (for example `Qwen2ForCausalLM` and `Qwen3ForCausalLM`). [V]

**Use it for:** a non-PHI pilot, and only if DO adds it to the BAA list. [U]

### 2.3 Serverless prices for reference (per 1M input / output tokens)

| Model | $/1M input | $/1M output |
|---|---|---|
| gpt-oss-120b | $0.10 | $0.70 |
| DeepSeek V4 Flash 0731 | $0.14 | $0.28 |
| DeepSeek V4.1 Flash | $0.30 | $1.20 |
| GLM-5.3 Flash | $0.15 | $0.50 |
| MiniMax M3.1-Flash | $0.15 | $0.60 |
| Kimi K2.6 | $0.95 | $4.00 |

All are multi-tenant. Source: https://docs.digitalocean.com/products/inference-hub/details/pricing/ [V]

### 2.4 Compliance

**BAA and HIPAA**

Sources:
- https://www.digitalocean.com/trust/hipaa-at-do [V]
- https://www.digitalocean.com/blog/host-ephi-on-select-digitalocean-products (dated 2024-07-01) [V]

- DO **does sign a BAA**. New customers contact Sales. Existing customers contact Support or their Customer Success representative.
- **HIPAA-eligible products:**
  - 1-Click Models
  - Droplets, **GPU Droplets**, **Kubernetes**
  - Managed MySQL and PostgreSQL
  - Firewalls, Load Balancers, Reserved IPs, VPC
  - **Spaces**, **Volumes**
  - Container Registry, Custom Images
  - Droplet Backups, Volume Snapshots
  - Monitoring
- **Not listed:** Gradient/Inference Hub (serverless, dedicated, agents), other managed DB engines (Valkey/Redis, MongoDB, Kafka, OpenSearch) and App Platform.
- The customer must put ePHI **only** in eligible products. The customer also owns encryption, backups and access management.
- [S/U] A third party (accountablehq.com) says the BAA is a non-negotiable standard form and requires a Standard or Premium support plan. DO's current page does not state the support-plan requirement. Confirm with Sales.

**Certifications**

Sources:
- https://www.digitalocean.com/trust [V]
- https://www.digitalocean.com/trust/certification-reports [V]

- DO holds: **SOC 2 Type II** and SOC 3 Type II (auditor Schellman), Global PRP, CSA STAR Level 1 (self-assessment), PCI-DSS SAQ-A and CIS Benchmarks.
- Data centers have ISO 27001 and other certifications, which vary by facility.
- The page does not mention DO-level ISO 27001, 27017 or 27018.
- SOC reports are available at https://cloud.digitalocean.com/trust/security-reports.

**DPA**

Source: https://www.digitalocean.com/legal/data-processing-agreement (last updated 2026-10-14) [V]

- The DPA is an addendum to the Terms of Service.
- Subprocessors are covered by a general authorization with 30 days' notice to object.
- The DPA makes **no data-residency commitment**. Residency comes only from your choice of region and from keeping ePHI out of global services.

### 2.5 Regulatory items to check with counsel [U]

- HIPAA applicability depends on whether YesFig is a business associate of health plans for the health/ACA lines.
- ACA marketplace (EDE) agents are bound by CMS privacy and security agreements.
- Insurers and agencies fall under GLBA and state insurance data-security laws (NAIC Model #668 states).
- These rules apply to the PII the lead-qualification agent handles, whatever the hosting choice.

---

## 3. Open-weight models for agentic tool use (December 2026)

The VRAM figures are **[E]** weights-only estimates:
- FP8 is about 1 byte per parameter. INT4/MXFP4/NVFP4 is about 0.55 byte per parameter.
- Add 20-50% for KV cache at useful concurrency.

### 3.1 Haiku-class candidates that fit one DO GPU

| Model | Total / active | License | Context | Vision | VRAM (FP8 / 4-bit) [E] | Fits on 1x | Tool-use evidence (model card) |
|---|---|---|---|---|---|---|---|
| **Qwen3.6-35B-A3B** (Apr 2026) | 35B / 3B MoE | **Apache-2.0** | 262K native, 1.01M with YaRN | Yes (image, video) | ~36 GB / ~20 GB | H100, H200, MI300X | SWE-bench Verified 73.4, Terminal-Bench 2.0 51.5, TAU3-Bench 67.2, MMLU-Pro 85.2 |
| **Qwen4-35B-A3B** (Dec 2026, new) | 35B / 3B, plus 20B n-gram embedding and 2B MTP. About 57B on disk. | **Apache-2.0** | 1,048,576 native | Yes | ~57 GB / ~30 GB | H100 (tight), H200, MI300X | GPQA-D 86.9, Deep SWE 61.8. No BFCL or tau score published. |
| **Qwen3.6-27B** (dense) | 27B | **Apache-2.0** | 262K, up to 1.01M | Yes | ~28 GB / ~15 GB | any | SWE-bench Verified 77.2, Terminal-Bench 2.0 59.3 |
| **Qwen3.8-27B** (dense, Aug 2026) | 27B | **Apache-2.0** | 262K, up to 1M | Yes | ~28 GB / ~15 GB | any | SWE-bench Pro 61.7, Terminal-Bench 2.1 73.0 |
| **gpt-oss-120b** (Aug 2025) | 117B / 5.1B | **Apache-2.0** plus the gpt-oss usage policy | 128K [U, not on card] | **No** (text only) | ~65 GB as shipped in MXFP4 | H100 80 GB, MI300X | Function calling, browsing, Python. Reasoning effort low/med/high. Requires the harmony format. |
| gpt-oss-20b | 21B / 3.6B | Apache-2.0 | 128K [U] | No | ~16 GB | any | Lightweight router or classifier |
| **Gemma 4 31B** (dense) | 30.7B | **Apache-2.0** (first Gemma under Apache) | 256K | Image | ~31 GB | any | tau2 average 76.9, LiveCodeBench v6 80.0, MMLU-Pro 85.2 |
| Gemma 4 26B-A4B | 25.2B / 3.8B | Apache-2.0 | 256K | Image | ~26 GB | any | tau2 68.2 |
| **Mistral Small 4** (Mar 2026) | 119B / 6B | **Apache-2.0** | 256K | Image | ~119 GB / ~65 GB | **MI300X, MI325X** (FP8). Mistral's stated minimum is 4x H100 or 2x H200. | Agentic and hybrid reasoning. No BFCL or tau score published. |
| **Nemotron 3.5 Super VL** | 120B / 12B | **OpenMDW-1.1** (permissive) [V via the HF card and NVIDIA LLM-info page] | Up to 1M | Image, video | ~120 GB / NVFP4 ~65 GB | MI300X or H200 (FP8). NVIDIA's reference is 4x H100 in BF16. | tau2 retail 69.2, airline 76.5, telecom 73.2. SWE-bench Verified 71.1. Terminal-Bench 2.1 60.7. |
| Meta Muse Glimmer (Aug 2026) | 30B dense | Apache-2.0 [S] | ? | ? | ~30 GB | any | Secondary sources only. Llama 4 was the last Llama. |

Sources:
- https://huggingface.co/Qwen/Qwen3.6-35B-A3B [V]
- https://huggingface.co/Qwen/Qwen4-35B-A3B [V]
- https://huggingface.co/Qwen/Qwen3.6-27B [V]
- https://huggingface.co/Qwen/Qwen3.8-27B [V]
- https://huggingface.co/openai/gpt-oss-120b [V]
- https://huggingface.co/google/gemma-4-31B-it [V]
- https://mistral.ai/news/mistral-small-4/ [V]
- https://huggingface.co/nvidia/NVIDIA-Nemotron-3.5-Super-VL-120B-A12B-BF16 [V]
- https://www.nvidia.com/en-us/ai-data-science/foundation-models/nemotron/llm-info/ [S]
- Muse Glimmer: https://www.phoronix.com/news/Meta-Muse-Glimmer [S]

### 3.2 Bigger models that need an 8x droplet ("Sonnet-class" escalation tier)

| Model | Total / active | License | Context | Vision | VRAM [E] | DO fit | Tool-use evidence |
|---|---|---|---|---|---|---|---|
| **Qwen3.5-397B-A17B** | 397B / 17B | **Apache-2.0** | 262K, up to 1.01M | Yes | FP8 ~400 GB | 8x H100, 8x H200 or 8x MI300X | **BFCL-V4 72.9, TAU2 86.7**, SWE-bench Verified 76.4, Terminal-Bench 2 52.5 |
| **GLM-5.3-Flash** (Aug 2026) | 320B / 18B | **MIT** | ≥300K (eval setting) | Yes (native multimodal) | FP8 ~320 GB | 8x H100 or larger | Deep SWE 63.4. vLLM parser `glm47`. |
| **DeepSeek-V4-Flash** (Apr 2026) | 284B / 13B | **MIT** | 1M | No | FP4 and FP8 mixed, ~160 GB [E] | 8x, or maybe 1x MI325X/B300 [U] | SWE-bench Verified 79.0 (Max), Terminal-Bench 2.0 56.9 |
| DeepSeek-V4.1-Flash | 552B backbone (763B on Hub) / 8-16B | MIT | 1M | Yes | FP8 ~760 GB | 8x H200 or 8x MI300X | Terminal-Bench 2.1 90.6 (max effort) |
| Kimi K2.6 | 1T / 32B | "Modified MIT". K2's version required attribution above 100M MAU or $20M/month revenue [U for K2.6]. | 256K | Yes | Native INT4, ~600 GB | 8x H200 or 8x MI300X | SWE-bench Verified 80.2, Terminal-Bench 2.0 66.7 |
| MiniMax M3 / M3.1-Flash | ~428B / 23B | **"minimax-community" (restrictive)**: notice to MiniMax for commercial use, written authorization above $20M revenue, "Built with MiniMax M3" attribution, military use banned | 1M | Yes | ~252 GB | 8x | **Avoid** for licensing reasons |
| Kimi K3 (Jul 2026) | 2.8T | Custom "Kimi K3 License" [S] | 1M | Yes | ~1.56 TB | 8x MI325X or 8x B300 only | Impractical |
| Qwen3.8-2.4T-A95B "Max" | 2.4T / 95B | Custom Qwen3.8-Max license with a $50M-revenue clause for MaaS / work-assistant products. Internal use is excluded from that clause. [S] | | | >1.2 TB | | Impractical |
| Llama 4 Scout / Maverick | 109B / 17B, 400B / 17B | Llama 4 Community License | | Yes | | | BFCL V4 37.3% (Maverick). **Weak at tool use. Skip.** |

Sources:
- https://huggingface.co/Qwen/Qwen3.5-397B-A17B [V]
- https://huggingface.co/zai-org/GLM-5.3-Flash [V]
- https://huggingface.co/deepseek-ai/DeepSeek-V4-Flash [V]
- https://huggingface.co/deepseek-ai/DeepSeek-V4.1-Flash [V]
- https://huggingface.co/moonshotai/Kimi-K2.6 [V]
- https://huggingface.co/MiniMaxAI/MiniMax-M3/raw/main/LICENSE [V]
- M3.1-Flash: https://technode.com/2026/10/23/minimax-releases-open-weights-for-428-billion-parameter-m3-1-flash-model/ [S]
- Kimi K3: https://simonwillison.net/2026/Jul/27/kimi-k3/ [S]
- Qwen3.8 Max license: https://www.eweek.com/news/alibaba-qwen3-8-27b-license-apac-china/ [S]

### 3.3 BFCL note

The BFCL V4 leaderboard was last updated 2026-04-12 and does not track most 2026 open models. Source: https://gorilla.cs.berkeley.edu/leaderboard.html and data_overall.csv [V]

Reference points:

| Model | BFCL V4 overall |
|---|---|
| Claude Haiku 4.5 (FC) | 68.70% |
| GLM-4.6 (FC thinking) | 72.38% |
| Kimi-K2-Instruct | 59.06% |
| Qwen3-235B-A22B-2507 | 52.15% |
| Qwen3-30B-A3B-2507 (FC) | 41.39% |
| Llama-4-Maverick | 37.29% |

**Do not choose on public benchmarks.** Build YesFig's own golden task set (section 8).

### 3.4 Recommendation per phase

| Phase | Agents | Workhorse ("Haiku-class") | Escalation tier | Notes |
|---|---|---|---|---|
| **P0: now** | 8 | Stay on Haiku 5.5 | | Rent 1 GPU only for eval runs, then **destroy** it. A powered-off droplet still bills. |
| **P1: pilot** | 8-30 | **Qwen3.6-35B-A3B-FP8** (vision for game-QA screenshots, Apache-2.0) on 1x H100 (NYC2) or 1x MI300X (ATL1). Alternative: gpt-oss-120b for text-only agents. | Keep Haiku/Sonnet via LiteLLM for non-sensitive agents | Move PII/PHI agents first: lead qualification, then finance. |
| **P2: scale** | 30-100+ | Qwen3.6-35B-A3B, or Qwen4-35B-A3B once it proves stable (it shipped Dec 2026; give it 4-8 weeks of vLLM maturity), on 3-5 single GPUs in DOKS | **Qwen3.5-397B-A17B** (Apache-2.0) or GLM-5.3-Flash / DeepSeek-V4-Flash (MIT) on one 8x MI300X node (reserved about $11.2k/month) for code review, finance analysis and hard delegation | Add embeddings and reranker on CPU (section 7). |

**Licensing filter for an insurance company:**
- Prefer Apache-2.0 and MIT models: Qwen, gpt-oss, Gemma 4, Mistral Small 4, GLM-5.3-Flash and DeepSeek.
- OpenMDW (Nemotron) is permissive. Have legal glance at it.
- Avoid MiniMax because of the revenue gates and attribution. Avoid Kimi K3 and Qwen3.8-Max because of custom licenses.

---

## 4. Serving stack

### 4.1 Engine choice

- **vLLM: recommended.**
  - Latest release v0.35.0 (2026-12-08): https://github.com/vllm-project/vllm/releases [V]
  - OpenAI-compatible `/v1/chat/completions` and `/v1/responses`.
  - Prefix caching, structured outputs, tool parsers, Prometheus `/metrics`.
  - Official ROCm images: `vllm/vllm-openai-rocm:v0.35.0` (ROCm 10.1). CUDA images: `vllm/vllm-openai:v0.35.0` (CUDA 13.2).
  - The ROCm wheels support MI300 and MI325X (gfx942) and MI350 and MI355X (gfx950). MI350 needs ROCm 7.0 or later. The ROCm wheels are Python 3.14 only. AMD's own `rocm/vllm` images are deprecated in favor of the official ones.
  - Source: https://docs.vllm.ai/en/latest/getting_started/installation/gpu/ [V]
  - DO's own Dedicated Inference and 1-Click image also run vLLM. [V]
- **SGLang:** v1.0.0 (2026-12-04) [V]. Strong for prefix-heavy agent loops (RadixAttention). Model cards give SGLang commands with the same parser names. A good second option. Benchmark both.
- **TGI:** **maintenance mode.** Hugging Face itself recommends vLLM or SGLang: https://github.com/huggingface/text-generation-inference (README, repo archived) [V]. Do not adopt.
- **Ollama / llama.cpp:** fine for laptops and dev. They lack the continuous batching, paged KV and multi-tenant throughput needed for 30-100 agents. [General knowledge, U]

### 4.2 Tool-call parsers (`--enable-auto-tool-choice --tool-call-parser X`)

Source: https://docs.vllm.ai/en/latest/features/tool_calling/ [V]

| Model family | Parser |
|---|---|
| Qwen3.6, Qwen3.5 and Nemotron 3.5 (per their model cards) | `qwen3_coder` |
| Qwen3-Coder (per the vLLM docs) | `qwen3_xml` |
| **Qwen4** | `qwen4` |
| **gpt-oss** | `openai` |
| **GLM-4.7, GLM-5.x and GLM-5.3-Flash** | `glm47` |
| GLM-4.5/4.6 | `glm45` |
| **DeepSeek-V4-Flash/Pro** | `deepseek_v4` |
| DeepSeek-V4.1-Flash | `deepseek_v41` |
| DeepSeek V3, V3.1, V3.2 | `deepseek_v3`, `deepseek_v31`, `deepseek_v32` |
| Kimi | `kimi_k2`, `kimi_k3` |
| Mistral | `mistral` |
| Llama 4 | `llama4_pythonic` |

Reasoning parsers: `qwen3` for Qwen, and `nemotron_v3` for Nemotron 3.5.

**tool_choice behavior** [V]:
- `required` and named tool choice are constrained by structured outputs, so schema-valid arguments are guaranteed.
- `auto` pins argument schemas only for tools marked `strict: true`, or with `--tool-strict-level parameter`.
- **Recommendation:** set `--tool-strict-level parameter` for agents.

### 4.3 Example launch (Qwen3.6 on 1x H100) [E, adapted from the model card]

The `--api-key` value is read from a secret file. Do not paste the key into the command or shell history.

```
docker run --gpus all --ipc=host -p 10.x.x.x:8000:8000 \
  -v /mnt/scratch/hf:/root/.cache/huggingface \
  vllm/vllm-openai:v0.35.0 \
  --model Qwen/Qwen3.6-35B-A3B-FP8 --served-model-name fig-workhorse \
  --max-model-len 131072 --gpu-memory-utilization 0.92 \
  --enable-auto-tool-choice --tool-call-parser qwen3_coder --reasoning-parser qwen3 \
  --tool-strict-level parameter --enable-prefix-caching \
  --api-key "$(cat /etc/vllm/key)"
```

Bind the port to the VPC IP only.

### 4.4 Throughput reference (SemiAnalysis InferenceX)

Workload: gpt-oss-120b, vLLM, FP4, single-turn chat with 8k input / 1k output tokens. "Tokens/s per GPU" appears to be total input+output tokens [S]. The source calls itself "unofficial ... may be out of date".

| GPU | @30 tok/s per user | @50 tok/s per user | @100 tok/s per user | Peak |
|---|---|---|---|---|
| H100 | n/a | **8,973** | 5,863 | 10,284 |
| H200 | 12,300 | **9,319** | 6,346 | 13,091 |
| MI300X | 10,570 | **8,067** | 4,659 | 11,449 |
| B200 (for reference, @125 tok/s per user) | | | | 24,821 |

Sources:
- https://inferencex.semianalysis.com/run/gptoss-120b-on-h100 [S]
- https://inferencex.semianalysis.com/run/gptoss-120b-on-h200 [S]
- https://inferencex.semianalysis.com/run/gptoss-120b-on-mi300x [S]

Reading this [E]:
- About 9k total tokens/s at an 8:1 input-to-output ratio is about 1k output tokens/s.
- That is about **20 concurrent decoding streams at 50 tok/s each per GPU**.
- MoE models with about 3B active parameters (Qwen3.6-35B-A3B) should land in the same range.
- Dense 27-31B models (Qwen3.6-27B, Gemma 4 31B) will be several times slower per GPU. **Benchmark on DO with `vllm bench serve` before committing.**

---

## 5. Sizing and cost vs Haiku 5.5

### 5.1 Haiku 5.5 list price (verified)

Source: https://platform.claude.com/docs/en/about-claude/pricing [V]

| Item | Price per 1M tokens |
|---|---|
| Input (prompts ≤100K tokens) | $0.10 |
| Output (prompts ≤100K tokens) | $0.50 |
| Cache read | $0.01 |
| 5-minute cache write | $0.125 |
| Input / output for prompts over 100K tokens | $0.50 / $2.50 |

- US-only inference (`inference_geo: "us"`) costs **1.1x**.
- Batch costs 50% less.

### 5.2 Assumptions [E]

**Token profiles per agent per day:**

| Profile | Input | Output |
|---|---|---|
| Light | 2M | 0.2M |
| **Typical (tool-heavy)** | **5M** | **0.5M** |
| Heavy | 20M | 2M |

For example, 10 tasks/day × 30 tool calls × about 17K tokens re-sent per call is about 5M input per day.

**GPU capacity:**
- One GPU sustains about 8-9k total tokens/s at about 50 tok/s per user (section 4.4).
- Plan for **30-50% average utilization**, because agent traffic is bursty. That is about 6.3-12B tokens per GPU per month.
- One GPU therefore serves about **38-70 typical agents** on average load. Peak concurrency (about 20 streams per GPU) usually binds first.
- Add +1 GPU for HA once agents run production work.

### 5.3 Monthly cost

| Fleet | Haiku 5.5, typical, no cache / 70% cache hits | Haiku, heavy, no cache / 70% cache | Self-host GPUs needed (incl. HA) | DO cost on demand | DO cost 12-month reserved |
|---|---|---|---|---|---|
| 8 agents | **$180 / $104** | $720 / $418 | 1 (no HA) to 2 | MI300X $1,891, or 2x $3,782. H100 $3,219. | MI300X $1,394-2,788 |
| 30 agents | **$675 / $392** | $2,700 / $1,566 | 2 | 2x MI300X **$3,782**. 2x H100 $6,438. | 2x MI300X $2,788 |
| 100 agents | **$2,250 / $1,305** | **$9,000 / $5,220** | Typical: 3-4. Heavy: 6-7 single GPUs or one 8x node. | Typical: 4x MI300X **$7,564**. Heavy: 8x MI300X $15,126. | Typical: 4x $5,576. Heavy: 8x **$11,154**. |
| Escalation 8x node (optional) | n/a | n/a | 1x 8-GPU | 8x MI300X $15,126; 8x H100 $25,754 | 8x MI300X $11,154 |

Add 1.1x to the Haiku numbers if you pin `inference_geo: "us"`.

Not included in the DO numbers:
- Control-plane costs: a CPU droplet for LiteLLM, Postgres, monitoring and a NAT gateway, roughly $100-300 per month [E/U].
- Volumes and Spaces, at about $5/month per 250 GB Spaces tier [U].
- **Engineering time.** About 0.25-0.5 FTE for MLOps is realistic [E].

### 5.4 Break-even [E]

**Blended Haiku price** at a 10:1 input-to-output ratio:
- No cache: **$0.136 per 1M tokens**.
- 70% cache hits: **$0.079 per 1M tokens**.

**Tokens per month needed to match Haiku spend:**

| Option | Monthly cost | vs no-cache Haiku | Sustained load needed | Share of capacity | vs cache-heavy Haiku |
|---|---|---|---|---|---|
| 1x MI300X on demand | $1,891 | 13.9B tokens/month | about 5.35k tok/s, 24/7 | about **66%** of measured capacity | 23.9B tokens/month, more than one GPU can do |
| 1x MI300X reserved | $1,394 | 10.2B tokens/month | about 3.9k tok/s | about 49% | 17.6B tokens/month, about 84% of capacity |
| 1x H100 on demand | $3,219 | 23.6B tokens/month | about 9.1k tok/s | above 100% | Never breaks even |

**Conclusion:**
- With Haiku 5.5 at $0.10/$0.50 and good prompt caching, self-hosting on DO **does not beat the API on price**.
- Break-even needs reserved MI300X GPUs kept at 50% or more utilization **and** a no-cache comparison.
- The realistic cost of the "own servers" mandate:
  - about **$1.9k-3.8k per month at 8-30 agents**, against $100-700 on Haiku.
  - about **$5.6k-11k per month at 100 agents**, against $1.3k-9k on Haiku.
- Budget for it as a **data-protection cost**.
- Lower it by:
  - moving sensitive agents first;
  - packing several small models on one MI300X (192 GB);
  - using reserved AMD GPUs;
  - running batch work (SEO drafts, research) in scheduled windows, with DOKS scaling to zero.

---

## 6. Secure deployment on DigitalOcean

### 6.1 Target architecture

- All GPU nodes in **one VPC** in ATL1 or NYC2.
- **No public endpoint** on vLLM.
- LiteLLM (or the agent runtime) is the only client.

Sources:
- VPC: https://docs.digitalocean.com/products/networking/vpc/details/features/ [V]
- Firewalls: https://docs.digitalocean.com/products/networking/firewalls/ [U, not fetched]

### 6.2 Checklist

**1. Network**
- Use a DO **VPC**. VPCs are unreachable from the internet and from other VPCs [V].
- Use a **VPC NAT Gateway** for outbound traffic (HF downloads, apt). It has a static egress IP [V].
- Use **Cloud Firewalls** (free; HIPAA-eligible [V]). Allow inbound 8000 only from the LiteLLM droplet's VPC IP. Allow SSH only from a Tailscale or WireGuard subnet.
- Bind vLLM to the VPC interface.
- Bare metal has **no default firewall** [V]. Configure one yourself.
- Admin access: **Tailscale** (subnet router on a small droplet) or WireGuard. Do not expose port 22 publicly.

**2. TLS**
- VPC traffic encryption is not documented [U]. Treat the VPC as untrusted for PHI.
- Either terminate TLS on each vLLM node with an internal CA (Caddy or nginx sidecar), or run node-to-node traffic over a WireGuard or Tailscale mesh.
- On DOKS, use a service mesh or cert-manager.

**3. Authentication**
- Give each vLLM node an `--api-key` that only LiteLLM knows.
- **LiteLLM virtual keys** per agent, with budgets, rate limits and model allow-lists. Use a separate key for PHI-cleared agents.
- Restrict PHI-handling agents to self-hosted model groups only. That way a fallback to Claude cannot leak PHI. Configure fallbacks per model group carefully.

**4. Data at rest**
- **Volumes** are encrypted with LUKS, and their snapshots inherit it [V]: https://docs.digitalocean.com/products/volumes/details/features
- **Automated Droplet Backups are not encrypted at rest** [V]: https://docs.digitalocean.com/products/backups/details/limits/
- Whether local or scratch Droplet disks are encrypted is not documented [U]. Do not store PHI on GPU scratch disk.
- Keep prompt logs out of vLLM: do not enable request logging. Keep them out of LiteLLM too: set `turn_off_message_logging`, or send logs to encrypted Managed PostgreSQL, which is HIPAA-eligible.

**5. Model weights**
- Download from Hugging Face once with `hf download <repo> --revision <commit-sha>`. Pin the commit.
- Use **safetensors only**. Never load `.bin` or pickle files, and never set `--trust-remote-code` unless you have reviewed the code. Nemotron needs it.
- Verify the SHA-256 of each file against the Hub's LFS oid, which the `huggingface_hub` API returns with `files_metadata=True` [U, general knowledge].
- Mirror the weights to a **Spaces** bucket (HIPAA-eligible). Use a **per-bucket limited-access key** with read-only scope on GPU nodes [V]: https://docs.digitalocean.com/products/spaces/how-to/manage-access
- Spaces server-side encryption and SSE-C are **not documented** [U]. Weights are public data, so this is acceptable. Never put PHI in Spaces unless you encrypt it client-side.
- Pull the weights to the 5 TiB scratch NVMe at boot. That is a cold start of several minutes for about 70 GB [E].

**6. Monitoring**
- Scrape vLLM `/metrics` with Prometheus and Grafana [V]: https://docs.vllm.ai/en/latest/design/metrics/
- Key metrics:
  - `vllm:num_requests_running` / `vllm:num_requests_waiting`
  - `vllm:kv_cache_usage_perc`
  - `vllm:prefix_cache_hits` / `vllm:prefix_cache_queries`
  - `vllm:time_to_first_token_seconds`
  - `vllm:inter_token_latency_seconds`
  - `vllm:e2e_request_latency_seconds`
  - `vllm:prompt_tokens_total` / `vllm:generation_tokens_total`
- Add the NVIDIA DCGM exporter or the AMD device-metrics exporter [U].
- DO Monitoring is HIPAA-eligible [V].
- Alert on queue depth over N, KV usage over 90% and TTFT p95.
- Use vLLM's `/health_generate` endpoint (new in v0.35) for readiness probes [V].

**7. Autoscaling and scale-to-zero**
- DOKS GPU pools autoscale, including to zero [V].
- Standalone droplets need destroy and re-create via Terraform or `doctl`. **Power-off does not stop billing** [V].
- Keep at least one warm GPU for interactive agents. Run batch agents in scheduled windows.

**8. Backups and DR**
- The GPU nodes are cattle: the state is the image, the pinned model revision and the config. Store them in a Container Registry (HIPAA-eligible) and in Git.
- DR region: NYC2 when primary is ATL1, or the reverse. Pick a GPU type available in both: H200 or MI325X.
- Rehearse a cold start from Spaces.
- In LiteLLM, fall back to the second region. Only non-PHI groups may also fall back to Haiku.

**9. Supply chain**
- Pin the vLLM image by digest.
- Track vLLM security releases. v0.35 alone had 24 security PRs, including an auth-middleware `--root-path` bypass fix [V].

---

## 7. Embeddings and reranker

| Model | Details | License |
|---|---|---|
| **Qwen3-Embedding-0.6B / 4B / 8B** | 32K context. Dimensions: 0.6B → 1024 (MRL 32-1024), 4B → 2560, 8B → 4096. The 0.6B scores MTEB English v2 70.70 and multilingual 64.33. A matching **Qwen3-Reranker** family comes in 0.6B / 4B / 8B. | Apache-2.0 |
| bge-m3 / bge-reranker-v2-m3 | Mature multilingual dense, sparse and ColBERT retrieval | MIT / Apache [U, not re-verified this session] |

- Qwen3-Embedding is served by vLLM (`task="embed"`), **TEI** (cpu and gpu images) and sentence-transformers [V]: https://huggingface.co/Qwen/Qwen3-Embedding-0.6B
- **Hugging Face TEI** is still active (v1.10.1, 2026-12-02) [V].
- Secondary sources (Oct 2026) still rank Qwen3-Embedding-8B as the top open English MTEB model [S]: https://futureagi.com/blogs/best-embedding-models-2025

**Deployment [E]:**
- Run Qwen3-Embedding-0.6B and Qwen3-Reranker-0.6B with TEI on a CPU-optimized droplet, 8-16 vCPU, about $170-340/month [U]. That covers internal RAG at 8-30 agents.
- At 100+ agents, or with the 4B/8B embedding model, co-locate the embedder on the MI300X (192 GB leaves room) as a second vLLM process.
- No US small-GPU option exists (section 1.5).

---

## 8. Migration path (shadow, compare, switch per agent)

**1. Golden sets.** Build 50-200 tasks per agent from real traces, with expected tool-call sequences and rubric grading. Areas:
- operations delegation
- game-QA, including screenshots
- SEO
- lead qualification (synthetic PII only until the BAA is signed)
- code review
- finance
- research

Score these:
- tool-call validity
- task success
- p95 latency
- cost per successful task

**2. Shadow traffic.** Use LiteLLM **traffic mirroring**: add `silent_model` in `litellm_params`. Production Haiku requests are copied to the self-hosted model in the background, with no added latency [V]: https://docs.litellm.ai/docs/traffic_mirroring
- **Do not mirror PHI** until the self-hosted stack is under the BAA.
- LiteLLM also has auto-router shadow evaluations that grade responses with a rubric [S]: https://docs.litellm.ai/docs/auto_router/evaluate

**3. Offline replay.** Replay the golden sets against Qwen3.6-35B-A3B, gpt-oss-120b, Gemma 4 31B and Qwen4-35B-A3B. Use the same LiteLLM model alias so the agent code does not change.

**4. Switch per agent.** Point each agent's model alias (for example `fig-workhorse`) at the self-hosted group when it reaches parity on its golden set.

Suggested order:
1. Lead qualification and finance (the data-sensitivity win).
2. Operations and delegation.
3. Code review.
4. SEO and research (cheapest on Haiku and least sensitive, so move last).

Keep Haiku as a fallback **only** for non-PHI groups.

**5. Canary.** Use LiteLLM weighted routing at 5% → 25% → 100%, and watch the success rate per agent.

**6. Re-evaluate quarterly.** Open models change about every 2-3 months (Qwen3.5 → 3.6 → 3.8 → 4 within 2026). Pin revisions, and upgrade only through the golden-set gate.

---

## 9. Open items to confirm with DigitalOcean

1. The default GPU quota for a new team, and lead time for 2-8 GPUs in ATL1 or NYC2.
2. The BAA:
   - current form;
   - support-plan requirement;
   - whether **Dedicated Inference** and **bare metal** can be added to the covered products.
3. Whether GPU Droplet local and scratch disks are encrypted at rest. Whether VPC traffic is encrypted.
4. Reserved-pricing minimums: per GPU or per 8x node, and prepayment terms.
5. Spaces server-side encryption.
6. Bare-metal regions: NYC1 or NYC3. The product page and docs disagree.
