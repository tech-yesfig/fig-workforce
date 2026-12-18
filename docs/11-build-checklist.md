# 11. Build Checklist

Everything YesFig needs to build and run the platform, grouped by phase. Each item names an owner role (see [08-implementation-roadmap.md](08-implementation-roadmap.md) section 6). Tick items as they close. Items marked **[Counsel]** need legal review; items marked **[Verify]** depend on an unverified research finding listed in [10-risks-and-open-questions.md](10-risks-and-open-questions.md).

Related documents: [02-architecture.md](02-architecture.md), [03-tech-stack-and-open-source.md](03-tech-stack-and-open-source.md), [04-agent-catalog.md](04-agent-catalog.md), [05-game-testing-platform.md](05-game-testing-platform.md), [06-governance-compliance-approvals.md](06-governance-compliance-approvals.md), [07-cost-model.md](07-cost-model.md), [09-pilot-validation-plan.md](09-pilot-validation-plan.md).

---

## Phase 0: Discovery, baselines, foundations (weeks 0–4)

### Decisions leadership must make in week one

- [ ] Confirm the build-versus-Paperclip choice after the 1–2-week spike (decision by end of week 2). Owner: Leadership, Tech lead
- [ ] Confirm the list of states and lines YesFig is licensed for. Owner: Insurance owner
- [ ] Determine whether any carrier relationship makes YesFig a HIPAA business associate **[Counsel]**. Owner: Insurance owner
- [ ] Determine whether any players of any title may be minors. Owner: Gaming owner
- [ ] Identify which CRM or AMS is the insurance system of record. Owner: Insurance owner
- [ ] Decide whether AI voice is in scope at all **[Counsel]**. Owner: Leadership
- [ ] Set a monthly platform-wide spending ceiling that the kill switch enforces. Owner: Leadership
- [ ] Set dollar thresholds for T2 ("small ad-spend change") versus T4 ("large budget move"). Owner: Leadership
- [ ] Decide whether Medicare is sold. Owner: Insurance owner
- [ ] Decide whether YesFig buys leads (needs TrustedForm or Jornaya). Owner: Insurance owner
- [ ] Decide whether US-only inference (1.1x token cost) is required. Owner: Security lead
- [ ] Approve the proposed go/no-go thresholds (85–90% success, override at or below 10–15%, cost at or below 50% of human baseline, zero severe incidents, payback in 6–12 months). Owner: Leadership, PO
- [ ] Choose the staffing scenario (mostly offshore, hybrid or all-US; see [07-cost-model.md](07-cost-model.md)). Owner: Leadership

### People and hires

- [ ] Product owner / AI program lead (0.5 FTE) named. Owner: Leadership
- [ ] Tech lead / agent architect (1 FTE) hired or assigned. Owner: Leadership
- [ ] AI/agent engineer #1 (1 FTE). Owner: Tech lead
- [ ] Backend engineer, Python/TypeScript (1 FTE). Owner: Tech lead
- [ ] Frontend engineer, Next.js (0.5 FTE in Phase 0, 1 FTE from Phase 1). Owner: Tech lead
- [ ] DevOps/SRE (0.5 FTE). Owner: Tech lead
- [ ] Game-test automation engineer (0.5 FTE, rising to 1 FTE in Phase 2). Owner: Tech lead
- [ ] Security and compliance lead (0.25 FTE, fractional). Owner: Leadership
- [ ] Seven department owners named as agents' "managers" (Executive, Gaming, Marketing, Insurance, Engineering, Finance, Business development), with a few hours per week budgeted each. Owner: Leadership
- [ ] Licensed insurance producers named for T3 approvals, with scheduled approval time. Owner: Insurance owner
- [ ] Outside insurance and privacy counsel engaged. Owner: Leadership
- [ ] Game developers from fig-tower allocated part-time for agent hooks. Owner: Gaming owner

### Accounts and vendor contracts

