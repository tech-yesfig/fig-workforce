# 08. Implementation Roadmap

This roadmap takes YesFig from decisions to a pilot in about 3 months, roughly 30 validated agents in 5–6 months, and 100+ agents in 9–12 months. Every phase ends with an exit gate. The "30 agents" target is a hypothesis that each agent must pass on measured cost per completed task, so the validated count at month 6 may be below 30. That outcome is the gate working, not the plan failing.

No public case study gives a week-by-week timeline for a 30-to-100-agent internal platform. The phase plan below is the report's synthesis; the sprint-level breakdown inside each phase is an **estimate** that fits the report's phase boundaries and team size.

Related documents: [01-executive-summary.md](01-executive-summary.md), [02-architecture.md](02-architecture.md), [04-agent-catalog.md](04-agent-catalog.md), [05-game-testing-platform.md](05-game-testing-platform.md), [06-governance-compliance-approvals.md](06-governance-compliance-approvals.md), [07-cost-model.md](07-cost-model.md), [09-pilot-validation-plan.md](09-pilot-validation-plan.md), [11-build-checklist.md](11-build-checklist.md).

---

## 1. Why gates

| Evidence | Implication |
|---|---|
| Gartner predicts over 40% of agentic AI projects will be canceled by end-2027 over "escalating costs, unclear business value or inadequate risk controls" ([Gartner](https://www.gartner.com/en/newsroom/press-releases/2025-06-25-gartner-predicts-over-40-percent-of-agentic-ai-projects-will-be-canceled-by-end-of-2027)) | Build cost and risk controls first |
| 35% of organizations remain stuck in pilot (December 2026) ([Gartner](https://www.gartner.com/en/newsroom/press-releases/2026-12-08-gartner-says-35-percent-of-organizations-remain-locked-in-the-ai-pilot-phase)) | Define exit gates up front |
| About 95% of GenAI pilots showed no measurable P&L impact; the cause is a "learning gap" ([The Register](https://www.theregister.com/2025/08/18/generative_ai_zero_return_95_percent)) | Build feedback loops and memory |
| High performers are about 3x more likely to redesign workflows ([McKinsey](https://www.mckinsey.com/capabilities/quantumblack/our-insights/the-state-of-ai-2025)) | Redesign each workflow with its department owner |
| The best agent in TheAgentCompany completed only 30% of realistic office tasks at launch ([arXiv 2412.14161](https://arxiv.org/html/2412.14161v3)) | Expect perhaps half of candidate agents to pass on the first attempt |

---

## 2. Phase overview

| Phase | Weeks | Scope | Exit gate |
|---|---|---|---|
| **0. Discovery, baselines, foundations** | 0–4 | Pick 5–8 pilot workflows; measure human minutes, volume and error rate per task; build golden sets; Paperclip spike; security and compliance review; GCP projects, Claude orgs, Temporal, Langfuse | Baselines signed; data-access and counsel approval |
| **1. Pilot platform** | 4–12 | Control-plane schema, ticketing, Temporal workflows, LLM gateway with budgets, MCP gateway with Cerbos, approval inbox, audit log, kill switches, basic dashboard; agent bridge in fig-tower; 5–8 agents (one per department) in shadow mode, then live with approvals | Each agent holds target success and cost per task for 4 consecutive weeks |
| **2. Scale to ~30** | 12–24 | Knowledge base and memory, consent ledger, CRM/AMS and ad connectors, daily reports, SSO/RBAC, agent bridges in the remaining games, first 100-player headless fleet; add agents in batches of 5–10 per month | Per-agent go/no-go; total spend within budget |
| **3. Harden** | 24–36 | SLOs, runbooks, disaster recovery, penetration test, GKE migration of workers, 300–500 player fleets, emulator pool, carrier-ready governance artifacts | Control evidence complete; incident drills passed |
| **4. Scale to 100+** | 36–52 | Agent templates and self-service onboarding; add agents only where ROI is proven; quarterly portfolio review | Portfolio ROI review each quarter |

Indicative agent count (estimate, assuming about half of candidates pass first time and batches of 5–10 per month from week 12):

| Week | Validated agents (indicative range) |
|---|---|
| 12 | 3–8 (pilot survivors) |
| 24 | 15–30 |
| 36 | 30–50 |
| 52 | 60–100+ |

---

## 3. Sprint-level plan (two-week sprints)

### Phase 0: Discovery, baselines, foundations (weeks 0–4, sprints 1–2)

| Sprint | Weeks | Milestones and deliverables | Owner |
|---|---|---|---|
| 1 | 0–2 | Week-one leadership decisions recorded (see section 7); exec sponsor and product owner named; department owners named for all seven departments | Leadership, PO |
| 1 | 0–2 | Pilot workflows chosen (5–8, one per department; see section 5); baseline measurement started (human minutes, weekly volume, error and rework rate, loaded hourly cost) | PO, department owners |
| 1 | 0–2 | Paperclip spike begins (1–2 weeks): stand up Paperclip, test org chart, atomic ticket checkout, budgets and HTTP adapter with a stub Python agent | Tech lead |
| 1 | 0–2 | GCP projects created (regulated data, platform, game test lab); IAM baseline; Secret Manager; budgets and alerts | DevOps |
| 1 | 0–2 | Claude organizations requested: one HIPAA-ready with BAA executed, one standard; OpenAI and Vertex AI fallback accounts | Tech lead, Security lead |
| 2 | 2–4 | Build-versus-Paperclip decision documented; control-plane schema draft modeled on Paperclip's data model | Tech lead |
| 2 | 2–4 | Golden sets started: 30–100 real tasks per pilot role (see [09-pilot-validation-plan.md](09-pilot-validation-plan.md)) | AI engineers, department owners |
| 2 | 2–4 | Temporal Cloud namespace and Langfuse (Cloud Pro or self-hosted) provisioned; LiteLLM proxy deployed in dev | DevOps, Backend |
| 2 | 2–4 | Security and compliance review: data-classification draft, approval-tier matrix draft, counsel engaged on the items in [06-governance-compliance-approvals.md](06-governance-compliance-approvals.md) section 13 | Security lead, Counsel |
| 2 | 2–4 | Data-access requests filed: game repos, analytics, CRM/AMS (partner program), ad accounts, finance system | PO, DevOps |

**Exit gate (week 4):** baselines signed by each department owner; data-access approval granted; counsel approval for the pilot scope.

### Phase 1: Pilot platform (weeks 4–12, sprints 3–6)

| Sprint | Weeks | Milestones and deliverables | Owner |
|---|---|---|---|
| 3 | 4–6 | Control-plane API (FastAPI): agents, tickets with atomic checkout, routines, budgets, `agent_runs` | Backend |
| 3 | 4–6 | LLM gateway: one LiteLLM virtual key per agent, department tags, 80% alert and 100% hard block, fallback chains; pre-call budget check | Backend, AI engineer |
| 3 | 4–6 | Temporal workflows: per-ticket workflow, schedules, approval-wait signal, retries with caps | Backend |
| 3 | 4–6 | fig-tower agent bridge: dev-only `window.__agent` (`getState`, `act`, `setSeed`, `setTimeScale`, events); Playwright on headless Chromium with SwiftShader; pixel-sampling blank-canvas check | Game-test engineer, fig-tower developer |
| 4 | 6–8 | MCP gateway with Cerbos policy on every call; Secret Manager token brokering; tool allowlists in git | Backend, Security lead |
| 4 | 6–8 | Append-only, hash-chained audit log mirrored to locked storage; global and per-agent kill switches | Backend, DevOps |
| 4 | 6–8 | Approval inbox (dashboard and Slack) showing exact payload and untrusted sources; T0–T4 tiers enforced | Frontend, Backend |
| 4 | 6–8 | Offline evals of all pilot agents on golden sets, on two or three models and effort levels; routing chosen per agent | AI engineers |
| 5 | 8–10 | **Shadow mode** for all pilot agents (2 weeks): agents run beside humans; humans still do the work; outputs compared | AI engineers, department owners |
| 5 | 8–10 | Basic dashboard: org chart, queues, recent runs, chat pane, per-agent cost and KPI | Frontend |
| 5 | 8–10 | Langfuse traces from the gateway; cost ledger; daily anomaly alert (3x the 7-day average) | DevOps, AI engineer |
| 6 | 10–12 | **Live with approvals** for agents that passed shadow mode; approval time and override rate tracked | Department owners, licensed producers |
| 6 | 10–12 | First runbooks: runaway cost, bad output, stuck approvals | DevOps, Tech lead |
| 6 | 10–12 | Phase 1 gate review | PO |

**Exit gate (week 12):** each agent holds its target success rate and cost per task for 4 consecutive weeks. In this plan the 4-week window is weeks 8–12 (2 shadow weeks, in which success and cost are measured against the human's output, plus 2 live weeks). Agents continue live with approvals for up to 2 more weeks in Phase 2 to complete the 2–4-week live step before the final go/no-go.

**Sequencing note.** The report places the consent ledger in Phase 2, but its governance section requires the consent ledger and pre-contact gate before agents touch customers. In Phase 1 the insurance qualification agent therefore runs on inbound channels only, with AI disclosure, and all outbound messages are sent by a licensed producer. If any outbound follow-up is in the pilot scope, a minimal consent ledger and the pre-contact gate move into Sprint 4.

### Phase 2: Scale to ~30 (weeks 12–24, sprints 7–12)

| Sprint | Weeks | Milestones and deliverables | Owner |
|---|---|---|---|
| 7 | 12–14 | Final go/no-go for pilot agents; scorecards published | PO |
| 7 | 12–14 | Knowledge base: Cloud SQL Postgres, pgvector plus full-text with RRF fusion, Row-Level Security by role claims; Docling ingestion with paid fallback parser | AI engineer, Backend |
| 7 | 12–14 | Consent ledger and pre-contact gate (all 16 checks in [06](06-governance-compliance-approvals.md) section 7) | Backend, Security lead |
| 8 | 14–16 | Memory: episodic run logs; Mem0 OSS on pgvector with a "proposed" table and validator promotion; git-versioned SOPs | AI engineer |
| 8 | 14–16 | SSO and RBAC for human users | Frontend, DevOps |
| 8 | 14–16 | **Batch 1** of new agents (5–10): offline eval, then shadow | AI engineers, department owners |
| 9 | 16–18 | CRM/AMS connector (vendor MCP or partner API; vault-brokered browser automation only as fallback); Brevo; Slack; GitHub app | Backend |
| 9 | 16–18 | Daily reports: Temporal schedules aggregating `agent_runs`, approvals and spend into Slack and email digests | Backend, AI engineer |
| 9 | 16–18 | Agent bridges in fig-fighters (Godot `AgentBridge` autoload over WebSocket), fig-mayhem and last-tap (`__DEV__`-gated state endpoint, Maestro flows), Phaser mini-games | Game-test engineer, game developers |
| 10 | 18–20 | Ad connectors (Meta Ads MCP creates paused campaigns; Google Ads MCP is read-only); analytics connectors | Backend |
| 10 | 18–20 | **Batch 2** of new agents (5–10) | AI engineers, department owners |
| 10 | 18–20 | Insurance customer-support vendor bake-off (Fin, Sierra or Decagon versus self-built) | PO, Insurance owner |
| 11 | 20–22 | First 100-player headless fleet: one GKE namespace per run, Agones fleet, seeded DB, deny-by-default egress, TTL teardown; QA-lead aggregator | Game-test engineer, DevOps |
| 11 | 20–22 | 10DLC registration complete before any SMS agent goes live | Insurance owner, Marketing owner |
| 12 | 22–24 | **Batch 3** of new agents (5–10); Phase 2 gate review; budget-versus-actual review | PO |

**Exit gate (week 24):** per-agent go/no-go decisions recorded for every agent; total spend within the platform budget.

### Phase 3: Harden (weeks 24–36, sprints 13–18)

| Sprints | Weeks | Milestones and deliverables | Owner |
|---|---|---|---|
| 13–14 | 24–28 | SLOs per agent class; complete runbooks (runaway cost, bad customer-facing output, credential leak, provider outage, stuck approvals, fleet teardown failure) | Tech lead, DevOps |
| 13–14 | 24–28 | GKE Autopilot migration of agent workers | DevOps |
| 15–16 | 28–32 | Disaster recovery plan and restore test; penetration test | DevOps, Security lead |
| 15–16 | 28–32 | 300–500 player fleets (bot pyramid); Android emulator pool on KVM-capable hosts; small iOS pool for smoke tests | Game-test engineer, DevOps |
| 17–18 | 32–36 | Carrier-ready governance artifacts: AI inventory, written AI program, model change log, test evidence, Model 668 WISP, 72-hour incident runbook | Security lead, Counsel |
| 17–18 | 32–36 | Incident drills; synthetic load test at peak schedule concurrency (LLM rate limits, Postgres connections, queue lag, approval bandwidth, monthly cost projection) | DevOps, AI engineer |
| 13–18 | 24–36 | Continue adding agents only where they pass the gate | PO |

**Exit gate (week 36):** control evidence complete; incident drills passed; load test passed for the planned 100-agent concurrency.

### Phase 4: Scale to 100+ (weeks 36–52, sprints 19–26)

| Sprints | Weeks | Milestones and deliverables | Owner |
|---|---|---|---|
| 19–20 | 36–40 | Agent templates (prompt, tools, budget, tier, eval suite) and self-service onboarding for department owners | AI engineers, Frontend |
| 19–26 | 36–52 | Add agents in batches only where ROI is proven | PO, department owners |
| 21–22 | 40–44 | First quarterly portfolio ROI review; retire or re-scope agents below threshold | PO, Leadership |
| 23–26 | 44–52 | Transition to run team (2–3 FTE) for upkeep, tuning and on-call | Tech lead |
| 26 | 50–52 | Second quarterly portfolio review; year-two plan | Leadership |

**Exit gate (recurring):** portfolio ROI review each quarter.

---

## 4. Dependencies

| Dependency | Needed by | Lead time risk | Blocks |
|---|---|---|---|
| Week-one leadership decisions | Week 2 | Low | Everything |
| HIPAA-ready Claude org with BAA executed | Before any Class 3–4 data reaches an LLM (week 8 shadow mode for insurance) | Medium | Insurance agents |
| Counsel approval of pilot scope | Week 4 | Medium | Customer-touching agents |
| Historical tasks and human baselines per pilot role | Week 4 | Medium (depends on department owners) | Golden sets, gate thresholds |
| CRM/AMS API or partner-program access | Week 16 | **High** (HawkSoft partner-only, EZLynx unclear, AgencyBloc no public docs; Applied Epic via agency-owned Dev Center app) | Insurance connectors |
| Game developers' time for agent hooks | Week 4 (fig-tower); week 16 (other titles) | Medium | Gaming agents, fleets |
| LiteLLM Enterprise license decision (per-model budgets per key) | Week 4 | Low | Fine-grained budgets (fallback: Portkey OSS) |
| Licensing-verification feed for producer licenses | Week 10 (T3 approvals live) | Medium | T3 approvals |
| 10DLC registration through The Campaign Registry | Before any SMS | Medium | SMS agents |
| TrustedForm or Jornaya (if buying leads) | Before outbound to purchased leads | Low | Lead-gen agents |
| App Store and Google Play sandbox accounts | Week 16 | Low | Monetization agent tests |
| KVM-capable hosts for Android emulators; macOS pool | Week 28 | Medium | Emulator pool |
| Stripe "Agent"-tagged keys (one report says untagged keys stop working in December 2026) | Before any Stripe integration | Unverified | Finance integrations |

---

## 5. Pilot agents and why they go first

The pilot uses one agent per department where the task is high-volume and measurable, so the gate can be judged on data within weeks.

| Department | Pilot agent | Why first | Primary metric | Risk level |
|---|---|---|---|---|
| Executive | Daily-report operations agent | Reads internal data only (T0/T1); exercises Temporal schedules, `agent_runs` and digests that every later agent depends on | Report accuracy and on-time delivery | Low |
| Gaming | Bug detection on fig-tower's web build | fig-tower runs at Chromium scale through Playwright; deterministic replay makes outcomes measurable; proves the agent-bridge pattern | Reproducible bugs found per run; false-positive rate after replay | Low |
| Marketing | SEO content agent | High volume; drafts are autonomous; non-PHI work can use the Batch API at half price | Drafts accepted with minor edits; cost per accepted draft | Low (no insurance claims in generic SEO) |
| Insurance | Customer qualification agent (intake only) | High volume; tests the licensed boundary, AI disclosure and HIPAA-ready org early, while staying inside the autonomous lane | Qualification accuracy versus producer judgment; producer review minutes per lead | Medium (regulated) |
| Engineering | Code review agent | Abundant historical pull requests for golden sets; pull requests are autonomous, merges approved | Review findings accepted by engineers; false-positive rate | Low |
| Finance | Expense monitoring agent | Read-only on ledgers; clear right/wrong labels for categorization | Categorization accuracy; anomalies confirmed | Low |
| Business development | Market research agent | Research is autonomous; measures multi-agent fan-out cost (about 15x chat tokens) on a contained task | Brief quality rated by owner; cost per brief | Low |

Expect perhaps half to pass on the first attempt.

---

## 6. Team roles and FTE per phase

The core build team is 5.75–7 FTE. Per-phase allocation below is an **estimate** consistent with the report's costing (5.75 FTE for the 5-month MVP; 7 FTE across the 12-month rollout). Build cost is in [07-cost-model.md](07-cost-model.md).

| Role | Phase 0 | Phase 1 | Phase 2 | Phase 3 | Phase 4 | After launch |
|---|---|---|---|---|---|---|
| Product owner / AI program lead | 0.5 | 0.5 | 0.5 | 0.5 | 0.5 | Part of run team |
| Tech lead / agent architect | 1 | 1 | 1 | 1 | 1 | Run team |
| AI/agent engineers | 1 | 1 | 2 | 2 | 2 | Run team |
| Backend engineer | 1 | 1 | 1 | 1 | 1 | Run team |
| Frontend engineer | 0.5 | 1 | 1 | 1 | 1 | — |
| DevOps/SRE | 0.5 | 0.5 | 0.5 | 0.5 | 0.5 | Run team |
| Game-test automation engineer | 0.5 | 0.5 | 1 | 1 | 0.75 | — |
| Security and compliance lead | 0.25 | 0.25 | 0.25 | 0.25 | 0.25 | Fractional |
| **Core total** | **5.25** | **5.75** | **7.25** | **7.25** | **7.0** | **2–3 FTE** |
| Optional RL specialist (contract) | — | — | Short engagement if scripted bots prove too weak for fig-fighters | — | — | — |

Phase 2 and 3 run slightly above 7 FTE in this allocation; if the budget is held at 7 FTE, take the extra 0.25 from the frontend engineer in Phase 3.

People outside the core team whose time must be budgeted:

| Group | Time |
|---|---|
| Game developers from each title | Part-time to add and maintain hooks, seeds and state endpoints |
| Seven department owners | A few hours per week each as each agent's "manager" |
| Licensed insurance producers | Scheduled approval time for T3 |
| Outside insurance and privacy counsel | As needed |

---

## 7. Week-one leadership decisions

1. Confirm the build-versus-Paperclip choice after the spike (decision due at the end of week 2).
2. Confirm the list of states and lines YesFig is licensed for.
3. Determine whether any carrier relationship makes YesFig a HIPAA business associate.
4. Determine whether any players of any title may be minors.
5. Identify which CRM or AMS is the insurance system of record.
6. Decide whether AI voice is in scope at all.
7. Set a monthly platform-wide spending ceiling that the kill switch enforces.
8. Set the dollar thresholds for T2 ("small ad-spend change") versus T4 ("large budget move").

---

## 8. RACI

R = responsible, A = accountable, C = consulted, I = informed.

| Activity | Leadership | PO | Tech lead | AI eng | Backend | Frontend | DevOps | Game-test eng | Security lead | Dept owners | Licensed producers | Counsel | Game devs |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Week-one decisions | A | R | C | I | I | I | I | I | C | C | C | C | I |
| Agent roster and go/no-go gates | I | A/R | C | C | I | I | I | C | C | C | C | I | I |
| Baselines and golden sets | I | A | I | R | I | I | I | R (gaming) | I | R | C | I | C |
| Control-plane architecture | I | C | A/R | C | R | C | C | I | C | I | I | I | I |
| LLM gateway, budgets, kill switches | I | C | A | R | R | I | R | I | C | I | I | I | I |
| MCP gateway and Cerbos policy | I | I | A | C | R | I | C | I | R | C | I | I | I |
| Approval inbox and tiers | I | C | A | C | R | R | I | I | C | C | C | C | I |
| Consent ledger and pre-contact gate | I | C | A | C | R | I | I | I | R | C | C | C | I |
| Audit log and retention | I | I | A | I | R | I | R | I | R | I | I | C | I |
| Data classification and LLM-org routing | I | C | C | R | R | I | C | I | A | C | I | C | I |
| Dashboard and daily reports | I | C | A | C | R | R | I | I | I | C | I | I | I |
| Knowledge base and memory | I | C | A | R | R | I | I | I | C | C | I | I | I |
| Agent bridges in each game | I | I | C | I | I | I | I | A/R | I | C | I | I | R |
| Test fleets and emulator pool | I | I | C | I | I | I | R | A/R | C | C (gaming) | I | I | C |
| CRM/AMS and vendor integrations | I | C | A | C | R | I | C | I | C | C | C | I | I |
| Governance documents and carrier artifacts | I | C | C | I | I | I | I | I | A/R | C | C | R | I |
| Counsel review items | C | C | I | I | I | I | I | I | R | C | C | A | I |
| T3 approvals | I | I | I | I | I | I | I | I | I | I | A/R | I | I |
| Budget policy and spend reviews | A | R | C | C | I | I | C | I | I | C | I | I | I |
| Incident response and runbooks | I | I | A | C | R | I | R | C | R | I | I | C | I |
| Quarterly portfolio ROI review | A | R | C | C | I | I | I | I | C | C | I | I | I |
