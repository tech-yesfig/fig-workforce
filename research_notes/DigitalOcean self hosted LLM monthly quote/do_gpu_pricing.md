# DigitalOcean GPU pricing and commercial terms for self-hosted LLM inference (vLLM), December 2026

Research date: 2026-12-14. Every page below was fetched on 2026-12-14. "Last verified" dates are the dates DigitalOcean (DO) prints on its own docs pages. All prices are USD.

How the monthly figures were worked out [E = my calculation]:
- DO publishes hourly prices only. It does not publish $/month totals for GPU Droplets.
- GPU Droplets have **no 672-hour monthly cap**. The pricing page says usage beyond 672 hours "is still billed per second". The 672-hour cap in the docs applies only to bundled CPU Droplet plans.
- So a 24/7 month is priced at **730 h** (average month). A 31-day month is 744 h.
- An AI summary of the pricing page also showed 672-hour totals (for example $2,963.52 for 1x H100). **Do not quote those.** They understate a 24/7 bill.

---

## 1. Every current GPU Droplet type: slug, specs, on-demand price, regions

### Takeaway
DO sells seven GPU types on demand. Only four come in both 1x and 8x sizes: MI300X, MI325X, H100 and H200. MI350X, MI355X and B300 are sold only as spot or under contract. DO does not offer B200.

In US regions, the cheapest on-demand GPU is the 1x MI300X: $2.59/GPU-hr, about $1,891 a month, ATL1 only. Next are the 1x MI325X at $3.80 (NYC2, ATL1, SFO3), the 1x H100 at $4.41 (NYC2) and the 1x H200 at $4.47 (NYC2, ATL1).

### Cited findings