- [ ] Claude API organization #1, **HIPAA-ready**, with the BAA reviewed and executed from the Claude Console (the setting is permanent per organization). Owner: Security lead
- [ ] Claude API organization #2, standard (Batch API allowed). Owner: Tech lead
- [ ] OpenAI API account for fallback (BAA plus zero or modified data retention before any health data). Owner: Tech lead
- [ ] Gemini through **Vertex AI** under the Google Cloud BAA (not AI Studio) for any PHI fallback. Owner: Tech lead
- [ ] Google Cloud billing account and BAA (if PHI is processed on GCP). Owner: DevOps, Security lead
- [ ] Temporal Cloud account (pay-as-you-go: ~$50 per million actions plus 10% support). Owner: DevOps
- [ ] Langfuse: Cloud Pro (~$199 per month base) or self-hosted decision. Owner: Tech lead
- [ ] LiteLLM: Enterprise license decision for per-model-per-key budgets, or Portkey OSS. Owner: Tech lead
- [ ] Spend limits set in each provider console (Claude Console workspaces, OpenAI project budgets). Owner: DevOps

### Infrastructure to provision

- [ ] GCP project: regulated data. Owner: DevOps
- [ ] GCP project: platform. Owner: DevOps
- [ ] GCP project: game test lab. Owner: DevOps
- [ ] IAM baseline; one service account per agent pattern defined. Owner: DevOps, Security lead
- [ ] Secret Manager. Owner: DevOps
- [ ] GCP budgets and alerts per project. Owner: DevOps
- [ ] Cloud Build pipelines for the control plane and dashboard (reuse existing flow). Owner: DevOps
- [ ] Dev instance of LiteLLM proxy with a database for budgets. Owner: Backend
- [ ] Temporal namespace (dev). Owner: Backend
- [ ] Langfuse project (dev). Owner: DevOps

### Data and knowledge sources to collect

- [ ] For each pilot role: 30–100 tasks for the routing set and 50–200 historical tasks for the gate set (inputs plus accepted outputs). Owner: Department owners, AI engineers
- [ ] Human baselines per pilot task: minutes per task, weekly volume, error or rework rate, loaded hourly cost, written success definition. Owner: Department owners
- [ ] Read access to fig-tower repository, build artifacts and analytics. Owner: Gaming owner
- [ ] Read access to the yesfig.com repository. Owner: Engineering owner
- [ ] Read-only access to the finance and accounting system (for the expense monitoring pilot). Owner: Finance owner
- [ ] Historical pull requests and review comments (code review pilot). Owner: Engineering owner
- [ ] Historical SEO briefs and published content (SEO pilot). Owner: Marketing owner
- [ ] Historical insurance intake records and producer qualification decisions (qualification pilot; Class 3–4 data, HIPAA-ready org only). Owner: Insurance owner
- [ ] Historical market research briefs (BD pilot). Owner: BD owner

### Governance documents to start

