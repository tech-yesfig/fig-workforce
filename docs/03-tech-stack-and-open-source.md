# Tech Stack and Open-Source Bill of Materials

**Status: draft for review, December 2026.** Source of truth: [research report](../reports/YesFig%20AI%20workforce%20platform.md); repository statistics come from [orchestration_frameworks.md](../research_notes/YesFig%20AI%20workforce%20platform/orchestration_frameworks.md) (GitHub API, 2026-12-12). Where a license was not verified in the research, the table says "verify".

Related: [02-architecture.md](02-architecture.md), [07-cost-model.md](07-cost-model.md), [10-risks-and-open-questions.md](10-risks-and-open-questions.md).

---

## 1. Summary

Every layer can come from permissive (MIT or Apache-2.0) open source or a managed service, so nothing has to be copied from a commercial product. YesFig builds only its own core: the control-plane schema and API, the MCP gateway, the ledgers, the approval tiers, the agent specs and the game agent bridges.

| Layer | Recommended choice | License / pricing basis | Fallback |
|---|---|---|---|
| Dashboard | Next.js + TypeScript, CopilotKit or assistant-ui over AG-UI | MIT | LibreChat (MIT) for chat only |
| Control-plane API | FastAPI (Python, uv), YesFig-owned schema modeled on Paperclip's | MIT pattern reference | Self-hosted Paperclip behind HTTP adapter |
| Durable execution and scheduling | Temporal Cloud (pay-as-you-go) + Cloud Scheduler | MIT server; ~$50/M actions | DBOS on Postgres |
| Agent loop | Pydantic AI (Temporal integration) or LangGraph OSS | MIT | Google ADK (Apache-2.0) |
| LLM gateway | LiteLLM proxy, one virtual key per agent | OSS core; per-model budgets are Enterprise | Portkey OSS gateway |
| Tools | Internal MCP gateway + vendor remote MCP servers + first-party MCP servers | MCP spec 2026-07-28 | Arcade/Composio for long-tail apps |
| Policy | Cerbos at the tool boundary; OpenFGA for document ACLs | Apache-2.0 | OPA or Cedar |
| Secrets | GCP Secret Manager; agents never see tokens | Managed | OpenBao (MPL-2.0), not BSL Vault |
| Knowledge base | Cloud SQL Postgres + pgvector + full-text, RRF fusion, Row-Level Security | PostgreSQL License | Qdrant (Apache-2.0) if it outgrows Postgres |
| Ingestion | Docling first, paid parser for failed pages | MIT | LlamaParse / Reducto |
| Memory | Mem0 OSS on pgvector (shared, ACL'd) + Claude memory tool (per agent) + git-versioned SOPs | Apache-2.0 | Graphiti for time-aware facts |
| Observability | Langfuse (self-host or Cloud Pro) + Cloud Logging | MIT core | Grafana Cloud |
| Code sandboxes | Cloud Run jobs for trusted scripts; E2B microVMs for agent-written code | Apache-2.0 SDK | Modal, Daytona (AGPL) |
| Game test lab | GKE Autopilot, Agones, Playwright, GdUnit4, Maestro, Android emulator containers | Mostly Apache/MIT | Firebase Test Lab for spot checks |

(Table reproduced from the report.)

---

## 2. Full bill of materials

### 2.1 Frontend and control plane

| Component | Chosen option | Alternatives considered | License | Maturity notes (2026-12-12) | Why chosen |
|---|---|---|---|---|---|
| Web framework | Next.js + TypeScript | none (existing stack) | MIT | Team already ships Next.js (yesfig.com) | Reuse existing skills and Cloud Build flow |
| Agent-to-UI protocol | AG-UI | custom WebSocket protocol | MIT | [ag-ui-protocol/ag-ui](https://github.com/ag-ui-protocol/ag-ui): 22,858 stars, release 2026-12-08; created by CopilotKit May 2025; no evidence it joined AAIF | De facto streaming protocol for chat and HITL cards; works with Pydantic AI, LangGraph, ADK, MAF, CrewAI backends |
| Chat and HITL components | CopilotKit or assistant-ui | LibreChat (MIT, full app), Open WebUI, LobeHub, LangChain agent-chat-ui | MIT / MIT | [CopilotKit](https://github.com/CopilotKit/CopilotKit) 39,254 stars, v1.92.0 2026-12-09; [assistant-ui](https://github.com/assistant-ui/assistant-ui) 13,623 stars, 2026-12-10. agent-chat-ui is archived | Components, not a full app, so YesFig keeps its own task board, approvals and org chart |
| Control-plane API | FastAPI (Python, uv) | Paperclip server (TypeScript); Next.js + Supabase-only backend | MIT (FastAPI); YesFig-owned code | Mature | Fits the Python agent code and Temporal/Pydantic AI integration; YesFig owns the schema for ledgers and licensing |
| Org/ticket/budget data model | YesFig-owned, modeled on Paperclip's design | Adopt Paperclip | Pattern reference (Paperclip is MIT) | See section 5 | Ledgers, licensed approvals, HIPAA separation and 10-year retention are exactly what Paperclip lacks |
| Human SSO/RBAC | To be chosen (proposed: the company's existing identity provider) | not researched | n/a | Not covered by the research | Required in Phase 2 per roadmap |

### 2.2 Execution, agents and models

| Component | Chosen option | Alternatives considered | License | Maturity notes | Why chosen |
|---|---|---|---|---|---|
| Durable execution | Temporal Cloud, pay-as-you-go | DBOS (MIT, Postgres-only), Hatchet (MIT), Trigger.dev (Apache-2.0), self-hosted Temporal | MIT server; Cloud is paid | [temporalio/temporal](https://github.com/temporalio/temporal) 25,027 stars, v1.32.3 2026-12-07. Cloud: no base fee on PAYG, ~$50 per million actions, ~$70/month at 30 agents, ~$225 at 100 ([Temporal pricing](https://temporal.io/pricing)) | Most battle-tested; workflows can block for days on approval signals; self-hosting (~$200-$500/month infra plus on-call, per notes) is rarely cheaper |
| Scheduler and events | Cloud Scheduler, Pub/Sub, Temporal schedules | NATS (self-hosted) | Managed | Pub/Sub $40/TiB; under $50/month expected | Native GCP, cheap |
| Agent loop | Pydantic AI (proposed default) | LangGraph OSS, Google ADK, CrewAI, OpenAI Agents SDK, Claude Agent SDK, Microsoft Agent Framework | MIT | [Pydantic AI](https://github.com/pydantic/pydantic-ai) 21,660 stars, v2.81.0 2026-12-11, durable execution via Temporal, DBOS, Prefect. [LangGraph](https://github.com/langchain-ai/langgraph) 46,217 stars, 1.3.3 2026-12-12 | Pydantic AI fits FastAPI and uv and integrates natively with Temporal. LangGraph has the most mature durable execution and `interrupt()` HITL; pick in Phase 0 |
| Alternative agent loop | Google ADK | — | Apache-2.0 | [adk-python](https://github.com/google/adk-python) 22,627 stars, v2.16.1 2026-12-09; native A2A | GCP-aligned fallback |
| Primary LLM provider | Anthropic Claude 5 family, two organizations (HIPAA-ready and standard) | OpenAI, Google Gemini, open-weight self-hosting | Commercial API | Haiku 5.5 $0.10/$0.50, Sonnet 5.5 $2/$10, Opus 5.5 $4/$20, Fable 5.2 $8/$40 per million tokens; cache reads 0.05x on Sonnet/Opus; Batch 50% off; US-only inference 1.1x ([Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing)) | Whole ladder on one API; vision on all four; computer use on Sonnet and Opus 5.5; self-serve HIPAA readiness with BAA |
| Fallback providers | OpenAI (gpt-6-luna $0.10/$0.50, gpt-6.2-sol $2/$10, gpt-6.3-astra $8/$40); Gemini 4 via Vertex AI for anything touching health data | — | Commercial API | Gemini 3.8 Flash prices double on January 1, 2027 ([Gemini pricing](https://aistudio.google.com/docs/pricing)); OpenAI needs a BAA plus zero or modified retention for health data ([OpenAI HIPAA guide](https://cdn.openai.com/osa/hipaa-guide.pdf)) | Outage resilience; fallbacks need their own evals |
| Self-hosted open-weight models | Not chosen | Together AI dedicated GPUs | — | One H100 rented 24/7 costs more per month than the whole modeled low-usage 30-agent API bill ([Together AI pricing](https://www.together.ai/pricing)) | Does not pay at this scale |
| LLM gateway | LiteLLM proxy (self-hosted) | Portkey OSS gateway (MIT), Helicone | OSS core; per-model-per-key budgets, temporary budget increases and rate-limit tiers need Enterprise (`LITELLM_LICENSE`) ([LiteLLM enterprise](https://docs.litellm.ai/docs/enterprise)) | Virtual keys, per-key and per-team budgets and rate limits in OSS | Mature budget model; YesFig's pre-call budget check covers per-model limits if Enterprise is not bought. Helicone's license is reported inconsistently (Apache-2.0 vs GPLv3); verify before considering |

### 2.3 Tools, policy and security

| Component | Chosen option | Alternatives considered | License | Maturity notes | Why chosen |
|---|---|---|---|---|---|
| Tool protocol | MCP (spec 2026-07-28) | A2A for cross-vendor agent calls later | Spec repo moving from MIT to Apache-2.0 for new contributions | Governed by the Linux Foundation's Agentic AI Foundation ([MCP blog](https://blog.modelcontextprotocol.io/posts/2025-12-09-mcp-joins-agentic-ai-foundation/)). A2A v1.0.1 Apache-2.0 ([A2A](https://github.com/a2aproject/A2A)). IBM's ACP merged into A2A | Single tool-access layer with per-agent allowlists |
| MCP gateway | YesFig-built | Arcade, Composio, Nango as brokers | YesFig-owned | — | Holds OAuth tokens, enforces Cerbos policy and code gates, logs every call; this is core IP |
| Vendor MCP servers | HubSpot and Salesforce (GA April 2026), GitHub and Linear (GA), Sentry, Slack, Stripe, Atlassian (remote), Meta Ads (open beta since April 2026, creates campaigns paused), Google Ads (official server read-only), Google Workspace (developer preview), Brevo (official server observed live) | Arcade/Composio connectors | Vendor terms | Sources: [tldv](https://tldv.io/blog/best-mcp-servers/), [fdeinfo](https://fdeinfo.com/enterprise-mcp-servers), [digitalapplied](https://www.digitalapplied.com/blog/official-ads-mcp-servers-meta-google-tiktok-2026-playbook), [VoltAgent list](https://github.com/VoltAgent/official-mcp-servers). One report says Stripe keys without the new "Agent" tag stop working in December 2026; check before launch ([popmcp](https://www.popmcp.com/blog/best-mcp-servers/)) | Vendor-maintained, OAuth, no glue code |
| First-party MCP servers | Thin, typed, read-mostly servers for games, game servers, analytics, KB, control plane and internal databases | Generic SQL tool (rejected outside analytics) | YesFig-owned | — | Narrow tools are safer and easier to policy-check |
| Long-tail integrations | Arcade (about $25/month plus $0.01 per call) or Composio | Nango (self-host is Enterprise-only), Pipedream Connect | Arcade SDK MIT and Nango core ELv2 per notes, both unverified | Composio's 2026 pricing change is reported inconsistently ([Scalekit](https://www.scalekit.com/blog/composio-pricing-change)) | Only for apps with no decent vendor MCP |
| Insurance CRM/AMS | Whichever is the system of record (week-one decision) | Applied Epic (most mature REST API via agency-owned Dev Center app), HawkSoft (partner-only), EZLynx (API status conflicts), AgencyBloc (advertises API, publishes no docs) | Vendor terms | [independentagencyautomation](https://independentagencyautomation.com/systems/); [AgencyBloc integrations](https://www.agencybloc.com/agency-management-system/integrations/) | Budget partner-program time; browser automation fallback with vault-brokered sessions |
| Policy decision point | Cerbos | OPA (CNCF graduated), Cedar (formally verifiable), Oso | Apache-2.0 (per notes, not re-verified) | Policy-as-YAML, has MCP integration ([WorkOS](https://workos.com/blog/best-authorization-platforms-ai-agent-permissions-2026)) | Per-call decisions by agent identity, tool, data class and amount; policies live in git |
| Document ACLs | OpenFGA (where RLS is not enough) | Postgres RLS alone | Apache-2.0 (per notes) | CNCF incubating, Zanzibar-style relationships | Hierarchical document permissions |
| Secrets | GCP Secret Manager | OpenBao (MPL-2.0), Infisical (MIT core with `ee` dirs) | Managed | — | Already on GCP; Vault moved to BSL 1.1 in August 2023, so avoid it |
| Code sandboxes | Cloud Run jobs (trusted scripts); E2B Firecracker microVMs (agent-written code) | Modal (proprietary, gVisor), Daytona (AGPL-3.0, containers by default) | E2B SDK Apache-2.0 | E2B about $0.05 per vCPU-hour ([beri.net sandbox pricing](https://www.beri.net/article/e2b-vs-modal-vs-daytona-agent-sandbox-pricing-isolation-2026)) | VM-grade isolation, egress allowlists, no ambient credentials |
| Lead consent certification | TrustedForm or Jornaya (if YesFig buys leads) | — | Vendor terms | Listed in the report's accounts | Consent ledger evidence |
| SMS registration | 10DLC through The Campaign Registry | — | — | Required for any SMS | Carrier compliance |
| Licensing verification | A licensing-verification feed (NIPR sync per the compliance notes) | Manual checks | Vendor terms | — | T3 approvals check the approver's license automatically |

### 2.4 Data, knowledge and memory

| Component | Chosen option | Alternatives considered | License | Maturity notes | Why chosen |
|---|---|---|---|---|---|
| Database | Cloud SQL for PostgreSQL | Supabase (SOC 2 from the $599/month Team plan; HIPAA paid add-on), AlloyDB (not priced) | PostgreSQL License | About $200/month for 4 vCPU / 16 GiB single-zone, about $400 with HA ([Cloud SQL pricing](https://cloud.google.com/sql/pricing)) | Keeps regulated data inside GCP IAM and VPC |
| Vector search | pgvector + Postgres full-text, fused by RRF | Qdrant (Apache-2.0), Milvus, LanceDB, Weaviate (split licensing) | PostgreSQL License | Adequate below roughly 10M chunks (notes) | One datastore for embeddings, ACLs and audit; RLS enforces access |
| Rerankers (optional) | To be evaluated | Cohere Rerank, Voyage (hosted), bge-reranker-v2 (open weights) | Mixed; not verified | Not benchmarked in the research | Add only if retrieval evals need it |
| Embeddings | To be chosen in Phase 2 | OpenAI text-embedding-3-small ($0.02/MTok), Gemini embeddings ($0.15-$0.20/MTok) | Commercial API | Cost is negligible (10M tokens for about $0.20) | For C3/C4 data use a BAA-covered provider (proposed: Vertex AI) |
| Document parsing | Docling | LlamaParse, Reducto, Unstructured (paid fallback at roughly $4 per 1,000 pages) | MIT (optional VLM presets may load third-party weights with their own licenses) | No form or handwriting support | Cheap first pass; insurance forms need the paid fallback |
| Web ingestion | Firecrawl (if needed) | — | AGPL-3.0 per notes (unverified) | Paid cloud plans reported inconsistently | Review the license before self-hosting |
| Shared semantic memory | Mem0 OSS on pgvector | Graphiti (time-aware facts), Letta, Zep Cloud (proprietary), Cognee, LangMem (MIT) | Apache-2.0 | Benchmarks are vendor-contested | Self-hosted, ACL'd, in YesFig's own Postgres |
| Per-agent memory | Claude memory tool (client-side storage YesFig owns) | File-based notes | Anthropic API feature | Memory tool plus context editing improved an internal eval by 39% ([Claude memory tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/memory-tool)) | YesFig controls storage; HIPAA-eligible (context editing is not, per notes) |
| Procedural memory | Git-versioned SOP and skill files | — | YesFig-owned | — | Changes only through reviewed pull requests |
| Cache and counters | Memorystore (Redis) | — | Managed | About $100-$180/month for 5 GiB (notes) | Kill-switch flags, rate limits, budget counters |

### 2.5 Observability and evaluation

| Component | Chosen option | Alternatives considered | License | Maturity notes | Why chosen |
|---|---|---|---|---|---|
| LLM tracing and cost | Langfuse (Cloud Pro or self-hosted) | LangSmith, Helicone, Arize Phoenix (not verified) | MIT except `ee/` directories ([Langfuse license](https://raw.githubusercontent.com/langfuse/langfuse/main/LICENSE)) | [langfuse](https://github.com/langfuse/langfuse) 38,520 stars, v4.98.0 2026-12-11; copyright now shows ClickHouse, Inc. (ownership change not confirmed). Pro about $263/month at 30 agents to about $411 at 100 ([Langfuse pricing](https://langfuse.com/pricing)) | Per-agent cost, latency and traces; self-host keeps regulated traces in GCP |
| Logs and metrics | Cloud Logging ($0.50/GiB) + Cloud Monitoring | Grafana Cloud (Pro from $19/month plus usage) | Managed | — | Native |
| Evals | YesFig golden sets (30-100 tasks per role), run in CI and staging | promptfoo or DeepEval-style suites (licenses not verified) | — | Public benchmarks are contaminated or saturated ([Decode the Future](https://decodethefuture.org/en/ai-agent-benchmarks-2026/)) | Routing and go/no-go decisions come from YesFig's own data |

### 2.6 Game test lab

Licenses here are "mostly Apache/MIT" per the report; confirm each package before use. Details in [05-game-testing-platform.md](05-game-testing-platform.md).

| Component | Chosen option | Alternatives | License | Notes |
|---|---|---|---|---|
| Cluster | GKE Autopilot | Cloud Run (not for fleets) | Managed | About $0.054/hour per 1 vCPU / 2 GiB pod; $0.10 per cluster-hour |
| Game servers | Agones | Plain Kubernetes Jobs | Verify | Pre-warm fleets; the Kubernetes control plane limits fleet size |
| Web game driver | Playwright + headless Chromium with SwiftShader | — | Verify | Sample pixels to catch blank canvases |
| Godot tests | GdUnit4 v7 (headless by default); `xvfb` for end-to-end | GUT (Godot 4 headless status unverified) | Verify | [gdUnit4-action](https://github.com/godot-gdunit-labs/gdUnit4-action) |
| Godot RL bridge pattern | Godot RL Agents (reference for the AgentBridge design) | — | Verify | [godot_rl_agents](https://github.com/edbeeching/godot_rl_agents) |
| Mobile flows | Maestro (agents can write YAML flows) | Detox (gray-box for React Native), Appium | Verify | — |
| Android emulators | google/android-emulator-container-scripts on KVM-capable Linux hosts | budtmo/docker-android, Firebase Test Lab ($1/hour virtual, $5/hour physical) | Verify | GCE supports nested virtualization by default |
| iOS | Small macOS pool: EC2 Mac (about $0.88-$1.23/hour, 24-hour minimum) or office Macs | — | Apple licensing | Smoke tests only |
| RL training (optional) | Sample Factory or similar, with a contract RL specialist | — | Verify | About 130,000 environment frames per second on one machine |

---

## 3. Licenses to avoid, and caveats

| Project | Issue | Position |
|---|---|---|
| AutoGPT Platform (`autogpt_platform/`) | Polyform Shield (not OSI-approved; bars competing use) | Avoid unless counsel signs off |
| Dify | Modified Apache-2.0: no multi-tenant use without authorization; console logo and copyright may not be removed | Avoid as a foundation |
| Inngest | SSPL v1 with Apache-2.0 future license | Avoid; counsel review if ever needed |
| Restate | BSL 1.1 | Avoid; counsel review if ever needed |
| n8n | Sustainable Use License: internal business use only; `.ee.` files need Enterprise | Usable internally for glue (for example report delivery), never as the agent core |
| Flowise | Archived in August 2026 ([Flowise sunset](https://flowiseai.com/sunset)) | Do not start on it |
| Open WebUI | Custom license with branding conditions | Do not rebrand or derive |
| LobeHub | Community license requires a commercial license for derivative works | Do not derive |
| Langfuse, Mastra, Activepieces | MIT or Apache core, but `ee/` directories are under separate commercial licenses | Use only the OSS core unless licensed |
| LiteLLM | Per-model-per-key budgets, temporary budget increases and rate-limit tiers need Enterprise | Budget for Enterprise or enforce per-model limits in the control plane |
| LangGraph Agent Server | Self-hosted Agent Server needs an Enterprise license key | Run graphs inside YesFig's own service |
| HashiCorp Vault | BSL 1.1 since August 2023 | Use Secret Manager or OpenBao |
| Daytona | AGPL-3.0 | Matters only if self-hosted and modified as a network service |
| Firecrawl | AGPL-3.0 (per notes, unverified) | Review before self-hosting |
| Helicone | License reported as Apache-2.0 in the README and GPLv3 by one comparison | Check the LICENSE file before adopting |
| Claude Agent SDK (TypeScript) | No LICENSE file; governed by Anthropic commercial terms (verify) | Fine as a client under Anthropic terms; not a foundation |
| Weaviate | Core BSD-3-Clause, some features key-gated under a separate license | Not chosen |
| OWL (CAMEL) | No license detected | Do not use |
| Stale or archived | AutoGen (archived, maintenance mode, superseded by Microsoft Agent Framework), SuperAGI (abandoned), MetaGPT (no release since 2024), LangChain agent-chat-ui (archived); Letta and smolagents releases slowed in May 2026 | Do not build on them |
| Paperclip | MIT, but date-versioned releases, telemetry on by default | Disable telemetry in any spike; pin versions |

---

## 4. What YesFig builds versus reuses

| Build (YesFig-owned core) | Reuse (open source or managed) |
|---|---|
| Control-plane schema and FastAPI service: agents, departments, tickets with atomic checkout, routines, budgets, cost ledger | Next.js, FastAPI, Postgres, pgvector |
| Approval engine and inbox: T0-T4, producer-license checks, two-person rule, SLA escalation | Temporal for durable waits; CopilotKit/assistant-ui for cards |
| Append-only, hash-chained audit log and the consent ledger with retention | Cloud SQL, locked GCS or Cloud Logging buckets |
| MCP gateway: allowlists, code gates (consent, DNC, calling hours, call caps, license, age), token brokering, call log | Cerbos, Secret Manager, vendor MCP servers |
| First-party MCP servers for games, game servers, analytics, KB and control plane | MCP SDKs |
| Agent specs (prompts, tools, budgets, tiers) for 30 roles, golden sets and eval harness | Pydantic AI or LangGraph, Langfuse |
| Pre-call budget check and kill switches | LiteLLM, Memorystore, GCP budget alerts |
| Daily report workflow and dashboard views | Temporal schedules, Slack and Brevo MCP servers |
| Memory validator and promotion workflow | Mem0 OSS, Claude memory tool |
| Agent bridges inside each game, bot clients, persona model, QA-lead pipeline | Playwright, GdUnit4, Maestro, Agones, GKE Autopilot, emulator containers |
| Agent templates and self-service onboarding (Phase 4) | — |

---

## 5. The Paperclip position

**What Paperclip is.** MIT-licensed TypeScript (Node.js and React) on Postgres with about 121k GitHub stars, latest release v2026.1207.0 on 2026-12-08 ([Paperclip](https://github.com/paperclipai/paperclip)). It models an org chart, tickets with atomic checkout, heartbeats and cron "routines", company/agent/project budgets with hard stops, approvals and an audit log, and has an HTTP adapter that would let YesFig's Python agents plug in. It is the closest existing open-source match to the brief.

**Why it is not the foundation.**

1. Its own roadmap lists memory/knowledge as **partial**, agent chat as **experimental**, and bring-your-own ticketing as **not started**.
2. Budget enforcement relies on recorded spend, so in-flight work can overshoot.
3. It ships date-versioned releases with telemetry on by default, and it is only about nine months old.
4. No production case study at 30-100 agents exists.
5. YesFig's hardest requirements (consent ledger, licensed-producer approvals, HIPAA data separation, 10-year retention) are exactly the parts Paperclip lacks.

The steelman for adopting it is speed: it could save six to eight weeks of control-plane work.

**What YesFig does instead.** Borrow Paperclip's data model as a design reference, run a one-to-two-week spike to confirm the patterns, and own the control plane. The fallback, if the spike surprises us, is self-hosted Paperclip behind its HTTP adapter with agent logic kept outside it (so a later switch is possible).

**Spike plan (proposed, within Phase 0):**

| Day | Activity | Output |
|---|---|---|
| 1-2 | Self-host Paperclip in a dev project with telemetry disabled and versions pinned | Running instance |
| 3-5 | Connect one Python agent (Pydantic AI or LangGraph) through the HTTP adapter; run a routine, checkout, approval and budget stop | Notes on adapter behavior and overshoot |
| 6-7 | Map Paperclip's schema to YesFig's needs: consent ledger, producer licenses, data classes, HIPAA split, retention | Gap list |
| 8-10 | Write the decision memo: build (default) or adopt behind the adapter | Week-one leadership decision |

**How this respects "do not copy".** Org charts, tickets with atomic checkout, routines and budgets are general architecture patterns, not a product's expression. YesFig writes its own schema and code from its own requirements and uses every third-party component under its open-source license rather than reproducing a commercial product. Proposed guardrails for the team:

- Do not paste Paperclip source code into YesFig repositories. If any MIT-licensed code is ever reused, keep the copyright and license notice as MIT requires and record it in a `THIRD_PARTY_NOTICES` file.
- Design YesFig tables from the requirements in [02-architecture.md](02-architecture.md), not by transcribing Paperclip's migrations.
- Do not reuse Paperclip's name, branding or UI design.
- Keep the spike in a throwaway project, not in the YesFig codebase.
