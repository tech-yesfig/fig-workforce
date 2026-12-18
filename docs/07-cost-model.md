# 07. Cost Model

This document sets out what the platform costs to build and to run, the assumptions behind every figure, and the controls that keep spend inside budget. All prices are USD list or on-demand prices as of December 2026 unless noted.

**How to read the numbers.** Figures quoted from the research report are marked as such. Figures this document derives are labeled **estimate**, and their assumptions are stated beside them. Every derived figure is kept consistent with the report's totals. The first month of the pilot should replace modeled numbers with measured ones (see [09-pilot-validation-plan.md](09-pilot-validation-plan.md)).

Related documents: [01-executive-summary.md](01-executive-summary.md), [02-architecture.md](02-architecture.md), [03-tech-stack-and-open-source.md](03-tech-stack-and-open-source.md), [04-agent-catalog.md](04-agent-catalog.md), [05-game-testing-platform.md](05-game-testing-platform.md), [08-implementation-roadmap.md](08-implementation-roadmap.md), [10-risks-and-open-questions.md](10-risks-and-open-questions.md).

---

## 1. Summary

| Item | Figure | Source |
|---|---|---|
| Build labor, 5-month MVP | $185k–$275k mostly offshore; ~$330k hybrid; ~$467k all-US | Report |
| Build labor, full 12-month rollout | $0.54M–$0.81M mostly offshore; ~$0.95M hybrid; ~$1.37M all-US | Report |
| Contingency | Add 15–20% | Report |
| Monthly running cost, 30 agents (excl. staff) | ~$4.7k / ~$11.5k / ~$26k (low / medium / high) | Report |
| Monthly running cost, 100 agents (excl. staff) | ~$12k / ~$31k / ~$73k | Report |
| LLM tokens as share of running cost | 50–80% | Report |
| First-year non-labor spend at medium volume | ~$150k–$200k | Report |
| Run team after go-live (2–3 FTE) | ~$0.25M–$0.6M per year (~$21k–$50k per month) | Report |

The two most expensive recurring inputs are human: the run team and the licensed producers' approval time. Tokens and servers come after them.

---

## 2. Build cost

### 2.1 Assumptions (from the report and research notes)