- [ ] Data-classification scheme draft (Class 4 health/PHI, Class 3 policy, Class 2 contact, Class 1 public, gaming, children's). Owner: Security lead
- [ ] T0–T4 approval-tier matrix draft, mapped to every pilot tool. Owner: Security lead, Tech lead
- [ ] Counsel briefed on all items in [06-governance-compliance-approvals.md](06-governance-compliance-approvals.md) section 13 **[Counsel]**. Owner: Security lead
- [ ] Budget policy draft (see [07-cost-model.md](07-cost-model.md) section 7). Owner: PO
- [ ] Vendor due-diligence file opened for each LLM provider and SaaS processor (BAA, DPA). Owner: Security lead

### Phase 0 exit gate

- [ ] Baselines signed by each pilot department owner
- [ ] Data-access approval granted
- [ ] Counsel approval for the pilot scope **[Counsel]**

---

## Phase 1: Pilot platform (weeks 4–12)

### Infrastructure to provision

- [ ] Cloud SQL for PostgreSQL (4 vCPU / 16 GiB; ~$200 per month single-zone, ~$400 with HA) with pgvector. Owner: DevOps
- [ ] Memorystore (Redis) for rate limits and budget counters. Owner: DevOps
- [ ] Pub/Sub and Cloud Scheduler. Owner: DevOps
- [ ] Cloud Run services for the dashboard, control-plane API and LiteLLM gateway. Owner: DevOps
- [ ] Cloud Run jobs or worker pool for agent workers. Owner: DevOps
- [ ] Cloud Logging with locked bucket, or Cloud Storage with Bucket Lock, for audit-log mirroring. Owner: DevOps
- [ ] E2B account for agent-written code (Firecracker microVMs, egress allowlists, no ambient credentials). Owner: DevOps
- [ ] Global kill-switch flag (Redis or Postgres) checked before every model and tool call. Owner: Backend

### Platform components to build

- [ ] Control-plane schema: agents, tickets with atomic checkout, routines, budgets, approvals, `agent_runs`. Owner: Backend
- [ ] LLM gateway: virtual key per agent, department tags, 80% alert, 100% hard block, rate limits, fallback chains, pre-call budget check. Owner: Backend
- [ ] Gateway routing by data class (Class 3–4 to the HIPAA-ready org only). Owner: Backend, Security lead
- [ ] Temporal workflows: per-ticket, schedules, approval-wait signals, capped retries. Owner: Backend
- [ ] MCP gateway with Cerbos policy on every call (agent identity, tool, data class, amount); call log. Owner: Backend
- [ ] Approval inbox (dashboard plus Slack) showing exact payload and untrusted sources; tier enforcement. Owner: Frontend, Backend
- [ ] Append-only, hash-chained audit log (fields in [06](06-governance-compliance-approvals.md) section 6). Owner: Backend
- [ ] Per-agent kill switches; daily anomaly alert (any key above 3x its 7-day average). Owner: DevOps
- [ ] Basic dashboard: org chart, queues, runs, chat pane, cost and KPI views. Owner: Frontend
- [ ] Langfuse tracing fed by the gateway; cost ledger. Owner: DevOps
- [ ] Eval harness: golden sets in git, graders, model matrix, CI regression runs (see [09](09-pilot-validation-plan.md) section 7). Owner: AI engineer
- [ ] Universal AI-disclosure template for every customer-facing channel. Owner: Tech lead

### API access and credentials (pilot systems)

- [ ] Slack app (digests, approvals). Owner: Backend
- [ ] GitHub app (repositories, pull requests, code review). Owner: Backend
- [ ] Sentry OAuth app (remote MCP). Owner: Backend
- [ ] Finance/accounting system read-only credentials. Owner: Finance owner
- [ ] Web search enabled on the standard Claude org ($10 per 1,000 searches). Owner: AI engineer
- [ ] All tokens stored in Secret Manager and brokered by the MCP gateway; agents never see them. Owner: DevOps

### Game-engine hooks: fig-tower

- [ ] Dev/test-only `window.__agent` object wrapping the Phaser scene: `getState()`, `act(cmd)`, `setSeed(n)`, `setTimeScale(x)`, `events[]`. Owner: fig-tower developer
- [ ] Seeded randomness (`Phaser.Math.RND.sow([seed])`) and input logging for replay. Owner: fig-tower developer
- [ ] Error capture: `window.onerror`, unhandled promise rejections into the event stream. Owner: fig-tower developer
- [ ] Release-build check that the bridge is absent from store builds. Owner: Game-test engineer
- [ ] Playwright harness on headless Chromium with SwiftShader (`--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader`). Owner: Game-test engineer
- [ ] Pixel-sampling check against blank canvases; avoid relying on keyboard events for `JustDown()`. Owner: Game-test engineer

### Governance documents

- [ ] Approval-tier matrix finalized for pilot tools. Owner: Security lead
- [ ] Audit-log specification. Owner: Security lead
- [ ] Runbooks: runaway cost, bad output, stuck approvals. Owner: DevOps
- [ ] Per-agent eval rubrics and scorecards for pilot agents. Owner: AI engineer, PO

### Phase 1 exit gate

- [ ] Each pilot agent holds target success and cost per task for 4 consecutive weeks (weeks 8–12)
- [ ] Scorecards completed for every pilot agent

---

## Phase 2: Scale to ~30 (weeks 12–24)

### People

- [ ] AI/agent engineer #2 (total 2 FTE). Owner: Tech lead
- [ ] Game-test automation engineer at 1 FTE. Owner: Tech lead
- [ ] Game developers from fig-fighters, fig-mayhem, last-tap and the web mini-games allocated part-time. Owner: Gaming owner
- [ ] Optional RL specialist (short contract) if scripted bots prove too weak for fig-fighters. Owner: Gaming owner

### Accounts and vendor contracts

- [ ] CRM/AMS API or partner-program access (Applied Epic: agency-owned Dev Center app; HawkSoft: partner-only; EZLynx: status unclear **[Verify]**; AgencyBloc: no public docs **[Verify]**). Owner: Insurance owner
- [ ] Brevo API access (email and SMS campaigns, transactional templates, contacts). Owner: Marketing owner
- [ ] 10DLC brand and campaign registration through The Campaign Registry before any SMS. Owner: Insurance owner, Marketing owner
- [ ] TrustedForm or Jornaya account (if buying leads). Owner: Insurance owner
- [ ] Licensing-verification feed for producer licenses (NIPR sync suggested). Owner: Insurance owner
- [ ] Arcade (~$25 per month plus $0.01 per call) or Composio account for long-tail apps (optional; Composio pricing **[Verify]**). Owner: Backend
- [ ] Paid fallback document parser (LlamaParse or Reducto, ~$4 per 1,000 pages). Owner: AI engineer
- [ ] Insurance customer-support vendor bake-off quotes (Fin, Sierra, Decagon). Owner: PO

### API access and credentials per system

| System | Access needed | Owner |
|---|---|---|
| CRM (HubSpot or Salesforce, if used) | OAuth app for the vendor-hosted MCP server (HubSpot GA April 2026; Salesforce GA April 2026, Enterprise Edition+) | Backend |
| AMS (system of record) | API or partner credentials; vault-brokered browser session only as fallback | Backend, Insurance owner |
| Brevo | API key in Secret Manager; official MCP | Backend |
| Stripe (if used) | Restricted key with the "Agent" tag **[Verify]**; remote MCP with OAuth | Backend, Finance owner |
| GitHub | GitHub app (already from Phase 1) | Backend |
| Linear or Atlassian (if used) | OAuth for vendor remote MCP | Backend |
| Slack | Slack app (already from Phase 1) | Backend |
| Google Workspace | Remote MCP is a developer preview; use APIs directly if needed | Backend |
| Meta Ads | Own Meta app; hosted Ads MCP (open beta; creates campaigns paused) | Marketing owner, Backend |
| Google Ads | Official MCP is read-only (self-hosted); write through the Ads API behind T2/T4 approval | Marketing owner, Backend |
| Google Analytics (GA4) and Search Console | Read access; MCP status **[Verify]** | Marketing owner |
| Game analytics stores | Read access through first-party, typed, read-mostly MCP servers | Game-test engineer |
| Game servers (all titles) | Test-environment credentials; first-party MCP servers; protocol-level client access | Game-test engineer |
| App Store Connect and Google Play Console | Sandbox accounts for in-app-purchase testing; MCP status **[Verify]** | Gaming owner |
| Firebase | Test Lab access for real-device spot checks | Game-test engineer |
| Finance/accounting system | Read-only (agents never move money) | Finance owner |
| yesfig.com repository | Read and pull-request access | Engineering owner |

### Data and knowledge-base sources to collect

- [ ] Insurance SOPs. Owner: Insurance owner
- [ ] Carrier-approved materials and product guides (with carrier approval status recorded). Owner: Insurance owner
- [ ] Approved FAQ content for intake agents (process questions only, no coverage interpretation). Owner: Insurance owner
- [ ] Marketing brand guidelines and approved claims list. Owner: Marketing owner
- [ ] Game design documents for every title. Owner: Gaming owner
- [ ] Game KPIs and analytics definitions. Owner: Gaming owner
- [ ] Engineering standards, coding conventions and security policies. Owner: Engineering owner
- [ ] Finance chart of accounts and categorization rules. Owner: Finance owner
- [ ] Partner and market research archives. Owner: BD owner
- [ ] Test fixtures and seed databases for isolated game runs. Owner: Game-test engineer
- [ ] Every chunk tagged with department, sensitivity class and source system. Owner: AI engineer

### Game-engine hooks to add per game

**fig-fighters (Godot 4)**
- [ ] `AgentBridge.gd` autoload running a WebSocket server. Owner: fig-fighters developer
- [ ] `get_state()` returning positions, HP, frame, scene, RNG seed and server tick as JSON. Owner: fig-fighters developer
- [ ] `act({action, params})` injecting actions at the gameplay-command layer, not through `Input`. Owner: fig-fighters developer
- [ ] `set_seed`, `set_time_scale`, snapshot/restore. Owner: fig-fighters developer
- [ ] `events` stream of errors, `push_error` output and assertion failures. Owner: fig-fighters developer
- [ ] Gated behind a feature tag (`OS.has_feature("agent")`) so it never ships to stores. Owner: fig-fighters developer
- [ ] Fixed seed per run, fixed physics tick, input-stream logging. Owner: fig-fighters developer
- [ ] GdUnit4 v7 headless unit tests; `xvfb` for end-to-end tests. Owner: Game-test engineer
- [ ] Dedicated server runs headless in one container per match; thin protocol-level bot clients. Owner: Game-test engineer
- [ ] Android export reuses the bridge via `adb forward`. Owner: Game-test engineer

**fig-tower (Phaser, Capacitor)** — done in Phase 1; extend for native-bridge and IAP checks on emulators.

**fig-mayhem (Expo / React Native)**
- [ ] `__DEV__`-gated state endpoint (debug HTTP endpoint or deep link) returning game state JSON. Owner: fig-mayhem developer
- [ ] Maestro flows that agents can write and edit. Owner: Game-test engineer
- [ ] Protocol-level clients for its server. Owner: Game-test engineer

**last-tap**
- [ ] `__DEV__`-gated state endpoint. Owner: last-tap developer
- [ ] Maestro flows. Owner: Game-test engineer
- [ ] Protocol-level clients for its server. Owner: Game-test engineer

**Phaser mini-games on yesfig.com**
- [ ] Dev-only `window.__agent` wrapping each Phaser scene. Owner: Web developer
- [ ] Playwright harness with pixel sampling. Owner: Game-test engineer

**All titles**
- [ ] Invariant checks every tick (HP within bounds, no negative currency, server and client state-hash agreement, IAP receipt matches inventory). Owner: Game developers
- [ ] Softlock detection (state hash unchanged for N seconds). Owner: Game-test engineer
- [ ] Ring-buffer video of the last 30–60 seconds plus input log and seed for replay. Owner: Game-test engineer
- [ ] Player age signal exposed to the monetization and retention agents. Owner: Game developers

### Infrastructure to provision

- [ ] Knowledge base on Cloud SQL: pgvector plus full-text with RRF fusion; Row-Level Security by role claims. Owner: Backend
- [ ] Mem0 OSS on pgvector with a "proposed" table and validator. Owner: AI engineer
- [ ] Git repository for SOPs and skills (procedural memory), changes by reviewed PR only. Owner: AI engineer
- [ ] SSO and RBAC for human users. Owner: DevOps
- [ ] Consent ledger and pre-contact gate (16 checks). Owner: Backend
- [ ] GKE Autopilot cluster in the game test lab project; Agones installed. Owner: DevOps
- [ ] Per-run namespace template: Agones fleet, seeded DB and Redis, deny-by-default egress NetworkPolicy, ResourceQuota, TTL teardown. Owner: DevOps
- [ ] First 100-player headless fleet; QA-lead aggregator (cluster by stack-trace hash, replay, Batch-written tickets, dedupe). Owner: Game-test engineer
- [ ] GCP budget alert wired to automatic shutdown of test fleets. Owner: DevOps
- [ ] Daily-report Temporal schedules posting to Slack and email. Owner: Backend

### Governance documents

- [ ] Consent-ledger specification. Owner: Security lead
- [ ] Retention schedule (10 years ACA and Medicare; at least 5 years telemarketing; legal hold) **[Counsel]**. Owner: Security lead
- [ ] Data-classification scheme final, with LLM-org routing rules. Owner: Security lead
- [ ] COPPA written data-retention policy and information-security program (if any title may reach children) **[Counsel]**. Owner: Gaming owner, Security lead
- [ ] Marketing compliance review procedure (insurance claims, carrier pre-approval, AI labels, ban on AI reviews). Owner: Marketing owner
- [ ] Budget policy final, with department budgets. Owner: PO

### Phase 2 exit gate

- [ ] Per-agent go/no-go recorded for every agent
- [ ] Total spend within budget

---

## Phase 3: Harden (weeks 24–36)

### Infrastructure

- [ ] Agent workers migrated to GKE Autopilot (~$0.054 per hour per 1 vCPU / 2 GiB worker). Owner: DevOps
- [ ] 300–500 player fleets (bot pyramid: ~460 bots, ~30 Haiku state agents, ~8 Sonnet agents, ~2 vision agents, 5–10 emulators). Owner: Game-test engineer
- [ ] Android emulator pool on KVM-capable Linux hosts (custom image; Container-Optimized OS does not expose `/dev/kvm`). Owner: DevOps
- [ ] Small macOS pool (EC2 Mac at ~$0.88–$1.23 per hour with a 24-hour minimum, or office Macs) for iOS smoke tests. Owner: DevOps
- [ ] Disaster recovery plan and restore test. Owner: DevOps
- [ ] Penetration test. Owner: Security lead
- [ ] Synthetic load test at peak schedule concurrency for the planned 100-agent fleet. Owner: DevOps

### Governance documents

- [ ] AI system inventory and written AI program (NAIC-bulletin style). Owner: Security lead
- [ ] Model 668-style written information-security program with a 72-hour incident-notice runbook **[Counsel]**. Owner: Security lead
- [ ] Vendor due-diligence files complete, with BAAs and DPAs. Owner: Security lead
- [ ] Per-agent SLOs. Owner: Tech lead
- [ ] Full runbook set: runaway cost, bad customer-facing output, credential leaks, provider outages, stuck approvals, test fleets that fail to tear down. Owner: DevOps
- [ ] Model change log, bias and accuracy test results, incident log (exportable for carriers). Owner: Security lead
- [ ] Incident drills completed. Owner: Tech lead

### Phase 3 exit gate

- [ ] Control evidence complete
- [ ] Incident drills passed

---

## Phase 4: Scale to 100+ (weeks 36–52)

- [ ] Agent templates (prompt, tools, budget, tier, eval suite). Owner: AI engineers
- [ ] Self-service onboarding flow for department owners. Owner: Frontend
- [ ] Quarterly portfolio ROI review scheduled. Owner: PO
- [ ] Run team (2–3 FTE) staffed for upkeep, tuning and on-call; handover complete. Owner: Tech lead
- [ ] Annual re-pricing of model routes (including any Gemini-routed lines). Owner: AI engineer
- [ ] Quarterly counsel review of regulatory changes **[Counsel]**. Owner: Security lead

---

## Standing checks (every phase)

- [ ] Every new component passes a license review (avoid AutoGPT Platform, Dify, Inngest, Restate, n8n as a core, Open WebUI, LobeHub branding limits, Langfuse/Mastra `ee/` directories, BSL Vault, archived Flowise and AutoGen). Owner: Tech lead
- [ ] Every new agent goes through baseline, offline eval, shadow, live-with-approvals and a scorecard. Owner: PO
- [ ] Every new tool is mapped to an approval tier and a data class before it is enabled. Owner: Security lead
- [ ] Every policy change goes through a reviewed pull request. Owner: Tech lead