**On-demand prices and specs.** The pricing page states "New pricing is effective as of August 1, 2026."
- Source: [DO GPU Droplet pricing](https://www.digitalocean.com/pricing/gpu-droplets) (fetched 2026-12-14)
- Hourly prices cross-checked against [DO Droplet pricing docs](https://docs.digitalocean.com/products/droplets/details/pricing/) (verified 10 Dec 2026)
- Slugs from [DOKS supported GPUs](https://docs.digitalocean.com/products/kubernetes/details/supported-gpus/) (verified 10 Dec 2026)

| GPU | 1x slug | 8x slug | VRAM/GPU | vCPU / RAM (1x) | Boot / scratch disk | Included transfer | $/GPU-hr | 1x $/mo (730 h) [E] | 8x $/hr | 8x $/mo (730 h) [E] |
|---|---|---|---|---|---|---|---|---|---|---|
| AMD MI300X | `gpu-mi300x1-192gb` | `gpu-mi300x8-1536gb` | 192 GB | 20 / 240 GiB | 720 GiB NVMe / 5 TiB NVMe | 15,000 GiB | **$2.59** | $1,890.70 | $20.72 | $15,125.60 |
| AMD MI325X | `gpu-mi325x1-256gb` | `gpu-mi325x8-2048gb` | 256 GB | 20 / 164 GiB | 720 GiB / 5 TiB | 15,000 GiB | $3.80 | $2,774.00 | $30.40 | $22,192.00 |
| NVIDIA H100 | `gpu-h100x1-80gb` | `gpu-h100x8-640gb` | 80 GB | 20 / 240 GiB | 720 GiB / 5 TiB | 15,000 GiB | $4.41 | $3,219.30 | $35.28 | $25,754.40 |
| NVIDIA H200 | `gpu-h200x1-141gb` | `gpu-h200x8-1128gb` | 141 GB | 24 / 240 GiB | 720 GiB / 5 TiB | 15,000 GiB | $4.47 | $3,263.10 | $35.76 | $26,104.80 |
| NVIDIA L40S | `gpu-l40sx1-48gb` | none (1x only) | 48 GB | 8 / 64 GiB | 500 GiB / not listed | 10,000 GiB | $1.57 | $1,146.10 | n/a | n/a |
| NVIDIA RTX 6000 Ada | `gpu-6000adax1-48gb` | none (1x only) | 48 GB | 8 / 64 GiB | 500 GiB / not listed | 10,000 GiB | $1.57 | $1,146.10 | n/a | n/a |
| NVIDIA RTX 4000 Ada | `gpu-4000adax1-20gb` | none (1x only) | 20 GB | 8 / 32 GiB | 500 GiB / not listed | 10,000 GiB | $0.76 | $554.80 | n/a | n/a |

Notes on this table:
- The 1x vCPU and RAM come from the pricing page. The 8x sizes scale up, but the pricing page does not list their vCPU and RAM separately.
- In a 31-day month (744 h) [E]:
  - 1x MI300X costs $1,926.96 and 1x H100 costs $3,281.04.
  - 8x MI300X costs $15,415.68 and 8x H100 costs $26,248.32.
- The 8x hourly prices are exactly 8 × the per-GPU price ([docs](https://docs.digitalocean.com/products/droplets/details/pricing/)).

**Spot-only and contract-only GPUs.** Sources: [pricing page](https://www.digitalocean.com/pricing/gpu-droplets), [docs pricing](https://docs.digitalocean.com/products/droplets/details/pricing/), [DOKS GPUs](https://docs.digitalocean.com/products/kubernetes/details/supported-gpus/).

| GPU | Spot slug (1x / 8x) | VRAM/GPU | Spot $/GPU-hr | 8x spot $/hr | Spot regions | Contract (reserved) $/GPU-hr | Contract regions |
|---|---|---|---|---|---|---|---|
| AMD MI350X | `gpu-mi350x1-288gb-spot` / `gpu-mi350x8-2304gb-spot` | 288 GB | $3.00 | $24.00 | ATL1, RIC1 | $4.76 | ATL1, RIC1 |
| AMD MI355X | `gpu-mi355x1-288gb-spot` / `gpu-mi355x8-2304gb-spot` | 288 GB | $4.50 | $36.00 | MEM1 | not offered | n/a |
| NVIDIA B300, air-cooled | `gpu-b300x1-288gb-spot` / `gpu-b300x8-2304gb-spot` | 288 GB | $6.17 | $49.36 | RIC1 | $7.94 | RIC1, MKC1 |
| NVIDIA B300, liquid-cooled | `gpu-b300x1-288gb-lc-spot` / `gpu-b300x8-2304gb-lc-spot` | 288 GB | $6.17 | $49.36 | MKC1 | (same as above) | (same as above) |

More on spot and contract sizes:
- Spot GPU Droplets are in **public preview** and are interruptible. DO says it aims to give "at least 10 minutes notice", but emergencies may mean less or none. "Pricing is locked at creation" ([pricing page](https://www.digitalocean.com/pricing/gpu-droplets)).
- The docs say spot prices "may change daily" and are always at or below on-demand ([docs](https://docs.digitalocean.com/products/droplets/details/pricing/)).
- Contract sizes have no public slug ([DOKS GPUs](https://docs.digitalocean.com/products/kubernetes/details/supported-gpus/); [release note: MI350X in RIC1, contract only, 1- and 8-GPU](https://docs.digitalocean.com/notes/2026/gpu-droplet-mi350x-ric1/)).
- **B200 is not offered.** It appears on none of DO's pricing, availability or DOKS GPU pages fetched today. Treat "no B200" as an inference from its absence, not a DO statement.

**Regions by GPU.** Source: [GPU availability by region](https://docs.digitalocean.com/products/droplets/details/gpu-availability/) (last verified 10 Aug 2026).

| GPU | On-demand regions | Spot | Contract |
|---|---|---|---|
| MI300X | **ATL1** only | none | ATL1 |
| MI325X | NYC2, SFO3, TOR1, ATL1 | none | NYC2, SFO3, TOR1, ATL1 |
| MI350X | none | ATL1, RIC1 | ATL1, RIC1 |
| MI355X | none | MEM1 | none |
| H100 | **NYC2**, AMS3, TOR1 | none | none listed |
| H200 | NYC2, ATL1 | none | none listed |
| L40S, RTX 4000 Ada, RTX 6000 Ada | **TOR1 only** (Toronto, Canada) | none | none |
| B300 | none | RIC1 (air-cooled), MKC1 (liquid-cooled) | RIC1, MKC1 |

Bare Metal GPUs are listed in NYC3, AMS3 and ATL1 ([same page](https://docs.digitalocean.com/products/droplets/details/gpu-availability/)).

**Earlier notes checked against today's pages:**
- H100 1x at $4.41 on demand and $3.26 reserved, slug `gpu-h100x1-80gb`, in NYC2: **confirmed**.
- MI300X 1x in ATL1: **confirmed**. ATL1 is the only on-demand region for it.
- GPU Droplets come only as 1x or 8x: **confirmed**.
- L40S and RTX Ada only in Toronto: **confirmed**.

### Inferences
- No GPU in a US region costs less than $2.59/GPU-hr on demand. The cheap 20-48 GB cards (from $0.76/hr) are only in Toronto, Canada.
- For a single-GPU vLLM server in the US, the realistic options are:
  - MI300X in ATL1, about $1,891 a month;
  - MI325X in NYC2, ATL1 or SFO3, about $2,774 a month;
  - H100 or H200 in NYC2, about $3,219-3,263 a month.
- MI325X is the only on-demand GPU in **three US regions** (NYC2, ATL1, SFO3). That makes it the easiest choice for a primary site plus a DR site in a different US region on the same hardware.
- H200 is in two US regions (NYC2, ATL1).
- MI300X is in ATL1 only, so it has no same-GPU US failover.

### Gaps
- The region table was last verified on **10 Aug 2026**, more than four months ago. Live region capacity can differ. Confirm in the Control Panel or with `doctl compute size list` before you quote.
- The pricing page lists no scratch disk for L40S and RTX Ada. Whether those sizes have one is unconfirmed.
- The vCPU and RAM for 8x sizes are not on the pricing page fetched today.
- There is no public price for 1x MI350X or 1x B300 on demand. Both are contract-only.

---

## 2. Reserved and committed pricing, and Bare Metal GPUs

### Takeaway
DO's only published commitment is a **12-month reserved contract** that you buy through "Contact sales". It is 24-26% cheaper than on demand. DO publishes no 3-month or 6-month terms, and no minimum size.

Bare Metal GPUs (8-GPU servers, single-tenant) are sold by contract only. **No public price** exists.

### Cited findings

**12-month reserved prices, per GPU-hour.** Source: [DO GPU pricing](https://www.digitalocean.com/pricing/gpu-droplets). Reserved pricing requires "a contractual commitment of 12 months", "prices are subject to change", and you buy it via "Contact sales".

| GPU | Reserved $/GPU-hr | On-demand | Discount [E] | 1x $/mo (730 h) [E] | 8x $/mo (730 h) [E] |
|---|---|---|---|---|---|
| MI300X | **$1.91** | $2.59 | 26.3% | $1,394.30 | $11,154.40 |
| MI325X | $2.88 | $3.80 | 24.2% | $2,102.40 | $16,819.20 |
| H100 | $3.26 | $4.41 | 26.1% | $2,379.80 | $19,038.40 |
| H200 | $3.40 | $4.47 | 23.9% | $2,482.00 | $19,856.00 |
| MI350X | $4.76 | n/a (contract only) | n/a | $3,474.80 | $27,798.40 |
| B300 | $7.94 | n/a (contract only) | n/a | $5,796.20 | $46,369.60 |

More on reserved terms:
- The page states **no discount percentage**, **no minimum GPU count**, **no prepayment terms** and **no shorter terms** ([pricing page](https://www.digitalocean.com/pricing/gpu-droplets)).
- The page says "We do not offer refunds" ([pricing page](https://www.digitalocean.com/pricing/gpu-droplets)).

**Bare Metal GPUs:**
- They are "dedicated, single-tenant servers with 8 GPUs". Billing is contract-based, and the price includes storage and standard bandwidth.
- You buy them through the sales team, and payment runs through **Paperspace** ([Bare Metal GPU pricing docs](https://docs.digitalocean.com/products/bare-metal-gpus/details/pricing/), last verified 23 Apr 2026).
- The docs publish no price, contract length or minimum.
- DO's sales landing pages for bare metal and H200 are "Talk to sales" forms with no price ([try.digitalocean.com/bare-metal-gpus](https://try.digitalocean.com/bare-metal-gpus/); [try.digitalocean.com/h200-gpu](https://try.digitalocean.com/h200-gpu/)).
- Bare-metal GPU models named on DO pages: H100, H200 and MI300X ([Bare Metal GPUs product page](https://www.digitalocean.com/products/bare-metal-gpus), via a search summary).

**Multi-node contracts:** Every multi-node 8x configuration is "Contract only". This covers H100, H200, MI300X, MI325X, MI350X and B300 ([DOKS GPUs](https://docs.digitalocean.com/products/kubernetes/details/supported-gpus/)).

### Inferences
- For a 24/7 vLLM server, a 12-month reservation on 1x MI300X saves about **$496 a month** ($1,890.70 - $1,394.30). On 1x H100 it saves about **$840 a month**.
- A 12-month commitment on 1x MI300X totals about $16.7k [E].
- The reserved price is "subject to change". Lock it in writing in the order form.

### Gaps
- Not published: minimum reservation size (1 GPU or one 8x node?), prepayment or monthly billing for reservations, early-termination terms, whether reserved capacity guarantees a region, and whether DO offers 3-month or 6-month terms. **Ask DO sales.**
- No public bare-metal price exists. A quote needs a sales call.

---

## 3. Billing rules

### Takeaway
GPU Droplets bill **per second from creation until you destroy them**. A powered-off GPU Droplet **still bills**. There is no monthly cap.

Each large GPU Droplet (MI300X, MI325X, H100, H200) includes 15,000 GiB of outbound transfer, pooled across the team. Overage costs $0.01/GiB. Snapshots cost $0.06/GB-month.

### Cited findings

**Billing granularity.** The two DO sources disagree on the minimum charge:
- Docs: "billed per second with a minimum charge of 60 seconds or $0.01, whichever is higher" ([docs pricing](https://docs.digitalocean.com/products/droplets/details/pricing/), verified 10 Dec 2026).
- Pricing page: "billed per second with a 5-minute minimum billing period" ([pricing page](https://www.digitalocean.com/pricing/gpu-droplets)).

**Billing start and stop:**
- Billing starts at creation and ends when you destroy the Droplet ([docs](https://docs.digitalocean.com/products/droplets/details/pricing/)).
- Docs: "Powering off a GPU Droplet does not stop billing." The GPU and other compute resources stay reserved.
- Pricing page: "When you power off your GPU Droplet, you are still billed for it."

**No 672-hour cap.** "Usage beyond the standard 672-hour monthly limit is still billed per second" ([pricing page](https://www.digitalocean.com/pricing/gpu-droplets)). The docs list the 672-hour cap only for bundled CPU Droplets ([docs](https://docs.digitalocean.com/products/droplets/details/pricing/)).

**Invoicing.** Billing runs monthly. The invoice is typically issued and charged on the first day of the month. Card charges can also come early, when usage passes a threshold ([pricing page](https://www.digitalocean.com/pricing/gpu-droplets)).

**Transfer (egress):**
- 15,000 GiB included for MI325X, MI300X, H200 and H100. 10,000 GiB for RTX 4000, RTX 6000 and L40S ([pricing page](https://www.digitalocean.com/pricing/gpu-droplets)).
- Overage: "Additional outbound transfer is billed at $0.01 per GiB". Inbound is free. The allowance is pooled across all Droplets in the team and does not roll over ([docs](https://docs.digitalocean.com/products/droplets/details/pricing/)).
- The pricing page does not say whether an 8x Droplet gets 8 × 15,000 GiB or 15,000 GiB. **Gap.**
- "The control panel currently doesn't display network transfer for GPU Droplets" ([Droplet limits](https://docs.digitalocean.com/products/droplets/details/limits/)).

**Snapshots:**
- "$0.06 per GB per month for Droplets and $0.06 per GiB per month for volumes", with a $0.01 minimum ([snapshot pricing](https://docs.digitalocean.com/products/snapshots/details/pricing/), verified 10 Dec 2026).
- The page does not say whether GPU Droplets support snapshots.

**Resizing:** "You cannot resize GPU Droplets" ([Droplet limits](https://docs.digitalocean.com/products/droplets/details/limits/)).

**Scale to zero:**
- A DOKS GPU node pool can autoscale to zero. Spot pools can only be held or reduced ([DOKS GPUs](https://docs.digitalocean.com/products/kubernetes/details/supported-gpus/)).
- DOKS GPU nodes cost the same per second as GPU Droplets (per earlier notes, [DOKS pricing](https://docs.digitalocean.com/products/kubernetes/details/pricing); not re-fetched today).

### Inferences
- An always-on inference server costs `$/GPU-hr × hours in month`. Quote 730 h, or 744 h as the worst case.
- Egress for a private LLM endpoint (text tokens only) is very unlikely to approach 15,000 GiB. Budget about $0.
- Turning GPUs off at night saves money **only if** you destroy the Droplet (rebuilding from a snapshot or image) or scale a DOKS pool to zero. Powering off saves nothing.
- A snapshot of a 720 GiB boot disk costs at most about $46/month at $0.06/GB [E]. Keep model weights in Spaces or on a volume rather than in snapshots.

### Gaps
- Minimum charge: 60 seconds (docs) or 5 minutes (pricing page). The two conflict, and the difference matters little for a monthly quote.
- Snapshot and backup support for GPU Droplets is not stated. Droplet Backups pricing was not fetched.
- 8x transfer allowance: unconfirmed.

---

## 4. Default GPU quota, lead time and availability problems

### Takeaway
GPU access depends on the account "tier". **Tier 1 accounts get 0 GPU Droplets.** Tiers 2, 3, 4 and 5 get 1, 2, 4 and 16. DO does not publish how tiers are assigned or a lead time.

Community reports say new accounts often have limit increases declined until they complete a billing cycle. Spot capacity for MI350X, MI355X and liquid-cooled B300 was zero in the last published snapshot.

### Cited findings

**GPU Droplet limits by tier.** Source: [Resource limits](https://docs.digitalocean.com/platform/resource-limits/) (last verified 10 Nov 2026).

| Tier | GPU Droplets |
|---|---|
| 1 | 0 |
| 2 | 1 |
| 3 | 2 |
| 4 | 4 |
| 5 | 16 |

- The page does not explain how a tier is assigned.
- Team owners and resource modifiers can request increases from the Resource Limits page ([resource limits](https://docs.digitalocean.com/platform/resource-limits/); [view resource limits](https://docs.digitalocean.com/platform/teams/how-to/view-resource-limits/)).

**Multi-node:** "To create multi-node GPU Droplets, you need to contact support to enable that functionality for your team" ([Droplet limits](https://docs.digitalocean.com/products/droplets/details/limits/)).

**Known issues on 8x Droplets ([Droplet limits](https://docs.digitalocean.com/products/droplets/details/limits/)):**
- Power on and power off can be slow.
- With the AI/ML image, journald does not start on boot.

**Network limits:** 25 Gbps over VPC and 10 Gbps public ([Droplet limits](https://docs.digitalocean.com/products/droplets/details/limits/)).

**Community reports on limit increases.** These are user anecdotes, not DO policy:
- New-account requests have been declined with messages like "never had a successful billing cycle". Some users were told to wait one billing cycle ([DO community thread](https://www.digitalocean.com/community/questions/declined-increase-in-droplet-limit-how-long-a-billing-history-is-needed); [why is my droplet limit 0](https://www.digitalocean.com/community/questions/why-is-my-droplet-limit-0)).
- Some tickets went unanswered for days ([limit increase request without answer](https://www.digitalocean.com/community/questions/droplet-limit-increase-request-without-answer)).
- There are GPU-specific limit-increase threads ([GPU droplet limit increase](https://www.digitalocean.com/community/questions/inquiry-regarding-gpu-droplet-limit-increase-request)).

**Spot capacity** ([spot GPU capacity](https://docs.digitalocean.com/products/droplets/details/spot-gpu-capacity/), last verified 27 Aug 2026):
- Only air-cooled B300 in RIC1 had capacity.
- MI350X (ATL1, RIC1), MI355X (MEM1) and liquid-cooled B300 (MKC1) showed **no capacity**.
- The page says it refreshes hourly. The fetched copy is dated August, and another copy differed (per a search summary).

### Inferences
- A brand-new DO team may start at 0 or 1 GPU. Plan **1-2+ weeks** for a quota increase plus a first successful billing cycle [E, from community anecdotes].
- Going through Sales (a reservation or BAA conversation) is likely the fastest path to a guaranteed limit.
- Do not quote spot capacity for production inference.

### Gaps
- DO publishes no lead time or SLA for GPU quota increases.
- DO publishes no on-demand capacity or stock-out data for H100, H200 or MI300X.
- Which tier a new paying company starts at is not documented. The earlier note that prepayment raises the tier was **not re-confirmed** on DO's pages today.

---

## 5. Support plans and HIPAA BAA

### Takeaway
Support costs **$0 (Starter), $24 (Developer), $99 (Standard) or $999/month (Premium)**, with no contract.

DO signs a BAA. **GPU Droplets, Kubernetes, Volumes, Spaces and 1-Click Models are HIPAA-eligible. Dedicated Inference, Serverless Inference and Bare Metal GPUs are not on the list.** DO's page states no support-plan requirement for the BAA.

### Cited findings

**Support plans.** Source: [DO support pricing](https://www.digitalocean.com/pricing/support). No effective date is shown.

| Plan | $/month | First response | Average resolution | Channels |
|---|---|---|---|---|
| Starter | $0 | under 24 h | 48 h | Email |
| Developer | $24 | under 8 h | 16 h | Email |
| Standard | $99 | under 2 h | 4 h | Email, live chat |
| Premium | $999 | under 30 min | 2 h | Dedicated Slack, live chat, video, email. Includes a Customer Success Manager and a Technical Account Manager. |

- "No, there are no contracts or lock-in periods". Plans bill monthly. DO does not offer refunds ([support pricing](https://www.digitalocean.com/pricing/support)).
- Prices are flat. None are a percentage of spend.

**HIPAA.** Source: [DO HIPAA page](https://www.digitalocean.com/trust/hipaa-at-do). The page is undated (© 2026).

HIPAA-eligible products:
- Inference Engine: **1-Click Models**
- Compute: Droplets, **GPU Droplets**, **Kubernetes**
- Managed MySQL and PostgreSQL
- Networking: Firewalls, Load Balancers, Reserved IPs, VPC
- Storage: Spaces, Volumes
- Container Registry, Custom Images
- Droplet Backups and Volume Snapshots
- Monitoring

How to get a BAA: new customers contact Sales, and existing customers contact Support. The page states **no support-plan requirement**.

**Not on the eligible list:** Dedicated Inference, Serverless Inference / Inference Hub (Gradient) and Bare Metal GPUs ([same page](https://www.digitalocean.com/trust/hipaa-at-do)).

The page also says its features "do not constitute a representation or guarantee of HIPAA adherence".

### Inferences
- Standard ($99) is the sensible minimum for a production GPU workload: under 2 h response and live chat.
- Premium ($999) is justified only if you need a TAM, a dedicated Slack channel and under 30 min response. That is about 30% of the cost of one MI300X.
- For PHI, the self-hosted path (GPU Droplet or DOKS + vLLM, or 1-Click Models) is covered by the BAA. DO's managed inference products are not.

### Gaps
- Whether the BAA requires a paid support plan. A third party claimed it does (earlier notes), and DO's page does not say so. **Ask DO sales.**
- Whether the BAA costs anything or can be negotiated.

---

## 6. DO managed AI inference: Dedicated Inference and Serverless Inference

### Takeaway
**Dedicated Inference** is in public preview. It is managed vLLM on dedicated GPUs, billed per GPU-hour, with **no management fee listed**. It runs in ATL1, NYC2 and TOR1 and can scale to zero. Some sizes cost **less** than the equivalent GPU Droplet: MI325X 1x at $2.98 vs $3.80, and H100 8x at $30.32 vs $35.28. DO does not call it "single-tenant", and it is not HIPAA-eligible.

**Serverless Inference** is per-token and prepaid. DO does not state whether it is multi-tenant.

### Cited findings

**Dedicated Inference prices.** Source: [Inference pricing](https://docs.digitalocean.com/products/inference-hub/details/pricing/), last verified 12 Dec 2026. "billed per GPU-hour based on the GPU you use".

| GPU | 1x $/hr | 1x $/mo (730 h) [E] | 8x $/hr | 8x $/mo (730 h) [E] | vs GPU Droplet on demand |
|---|---|---|---|---|---|
| MI300X | $2.59 | $1,890.70 | $20.70 | $15,111.00 | same for 1x; 8x is $0.02/hr cheaper |
| MI325X | **$2.98** | $2,175.40 | $23.82 | $17,388.60 | cheaper: Droplet is $3.80 for 1x and $30.40 for 8x |
| H100 | $4.41 | $3,219.30 | **$30.32** | $22,133.60 | same for 1x; 8x is cheaper (Droplet $35.28) |
| H200 | $4.47 | $3,263.10 | $35.78 | $26,119.40 | about the same |
| MI350X | $6.89 | $5,029.70 | not listed | n/a | not sold on demand as a Droplet |
| B300 | $10.39 | $7,584.70 | $83.10 | $60,663.00 | not sold on demand as a Droplet |

- No management fee is listed.
- Bring-your-own-model weights cost **$5.00/month** ([pricing](https://docs.digitalocean.com/products/inference-hub/details/pricing/)).

**Dedicated Inference status and behavior:**
- "available in public preview and enabled for all users". It runs "on dedicated GPUs". Replicas can scale "to zero to prevent idle GPU time". Scaling is set manually by node count ([Inference Hub features](https://docs.digitalocean.com/products/inference-hub/details/features/), verified 12 Dec 2026).
- Regions: "available in `ATL1`, `NYC2`, and `TOR1` only". Sizes are 1 or 8 GPUs ([How to use Dedicated Inference](https://docs.digitalocean.com/products/inference-hub/how-to/use-dedicated-inference/), verified 4 Dec 2026).
- Endpoints: the public endpoint is disabled by default, and access is through the private VPC ([same page](https://docs.digitalocean.com/products/inference-hub/how-to/use-dedicated-inference/)).
- Earlier notes say it supports only certain model architectures and Safetensors weights. That was not re-checked today.
- **Not HIPAA-eligible** ([HIPAA page](https://www.digitalocean.com/trust/hipaa-at-do)).

**Serverless Inference prices, per 1M tokens (input / output).** Source: [pricing](https://docs.digitalocean.com/products/inference-hub/details/pricing/), verified 12 Dec 2026.

| Model | Input | Output |
|---|---|---|
| gpt-oss-120b | $0.10 | $0.70 |
| DeepSeek V4 Flash 0731 | $0.14 | $0.28 |
| DeepSeek V4.1 Flash | $0.30 | $1.20 |
| DeepSeek V4 Pro 0813 | $1.32 | $3.96 |
| GLM-5.3 Flash | $0.15 | $0.50 |
| GLM-5.3 | $1.40 | $4.40 |
| MiniMax M3.1-Flash | $0.15 | $0.60 |
| Nemotron 3.5 Super VL | $0.30 | $0.65 |
| Ministral 3 14B | $0.20 | $0.20 |
| Kimi K2.6 | $0.95 | $4.00 |
| Kimi K3 | $3.00 | $15.00 |
| Qwen3.8-Max | $2.00 | $6.00 |

- Serverless is **prepaid only**. Access is suspended when credit runs out ([pricing](https://docs.digitalocean.com/products/inference-hub/details/pricing/)).
- "Generated content is never stored long-term on behalf of users" ([features](https://docs.digitalocean.com/products/inference-hub/details/features/)).
- The features page does not state tenancy or a no-training commitment.

### Inferences
- If HIPAA is not a factor, Dedicated Inference on **1x MI325X at $2.98/hr** (about $2,175/month) gives you 256 GB of VRAM. That beats a self-managed MI325X Droplet at $3.80/hr. It is about $285/month more than a self-managed MI300X Droplet, and DO runs vLLM for you.
- Dedicated Inference cannot carry PHI under the current BAA list. It is also in preview, so it has no reservation pricing and no stated SLA.
- Serverless shares infrastructure: DO does not say it is single-tenant. It does not meet "own model on own server".

### Gaps
- Single-tenancy of Dedicated Inference is not stated. It says "dedicated GPUs", not "single-tenant".
- Dedicated Inference billing granularity, minimums and whether a scaled-to-zero endpoint still incurs any charge are not stated.
- Whether 12-month reserved prices apply to Dedicated Inference.
- Whether Serverless is multi-tenant, and DO's written no-training term. Earlier notes cited a data-privacy page saying there is no training on customer data. That was not re-fetched today.

---

## Source date summary (flags)

| Source | Date |
|---|---|
| [GPU pricing page](https://www.digitalocean.com/pricing/gpu-droplets) | Prices effective **1 Aug 2026**. Fetched 2026-12-14. |
| [Droplet pricing docs](https://docs.digitalocean.com/products/droplets/details/pricing/) | Verified 10 Dec 2026 |
| [DOKS supported GPUs](https://docs.digitalocean.com/products/kubernetes/details/supported-gpus/) | Verified 10 Dec 2026 |
| [Snapshots pricing](https://docs.digitalocean.com/products/snapshots/details/pricing/) | Verified 10 Dec 2026 |
| [Inference pricing](https://docs.digitalocean.com/products/inference-hub/details/pricing/) and [features](https://docs.digitalocean.com/products/inference-hub/details/features/) | Verified 12 Dec 2026 |
| [Dedicated Inference how-to](https://docs.digitalocean.com/products/inference-hub/how-to/use-dedicated-inference/) | Verified 4 Dec 2026 |
| [Resource limits](https://docs.digitalocean.com/platform/resource-limits/) | Verified 10 Nov 2026 |
| [GPU availability by region](https://docs.digitalocean.com/products/droplets/details/gpu-availability/) | Verified **10 Aug 2026** (stale; re-check) |
| [Spot capacity](https://docs.digitalocean.com/products/droplets/details/spot-gpu-capacity/) | Verified **27 Aug 2026** (stale) |
| [Bare Metal pricing](https://docs.digitalocean.com/products/bare-metal-gpus/details/pricing/) | Verified **23 Apr 2026** (no prices) |
| [Support pricing](https://www.digitalocean.com/pricing/support) and [HIPAA page](https://www.digitalocean.com/trust/hipaa-at-do) | Undated |

- No price in this file predates 2026.
- Every price was confirmed on DO's own site, except where a gap is marked.
- Third-party conflict: a Runpod comparison (Sept 2026) cited launch-era spot prices of B300 at $11.19 and MI350X at $7.00. DO's current pages show $6.17 and $3.00. Use DO's figures ([runpod vs digitalocean](https://www.runpod.io/articles/comparison/runpod-vs-digitalocean), via a search summary).
