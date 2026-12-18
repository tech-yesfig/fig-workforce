# Open-source multi-agent orchestration frameworks and "AI company" platforms (as of 2026-12-12)

Method note: GitHub stars, SPDX license, last push and latest release were pulled live from the GitHub REST API (`gh api repos/<owner>/<repo>` and `/releases/latest`) on 2026-12-12. Non-standard licenses were checked by reading the repo's LICENSE file. Feature/capability claims marked "(docs, not re-fetched)" come from the vendor's official docs URL and prior knowledge (mid-2026); they were not re-read in this session and should be spot-checked before a final decision.

## 1. Agent runtime / orchestration frameworks: license, maturity, capabilities

### Takeaway
Every major runtime is permissively licensed (MIT/Apache-2.0) and shipping releases weekly, except Mastra (Apache-2.0 core with `ee/` enterprise directories) and the Claude Agent SDK TypeScript package (no OSS license file). LangGraph remains the most complete on durable execution + checkpointing + human-in-the-loop interrupts; Microsoft Agent Framework (MAF) has matched it on paper since its April 2026 GA; Mastra is the strongest TypeScript-native option. AutoGen is archived and in maintenance mode. Letta and smolagents have slowed (last releases May 2026).

### Cited Findings

Maturity table (GitHub API, 2026-12-12):

