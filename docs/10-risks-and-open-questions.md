# 10. Risks and Open Questions

This document holds the risk register for the platform and every open question or unverified item from the research that needs confirmation before it is relied on. Review the register at each phase gate (see [08-implementation-roadmap.md](08-implementation-roadmap.md)) and close open questions by the "needed by" date.

Related documents: [06-governance-compliance-approvals.md](06-governance-compliance-approvals.md), [07-cost-model.md](07-cost-model.md), [09-pilot-validation-plan.md](09-pilot-validation-plan.md), [11-build-checklist.md](11-build-checklist.md).

Scale: Likelihood and Impact are rated **H** (high), **M** (medium) or **L** (low). Owners use the roles in [08-implementation-roadmap.md](08-implementation-roadmap.md) section 6.

---

## 1. Risk register

### 1.1 Technical

| ID | Risk | L | I | Mitigation | Owner |
|---|---|---|---|---|---|
| T1 | Multi-agent coordination failures (step repetition, not knowing when to stop, inter-agent misalignment). MAST found 44% of failures from system design, 32% from inter-agent misalignment, 24% from missing verification ([arXiv 2503.13657](https://arxiv.org/html/2503.13657v3)) | H | H | Ticket-driven delegation in YesFig's database; single-agent loop per ticket; fan-out only for research breadth; turn and budget caps per ticket; mandatory verification step before a ticket closes | Tech lead |
| T2 | Fewer agents pass the gate than planned (perhaps half pass first time) | H | M | Treat 30 as a hypothesis; batches of 5–10 per month; iterate-once rule; communicate early that a sub-30 count is the gate working | PO |
| T3 | Pixel-based game agents perform poorly on real-time play (best model 0.48% on VideoGameBench ([arXiv 2505.18134](https://arxiv.org/abs/2505.18134v2))) | H | M | State-API agent bridges in every game; bot pyramid; LLM sets goals while scripted or RL controllers execute frame-level inputs | Game-test engineer |
| T4 | LLM bug reports contain about 30% false alarms ([TITAN](https://arxiv.org/html/2509.22170v1)) | H | M | QA-lead replays each cluster's seed and input log headless before filing; humans triage top-K | Game-test engineer |
| T5 | Godot headless mode does not deliver simulated `Input` events; Phaser `JustDown()` unreliable headless; blank canvases pass naive checks | H | M | Inject actions at the gameplay-command layer; `xvfb` for end-to-end tests; pixel-sampling checks; pin SwiftShader for visual baselines | Game-test engineer |
| T6 | Agones control-plane churn limits fleet size ([Google Cloud blog](https://cloud.google.com/blog/products/containers-kubernetes/making-online-containerized-games-with-managed-services)) | M | M | Pre-warm fleets; never allocate per bot | DevOps |
| T7 | Android emulator density and nested-virtualization performance unknown | M | M | 1-day load test before sizing; Firebase Test Lab for spot checks; keep iOS pool small | DevOps |
| T8 | LLM rate limits, Postgres connections and approval bandwidth become binding at 30–100 agents | H | H | Synthetic load test before scaling from 30 to 100; connection pooling; rate-limit tiers; approval-capacity check in the headcount gate | Tech lead |
| T9 | Provider outage | M | H | Gateway fallback chains to OpenAI and Gemini (with their own evals); provider-outage runbook; PHI fallbacks only under BAA | Tech lead |
| T10 | Knowledge-base parsing fails on insurance forms (Docling has no form or handwriting support) | H | M | Paid fallback parser (~$4 per 1,000 pages); human review of form extraction | AI engineer |
| T11 | LangGraph `interrupt()` re-runs the node on resume, so pre-interrupt code runs twice | M | M | Idempotent tools; Temporal for long waits | Backend |
| T12 | Fast-moving framework releases (weekly) break agent code | M | M | Pin versions; regression evals in CI | AI engineer |
| T13 | Insurance AMS has no usable API; browser automation is fragile | H | H | Budget partner-program time; prefer Applied Epic-style REST APIs; vault-brokered browser sessions only as fallback | Backend, Insurance owner |

### 1.2 Cost

| ID | Risk | L | I | Mitigation | Owner |
|---|---|---|---|---|---|
| C1 | Token spend exceeds model (agents use ~4x chat tokens, multi-agent ~15x) | M | H | Per-agent LiteLLM keys with hard blocks; pre-call budget check; caching; Batch for non-PHI; effort tuning | Tech lead |
| C2 | In-flight work overshoots budgets enforced on recorded spend | M | M | Check remaining budget before each call; Claude task budgets on loops | Backend |
| C3 | Opus-class agents dominate the bill (~48% of the 30-agent medium bill) | H | M | Effort tuning; step-down routing where evals show parity; caching | AI engineer |
| C4 | Prompt caching not achieved (standard and heavy tasks cost 2.6–3.2x more without it) | M | H | Stable prefix design; cache-hit monitoring; avoid cascades that lose cache reuse | AI engineer |
| C5 | Human review time makes agents fail the cost gate | H | H | Measure review minutes from day one; narrow scope; better grounding; approval-capacity check | PO |
| C6 | Test fleets fail to tear down | M | M | TTL controllers; GCP budget alerts wired to automatic shutdown; runbook | DevOps |
| C7 | Gemini 3.8 Flash prices double on January 1, 2027 | H | L | Re-price any Gemini-routed line annually; Claude is primary | Tech lead |
| C8 | Tokenizer change (~30% more tokens on Claude 4.7+) invalidates older estimates | M | L | Re-baseline on pilot traces | AI engineer |
| C9 | Build overruns | M | H | 15–20% contingency; phase gates; scope agents to proven ROI | PO |
| C10 | Run-team cost ($0.25M–$0.6M per year) exceeds automation savings | M | H | Measure savings against human time actually freed; quarterly portfolio review | Leadership |
| C11 | Unmodeled costs: US-only inference (1.1x), AI voice ($0.5k–$1.7k per month), Langfuse Teams add-on, LiteLLM Enterprise license | M | M | Decide in week one; separate budget keys | PO |

### 1.3 Compliance

| ID | Risk | L | I | Mitigation | Owner |
|---|---|---|---|---|---|
| R1 | An insurance agent performs licensed activity (solicit, negotiate, quote, recommend) | M | H | Scope to intake and drafting; T3 for anything that quotes or recommends; Cerbos policy; counsel review | Security lead, Insurance owner |
| R2 | ACA consent missing or AI uses Marketplace credentials (GAO found 160,000+ likely unauthorized changes in PY2024 ([GAO-26-108041](https://www.gao.gov/assets/gao-26-108041.pdf))) | M | H | Consent ledger with five CMS elements before any FFM/EDE action; no AI access to Marketplace credentials; 10-year retention | Security lead |
| R3 | TCPA violation from outbound AI voice, autodialed calls or texts (insurance lead gen is the most-sued TCPA vertical) | M | H | AI voice off by default; pre-contact gate in code; PEWC per contact; per-lead consent certificates | Insurance owner |
| R4 | Missing AI disclosure under state chatbot laws | L | M | Universal disclosure at start of every conversation and on request | Tech lead |
| R5 | Gaming monetization or retention agent targets minors (COPPA, HoYoverse order, Colorado HB 26-1263 from January 1, 2027) | M | H | Age gating from the first sprint; hard deny for minors; human approval for new prices and offer types | Gaming owner, Security lead |
| R6 | Marketing publishes non-compliant insurance claims or AI-generated reviews (16 CFR 465) | M | H | T3 compliance review for insurance content; ban on AI personas and reviews | Marketing owner |
| R7 | Carriers require AI governance evidence YesFig cannot produce (NAIC bulletin flow-down) | M | M | Exportable inventory, change log, test evidence; Phase 3 carrier-ready artifacts | Security lead |
| R8 | Data incident without 72-hour notice process (NAIC Model 668) | L | H | WISP and incident runbook before customer data is touched | Security lead |
| R9 | Regulations change during the build (TCPA revocation rules, Colorado SB 26-189 challenge, federal preemption push) | H | M | Quarterly counsel review; policy-as-code makes changes cheap | Counsel |
| R10 | Retention periods set too short | M | M | Default to the longest applicable period (10 years for ACA/Medicare); legal hold | Security lead |

### 1.4 Security

| ID | Risk | L | I | Mitigation | Owner |
|---|---|---|---|---|---|
| S1 | Prompt injection from emails, web pages, lead forms or player chat (OWASP ASI01) | H | H | Untrusted tagging; no write tools in contexts that read untrusted data; fixed plans (CaMeL, plan-then-execute) | Security lead |
| S2 | Memory and context poisoning (ASI06) | M | H | "Proposed" memory table with validator; provenance; no auto-promotion from untrusted sources | AI engineer |
| S3 | Approval prompts hijacked or rubber-stamped ("loopjacking", ASI09) ([arXiv 2609.21081](https://arxiv.org/pdf/2609.21081)) | M | H | Show exact payload and untrusted sources; sampled re-review; approver workload limits | Security lead |
| S4 | Credential leak | L | H | Agents never see tokens; MCP gateway and Secret Manager; vault-brokered browser sessions; credential-leak runbook | DevOps |
| S5 | Excess privilege (ASI03) | M | H | One service account per agent; read-only default; policy in git with reviewed PRs; T4 for permission changes | Security lead |
| S6 | Malicious or compromised MCP server (ASI04) | M | H | Allowlist of vetted servers; pinned versions; review before adding | Security lead |
| S7 | Agent-written code escapes (ASI05) | L | H | E2B microVMs; egress allowlists; no ambient credentials | DevOps |
| S8 | PHI routed to the standard LLM org or to a hosted memory service without a BAA | M | H | Gateway routing by highest data class; HIPAA-ready org returns 400 for non-eligible features; no hosted memory for PHI | Tech lead |
| S9 | Test-only agent bridge ships to stores | L | H | Feature-tag gating (`OS.has_feature("agent")`, `__DEV__`, dev-only `window.__agent`); release-build check in CI | Game-test engineer |

### 1.5 Vendor and license

| ID | Risk | L | I | Mitigation | Owner |
|---|---|---|---|---|---|
| V1 | Adopting Paperclip as the foundation, then hitting partial memory, experimental chat, missing bring-your-own ticketing, budget overshoot and upstream churn | M | M | Use as design reference plus a 1–2-week spike; own the control plane | Tech lead |
| V2 | License traps: LangGraph self-hosted Agent Server needs an Enterprise key; AutoGPT Platform is Polyform Shield; Dify bars multi-tenant use and logo removal; Inngest SSPL; Restate BSL; n8n internal-use only; Open WebUI and LobeHub rebranding limits; Langfuse and Mastra `ee/` directories; Vault BSL | M | M | Run LangGraph graphs inside YesFig's own service; license review in the component checklist; OpenBao instead of Vault | Tech lead, Counsel |
| V3 | Archived or stale projects (AutoGen in maintenance; Flowise archived August 2026) | L | M | Avoid | Tech lead |
| V4 | LiteLLM per-model-per-key budgets need the Enterprise license | H | L | Buy the license or use Portkey OSS gateway | Tech lead |
| V5 | Vendor MCP servers immature (Google Workspace in developer preview; Google Ads read-only; Meta Ads in open beta) | H | M | Write-path through vendor APIs where MCP is read-only; human approval for ad changes | Backend |
| V6 | Integration broker pricing changes (Composio's 2026 change reported inconsistently) | M | L | Prefer vendor MCP; keep Arcade or Composio for the long tail only | Backend |
| V7 | Model deprecations and price changes | M | M | Gateway abstraction; evals per model; annual re-pricing | AI engineer |
| V8 | Commercial insurance-support vendors' pricing unconfirmed (Sierra, Decagon figures are third-party) | M | L | Formal quotes in the Phase 2 bake-off | PO |

### 1.6 Organizational

| ID | Risk | L | I | Mitigation | Owner |
|---|---|---|---|---|---|
| O1 | Licensed producers cannot clear T3 approvals fast enough | H | H | Scheduled approval time; approval-capacity check before adding agents; agents that overload producers fail the gate | Insurance owner |
| O2 | Department owners lack time to define tasks, baselines and reviews | M | H | Budget a few hours per week per owner explicitly; leadership mandate | Leadership |
| O3 | Bolting agents onto old workflows instead of redesigning (McKinsey high performers 3x more likely to redesign) | M | H | Redesign each workflow with the owner during Phase 0 | PO |
| O4 | "Learning gap": agents do not retain feedback | M | M | Memory design; approver edits fed back into SOPs through reviewed PRs | AI engineer |
| O5 | Game developers cannot spare time for agent hooks | M | M | Hooks are small and test-build-only; schedule per title | Game-test engineer |
| O6 | Hiring delays for AI engineers or the game-test engineer | M | M | Hybrid or contract staffing (see [07-cost-model.md](07-cost-model.md)) | PO |
| O7 | Staff distrust or resist agents | M | M | Shadow mode first; publish scorecards; humans keep licensed and approval roles | Leadership |
| O8 | Pressure to hit "30 agents" overrides the gate | M | H | Leadership signs the gate thresholds in Phase 0 | Leadership |

---

## 2. Open questions and unverified items

### 2.1 Leadership decisions (week one)

| # | Question | Who resolves | Needed by |
|---|---|---|---|
| D1 | Build own control plane or adopt Paperclip (after the spike)? | Tech lead, Leadership | Week 2 |
| D2 | Which states and lines is YesFig licensed for? | Insurance owner | Week 1 |
| D3 | Does any carrier relationship make YesFig a HIPAA business associate? | Counsel, Insurance owner | Week 1 |
| D4 | May any players of any title be minors? | Gaming owner | Week 1 |
| D5 | Which CRM or AMS is the insurance system of record? | Insurance owner | Week 1 |
| D6 | Is AI voice in scope at all? | Leadership, Counsel | Week 1 |
| D7 | Monthly platform-wide spending ceiling for the kill switch | Leadership | Week 1 |
| D8 | Dollar thresholds for T2 versus T4 ad-spend and budget moves | Leadership | Week 2 |
| D9 | Is US-only inference (1.1x) required? | Security lead, Counsel | Week 2 |
| D10 | Does YesFig buy leads (TrustedForm or Jornaya needed)? | Insurance owner | Week 2 |
| D11 | Is Medicare sold? | Insurance owner | Week 1 |
| D12 | Confirm the go/no-go thresholds (proposals, not published standards) | Leadership, PO | Week 4 |
| D13 | Buy LiteLLM Enterprise or use Portkey OSS? | Tech lead | Week 4 |
| D14 | Langfuse Cloud Pro or self-hosted? | Tech lead, Security lead | Week 2 |

### 2.2 Legal and regulatory (counsel)

| # | Item | Status in research | Who resolves |
|---|---|---|---|
| L1 | Whether an AI chatbot recommending a policy is unlicensed solicitation; AI "personalized quotes" and plan ranking | Unresolved; no state bulletin squarely addresses it | Counsel |
| L2 | Per-state unlicensed-employee rules beyond IA, LA, WA, PA, TX | Not verified | Counsel |
| L3 | Effective date of the October 2026 TCPA revocation order (reported November 25, 2026) | Not confirmed in the Federal Register | Counsel |
| L4 | FCC 24-84 NPRM on disclosure of AI-generated calls | Final action status not checked | Counsel |
| L5 | FCC lead-generator rules after the one-to-one vacatur | Not checked | Counsel |
| L6 | Utah "regulated occupation" coverage of insurance producers | Not confirmed | Counsel |
| L7 | Oregon and Washington chatbot bill numbers (Orrick lists "SB 1546" for both) | Needs verification | Counsel |
| L8 | Medicare call-recording retention under CY2027 (claimed 6 years vs 10) | Unverified secondary source | Counsel |
| L9 | Medicare TPMO beneficiary-data-sharing consent provision status | Not verified | Counsel |
| L10 | 2025 Marketplace Integrity and Affordability rule provisions and litigation | Not verified | Counsel |
| L11 | Whether CMS restricts automated tools on HealthCare.gov or EDE partner sites | Not confirmed | Counsel |
| L12 | Per-state producer record-retention periods (commonly 3–7 years) | Not verified | Counsel |
| L13 | Whether gaming companion or character bots fall under CA SB 243, NY Art. 47, OR/WA laws, Colorado HB 26-1263 | Inference only | Counsel |
| L14 | COPPA: may raw children's data be sent to an LLM vendor? | Not addressed | Counsel |
| L15 | State App Store Accountability Acts (Utah, Texas, Louisiana) status and injunctions | Not verified | Counsel |
| L16 | FTC click-to-cancel rule vacated (July 2025); ROSCA and state auto-renewal laws for subscriptions | Background knowledge, not verified | Counsel |
| L17 | CCPA ADMT applicability to lead scoring (compliance by January 1, 2027) | Inference | Counsel |
| L18 | Colorado SB 26-189 applicability and the possible xAI challenge | Pending | Counsel |
| L19 | Outcome of DOJ AI Litigation Task Force suits and any federal preemption statute | None found in 2026 | Counsel |
| L20 | Lead referral fees and gaming-to-insurance cross-sell | State by state | Counsel |
| L21 | Meta special ad category for insurance; Google Ads insurance policy | Not verified | Marketing owner, Counsel |
| L22 | Number of NAIC AI bulletin adopters (24 + DC per Mayer Brown; 25 unverified) and the NAIC AI model-law drafting | Partially verified | Security lead |
| L23 | Restrictive licenses (AutoGPT Platform, Dify, Inngest, Restate, n8n, Open WebUI, LobeHub) if any are proposed | Avoid unless reviewed | Counsel |

### 2.3 Vendor, pricing and technical items

| # | Item | Status in research | Who resolves |
|---|---|---|---|
| P1 | Stripe keys without the "Agent" tag reportedly stop working in December 2026 | Single source; verify | Backend |
| P2 | Composio 2026 pricing (overage quoted as $0.0003 per call or $4 per 1,000) | Sources conflict | Backend |
| P3 | EZLynx public API | Sources conflict | Insurance owner, Backend |
| P4 | HawkSoft partner API terms; AgencyBloc API docs; HealthSherpa EDE/API access for agencies; comparative-rater quoting APIs; Radiant/Ringy APIs | Not found | Insurance owner, Backend |
| P5 | MCP status for GoHighLevel, App Store Connect, Google Play Console, Search Console, Firebase, RingCentral | Not found | Backend |
| P6 | Google Analytics MCP read-only versus write tools | Sources conflict | Backend |
| P7 | Cloud Run memory rate, request-based rates, GKE free-tier credit | Unverified (fetch fallback) | DevOps |
| P8 | GCP rates sourced from search snippets (GKE Autopilot, Cloud SQL HA, Memorystore Standard M2 at $0.027/GiB-hour looks low) | Indicative | DevOps |
| P9 | Cloud Scheduler pricing (~$0.10 per job per month from memory) | Unverified | DevOps |
| P10 | Vertex AI Agent Engine 2026 rate (only a late-2025 rate found) | Unverified | DevOps |
| P11 | Per-bot, per-Chromium and per-emulator density; GCP nested-virtualization machine families | Unbenchmarked | Game-test engineer, DevOps |
| P12 | Headless Godot 4 client and server density; GUT headless status | Unbenchmarked | Game-test engineer |
| P13 | Maestro, Appium and Detox on React Native 0.86 new architecture; parallel iOS simulators per Mac | Not confirmed | Game-test engineer |
| P14 | Agones license cost (assumed none) | Not verified in notes | DevOps |
| P15 | Langfuse self-host enterprise license price | Not fetched | Tech lead |
| P16 | LiteLLM core license on the LICENSE file | Not checked | Tech lead |
| P17 | Helicone license (Apache-2.0 vs GPLv3) | Conflicting; not selected | Tech lead |
| P18 | Portkey acquisition by Palo Alto Networks; Oso Cloud ownership change | Reported; unverified | Tech lead |
| P19 | Arcade and Nango licenses; Zep Community Edition status; Firecrawl AGPL-3.0 | Prior knowledge only | Tech lead |
| P20 | promptfoo, DeepEval, Arize Phoenix, Braintrust licenses | Not verified | AI engineer |
| P21 | OpenTelemetry GenAI semantic conventions status | Not verified | DevOps |
| P22 | Vertex AI ZDR and HIPAA scope for Gemini 4 from Google's own documentation (AI Studio has no BAA per a third-party toolkit) | Third-party only | Security lead |
| P23 | BAA and ZDR availability for xAI, Together and other hosted open-weight providers | Not verified | Security lead |
| P24 | OpenAI computer-use model and price; GPT-6.x context windows | Not listed | AI engineer |
| P25 | Claude task budgets (beta) and Admin API spend limits (early-access preview) availability | Beta / preview | Tech lead |
| P26 | Deepgram and ElevenLabs voice pricing | Third-party figures | Insurance owner (if voice in scope) |
| P27 | Twilio MCP is docs-only; dialer and SMS provider choice | Open | Insurance owner, Backend |
| P28 | Paperclip HTTP adapter with a Python agent service | Not validated; the spike answers it | Tech lead |
| P29 | Benchmark figures (SWE-bench, OSWorld, tau-bench, Terminal-Bench) are aggregator-sourced | Use only as priors | AI engineer |
| P30 | Task-class token profiles, 1.35x overhead and 1.3x loading factor | Assumptions | AI engineer, PO |
| P31 | Sierra and Decagon pricing | Third-party, some from a competitor | PO |
| P32 | No published success or override thresholds from insurers or studios | Proposals only | PO |
| P33 | No peer-reviewed study validating LLM-persona churn predictions against real retention | Calibrate against live analytics | Gaming owner |

### 2.4 Inconsistencies found between the report and the research notes

These were resolved by following the report, as instructed. They are listed so reviewers can confirm.

| # | Inconsistency | Resolution in these docs |
|---|---|---|
| I1 | Golden-set size: 30–100 real tasks per role (routing section) versus 50–200 historical tasks for the offline eval (validation section) | [09](09-pilot-validation-plan.md): 30–100 routing set; 50–200 gate set |
| I2 | At 100 agents the report's low figures for Temporal and related services ($0.1k) and observability ($0.3k) are below its own unit estimates (Temporal ~$225; Langfuse Pro ~$411) | [07](07-cost-model.md) flags it; the low total still rounds to ~$12k |
| I3 | Headline says "$5k–26k per month at 30 agents"; the table total for low is ~$4.7k | Rounding; [07](07-cost-model.md) uses the table figures |
| I4 | Research notes put the MVP at $230k–$470k and the full rollout at $0.65M–$1.4M in one takeaway, but their own table (and the report) give $185k–$467k and $0.54M–$1.37M | Report figures used |
| I5 | Research notes suggest 3–5 pilot workflows; the report says 5–8 | Report (5–8) used |
| I6 | Research notes suggest Batch for nightly insurance lead scoring; the report says Batch is not HIPAA-eligible for insurance agents | Report used: no Batch for insurance data that may contain PHI |
| I7 | The consent ledger is scheduled in Phase 2, but governance requires it before agents touch customers, and the insurance pilot agent goes live in Phase 1 | [08](08-implementation-roadmap.md) limits the Phase 1 insurance agent to inbound channels, or pulls a minimal ledger into Sprint 4 |
| I8 | Phase 1 requires 4 consecutive weeks at target within weeks 4–12, alongside 2 weeks of shadow and 2–4 weeks live | [08](08-implementation-roadmap.md) counts weeks 8–12 (shadow plus live) and finishes the live step in early Phase 2 |
| I9 | The report credits memory plus context editing with a 39% eval gain, but the notes list context editing and web fetch as not HIPAA-eligible | [06](06-governance-compliance-approvals.md) notes that insurance agents in the HIPAA-ready org cannot use context editing or web fetch |
| I10 | The report's Temporal estimate omits the 10% support charge on pay-as-you-go | Included in [07](07-cost-model.md) breakdown |
