# Technical Architecture

**Status: draft for review, December 2026.** Source of truth: [research report](../reports/YesFig%20AI%20workforce%20platform.md). Table names, column names, workflow names and project names in this document are **proposed**; the layer choices, prices and rules come from the report.

Related: [03-tech-stack-and-open-source.md](03-tech-stack-and-open-source.md) (bill of materials), [04-agent-catalog.md](04-agent-catalog.md) (agents), [05-game-testing-platform.md](05-game-testing-platform.md) (game lab), [06-governance-compliance-approvals.md](06-governance-compliance-approvals.md) (tiers and ledgers in legal detail), [07-cost-model.md](07-cost-model.md) (costs).

---

## 1. Design principles

These follow directly from the production evidence in the report.

1. **A ticket-driven "company", not an agent chat room.** Agents sit in an org chart that sets routing, permissions and budgets. They receive work as tickets, wake on schedules or events, and finish each ticket in a single-agent loop that sees the full ticket context. Free-form agent chat rooms (ChatDev/MetaGPT style) dominate the failure traces in the MAST study, where 44% of failures came from system design, 32% from inter-agent misalignment and 24% from missing or wrong verification ([arXiv 2503.13657](https://arxiv.org/html/2503.13657v3)).
2. **Fan out only for breadth.** Orchestrator-plus-subagents beat a single agent by 90.2% on breadth-style research but used about 15x the tokens of chat, and it suits tightly coupled work such as coding poorly ([Anthropic](https://www.anthropic.com/engineering/multi-agent-research-system)). Parallel agents that do not share context make incompatible decisions ([Cognition](https://cognition.com/blog/dont-build-multi-agents)). YesFig fans out to subagents only for research and reporting.
3. **Cap and verify every ticket.** Each ticket has a turn cap and a budget, and a verification step must pass before it closes. The top MAST failure modes are step repetition (15.7%) and not knowing when to stop (12.4%).
4. **Durable by default.** Workflows resume after crashes and can wait days for approvals.
5. **Policy at the tool boundary, never in the prompt.** Permissions, consent checks, DNC, calling hours and spend limits are enforced in code at the MCP gateway and control plane.
6. **Agents never hold credentials.** The gateway brokers tokens; agents call tools by name.
7. **Untrusted content cannot drive writes.** Any context that reads external content gets no write tools, and plans are fixed before untrusted data is processed ([arXiv 2503.18813](https://arxiv.org/abs/2503.18813); [arXiv 2506.08837](https://arxiv.org/html/2506.08837v3)).
8. **Cost is a first-class signal.** Every model and tool call is attributed to an agent, a ticket and a department, checked against remaining budget before it runs, and visible on the dashboard.

---

## 2. Layer overview

The platform has ten layers in the report's diagram; this document splits out daily reporting and the knowledge base for clarity.

```
 Next.js dashboard (org chart, agent chat, task board, approval inbox, cost/KPI, daily reports)
        |  AG-UI streaming
 Control-plane API (FastAPI) ── Postgres: agents, tickets, routines, budgets, approvals,
        |                        audit log (append-only), consent ledger, agent_runs, pgvector KB
 Temporal: schedules, per-ticket workflows, multi-day approval waits, retries
        |
 Agent workers (Pydantic AI or LangGraph loops on Cloud Run / GKE)
        |                         |                              |
 LLM gateway (LiteLLM:      MCP gateway (Cerbos policy,     Game test lab (GKE Autopilot
 key per agent, budgets,    OAuth broker, Secret Manager,   namespace per run, Agones servers,
 fallbacks)                 tool allowlists, call log)      bot pyramid, QA-lead aggregator)
        |
 Langfuse traces + Cloud Logging + cost ledger + kill switches
```

```mermaid
flowchart TB
    subgraph UI["Dashboard (Next.js, CopilotKit or assistant-ui over AG-UI)"]
        ORG[Org chart] --- BOARD[Task board] --- CHAT[Agent chat] --- INBOX[Approval inbox] --- KPI[Cost and KPI views] --- REP[Daily reports]
    end
    UI -->|AG-UI stream, REST| API[Control-plane API - FastAPI]
    API --> PG[(Cloud SQL Postgres + pgvector)]
    API --> TEMP[Temporal Cloud]
    SCHED[Cloud Scheduler / Temporal schedules] --> TEMP
    HOOKS[Webhooks: Slack, GitHub, Sentry, CRM] --> API
    TEMP --> W[Agent workers - Pydantic AI or LangGraph]
    W --> LLM[LLM gateway - LiteLLM, key per agent]
    W --> MCPG[MCP gateway]
    MCPG --> CERBOS[Cerbos PDP]
    MCPG --> SM[Secret Manager]
    MCPG --> VEND[Vendor MCP servers]
    MCPG --> FP[First-party MCP servers: games, analytics, KB, control plane]
    MCPG --> E2B[E2B sandboxes]
    LLM --> CL_STD[Claude standard org]
    LLM --> CL_HIPAA[Claude HIPAA-ready org]
    LLM --> FALL[Fallbacks: OpenAI, Gemini via Vertex AI]
    TEMP --> LAB[Game test lab - GKE Autopilot + Agones]
    W -.traces.-> LF[Langfuse]
    LLM -.spend.-> LEDGER[(Cost ledger)]
    MCPG -.calls.-> AUDIT[(Audit log, hash-chained)]
    AUDIT -.mirror.-> LOCK[(Locked storage)]
    KS[Kill switches - Redis flag] -.checked before every call.-> LLM
    KS -.-> MCPG
```

### Layer summary

| # | Layer | Component | Responsibility |
|---|---|---|---|
| 1 | Dashboard / control-plane UI | Next.js + TypeScript; CopilotKit or assistant-ui over AG-UI | Org chart, queues, chat, approval inbox, cost/KPI views, daily reports |
| 2 | Control-plane API | FastAPI (Python, uv) | Owns all writes to the core schema: agents, tickets, checkout, budgets, approvals, ledgers; issues Temporal workflows |
| 3 | System of record | Cloud SQL for PostgreSQL + pgvector | Core schema, knowledge base, memory, ledgers |
| 4 | Durable execution and scheduling | Temporal Cloud (pay-as-you-go) + Cloud Scheduler | Routines, per-ticket workflows, approval waits, retries |
| 5 | Agent runtime | Pydantic AI (Temporal integration) or LangGraph OSS, on Cloud Run then GKE Autopilot | The single-agent loop per ticket |
| 6 | LLM gateway | LiteLLM proxy | Virtual key per agent, budgets, rate limits, fallbacks, spend logging |
| 7 | Tool gateway and policy | YesFig MCP gateway + Cerbos + Secret Manager | Tool allowlists, policy decisions, OAuth brokering, call log |
| 8 | Knowledge base and memory | pgvector + full-text with RRF, RLS; Mem0 OSS; Claude memory tool; git SOPs | Shared knowledge, per-agent memory, procedures |
| 9 | Game test lab | GKE Autopilot, Agones, Playwright, GdUnit4, Maestro, Android emulator containers | Isolated runs, bot pyramid, QA lead; see [05](05-game-testing-platform.md) |
| 10 | Observability and cost control | Langfuse, Cloud Logging, cost ledger, kill switches, budget alerts | Traces, spend, anomalies, emergency stops |
| 11 | Daily reporting | Temporal schedules + digest agent | Aggregates runs, approvals and spend; posts to Slack and email |

---

## 3. Layers in detail

### 3.1 Dashboard (Next.js)

Pages (proposed):

| Page | Content |
|---|---|
| Org chart | Departments, agents, reporting lines, human owner, status (draft / eval / shadow / live with approvals / live / paused), kill-switch toggle per agent |
| Agent detail | Queue, recent runs with Langfuse trace links, KPIs, spend against budget, current spec version, chat pane |
| Task board | Tickets by status, filterable by department, agent and priority; dependencies and parent/child links |
| Approval inbox | Pending approvals by tier with SLA timers; each card shows the exact payload or diff, which untrusted sources fed it, the policy decision and the approver qualification required |
| Cost and KPI | Spend by agent, department and model; cost per completed task; override rate; approval latency; anomaly flags |
| Daily reports | Company and department digests, archived by date |
| Admin | Users and roles (SSO/RBAC), producer license records, budgets, global kill switch (two-person action) |

Chat and human-in-the-loop cards stream over AG-UI, the MIT-licensed agent-to-frontend protocol ([AG-UI](https://github.com/ag-ui-protocol/ag-ui)). Chatting with an agent does not bypass tickets: a chat request that implies work creates a ticket for that agent, so it is budgeted, audited and verified like any other work (proposed).

### 3.2 Control-plane API (FastAPI)

- The only writer to the core tables. Agents act on the control plane through a first-party "control-plane" MCP server (create ticket, comment, request approval, read queue), which calls this API.
- Implements **atomic checkout**: `UPDATE tickets SET status='checked_out', checkout_run_id=$run WHERE id=$id AND status='open' RETURNING *` so two agents never work the same item.
- Implements the **pre-call budget check**. Paperclip-style enforcement on recorded spend lets in-flight work overshoot, so the control plane checks remaining budget before each model and tool call.
- Starts a Temporal workflow per ticket and per routine.
- Exposes AG-UI endpoints for the dashboard.

### 3.3 Temporal

Temporal Cloud pay-as-you-go has no base fee and costs about $50 per million actions: about $70/month at an estimated 1.35M actions/month for 30 agents, rising to about $225 at 100 agents ([Temporal pricing](https://temporal.io/pricing)). Practitioner guidance is to put Temporal underneath whenever approvals often wait longer than a working day, which insurance approvals will ([Cadenya](https://cadenya.com/other-content/human-in-the-loop-approvals-for-ai-agents)). DBOS (MIT, Postgres-only) is the lower-ops fallback.

Proposed workflows:

| Workflow | Started by | What it does |
|---|---|---|
| `RoutineWorkflow` | Temporal schedule (or Cloud Scheduler to Pub/Sub) | Creates the ticket defined by an agent's routine (for example "daily expense scan") |
| `TicketWorkflow` | Control plane on ticket creation or assignment | Checkout, run the agent loop as activities, handle approvals, verification, retries, close |
| `ApprovalWorkflow` (child) | `TicketWorkflow` | Creates the approval record, notifies approvers, blocks on a signal for hours or days, escalates on SLA breach |
| `DailyReportWorkflow` | Temporal schedule | Aggregates runs, approvals and spend; runs the digest agent; posts to Slack and email |
| `GameTestRunWorkflow` | Gaming agents or CI | Provisions a namespace, runs the fleet, collects events, tears down; see [05](05-game-testing-platform.md) |
| `MemoryPromotionWorkflow` | Schedule | Runs the validator over proposed memories |
| `EvalWorkflow` | CI or manual | Runs an agent's golden set on candidate models and effort levels |

LangGraph note: if YesFig chooses LangGraph, `interrupt()` handles short in-graph pauses, but on resume the node re-runs from the start, so tools must be idempotent. Long approval waits still belong in Temporal.

### 3.4 Agent workers

- One worker image runs many agents. An agent is configuration (its spec, see [04-agent-catalog.md](04-agent-catalog.md)) plus prompts and tools, not a separate service.
- Framework: Pydantic AI (MIT, fits FastAPI and uv, native Temporal integration) or LangGraph OSS (MIT, most mature durable execution and `interrupt()` HITL). **Proposed default: Pydantic AI**, decided in Phase 0. If LangGraph is chosen, run graphs inside YesFig's own service; LangGraph's self-hosted Agent Server requires an Enterprise license key ([LangSmith self-hosted docs](https://docs.langchain.com/langsmith/deploy-to-self-hosted-overview.md)).
- The loop per ticket: load spec and context, plan, act through tools, verify, report. Hard caps: `max_turns`, `max_cost_usd`, per-route `max_tokens` and effort.
- Fan-out (research and reporting only): a lead agent spawns subagents as child tickets with their own budgets, then merges.
- Hosting: Cloud Run first (fits the existing Cloud Build flow, scales scheduled agents to zero). Move workers and test fleets to GKE Autopilot at about 50-100 agents, where a 1 vCPU / 2 GiB worker costs about $0.054/hour versus $0.079 on Cloud Run ([GKE pricing](https://cloud.google.com/kubernetes-engine/pricing); [Cloud Run pricing](https://cloud.google.com/run/pricing)).

### 3.5 LLM gateway (LiteLLM)

- One virtual key per agent, tagged by department. Monthly USD budget per key and per team, alert at 80%, hard block at 100%, rate limits and fallback chains ([LiteLLM budgets](https://docs.litellm.ai/docs/proxy/users)).
- Per-model-per-key budgets need LiteLLM's Enterprise license ([LiteLLM enterprise](https://docs.litellm.ai/docs/enterprise)). Without it, the control plane's pre-call check enforces per-model limits (proposed). Portkey's OSS gateway is the fallback.
- Two upstream routes: the **standard Claude organization** (all departments except regulated insurance work; Batch allowed) and the **HIPAA-ready Claude organization** (insurance agents touching health or ACA data; synchronous only; Haiku, Sonnet and Opus 5.5 only). Proposed: run a separate LiteLLM deployment inside the regulated GCP project for the HIPAA organization so PHI never transits the general gateway.
- Fallbacks to OpenAI and Gemini for outages. For PHI, Gemini only through Vertex AI under the Google Cloud BAA, and OpenAI only with a BAA plus zero or modified data retention.
- Request-layer controls: stable cached prefixes (system prompt, then tools, then KB snippets; timestamps and IDs after the cache breakpoint), per-route `max_tokens` and effort, per-ticket turn caps.
- Separate budget keys for voice minutes, image generation and web search, which do not scale with agent count (from the notes).

### 3.6 MCP tool gateway and Cerbos policy

MCP is the single tool-access protocol, governed by the Linux Foundation's Agentic AI Foundation ([MCP blog](https://blog.modelcontextprotocol.io/posts/2025-12-09-mcp-joins-agentic-ai-foundation/)). A2A is added only if agents later need to talk across vendor or process boundaries.

The gateway:

1. Authenticates the calling agent by its GCP service account (workload identity).
2. Checks the global and per-agent kill switches.
3. Checks the tool against the agent's allowlist.
4. Asks Cerbos for a decision using agent identity, tool, data class, amount and ticket context (for example "does this context contain untrusted content?").
5. If the decision is "requires approval", returns a pending result and the `TicketWorkflow` starts an `ApprovalWorkflow`.
6. Runs code gates where applicable (consent ledger, DNC, state calling hours, call caps, producer license, player age flag).
7. Fetches the OAuth token from Secret Manager and calls the vendor or first-party MCP server. The agent never sees the token.
8. Writes a `tool_calls` row and an `audit_log` entry.

Each agent is a non-human identity: a GCP service account with a role, a tool allowlist, data scopes, spend limits and an approval tier, all stored as policy in git so that changing them requires a reviewed pull request. The default is read-only.

Example Cerbos policy (proposed, illustrative):

```yaml
apiVersion: api.cerbos.dev/v1
resourcePolicy:
  resource: "tool:hubspot.send_email"
  version: default
  rules:
    - actions: ["invoke"]
      effect: EFFECT_ALLOW
      roles: ["agent"]
      condition:
        match:
          all:
            of:
              - expr: request.principal.attr.agent_id in ["INS-03"]
              - expr: request.resource.attr.consent_in_scope == true
              - expr: request.resource.attr.context_untrusted == false
      output:
        when:
          ruleActivated: '{"approval_tier": "T2"}'
```

### 3.7 Knowledge base and memory

| Store | What lives there | Implementation |
|---|---|---|
| Knowledge base | SOP documents, carrier-approved materials, product guides, game design docs, website content | `kb_documents` / `kb_chunks` in Postgres; pgvector plus full-text search fused by reciprocal rank (RRF); every chunk tagged with department, sensitivity class and source system; Row-Level Security on the calling agent's role claims ([Supabase RAG with permissions](https://supabase.com/docs/guides/ai/rag-with-permissions)) |
| Episodic memory | What happened: run logs and transcripts | Append-only `agent_runs`, `tool_calls`, Langfuse traces |
| Semantic memory | Facts about carriers, products, customers and game KPIs | Mem0 OSS (Apache-2.0) on pgvector, namespaced per agent, per department and company-wide |
| Per-agent working notes | Agent's own notes across sessions | Claude memory tool, client-side storage owned by YesFig |
| Procedural memory | SOPs, skills, prompts | Git-versioned files, changed only through reviewed pull requests |

- Ingestion: Docling (MIT) first; it has no form or handwriting support, and insurance applications are forms, so failed pages go to a paid parser at roughly $4 per 1,000 pages ([beri.net](https://www.beri.net/article/llamaparse-vs-docling-vs-reducto-vs-unstructured-pdf-parsing-rag-2026)).
- Qdrant (Apache-2.0) is the escape hatch if the corpus outgrows Postgres.
- Memory poisoning (OWASP ASI06) controls: agents write to a "proposed" table that a validator promotes; every memory carries provenance; nothing derived from emails, web pages, lead forms or player chat auto-promotes to company-wide memory; customer health data never goes to hosted memory services without a BAA ([Giskard](https://www.giskard.ai/knowledge/owasp-top-10-for-agentic-application-2026)).
- Anthropic reports that its memory tool plus context editing improved an internal agent eval by 39% over baseline ([Claude memory tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/memory-tool)). Note from the research notes: context editing is not HIPAA-eligible, so agents in the HIPAA organization use the memory tool without context editing.

### 3.8 Game test lab

Summarized here; full design in [05-game-testing-platform.md](05-game-testing-platform.md). Each run gets its own GKE namespace with an Agones-managed game-server fleet, a database seeded from fixtures, a deny-by-default egress policy and a time-to-live teardown. Fleets are pre-warmed rather than allocated per bot, because Google's Agones case study found the Kubernetes control plane limited fleet size ([Google Cloud blog](https://cloud.google.com/blog/products/containers-kubernetes/making-online-containerized-games-with-managed-services)). Results flow back to the control plane as events and bug tickets.

### 3.9 Observability and cost control

| Layer | Controls |
|---|---|
| Gateway | Per-agent LiteLLM key, per-key and per-team monthly budget, 80% alert, 100% hard block, rate limits, fallbacks |
| Request | Cached prefixes, per-route `max_tokens` and effort, per-ticket turn caps, pre-call remaining-budget check |
| Backstop | Provider spend limits per workspace; global kill-switch flag checked before every model and tool call; per-agent switch; daily anomaly alert for any key above 3x its 7-day average; GCP budget alerts wired to automatic shutdown of test fleets |
| Headcount gate | A new agent is added only after it passes its eval and its measured cost per completed task, multiplied by expected volume, fits the department budget |

- Langfuse (MIT core; Cloud Pro about $263/month at 30 agents to about $411 at 100, or self-hosted) receives traces from the gateway and workers ([Langfuse pricing](https://langfuse.com/pricing)). Cloud Logging at $0.50/GiB.
- Proposed: traces for the HIPAA organization go to a Langfuse instance inside the regulated project, or carry metadata only.
- Kill switches (from the notes): global flag in Redis, per-agent budget caps, Temporal cancel/terminate, revoking the agent's service account, GCP budget alert to Pub/Sub to automatic shutdown.

### 3.10 Daily reporting

- `DailyReportWorkflow` runs on a Temporal schedule (proposed: 07:00 company time for the company digest; department digests on each owner's schedule).
- It reads aggregate SQL views over `agent_runs`, `approvals`, `cost_ledger` and `tickets` (no raw PII), then a digest agent writes the narrative.
- Contents (proposed): tasks completed and failed per agent, success rate, cost per agent and per department against budget, cost per completed task, human-override rate, approval latency and backlog, escalations, stalled tickets, SLO breaches and anomalies, top bug tickets from the game lab.
- Delivery: Slack (official Slack MCP server) and email (Brevo transactional email); archived in `reports` and shown on the dashboard. Regulated-line metrics are reviewed by the compliance owner (from the notes).
- The Executive performance-monitoring agent (`EXE-03`) adds service-level breaches, cost anomalies and stalled tickets to the digest.

---

## 4. Core Postgres schema sketch

Proposed. Types are indicative; enums are shown inline. All tables carry `created_at` and `updated_at` unless noted.

```sql
-- Organization ------------------------------------------------------------
CREATE TABLE users (                              -- humans
  id              uuid PRIMARY KEY,
  email           text UNIQUE NOT NULL,
  sso_subject     text UNIQUE,
  roles           text[] NOT NULL,               -- admin, dept_owner, approver, producer, viewer
  is_active       boolean NOT NULL DEFAULT true
);

CREATE TABLE departments (
  id              uuid PRIMARY KEY,
  slug            text UNIQUE NOT NULL,          -- exec, gaming, marketing, insurance, engineering, finance, bizdev
  name            text NOT NULL,
  owner_user_id   uuid REFERENCES users(id),     -- human department owner
  monthly_budget_usd numeric(12,2) NOT NULL
);

CREATE TABLE producer_licenses (                  -- checked for every T3 approval
  user_id         uuid REFERENCES users(id),
  state           char(2) NOT NULL,
  line            text NOT NULL,                 -- e.g. health, life, P&C
  license_number  text NOT NULL,
  status          text NOT NULL,                 -- active, expired, suspended
  ffm_registered  boolean,                       -- ACA Marketplace registration
  verified_at     timestamptz NOT NULL,
  source          text NOT NULL,                 -- licensing-verification feed
  PRIMARY KEY (user_id, state, line)
);

CREATE TABLE agents (
  id                    text PRIMARY KEY,        -- e.g. 'GAM-02'
  name                  text NOT NULL,
  department_id         uuid REFERENCES departments(id),
  reports_to_agent_id   text REFERENCES agents(id),
  human_owner_user_id   uuid REFERENCES users(id),
  status                text NOT NULL,           -- draft|eval|shadow|live_approval|live|paused|retired
  spec_git_sha          text NOT NULL,           -- agent spec version (YAML in git)
  claude_org            text NOT NULL,           -- standard|hipaa
  model_primary         text NOT NULL,
  model_escalation      text,
  gcp_service_account   text NOT NULL,
  llm_key_alias         text NOT NULL,           -- LiteLLM virtual key
  max_autonomous_tier   text NOT NULL,           -- T0|T1 (anything higher requires approval)
  data_classes          text[] NOT NULL,         -- allowed classes, see section 7.3
  monthly_budget_usd    numeric(12,2) NOT NULL,
  max_turns_per_ticket  int NOT NULL,
  max_cost_per_ticket_usd numeric(10,2) NOT NULL,
  kill_switch           boolean NOT NULL DEFAULT false
);

CREATE TABLE routines (                           -- schedules and event triggers
  id               uuid PRIMARY KEY,
  agent_id         text REFERENCES agents(id),
  trigger_type     text NOT NULL,                -- cron|webhook|event
  cron             text, timezone text,
  event_filter     jsonb,
  ticket_template  jsonb NOT NULL,
  temporal_schedule_id text,
  enabled          boolean NOT NULL DEFAULT true
);

-- Work ---------------------------------------------------------------------
CREATE TABLE tickets (
  id               uuid PRIMARY KEY,
  parent_ticket_id uuid REFERENCES tickets(id),  -- delegation tree
  root_ticket_id   uuid REFERENCES tickets(id),
  department_id    uuid REFERENCES departments(id),
  assignee_agent_id text REFERENCES agents(id),
  assignee_user_id uuid REFERENCES users(id),    -- for human-only steps
  created_by_type  text NOT NULL,                -- agent|human|routine|webhook
  created_by_id    text NOT NULL,
  title            text NOT NULL,
  body             text,
  acceptance_criteria text NOT NULL,             -- what verification checks
  status           text NOT NULL,                -- open|checked_out|in_progress|awaiting_approval|blocked|verifying|done|failed|cancelled
  priority         smallint NOT NULL DEFAULT 3,
  checkout_run_id  uuid,                         -- atomic checkout lock
  lock_expires_at  timestamptz,
  due_at           timestamptz,
  data_classes     text[] NOT NULL DEFAULT '{}',
  has_untrusted_input boolean NOT NULL DEFAULT false,
  budget_usd       numeric(10,2) NOT NULL,
  spent_usd        numeric(10,2) NOT NULL DEFAULT 0,
  turn_cap         int NOT NULL,
  result           jsonb,
  temporal_workflow_id text
);
CREATE TABLE ticket_dependencies (ticket_id uuid, blocked_by_ticket_id uuid, PRIMARY KEY (ticket_id, blocked_by_ticket_id));
CREATE TABLE ticket_comments (id uuid PRIMARY KEY, ticket_id uuid, author_type text, author_id text, body text);

CREATE TABLE agent_runs (                         -- one row per attempt; source for KPIs and reports
  id               uuid PRIMARY KEY,
  ticket_id        uuid REFERENCES tickets(id),
  agent_id         text REFERENCES agents(id),
  attempt          int NOT NULL,
  started_at       timestamptz NOT NULL,
  ended_at         timestamptz,
  status           text NOT NULL,                -- running|succeeded|failed|cancelled|budget_stopped|killed
  model            text, effort text, prompt_version text,
  tokens_in        bigint, tokens_cache_read bigint, tokens_cache_write bigint, tokens_out bigint,
  cost_usd         numeric(10,4),
  turns            int,
  tool_calls       int,
  approvals_requested int, approvals_denied int,
  human_override   boolean,                      -- output edited or rejected by a human
  verification_result text,                      -- passed|failed|skipped
  error            text,
  langfuse_trace_id text
);

CREATE TABLE tool_calls (
  id               uuid PRIMARY KEY,
  run_id           uuid REFERENCES agent_runs(id),
  agent_id         text,
  mcp_server       text, tool text,
  args_hash        text, args_redacted jsonb,
  data_classes     text[],
  policy_decision  text,                         -- allow|deny|require_approval
  policy_version   text,                         -- git SHA of the Cerbos policy bundle
  approval_id      uuid,
  result_status    text, latency_ms int,
  created_at       timestamptz NOT NULL
);

-- Approvals ----------------------------------------------------------------
CREATE TABLE approvals (
  id               uuid PRIMARY KEY,
  ticket_id        uuid REFERENCES tickets(id),
  run_id           uuid REFERENCES agent_runs(id),
  agent_id         text REFERENCES agents(id),
  tier             text NOT NULL,                -- T1 (sampled review)|T2|T3|T4
  action_type      text NOT NULL,                -- e.g. send_email, merge_pr, ad_budget_change
  payload          jsonb NOT NULL,               -- exact payload or diff shown to approver
  payload_hash     text NOT NULL,                -- executed payload must match
  untrusted_sources jsonb NOT NULL DEFAULT '[]', -- which external inputs fed this
  required_state   char(2), required_line text,  -- for T3 license matching
  required_approvers smallint NOT NULL,          -- 1 for T2/T3, 2 for T4
  state            text NOT NULL,                -- pending|approved|rejected|expired|cancelled
  sla_due_at       timestamptz,
  temporal_workflow_id text
);
CREATE TABLE approval_decisions (
  id               uuid PRIMARY KEY,
  approval_id      uuid REFERENCES approvals(id),
  approver_user_id uuid REFERENCES users(id),
  decision         text NOT NULL,                -- approve|reject|edit_and_approve
  edited_payload   jsonb,
  license_state    char(2), license_line text, license_number text, license_verified_at timestamptz,
  comment          text,
  decided_at       timestamptz NOT NULL
);

-- Ledgers (append-only) ----------------------------------------------------
CREATE TABLE audit_log (
  seq              bigserial PRIMARY KEY,
  occurred_at      timestamptz NOT NULL,
  actor_type       text NOT NULL,                -- agent|human|system
  actor_id         text NOT NULL,
  agent_id         text, model text, prompt_version text,
  action           text NOT NULL,
  tools            text[],
  data_classes     text[],
  input_ref        text, output_ref text,        -- pointers, not raw PHI
  recipient        text, channel text,
  policy_decision  text, policy_version text,
  approval_id      uuid, approver_user_id uuid, approver_license text,
  consent_id       uuid,
  related_entity   text,                         -- lead, policy, application, PR, game run
  prev_hash        bytea NOT NULL,
  row_hash         bytea NOT NULL                -- sha256(prev_hash || canonical row)
);
REVOKE UPDATE, DELETE, TRUNCATE ON audit_log FROM PUBLIC, app_role;

CREATE TABLE consent_ledger (
  id               uuid PRIMARY KEY,
  contact_id       uuid NOT NULL,
  channel          text NOT NULL,                -- call|sms|email|ai_voice
  consent_type     text NOT NULL,                -- pewc|express|cms_aca|recording|coppa_parental
  consent_language text NOT NULL,                -- exact text shown
  seller_names     text[] NOT NULL,
  captured_at      timestamptz NOT NULL,
  source           text NOT NULL,                -- form URL, call, lead vendor
  ip_address inet, device text,
  lead_vendor text, certificate_id text,         -- TrustedForm/Jornaya
  scope text NOT NULL, purpose text, duration text,
  revocation_method text,
  retention_until  date NOT NULL,                -- 10y ACA/Medicare, >=5y telemarketing
  prev_hash bytea NOT NULL, row_hash bytea NOT NULL
);
CREATE TABLE consent_events (                     -- grants, revocations, expiries (append-only)
  id uuid PRIMARY KEY, consent_id uuid REFERENCES consent_ledger(id),
  event_type text NOT NULL, occurred_at timestamptz NOT NULL, source text NOT NULL
);

-- Budgets and cost -----------------------------------------------------------
CREATE TABLE budgets (
  id               uuid PRIMARY KEY,
  scope_type       text NOT NULL,                -- company|department|agent|ticket|special (voice, images, search)
  scope_id         text NOT NULL,
  period           text NOT NULL,                -- day|month
  limit_usd        numeric(12,2) NOT NULL,
  alert_pct        smallint NOT NULL DEFAULT 80,
  hard_stop        boolean NOT NULL DEFAULT true,
  period_start     date NOT NULL
);
CREATE TABLE cost_ledger (
  id               uuid PRIMARY KEY,
  occurred_at      timestamptz NOT NULL,
  run_id uuid, ticket_id uuid, agent_id text, department_id uuid,
  category         text NOT NULL,                -- llm|tool|search|voice|compute|sandbox|parsing|game_fleet
  provider text, model text,
  amount_usd       numeric(12,6) NOT NULL
);

-- Knowledge and memory -------------------------------------------------------
CREATE TABLE kb_documents (
  id               uuid PRIMARY KEY,
  source_system    text NOT NULL, source_uri text NOT NULL,
  title            text,
  department       text NOT NULL,
  sensitivity_class text NOT NULL,               -- see section 7.3
  owner_user_id    uuid,
  version          int NOT NULL, checksum text NOT NULL,
  parser           text NOT NULL,                -- docling|fallback
  approved_for_customer_use boolean NOT NULL DEFAULT false, -- carrier-approved materials
  retention_until  date
);
CREATE TABLE kb_chunks (
  id               uuid PRIMARY KEY,
  document_id      uuid REFERENCES kb_documents(id),
  chunk_index      int NOT NULL,
  content          text NOT NULL,
  tsv              tsvector,
  embedding        vector,                       -- dimension set by the chosen embedding model
  department       text NOT NULL,
  sensitivity_class text NOT NULL,
  source_system    text NOT NULL
);
ALTER TABLE kb_chunks ENABLE ROW LEVEL SECURITY;
CREATE POLICY kb_read ON kb_chunks FOR SELECT USING (
  department = ANY (string_to_array(current_setting('app.agent_departments'), ','))
  AND sensitivity_class = ANY (string_to_array(current_setting('app.agent_data_classes'), ','))
);

CREATE TABLE memories (
  id               uuid PRIMARY KEY,
  scope            text NOT NULL,                -- agent|department|company
  agent_id text, department_id uuid,
  kind             text NOT NULL,                -- semantic fact (episodic lives in agent_runs)
  content          text NOT NULL,
  embedding        vector,
  provenance       jsonb NOT NULL,               -- writer agent, run_id, source doc, untrusted flag
  confidence       real,
  status           text NOT NULL,                -- proposed|promoted|rejected|expired
  promoted_by      text,                         -- validator run or human
  valid_from timestamptz, valid_to timestamptz
);

-- Reporting and game lab -------------------------------------------------------
CREATE TABLE reports (
  id               uuid PRIMARY KEY,
  report_type      text NOT NULL,                -- daily_company|daily_department|agent_weekly|portfolio_quarterly
  period_date      date NOT NULL,
  department_id    uuid,
  content_md       text NOT NULL,
  metrics          jsonb NOT NULL,
  delivered_to     jsonb,                        -- Slack channels, email lists
  created_by_run_id uuid
);
CREATE TABLE game_test_runs (
  id uuid PRIMARY KEY, game text NOT NULL, build_sha text NOT NULL,
  seed bigint, fleet_mix jsonb NOT NULL, namespace text, status text,
  started_at timestamptz, ended_at timestamptz, cost_usd numeric(10,2), ticket_id uuid
);
CREATE TABLE game_events (
  run_id uuid, ts timestamptz, player_id text, persona text, event_type text,
  stack_hash text, invariant_id text, scene text, payload jsonb, clip_uri text
);
```

Notes:

- `audit_log` is hash-chained and mirrored to locked storage (GCS bucket with retention lock or a locked Cloud Logging bucket), with retention of 10 years for ACA- and Medicare-related records and at least 5 years for telemarketing consent.
- Kill-switch flags live in Redis (Memorystore) for speed, with their history written to `audit_log`.
- Policies themselves live in git (Cerbos YAML); the deployed policy version is recorded on every `tool_calls` row.
- `game_events` can move to BigQuery or ClickHouse if volume grows (the notes list ClickHouse, BigQuery or Postgres as options).

---

## 5. How delegation works

Delegation is tickets in YesFig's own database, not agent-to-agent chat.

```mermaid
flowchart LR
    IN[Inputs: Slack request, email, webhook, routine, dashboard] --> OPS[EXE-01 Operations agent: triage into tickets]
    OPS --> DEL[EXE-02 Task delegation agent: assign along org chart]
    DEL --> A1[Department agent A]
    DEL --> A2[Department agent B]
    A1 -->|child ticket| A3[Agent C in another department]
    A1 -->|needs approval| HUMAN[Approver]
    A1 --> VER[Verification] --> DONE[Ticket closed]
    PERF[EXE-03 Performance monitor] -.reads agent_runs, flags SLA breaches, cost anomalies, stalled tickets.-> DEL
```

Rules (proposed, implementing the report's guidance):

1. **Who can create tickets.** Humans, routines, webhooks and agents. Agents can create tickets only for agents their spec lists under `delegates_to`, or for the delegation agent to route.
2. **Routing.** Tickets with a known assignee go straight to it. Others go to `EXE-02`, which assigns by department, capability and queue depth. A human owner can always reassign.
3. **Atomic checkout.** A worker claims a ticket with a conditional update; the lock expires if the worker dies, and Temporal retries.
4. **Child tickets.** A parent can create children (for example the BizDev research lead fanning out to subagents). The parent blocks on its children through `ticket_dependencies`. Child budgets are carved out of the parent's budget, so fan-out cannot exceed the parent's cap.
5. **Caps.** Each ticket has `turn_cap` and `budget_usd`. Hitting either stops the run with status `budget_stopped` and escalates to the human owner.
6. **Verification before close.** The ticket's `acceptance_criteria` are checked by a deterministic check (tests pass, schema valid, link resolves) or a verifier model call, then the ticket closes. Failed verification returns the ticket to the assignee once, then escalates.
7. **Cross-department requests** go through tickets too (for example the Marketing content agent asks Insurance support for an FAQ fact). The receiving agent's data-access rules still apply, so a request cannot pull data the requester is not allowed to see.
8. **No direct agent-to-agent tool calls.** An agent cannot invoke another agent's tools; it can only create a ticket.

---

## 6. Request lifecycle of one agent task, end to end

Example: the insurance follow-up agent (`INS-03`) sends an appointment reminder email that requires T2 approval because it is outbound customer email.

```mermaid
sequenceDiagram
    autonumber
    participant SCH as Temporal schedule
    participant CP as Control-plane API
    participant TW as TicketWorkflow
    participant W as Agent worker (INS-03)
    participant GW as LLM gateway (HIPAA org route)
    participant MG as MCP gateway
    participant CB as Cerbos
    participant AP as Approver (dashboard / Slack)
    participant CRM as CRM MCP server
    SCH->>CP: RoutineWorkflow fires "send reminders for tomorrow"
    CP->>CP: create ticket (budget, turn cap, acceptance criteria)
    CP->>TW: start TicketWorkflow(ticket_id)
    TW->>CP: atomic checkout (run_id)
    TW->>W: activity: run agent loop
    W->>CP: check kill switch + remaining budget
    W->>GW: model call (virtual key INS-03, cached prefix)
    GW-->>W: plan: read appointments, draft emails
    W->>MG: crm.list_appointments (read)
    MG->>CB: allow? (agent, tool, data class C2)
    CB-->>MG: allow (T0)
    MG->>CRM: call with brokered token
    CRM-->>W: appointments
    W->>GW: draft reminder emails
    W->>MG: crm.send_email (draft batch)
    MG->>MG: code gates: consent in scope, not revoked, DNC, quiet hours
    MG->>CB: allow?
    CB-->>MG: require_approval T2
    MG-->>TW: pending approval (payload + hash)
    TW->>AP: ApprovalWorkflow: card with exact payload and sources
    Note over TW,AP: Workflow can wait hours or days; SLA escalation if late
    AP-->>TW: approve (signal)
    TW->>MG: execute exact approved payload (hash must match)
    MG->>CRM: send
    MG->>CP: tool_calls row + audit_log entry
    TW->>W: verify: all sends accepted, no bounces flagged
    TW->>CP: close ticket, write agent_runs, cost_ledger
```

Step-by-step:

1. **Trigger.** A routine, webhook, human or agent creates a ticket through the control plane. The ticket gets a budget, a turn cap, data classes and acceptance criteria from the routine template or the creator.
2. **Workflow start.** The control plane starts a `TicketWorkflow` keyed by ticket ID (idempotent).
3. **Checkout.** The workflow atomically checks out the ticket and creates an `agent_runs` row.
4. **Pre-flight.** The worker checks the global and per-agent kill switches and the remaining budget for the agent, department and ticket.
5. **Context assembly.** Stable cached prefix (system prompt, tool definitions, approved KB snippets), then ticket-specific content after the cache breakpoint. Untrusted content is tagged; if present, the worker runs in a read-only context (plan-then-execute).
6. **Model calls** go through the gateway with the agent's virtual key. The gateway enforces per-key budget, rate limits and fallbacks and records spend.
7. **Tool calls** go through the MCP gateway: allowlist, Cerbos decision, code gates, token brokering, call log.
8. **Approval** (if required): the workflow starts an `ApprovalWorkflow`, the inbox and Slack show the card, and the workflow sleeps durably on a signal.
9. **Execution** of the approved action uses exactly the approved payload (hash match). Edits by the approver are applied and recorded as an override.
10. **Verification** against acceptance criteria.
11. **Close.** Ticket status, `agent_runs` totals, `cost_ledger` rows and `audit_log` entries are written. Langfuse holds the full trace.
12. **Reporting.** The next `DailyReportWorkflow` picks up the run in its aggregates.

Failure paths: model or tool errors retry with backoff inside Temporal; budget or turn caps stop the run and escalate; a rejected approval returns the ticket to the agent with the reviewer's comment once, then escalates to the human owner; the kill switch cancels the workflow.

---

## 7. Approval flow and security boundaries

### 7.1 Approval tiers (from the report)

| Tier | Who approves | Examples |
|---|---|---|
| T0 | Nobody (autonomous) | Reads, internal drafts |
| T1 | Nobody up front; sampled post-hoc review | Internal posts, ticket updates |
| T2 | One approver | Outbound customer email or SMS, CRM bulk edits, small ad-spend changes, code merges |
| T3 | A licensed producer whose license is checked for the state and line | Anything that quotes, recommends, enrolls or changes a policy; ACA and Medicare communications |
| T4 | Two people | Payments, large budget moves, production database writes, permission changes |

Approval mechanics (proposed details):

- The Cerbos decision assigns the tier; agents cannot lower it.
- Cards show the exact payload or diff, the policy that required approval, and which untrusted sources fed it. Research on "loopjacking" shows approval prompts can themselves be hijacked, and rubber-stamping is a known failure mode ([arXiv 2609.21081](https://arxiv.org/pdf/2609.21081); [beri.net HITL guide](https://www.beri.net/article/human-in-the-loop-agent-approval-gates-buyers-guide-reviewer-cost-kill-switch)).
- T3 approvals check `producer_licenses` for the customer's state and the line of business at decision time. ACA work is done personally by the producer; an AI never uses individual Marketplace credentials.
- T4 requires two distinct approvers; the requesting human cannot be one of them.
- Every approval has an SLA; breaches escalate to the department owner and appear in the daily report. Approval latency counts in cost per completed task.
- T1 sampling rate is set per agent (proposed: start at 20% and lower it as the override rate falls).
- Full legal detail: [06-governance-compliance-approvals.md](06-governance-compliance-approvals.md).

### 7.2 Security boundaries

| Boundary | Control |
|---|---|
| Agent identity | Each agent is a GCP service account with a role, tool allowlist, data scopes, spend limits and approval tier, stored as policy in git and changed only by reviewed pull request |
| Credentials | OAuth refresh tokens and API keys live in Secret Manager; the MCP gateway injects them; agents never see tokens. Browser automation against an AMS without an API uses vault-brokered sessions, never credentials in prompts |
| Tool access | Default read-only; write tools granted per agent; Cerbos decision on every call by agent identity, tool, data class and amount; no generic SQL tool outside analytics |
| Prompt injection | External content (email, web, lead forms, player chat) is tagged untrusted; any context that reads it gets no write tools; plans are fixed before untrusted data is processed |
| Code execution | Trusted scripts in Cloud Run jobs; agent-written code in E2B Firecracker microVMs at about $0.05 per vCPU-hour with egress allowlists and no ambient credentials |
| Regulated data | Separate GCP project for regulated data; HIPAA-ready Claude organization for insurance agents touching health or ACA data; no Batch, Files API, code execution, MCP connector or Managed Agents in that organization; Fable 5.2 never used there |
| Memory | Proposed-then-promoted writes, provenance on every memory, no auto-promotion from untrusted sources |
| Game lab | Separate GCP project; namespace per run with deny-by-default egress; agent bridges only in test builds |
| Humans | SSO and RBAC on the dashboard; two-person rule for permission changes and the global kill switch |
| Evidence | Append-only, hash-chained audit log mirrored to locked storage |

### 7.3 Data classes

The report requires a classification scheme separating health, policy, contact, public and gaming/children's data. The class codes below are proposed, following the compliance notes.

| Class | Contents | Rules |
|---|---|---|
| C4 Health / highly sensitive | PHI, ACA application data, SSN, driver's license, bank data | Regulated project and HIPAA Claude organization only; encrypted; never used in marketing or model training; BAA-covered vendors only |
| C3 Policy | Insurance application and policy data (nonpublic personal information) | Regulated project; insurance agents and approved finance views only |
| C2 Contact | Lead and contact data | Consent ledger checks before any outbound use |
| C1 Public | Published marketing content, public web | Any agent |
| G Gaming | Player data, with a separate tenant or domain for children's data | Gaming agents only; age-gated actions; never shared with insurance marketing |
| I Internal (proposed addition) | Finance ledgers, code, internal metrics | Department-scoped; read-only for agents on ledgers |

---

## 8. Deployment topology on Google Cloud

### 8.1 Projects (proposed names)

The report calls for separate projects for regulated data, the platform and the game test lab.

| Project | Contents |
|---|---|
| `yf-wf-platform-{dev,staging,prod}` | Dashboard, control-plane API, general LiteLLM gateway, MCP gateway, Cerbos, agent workers for non-regulated departments, Cloud SQL (core schema and KB), Memorystore, Pub/Sub, Cloud Scheduler, Secret Manager, Langfuse (if self-hosted) |
| `yf-wf-regulated-{staging,prod}` | Insurance agent workers, HIPAA-route LiteLLM gateway, regulated Cloud SQL instance (C3/C4 data, consent ledger), regulated KB chunks, locked audit storage, regulated Langfuse or metadata-only tracing. Staging uses synthetic data only |
| `yf-wf-gamelab` | GKE Autopilot cluster, Agones, bot images, emulator node pool, game-event store, clip storage |

Temporal Cloud and Langfuse Cloud (if used) are external SaaS reached over private egress. A Shared VPC with VPC Service Controls around the regulated project is proposed.

### 8.2 Phase-by-phase hosting

```mermaid
flowchart LR
    subgraph P1["Pilot and up to ~30 agents (Cloud Run)"]
        CR1[Cloud Run services: dashboard, API, LiteLLM, MCP gateway, Cerbos]
        CR2[Cloud Run jobs / worker pool: agent workers]
        SQL1[(Cloud SQL Postgres + pgvector)]
        GL1[GKE Autopilot: game lab only]
    end
    subgraph P3["~50-100 agents and beyond (GKE Autopilot)"]
        CR3[Cloud Run services: dashboard, API]
        GKE[GKE Autopilot: agent workers, LiteLLM, MCP gateway, Cerbos, test fleets, emulator pool]
        SQL2[(Cloud SQL HA)]
    end
    P1 -->|Phase 3 GKE migration of workers| P3
```

- **Start on Cloud Run**: it plugs into the existing Cloud Build flow and scales scheduled agents to zero.
- **Move to GKE Autopilot** at about 50-100 agents, or when long-running sessions and test fleets make Cloud Run costlier or limiting. The roadmap schedules the worker migration in Phase 3 (weeks 24-36).
- **Data tier**: Cloud SQL for PostgreSQL at about $200/month for 4 vCPU and 16 GiB single-zone, or about $400 with high availability ([Cloud SQL pricing](https://cloud.google.com/sql/pricing)). Supabase is simpler if YesFig already uses it, but SOC 2 starts on the $599/month Team plan and HIPAA is a paid add-on ([Supabase pricing](https://supabase.com/pricing)). Proposed: HA from Phase 3.
- **Not chosen as core runtime**: Vertex AI Agent Engine (about $0.12/hour, a late-2025 rate) and AWS AgentCore (about $0.19/hour) cost more and add lock-in.
- **iOS**: a small macOS pool (EC2 Mac at about $0.88-$1.23/hour with a 24-hour minimum, or office Macs) for smoke tests only.

### 8.3 Environments

| Environment | Purpose | Data | Models | Notes (proposed) |
|---|---|---|---|---|
| dev | Engineers build and test agents, tools and UI | Synthetic and fixture data only | Standard Claude organization, low per-key budgets | Kill switch defaults on for outbound tools; all write tools point at sandboxes (Stripe test mode, ad accounts in paused or test state, CRM sandbox) |
| staging | Release candidates; golden-set evals; shadow mode rehearsal | Synthetic data plus de-identified samples; regulated staging uses synthetic data only | Same routing as prod | Every prompt or model change runs the agent's eval suite here before prod |
| prod | Live agents | Real data by class | Standard and HIPAA organizations | Changes to agent specs and policies only by reviewed pull request; deploy without breaking running workflows (Temporal worker versioning) |
| test fleets (game lab) | Ephemeral per-run namespaces for game testing | Fixture-seeded game databases; IAP in App Store and Google Play sandbox accounts | Haiku/Sonnet players, Batch for QA-lead write-ups | Deny-by-default egress; TTL teardown; GCP budget alerts shut fleets down automatically |

Release path: pull request, CI (unit tests, policy tests, agent eval subset), staging deploy, full eval and shadow comparison, production deploy. Anthropic's production system used careful deploys so running agents are not broken; Temporal worker versioning plays that role here.

---

## 9. Scaling constraints to plan for

- The binding constraints at 30 to 100 agents will be **LLM rate limits, Postgres connections and human-approval bandwidth**, not compute. Run a synthetic load test at peak schedule concurrency before scaling from 30 to 100.
- Use a connection pooler in front of Cloud SQL (proposed) and keep agents off direct database access (they go through the API and MCP servers).
- Stagger routine schedules to flatten peaks (proposed).
- Pre-warm Agones fleets rather than allocating per bot.
- Agent templates and self-service onboarding (Phase 4) are covered in [04-agent-catalog.md](04-agent-catalog.md).