| Framework | Repo | Lang | License (LICENSE file) | Stars | Latest release |
|---|---|---|---|---|---|
| LangGraph (Py) | [langchain-ai/langgraph](https://github.com/langchain-ai/langgraph) | Python | MIT | 46,217 | 1.3.3, 2026-12-12 |
| LangGraph.js | [langchain-ai/langgraphjs](https://github.com/langchain-ai/langgraphjs) | TS | MIT | 3,461 | langgraph-cli 1.10.1, 2026-12-12 |
| CrewAI | [crewAIInc/crewAI](https://github.com/crewAIInc/crewAI) | Python | MIT | 61,774 | 1.15.52, 2026-12-11 |
| Microsoft Agent Framework | [microsoft/agent-framework](https://github.com/microsoft/agent-framework) | Python/.NET | MIT | 300 (anomaly: 2,687 forks; star count looks reset, treat as unreliable) | python-1.27.0, 2026-12-08 |
| AutoGen | [microsoft/autogen](https://github.com/microsoft/autogen) | Python | API reports CC-BY-4.0 (docs license; code historically MIT) | 61,987 | **archived**; last release v0.7.5, 2025-09-30 |
| Semantic Kernel | [microsoft/semantic-kernel](https://github.com/microsoft/semantic-kernel) | C#/Py | MIT | 28,873 | python-1.48.0, 2026-12-08 |
| OpenAI Agents SDK (Py) | [openai/openai-agents-python](https://github.com/openai/openai-agents-python) | Python | MIT | 31,163 | v0.27.0, 2026-12-09 (still 0.x) |
| OpenAI Agents SDK (JS) | [openai/openai-agents-js](https://github.com/openai/openai-agents-js) | TS | MIT | 4,087 | 0.23.2, 2026-12-09 |
| Claude Agent SDK (Py) | [anthropics/claude-agent-sdk-python](https://github.com/anthropics/claude-agent-sdk-python) | Python | MIT | 8,777 | v0.2.192, 2026-12-11 |
| Claude Agent SDK (TS) | [anthropics/claude-agent-sdk-typescript](https://github.com/anthropics/claude-agent-sdk-typescript) | TS | **No LICENSE file** (API returns none; package governed by Anthropic commercial terms — verify) | 1,936 | v0.3.346, 2026-12-11 |
| Google ADK (Py) | [google/adk-python](https://github.com/google/adk-python) | Python | Apache-2.0 | 22,627 | v2.16.1, 2026-12-09 |
| Google ADK (JS) | [google/adk-js](https://github.com/google/adk-js) | TS | Apache-2.0 | 1,527 | integrations-v2.6.0, 2026-12-10 |
| Mastra | [mastra-ai/mastra](https://github.com/mastra-ai/mastra) | TS | Mixed: OSS core; anything under `ee/` dirs (e.g. `@mastra/core/auth/ee`, `agent-builder/ee`, `editor/ee`) under separate [ee/LICENSE](https://github.com/mastra-ai/mastra/blob/main/LICENSE.md) | 30,156 | @mastra/core 1.89.0, 2026-12-10 |
| Pydantic AI | [pydantic/pydantic-ai](https://github.com/pydantic/pydantic-ai) | Python | MIT | 21,660 | v2.81.0, 2026-12-11 |
| Agno | [agno-agi/agno](https://github.com/agno-agi/agno) | Python | Apache-2.0 | 43,471 | v3.3.3, 2026-12-11 |
| Letta | [letta-ai/letta](https://github.com/letta-ai/letta) | Python | Apache-2.0 | 25,721 | 0.16.8, 2026-05-14 (last push 2026-10-18 — slowing; possibly stale) |
| smolagents | [huggingface/smolagents](https://github.com/huggingface/smolagents) | Python | Apache-2.0 | 30,784 | v1.26.0, 2026-05-29 (release cadence slowed) |
| DSPy | [stanfordnlp/dspy](https://github.com/stanfordnlp/dspy) | Python | MIT | 39,495 | 3.5.0, 2026-11-10 |

- Microsoft Agent Framework 1.0 reached GA on 2026-04-03 for .NET and Python, as the successor that merges Semantic Kernel and AutoGen — [Microsoft devblog](https://devblogs.microsoft.com/agent-framework/microsoft-agent-framework-version-1-0/); [Visual Studio Magazine](https://visualstudiomagazine.com/articles/2026/04/06/microsoft-ships-production-ready-agent-framework-1-0-for-net-and-python.aspx)
- AutoGen is in maintenance mode: bug fixes and security patches only, no new features; Semantic Kernel gets critical fixes while most new features go to MAF — [Microsoft devblog](https://devblogs.microsoft.com/agent-framework/microsoft-agent-framework-version-1-0/); [migration guide, 2026-02-19](https://devblogs.microsoft.com/agent-framework/migrate-your-semantic-kernel-and-autogen-projects-to-microsoft-agent-framework-release-candidate/). GitHub API shows `microsoft/autogen` archived — [repo](https://github.com/microsoft/autogen)
- A separate Go port exists: [microsoft/agent-framework-go](https://github.com/microsoft/agent-framework-go) (721 stars, GitHub API).
- LangGraph library is MIT; running the **LangGraph/Agent Server self-hosted** (standalone with your own Postgres + Redis, or full self-hosted platform with control plane) requires a LangSmith license key delivered with an **Enterprise plan** (custom pricing) — [LangSmith self-hosted docs](https://docs.langchain.com/langsmith/deploy-to-self-hosted-overview.md); [LangChain pricing](https://www.langchain.com/pricing). Older third-party guides describing a free self-hosted tier (100k nodes/mo) predate the current structure — [ZenML (2025, stale)](https://www.zenml.io/blog/langgraph-pricing)
- Third-party star rankings conflict widely (e.g. OpenAI Agents SDK reported as 42k in one list vs 28k in another); use the GitHub API numbers above — [Speakeasy comparison](https://www.speakeasy.com/blog/ai-agent-framework-comparison); [Firecrawl](https://www.firecrawl.dev/blog/best-open-source-agent-frameworks)

Capability matrix (docs, not re-fetched in this session — verify):

| Framework | Durable execution / resume | HITL interrupt | Multi-agent handoff/delegation | Streaming | Checkpointing / persistence |
|---|---|---|---|---|---|
| LangGraph | Yes, built-in durable execution modes ([docs](https://docs.langchain.com/oss/python/langgraph/durable-execution)) | Yes, `interrupt()` + `Command(resume=…)` ([docs](https://docs.langchain.com/oss/python/langgraph/interrupts)) | Supervisor/swarm/handoff patterns, subgraphs ([docs](https://docs.langchain.com/oss/python/langchain/multi-agent)) | Yes (tokens, updates, custom) | Postgres/SQLite checkpointers ([docs](https://docs.langchain.com/oss/python/langgraph/persistence)) |
| MAF | Workflows with checkpointing & resume ([docs](https://learn.microsoft.com/agent-framework/)) | Yes, request/response HITL in workflows | Sequential, concurrent, group chat, handoff, Magentic orchestrations | Yes | Yes (checkpoint storage) |
| CrewAI | Flows with `@persist` state; no full durable engine ([docs](https://docs.crewai.com/)) | `human_input` on tasks; Flow HITL | Hierarchical process with manager agent, delegation | Yes | Flow state persistence (SQLite default) |
| OpenAI Agents SDK | No native durable runtime; integrations with Temporal/DBOS exist ([docs](https://openai.github.io/openai-agents-python/)) | Tool approval / human-in-the-loop ([docs](https://openai.github.io/openai-agents-python/human_in_the_loop/)) | First-class handoffs + agents-as-tools | Yes | Sessions (SQLite/Redis etc.) |
| Claude Agent SDK | Session resume/fork; no workflow engine ([docs](https://docs.claude.com/en/api/agent-sdk/overview)) | Permission modes + `canUseTool` callbacks, hooks | Subagents | Yes | Session transcripts |
| Google ADK | Session/state services (DB, Vertex); resumability added in 2.x ([docs](https://google.github.io/adk-docs/)) | Tool confirmation / long-running tools | Sequential/Parallel/Loop agents, sub-agents, A2A native | Yes (incl. bidi audio) | DatabaseSessionService |
| Mastra (TS) | Workflows with suspend/resume, snapshots in storage ([docs](https://mastra.ai/docs)) | `suspend()` / `resume()` | Agent networks, agents-as-tools | Yes | Postgres/LibSQL storage; built-in memory |
| Pydantic AI | Durable execution via Temporal, DBOS, Prefect integrations ([docs](https://ai.pydantic.dev/durable_execution/overview/)) | Deferred tools / tool approval | Agent delegation, graph (pydantic-graph) | Yes | Graph state persistence |
| Agno | AgentOS runtime; no durable workflow engine ([docs](https://docs.agno.com/)) | User-confirmation tools | Teams (route/coordinate/collaborate) | Yes | DB-backed sessions & memory |
| Letta | Stateful agent server (persistent agents) | Tool approval | Multi-agent via shared memory blocks / messaging | Yes | Core strength: persistent memory in Postgres |
| smolagents | No | Minimal | Managed agents | Yes | No |
| DSPy | No (prompt/program optimizer, not an orchestrator) | No | No | Limited | No |

### Inferences
- For a Python + Postgres team, LangGraph OSS (MIT) gives the most mature durable/HITL primitives, but avoid depending on the paid Agent Server: self-host the graphs inside your own FastAPI service with the Postgres checkpointer.
- Pydantic AI + DBOS (both MIT, both Postgres-backed) is a lighter-weight alternative that fits a FastAPI/uv stack and avoids LangChain coupling.
- Mastra fits the Next.js side, but its `ee/` licensing needs legal review if auth/editor features are used.
- Claude Agent SDK and OpenAI Agents SDK are good *agent loop* engines but not orchestration control planes; they need a durable layer underneath.
- Avoid AutoGen (archived), SuperAGI, Letta/smolagents for new foundations given slowing releases.

### Gaps
- MAF star count (300) is anomalous vs 2,687 forks; real adoption is unclear.
- Capability matrix was not re-verified against Dec 2026 docs; release notes since mid-2026 may have added features (e.g. CrewAI durable flows, Agno workflows).
- No primary pricing for LangSmith Enterprise / Agent Server found.

## 2. "AI company / org-chart" open-source projects

### Takeaway
Paperclip (MIT, TypeScript, Postgres, ~121k stars, release 2026-12-08) is the only actively maintained open-source project that directly models an org chart, per-agent budgets, heartbeats, ticketing, approvals and audit log — almost exactly the YesFig requirement set. MetaGPT and ChatDev are research-grade software-dev simulations, not operations platforms. AutoGPT Platform is source-available (Polyform Shield). OpenClaw (MIT, ~396k stars) is a per-agent "employee" runtime that Paperclip orchestrates, not an org control plane.

### Cited Findings

| Project | Repo | Lang | License | Stars | Latest release / activity |
|---|---|---|---|---|---|
| Paperclip | [paperclipai/paperclip](https://github.com/paperclipai/paperclip) | TS (Node.js + React) | MIT | 121,228 | v2026.1207.0, 2026-12-08 |
| OpenClaw | [openclaw/openclaw](https://github.com/openclaw/openclaw) | TS | MIT | 396,036 | v2026.12.10, 2026-12-12 |
| OpenHands | [OpenHands/OpenHands](https://github.com/OpenHands/OpenHands) (moved from All-Hands-AI) | Py/TS | MIT | 95,401 | v1.53.0, 2026-12-11 |
| AutoGPT | [Significant-Gravitas/AutoGPT](https://github.com/Significant-Gravitas/AutoGPT) | Python | **`autogpt_platform/` = Polyform Shield**; rest MIT ([LICENSE](https://github.com/Significant-Gravitas/AutoGPT/blob/master/LICENSE)) | 188,470 | platform beta v0.12.3, 2026-12-09 |
| MetaGPT | [FoundationAgents/MetaGPT](https://github.com/FoundationAgents/MetaGPT) | Python | MIT | 71,628 | last release v0.8.1, 2024-04-22; last push 2026-01-21 (**stale**) |
| ChatDev | [OpenBMB/ChatDev](https://github.com/OpenBMB/ChatDev) | Python | Apache-2.0 | 34,963 | v2.2.0, 2026-03-23 |
| CAMEL | [camel-ai/camel](https://github.com/camel-ai/camel) | Python | Apache-2.0 | 18,109 | v0.2.90, 2026-03-22 (pushes continue) |
| OWL | [camel-ai/owl](https://github.com/camel-ai/owl) | Python | **No LICENSE detected by API** | 20,202 | no releases |
| Agent Zero | [agent0ai/agent-zero](https://github.com/agent0ai/agent-zero) | Python | MIT ([LICENSE](https://github.com/agent0ai/agent-zero/blob/main/LICENSE)) | 20,104 | v2.16, 2026-11-17 |
| SuperAGI | [TransformerOptimus/SuperAGI](https://github.com/TransformerOptimus/SuperAGI) | Python | MIT | 17,767 | v0.0.14, 2024-01-16; last push 2025-01 (**abandoned**) |

Paperclip details (from README) — [GitHub README](https://github.com/paperclipai/paperclip):
- Tagline: "If OpenClaw is an _employee_, Paperclip is the _company_." Copyright Paperclip Labs, Inc.
- Stack: Node.js server + React UI; embedded Postgres locally, external Postgres for production; local or S3-compatible file storage; Docker image; Node 24.11+, pnpm 9.15+; optional Rust "Paperclip Runner".
- Org chart with roles/reporting lines; delegation up and down the chart.
- Issues tied to projects and goals, atomic checkout (single assignee + execution lock), comments, blocker dependencies, documents, attachments.
- Heartbeats: agents wake on assigned work, follow-ups or timers; "Routines" run recurring work on cron, webhook or API triggers (fits daily reports).
- Budgets at company/agent/project level with warning thresholds and hard stops; enforcement relies on recorded spend, so in-flight work can overshoot.
- Approval stages, hire approvals, pause/reassign/stop; durable audit log of mutations, cost events and approvals.
- Multi-company in one deployment; skills + Skill Studio; secrets manager; connected apps incl. custom MCP servers; company export/import.
- Adapters: Claude Code, Codex, OpenClaw, Cursor, Gemini CLI, OpenCode, Pi, Hermes, Grok Build, Kimi Code, custom process, HTTP/webhook, adapter plugins.
- Roadmap status: Agent Chat and chat/email connectors **experimental**; Memory/Knowledge **partial**; cloud deployments partial; Work Queues, self-organization, BYO ticketing (Jira/Linear/Asana) **not started**. Anonymous telemetry on by default (can disable).
- Launched ~March 2026 by pseudonymous dev "@dotta" per one secondary source; another says Paperclip Labs, Inc. maintains it — [vibesparking](https://www.vibesparking.com/en/blog/ai/agent-orchestration/2026-03-05-paperclip-open-source-orchestration-zero-human-companies/); [Contabo](https://contabo.com/blog/what-is-paperclip-ai/)

### Inferences
- Paperclip is the closest existing open-source match to "30 specialized agents with org chart, budgets, approvals, daily routines". YesFig can fork/self-host under MIT for internal use, then build the gaps (knowledge base/memory, chat UX, GCP deployment, SSO).
- Paperclip's model is "agents = external CLI coding/agent runtimes woken by heartbeat". Business-function agents (insurance, finance) would run through HTTP adapters pointed at YesFig's own Python agent service.
- Polyform Shield on AutoGPT Platform bars use that competes with AutoGPT; internal use is likely fine, but the license is not OSI-approved, so legal review is needed.
- 121k stars in ~9 months signals hype; maturity of APIs (date-based versioning, frequent releases) means breaking changes are likely.

### Gaps
- No independent production case studies of Paperclip at 30–100 agents found.
- OWL license not determinable from GitHub API.
- No other 2025–2026 org-chart projects with comparable traction were found in this session's searches.

## 3. Workflow / durable-execution engines and low-code builders

### Takeaway
Temporal (MIT), Hatchet (MIT), DBOS (MIT, Postgres-only) and Trigger.dev (Apache-2.0) are permissive and suitable for internal use. Inngest is SSPL with Apache-2.0 future license; Restate is BSL 1.1 (internal use permitted, no public managed service). n8n's Sustainable Use License explicitly allows internal business use; Dify bars multi-tenant use and logo removal; Flowise was sunset and archived in August 2026.

### Cited Findings

| Engine | Repo | Lang | License (from LICENSE) | Stars | Latest release |
|---|---|---|---|---|---|
| Temporal | [temporalio/temporal](https://github.com/temporalio/temporal) | Go | MIT | 25,027 | v1.32.3, 2026-12-07 |
| Inngest | [inngest/inngest](https://github.com/inngest/inngest) | Go | **SSPL v1 + Apache-2.0 future license** ([LICENSE.md](https://github.com/inngest/inngest/blob/main/LICENSE.md)) | 6,123 | v1.53.0, 2026-11-12 |
| Restate | [restatedev/restate](https://github.com/restatedev/restate) | Rust | **BSL 1.1**; use grant excludes offering a "Public Restate Platform Service" ([LICENSE](https://github.com/restatedev/restate/blob/main/LICENSE)) | 4,817 | v1.8.1, 2026-10-21 |
| Hatchet | [hatchet-dev/hatchet](https://github.com/hatchet-dev/hatchet) | Go | MIT | 8,443 | v0.123.4, 2026-12-07 |
| Trigger.dev | [triggerdotdev/trigger.dev](https://github.com/triggerdotdev/trigger.dev) | TS | Apache-2.0 | 16,947 | v4.9.7, 2026-12-11 |
| DBOS (Py) | [dbos-inc/dbos-transact-py](https://github.com/dbos-inc/dbos-transact-py) | Python | MIT | 1,740 | 3.7.0, 2026-11-24 |
| DBOS (TS) | [dbos-inc/dbos-transact-ts](https://github.com/dbos-inc/dbos-transact-ts) | TS | MIT | 1,473 | v5.7, 2026-11-24 |

| Low-code builder | Repo | License (from LICENSE) | Stars | Latest release |
|---|---|---|---|---|
| n8n | [n8n-io/n8n](https://github.com/n8n-io/n8n) | Sustainable Use License: "use or modify the software only for your own internal business purposes or for non-commercial or personal use"; `.ee.` files need an Enterprise license ([LICENSE.md](https://github.com/n8n-io/n8n/blob/master/LICENSE.md)) | 213,904 | n8n@3.5.6, 2026-12-10 |
| Dify | [langgenius/dify](https://github.com/langgenius/dify) | Modified Apache-2.0: no multi-tenant environment without written authorization (tenant = workspace); may not remove/modify LOGO/copyright in console ([LICENSE](https://github.com/langgenius/dify/blob/main/LICENSE)) | 162,887 | 1.21.0, 2026-12-11 |
| Langflow | [langflow-ai/langflow](https://github.com/langflow-ai/langflow) | MIT | 157,236 | v1.14.0, 2026-12-08 |
| Flowise | [FlowiseAI/Flowise](https://github.com/FlowiseAI/Flowise) | Apache-2.0 except `packages/server/src/enterprise` | 55,613 | **archived**; last release 3.1.4, 2026-07-29 |
| Activepieces | [activepieces/activepieces](https://github.com/activepieces/activepieces) | MIT except `packages/ee/` and `server/api/src/app/ee` ([LICENSE](https://github.com/activepieces/activepieces/blob/main/LICENSE)) | 26,037 | 0.94.0-hotfix.1, 2026-12-01 |

- Flowise sunset: repo archived 2026-08-10 (secondary source says 08-13); core team presence ended 2026-08-31; Apache-2.0 code remains forkable — [Flowise sunset page](https://flowiseai.com/sunset); [ibl.ai (competitor, secondary)](https://ibl.ai/resources/comparisons/self-hosted-ai-vs-flowise)
- Anthropic's production multi-agent system relies on durable execution: agents "resume from where the agent was when errors occurred" plus retry logic and regular checkpoints, and rainbow deployments to avoid breaking running agents — [Anthropic Engineering, 2025-06-13](https://www.anthropic.com/engineering/multi-agent-research-system)

### Inferences
- For 30–100 long-running agents with cron jobs on GCP + Postgres: DBOS (library, runs inside FastAPI, state in existing Supabase/Postgres, no extra cluster) is lowest-ops; Temporal is the most battle-tested but needs a cluster (self-host or Temporal Cloud); Hatchet (Postgres-based, MIT) sits between.
- Trigger.dev suits the TypeScript side if jobs live in Next.js.
- Inngest SSPL and Restate BSL are fine for internal use but are not OSI-open; flag for legal.
- n8n is usable internally under SUL as a connector/integration layer (e.g. daily report delivery, SaaS triggers), not as the agent core. Dify is usable for a single-tenant internal deployment, but its UI branding must stay.
- Do not start on Flowise (archived).

### Gaps
- No primary-source benchmarks comparing these engines at 100-agent scale found.
- Inngest's "Apache 2.0 Future License" conversion timing not extracted.

## 4. Interoperability protocols (MCP, A2A, AG-UI, ACP)

### Takeaway
Adopt MCP for tool/data access (current spec revision 2026-07-28, governed by the Linux Foundation's Agentic AI Foundation). Use A2A v1.x only where agents cross process/vendor boundaries; it is now also under AAIF. AG-UI (MIT, CopilotKit-led) is the de facto agent-to-frontend streaming protocol. IBM's ACP merged into A2A in August 2025, so it is not a separate choice.

### Cited Findings
- Anthropic donated MCP to the Agentic AI Foundation (AAIF, a Linux Foundation directed fund) in Dec 2025; AAIF was co-founded by Anthropic, Block and OpenAI — [MCP blog, 2025-12-09](https://blog.modelcontextprotocol.io/posts/2025-12-09-mcp-joins-agentic-ai-foundation/)
- MCP spec repo latest release tag is `2026-07-28` (released 2026-07-28); repo licensing transitioning MIT to Apache-2.0 for new contributions — [GitHub releases](https://github.com/modelcontextprotocol/modelcontextprotocol) ; [LICENSE](https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/LICENSE)
- MCP defines opt-in extensions including "Tasks" for long-running async operations with polling/durable handles (secondary source; verify in spec) — [Zuplo](https://zuplo.com/blog/agent-protocol-stack-mcp-a2a-acp-2026)
- A2A: donated by Google to the Linux Foundation June 2025; v1.0 announced ~April 2026 with 150+ supporting organizations; joined AAIF alongside MCP, goose, AGENTS.md and agentgateway, announced mid-Aug 2026 (exact date conflicts: Aug 17 vs Aug 20) — [Forbes, 2026-08-19](https://www.forbes.com/sites/janakirammsv/2026/08/19/agent2agent-joins-the-agentic-ai-foundation-alongside-mcp/); [Wikipedia](https://en.wikipedia.org/wiki/Agent2Agent). Repo: [a2aproject/A2A](https://github.com/a2aproject/A2A) Apache-2.0, 26,936 stars, latest v1.0.1 2026-05-28 (GitHub API).
- AAIF reportedly grew to 247 member organizations (quoted LF release, secondary) — [blckalpaca](https://blckalpaca.at/en/knowledge-base/ai-agents/a2a-protocol-basics/linux-foundation-aaif-meaning)
- ACP (IBM/BeeAI) merged into A2A; ACP team announced 2025-08-25 it would wind down — [safeguard.sh](https://safeguard.sh/resources/blog/agent-communication-protocol-explained-rest-based-agent-messaging-and-its-merge-into-a2a); [IBM Research](https://research.ibm.com/projects/agent-communication-protocol)
- AG-UI: created by CopilotKit (May 2025), MIT; repo [ag-ui-protocol/ag-ui](https://github.com/ag-ui-protocol/ag-ui) 22,858 stars, release 2026-12-08 (GitHub API). No evidence found of AG-UI joining AAIF/LF — [CopilotKit](https://www.copilotkit.ai/learning/mcp-vs-a2a-vs-ag-ui)

### Inferences
- Inside one internal platform, inter-agent delegation is better modeled as tickets/tasks in your own DB (Paperclip-style) than as A2A RPC. A2A becomes useful for exposing agents across teams/vendors or integrating third-party agents. Google ADK has native A2A support, a GCP-aligned plus.
- MCP should be the single tool-access layer with per-agent server allowlists, which maps onto "act within approved permissions".
- AG-UI + CopilotKit (or assistant-ui) gives a streaming chat/HITL frontend that works with LangGraph, Mastra, Pydantic AI, ADK, MAF, CrewAI backends.

### Gaps
- No primary Linux Foundation press release located for A2A joining AAIF or the 247-member count.
- MCP Tasks extension details not verified against the official spec.

## 5. Dashboards / agent control-plane UIs to reuse

### Takeaway
For a Next.js team, the cleanest reusable building blocks are CopilotKit (MIT) and assistant-ui (MIT) for chat/HITL components, and Langfuse (MIT core, `ee/` excluded) for traces and cost. Full chat apps carry restrictions: Open WebUI has a custom license with branding conditions, LobeHub's community license requires a commercial license for derivative works. LibreChat is MIT. Paperclip's React UI already includes org chart, issue board and approvals. LangChain's agent-chat-ui is archived.

### Cited Findings

| UI | Repo | License | Stars | Latest |
|---|---|---|---|---|
| LibreChat | [danny-avila/LibreChat](https://github.com/danny-avila/LibreChat) (API now reports LibreChat-AI/LibreChat) | MIT | 48,123 | active (push 2026-12-12; no GitHub "latest release" object) |
| Open WebUI | [open-webui/open-webui](https://github.com/open-webui/open-webui) | "Open WebUI License" (BSD-style + extra conditions incl. branding) ([LICENSE](https://github.com/open-webui/open-webui/blob/main/LICENSE)) | 160,877 | v0.14.0, 2026-12-07 |
| LobeHub (LobeChat) | [lobehub/lobehub](https://github.com/lobehub/lobehub) | LobeHub Community License: Apache-2.0-based; commercial license required "to develop and distribute a derivative work" ([LICENSE](https://github.com/lobehub/lobehub/blob/canary/LICENSE)) | 86,613 | v2.3.9, 2026-12-10 |
| CopilotKit | [CopilotKit/CopilotKit](https://github.com/CopilotKit/CopilotKit) | MIT | 39,254 | v1.92.0, 2026-12-09 |
| assistant-ui | [assistant-ui/assistant-ui](https://github.com/assistant-ui/assistant-ui) | MIT | 13,623 | 2026-12-10 |
| Langfuse | [langfuse/langfuse](https://github.com/langfuse/langfuse) | MIT except `ee/` dirs; copyright now "ClickHouse, Inc." ([LICENSE](https://github.com/langfuse/langfuse/blob/main/LICENSE)) | 38,520 | v4.98.0, 2026-12-11 |
| LangChain agent-chat-ui | [langchain-ai/agent-chat-ui](https://github.com/langchain-ai/agent-chat-ui) | MIT | 3,247 | **archived** |

### Inferences
- Recommended UI assembly: Next.js app + CopilotKit/AG-UI or assistant-ui for "chat with any agent" + HITL approval cards; YesFig-built task board/approvals/org chart (or Paperclip's UI if adopting Paperclip); Langfuse self-hosted for tracing, per-agent cost dashboards and evals.
- Open WebUI / LobeHub are fine as internal chat front-ends, but customizing and rebranding them hits license conditions. They also do not model tasks, approvals or org charts.
- Langfuse copyright now shows ClickHouse, Inc., suggesting an acquisition; MIT core is unaffected, but watch the roadmap.

### Gaps
- Did not verify the exact Open WebUI branding clause text or user-count thresholds.
- Langfuse ownership change not confirmed via a primary announcement.

## 6. Production lessons and recommended patterns

### Takeaway
The evidence says multi-agent systems fail mostly from system design and verification gaps, not model weakness, and cost ~15x chat tokens. Use orchestrator-worker for parallel breadth tasks, single-threaded agents for tightly coupled work, durable execution with checkpoints, and explicit multi-level verification and human gates. Benchmarks show autonomous agents completing only a minority of real office tasks.

### Cited Findings
- Anthropic research system: orchestrator-worker (Opus 4 lead, Sonnet 4 subagents) beat single-agent Opus 4 by 90.2% on internal eval; agents use ~4x chat tokens, multi-agent ~15x; token usage explained 80% of BrowseComp variance; poorly suited to tasks needing shared context or many inter-agent dependencies (most coding); synchronous lead-waits-for-subagents is a bottleneck; needs durable resume, checkpoints, rainbow deploys; scale effort: 1 agent/3–10 tool calls for simple, 10+ subagents for complex — [Anthropic, 2025-06-13](https://www.anthropic.com/engineering/multi-agent-research-system)
- Cognition "Don't Build Multi-Agents": principles "share context" (full traces) and "actions carry implicit decisions"; Flappy Bird example where parallel subagents produce incompatible parts; recommends single-threaded linear agent plus a context-compression model for long tasks — [Cognition, 2025-06-12](https://cognition.com/blog/dont-build-multi-agents)
- MAST (NeurIPS 2025): 14 failure modes in 3 categories from 1,642 annotated traces across 7 frameworks (ChatDev, MetaGPT, HyperAgent, AppWorld, AG2, Magentic-One, OpenManus), κ=0.88. Top modes: step repetition 15.7%, reasoning-action mismatch 13.2%, unaware of termination 12.4%, disobey task spec 11.8%, incorrect verification 9.1%, no/incomplete verification 8.2%. Category sums ≈ system design 44%, inter-agent misalignment 32%, task verification 24%. Role-spec fixes gave +9.4% for ChatDev; adding a high-level objective check gave +15.6%; prompt/topology fixes are "inconsistent", so structural redesign and multi-level verification are recommended — [arXiv 2503.13657v3](https://arxiv.org/html/2503.13657v3); [NeurIPS poster](https://neurips.cc/virtual/2025/loc/san-diego/poster/121528)
- TheAgentCompany (simulated software company with realistic office tasks): best agent completed 30% of tasks autonomously at launch; with partial credit, Claude 34.4% vs Qwen 4.2% (2025 figures; **stale** — check live leaderboard) — [arXiv 2412.14161](https://arxiv.org/html/2412.14161v3); [CMU News](https://www.cs.cmu.edu/news/2025/agent-company)

### Inferences
- For YesFig: model the 30 agents as an org chart for *routing, permissions and budgets*, but keep most work single-agent per ticket with full ticket context (Cognition). Use orchestrator-worker fan-out only for research/report-style breadth tasks (Anthropic). This avoids MAST's top failure modes: repetition, termination and misalignment.
- Enforce termination (max turns/budget per ticket), verifier agents or checks before "done", and human approval for external side effects (MAST FC3 + TheAgentCompany results).
- Event-driven heartbeats plus a task queue (Paperclip pattern) beat free-form agent chat rooms (the ChatDev/MetaGPT style that dominated MAST failure traces).
- Budget ~15x chat token cost for multi-agent runs; per-agent hard caps are mandatory.

### Gaps
- No 2026 TheAgentCompany leaderboard numbers retrieved.
- No updated Cognition position (post-2025) found.

## 7. Recommendation: 1–2 foundation options

### Takeaway
**Option A (fastest, closest fit):** Self-host Paperclip (MIT, TS/Postgres) as the org-chart/ticketing/budget/approval control plane. Plug YesFig's own Python agent service (FastAPI + LangGraph OSS or Pydantic AI, durable via Postgres checkpointer/DBOS) in through Paperclip's HTTP adapter, with MCP for tools. **Option B (own the control plane):** Build a Next.js + Supabase control plane (CopilotKit/AG-UI or assistant-ui UI, Langfuse for traces/costs). Use LangGraph OSS (or Google ADK for GCP/A2A alignment) for agents and DBOS or Temporal for durable scheduled jobs. Borrow Paperclip's data model (org chart, issues with atomic checkout, heartbeats, budgets, approvals, audit log) as the design reference.

### Cited Findings
- Paperclip provides org chart, issues with atomic checkout, heartbeats/routines (cron), company/agent/project budgets with hard stops, approvals, audit log, multi-company, MCP connected apps, HTTP adapters; memory/knowledge partial and chat experimental — [Paperclip README](https://github.com/paperclipai/paperclip)
- LangGraph OSS is MIT; self-hosted Agent Server requires an Enterprise license key — [LangGraph repo](https://github.com/langchain-ai/langgraph); [LangSmith self-hosted docs](https://docs.langchain.com/langsmith/deploy-to-self-hosted-overview.md)
- DBOS Python/TS MIT, Postgres-backed; Temporal MIT — GitHub API, [dbos-transact-py](https://github.com/dbos-inc/dbos-transact-py), [temporal](https://github.com/temporalio/temporal)
- Durable resume and checkpoints are production requirements for long-running multi-agent systems — [Anthropic](https://www.anthropic.com/engineering/multi-agent-research-system)

### Inferences
What YesFig still builds in either option:
1. Shared knowledge base + persistent memory (pgvector in Supabase; per-department namespaces; Paperclip's is only partial).
2. Agent definitions for the 30 roles (prompts, tool allowlists, MCP server bindings, budgets), plus domain integrations (insurance systems, game analytics, finance/ERP, ad platforms).
3. Permission/approval policy engine mapped to real-world side effects (payments, outbound comms, prod deploys, policy/claim actions), with an immutable audit trail. Insurance needs compliance retention.
4. Daily report routines (cron to aggregate to Slack/email), cost dashboards and alerts (Langfuse + budget hard stops).
5. SSO/RBAC for human users, GCP deployment (Cloud Run + Cloud SQL/Supabase, Cloud Build), secrets via Secret Manager.
6. Evals/verification harness per agent (MAST: verification is the biggest controllable gap).

Risk notes: Paperclip is ~9 months old with date-versioned, fast-moving releases and telemetry on by default (disable it). Option A risks upstream churn, so pin versions and keep agent logic outside Paperclip behind the HTTP adapter so you can swap to Option B later. Avoid foundations with restrictive licenses (AutoGPT Platform Polyform Shield, Dify multi-tenant/logo clause, LobeHub derivative clause, Restate BSL, Inngest SSPL) unless legal signs off. Avoid stale or archived projects: AutoGen, Flowise, SuperAGI, MetaGPT releases, agent-chat-ui.

### Gaps
- No hands-on validation of Paperclip's HTTP adapter with a Python LangGraph service; a 1–2 week spike is recommended.
- Total cost of ownership (LLM spend at 30–100 agents) not estimated here.
