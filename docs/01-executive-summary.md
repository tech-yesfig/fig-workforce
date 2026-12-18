# Executive Summary: YesFig AI Workforce Platform

**Status: draft for review, December 2026.** Source: [research report](../reports/YesFig%20AI%20workforce%20platform.md). Figures below match the report; anything derived is labeled proposed.

## The recommendation

YesFig should build a **thin, YesFig-owned control plane** (org chart, tickets, budgets, approvals, audit log and consent ledger) on its existing Next.js, Python and Postgres stack. Agents run as durable workflows on Google Cloud. Every model call goes through a budgeted gateway to the Claude 5.5 model ladder. Games are tested with a "bot pyramid" in which scripted and RL bots do the volume work and LLM agents read structured game state instead of screenshots.

Every layer can come from permissive (MIT or Apache-2.0) open source, so nothing has to be copied from a commercial product. Paperclip (MIT), the one open-source project that already models an "AI company", should be used as a **design reference and a two-week spike, not as the foundation**: its memory, chat and cloud features are still partial and it is only about nine months old.

Two facts shape the plan:

1. **Most agentic projects fail on cost, unclear value or weak risk controls, not on model quality.** Gartner predicts over 40% of agentic AI projects will be canceled by end-2027 ([Gartner](https://www.gartner.com/en/newsroom/press-releases/2025-06-25-gartner-predicts-over-40-percent-of-agentic-ai-projects-will-be-canceled-by-end-of-2027)). The "30 agents" target is therefore a hypothesis that each agent must pass on measured cost per completed task.
2. **Insurance law draws a hard line.** AI may handle intake, scheduling and drafting. Selling, soliciting, negotiating, quoting and ACA enrollment stay with licensed humans.

In short, YesFig is building a management system for agents more than it is building agents. The narrow YesFig-specific core (ledgers, approval tiers tied to real producer licenses, per-agent budgets, kill switches and the agent bridges inside each game) deserves the first engineering months, ahead of agent count.

## The architecture in one paragraph

A Next.js dashboard shows the org chart, each agent's queue, a chat pane for any agent, an approval inbox, and per-agent cost and KPI views, streaming over the AG-UI protocol. Behind it, a FastAPI control-plane API owns a Postgres database of agents, tickets, routines, budgets, approvals, an append-only audit log, a consent ledger, run records and a pgvector knowledge base. Temporal runs schedules, one durable workflow per ticket, multi-day approval waits and retries. Agent workers (Pydantic AI or LangGraph loops on Cloud Run, moving to GKE Autopilot at about 50-100 agents) do the work. Each worker reaches models only through a LiteLLM gateway (one virtual key and budget per agent, with fallbacks) and reaches tools only through an internal MCP gateway that checks Cerbos policy on every call, brokers OAuth tokens from Secret Manager and logs the call. A separate game test lab on GKE Autopilot gives each test run its own namespace, Agones game servers and a bot fleet, and an LLM "QA lead" turns results into deduplicated bug tickets. Langfuse traces, Cloud Logging, a cost ledger and kill switches sit under everything, and Temporal schedules produce the daily reports posted to Slack and email. Details are in [02-architecture.md](02-architecture.md).

## Models

Claude is the primary provider because its 5 family covers the whole ladder on one API, all four models support vision, Sonnet and Opus 5.5 support computer use, and Anthropic offers self-serve HIPAA readiness with a BAA ([Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing)).

| Model | Price per million tokens (input / output) | Typical use |
|---|---|---|
| Haiku 5.5 | $0.10 / $0.50 | Triage, insurance intake, game-state play, categorization |
| Sonnet 5.5 | $2 / $10 | Default workhorse: drafts, research, analysis, computer-use QA |
| Opus 5.5 | $4 / $20 | Code review, security, hard reasoning, escalations |
| Fable 5.2 | $8 / $40 | Security audits only; needs 30-day retention, so never in the HIPAA organization |

- Cache reads cost 0.05x of input on Sonnet and Opus, and the Batch API takes 50% off; the discounts stack.
- YesFig runs **two Claude organizations**: a HIPAA-ready one (synchronous, Haiku/Sonnet/Opus 5.5 only, no Batch) for insurance agents touching health or ACA data, and a standard one for everything else.
- The gateway holds fallback chains to OpenAI and Gemini (Gemini through Vertex AI for anything touching health data). Fallbacks need their own evals.
- Model routing per role comes from YesFig's own golden sets of 30-100 real tasks per role, not from public benchmarks. The per-agent choices in [04-agent-catalog.md](04-agent-catalog.md) are proposed starting points.

## Timeline

| Milestone | When | Exit gate |
|---|---|---|
| Phase 0: discovery, baselines, foundations | Weeks 0-4 | Baselines signed; data-access and counsel approval |
| Phase 1: pilot platform, 5-8 agents (one per department) | Weeks 4-12 (pilot in about 3 months) | Each agent holds target success and cost per task for 4 consecutive weeks |
| Phase 2: scale to about 30 agents | Weeks 12-24 (about 5-6 months) | Per-agent go/no-go; total spend within budget |
| Phase 3: harden | Weeks 24-36 | Control evidence complete; incident drills passed |
| Phase 4: scale to 100+ | Weeks 36-52 (9-12 months) | Portfolio ROI review each quarter |

Expect perhaps half of the pilot agents to pass on the first attempt. The validated count could land below 30 at month 6; that is the gate working, not the plan failing. Full plan: [08-implementation-roadmap.md](08-implementation-roadmap.md) and [09-pilot-validation-plan.md](09-pilot-validation-plan.md).

## Build cost (one-time labor)

The core team is about 5.75-7 FTE. Assumptions: US blended salary about $150k, 1.3x loading, offshore $40-60/hour.

| Staffing model | 5-month MVP | Full 12-month rollout |
|---|---|---|
| Mostly offshore | $185k-$275k | $0.54M-$0.81M |
| Hybrid | about $330k | about $0.95M |
| All US | about $467k | about $1.37M |

Add 15-20% contingency. After go-live, 2-3 FTE for platform upkeep, agent tuning and on-call cost about $0.25M-$0.6M per year. Buying a commercial platform does not fit the whole brief (Agentforce at about $0.10 per action is roughly 100x the self-built per-agent compute, and no vendor runs simulated game players). The one place a purchase deserves a bake-off is the customer-facing insurance support channel, at about $0.99-$2.50 per resolution.

## Monthly operating cost (excluding staff)

| Fleet size | Low | Medium | High |
|---|---|---|---|
| 30 agents | about $4.7k | about $11.5k | about $26k |
| 100 agents | about $12k | about $31k | about $73k |
| Optional AI voice for insurance follow-ups | +$0.5k-$1.7k | +$0.5k-$1.7k | +$0.5k-$1.7k |

LLM tokens are 50-80% of the bill. At medium volume the first year's non-labor spend lands around $150k-$200k as the fleet ramps. The two biggest cost levers are prompt caching (without it, standard and heavy tasks cost 2.6-3.2x more) and the Batch API for non-PHI bulk work. The run team, at about $21k-$50k per month, is the largest recurring cost. Breakdown: [07-cost-model.md](07-cost-model.md).

## Top 5 risks

| # | Risk | Mitigation built into the plan |
|---|---|---|
| 1 | **Cost and value failure.** Agents cost more than the humans they assist, or value cannot be proven (the main reason Gartner expects 40% of projects to be canceled). | Every agent passes offline eval, shadow mode and live-with-approvals before go-live. Go/no-go requires fully loaded cost per completed task at or below half the human baseline. Per-agent budgets with hard stops and kill switches. |
| 2 | **Insurance compliance.** An agent strays into selling, quoting, coverage advice or ACA enrollment; outbound contact violates TCPA consent rules. | Insurance agents are scoped to intake, scheduling, follow-up and drafting. T3 approvals by a licensed producer whose license is checked for the state and line. Consent, DNC, calling-hour and call-cap checks run as code gates. AI outbound voice ships off by default. 10-year retention for ACA and Medicare records. |
| 3 | **Gaming and minors.** Monetization and retention agents run into amended COPPA, the FTC's loot-box precedent and Colorado's 2027 variable-reward ban. | Age gating in the gaming agents from the first sprint. No personalized offers to minors. Human approval for any new price point or offer type. |
| 4 | **Human approval bandwidth.** Agents generate approval work faster than licensed producers and department owners can clear it, so they fail the cost gate even when accurate. | Approval time is counted in cost per completed task. Producers' approval time is budgeted explicitly. Load test at peak concurrency before scaling from 30 to 100. |
| 5 | **Security.** Prompt injection, memory poisoning, credential leaks or hijacked approval prompts. | Agents never see tokens. Cerbos policy on every tool call. Contexts that read untrusted content get no write tools. Shared memory writes go to a "proposed" table that a validator promotes. Approval cards show the exact payload and its untrusted sources. Agent-written code runs in E2B microVMs. |

More risks and open questions: [10-risks-and-open-questions.md](10-risks-and-open-questions.md).

## How the key requirements are met

The table follows the "Key Requirements" list in the original brief, in its order, plus the two other constraints the brief sets.

| # | Requirement (from the brief) | How it is met | Where |
|---|---|---|---|
| 1 | Centralized dashboard to manage and communicate with all agents | Next.js dashboard: org chart, per-agent queue and runs, chat with any agent over AG-UI, approval inbox, per-agent cost and KPI views | [02](02-architecture.md) |
| 2 | Agents collaborate, delegate tasks and execute work autonomously within approved permissions | Ticket-based delegation along the org chart with atomic checkout; Temporal workflows for durable execution; Cerbos policy decision on every tool call; each agent is a non-human identity with a tool allowlist kept in git | [02](02-architecture.md), [04](04-agent-catalog.md) |
| 3 | Gaming agents actually play our games, identify bugs, give feedback and recommend improvements | Test-build-only agent bridges in each game expose state and accept commands; LLM agents play on structured state, with scripted/RL executors for real-time play and a few vision runs for UX; findings verified by replay before a ticket is filed | [05](05-game-testing-platform.md) |
| 4 | Hundreds of simulated players simultaneously in isolated testing environments | Bot pyramid (for 500 players: about 460 scripted/RL bots, 30 Haiku state agents, 8 Sonnet think-aloud agents, 2 vision agents, 5-10 Android emulators) at an estimated $25-45/hour; a GKE namespace per run with Agones servers, deny-by-default egress and TTL teardown | [05](05-game-testing-platform.md) |
| 5 | Shared company knowledge base and persistent memory | Postgres pgvector plus full-text search with RRF fusion and Row-Level Security; Mem0 OSS for shared semantic memory; Claude memory tool per agent; git-versioned SOPs; validator-promoted writes | [02](02-architecture.md) |
| 6 | Integration with existing systems, games, CRM and databases | One internal MCP gateway in front of vendor MCP servers (HubSpot, Salesforce, GitHub, Linear, Sentry, Slack, Stripe, Atlassian, Meta Ads, Google Ads read-only, Brevo), first-party MCP servers for the games and internal databases, Arcade or Composio for the long tail; partner-program time budgeted for the insurance CRM/AMS | [02](02-architecture.md), [03](03-tech-stack-and-open-source.md), [11](11-build-checklist.md) |
| 7 | Automated daily reports and performance monitoring | Temporal schedules aggregate `agent_runs`, approvals and spend into a digest posted to Slack and email; Langfuse traces; the Executive performance-monitoring agent flags KPI and budget breaches | [02](02-architecture.md), [04](04-agent-catalog.md) |
| 8 | Scalable infrastructure with operating cost controls | Cloud Run first, GKE Autopilot at 50-100 agents; every model call through LiteLLM with one virtual key and budget per agent and department; prompt caching, Batch where allowed, per-agent kill switch, provider spend caps, daily anomaly alert | [02](02-architecture.md), [07](07-cost-model.md) |
| 9 | Human approval for sensitive decisions and regulated insurance activities | T0-T4 approval tiers; selling, soliciting, negotiating, quoting and ACA enrollment reserved for licensed producers; consent ledger and pre-contact gate checks; append-only audit log; HIPAA-ready model account for health data | [06](06-governance-compliance-approvals.md) |
| - | Internal use only, not for resale | Single-tenant deployment in YesFig's GCP projects; SSO for employees only; licenses chosen so internal use is unrestricted (licenses with resale or multi-tenant limits avoided anyway) | [03](03-tech-stack-and-open-source.md) |
| - | Initial agent count validated through performance and cost testing; scale to 100+ | Golden sets of 30-100 tasks per role on two or three models; offline eval, two weeks shadow, two to four weeks live with approvals, go/no-go thresholds; agent spec template and onboarding for growth past 30 | [09](09-pilot-validation-plan.md), [04](04-agent-catalog.md), [08](08-implementation-roadmap.md) |

## Decisions needed from leadership

**Week one (from the report):**

1. Confirm the build-versus-Paperclip choice after the two-week spike.
2. Confirm the list of states and lines YesFig is licensed for.
3. Determine whether any carrier relationship makes YesFig a HIPAA business associate.
4. Determine whether any players of any title may be minors.
5. Identify which CRM or AMS is the insurance system of record.
6. Decide whether AI voice is in scope at all.
7. Set a monthly platform-wide spending ceiling that the kill switch enforces.

**Also needed to start (proposed):**

8. Approve the build budget and choose the staffing model (mostly offshore, hybrid or all US), including 15-20% contingency.
9. Name the seven department owners who will act as each agent's "manager", and schedule licensed producers' approval time.
10. Approve the 5-8 pilot workflows (the report suggests the daily-report operations agent, bug detection on fig-tower's web build, SEO content, insurance customer qualification (intake only), code review, expense monitoring and market research).
11. Engage outside insurance and privacy counsel for the licensing lines, the quote-ranking grey zone, TCPA, COPPA and chatbot laws.
12. Decide whether to run a buy bake-off for the customer-facing insurance support channel.
13. Set the dollar thresholds that separate T2 "small ad-spend changes" from T4 "large budget moves".
