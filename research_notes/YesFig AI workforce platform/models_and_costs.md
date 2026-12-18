# AI Models, Prices and Operating-Cost Controls for a 30-to-100-Agent YesFig Workforce (as of 12 Dec 2026)

Research date: 2026-12-12. All prices are USD per 1M tokens (MTok) unless stated. "Verified" means read on the official page cited on 2026-12-12. Third-party/aggregator figures are flagged.

---

## 1. Current frontier and mid-tier model prices (input / output / cached input / batch / context / vision and computer use)

### Takeaway
Anthropic's Claude 5 family covers the full routing ladder on one API: Haiku 5.5 ($0.10/$0.50) for high-volume triage, Sonnet 5.5 ($2/$10) as the default workhorse, Opus 5.5 ($4/$20) for hard reasoning and code, and Fable 5.2 ($8/$40) as a premium tier. Cache reads cost 0.025x–0.1x of input and batch takes 50% off. OpenAI's GPT-6.x line and Google's Gemini 4 line have similar price points: a ~$0.10/$0.50 "luna/lite" tier, a ~$1–2/$5–10 mid tier and an $8/$40 top tier. A multi-vendor gateway can therefore arbitrage by task.

### Cited Findings

**Anthropic Claude (first-party API, verified)** — [Claude pricing docs](https://platform.claude.com/docs/en/about-claude/pricing)

| Model (API id) | Input | 5m cache write | 1h cache write | Cache read | Output | Batch in/out | Context |
|---|---|---|---|---|---|---|---|
| Claude Fable 5.2 (`claude-fable-5-2`) | $8 | $10 | $16 | $0.20 (0.025x) | $40 | $4 / $20 | 1M, 128K max output |
| Claude Opus 5.5 (`claude-opus-5-5`) | $4 | $5 | $8 | $0.20 (0.05x) | $20 | $2 / $10 | 1M, 128K output |
| Claude Sonnet 5.5 (`claude-sonnet-5-5`) | $2 | $2.50 | $4 | $0.10 (0.05x) | $10 | $1 / $5 | 1M, 128K output |
| Claude Haiku 5.5 (`claude-haiku-5-5`), prompts ≤100K tokens | $0.10 | $0.125 | $0.20 | $0.01 | $0.50 | $0.05 / $0.25 | 1M |
| Claude Haiku 5.5, prompts >100K tokens | $0.50 | $0.625 | $1 | $0.05 | $2.50 | $0.25 / $1.25 | — |
| (legacy ref) Claude Sonnet 4.6 | $3 | $3.75 | $6 | $0.30 | $15 | $1.50 / $7.50 | — |
| (legacy ref) Claude Haiku 4.5 | $1 | $1.25 | $2 | $0.10 | $5 | $0.50 / $2.50 | 200K |

- Batch API: "50 percent discount on both input and output tokens". Batch and caching discounts stack. — [Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- Claude 4.6+ models (except Haiku 5.5) bill the full 1M context at standard rates. Haiku 5.5 switches to higher prices above 100K prompt tokens, and cache reads count toward that threshold. — [Claude pricing: long context](https://platform.claude.com/docs/en/about-claude/pricing)
- US-only inference (`inference_geo: "us"`) applies a 1.1x multiplier to all token categories on Claude 4.6+. — [Claude pricing: data residency](https://platform.claude.com/docs/en/about-claude/pricing)
- Fast mode costs $8/$40 on Opus 5.5 and $16/$80 on Fable 5.2. It is not available with the Batch API. — [Claude pricing: fast mode](https://platform.claude.com/docs/en/about-claude/pricing)
- Claude 4.7+ tokenizer "produces approximately 30% more tokens for the same text" than Sonnet 4.6 and earlier. Re-baseline estimates when comparing across generations. — [Claude pricing FAQ](https://platform.claude.com/docs/en/about-claude/pricing)
- Server tools: web search costs $10 per 1,000 searches plus tokens. Web fetch has no extra charge. Code execution includes 1,550 free hours/org/month, then $0.05/hour/container, and is free when used with the new web search/fetch tools. — [Claude pricing: tool pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- Claude Managed Agents (hosted agent loop): tokens at model rates plus $0.08 per session-hour of `running` time. Batch discount does not apply. — [Claude pricing: Managed Agents](https://platform.claude.com/docs/en/about-claude/pricing)
- Vision: all four Claude 5 models (Fable 5.2, Opus 5.5, Sonnet 5.5, Haiku 5.5) are listed as vision-supported. — [Claude Vision docs](https://platform.claude.com/docs/en/build-with-claude/vision)
- Computer use: Opus 5.5 and Sonnet 5.5 must use `computer_toolset_20260801` on the Claude API (`computer_20251124` returns a 400 there). Fable 5.2 has the same requirement. — Claude API skill reference (cached 2026-11-03), consistent with [Claude pricing: computer use tool](https://platform.claude.com/docs/en/about-claude/pricing)
- Fable 5.2 and other "Covered Models" require 30-day data retention and are not available under zero data retention unless Anthropic expressly authorizes it. — [Claude API and data retention](https://platform.claude.com/docs/en/build-with-claude/zero-data-retention)
- Claude Opus 5.5 effort default is `medium`. Thinking cannot be disabled; the `effort` parameter is the cost lever. — Claude API skill reference (cached 2026-11-03); pricing page recommends "Start with Claude Opus 5.5 … Then, try a lower effort level, Claude Sonnet 5.5, or Claude Haiku 5.5, and compare cost per completed task" — [Claude pricing: cost optimization](https://platform.claude.com/docs/en/about-claude/pricing)

**OpenAI API (verified on developer pricing page; short-context ≤272K rates)** — [OpenAI API pricing](https://developers.openai.com/api/docs/pricing)

| Model | Input | Cached input | Output | Batch in/out |
|---|---|---|---|---|
| gpt-6.3-astra (top tier) | $8.00 | $0.40 | $40.00 | $4.00 / $20.00 |
| gpt-6.2-sol | $2.00 | $0.10 | $10.00 | $1.00 / $5.00 |
| gpt-6.1-terra | $1.00 | $0.05 | $5.00 | $0.50 / $2.50 (Flex same) |
| gpt-6-luna (small) | $0.10 | $0.01 | $0.50 | $0.05 / $0.25 |
| gpt-5.6-luna | $0.20 | $0.02 | $1.20 | $0.10 / $0.60 |
| gpt-5.4-mini | $0.75 | $0.075 | $4.50 | $0.375 / $2.25 |
| gpt-5.4-nano | $0.20 | $0.02 | $1.25 | $0.10 / $0.625 |
| gpt-5.5-pro | $30.00 | — | $180.00 | $15 / $90 |

- Batch-eligible background requests on gpt-6.3-astra, 6.2-astra, 6.2-sol, 6.1-terra and 6-luna cost 30% less (2-hour window) or 40% less (8-hour window). "Fast" tier (formerly Priority) costs 2x. Regional processing/FedRAMP adds 10%. Private Inference adds 40%. — [OpenAI API pricing](https://developers.openai.com/api/docs/pricing)
- The ChatGPT business pricing page lists GPT-6.3 Astra, GPT-6.2 Sol, GPT-6.1 Terra and GPT-5.6 Luna as current ChatGPT models. — [OpenAI pricing (ChatGPT)](https://openai.com/api/pricing/)

**Google Gemini API (verified, AI Studio pricing page)** — [Gemini API pricing](https://aistudio.google.com/docs/pricing)

| Model id | Input | Output | Cache | Batch in/out | Context |
|---|---|---|---|---|---|
| `gemini-4-carbon` (flagship) | $4.00 | $20.00 | $0.20 | $2.00 / $10.00 | not shown |
| `gemini-4-neon` | $3.00 | $15.00 | $0.15 | $1.50 / $7.50 | 1M |
| `gemini-3.1-pro-preview` | $2.00 (≤200K) / $4.00 | $12.00 / $18.00 | $0.20 / $0.40 | $1.00 / $6.00 | — |
| `gemini-4-hydrogen` (Flash) | $1.50 | $7.50 | $0.075 | $0.75 / $3.75 | 1M |
| `gemini-3.8-flash` | $0.75 in 2026, rising to $1.50 from 2027 | $3.75, rising to $7.50 | $0.075, rising to $0.15 | $0.375 / $1.875 | — |
| `gemini-3.5-flash-lite` | $0.30 | $2.50 | $0.03 | $0.15 / $1.25 | — |
| `gemini-3.1-flash-lite` | $0.25 | $1.50 | $0.025 | $0.125 / $0.75 | — |

- `gemini-4-argon` is deprecated. From 15 Dec 2026, its requests route to Gemini 4 Carbon. — [Gemini API pricing](https://aistudio.google.com/docs/pricing)
- Gemini computer use is billed as regular tokens at the model's price and is not on the free tier. — [Gemini API pricing](https://aistudio.google.com/docs/pricing)
- Google Search grounding on Gemini 3+: 5,000 free requests/month, then $14 per 1,000. — [Gemini API pricing](https://aistudio.google.com/docs/pricing)
- Gemini 3.8 Flash prices double on 1 Jan 2027. Budgets built on 2026 rates will understate 2027 cost. — [Gemini API pricing](https://aistudio.google.com/docs/pricing)

**Open-weight models via hosted providers (Together AI, verified)** — [Together AI pricing](https://www.together.ai/pricing)

| Model | Input | Cached | Output |
|---|---|---|---|
| Qwen4 Max | $1.50 | $0.075 | $4.50 |
| Qwen3.7-Plus | $0.32 | — | $1.28 |
| Qwen3.8 Flash | $0.15 | — | $0.47 |
| DeepSeek V4.1 Flash | $0.30 | $0.006 | $1.20 |
| Kimi K3 | $3.00 | $0.30 | $15.00 |
| Kimi K3.1 Pro | $2.00 | $0.20 | $10.00 |
| GLM-5.3 | $1.26 | $0.234 | $3.96 |
| GLM-5.3-Flash | $0.15 | $0.03 | $0.50 |

- Together dedicated GPUs: H100 $5.49/GPU-hr for dedicated inference, $3.99 on-demand cluster, $3.45 reserved 91+ days. H200 $5.99 ($4.15 reserved). B200 $9.29 ($7.99 reserved). — [Together AI pricing](https://www.together.ai/pricing)
- Together's serverless table lists no Llama, Mistral or gpt-oss entries. — [Together AI pricing](https://www.together.ai/pricing)

**Self-hosting on GCP GPUs (UNVERIFIED: search snippets only)**
- Snippets from Google's accelerator-optimized pricing page show figures but do not label the columns clearly: a3-highgpu-8g (8x H100) ≈ $88.49/hr (≈$11/GPU-hr); a2-highgpu-1g (1x A100 40GB) ≈ $3.67/hr; g2-standard-4 (1x L4) ≈ $0.71/hr. Treat these as on-demand estimates only. — [GCP accelerator-optimized pricing](https://cloud.google.com/products/compute/pricing/accelerator-optimized?region=us-central1); [GCP GPU pricing](https://cloud.google.com/products/compute/gpus-pricing)

### Inferences
- Price tiers converge across vendors. Each vendor has a ~$0.10/$0.50 small tier (Haiku 5.5, gpt-6-luna), a ~$2/$10 mid tier (Sonnet 5.5, gpt-6.2-sol) and an ~$8/$40 premium tier (Fable 5.2, gpt-6.3-astra). Model choice should therefore follow eval quality per task, not list price.
- Haiku 5.5 is 20x cheaper than Sonnet 5.5 and 40x cheaper than Opus 5.5. It is the clear default for classification, routing, lead scoring, FAQ support and summarization if evals hold.
- Sonnet 5.5 and Opus 5.5 cache reads are priced at 0.05x input, so long, stable system prompts and tool definitions cost little once cached. Agent designs with big stable prefixes are strongly rewarded.
- Self-hosting rarely pays at this scale. A single H100 at ≈$4–11/GPU-hr is ≈$2.9K–8K/month per GPU running 24/7. That exceeds the whole modeled 30-agent "low" API bill (see section 5). Self-hosting fits only for data-sovereignty needs or very high steady volume of small-model traffic.

### Gaps
- xAI Grok prices: docs.x.ai redirected to docs.grok.com and was not fetched. Unverified.
- Fireworks, Groq and OpenRouter prices; Llama, Mistral and gpt-oss hosted prices: not verified.
- GCP GPU on-demand, spot and CUD prices: the official page did not render. Snippet figures above need checking against the live page or the Cloud Billing Catalog API.
- OpenAI computer-use model and its price: not listed on the pricing page fetched. Context windows for the OpenAI GPT-6.x models were not shown.
- Gemini 4 context windows other than Neon/Hydrogen (1M) were not shown.
- Vertex AI (Google Cloud) Claude partner pricing was not fetched. Regional endpoints carry a 10% premium per the [Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing) note.

---

## 2. Embeddings, speech/voice and image generation

### Takeaway
Embeddings are negligible cost: $0.02–$0.20 per MTok. Voice is the main non-LLM cost driver if insurance follow-up calls are added. Image generation for marketing is priced per image-output token (~$30–60/MTok of image output).

### Cited Findings
- OpenAI embeddings: text-embedding-3-small $0.02/MTok; text-embedding-3-large $0.13/MTok. — [OpenAI API pricing](https://developers.openai.com/api/docs/pricing)
- Google: `gemini-embedding-2` text $0.20/MTok ($0.10 batch); multimodal image $0.45/MTok. `gemini-embedding-001` $0.15/MTok ($0.075 batch). — [Gemini API pricing](https://aistudio.google.com/docs/pricing)
- OpenAI realtime voice: gpt-realtime-2.1 audio $32 in / $0.40 cached / $64 out per MTok. gpt-realtime-2.1-mini audio $10 / $0.30 / $20. GPT-Live is $0.05/min active, $0.02/min standby. — [OpenAI API pricing](https://developers.openai.com/api/docs/pricing)
- OpenAI transcription: gpt-transcribe $0.0045/min; gpt-4o-mini-transcribe $0.003/min. TTS: gpt-4o-mini-tts $0.60 text in / $12 audio out per MTok. — [OpenAI API pricing](https://developers.openai.com/api/docs/pricing)
- Gemini Live (`gemini-4-live`): $0.75 text / $3.00 audio input; $4.50 text / $12.00 audio output per MTok. Gemini 3.8 Live audio is also quoted at $0.005/min in and $0.018/min out. — [Gemini API pricing](https://aistudio.google.com/docs/pricing)
- Deepgram Nova-3 STT is about $0.0043/min pre-recorded and $0.0048/min streaming (promo; $0.0077 regular). Voice Agent API is quoted at $0.041–$0.163/min by tier. These are THIRD-PARTY figures. — [Deepgram pricing](https://www.deepgram.com/pricing) (official page not fetched); [Cekura on Deepgram pricing](https://www.cekura.ai/blogs/deepgram-pricing); [HappyRobot](https://www.happyrobot.ai/hub/deepgram-pricing)
- ElevenLabs Agents per-minute price conflicts across sources: ~$0.08/min included, "from $0.17 per extra minute", or $5.50/hr. ElevenLabs Flash voice component is quoted at ~$0.04/min. — [CostBench](https://www.costbench.com/compare/deepgram-vs-elevenlabs/); [KrispCall](https://krispcall.com/general/elevenlabs-pricing/); [ElevenLabs vs Deepgram blog](https://elevenlabs.io/blog/elevenlabs-vs-deepgram)
- Image generation, OpenAI: gpt-image-2 / 2.5 / 2.6 cost $8 image input, $30 image output per MTok (batch $4/$15); text input $5. — [OpenAI API pricing](https://developers.openai.com/api/docs/pricing)
- Image generation, Google: `gemini-nano-banana-3` $1.50 in, $30 per MTok image output (batch $15). `gemini-3.1-flash-lite-image` $30/MTok image output. `gemini-3-pro-image` $120/MTok image output. — [Gemini API pricing](https://aistudio.google.com/docs/pricing)

### Inferences
- A knowledge base of 10M tokens embedded with text-embedding-3-small costs about $0.20. Re-embedding is not a budget concern.
- Voice calls cost about $0.05–$0.17 per minute all-in (STT + LLM + TTS, or a speech-to-speech model). At 2,000 five-minute follow-up calls per month that is ≈$500–1,700. Budget it as a separate line from agent text tokens.
- Voice minutes, image generation and web search should each get their own budget key in the gateway (section 4). They do not scale with agent count.

### Gaps
- Official Deepgram and ElevenLabs pricing pages were not fetched. Treat their figures as indicative.
- Per-image dollar prices for gpt-image-2.x were not computed; the token count per image was not given on the page.

---

## 3. Model routing per agent role, and the benchmark evidence

### Takeaway
Public leaderboards in late 2026 are saturated or fragmented (SWE-bench Verified is contaminated, and OSWorld-Verified tops out above the human baseline). Routing decisions should come from YesFig's own task evals, with public benchmarks only as a rough prior. Anthropic's own guidance: start with Opus 5.5, then step down (lower effort, then Sonnet 5.5, then Haiku 5.5) while measuring cost per completed task.

### Cited Findings
- Anthropic recommends starting with Opus 5.5, then trying lower effort, Sonnet 5.5 or Haiku 5.5, and comparing "cost per completed task". — [Claude pricing: cost optimization](https://platform.claude.com/docs/en/about-claude/pricing)
- The Claude API skill reference (cached 2026-11-03) says lower effort on the newest models often matches prior-generation models at high effort. It notes that a multi-model cascade loses prompt-cache reuse because caches are model-scoped. Measure the "most capable model at lower effort" baseline before building a cascade. — Claude API skill (bundled reference, `shared/cost-optimization.md` §2.6, not a public URL)
- SWE-bench Verified: OpenAI stopped reporting it in Feb 2026 over contamination concerns. The top Verified score cited is 79.2% (agents on Claude Opus 4.5); another unattributed figure is 93.9% (Claude Mythos Preview). AGGREGATOR, conflicting. — [Decode the Future: AI agent benchmarks 2026](https://decodethefuture.org/en/ai-agent-benchmarks-2026/)
- SWE-bench Pro public leaderboard (Oct 2026): Muse Spark 1.1 61.5%, GPT-5.4 (xHigh) 59.1%. AGGREGATOR. — [Decode the Future](https://decodethefuture.org/en/ai-agent-benchmarks-2026/)
- OSWorld-Verified top entry: 90.19% (agent framework, 100 steps, 25 Jul 2026). This is reportedly above the human baseline, so the benchmark no longer separates frontier agents. On the harder OSWorld 2.0 (v2.1, 500-step cap), Claude Opus 5 at max reasoning reached 44.33% binary / 77.67% partial. AGGREGATOR. — [Decode the Future](https://decodethefuture.org/en/ai-agent-benchmarks-2026/); [benchmarkingagents.com](https://benchmarkingagents.com/agent-benchmarks)
- τ²-bench (customer-support tool use), text version: top 87.9% pass^1 by Qwen3.5-397B-A17B (checked 13 Oct 2026). The original board froze on older models; newer models run on tau2/tau3. AGGREGATOR. — [Decode the Future](https://decodethefuture.org/en/ai-agent-benchmarks-2026/)
- Terminal-Bench 4.0: Claude Code + Claude Opus 5.5 (max effort) 64.85% ± 3.11. AGGREGATOR. — [Decode the Future](https://decodethefuture.org/en/ai-agent-benchmarks-2026/)
- Anthropic's multi-agent research system: "token usage by itself explains 80% of the variance" in BrowseComp performance; three factors together explain 95%. — [Anthropic Engineering: multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system)

### Inferences: proposed starting routing matrix (to validate with evals)

| YesFig department / agent | Primary model | Escalation / fallback | Cheap path | Notes |
|---|---|---|---|---|
| Executive / ops (briefs, planning, KPI synthesis) | Sonnet 5.5 (effort medium) | Opus 5.5 for quarterly plans and board docs | Haiku 5.5 for inbox triage | Low volume, high stakes per output |
| Gaming QA (play-testing via computer use) | Sonnet 5.5 + `computer_toolset_20260801` | Opus 5.5 on stuck states | Scripted/automated tests first; LLM only for exploratory play | Highest per-session tokens because of screenshots (section 5) |
| Gaming design (level/balance ideas, asset briefs) | Sonnet 5.5 | Opus 5.5 / Fable 5.2 for design reviews | — | Image gen for concept art: Nano Banana / gpt-image |
| Marketing content / SEO / ads / email | Sonnet 5.5 for drafts | Opus 5.5 for brand-critical copy | Haiku 5.5 for variants, meta tags, A/B lines; Batch API for bulk SEO | Batch (50% off) fits non-urgent bulk content |
| Insurance lead gen (scoring, enrichment, outreach drafts) | Haiku 5.5 | Sonnet 5.5 for complex leads | Batch for nightly scoring | If PHI is involved: HIPAA-ready org (section 6) |
| Insurance customer support | Haiku 5.5 or Sonnet 5.5 (pick by a τ²-style internal eval) | Human handoff; Opus 5.5 for complaints | Cached FAQ/KB prefix | Policy-grounded RAG; measure pass^k reliability, not pass@1 |
| Engineering code review / testing / security | Opus 5.5 (effort high) | Fable 5.2 for security audits (needs 30-day retention) | Sonnet 5.5 for lint-level review | Coding responds strongly to effort |
| Finance analysis | Sonnet 5.5 | Opus 5.5 for forecasts and variance analysis | Haiku 5.5 for categorization | Use code execution for numbers |
| Business development research | Sonnet 5.5 + web search ($10/1K searches) | Opus 5.5 lead with Sonnet/Haiku subagents for deep research | Haiku 5.5 for page summarization | Multi-agent research uses ~15x chat tokens (section 5) |

- Public benchmarks are no longer reliable for frontier differentiation. YesFig should build a small golden set per agent role, 30–100 tasks each, and run it on 2–3 candidate models and effort levels. This directly satisfies the requirement that the initial agent count be "validated through performance and cost testing".

### Gaps
- Official swebench.com, os-world.github.io and taubench leaderboards were not fetched directly. Every benchmark number above comes from aggregators and is partly vendor self-reported.
- No benchmark results were found for GPT-6.x or Gemini 4 models.
- GAIA and TheAgentCompany current results: not found.
- RouteLLM (router framework) current status and published savings: not verified.

---

## 4. Cost-control mechanisms and LLM gateways

### Takeaway
Use layered controls. (1) Use prompt caching and the Batch API everywhere they apply. (2) Tune effort and model per route. (3) Set per-agent token and task budgets in the model call. (4) Put an LLM gateway in front of all providers, with a virtual key per agent, per-key and per-team budgets, rate limits and fallbacks. (5) Set provider-level hard spend limits as a last-resort backstop. LiteLLM's open-source proxy covers virtual keys, budgets and rate limits; per-model-per-key budgets need its Enterprise license.

### Cited Findings
- Prompt caching (Claude): 5-minute writes cost 1.25x input, 1-hour writes 2x, reads 0.1x (0.05x on Opus 5.5/Sonnet 5.5; 0.025x on Fable 5.2). Caching pays off after 1 read (5m) or 2 reads (1h). — [Claude pricing: prompt caching](https://platform.claude.com/docs/en/about-claude/pricing)
- Batch API: 50% off input and output (Claude). OpenAI's Batch tier is also ~50%, and its "background" requests are 30–40% off. Gemini Batch is ~50%. — [Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing); [OpenAI pricing](https://developers.openai.com/api/docs/pricing); [Gemini pricing](https://aistudio.google.com/docs/pricing)
- Claude Batch API is NOT ZDR- or HIPAA-eligible (29-day retention). Do not batch PHI. — [Claude API and data retention](https://platform.claude.com/docs/en/build-with-claude/zero-data-retention)
- Claude task budgets (beta, `task-budgets-2026-03-13`) give the model a token ceiling for an agentic loop so it paces itself; the minimum total is 20,000. Managed Agents "session budgets" are hard, dollar-denominated, platform-enforced caps per session. — Claude API skill reference (cached 2026-11-03)
- The Claude Admin API includes spend limits and a Usage and Cost Analytics API (`.analytics.usage`, `.analytics.cost`). Spend limits are an early-access preview for Console organizations. — Claude API skill reference (cached 2026-11-03)
- The tool-use system prompt adds 286 tokens on Opus 5.5/Sonnet 5.5/Haiku 5.5. The computer-use toolset adds ~4,520 input tokens per request; the browser toolset ~6,610. The bash tool adds 325 tokens and the text editor 974. — [Claude pricing: tool use](https://platform.claude.com/docs/en/about-claude/pricing)
- Web fetch: use `max_content_tokens` "to protect against inadvertently fetching large content". An average webpage is ~2,500 tokens; a research-paper PDF ~125,000. — [Claude pricing: web fetch](https://platform.claude.com/docs/en/about-claude/pricing)
- LiteLLM proxy (open-source, self-hosted): virtual keys, budgets, rate limits and spend tracking. Budgets require a database. Per-model budgets per key, temporary budget increases and rate-limit tiers are Enterprise features needing `LITELLM_LICENSE`. — [LiteLLM budgets and rate limits](https://docs.litellm.ai/docs/proxy/users); [LiteLLM per-model budgets](https://docs.litellm.ai/docs/proxy/per_model_budgets.md); [LiteLLM Enterprise](https://docs.litellm.ai/docs/enterprise); [LiteLLM multi-tenant architecture](https://docs.litellm.ai/docs/proxy/multi_tenant_architecture)
- Portkey: the open-source gateway is MIT-licensed. Portkey says Gateway 2.0 includes budget limits with no license keys (vendor claim). Portkey was reportedly acquired by Palo Alto Networks. — [Portkey Gateway 2.0 blog](https://portkey.ai/blog/gateway-2-0/); [Portkey gateway discussion #1576](https://github.com/Portkey-AI/gateway/discussions/1576); [AgentsIndex comparison](https://agentsindex.ai/blog/litellm-vs-portkey-vs-helicone-ai-gateway)
- Helicone: the license is CONFLICTING. The README says Apache 2.0; one comparison says the Helicone AI Gateway moved to GPLv3 in Nov 2025. Check the LICENSE file before adopting. — [Helicone GitHub](https://github.com/helicone/helicone); [AgentsIndex comparison](https://agentsindex.ai/blog/litellm-vs-portkey-vs-helicone-ai-gateway); [Helicone open-source docs](https://docs.helicone.ai/references/open-source)

### Inferences: recommended cost-control architecture
1. **Gateway layer.** Route all agent traffic through a self-hosted LiteLLM proxy (or Portkey OSS), with one virtual key per agent. Tag each key with `team` = department and `agent_id`. Set a monthly USD budget per key and per team, a soft alert at 80%, and a hard block at 100%. Add RPM/TPM rate limits and fallback chains (e.g. Sonnet 5.5, then gpt-6.2-sol, then Gemini 4 Neon). Fallbacks change behavior, so eval them too.
2. **Request layer.** Use stable, cached prefixes: system prompt, then tools, then KB snippets. Keep timestamps and IDs after the cache breakpoint. Set `max_tokens` per route. Use context editing or compaction for long loops. Use `effort` per route (Opus 5.5 defaults to medium). Use task budgets on agentic loops.
3. **Workload layer.** Run every non-interactive job (nightly SEO, lead scoring, report generation, eval runs) through the Batch API at 50% off, unless it carries PHI or ZDR data.
4. **Routing layer.** Start each role on the most capable model at low/medium effort. Step down to Sonnet or Haiku only where evals show parity. Add a cascade (small model first, escalate on low confidence) only where it beats single-model-low-effort on cost per completed task, because cascades lose cache reuse.
5. **Backstops.** Set provider spend limits per workspace or project (Claude Console workspaces, OpenAI project budgets). Add a kill switch per agent key. Send a daily cost anomaly alert, e.g. any key above 3x its 7-day average.
6. **Per-agent headcount gating.** Add a new agent only after it passes its eval threshold and its measured cost per completed task × expected volume fits the department budget.

### Gaps
- Cloudflare AI Gateway and Kong AI Gateway features, licenses and pricing were not verified.
- OpenRouter's fee structure was not verified.
- The LiteLLM core license (MIT for non-enterprise directories, per background knowledge) was not checked on the LICENSE file.
- RouteLLM published cost-savings figures were not verified.

---

## 5. Real-world token usage and a worked monthly cost estimate (30 and 100 agents)

### Takeaway
Agent workloads use many times more tokens than chat: Anthropic reports ~4x for single agents and ~15x for multi-agent systems. With caching and a Haiku/Sonnet-heavy mix, a 30-agent workforce models at roughly $1.7K–13.5K/month in raw LLM tokens, and $2.3K–18K with a 35% overhead buffer. A 100-agent workforce models at roughly $5.3K–42K raw, $7.2K–57K buffered. Opus-class coding agents and computer-use QA agents dominate the bill.

### Cited Findings
- "agents typically use about 4× more tokens than chat interactions", and "multi-agent systems use about 15× more tokens than chats". Multi-agent systems need tasks "where the value of the task is high enough" to justify the cost. — [Anthropic Engineering: multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system)
- Image tokens on Claude: cost = ⌈width/28⌉ × ⌈height/28⌉ visual tokens. Claude 4.7+ models use a high-resolution tier (max long edge 2,576 px, max 4,784 visual tokens). A 1920×1080 screenshot is not resized on the high-res tier and costs 2,691 tokens. Computer-use screenshots exceeding limits are rejected, not downscaled, so resize them client-side. — [Claude Vision docs](https://platform.claude.com/docs/en/build-with-claude/vision)
- High-resolution images "can use up to roughly three times more visual tokens". The docs advise downsampling if extra fidelity isn't needed. — [Claude Vision docs](https://platform.claude.com/docs/en/build-with-claude/vision)
- Computer-use toolset overhead: ~4,520 input tokens per request (cacheable prefix). — [Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- Anthropic's worked example: a 1-hour Managed Agents coding session on Opus 5.5 with 50K input and 15K output costs $0.58 ($0.428 with 40K cache reads). — [Claude pricing: Managed Agents](https://platform.claude.com/docs/en/about-claude/pricing)

### Inferences: cost formula and worked estimate (model assumptions are mine, labeled)

**Per-task cost formula**

```
cost_task = (U × p_in + W × p_cache_write + R × p_cache_read + O × p_out) / 1,000,000
            + searches × $0.01 + other tool fees
monthly_agent = cost_task × tasks_per_day × working_days (22) × (1 + retry/overhead factor)
monthly_total = Σ_agents monthly_agent + voice minutes + image gen + gateway/observability infra
```
U = uncached input, W = cache-written input, R = cache-read input, O = output (including thinking) tokens, summed over all turns of the agent loop.

**Assumed task profiles (ASSUMPTIONS: replace with measured values from pilot traces)**

| Class | Model | Tokens per task | Cost/task |
|---|---|---|---|
| A. Light (triage, support reply, lead score) | Haiku 5.5 | 30K input (24K cache read, 6K write), 2K output | $0.002 |
| B. Standard agentic (content draft, research brief, finance analysis) | Sonnet 5.5 | 200K input (170K read, 30K write), 10K output | $0.19 (≈$0.50 with no caching) |
| C. Heavy reasoning / code review / security | Opus 5.5 | 1M input (900K read, 100K write), 40K output | $1.48 (≈$4.80 with no caching; $2.78 on Fable 5.2) |
| D. Computer-use game QA session (100 steps) | Sonnet 5.5 | per step: ~1.5K new tokens (screenshot downsampled to ~1280×720 ≈1.2K tokens + result), ~30K cached history read, ~300 output. Session: 150K write, 3M read, 30K output | $0.98/session ($1.95 on Opus 5.5) |

The per-task costs are computed from the verified Claude prices in section 1.

**Volume scenarios (tasks or sessions per agent per working day, ASSUMED)**

| Class | Low | Medium | High | Monthly cost per agent (low / med / high) |
|---|---|---|---|---|
| A | 100 | 300 | 1,000 | $4 / $13 / $44 |
| B | 10 | 30 | 80 | $42 / $127 / $338 |
| C | 5 | 15 | 40 | $163 / $488 / $1,302 |
| D | 4 | 12 | 30 | $86 / $257 / $644 |

**Fleet mix (ASSUMED)**
- 30 agents = 8 A + 14 B + 5 C + 3 D.
- 100 agents = 30 A + 45 B + 15 C + 10 D.

| Fleet | Low (raw) | Medium (raw) | High (raw) | With 1.35x overhead (retries, multi-agent fan-out, eval runs, web search) |
|---|---|---|---|---|
| 30 agents | ≈$1,700 | ≈$5,100 | ≈$13,500 | ≈$2,300 / $6,900 / $18,300 |
| 100 agents | ≈$5,300 | ≈$16,000 | ≈$42,500 | ≈$7,200 / $21,600 / $57,400 |

Notes on the estimate:
- Class C (5 Opus agents) is ~48% of the 30-agent medium bill, and class D is ~15%. Effort tuning and caching on those two classes give the biggest savings.
- Without prompt caching, B and C costs rise ~2.6x–3.2x. Caching is the single largest lever.
- Moving eligible B/C work to the Batch API cuts that work by 50%.
- Add separately: voice (≈$0.05–0.17/min, section 2); image generation; gateway and observability hosting (a small VM plus Postgres, likely <$300/month self-hosted, UNVERIFIED); Managed Agents runtime at $0.08/session-hour if used.
- If US-only inference is required, multiply Claude token costs by 1.1.
- Gemini 3.8 Flash prices double in 2027. Re-check any Gemini-routed lines annually.

**Validation method (satisfies the "validate initial agent count" requirement)**
1. Run a 2–4 week pilot with 5–8 agents, one per department.
2. Log `usage` (input, cache_read, cache_write, output) per task via the gateway and observability tool.
3. Replace the assumed profiles with measured p50/p90 tokens per task and success rate.
4. Compute cost per completed task = total spend ÷ tasks passing QA.
5. Scale headcount only where cost per completed task is below the human or contractor benchmark and eval pass rate is above threshold.

### Gaps
- No verified public figure for typical tokens per coding-agent task or per computer-use step from a primary source. The profiles above are assumptions and must be replaced with pilot measurements.
- The 1.35x overhead factor is a judgment call, not a sourced figure.

---

## 6. Observability, evaluation and data handling (ZDR, HIPAA BAA, US residency)

### Takeaway
Langfuse (MIT core, with an "ee" carve-out) is a solid self-hostable choice for per-agent cost and quality tracing. For health-insurance data, Anthropic offers self-serve HIPAA readiness (BAA in the Console) on the Claude API. That covers core Messages features but excludes Batch, Files API, code execution, Managed Agents and Claude Code. Fable 5.2 can't run under ZDR without authorization. OpenAI's API HIPAA use requires a BAA plus ZDR or modified retention. Google's Gemini API in AI Studio reportedly has no BAA, so use Vertex AI under the Google Cloud BAA for PHI.

### Cited Findings
- Langfuse license: "MIT Expat" for everything outside `ee/`, `web/src/ee/`, `worker/src/ee/` and `packages/shared/src/server/ee/`. Those directories fall under `ee/LICENSE`. — [Langfuse LICENSE](https://raw.githubusercontent.com/langfuse/langfuse/main/LICENSE)
- Claude OpenTelemetry export (beta): ZDR-eligible, not HIPAA-eligible. HIPAA orgs can export metadata only. — [Claude API and data retention](https://platform.claude.com/docs/en/build-with-claude/zero-data-retention)
- Claude HIPAA readiness: "Eligible organizations can review and execute the BAA and enable HIPAA readiness directly from the Claude Console". The setting is permanent once enabled and enforced per organization. Use a separate org for non-HIPAA workloads. — [Claude API and data retention](https://platform.claude.com/docs/en/build-with-claude/zero-data-retention)
- Claude HIPAA-eligible features: Messages API, prompt caching, computer use tool, bash and text-editor tools, memory tool, PDF (inline), citations, structured outputs (no PHI in schemas), data residency, effort, fast mode, 1M context, and web search only with dynamic filtering off. NOT eligible: Batch API, Files API, code execution, MCP connector, Agent Skills, Managed Agents, message threads, context editing, web fetch. Claude Code is not covered. — [Claude API and data retention](https://platform.claude.com/docs/en/build-with-claude/zero-data-retention)
- Under HIPAA readiness the API returns a 400 for non-eligible features. — [Claude API and data retention](https://platform.claude.com/docs/en/build-with-claude/zero-data-retention)
- Claude Legacy ZDR is by request to sales. It excludes Console, Managed Agents, Batch and Files. Covered Models (Fable 5.x, Mythos 5.x) need 30-day retention. Flagged content may be retained up to 2 years under any arrangement. — [Claude API and data retention](https://platform.claude.com/docs/en/build-with-claude/zero-data-retention)
- On Bedrock and Google-managed Vertex, the cloud provider is the data processor; use their compliance documentation. Claude Models on Google Cloud (Anthropic managed) and Claude Platform on AWS follow Anthropic's retention and HIPAA terms. — [Claude API and data retention](https://platform.claude.com/docs/en/build-with-claude/zero-data-retention)
- US data residency: `inference_geo: "us"` costs 1.1x on Claude 4.6+ and is HIPAA- and ZDR-eligible. — [Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- OpenAI: PHI may not be processed unless the BAA expressly lists the OpenAI API as an Eligible Service. HIPAA eligibility is "contingent on Customer's account being provisioned with Zero Data Retention or Modified Abuse Monitoring". — [OpenAI HIPAA endpoints PDF](https://cdn.openai.com/osa/hipaa-endpoints.pdf); [OpenAI HIPAA guide PDF](https://cdn.openai.com/osa/hipaa-guide.pdf); [OpenAI help: HIPAA eligible products](https://help.openai.com/en/articles/20001069-hipaa-eligible-products-and-functionality)
- OpenAI regional processing adds 10%; Private Inference adds 40%. — [OpenAI API pricing](https://developers.openai.com/api/docs/pricing)
- Google: a July 2026 compliance toolkit says the Gemini API (AI Studio) has no BAA; use Vertex AI under the Google Cloud BAA for PHI. THIRD-PARTY. — [Paubox AI healthcare HIPAA toolkit](https://www.paubox.com/hubfs/gated-assets/ai-healthcare-toolkit/ai-healthcare-hipaa-toolkit.pdf?hsLang=en)

### Inferences
- Suggested split: (a) one Claude org/workspace with HIPAA readiness for insurance support and lead-gen agents that touch health data, run synchronously with no Batch or Files API and Opus/Sonnet/Haiku 5.5 only (not Fable 5.2); (b) a separate standard org for all other departments, where Batch and Managed Agents are allowed.
- Langfuse self-hosted, fed by the gateway's callbacks, gives per-agent and per-department cost, latency and trace views. Exporting spans with OpenTelemetry GenAI attributes keeps the tooling vendor-neutral.
- Run regression evals before each prompt or model change, in CI, using promptfoo or DeepEval-style suites (licenses not verified).
- Insurance lead gen is regulated for consent and outreach (e.g. TCPA for calls and texts). That is outside this note's scope but affects the voice-agent design.

### Gaps
- Arize Phoenix, LangSmith, Braintrust, promptfoo and DeepEval licenses and features were not verified in this session.
- The OpenTelemetry GenAI semantic conventions status (experimental vs stable) was not verified.
- Google Vertex AI ZDR configuration and its official HIPAA scope for Gemini 4 models were not verified from Google's own documentation.
- xAI, Together and other hosted open-weight providers: BAA and ZDR availability not verified.
