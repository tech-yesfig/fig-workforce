# Hidden and Comparative Costs: Self-Hosted LLM on DigitalOcean GPUs vs Per-Token APIs (December 2026)

Conventions used throughout: 730 hours/month; "MTok" = 1 million tokens; all USD. "Agent mix" = 90% input / 10% output tokens by count. That is close to the InferenceX 8k-in/1k-out benchmark shape and to OpenRouter's measured agent runs, where input tokens dominate. Two API price variants are shown: **uncached** (all input billed at the base rate) and **cached** (70% of input billed at the cache-read rate). Arithmetic is shown inline so the report writer can re-run it with YesFig's real volumes.

**Price correction:** DigitalOcean's on-demand list prices differ from the brief's "$3–4.50/hr" range. H100 is **$4.41/hr**, H200 $4.47/hr, MI300X **$2.59/hr** and MI325X $3.80/hr ([DO pricing docs](https://docs.digitalocean.com/products/droplets/details/pricing/)). Monthly 24/7 cost: H100 = 4.41 × 730 = **$3,219.30**; MI300X = 2.59 × 730 = **$1,890.70**; H200 = 4.47 × 730 = $3,263.10; MI325X = 3.80 × 730 = $2,774.00.

---

## 1. People/ops cost: engineer time and rates

### Takeaway
Published estimates put recurring upkeep of a self-hosted vLLM stack at about 8–20 engineer-hours/month. Add 1–3 days per model upgrade and a one-time 1–2 weeks of production hardening. At US market rates this is $3,000–6,000/month. With a Philippines-based engineer, the same hours cost roughly $250–2,100/month. People cost is often the largest hidden line, and one source says it is 70–80% of total self-hosting TCO at scale.

### Cited Findings
- Steady-state maintenance of self-hosted frameworks is "an average of 8–20 hours/month" — [Tian Pan, Apr 15 2026](https://tianpan.co/blog/2026-04-15-build-vs-buy-llm-infrastructure)
- A model version upgrade takes "1–3 engineering days per significant model version upgrade". Initial production hardening of vLLM takes "1–2 weeks" — [Tian Pan](https://tianpan.co/blog/2026-04-15-build-vs-buy-llm-infrastructure)
- "Allocating 20–30% of a senior engineer's time to infrastructure maintenance costs $3,000–$6,000/month at market rates" — [Tian Pan](https://tianpan.co/blog/2026-04-15-build-vs-buy-llm-infrastructure)
- People make up 70–80% of self-hosting cost, and hardware plus electricity make up 20–30%. Tian Pan cites "a peer-reviewed analysis of 54 deployment scenarios", but I could not locate or verify that study — [Tian Pan](https://tianpan.co/blog/2026-04-15-build-vs-buy-llm-infrastructure)
- MLOps ramp-up takes "3–6 months of ramp time and 30–40% productivity degradation during that period" — [Tian Pan](https://tianpan.co/blog/2026-04-15-build-vs-buy-llm-infrastructure)
- Fullstack derives a US software developer cost of more than $11,000/month per FTE before benefits, from the BLS median of $135,980 (May 2025). It names on-call ("someone on call… at 2 a.m."), monitoring, security reviews and model-upgrade testing as costs but gives no amounts — [Fullstack, updated Nov 24 2026](https://www.fullstack.com/blog/the-hidden-cost-of-self-hosting-open-weight-ai-models)
- In a Mozilla survey of 1,410 developers cited by Fullstack, 24% named "ongoing maintenance and updates" as a barrier to self-hosting, and 27% named infrastructure/compute cost — [Fullstack](https://www.fullstack.com/blog/the-hidden-cost-of-self-hosting-open-weight-ai-models)
- One self-hosting post says on-call is "the real cost. Human time", but gives no hours. It also advises a team new to inference to "budget a few months of learning" — [Claire Nguyen, dev.to](https://dev.to/claire_nguyen/the-actual-cost-of-self-hosting-your-llm-nobody-does-this-math-first-1k88)
- **US rates:** the Levels.fyi median total compensation for a Machine Learning Ops Engineer is $145,200 — [Levels.fyi](https://www.levels.fyi/t/software-engineer/title/machine-learning-ops-engineer). Glassdoor gives $161,000, but only via a secondhand Medium post — [Medium](https://medium.com/@k1-support/what-mlops-engineers-actually-earn-in-2026-and-why-the-data-is-so-confusing-c5e84f566f86). The Orbytjobs 2026 median is $160,000 (P25–P75 about $120k–$210k) — [Orbytjobs](https://www.orbytjobs.ai/salaries/mlops-engineer?from=reno)
- **Philippines, employee salary:** Indeed's average DevOps Engineer salary is ₱594,176/yr, from 310 postings — [Indeed PH](https://ph.indeed.com/career/devops-engineer/salaries). PayScale's 2026 average base is ₱701,856 — [PayScale PH](https://www.payscale.com/research/PH/Job=Development_Operations_(DevOps)_Engineer/Salary). Indeed company pages show TechTiera at ₱79,224/mo, Actionlabs at ₱63,609/mo and SiteHost at ₱38,806/mo — [Indeed TechTiera](https://ph.indeed.com/cmp/Techtiera-Corporation/salaries/DevOps-Engineer)
- **Philippines, rates for international clients:** a recruiter rate card lists junior DevOps at $30–50/hr and mid-level (Kubernetes/IaC) at $50–75/hr. It gives $2,390–$4,790+/month for full-time work for international clients. This is a vendor source and is likely inflated — [Second Talent](https://www.secondtalent.com/developer-rate-card/devops-engineer-philippines/)
- An OnlineJobs.ph listing showed $25/hr for a Senior DevOps role, but it dates from Oct 2023 — [OnlineJobs.ph](https://www.onlinejobs.ph/jobseekers/search/c/software--devops/30)

### Inferences
- **Recurring hours model.** Steady-state is 8–20 h/month. Assume one significant model upgrade per quarter at 1–3 days (8–24 h): 8/3 ≈ 3 h/month to 24/3 = 8 h/month. Recurring total ≈ **11–28 h/month**. One-time hardening at 1–2 weeks ≈ **40–80 h**. Incidents and on-call availability are not included in these hours.
- **Monthly labor cost at different rates (11–28 h):**
  - US, Levels.fyi $145,200 ÷ 2,080 h = $69.81/h (no benefits loading): 11 × 69.81 = **$768** up to 28 × 69.81 = **$1,955**. Tian Pan's fractional-FTE framing gives **$3,000–6,000**.
  - PH contractor at $30–75/h: 11 × 30 = **$330** up to 28 × 75 = **$2,100**.
  - PH employee at PayScale ₱701,856 ÷ 2,080 = ₱337/h. At an *assumed* ₱58 = $1 (exchange rate not sourced; verify), that is ≈ $5.82/h, so 28 h ≈ **$163**. In practice you cannot buy on-call coverage by the hour. A realistic floor is a dedicated part-time retainer, e.g. 25% of ₱58,488/mo ≈ ₱14,622 ≈ $252.
- One-time hardening of 40–80 h at $30–75/h = **$1,200–6,000**. At the US rate of $69.81/h it is **$2,792–5,585**.
- The hours estimates come from blogs, not measured studies. Use them as a range, and track actual hours during a pilot.

### Gaps
- I found no rigorous, measured study of engineer-hours per month for a single-GPU vLLM deployment. All figures are blog estimates.
- I found no published on-call stipend rates for the Philippines.
- I did not get Glassdoor data directly. Upwork rate data for PH MLOps did not surface.
- The PHP→USD rate is not sourced, so the conversion above is an assumption.

---

## 2. Software and tooling costs beyond the GPU

### Takeaway
The serving stack (vLLM/SGLang, LiteLLM OSS, Langfuse OSS, Grafana OSS) can cost $0 in licences. Self-hosting those tools still takes a CPU server and staff time. Managed options cost about $19–$220+/month for a small team at list price. LiteLLM Enterprise features such as SSO and audit logs are custom-priced.

### Cited Findings
- The Langfuse Cloud Pro plan is $199/month. Enterprise is contact-sales. Self-hosted open source is free, and the page says it includes enterprise SSO/RBAC — [Langfuse pricing](https://langfuse.com/pricing). One page says overage beyond 100k included units is $8 per 100k units — [Langfuse pricing.md](https://langfuse.com/pricing.md). A third-party teardown gives Core at $29 and Enterprise at $2,499/mo, which conflicts with or adds to the official page — [dev.to teardown](https://dev.to/beton/langfuse-pricing-teardown-2026-2pi9)
- Grafana Cloud is volume-based and its Enterprise tier has a **$25,000/yr minimum commit** — [Grafana pricing](https://grafana.com/pricing/). A third-party teardown says Pro starts at "$19/month minimum + pay-as-you-go" on five meters. I could not confirm this on Grafana's site — [dev.to teardown](https://dev.to/beton/grafana-pricing-teardown-2026-ic)
- LiteLLM Enterprise has no public price ("Custom pricing"), plus a 30-day trial key. Enterprise adds SSO+SCIM, RBAC, audit logs on every request, air-gapped/multi-region deployment and 24/7 SLA support — [LiteLLM Enterprise](https://www.litellm.ai/enterprise)
- Tian Pan gives other recurring infrastructure costs: model storage at "$0.08–$0.12/GB/month" and egress at "$0.05–$0.12/GB", adding 5–15% overhead. These are generic cloud figures, not DigitalOcean's — [Tian Pan](https://tianpan.co/blog/2026-04-15-build-vs-buy-llm-infrastructure)

### Inferences
- **Lean stack:** vLLM + LiteLLM OSS + Langfuse self-hosted + Prometheus/Grafana OSS = $0 in licences. It still needs a small CPU Droplet plus storage for logs and traces. I did not fetch DO CPU Droplet prices.
- **Managed stack:** Langfuse Pro $199 + Grafana Cloud Pro from $19 = **~$218/month** before usage overage. Error tracking (Sentry etc.) would come on top and was not priced.
- If the privacy rule is "data never leaves company-controlled infrastructure", hosted Langfuse Cloud and Grafana Cloud would receive prompt and trace data. That pushes YesFig toward self-hosting the tooling, which costs $0 in licences but adds ops hours.

### Gaps
- I did not verify Sentry, Datadog, Better Stack or PagerDuty/Opsgenie prices.
- I did not retrieve DigitalOcean CPU Droplet, Volumes, Spaces or snapshot prices. The DO GPU pricing page does not list a snapshot rate.
- The LiteLLM Enterprise price is not public.

---

## 3. Utilization reality, scheduled shutdown and cold starts

### Takeaway
Self-hosted GPUs usually run at low utilization: 15–25% is commonly cited, and only 25–35% in well-run deployments. Idle hours cost the full rate. On DigitalOcean, a powered-off GPU Droplet **still bills in full**. Shutting down outside business hours only works by destroying the Droplet and recreating it, which costs a cold start of tens of seconds to several minutes each time.

### Cited Findings
- DO: "Powering off a GPU Droplet does not stop billing." Billing starts when the Droplet is created and ends only when it is destroyed. Billing is per second, with a minimum of 60 s or $0.01 — [DO pricing docs](https://docs.digitalocean.com/products/droplets/details/pricing/)
- DO Spot GPUs (public preview) include MI350X at $3.00/hr, MI355X at $4.50/hr and B300 at $6.17/hr. DO can reclaim them with ≥10 minutes' notice. Volumes and snapshots of a reclaimed Spot Droplet keep billing. No H100 or MI300X Spot price is listed — [DO pricing docs](https://docs.digitalocean.com/products/droplets/details/pricing/)
- A DO community answer suggests snapshot → destroy → recreate to stop charges. This is community advice, not official guidance — [DO Community](https://digitalocean.com/community/questions/will-i-be-charged-if-i-leave-a-gpu-droplet-on-with-no-tasks)
- GEICO tested vLLM on H100 and measured $0.21 to $15.25 per million output tokens across models and loads, a spread of more than 70×. At about 1–10 requests/s, underutilization created a 2.5–24× cost penalty, and near idle it reached 36×. GEICO's rule of thumb: "at 25 percent utilization, real cost is roughly four times a full-utilization estimate" — [GEICO Tech blog](https://www.geico.com/techblog/when-cheaper-llm-hosting-gets-expensive/)
- One repost of published data puts enterprise inference GPU utilization at 15–22% for internal developer tools, and says well-run deployments "rarely exceed 25–35%". This is secondary and unverified — [teletype repost](https://teletype.in/@bigbes/gpu-self-hosting). Educative says enterprise rates hover around 20% — [Educative](https://www.educative.io/newsletter/artificial-intelligence/hidden-economics-of-ai-inference). A VentureBeat self-selected survey found 79% of companies say their GPUs sit idle at least half the time — [VentureBeat](https://venturebeat.com/infrastructure/ai-bubble-update-79-of-companies-say-their-gpus-sit-idle-at-least-half-the-time-yet-most-plan-new-ai-platforms)
- A June 2026 paper found that "every public LLM cost calculator we surveyed treats GPU utilization as a fixed input… or silently assumed at 100%" — [arXiv 2606.11690](https://www.alphaxiv.org/abs/2606.11690)
- OpenRouter: working-hours-only traffic (40 of 168 h) gives about 24% load, while a round-the-clock batch pipeline can reach 70% — [OpenRouter, Nov 2026](https://openrouter.ai/blog/insights/self-hosted-llm-vs-api/)
- **Cold start:** loading a 64 GiB model took about 29 s for weights plus about 53 s for torch.compile. A 203 GiB model took about 423 s to load weights from S3. Compile artifacts can be cached to remove that part on later starts — [AWS EKS blog](https://aws.amazon.com/blogs/containers/fast-model-loading-for-ai-inference-on-amazon-eks). vLLM startup measured 8–36 s on H100 for a small 6.7B model, depending on vLLM version — [arXiv 2606.07362](https://arxiv.org/html/2606.07362). gpt-oss-120b fits on a single 80 GB GPU — [vLLM recipe](https://docs.vllm.ai/projects/recipes/en/latest/OpenAI/GPT-OSS.html)

### Inferences
- **Scheduled-destroy savings, one H100:**
  - Business hours only (10 h × 22 weekdays = 220 h): 220 × $4.41 = **$970.20** vs **$3,219.30** for 24/7, saving **$2,249.10/month** (70%).
  - Catches: a destroy/recreate cycle every weekday, a cold start of about 1–7 minutes each time, a recreate that may fail if DO has no H100 capacity (unverified risk), and snapshot/volume storage that keeps billing.
  - For an *agent workforce* that runs overnight jobs, shutdown may not fit. Batching overnight work into a fixed window raises utilization instead.
- **Effective cost per token vs utilization (one H100 at $3,219.30, gpt-oss-120b, 23.58B total tokens/month at 100%; see Section 5):**
  - 100% → $0.137/MTok
  - 50% → $0.273/MTok
  - 25% → $0.546/MTok
  - 20% → $0.683/MTok
  - Compare the gpt-6-luna / Haiku 5.5 uncached blend of $0.14/MTok. At a realistic 20–25% utilization, self-hosting costs about **4–5× more per token**, before ops labor.

### Gaps
- I found no independent, method-transparent survey of utilization for small-company self-hosted inference.
- I have no measured destroy→recreate→ready time for gpt-oss-120b or Qwen3 MoE on a DO GPU Droplet. I also have no data on DO GPU capacity availability when recreating.
- DO's own tutorial "Serverless vs Dedicated vs Self-Hosted LLM Inference" reportedly says serverless is cheaper "until the GPU is 22–48% busy", per a search snippet. The fetched page body was empty, so I could not verify its assumptions — [DO tutorial](https://www.digitalocean.com/community/tutorials/serverless-vs-dedicated-vs-self-hosted-llm-inference-cost)

---

## 4. Redundancy: second GPU vs API fallback

### Takeaway
A hot standby GPU doubles the GPU bill. A single GPU has no failover, so any hardware fault, driver/CUDA crash or bad upgrade takes the workforce down. The cheap fallback is an external API, which violates the data-never-leaves rule. Under that rule, the options are a second GPU, a smaller and cheaper standby GPU, or accepted downtime.

### Cited Findings
- A second node "can double the hardware bill" (no figure given) — [Fullstack](https://www.fullstack.com/blog/the-hidden-cost-of-self-hosting-open-weight-ai-models)
- One team reported three CUDA incidents that took down production after they moved to self-hosting — [dev.to, "How I stopped self-hosting LLMs"](https://dev.to/eagerspark/how-i-stopped-self-hosting-llms-a-backend-engineers-notes-5cdp) (secondhand via search summary; not fetched)
- DO on-demand prices for possible standby tiers: H100 $4.41, MI300X $2.59, L40S $1.57, RTX 6000 $1.57, RTX 4000 $0.76 per hour — [DO pricing docs](https://docs.digitalocean.com/products/droplets/details/pricing/)
- Managed dedicated endpoints at other providers (data leaves YesFig infrastructure; listed only for comparison): DeepInfra dedicated H100 at $2.90/hr, billed per minute — [DeepInfra pricing](https://deepinfra.com/pricing). Together dedicated H100 at $5.49/hr — [Together pricing](https://www.together.ai/pricing). Fireworks on-demand H100 at $8.00/hr, where idle deployments scale to zero after 1 hour — [Fireworks pricing](https://fireworks.ai/pricing)

### Inferences
- **Option A: hot standby, second H100.** +$3,219.30/month, for a total GPU cost of **$6,438.60**. Utilization per GPU halves, which roughly doubles the effective $/MTok in Section 3.
- **Option B: cheaper standby running a smaller model.**
  - L40S: 1.57 × 730 = **$1,146.10/month**.
  - MI300X: **$1,890.70/month**. It has 192 GB HBM according to AMD, but that capacity is not sourced here.
  - Quality degrades during failover.
- **Option C: API fallback during outages only.** At gpt-6-luna uncached rates, the cost is tiny. For example, 1% downtime (7.3 h) carrying 1/730 of 10B tokens per hour ≈ 100M tokens × $0.14/MTok ≈ **$14**. It breaks the privacy rule unless the boss grants an explicit outage exception. OpenAI and Anthropic data-residency or "Private Inference" options add cost (see Section 7).
- **Option D: no standby.** Recreate from a snapshot on failure and accept minutes to hours of downtime. The cost is $0 GPU plus snapshot storage, plus the risk of no H100 capacity when recreating.

### Gaps
- I did not find DigitalOcean's GPU Droplet SLA or uptime figures, or published hardware-failure rates for single-GPU cloud instances.
- I did not verify BAA or zero-data-retention terms for OpenAI and Anthropic. The OpenAI pricing page did not show retention terms.

---

## 5. Break-even: one GPU vs API pricing

### Takeaway
Against YesFig's current interim models, **one DigitalOcean H100 essentially never beats the API on cost**, even at 100% utilization 24/7 and before ops labor. gpt-6-luna and Claude Haiku 5.5 both cost $0.10 in / $0.50 out. A fully loaded H100 running gpt-oss-120b produces about $3,300/month of tokens at uncached luna/Haiku prices, roughly equal to its $3,219 rent. With prompt caching, the same tokens are worth only about $1,960. Against Sonnet-class pricing ($2/$10), the H100 breaks even at only 5–9% utilization, but that compares a weaker open model to a stronger proprietary one. The real justification for self-hosting is the **data-control requirement**, not cost.

### Cited Findings: API prices (December 2026)
- **OpenAI gpt-6-luna:** $0.10 input / $0.01 cached input / $0.50 output per MTok. Batch and Flex are $0.05 / $0.005 / $0.25. Eligible background requests get 30–40% off. Regional processing (data residency) adds +10%, and "Private Inference (alpha)" adds +40% — [OpenAI API pricing](https://developers.openai.com/api/docs/pricing)
- **Claude Haiku 5.5:** for prompts ≤100k tokens, $0.10 input, $0.125 5-minute cache write, $0.20 1-hour cache write, **$0.01 cache read** and $0.50 output. For prompts >100k tokens, $0.50 / $2.50. Batch is 50% off. US-only inference (`inference_geo: "us"`) is ×1.1 — [Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- **Claude Sonnet 5.5:** $2 input, $2.50 5-minute cache write, $0.10 cache read, $10 output. Batch is $1 / $5 — [Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- Claude 4.7+ models use a new tokenizer that produces "approximately 30% more tokens for the same text". Token counts are therefore not directly comparable across vendors — [Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- **Hosted open-weight prices** (per MTok, input / cached / output):
  - gpt-oss-120b, Fireworks: $0.15 / $0.015 / $0.60. The Priority tier is $0.18 / $0.018 / $0.72 — [Fireworks](https://fireworks.ai/pricing)
  - gpt-oss-120b, Together: $0.15 / $0.60, via an aggregator. Together's own page did not list it — [Bifrost calc](https://www.getmaxim.ai/bifrost/llm-cost-calculator/provider/together_ai/model/gpt-oss-120b)
  - gpt-oss-120b, DeepInfra: base $0.037 / $0.174 and Turbo $0.15 / $0.60, via an aggregator. DeepInfra's own pricing page did not list gpt-oss — [Requesty](https://www.requesty.ai/blog/gpt-oss-120b-api-providers)
  - gpt-oss-120b, Groq: sources conflict, $0.15 / $0.60 vs $0.33 / $0.71 "effective Dec 1, 2026". The Groq pricing page did not render prices — [Rework comparison](https://resources.rework.com/tools/ai-data-infra/together-ai-vs-fireworks-vs-groq)
  - **Qwen3 MoE (DeepInfra):**
    - Qwen3-235B-A22B-Instruct-2507: $0.09 / $0.55
    - Qwen3-30B-A3B: $0.12 / $0.50
    - Qwen3-Next-80B-A3B: $0.09 / $1.10
    - Qwen3.5-35B-A3B: $0.14 / $0.05 cached / $1.00
    - Qwen3.5-397B-A17B: $0.45 / $0.22 / $3.00
    - Qwen3.6-35B-A3B: $0.10 / $0.95
    - Qwen3-Coder-480B-A35B Turbo: $0.30 / $0.10 / $1.00
    - Source: [DeepInfra](https://deepinfra.com/pricing)
  - **GLM:**
    - DeepInfra: GLM-4.7 $0.40 / $0.08 / $1.75; GLM-4.6 $0.50 / $0.10 / $2.00; GLM-5.3-Flash $0.15 / $0.03 / $0.50; GLM-5.3 $0.5625 / $0.125 / $2.50 (discounted from list $0.90 / $4.00) — [DeepInfra](https://deepinfra.com/pricing)
    - Together: GLM-5.3 $1.26 / $0.234 / $3.96 — [Together](https://www.together.ai/pricing)
  - **DeepSeek:**
    - DeepInfra: DeepSeek-V3.2 $0.26 / $0.13 / $0.38; DeepSeek-V3.1 $0.25 / $0.13 / $0.95; R1-0528 $0.50 / $0.35 / $2.15 — [DeepInfra](https://deepinfra.com/pricing)
    - Together and Fireworks: DeepSeek V4.1 Flash $0.30 / $0.006 / $1.20 — [Together](https://www.together.ai/pricing); [Fireworks](https://fireworks.ai/pricing)
  - **OpenRouter, Oct 8 2026, ranges across endpoints:** DeepSeek V4.1 Flash input $0.016–0.45, output $0.14–1.80, cheapest ZDR (zero-data-retention) output $0.18. Qwen3.8 27B output $1.49–5.25 — [OpenRouter](https://openrouter.ai/blog/insights/self-hosted-llm-vs-api/)

### Cited Findings: GPU throughput and published break-evens
- gpt-oss-120b on **one H100**, vLLM FP4, single-turn chat with 8k input / 1k output: **8,973 tokens/s per GPU** at 50 tok/s per user, 7,136 at 75 and 5,863 at 100, with a peak of 10,284. These are *total* tokens (input + output). InferenceX's cost at a retail $2.00/GPU-hr is $0.062/MTok. Runs date from 2026-03-27 to 05-17 — [SemiAnalysis InferenceX](https://inferencex.semianalysis.com/run/gptoss-120b-on-h100)
- OpenRouter warns that published self-hosting figures near $0.012/MTok are per *total* token with 99% input and 95% cached. Priced per *output* token at $2.90 rent, the same H200 costs $3.49/MTok output — [OpenRouter](https://openrouter.ai/blog/insights/self-hosted-llm-vs-api/)
- OpenRouter defines break-even load = GPU rent per hour ÷ API cost of one fully loaded GPU-hour of tokens, a lower bound that excludes engineering time and peak headroom. Results: DeepSeek V4.1 Flash on 4×H200 at $2.90 **never** breaks even vs the cheapest ZDR API and needs 82% load vs the median. At $4.59/GPU-hr it never breaks even vs either. A 2×B200 node needs about 2.7B output tokens/month to beat the cheapest ZDR endpoint — [OpenRouter](https://openrouter.ai/blog/insights/self-hosted-llm-vs-api/)
- Fullstack: an on-demand 8×B200 node (~$32,100/month) breaks even against Kimi K3 at $15/MTok output at about 2.14B output tokens/month. Self-hosted cost per MTok output is about $10 at 100% utilization, $20 at 50%, $50 at 20% and $200 at 5% (Developers Digest figures). Self-hosting costs "five to 10 times more per token" at realistic utilization — [Fullstack](https://www.fullstack.com/blog/the-hidden-cost-of-self-hosting-open-weight-ai-models)
- Tian Pan claims that at 100M tokens/month, self-hosting beats "GPT-5 Mini/Claude Haiku-tier APIs by about 3–5x" — [Tian Pan](https://tianpan.co/blog/2026-04-15-build-vs-buy-llm-infrastructure). **This conflicts with current prices.** 100M tokens on Haiku 5.5 or gpt-6-luna costs ≈ $14 (see below), so it was likely written against older Haiku 4.5 pricing of $1/$5.

### Inferences: arithmetic
**Step 1: blended API price per 1M total tokens (agent mix, 900k input / 100k output)**

| API | Uncached input | Cached (70% of input at cache rate) |
|---|---|---|
| gpt-6-luna / Haiku 5.5 | 0.9×0.10 + 0.1×0.50 = **$0.140** | 0.27×0.10 + 0.63×0.01 + 0.1×0.50 = **$0.083** |
| Sonnet 5.5 | 0.9×2 + 0.1×10 = **$2.80** | 0.27×2 + 0.63×0.10 + 0.1×10 = **$1.603** |
| gpt-oss-120b, Fireworks/Together | 0.9×0.15 + 0.1×0.60 = **$0.195** | 0.27×0.15 + 0.63×0.015 + 0.06 = **$0.110** |
| gpt-oss-120b, DeepInfra base (aggregator price) | 0.9×0.037 + 0.1×0.174 = **$0.051** | n/a |
| Qwen3-235B-A22B-2507, DeepInfra | 0.9×0.09 + 0.1×0.55 = **$0.136** | n/a |
| DeepSeek-V3.2, DeepInfra | 0.9×0.26 + 0.1×0.38 = **$0.272** | 0.27×0.26 + 0.63×0.13 + 0.038 = **$0.190** |

Haiku 5.5 cache *writes* (1.25×) are ignored. That understates Haiku's cached cost slightly.

**Step 2: what one H100 can produce.** gpt-oss-120b at 8,973 tok/s × 3,600 s × 730 h = **23.58B total tokens/month** at 100% utilization. That is ~2.36B output tokens at the 8k:1k shape.

**Step 3: break-even monthly volume for one DO H100 ($3,219.30/month, GPU only)**

| Compared to | Break-even tokens/month | Utilization needed (÷ 23.58B) |
|---|---|---|
| luna/Haiku uncached ($0.140) | 3,219.30 / 0.140 = **23.0B** | **97.5%** (effectively never) |
| luna/Haiku cached ($0.083) | 38.8B | **>100%: never** |
| gpt-oss-120b Fireworks uncached ($0.195) | 16.5B | **70%** |
| gpt-oss-120b Fireworks cached ($0.110) | 29.3B | **>100%: never** |
| gpt-oss-120b DeepInfra base ($0.051) | 63.1B | **never** |
| Sonnet 5.5 uncached ($2.80) | **1.15B** | **4.9%** |
| Sonnet 5.5 cached ($1.603) | **2.01B** | **8.5%** |

**Step 4: add ops.** With a lean $330/month PH contractor floor, the total is $3,549.30. Break-even vs luna/Haiku uncached becomes 3,549.30 / 0.14 = 25.4B tokens, which exceeds capacity, so it never breaks even. Vs Sonnet 5.5 uncached: 3,549.30 / 2.80 = 1.27B tokens (5.4%). With Tian Pan's $3,000–6,000 ops cost, the total is $6,219–9,219 and the Sonnet break-even rises to 2.2–3.3B tokens/month.

**Step 5: MI300X ($1,890.70/month).** If it matched H100 throughput (unverified), break-even vs luna/Haiku uncached would be 1,890.70 / 0.14 = 13.5B tokens (57% utilization). That is plausible only for a constant 24/7 batch load.

**Step 6: what the API costs at YesFig-scale volumes** (luna/Haiku uncached, $0.14/MTok)

| Monthly volume | luna/Haiku | Sonnet 5.5 ($2.80/MTok) |
|---|---|---|
| 100M | $14 | — |
| 1B | $140 | $2,800 |
| 5B | $700 | — |
| 10B | $1,400 | — |

**Conclusion for the quote:** at interim-model prices, self-hosting costs more at any realistic volume. Its cost case only holds against Sonnet-class pricing, and only if the open model is good enough for the task. Present the GPU spend to management as **the cost of data control**, not as a saving.

### Gaps
- I have no H100 or MI300X throughput benchmark for the Qwen3.x MoE, GLM or DeepSeek models YesFig might run. InferenceX's H100 page covers only gpt-oss-120b, and MI300X throughput was not found. Real throughput depends on prompt shape, context length, and prefix caching in vLLM. Agent workloads with long shared prefixes may do better than the 8k/1k benchmark.
- YesFig's actual monthly token volume and input/output/cached split are unknown. They are the key input; measure them from current gpt-6-luna usage logs.
- The Groq gpt-oss-120b price conflicts between sources. The DeepInfra gpt-oss-120b price is from an aggregator only.
- I did not do a quality comparison between gpt-oss-120b / Qwen3 MoE and gpt-6-luna, Haiku 5.5 or Sonnet 5.5. Artificial Analysis provider pages were found but not fetched.

---

## 6. Published case studies and analyses (2025–2026)

### Takeaway
The independent and engineering-blog analyses broadly agree on three points. (1) Utilization is the dominant variable, and most calculators wrongly assume 100%. (2) Cheap hosted open-weight APIs make pure-cost self-hosting hard to justify except for steady, high-volume, 24/7 loads. (3) People cost usually exceeds hardware cost. Every source names privacy and control as the legitimate non-cost reasons.

### Cited Findings
- **OpenRouter (Nov 2026):** break-even utilization tables. Self-hosting large MoE models on rented H200/B200 often *never* beats the cheapest zero-data-retention APIs, while a small model on a cheap or owned GPU breaks even at 1–12% load — [OpenRouter](https://openrouter.ai/blog/insights/self-hosted-llm-vs-api/)
- **GEICO Tech:** spread of more than 70× in effective $/MTok on H100. Estimates that ignore utilization understate cost by 1/utilization. Self-hosting suits "steady, high-volume workloads", while pay-per-token APIs suit spiky or low-volume ones — [GEICO](https://www.geico.com/techblog/when-cheaper-llm-hosting-gets-expensive/)
- **SemiAnalysis InferenceX:** rolling vLLM/SGLang benchmarks with $/MTok at hyperscaler ($1.17/hr) and retail ($2.00/hr) GPU prices. DO's $4.41/hr H100 is 2.2× the retail figure, so InferenceX $/MTok should be scaled ×2.2 for DO — [InferenceX](https://inferencex.semianalysis.com/run/gptoss-120b-on-h100)
- **arXiv 2509.18101** (on-prem vs commercial LLM cost-benefit): break-even "within a few months for small models, 2 years for medium models and 5 years for larger models". This is for purchased hardware, not rented — [arXiv](https://arxiv.org/html/2509.18101v3)
- **arXiv 2606.11690** (June 2026): proposes concurrency-aware cost estimation, noting calculators assume fixed or 100% utilization — [alphaxiv](https://www.alphaxiv.org/abs/2606.11690)
- **Fullstack (Nov 2026):** self-hosting is "five to 10 times more per token" at realistic utilization — [Fullstack](https://www.fullstack.com/blog/the-hidden-cost-of-self-hosting-open-weight-ai-models)
- **Tian Pan (Apr 2026):** a FinTech case cut monthly spend from $47K to $8K by routing 600K daily bulk prompts to self-hosted models. A 70B startup-stage break-even was "34 months under optimistic assumptions" — [Tian Pan](https://tianpan.co/blog/2026-04-15-build-vs-buy-llm-infrastructure)
- **IntuitionLabs (Sep 2026):** a blended sourcing strategy usually beats a single choice (search snippet; not fetched) — [IntuitionLabs](https://intuitionlabs.ai/articles/hosted-ai-api-vs-self-hosted-llm-cost)
- **Self-hosting rule of thumb:** "You need to be hitting 60–70% [utilization] to beat per-token API pricing" — [Claire Nguyen, dev.to](https://dev.to/claire_nguyen/the-actual-cost-of-self-hosting-your-llm-nobody-does-this-math-first-1k88)

### Inferences
- Section 5's arithmetic is consistent with these sources. YesFig's interim models are among the cheapest per-token APIs available, so the break-even bar is unusually high.
- A hybrid design matches the sources' recommendation: a self-hosted model for all sensitive data, with any API use limited to non-sensitive workloads if the boss allows it.

### Gaps
- I did not find an a16z piece specific to 2025–2026 self-hosting TCO.
- I did not fetch Artificial Analysis provider-comparison pages. They would give independent price/speed data for gpt-oss-120b and Qwen3 across providers.
- The Hacker News threads were not reviewed.

---

## 7. Data-privacy and compliance cost items (listed, not valued as benefit)

### Takeaway
The boss requires that data never leave company-controlled infrastructure, so APIs are interim only. Self-hosting carries its own compliance line items. Typical small-company figures are $5k–15k/year for an annual pen test and $15k–40k for a first-year SOC 2, if customers demand it. Staying on APIs with stricter data controls has explicit price premiums.

### Cited Findings
- **Pen test:** about $5,000–10,000 for tightly scoped web/API/external tests. A single web app runs $5,000–30,000, and full scope can exceed $50,000 — [Software Secured](https://www.softwaresecured.com/post/penetration-testing-cost); [Strac](https://www.strac.io/blog/penetration-testing-cost). Drata estimates $5,000–15,000 and notes many customers demand an annual pen test — [Drata](https://drata.com/learn/soc-2/cost)
- **SOC 2:**
  - SMB audit: $6,000–25,000 — [Bright Defense](https://www.brightdefense.com/blog/soc-2-audit-costs/)
  - Type 2: $12,000 to more than $100,000 — [Drata](https://drata.com/blog/soc-2-audit-cost)
  - Startup first year: $15,000–40,000 (auditor + GRC platform + internal time) — [Scrut](https://www.scrut.io/post/cost-of-soc-2-audit)
  - SOC 2 or HIPAA audit overhead: "$15K–$25K… annually" — [Tian Pan](https://tianpan.co/blog/2026-04-15-build-vs-buy-llm-infrastructure)
- **API privacy premiums** (relevant to the interim period):
  - OpenAI regional processing / data residency: +10%; Private Inference (confidential computing, alpha): +40% — [OpenAI pricing](https://developers.openai.com/api/docs/pricing)
  - Anthropic US-only inference: ×1.1 — [Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing)
  - OpenRouter can enforce zero-data-retention (ZDR) endpoints, which narrows the provider choice — [OpenRouter](https://openrouter.ai/blog/insights/self-hosted-llm-vs-api/)
- **LiteLLM Enterprise:** audit logs on every request, SSO/SCIM and RBAC are listed as Enterprise features (custom price) — [LiteLLM](https://www.litellm.ai/enterprise)

### Inferences
Compliance items that cost money and belong in the quote, as one-time or amortized monthly cost:
- Annual pen test: $5k–15k/yr ≈ **$417–1,250/month**.
- SOC 2, only if customers require it: first year $15k–40k ≈ **$1,250–3,333/month**. Later audit years are $15k–25k/yr ≈ $1,250–2,083/month.
- Log and trace retention storage for prompts and outputs (self-hosted Langfuse/Loki DB plus backups). This was not priced on DO.
- Encryption at rest, plus key and secret management.
- Access control and audit logging: LiteLLM Enterprise (custom price) or OSS plus engineering time.
- Vulnerability patching of GPU drivers, CUDA and vLLM; this is covered by the ops hours in Section 1.
- Data Processing Agreements and, if health data is involved, a BAA. For self-hosted, these mostly cover DigitalOcean as the infrastructure processor. For APIs, they cover OpenAI and Anthropic.
- Written incident-response and data-retention policies (staff time).

### Gaps
- I did not verify whether DigitalOcean signs a BAA for GPU Droplets, or the OpenAI and Anthropic BAA/ZDR eligibility terms and costs.
- I did not price DO Spaces, Volumes or backups for log retention.
- I did not research whether YesFig's customers or jurisdiction (e.g., Philippines Data Privacy Act) require a specific certification.

---

### Draft monthly quotation skeleton (one H100, 24/7, for the report writer)

| Line | Low | High | Basis |
|---|---|---|---|
| GPU (H100 on-demand) | $3,219.30 | $3,219.30 | $4.41 × 730 |
| Failover | $0 (none) | $3,219.30 (2nd H100) | Section 4; L40S standby $1,146.10 |
| Ops labor (11–28 h/mo) | $330 (PH contractor) | $3,000–6,000 (US-market fractional FTE) | Section 1 |
| Software/observability | $0 (self-hosted OSS) | ~$218 + overage (Langfuse Pro + Grafana Pro) | Section 2 |
| Compliance (amortized) | $417 (pen test only) | $1,250 + $3,333 (pen test + SOC 2 yr 1) | Section 7 |
| CPU Droplet, storage, backups, snapshots | not priced | not priced | gap |
| **Monthly total** | **≈ $3,966** | **≈ $14,000–17,000** | sum |
| One-time hardening | $1,200 | $6,000 | 40–80 h × $30–75 |

Low total: 3,219.30 + 0 + 330 + 0 + 417 = $3,966.30. High total: 3,219.30 + 3,219.30 + 6,000 + 218 + 4,583 = $17,239.60. With $3,000 ops instead of $6,000, the high total is $14,239.60.

API comparison: a fully loaded single H100 (~23.6B tokens/month) would cost about **$3,300/month** on gpt-6-luna/Haiku 5.5 uncached, or about **$1,960** with caching. The **low** self-hosted total of ~$3,966 already exceeds both. A more realistic 20–25% utilization (~5–6B tokens) would cost **~$700–830/month** on the API.
