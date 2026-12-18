# Knowledge/Memory, Integrations, Permissions, HITL and Sandboxing for the YesFig AI Agent Workforce (as of 2026-12-12)

Method note: 15 web searches run on 2026-12-12. Most search hits were third-party roundups/blogs, not vendor pages; conflicts are flagged inline. Items marked **[prior knowledge, not re-verified this session]** come from the researcher's training knowledge (cutoff mid-2026) and point to the canonical primary URL; the report writer should treat them as likely-correct but stale-risk and re-check before publishing.

---

## 1. Knowledge base / RAG: vector store, hybrid search, rerankers, ingestion, document ACLs

### Takeaway
For a Supabase/Postgres shop at 30-100 agents, **pgvector (PostgreSQL License) + Postgres full-text (tsvector) fused via RRF, with Postgres Row-Level Security for per-department ACLs** is the lowest-ops pick; graduate to **Qdrant (Apache-2.0)** only if corpus/latency outgrows Postgres. Ingest with **Docling (MIT)** first and send failed pages to a paid parser (LlamaParse/Reducto); use **Firecrawl** for web content; add a reranker (Cohere/Voyage hosted, or bge-reranker self-hosted).

### Cited Findings
**Vector DB licenses and hybrid search**
- pgvector uses the permissive PostgreSQL License; hybrid search = Postgres full-text (tsvector) + vectors fused with a ~15-line RRF CTE you write yourself — [Cognee: best vector database 2026](https://www.cognee.ai/best-vector-database); [vdf.ai](https://vdf.ai/blog/best-vector-database-for-rag/)
- Qdrant, Milvus, LanceDB OSS are Apache-2.0; LanceDB Enterprise is commercial — [geekflare](https://geekflare.com/open-source/vector-database/); [xerj LanceDB alternatives](https://xerj.org/compare/lancedb-alternatives-2026)
- Weaviate core is BSD-3-Clause, but some features are key-gated under a separate "Weaviate License" (split licensing) — [Firecrawl: best vector databases](https://www.firecrawl.dev/blog/best-vector-databases); [nesyona](https://nesyona.com/articles/best-vector-databases-for-rag)
- Hybrid search: Weaviate built-in BM25 + hybrid with alpha weighting; Qdrant sparse vectors + server-side fusion via Query API; Milvus 2.5+ built-in Sparse-BM25 with sparse+dense fields in one collection; LanceDB full-text index + vectors with RRF reranker default — [Cognee](https://www.cognee.ai/best-vector-database); [chat2db](https://chat2db.ai/resources/blog/best-open-source-vector-databases-2026)
- One source recommends Qdrant "for most teams" (filtering, hybrid, quantization, access control free); Milvus for billion-scale; LanceDB for embedded/file-on-object-storage — [xerj Qdrant alternatives](https://xerj.org/compare/qdrant-alternatives-2026)
- Version numbers conflict across sources (Qdrant v1.20.2 vs v1.20.3; Milvus 3.0.2 vs 3.0.6) — treat as approximate — [xerj](https://xerj.org/compare/qdrant-alternatives-2026); [misar.blog](https://www.misar.blog/@synor/articles/best-open-source-vector-database)

**Document ingestion/parsing**
- Docling: IBM Research Zurich origin, LF AI & Data Foundation project, MIT license; optional VLM presets may load third-party weights with their own licenses; no forms/handwriting support — [beri.net parsing comparison](https://www.beri.net/article/llamaparse-vs-docling-vs-reducto-vs-unstructured-pdf-parsing-rag-2026); [Firecrawl: best PDF parsers](https://www.firecrawl.dev/blog/best-pdf-parsers)
- IBM managed Docling (watsonx) = $4 per 1,000 pages (June 2026) — [markaicode Docling pricing](https://markaicode.com/pricing/docling-pricing/)
- Unstructured: library Apache-2.0; hosted platform paid ($0.010/page Balanced, $0.015 Best per one source; another says $15 after 10k free pages — conflict) — [anyformat](https://anyformat.ai/blog/best-unstructured-io-alternatives); [particula](https://particula.tech/blog/document-parsing-rag-reducto-llamaparse-unstructured-docling)
- LlamaParse: closed managed service; credits/page: Fast 1, Cost-effective 3, Agentic 10, Agentic Plus 25; ~$3.75/1,000 pages on Pro per one source — [beri.net](https://www.beri.net/article/llamaparse-vs-docling-vs-reducto-vs-unstructured-pdf-parsing-rag-2026)
- Firecrawl: open source self-host + paid cloud ($99/mo for 100k credits per one source; Hobby $16/Standard $83 yearly per another — conflict); 1 credit/PDF page; better for web ingestion than local docs — [toolhalla](https://toolhalla.ai/compare/firecrawl-vs-docling); [aiusecases](https://aiusecases.dev/vs/firecrawl-vs-unstructured/). Firecrawl repo license is AGPL-3.0 **[prior knowledge, not re-verified]** — [github.com/firecrawl/firecrawl](https://github.com/firecrawl/firecrawl)
- Recommended pattern: run Docling first, pay only for failed pages; test Reducto/LlamaParse for complex tables — [beri.net](https://www.beri.net/article/llamaparse-vs-docling-vs-reducto-vs-unstructured-pdf-parsing-rag-2026)

**Rerankers** **[prior knowledge, not re-verified; search did not return reranker data]**
- Cohere Rerank (hosted API, proprietary) — [docs.cohere.com/docs/rerank](https://docs.cohere.com/docs/rerank)
- Voyage AI rerank models (hosted, proprietary; Voyage acquired by MongoDB in 2025) — [docs.voyageai.com/docs/reranker](https://docs.voyageai.com/docs/reranker)
- BAAI bge-reranker-v2 family (open weights, Apache-2.0/MIT on Hugging Face; self-host on GPU) — [huggingface.co/BAAI/bge-reranker-v2-m3](https://huggingface.co/BAAI/bge-reranker-v2-m3)

**Access control on retrieved documents**
- Supabase/Postgres Row-Level Security can filter vector search by policy at the SQL layer (RLS policies apply to `select ... order by embedding <=> ...` queries) **[prior knowledge, not re-verified]** — [Supabase RAG with permissions guide](https://supabase.com/docs/guides/ai/rag-with-permissions)
- OpenFGA addresses hierarchical relationship authz (org > workspace > resource), suited to doc-level ACLs — [sapl.io comparison](https://sapl.io/guides/comparison/)

### Inferences
- YesFig already runs Supabase; pgvector + RLS keeps embeddings, ACLs and audit in one DB and avoids a second datastore. Tag every chunk with `department`, `sensitivity` (PII/PHI/NPI), `source_system`, and enforce via RLS using the *calling agent's* role claims, never via prompt instructions.
- Insurance docs (policies, applications, carrier PDFs) will contain forms; Docling's weak form support means budget for a paid fallback parser.
- At <10M chunks, pgvector HNSW is generally adequate; Qdrant is the escape hatch, not the default.

### Gaps
- No primary-source benchmark of reranker quality/pricing gathered this session.
- Weaviate's exact list of key-gated features under the "Weaviate License" not verified against its repo.
- Firecrawl license (AGPL-3.0) stated from prior knowledge only.

---

## 2. Agent memory systems (Letta, Mem0, Zep/Graphiti, LangMem, Cognee, Anthropic memory tool, file-based)

### Takeaway
Licenses: Mem0, Letta, Graphiti and Cognee OSS are Apache-2.0; Zep Cloud is proprietary; LangMem is MIT. For YesFig, pair the **Anthropic memory tool / file-style memory (client-side, you own storage)** for per-agent procedural/working notes with a **shared, ACL'd semantic memory in Postgres (Mem0 OSS on pgvector, or Graphiti if temporal "what was true when" matters, e.g. policy/customer state changes)**. Treat shared memory as a write-guarded store (OWASP ASI06 Memory & Context Poisoning).

### Cited Findings
- Mem0: Apache-2.0, self-hostable library you call from your own runtime; extracts and reconciles facts — [Cognee: Mem0 vs Zep](https://www.cognee.ai/mem0-vs-zep); [alekseialeinikov](https://www.alekseialeinikov.com/en/blog/topics/ai/ai-agent-memory-mem0-vs-letta-vs-zep-vs-postgres)
- Letta (ex-MemGPT): Apache-2.0; agent edits its own tiered memory; Letta hosts the agent itself (agent runtime, not just a library); Letta Cloud free = 3 agents / 5 MiB, Pro $20/mo — [mcp.directory](https://mcp.directory/blog/mem0-vs-letta-vs-zep-vs-cognee-2026); [developersdigest](https://www.developersdigest.tech/blog/best-ai-agent-memory-providers-2026)
- Zep: temporal knowledge graph built on Graphiti (Apache-2.0); Zep Cloud proprietary; free 10,000 credits/month then Flex $125/mo; InfraNodus notes "Zep licence not published" (conflict on Zep CE status) — [InfraNodus](https://infranodus.com/docs/llm-memory-tools-comparison); [particula](https://particula.tech/blog/agent-memory-frameworks-tested-mem0-zep-letta-cognee-2026)
- Benchmarks are vendor-contested: Zep 63.8% LongMemEval vs Mem0 claiming 94.4% on its own benchmark; star counts inconsistent — [baeseokjae](https://baeseokjae.github.io/posts/best-ai-agent-memory-frameworks-2026/); [iotdigitaltwinplm](https://iotdigitaltwinplm.com/mem0-vs-letta-vs-zep-agent-memory-frameworks-comparison-2026/)
- Anthropic memory tool: client-side (you control storage via your own infra), beta; pairs with context editing; Anthropic internal eval: memory + context editing +39% vs baseline, context editing alone +29%; docs suggest server-side compaction + memory for long-running agents — [Claude Platform Docs: Memory tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/memory-tool); [Claude cookbook: context engineering](https://platform.claude.com/cookbook/tool-use-context-engineering-context-engineering-tools)
- Cognee: open-source graph+vector memory, Apache-2.0 **[prior knowledge, not re-verified]** — [github.com/topoteretes/cognee](https://github.com/topoteretes/cognee)
- LangMem (LangChain): MIT; supports semantic, episodic, procedural memory (procedural = prompt/instruction updates) **[prior knowledge, not re-verified]** — [github.com/langchain-ai/langmem](https://github.com/langchain-ai/langmem)
- OWASP ASI06 "Memory and Context Poisoning": corrupted memory/retrieval stores skew later behavior — [Giskard: OWASP Agentic Top 10](https://www.giskard.ai/knowledge/owasp-top-10-for-agentic-application-2026)

### Inferences
- Memory taxonomy for YesFig: **episodic** = run logs/transcripts (Postgres, append-only); **semantic** = facts about customers, products, carriers, game KPIs (Mem0/Graphiti over pgvector, ACL'd by department); **procedural** = SOPs/skills/prompt files (git-versioned files, human-reviewed PRs — the safest place for "how we do X").
- Safe cross-agent sharing: (1) namespaces per agent + per department + company-wide; (2) agents write to a *proposed* table, a reviewer/validator promotes to shared; (3) provenance fields (writer agent, source doc, timestamp, confidence) on every memory; (4) never let memories derived from untrusted inputs (emails, web, lead forms) auto-promote to company-wide memory.
- Regulated data: customer PII/PHI (health/ACA) should not land in third-party hosted memory (Zep Cloud, Mem0 Platform, Letta Cloud) without a BAA/DPA; self-host Apache-2.0 OSS in GCP/Supabase.

### Gaps
- Did not confirm whether Zep Community Edition still exists or its license as of Dec 2026.
- No primary pricing page fetched for Mem0 Platform.
- No independent (non-vendor) benchmark found.

---

## 3. Integrations via MCP and unified-integration platforms

### Takeaway
By Dec 2026 most YesFig-relevant SaaS ship **vendor-hosted remote MCP servers with OAuth** (HubSpot GA, Salesforce GA, Stripe, Sentry, GitHub GA, Linear GA, Atlassian remote, Supabase hosted, Slack hosted, Meta Ads open beta); Google Workspace remote MCP is still **developer preview**; Google Ads/GA4 are self-hosted OSS and mostly read-only. Brevo has an official MCP (observed live in this environment). GoHighLevel, App Store Connect, Google Play Console, Search Console, Firebase: not verified. For OAuth brokering across 100+ agents, **Arcade.dev or Composio** (per-call) or **Nango** (per-connection, code-first, self-host Enterprise-only) are the leading options; pricing changed in 2026 and is reported inconsistently.

### Cited Findings
**Official MCP servers**
- HubSpot: remote mcp.hubspot.com GA on 13 April 2026; OAuth 2.1 + PKCE; HubSpot has two official servers (setup confusion) — [tldv](https://tldv.io/blog/best-mcp-servers/); [contextbolt](https://contextbolt.com/blog/business-apps-with-mcp-servers/)
- Salesforce: hosted MCP servers GA April 2026, require Enterprise Edition+, admin enables in Setup; one roundup lists it as local (conflict) — [fdeinfo enterprise MCP](https://fdeinfo.com/enterprise-mcp-servers); [easyupload](https://easyupload.io/blog/best-mcp-servers/)
- Stripe: remote mcp.stripe.com, OAuth or agent API key; one source says full-access/restricted keys without the "Agent" tag stop working December 2026 — **time-sensitive, verify** — [popmcp](https://www.popmcp.com/blog/best-mcp-servers/)
- Sentry: remote mcp.sentry.dev/mcp, OAuth, ~20-27 tools (counts conflict) — [mcpyet official list](https://mcpyet.com/browse/official/)
- Google Workspace (Gmail, Drive, Docs, Sheets, Calendar): remote servers in public developer preview since May 1, 2026 via Workspace Developer Preview Program — not GA — [noca.ai](https://noca.ai/best-mcp-servers-for-business/); [socialync](https://www.socialync.io/blog/best-mcp-servers-for-business-2026)
- GitHub: official server GA; hosted remote or local Docker/binary. Linear: hosted remote GA — [developersdigest MCP directory](https://www.developersdigest.tech/mcp-servers)
- Atlassian (Jira/Confluence): official remote at https://mcp.atlassian.com/v1/mcp — [VoltAgent official-mcp-servers](https://github.com/VoltAgent/official-mcp-servers)
- Supabase: official hosted server at mcp.supabase.com (projects, SQL, migrations, logs, type gen) — [composio best MCP servers](https://composio.dev/content/best-mcp-servers); also observed connected in this environment
- Slack: official hosted https://mcp.slack.com/mcp (search, send messages, canvases); the old 2025 reference Slack server is archived with no security updates — [mcp.so](https://mcp.so/blog/best-mcp-servers); [mcpplaygroundonline](https://mcpplaygroundonline.com/blog/awesome-mcp-servers)
- Twilio: official MCP is beta, hosted, read-only, searches API specs/docs only — does not execute Twilio API calls — [useflori](https://useflori.com/mcp-servers)
- Google Ads: official OSS googleads/google-ads-mcp, Apache-2.0, released Oct 2025, read-only, self-host (local/Cloud Run) — [digitalapplied](https://www.digitalapplied.com/blog/official-ads-mcp-servers-meta-google-tiktok-2026-playbook); [markifact](https://www.markifact.com/blog/state-of-advertising-mcps)
- Meta Ads: hosted mcp.facebook.com/ads, open beta since 29 April 2026; can create/modify campaigns (created paused); opened to any developer with own Meta app on 16 July 2026 — [digitalapplied](https://www.digitalapplied.com/blog/official-ads-mcp-servers-meta-google-tiktok-2026-playbook); [growthmarketer](https://growthmarketer.com/blog/meta-ads-mcp-google-ads-mcp/)
- Google Analytics (GA4): Google OSS server, local, described as experimental/read-only, though README lists some write tools (conflict) — [digitalapplied marketing MCP fact-check](https://www.digitalapplied.com/blog/official-mcp-servers-for-marketing-teams)
- Brevo: official Brevo MCP server is live (observed as a connected connector in this research session, exposing contacts, CRM pipelines, email/SMS campaigns, automation workflows, templates; its server instructions reference skills at github.com/getbrevo/brevo-skills and `npm i -g @getbrevo/cli`). No public web source fetched this session; Brevo developer docs URL not verified.
- Official MCP Registry: registry.modelcontextprotocol.io **[prior knowledge, not re-verified]** — [modelcontextprotocol.io](https://modelcontextprotocol.io)
- Directory of 460+ vendor-official servers — [VoltAgent/official-mcp-servers](https://github.com/VoltAgent/official-mcp-servers)

**Unified integration / auth-broker platforms**
- Arcade.dev: Free 2,000 tool calls/mo; Team $25/mo + $0.01/call; $0.10 per auth event on Team — [truto](https://truto.one/blog/what-are-alternatives-to-composio-for-ai-agent-integrations-2026/); [paywithlocus](https://paywithlocus.com/guides/composio-alternatives)
- Nango: PAYG from $50/mo; $0.29/connection, $0.72/compute-hour, $0.50/GB; free plan 10 connections/10 compute-hours/10 GB; self-hosting Enterprise-only — [futurepicker](https://futurepicker.com/en/composio-alternatives-nango-arcade-pipedream-2026-en/)
- Pipedream Connect: Startup $99/mo annual ($150 monthly), 100 external users + 10k credits, then $2/user + $0.012/credit; dev free; no free production — [reverbico](https://reverbico.com/blog/composio-vs-arcade-vs-pipedream/); [startupstash](https://startupstash.com/best-ai-agent-integration-platforms/)
- Composio: pricing changed 2026 — Hobby free 100k tool calls/mo, 50k triggers, 3 seats; Pro $29/mo; overage quoted as $0.0003/call or $4/1k calls (Scalekit says overage rose ~13-16x); new pricing for signups on/after 15 Aug 2026, legacy customers through 31 Dec 2026 — sources conflict, verify on composio.dev/pricing — [Scalekit](https://www.scalekit.com/blog/composio-pricing-change); [swytchcode](https://www.swytchcode.com/content/composio-pricing-compared)
- Composio production apps should register their own OAuth clients (shared OAuth apps get smaller allowance) — [rakazo](https://rakazo.com/integration-platforms/composio/)
- Merge (unified API, Merge Agent Handler): not covered by search results this session.

### Inferences
- Default path: connect vendor-hosted MCP servers through a **single internal MCP gateway** that holds OAuth tokens, enforces per-agent tool allowlists, and logs every call. Use Arcade/Composio only for long-tail apps without decent vendor MCP.
- For games (Godot/Phaser/Expo servers) and internal DBs, write thin first-party MCP servers in TypeScript/Python exposing narrow, typed, read-mostly tools — no generic SQL tool for agents outside analytics.
- Stripe "Agent" key change (if accurate) affects any Dec 2026 rollout; verify.

### Gaps
- GoHighLevel, App Store Connect, Google Play Console, Search Console, Firebase, RingCentral MCP status: not found this session.
- Merge pricing/MCP offering not researched.
- Arcade.dev and Nango licenses (Nango core is ELv2 per prior knowledge; Arcade SDK MIT) not verified.

---

## 4. Insurance-specific systems: AMS/CRMs, quoting, dialers/SMS

### Takeaway
Insurance AMS APIs are mostly **partner-gated**: Applied Epic has the most mature REST API (via Applied Dev Center, agency-owned app); HawkSoft is partner-API only with no public docs; EZLynx public API status conflicts; AgencyZoom offers AMS syncs rather than a rich public API. For life/health/ACA, **AgencyBloc AMS+** advertises API access and integrates with HealthSherpa (Medicare live Aug 2026; ACA "future"). Twilio has a full public API but its MCP is docs-only. Expect browser/desktop automation as a fallback where APIs are absent — which raises HITL and credential-handling requirements.

### Cited Findings
- Applied Epic: REST API connecting with production credentials from an agency-owned app in Applied Dev Center; SDK + REST docs public, pricing unpublished; described as most mature API/partner ecosystem — [independentagencyautomation](https://independentagencyautomation.com/systems/); [2vautomation](https://www.2vautomation.ai/industries/insurance/)
- HawkSoft: partner API model, no public docs, partner credentials required; installed Windows software (desktop agents used) — [independentagencyautomation](https://independentagencyautomation.com/systems/)
- EZLynx: one guide says no public API/developer page; a 2026 voice-AI comparison claims API access — conflict — [independentagencyautomation](https://independentagencyautomation.com/systems/); contradicted by [ainora.lt](https://ainora.lt/blog/ai-voice-agent-insurance-agencies-2026)
- AgencyZoom: 2-way sync with QQ Catalyst, AMS360, NowCerts; HawkSoft mainly 1-way into AgencyZoom; EZLynx and Epic via customer import, not live sync — [AgencyZoom AMS Integration Overview](https://support.agencyzoom.com/en/articles/5014259-ams-integration-overview)
- Typical integration paths: vendor API, partner program, scheduled export, or browser/desktop automation agent (Epic/EZLynx in browser) — [2vautomation](https://www.2vautomation.ai/industries/insurance/)
- AgencyBloc + HealthSherpa Medicare integration announced 4 Aug 2026, two-way data flow; ACA Individual workflows planned for future — [AgencyBloc announcement](https://www.agencybloc.com/about-us/agencybloc-and-healthsherpa-launch-medicare-integration-to-connect-quoting-enrollment-and-client-management/)
- AgencyBloc AMS+ integrates SunFire, ConnectureDRX, Lead Advantage Pro, SimplyEnroll, RetireFlo, Employee Navigator; "supports API access and automation platform connections"; no public API docs found — [AgencyBloc integrations](https://www.agencybloc.com/agency-management-system/integrations/)
- AgencyBloc pricing sales-led; one comparison cites $109/user/mo CRM-only — [allinsurancecrm](https://allinsurancecrm.com/compare/agencybloc/)
- Twilio official MCP is read-only docs/spec search; does not execute calls — [useflori](https://useflori.com/mcp-servers)

### Inferences
- Agents touching quoting, enrollment, binding or ACA applications are regulated activity (licensed-producer requirements, CMS EDE rules for ACA, TCPA for dialing/SMS): route all such actions through human-approved tiers, and keep agents to prep/drafting roles.
- Browser-automation against Epic/EZLynx portals means agents need credentials to carrier/AMS web UIs — broker via a vault-backed session proxy, never plaintext in prompts; prefer official APIs where available.

### Gaps
- No data found on Radiant/Ringy APIs, Salesforce Financial Services Cloud insurance specifics, RingCentral API/MCP, HealthSherpa EDE/API access terms for agencies, or quoting APIs (e.g., comparative raters) — needs targeted follow-up.

---

## 5. Permissions and policy: RBAC/ABAC, tool allowlists, scoped tokens, secrets, credential brokering

### Takeaway
Use a **policy decision point at the tool-call boundary** (MCP gateway): **Cerbos (Apache-2.0, YAML, has MCP integration)** or **OpenFGA (Apache-2.0, CNCF incubating, ReBAC)** for doc/resource ACLs; **OPA (CNCF graduated)** or **Cedar (Apache-2.0, formally verifiable)** if infra-wide policy is wanted. Secrets: **GCP Secret Manager** (already on GCP) plus a broker so agents receive only short-lived, scoped tokens; Vault is now BSL (use OpenBao MPL-2.0 or Infisical MIT-core if self-hosting).

### Cited Findings
- Cerbos: open-source PDP, policy-as-YAML (RBAC/ABAC/PBAC); dynamically controls which tools an agent can access by user identity/context; MCP integration where the MCP server queries Cerbos per user/per tool to enable/disable tools — [WorkOS: authz platforms for AI agents 2026](https://workos.com/blog/best-authorization-platforms-ai-agent-permissions-2026); [appsecsanta Cerbos review](https://appsecsanta.com/cerbos)
- OpenFGA: CNCF incubating, Zanzibar-inspired ReBAC; hierarchical (org > workspace > resource), not operation content — [sapl.io comparison](https://sapl.io/guides/comparison/)
- OPA: CNCF graduated, Rego, general-purpose; typically PDP at the tool-call boundary — [sapl.io](https://sapl.io/guides/comparison/)
- Cedar: deny-by-default, formally analyzable (Lean proofs), MCP schema generation mentioned — [sapl.io](https://sapl.io/guides/comparison/); [wal.sh](https://wal.sh/research/2026-agent-permission-guardrails)
- Oso: embeds policy in app; WorkOS mentions an October 2026 ownership change for Oso Cloud (no details) — **flag, unverified** — [WorkOS](https://workos.com/blog/best-authorization-platforms-ai-agent-permissions-2026)
- Research: deterministic pre-action authorization for agents — [arXiv 2603.20953](https://arxiv.org/pdf/2603.20953); guardrails often fail to honor authorization — [arXiv 2610.16838](https://arxiv.org/pdf/2610.16838)
- OWASP ASI03 Identity & Privilege Abuse (inherited roles, delegated authority, cached creds) — [Teleport](https://goteleport.com/blog/owasp-top-10-agentic-applications/)
- Licenses **[prior knowledge, not re-verified]**: OpenFGA Apache-2.0 ([repo](https://github.com/openfga/openfga)); Cerbos Apache-2.0 ([repo](https://github.com/cerbos/cerbos)); OPA Apache-2.0 ([repo](https://github.com/open-policy-agent/opa)); Cedar Apache-2.0 ([repo](https://github.com/cedar-policy/cedar)); HashiCorp Vault moved to BSL 1.1 in Aug 2023 ([HashiCorp announcement](https://www.hashicorp.com/blog/hashicorp-adopts-business-source-license)); OpenBao fork MPL-2.0 under Linux Foundation ([openbao.org](https://openbao.org)); Infisical core MIT with `ee` dirs under commercial license ([repo](https://github.com/Infisical/infisical)); GCP Secret Manager managed ([docs](https://cloud.google.com/secret-manager/docs)).

### Inferences
- Model each agent as a non-human identity (GCP service account / workload identity) with: role (department), tool allowlist, data scopes, spend/amount limits, and approval tier. Store this as policy (Cerbos YAML or OpenFGA tuples) in git; changes need human PR review.
- Credential brokering: the MCP gateway (or Arcade/Composio/Nango) holds OAuth refresh tokens; agents call tools by name and never see tokens. Use per-agent OAuth clients/scopes where vendors allow (HubSpot, Salesforce, Google).
- Least privilege default: read-only for all agents; write tools granted per agent; financial/regulated tools always behind approval.

### Gaps
- Oso 2026 ownership change not confirmed.
- No 2026 license-change check performed for OpenFGA/Cerbos/OPA/Cedar/Infisical.

---

## 6. Human-in-the-loop approvals, audit logs, OWASP, prompt-injection defenses

### Takeaway
Implement approvals as **durable workflow pauses** (LangGraph `interrupt()` for in-graph, short waits; **Temporal signals** for waits longer than a working day), surfaced as Slack/dashboard approve/deny with tiered policy by risk/amount, plus an **append-only audit log**. Map controls to **OWASP Top 10 for Agentic Applications 2026 (ASI01-ASI10, published 9 Dec 2025)** and design prompt-injection resistance structurally (CaMeL / dual-LLM / plan-then-execute), not by prompt filtering.

### Cited Findings
**HITL mechanics**
- LangGraph: `interrupt()` + durable checkpointer, resume via `Command(resume=...)`; state editable before resume; on resume the node re-runs from start so pre-interrupt code runs twice — tools must be idempotent — [Cadenya HITL comparison](https://cadenya.com/other-content/human-in-the-loop-approvals-for-ai-agents); [LangChain: LangGraph vs Temporal](https://www.langchain.com/resources/langgraph-vs-temporal)
- Temporal: workflow blocks on a signal for hours/days; guidance: if approvals often wait > 1 working day put Temporal underneath — [Cadenya](https://cadenya.com/other-content/human-in-the-loop-approvals-for-ai-agents); LangChain page is vendor-authored (bias) — [LangChain](https://www.langchain.com/resources/langgraph-vs-temporal)
- Many approval gates rubber-stamp; reviewer cost and kill-switch design matter — [beri.net HITL buyers guide](https://www.beri.net/article/human-in-the-loop-agent-approval-gates-buyers-guide-reviewer-cost-kill-switch)
- "Loopjacking": attacks that hijack HITL approval prompts — [arXiv 2609.21081](https://arxiv.org/pdf/2609.21081)
- HumanLayer (approval SDK, Slack/email approvals): not covered by search this session; repo Apache-2.0 **[prior knowledge, not re-verified; project pivoted toward coding-agent tooling in 2025]** — [github.com/humanlayer/humanlayer](https://github.com/humanlayer/humanlayer)

**OWASP**
- OWASP Top 10 for Agentic Applications 2026 published 9 Dec 2025: ASI01 Agent Goal Hijack; ASI02 Tool Misuse & Exploitation; ASI03 Identity & Privilege Abuse; ASI04 Agentic Supply Chain (malicious MCP servers/tools); ASI05 Unexpected Code Execution; ASI06 Memory & Context Poisoning; ASI07 Insecure Inter-Agent Communication; ASI08 Cascading Agent Failures; ASI09 Human-Agent Trust Exploitation (over-trusting approvals); ASI10 Rogue Agents — [Giskard](https://www.giskard.ai/knowledge/owasp-top-10-for-agentic-application-2026); [Teleport](https://goteleport.com/blog/owasp-top-10-agentic-applications/); [deepeval](https://deepeval.com/docs/frameworks-owasp-top-10-for-agentic-applications)
- One source claims an updated LLM Top 10 "2026" (LLM01-LLM10:2026) exists alongside the agentic list — **unverified, check genai.owasp.org**; the widely cited LLM list is the 2025 edition (LLM01 Prompt Injection, LLM02 Sensitive Info Disclosure, LLM03 Supply Chain, LLM04 Data & Model Poisoning, LLM05 Improper Output Handling, LLM06 Excessive Agency, LLM07 System Prompt Leakage, LLM08 Vector & Embedding Weaknesses, LLM09 Misinformation, LLM10 Unbounded Consumption) **[2025 list from prior knowledge]** — [CISO Platform](https://www.cisoplatform.com/profiles/blogs/owasp-top-10-2026-llm-agentic-applications); [genai.owasp.org/llm-top-10](https://genai.owasp.org/llm-top-10/)

**Prompt-injection defenses**
- CaMeL (Google DeepMind, arXiv 2503.18813): extracts control/data flow from trusted user query so untrusted data can't alter program execution; custom Python interpreter tracks provenance and enforces policies; on AgentDojo substantially outperformed tool filtering, spotlighting, prompt sandwiching at modest utility cost — [arXiv 2503.18813](https://arxiv.org/abs/2503.18813)
- Dual-LLM pattern (Willison 2023): privileged LLM plans/calls tools; quarantined LLM handles untrusted content and cannot choose privileged actions; CaMeL identifies a flaw in original design — [Simon Willison on CaMeL](https://simonwillison.net/2025/Apr/11/camel/)
- "Design Patterns for Securing LLM Agents" (arXiv 2506.08837, Beurer-Kellner, Tramèr, Debenedetti et al.): patterns with provable resistance (e.g., action-selector, plan-then-execute, map-reduce, dual LLM, code-then-execute, context minimization), 10 case studies — [arXiv 2506.08837](https://arxiv.org/html/2506.08837v3)
- Multi-agent CaMeL extension "Can CaMeLs Talk?" — [arXiv 2610.05640](https://arxiv.org/pdf/2610.05640)

### Inferences
- Approval tiers for YesFig (proposal): T0 auto (read-only, internal drafts); T1 auto + post-hoc sample review (internal Slack posts, ticket updates); T2 single approver (outbound customer email/SMS, CRM bulk edits, ad spend changes < $X, code merges); T3 licensed-producer approval (any quote/recommendation/enrollment/policy change, ACA/Medicare communications, claims guidance); T4 two-person (payments/refunds, ad budget > $X, production DB writes, permission changes).
- Approval UI must show the exact diff/payload, provenance of inputs, and the untrusted sources involved (counter ASI09/Loopjacking).
- Audit log: append-only Postgres table (revoke UPDATE/DELETE, hash-chain rows) mirrored to GCS with Bucket Lock retention or Cloud Logging locked bucket; log agent id, tool, args hash, approver, policy decision.
- Tool output isolation: tag all external content (email, web, lead forms, player chat) as untrusted; agents reading it get no write tools in the same context (plan-then-execute / dual-LLM).

### Gaps
- HumanLayer current status/license not verified.
- GCS Bucket Lock / Cloud Logging immutability specifics not fetched this session.
- OWASP LLM Top 10 "2026" claim unverified.

---

## 7. Code/tool execution sandboxes

### Takeaway
E2B (Firecracker microVM, Apache-2.0 SDK/infra) and Daytona (containers default, VM class optional) both list **$0.0504/vCPU-hr + $0.0162/GiB-hr**; Modal (gVisor default) ≈ $0.071/vCPU-hr equivalent. For YesFig on GCP, **Cloud Run jobs (gVisor/microVM sandboxed)** cover scheduled scripts; use **E2B** for agent-generated untrusted code needing VM-grade isolation.

### Cited Findings
- E2B & Daytona: $0.0504/vCPU-hr, $0.0162/GiB-hr, per-second billing incl. idle unless paused; E2B Pro $150/mo; Daytona PAYG no plan fee — [prized.dev](https://prized.dev/blog/sandbox-pricing-compared); [bex.co price parity](https://bex.co/blog/2026/07/09/e2b-daytona-modal-sandbox-price-parity)
- Modal priced per physical core (=2 vCPU): like-for-like ≈ $0.0710/vCPU-hr, $0.0240/GiB-hr; 2 vCPU/4 GiB busy hour ≈ $0.17 E2B/Daytona vs ≈ $0.24 Modal — [beri.net sandbox pricing](https://www.beri.net/article/e2b-vs-modal-vs-daytona-agent-sandbox-pricing-isolation-2026)
- Isolation: E2B Firecracker microVM (separate kernel); Modal gVisor default with VM runtime option; Daytona containers (namespaces) default, VM class with own kernel — [beri.net](https://www.beri.net/article/e2b-vs-modal-vs-daytona-agent-sandbox-pricing-isolation-2026)
- Free credit: E2B one-time $100; Daytona $200; Modal $30/month — [prized.dev](https://prized.dev/blog/sandbox-pricing-compared)
- Vercel Sandbox bills active CPU only (cheaper for mostly-idle agents); Northflank also an option — [tech-insider](https://tech-insider.org/e2b-vs-modal-vs-daytona-2026/)
- Licenses **[prior knowledge, not re-verified]**: E2B Apache-2.0 ([github.com/e2b-dev/E2B](https://github.com/e2b-dev/E2B), infra [e2b-dev/infra](https://github.com/e2b-dev/infra)); Daytona AGPL-3.0 ([github.com/daytonaio/daytona](https://github.com/daytonaio/daytona)); Modal proprietary SaaS; Firecracker Apache-2.0 ([github.com/firecracker-microvm/firecracker](https://github.com/firecracker-microvm/firecracker)); gVisor Apache-2.0 ([gvisor.dev](https://gvisor.dev)); Cloud Run gen1 uses gVisor, gen2 uses a microVM-based sandbox ([Cloud Run execution environments](https://cloud.google.com/run/docs/about-execution-environments)).
- OWASP ASI05 Unexpected Code Execution — [Giskard](https://www.giskard.ai/knowledge/owasp-top-10-for-agentic-application-2026)

### Inferences
- Sandboxes must have egress allowlists and no ambient credentials; pass short-lived scoped tokens only for the task.
- Daytona's AGPL matters only if self-hosting and modifying it as a network service.

### Gaps
- No primary vendor pricing pages fetched; figures from comparison blogs (consistent across 3+ sources).

---

## 8. Daily reports and per-agent KPI dashboards

### Takeaway
No dedicated product research gathered this session; the standard pattern is **scheduled agent runs (Cloud Scheduler -> Cloud Run job / Temporal schedule) writing structured results to Postgres, rendered in the Next.js dashboard, with Slack/email digests**. Per-agent KPIs come from the run/audit tables.

### Cited Findings
- Temporal supports long-running durable workflows (schedules/signals) suitable for orchestrating recurring runs — [LangChain: LangGraph vs Temporal](https://www.langchain.com/resources/langgraph-vs-temporal)
- Brevo MCP exposes campaign analytics and transactional templates (usable for email digests) — observed in this environment's Brevo connector (no public URL fetched)
- Slack official MCP can send messages/create canvases (digest delivery) — [mcp.so](https://mcp.so/blog/best-mcp-servers)

### Inferences
- Schema sketch: `agent_runs(id, agent_id, task_type, started_at, ended_at, status, tokens_in, tokens_out, cost_usd, tool_calls, approvals_requested, approvals_denied, human_override bool, error)`; derive daily: tasks completed, success rate, cost/agent, human-override rate, approval latency, escalations.
- Digest agent reads only aggregate views (no raw PII) and posts to Slack + Brevo transactional email; regulated-line metrics reviewed by compliance owner.
- LLM observability (Langfuse MIT core, Helicone, LangSmith) can supply token/cost traces **[prior knowledge, not verified this session]** — [langfuse.com](https://langfuse.com)

### Gaps
- No primary sources fetched on agent-observability tools, Cloud Scheduler, or dashboard frameworks; report writer should treat this section as design inference.