| Assumption | Value | Basis |
|---|---|---|
| US blended salary | ~$150k | BLS software developer median $133,080 ([BLS](https://www.bls.gov/ooh/computer-and-information-technology/software-developers.htm)); Levels.fyi AI engineer ~$155k ([Levels.fyi](https://www.levels.fyi/t/software-engineer/title/ai-engineer)) |
| Loading factor | 1.3x (benefits, taxes, equipment; an assumption, not sourced) | ~$16.3k per US FTE-month |
| Offshore / contract rate | $40–60/hour x 160 hours = $6.4k–$9.6k per FTE-month (mid-point $50/hour = $8k) | [Index.dev](https://www.index.dev/blog/latam-developer-hourly-rates); [Lemon.io](https://lemon.io/salary-report/) |
| MVP team | 5.75 FTE for 5 months | Research notes |
| Full rollout team | 7 FTE for 12 months (cumulative, includes MVP) | Research notes |

### 2.2 Core team

| Role | Allocation |
|---|---|
| Product owner / AI program lead | 0.5 FTE |
| Tech lead / agent architect | 1 FTE |
| AI/agent engineers | 1–2 FTE |
| Backend engineer (Python/TypeScript) | 1 FTE |
| Frontend engineer (Next.js) | 1 FTE |
| DevOps/SRE | 0.5 FTE |
| Game-test automation engineer | 0.5–1 FTE |
| Security and compliance lead (fractional) | 0.25 FTE |
| **Total** | **5.75–7 FTE** |

### 2.3 Three staffing scenarios

| Scenario | Composition | MVP (5.75 FTE x 5 months) | Full rollout (7 FTE x 12 months, cumulative) |
|---|---|---|---|
| **A. Mostly offshore / contract** | All roles at $40–60/hour | **$185k–$275k** | **$0.54M–$0.81M** |
| **B. Hybrid** | US tech lead, AI engineer and product owner; remaining roles offshore | **~$330k** | **~$0.95M** |
| **C. All-US** | All roles US, loaded | **~$467k** | **~$1.37M** |

Arithmetic check (estimate): all-US MVP = 5.75 x 5 x $16.3k ≈ $469k; all-US full = 7 x 12 x $16.3k ≈ $1.37M; offshore MVP = 5.75 x 5 x ($6.4k to $9.6k) ≈ $184k–$276k; hybrid MVP = 2.5 US FTE x 5 x $16.3k + 3.25 offshore FTE x 5 x $8k ≈ $334k.

### 2.4 With contingency (estimate)

| Scenario | MVP + 15–20% | Full rollout + 15–20% |
|---|---|---|
| A. Mostly offshore | ~$213k–$330k | ~$0.62M–$0.97M |
| B. Hybrid | ~$380k–$396k | ~$1.09M–$1.14M |
| C. All-US | ~$537k–$560k | ~$1.58M–$1.64M |

### 2.5 Year-one total (estimate)

Build labor with contingency plus the report's first-year non-labor spend at medium volume (~$150k–$200k):

| Scenario | Year-one total (estimate) |
|---|---|
| A. Mostly offshore | ~$0.77M–$1.17M |
| B. Hybrid | ~$1.24M–$1.34M |
| C. All-US | ~$1.73M–$1.84M |

Not included: time of existing staff (game developers adding hooks, seven department owners at a few hours per week each, licensed producers' approval time), outside counsel fees, an optional RL specialist contract, and penetration-test fees. These were not priced in the research and must be budgeted separately (see section 9).

---

## 3. Model price table

### 3.1 Anthropic Claude (primary; verified on the official pricing page)

Prices per million tokens ([Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing)).

| Model | Input | 5-min cache write | 1-hour cache write | Cache read | Output | Batch input / output |
|---|---|---|---|---|---|---|
| Haiku 5.5 (prompts up to 100K tokens) | $0.10 | $0.125 | $0.20 | $0.01 | $0.50 | $0.05 / $0.25 |
| Haiku 5.5 (prompts over 100K tokens) | $0.50 | $0.625 | $1.00 | $0.05 | $2.50 | $0.25 / $1.25 |
| Sonnet 5.5 | $2 | $2.50 | $4 | $0.10 (0.05x) | $10 | $1 / $5 |
| Opus 5.5 | $4 | $5 | $8 | $0.20 (0.05x) | $20 | $2 / $10 |
| Fable 5.2 | $8 | $10 | $16 | $0.20 (0.025x) | $40 | $4 / $20 |

Other Claude pricing that affects the model:

| Item | Price |
|---|---|
| Batch API | 50% off input and output; stacks with caching. **Not HIPAA-eligible**, so never used for PHI |
| US-only inference (`inference_geo: "us"`) | 1.1x on all token categories |
| Web search | $10 per 1,000 searches plus tokens |
| Code execution | 1,550 free hours per organization per month, then $0.05 per hour per container |
| Managed Agents runtime | $0.08 per session-hour (if used; not HIPAA-eligible) |
| Fast mode | $8/$40 on Opus 5.5; $16/$80 on Fable 5.2 |
| Computer-use toolset overhead | ~4,520 input tokens per request (cacheable) |
| Tokenizer note | Claude 4.7+ tokenizers produce ~30% more tokens for the same text than earlier models; re-baseline older estimates |

### 3.2 Fallback providers (verified on official pricing pages)

| Provider | Model | Input | Output | Notes |
|---|---|---|---|---|
| OpenAI | gpt-6-luna | $0.10 | $0.50 | Small tier ([OpenAI pricing](https://developers.openai.com/api/docs/pricing)) |
| OpenAI | gpt-6.2-sol | $2 | $10 | Mid tier |
| OpenAI | gpt-6.3-astra | $8 | $40 | Top tier |
| Google | Gemini 4 Hydrogen | $1.50 | $7.50 | ([Gemini pricing](https://aistudio.google.com/docs/pricing)) |
| Google | Gemini 4 Carbon | $4 | $20 | Flagship |
| Google | Gemini 3.8 Flash | $0.75 in 2026, $1.50 from 2027 | $3.75 in 2026, $7.50 from 2027 | **Prices double on January 1, 2027** |

Fallbacks need their own evals because they change behavior. For PHI, Gemini must run through Vertex AI under the Google Cloud BAA, and OpenAI needs a BAA plus zero or modified data retention.

### 3.3 Self-hosting

Self-hosting open-weight models does not pay at this scale. One H100 rented 24/7 (about $4–11 per GPU-hour, roughly $2.9k–$8k per month) costs more than the whole modeled low-usage 30-agent API bill ([Together AI pricing](https://www.together.ai/pricing)).

---

## 4. Per-agent cost formula

### 4.1 Formula (from the research notes)

```
cost_task     = (U x p_in + W x p_cache_write + R x p_cache_read + O x p_out) / 1,000,000
                + searches x $0.01 + other tool fees
monthly_agent = cost_task x tasks_per_day x 22 working days x (1 + overhead factor)
monthly_total = sum of monthly_agent over all agents + voice minutes + image generation
                + gateway and observability infrastructure
```

U = uncached input tokens, W = cache-written input tokens, R = cache-read input tokens, O = output tokens (including thinking), summed across all turns of the agent loop. The modeled overhead factor is **1.35x** for retries, multi-agent fan-out, eval runs and web search (a judgment call, not a sourced figure).

For the go/no-go gate, the cost that matters is the fully loaded cost per completed task:

```
cost_per_completed_task = (LLM + compute + tools + human review minutes x reviewer hourly rate)
                          / tasks that pass QA
```

### 4.2 Modeled task classes (assumptions to be replaced with pilot traces)

| Class | Model | Tokens per task | Cost per task |
|---|---|---|---|
| A. Light (triage, support reply, lead score) | Haiku 5.5 | 30K input (24K cache read, 6K cache write), 2K output | $0.002 |
| B. Standard agentic (content draft, research brief, finance analysis) | Sonnet 5.5 | 200K input (170K read, 30K write), 10K output | $0.19 (~$0.50 without caching) |
| C. Heavy reasoning, code review, security | Opus 5.5 | 1M input (900K read, 100K write), 40K output | $1.48 (~$4.80 without caching; $2.78 on Fable 5.2) |
| D. Computer-use game QA session (100 steps) | Sonnet 5.5 | 150K write, 3M read, 30K output per session | $0.98 per session ($1.95 on Opus 5.5) |

| Class | Tasks per agent per working day (low / medium / high) | Monthly LLM cost per agent, raw (low / medium / high) |
|---|---|---|
| A | 100 / 300 / 1,000 | $4 / $13 / $44 |
| B | 10 / 30 / 80 | $42 / $127 / $338 |
| C | 5 / 15 / 40 | $163 / $488 / $1,302 |
| D | 4 / 12 / 30 | $86 / $257 / $644 |

Fleet mix: **30 agents = 8 A + 14 B + 5 C + 3 D**; **100 agents = 30 A + 45 B + 15 C + 10 D**.

| Fleet | Raw (low / medium / high) | With 1.35x buffer (low / medium / high) |
|---|---|---|
| 30 agents | ~$1.7k / ~$5.1k / ~$13.5k | **~$2.3k / ~$6.9k / ~$18.3k** |
| 100 agents | ~$5.3k / ~$16k / ~$42.5k | **~$7.2k / ~$21.6k / ~$57.4k** |

Under these assumptions the five Opus-class agents make up about 48% of the 30-agent medium bill, and the three computer-use QA agents about 15%. Without prompt caching, standard and heavy tasks cost 2.6–3.2x more.

### 4.3 Worked example (estimate)

**Agent:** a Class B Sonnet 5.5 agent producing SEO content briefs, at medium volume.

**Step 1: LLM cost per task.**

| Component | Tokens | Price per million | Cost |
|---|---|---|---|
| Cache reads | 170,000 | $0.10 | $0.0170 |
| Cache writes (5-minute) | 30,000 | $2.50 | $0.0750 |
| Output | 10,000 | $10.00 | $0.1000 |
| **Total** | | | **$0.192** |

**Step 2: Monthly LLM cost.** 30 tasks per day x 22 days = 660 tasks. 660 x $0.192 = $127 raw. With the 1.35x buffer: **~$171 per month**. Because this is non-PHI bulk work, moving it to the Batch API would cut the token cost roughly in half.

**Step 3: Fully loaded cost per completed task.** The following inputs are illustrative assumptions, not research figures:

| Input | Assumed value |
|---|---|
| Compute | ~$19 per month (Cloud Run, scheduled ~8 active hours per day; research notes) |
| Human review | 2 minutes per task at an assumed $50/hour reviewer cost = 22 hours = $1,100 per month |
| Success rate | 88% = 581 tasks pass QA |

(171 + 19 + 1,100) / 581 = **~$2.22 per completed task**.

**Step 4: Compare to the human baseline.** If the measured human baseline is 30 minutes per brief at the same $50/hour, the human cost is $25 per brief. $2.22 is about 9% of the baseline, which passes the "at or below half the human baseline" gate.

**What the example shows.** Human review time dominates the loaded cost: it is about 85% of the total. If review took 15 minutes per task instead of 2, the loaded cost would rise to about $14.50 per completed task (58% of baseline) and the agent would fail the gate. Approval bandwidth, not tokens, decides most go/no-go outcomes.

---

## 5. Monthly operating cost

### 5.1 Report table (authoritative totals)

| Monthly line item (excl. staff) | 30 agents: low / medium / high | 100 agents: low / medium / high | Basis |
|---|---|---|---|
| LLM tokens (with 1.35x buffer) | $2.3k / $6.9k / $18.3k | $7.2k / $21.6k / $57.4k | Modeled task profiles, verified Claude prices |
| Agent compute, Postgres, Redis, Pub/Sub, logging | $1.5k / $2.2k / $3k | $4k / $6.5k / $9k | Cloud Run/GKE, Cloud SQL, Memorystore, Cloud Logging at $0.50/GiB |
| Game test fleets (60 h/month) | $0.5k / $1.5k / $3k | $0.5k / $2k / $4k | Headless 100–500 players $82–407; hybrid 500-player fleet $25–45/h |
| Observability | $0.3k / $0.6k / $1.2k | $0.3k / $0.8k / $1.2k | Langfuse Pro ~$263 (30) to ~$411 (100), plus Logging/Grafana |
| Temporal, integration brokers, sandboxes, parsing | $0.1k / $0.3k / $0.6k | $0.1k / $0.5k / $1k | Temporal pay-as-you-go ~$70–225; Arcade/Composio; E2B |
| **Total** | **~$4.7k / ~$11.5k / ~$26k** | **~$12k / ~$31k / ~$73k** | |
| Optional AI voice for insurance follow-ups | +$0.5k–$1.7k | +$0.5k–$1.7k | 2,000 five-minute calls at $0.05–$0.17/min |

Sources: [Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing), [GKE pricing](https://cloud.google.com/kubernetes-engine/pricing), [Cloud SQL pricing](https://cloud.google.com/sql/pricing), [Memorystore pricing](https://cloud.google.com/memorystore/docs/redis/pricing), [Observability pricing](https://cloud.google.com/products/observability/pricing), [Langfuse pricing](https://langfuse.com/pricing), [Temporal pricing](https://temporal.io/pricing), [OpenAI pricing](https://developers.openai.com/api/docs/pricing). Several GCP rates came from search snippets of official pages, and per-bot and per-emulator density figures are unbenchmarked assumptions.

### 5.2 Detailed breakdown (estimate)

The report groups some lines. The tables below split them into the categories the team will budget against. The split is an **estimate**; each group still sums to the report's line total, except where flagged.

Unit-price basis (research notes): Cloud SQL 4 vCPU / 16 GiB ~$200 single-zone or ~$400 HA; Memorystore 5 GiB ~$100–180; Pub/Sub under $50; Cloud Logging $0.50/GiB at 200–500 GiB per month; Cloud Run agent worker ~$19/month (8 active hours per day) to ~$58/month (always-on); GKE Autopilot ~$40/month always-on plus $73 cluster fee; Temporal ~$50 per million actions plus 10% support; E2B ~$0.05 per vCPU-hour; Arcade ~$25/month plus $0.01 per call; paid parser ~$4 per 1,000 pages.

**30 agents**

| Category | Low | Medium | High | Assumptions |
|---|---|---|---|---|
| LLM tokens | $2,300 | $6,900 | $18,300 | Report |
| Compute (agent workers, dashboard, API, LiteLLM gateway) | $900 | $1,300 | $2,000 | Low: scheduled Cloud Run (~$570) plus platform services; high: always-on Cloud Run (~$1,735) plus services |
| Database, cache and messaging (Cloud SQL + pgvector, Memorystore, Pub/Sub) | $400 | $650 | $750 | Low: single-zone; medium and high: HA (~$400) plus Redis and storage |
| Cloud Logging | $200 | $250 | $250 | 400–500 GiB at $0.50/GiB |
| *Subtotal: compute, DB, logging* | *$1,500* | *$2,200* | *$3,000* | *Matches report line* |
| Observability (Langfuse plus monitoring) | $300 | $600 | $1,200 | Langfuse Pro ~$263; Teams add-on (+$300) from medium; Grafana or Cloud Monitoring usage at high |
| Temporal Cloud | $70 | $80 | $80 | ~1.35M actions per month, plus 10% support |
| Integrations (Arcade/Composio, OAuth brokers) | $0 | $75 | $200 | Free tier at low; Arcade Team plus calls above |
| Sandboxes (E2B) | $15 | $75 | $170 | Agent-written code volume |
| Parsing (paid fallback parser) | $15 | $70 | $150 | ~$4 per 1,000 failed pages |
| *Subtotal: Temporal, integrations, sandboxes, parsing* | *~$100* | *$300* | *$600* | *Matches report line* |
| Game-test fleet runs (60 h/month) | $500 | $1,500 | $3,000 | Low: headless bots only; medium/high: hybrid 500-player fleet at $25–45/h x 60 h, plus emulators |
| **Total** | **~$4.7k** | **~$11.5k** | **~$26k** | |

**100 agents**

| Category | Low | Medium | High | Assumptions |
|---|---|---|---|---|
| LLM tokens | $7,200 | $21,600 | $57,400 | Report |
| Compute | $2,700 | $4,300 | $6,300 | Low: scheduled Cloud Run (~$1,900) plus services; medium: GKE Autopilot (~$4k) after migration; high: always-on |
| Database, cache and messaging | $800 | $1,500 | $1,900 | Larger Cloud SQL with HA; larger Memorystore |
| Cloud Logging | $500 | $700 | $800 | 1,000–1,600 GiB at $0.50/GiB |
| *Subtotal: compute, DB, logging* | *$4,000* | *$6,500* | *$9,000* | *Matches report line* |
| Observability | $300 (see flag) | $800 | $1,200 | Langfuse Pro ~$411 at ~3M units; +$300 Teams add-on from medium |
| Temporal Cloud | $250 (see flag) | $250 | $250 | ~4.5M actions per month ≈ $225 plus 10% support |
| Integrations | $25 | $100 | $300 | |
| Sandboxes (E2B) | $25 | $75 | $250 | |
| Parsing | $25 | $75 | $200 | |
| *Subtotal: Temporal, integrations, sandboxes, parsing* | *~$300 (report: $100)* | *$500* | *$1,000* | |
| Game-test fleet runs (60 h/month) | $500 | $2,000 | $4,000 | 300–500 player fleets plus emulator pool |
| **Total** | **~$12k** | **~$31k** | **~$73k** | |

**Flag (inconsistency in the report).** At 100 agents the report's "low" figures for Temporal and related services ($0.1k) and for observability ($0.3k) are below the report's own unit estimates: Temporal alone is about $225 per month at 100 agents, and Langfuse Pro about $411. Using the unit estimates raises the low total by roughly $0.3k–$0.4k, to about $12.3k–$12.4k, which still rounds to the report's "~$12k". Budget on the unit estimates.

**Game-fleet note.** The game-fleet line includes the LLM tokens of the simulated LLM players (for example ~30 Haiku state agents and ~8 Sonnet agents in a 500-player run). The LLM-token line covers the platform's own agents, including the three computer-use QA agents in the 30-agent mix. Campaigns are assumed at 2 hours per day for 30 days (60 hours per month); running 24/7 would multiply the fleet line by 12.

### 5.3 Reference unit costs for game testing (research estimates)

| Fleet | Compute cost |
|---|---|
| 100 / 300 / 500 headless bots (GKE Autopilot on-demand, 0.25 vCPU / 0.5 GiB each) | ~$1.36 / ~$4.08 / ~$6.79 per hour; ~$82 / ~$245 / ~$407 per 60-hour month |
| Hybrid 500-player fleet (460 bots, 30 Haiku, 8 Sonnet, 2 vision, 5–10 emulators) | ~$25–45 per hour |
| Same 500 players all on Sonnet from pixels | ~$4,700 per hour |
| 100 Haiku state-mode LLM players | ~$11 per hour (compute under $1–5 per hour) |
| Firebase Test Lab | $5/hour per physical device; $1/hour per virtual device |
| EC2 Mac (iOS simulators) | ~$0.88–$1.23 per hour, 24-hour minimum |

---

## 6. Cost-control mechanisms

Cost control is built into four layers plus a headcount gate.

| Layer | Mechanism | Detail |
|---|---|---|
| **Gateway** | LiteLLM virtual key per agent | Tagged with `team` = department and `agent_id`; monthly USD budget per key and per team; alert at 80%; hard block at 100%; RPM/TPM rate limits; fallback chains (for example Sonnet 5.5, then gpt-6.2-sol, then a Gemini 4 model) ([LiteLLM budgets](https://docs.litellm.ai/docs/proxy/users)). **Per-model budgets per key need the LiteLLM Enterprise license** ([LiteLLM enterprise](https://docs.litellm.ai/docs/enterprise)); Portkey OSS gateway is the fallback |
| **Request** | Caching and limits | Stable cached prefixes (system prompt, then tools, then knowledge-base snippets; timestamps and IDs after the cache breakpoint); per-route `max_tokens` and `effort`; per-ticket turn caps; Claude task budgets on agentic loops; `max_content_tokens` on web fetch |
| **Request** | Pre-call budget check | The control plane checks remaining budget before each call, because enforcement based on recorded spend lets in-flight work overshoot |
| **Workload** | Batch API | All non-interactive, non-PHI jobs (nightly SEO, report generation, eval runs, QA-lead ticket writing) run through Batch at 50% off. The HIPAA-ready organization cannot use Batch |
| **Routing** | Evals pick the rung | Start each role on the most capable model at low or medium effort; step down to Sonnet or Haiku only where evals show parity. Add a small-model-first cascade only where it beats a single model at low effort on cost per completed task, because caches are model-scoped and cascades lose cache reuse |
| **Backstop** | Kill switches and alerts | Provider spend limits per workspace; a global kill-switch flag checked before every model and tool call; a per-agent switch; Temporal workflow terminate; service-account revocation; daily anomaly alert for any key above 3x its 7-day average; GCP budget alerts wired to automatic shutdown of test fleets |
| **Separate keys** | Non-agent spend | Voice minutes, image generation and web search each get their own gateway budget key; they do not scale with agent count |
| **Headcount gate** | New agents | Add a new agent only after it passes its eval and its measured cost per completed task, multiplied by expected volume, fits the department budget |

---

## 7. Budget policy per department

### 7.1 Starting allocation (estimate)

The report does not set department budgets. The table below is a starting proposal derived from the report's 30-agent fleet mix (8 A + 14 B + 5 C + 3 D). The assignment of agents to classes is an **assumption** based on the report's routing matrix; adjust it once [04-agent-catalog.md](04-agent-catalog.md) is final and pilot traces exist.

| Department (agents) | Assumed class mix | Medium LLM tokens per month, with 1.35x buffer (estimate) |
|---|---|---|
| Executive (3) | 1 A + 2 B | ~$360 |
| Gaming (8) | 5 B + 3 D | ~$1,900 |
| Marketing (5) | 1 A + 4 B | ~$700 |
| Insurance (4) | 4 A | ~$70 |
| Engineering (4) | 4 C | ~$2,640 |
| Finance (3) | 1 A + 2 B | ~$360 |
| Business development (3) | 1 A + 1 B + 1 C | ~$850 |
| **Total (30)** | **8 A + 14 B + 5 C + 3 D** | **~$6,900** (matches report medium) |

Simulated-player fleets are budgeted separately under Gaming (report line: $1.5k medium at 30 agents). Insurance's token budget is tiny; its real cost is licensed-producer review time, which must be tracked in the cost-per-completed-task metric.

### 7.2 Policy rules (proposal)

1. **Platform-wide ceiling.** Leadership sets a monthly platform-wide spending ceiling in week one. The global kill switch enforces it.
2. **Department budget.** Each department owner holds a monthly LLM budget (team budget in LiteLLM) equal to the sum of its agents' budgets. Soft alert at 80%, hard block at 100%.
3. **Agent budget.** Each agent key gets a monthly budget equal to its measured cost per task x expected volume x 1.35. During shadow mode and the first live month, cap at 1.25x the modeled medium figure.
4. **Increases.** A temporary increase within a department's budget is a T2 action by the department owner. Raising a department budget or the platform ceiling is a T4 action.
5. **Anomalies.** Any key above 3x its 7-day average triggers an alert to the owner and the platform on-call. Repeat anomalies pause the agent pending review.
6. **Test fleets.** Each fleet run has a time-to-live and a GCP budget alert wired to automatic shutdown.
7. **Review cadence.** Monthly budget-versus-actual review by the product owner; quarterly portfolio ROI review (Phase 4).

---

## 8. Buy versus build

| Option | Pricing | Fit for YesFig |
|---|---|---|
| **Self-built platform (recommended)** | Build labor (section 2) plus ~$4.7k–$26k per month at 30 agents | Covers all departments, including simulated game players, approval tiers tied to producer licenses, and YesFig-owned ledgers |
| Salesforce Agentforce | ~$0.10 per action; an agent taking 2,000 actions a day costs ~$6k per month before licenses, roughly 100x self-built per-agent compute ([Agentforce pricing](https://www.salesforce.com/agentforce/pricing/)) | Customer-support style agents only; no game testing |
| Microsoft Copilot Studio | $0.01 per credit, or $200 per tenant per month for 25,000 credits ([Copilot Studio pricing](https://www.microsoft.com/en-us/microsoft-365-copilot/pricing/copilot-studio)) | Generic business agents; no game testing |
| Sierra, Decagon | Six figures per year; third-party estimates of $150k–$350k+ (Sierra) and $95k–$590k+ (Decagon), unconfirmed by the vendors ([Fin.ai on Decagon](https://fin.ai/learn/decagon-ai-pricing)) | Customer support only |
| Outcome-priced support (Fin, Sierra, Decagon) | ~$0.99–$2.50 per resolution, with vendor compliance tooling ([Fin.ai](https://fin.ai/learn/sierra-vs-decagon-vs-ada)) | **Worth a bake-off for the customer-facing insurance support channel only** |

None of the commercial products runs simulated game players. The recommendation is to build the platform and run a bake-off for insurance customer support during Phase 2 (see [08-implementation-roadmap.md](08-implementation-roadmap.md)).

---

## 9. Staffing opex after launch

| Cost | Figure | Notes |
|---|---|---|
| Run team: 2–3 FTE for platform upkeep, agent tuning and on-call | ~$0.25M–$0.6M per year (~$21k–$50k per month) | Report; depends on location mix |
| Licensed producers' approval time | Not priced in the research | Measure approval minutes per task in the pilot and include them in cost per completed task |
| Department owners ("agent managers") | A few hours per week each, seven owners | Not priced in the research |
| Game developers maintaining agent hooks | Part-time per title | Not priced in the research |
| Outside counsel | As needed | Not priced in the research |

The run team is the largest recurring cost, larger than the 100-agent medium running cost. Automation savings must therefore be measured against human time actually freed, not against tokens.

---

## 10. Assumptions register

| # | Assumption | Status |
|---|---|---|
| 1 | Task-class token profiles (section 4.2) | Assumption; replace with pilot p50/p90 traces |
| 2 | 1.35x overhead buffer | Judgment call |
| 3 | 22 working days per month | Assumption |
| 4 | Fleet mix 8/14/5/3 (30) and 30/45/15/10 (100) | Assumption |
| 5 | Agent worker = 1 vCPU / 2 GiB; 730-hour month | Research notes |
| 6 | Cloud Run memory rate, GKE free-tier credit | Unverified (fetch fallback) |
| 7 | GCP rates from search snippets of official pages | Indicative |
| 8 | Headless bot = 0.25 vCPU / 0.5 GiB; 2 emulators per n2-standard-8 | Unbenchmarked; needs a 1-day load test |
| 9 | Game test campaigns at 60 hours per month | Assumption |
| 10 | US salary $150k, 1.3x loading, offshore $40–60/hour | Research notes; loading factor unsourced |
| 11 | Reviewer cost of $50/hour in the worked example | Illustrative only |
| 12 | Department class mapping (section 7.1) | Assumption |
| 13 | Gemini 3.8 Flash doubles on January 1, 2027 | Verified; re-check any Gemini-routed line annually |
| 14 | US-only inference not assumed | If required, multiply Claude token costs by 1.1 |
