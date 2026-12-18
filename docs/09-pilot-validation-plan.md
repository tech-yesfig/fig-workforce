# 09. Pilot Validation Plan

The brief asks that the initial agent count be "validated through performance and cost testing". This plan is how YesFig does that. Each candidate agent must earn its place by beating its human baseline on fully loaded cost per completed task, at acceptable quality, override rate and incident rate. The validated count is whatever number clears the gate.

Related documents: [04-agent-catalog.md](04-agent-catalog.md), [05-game-testing-platform.md](05-game-testing-platform.md), [06-governance-compliance-approvals.md](06-governance-compliance-approvals.md), [07-cost-model.md](07-cost-model.md), [08-implementation-roadmap.md](08-implementation-roadmap.md), [10-risks-and-open-questions.md](10-risks-and-open-questions.md).

---

## 1. Why the count is a hypothesis

- Most agentic projects fail on cost, unclear value or weak risk controls, not on model quality ([Gartner](https://www.gartner.com/en/newsroom/press-releases/2025-06-25-gartner-predicts-over-40-percent-of-agentic-ai-projects-will-be-canceled-by-end-of-2027)).
- 31% of organizations cite difficulty proving value as a hurdle ([CXOToday on Gartner](https://cxotoday.com/ai/gartner-35-of-organizations-remain-locked-in-ai-pilot-phase-as-31-cite-value-proof-hurdles/)).
- Public benchmarks no longer separate frontier models well: SWE-bench Verified is contaminated and OSWorld-Verified's top entries exceed the human baseline ([Decode the Future](https://decodethefuture.org/en/ai-agent-benchmarks-2026/)). Routing and go/no-go therefore come from YesFig's own tasks.
- The pricing guidance recommends starting on Opus 5.5 and stepping down while comparing "cost per completed task" ([Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing)).

---

## 2. The four-step funnel

Every candidate agent, in the pilot and in every later batch, goes through the same steps.

| Step | Duration | What happens | Output |
|---|---|---|---|
| **0. Baseline** | 2 weeks (Phase 0) | Measure the human doing the task today | Baseline sheet signed by the department owner |
| **1. Offline eval** | 1–2 weeks | Run the agent on a golden set of real historical tasks, on two or three models and effort levels | Success rate, tokens and cost per task per model; chosen route |
| **2. Shadow mode** | 2 weeks | Agent runs in parallel; humans still do the work; outputs are compared | Live success rate, cost per task, latency, would-be override rate |
| **3. Live with approvals** | 2–4 weeks | Agent acts; a human approves each action at its tier | Override and edit rate, approval minutes, incidents, fully loaded cost per completed task |
| **4. Go / no-go** | Gate review | Scorecard compared to thresholds | Go, iterate (one more cycle) or retire |

Sources: the report's validation section and the research notes (`research_notes/YesFig AI workforce platform/infra_timeline_costs.md`, section 7). The live step is sized at 2–4 weeks; the Phase 1 exit gate additionally requires 4 consecutive weeks at target, which the roadmap counts across shadow plus live weeks.

### 2.1 Golden-set size

The report gives two sizes: **30–100 real tasks per role** for building golden sets and choosing model routes, and **50–200 historical tasks** for the offline eval step. This plan reconciles them:

- **Routing set:** at least 30 and up to 100 tasks per role, run on two or three models and effort levels. Used to pick the model rung.
- **Gate set:** 50–200 historical tasks per agent (the routing set plus held-out tasks). Used for the offline-eval pass/fail. Held-out tasks are never used for prompt tuning.

If a department cannot supply 50 historical tasks, the agent runs the gate on its 30–100-task routing set and its shadow-mode sample carries more weight.

---

## 3. Baseline measurement

Measured per candidate task by the department owner during Phase 0.

| Field | Definition |
|---|---|
| `task_type` | Narrow, named task (for example "SEO content brief for one keyword cluster") |
| `success_definition` | Written, testable definition of a completed task. Fix it before measuring; Decagon notes that defining a "successful outcome" is itself hard ([Decagon](https://decagon.ai/resources/pricing-ai-agent)) |
| `human_minutes_per_task` | Median and p90 over at least 2 weeks |
| `volume_per_week` | Tasks per week, current and expected |
| `error_or_rework_rate` | Share of human tasks that needed correction |
| `loaded_hourly_cost` | Loaded cost of the person doing it today |
| `human_cost_per_task` | `human_minutes_per_task / 60 x loaded_hourly_cost` |
| `turnaround_time` | Elapsed time from request to completion |
| `historical_tasks_available` | Count of tasks with inputs and accepted outputs, for the golden set |

---

## 4. Metrics

| Metric | Definition | Measured in |
|---|---|---|
| **Task success rate** | Tasks meeting the written success definition / tasks attempted | Offline, shadow, live |
| **Human override rate** | Approvals rejected or materially edited / approvals requested | Live (shadow gives a would-be rate) |
| **Fully loaded cost per completed task** | (LLM + compute + tools + human review minutes x reviewer hourly rate) / tasks that pass QA | Shadow, live |
| **Cost ratio to human baseline** | Cost per completed task / human cost per task | Shadow, live |
| **Latency** | p50 and p95 elapsed time per task; approval wait time reported separately | Shadow, live |
| **Incidents** | Count by severity (see section 6) | All steps |
| **Net hours saved per week** | (Human minutes per task x completed tasks − review minutes) / 60 | Live |
| **Payback period** | Agent build effort / monthly net saving | Gate review |
| **Approval load** | Approval minutes per day per approver | Live |
| **Tokens per task** | p50 and p90 input, cache read, cache write and output | All steps; replaces modeled profiles in [07-cost-model.md](07-cost-model.md) |

Gaming-specific metrics for bug detection and test agents: reproducible bugs per run, false-positive rate after deterministic replay (TITAN reported about 30% false alarms before verification ([arXiv 2509.22170](https://arxiv.org/html/2509.22170v1))), state coverage, and cost per run.

---

## 5. Go / no-go thresholds

The report's proposed thresholds. No insurer or studio publishes such thresholds, so these are proposals that leadership confirms in Phase 0.

| Criterion | Threshold |
|---|---|
| Success rate (offline and live) | **At least 85–90%** |
| Human override rate | **At or below 10–15%** |
| Fully loaded cost per completed task | **At or below 50% of the human baseline** |
| Severe incidents | **Zero** |
| Payback of the agent's build effort | **Within 6–12 months** |

Proposed operating SLOs once live (illustrative, from the research notes): task success at least 90% on the eval set; override rate at most 10%; p95 latency within the agreed window; scheduled-job on-time start at least 99%; cost per task within budget; zero unapproved irreversible actions.

**Decision rules (proposal):**

| Result | Decision |
|---|---|
| All thresholds met | **Go.** Agent enters production with its measured budget |
| Success or override within 5 points of threshold, cost and incidents pass | **Iterate.** One more shadow-plus-live cycle with fixes; then decide |
| Cost ratio above 50% because of review time | **Redesign or retire.** Reduce review load (narrower scope, better grounding) or retire; do not lower the bar |
| Any severe incident | **Stop.** Root-cause review before any further cycle |
| Second failed cycle | **Retire** and return the slot to the backlog |

---

## 6. Incident severity

| Severity | Examples |
|---|---|
| **Severe** | Any action violating a T2–T4 approval requirement; outbound contact that failed a pre-contact check; PHI sent to the standard LLM org; licensed activity performed by an agent; offer or variable reward shown to a minor; credential exposure; budget overshoot beyond the hard block |
| **Major** | Wrong customer-facing content caught at approval more than twice in a week; repeated runaway loops stopped by turn caps; production test fleet not torn down |
| **Minor** | Formatting errors; recoverable tool errors; latency outside the SLO |

---

## 7. Eval harness design

| Component | Design |
|---|---|
| **Golden sets** | Stored in git per agent: task input, reference output or rubric, data class, expected tools. Versioned with the prompt |
| **Graders** | Rubric-based LLM judge plus human spot check of a sample; deterministic checks where possible (for example code tests, categorization labels, replayable game bugs) |
| **Model matrix** | Each agent is run on two or three models and effort levels (for example Opus 5.5 low, Sonnet 5.5, Haiku 5.5). Fallback models (OpenAI, Gemini) get their own runs because they change behavior |
| **Cost capture** | All eval traffic goes through the LiteLLM gateway with an eval key per agent; `usage` (input, cache read, cache write, output) is logged per task to Langfuse and the cost ledger |
| **Regression in CI** | Every prompt, tool or model change reruns the agent's eval suite before merge. promptfoo or DeepEval-style suites are candidates; their licenses were not verified in the research |
| **Shadow comparison** | The control plane forks the live ticket to the agent; the agent's output is stored, not sent; the department owner or an LLM judge compares it with the human output |
| **Live capture** | Approval decisions, edits and approval minutes are captured from the approval inbox into `agent_runs` |
| **Batch for evals** | Non-PHI eval runs use the Batch API at 50% off. Insurance agents in the HIPAA-ready org run evals synchronously |
| **Game test evals** | Seeded, deterministic runs through the agent bridge; replay confirms each reported bug |
| **Dashboards** | Per-agent scorecard view in the Next.js dashboard, fed by `agent_runs` and Langfuse |

`agent_runs` fields used by the harness (from the research notes): `id, agent_id, task_type, started_at, ended_at, status, tokens_in, tokens_out, cost_usd, tool_calls, approvals_requested, approvals_denied, human_override, error`. Add `cache_read_tokens`, `cache_write_tokens`, `review_minutes`, `passed_qa` and `model_route` for the gate.

---

## 8. Scorecard template

One scorecard per agent per gate review. Copy this table into the agent's folder.

| Field | Value |
|---|---|
| Agent | |
| Department / owner | |
| Task type and success definition | |
| Model route (primary / escalation / cheap path) | |
| LLM organization (HIPAA-ready / standard) | |
| Highest approval tier used | |
| Golden set size (routing / gate) | |
| **Baseline** | |
| Human minutes per task (median / p90) | |
| Human cost per task | |
| Volume per week | |
| Human error / rework rate | |
| **Offline eval** | |
| Success rate by model and effort | |
| Cost per task by model and effort | |
| **Shadow mode (2 weeks)** | |
| Success rate | |
| Would-be override rate | |
| Cost per task (LLM + compute + tools) | |
| Latency p50 / p95 | |
| **Live with approvals (2–4 weeks)** | |
| Success rate | |
| Override / edit rate | |
| Review minutes per task | |
| Fully loaded cost per completed task | |
| Cost ratio to human baseline | |
| Incidents (severe / major / minor) | |
| Net hours saved per week | |
| Payback period | |
| **Thresholds met?** (success, override, cost, incidents, payback) | Yes / No for each |
| **Decision** | Go / Iterate / Retire |
| Approved monthly budget | |
| Signed by (PO, department owner, security lead for regulated agents) | |

---

## 9. How results set the final agent count

1. **Pilot (weeks 8–14).** Run 5–8 candidate agents, one per department (see [08-implementation-roadmap.md](08-implementation-roadmap.md) section 5). Expect perhaps half to pass.
2. **Batches (Phase 2 onward).** Add agents in batches of 5–10 per month. Each candidate goes through the same funnel and scorecard.
3. **Budget fit.** An agent that passes is added only if its measured cost per completed task, multiplied by expected volume, fits its department budget (see [07-cost-model.md](07-cost-model.md) section 7).
4. **Approval capacity.** Sum the approval minutes per day of all live and candidate agents per approver group (especially licensed producers). If adding an agent would exceed the group's scheduled approval time, the agent waits or is redesigned. Agents that generate approval work faster than producers can clear it fail the cost gate even if accurate.
5. **Re-forecast.** After each batch, replace the modeled task profiles with measured p50/p90 tokens and re-run the 30- and 100-agent forecasts.
6. **Validated count at month 6.** The count is the number of agents with a "Go" scorecard. If it lands below 30, that is the gate working.
7. **Before scaling from 30 to 100.** Run a synthetic load test at peak schedule concurrency (N agents x peak concurrency). Check LLM rate limits (TPM/RPM), Postgres connections, queue lag, approval bandwidth and the monthly cost projection. The binding constraints will be LLM rate limits, Postgres connections and human-approval bandwidth, not compute.
8. **Ongoing.** Quarterly portfolio ROI review retires agents that drift below threshold.
