# Infrastructure, implementation timeline, team and non-LLM operating costs for the YesFig AI workforce platform (as of December 2026)

Research date: 2026-12-12. All prices are in USD and are list or on-demand prices unless noted. Many Google Cloud pricing pages were too large for the fetch tool, so several GCP rates come from search-result snippets of the official pages (cloud.google.com). Snippet-sourced rates are marked "(snippet)", and the report writer should treat them as indicative. Every estimate in the "Inferences" sections is my own arithmetic, and the assumptions are stated beside it.

## 1. Hosting architectures and current unit prices (GCP primary; AWS and Azure for reference)

### Takeaway
On GCP, the cheapest flexible option for 30 to 100 long-running agent workers is GKE Autopilot: about $0.054 per hour for a 1 vCPU / 2 GiB pod, or about $40 per agent per month if it runs always-on. Cloud Run (instance-based) costs about $0.079 per hour at the same size, about $58 per agent per month always-on, but it needs no cluster operations and fits the team's existing Cloud Build flow. Managed agent runtimes cost about 1.5x to 2.4x more per resource-hour and add lock-in: Vertex AI Agent Engine is about $0.12 per hour and AWS AgentCore x86 about $0.19 per hour. Before LLM tokens, compute is a small line item: about $0.6k to $6k per month for 30 to 100 agents.

### Cited Findings
**Cloud Run**
- Instance-based billing is $0.000018 per vCPU-second, which is about $0.0648 per vCPU-hour (snippet). — [Cloud Run pricing](https://cloud.google.com/run/pricing)
- The instance-based free tier is 240,000 vCPU-seconds and 450,000 GiB-seconds per month. It is aggregated per billing account (snippet). — [Cloud Run pricing](https://cloud.google.com/run/pricing)
- Flexible committed use discounts (CUDs) apply to Cloud Run: 28% off for a 1-year commitment and 46% off for a 3-year commitment (snippet). — [Compute flexible CUDs](https://docs.cloud.google.com/run/cud)
- A memory rate of about $0.000002 per GiB-second (instance-based) and request-based rates of $0.000024 per vCPU-second, $0.0000025 per GiB-second and $0.40 per million requests come only from the fetch tool's fallback (model training data). The live page did not render, so these rates are UNVERIFIED. — [Cloud Run pricing](https://cloud.google.com/run/pricing)

**GKE**
- The cluster management fee is $0.10 per cluster per hour in all modes. — [GKE pricing](https://cloud.google.com/kubernetes-engine/pricing)
- Autopilot general-purpose pods are billed on pod resource requests, not on node size. The on-demand rate is $0.0445 per vCPU-hour and $0.0049225 per GiB-hour (snippet). — [GKE pricing](https://cloud.google.com/kubernetes-engine/pricing)
- The Autopilot Spot vCPU rate appears to be $0.0133 per vCPU-hour (snippet; the column mapping is not fully certain). The Compute Flexible CUD rates are $0.03204 (1-year) and $0.02403 (3-year) per vCPU-hour. — [GKE pricing](https://cloud.google.com/kubernetes-engine/pricing); [community discussion](https://discuss.google.dev/t/understanding-gke-autopilot-pricing/157617)
- A free-tier credit of about $74.40 per billing account per month (covering roughly one cluster's fee) comes from the fetch tool's fallback only, so it is UNVERIFIED. — [GKE pricing](https://cloud.google.com/kubernetes-engine/pricing)

**Compute Engine**
- n2-standard-8 (8 vCPU, 32 GB) in us-central1 costs $0.3885 per hour on-demand and $0.1270 per hour Spot, per a third-party calculator. — [Holori n2-standard-8](https://calculator.holori.com/gcp/vm/n2-standard-8)
- Spot prices are dynamic and can change up to once every 30 days. — [Spot VM pricing](https://cloud.google.com/spot-vms/pricing)

**Vertex AI Agent Engine**
- Agent Engine Runtime is billed per vCPU-hour and per GiB-hour. Release notes list about $0.0994 per vCPU-hour and $0.0105 per GiB-hour (ReasoningEngine SKUs). That figure is from late 2025, and I found no 2026 rate sheet. — [Agent Builder release notes](https://docs.cloud.google.com/agent-builder/release-notes)
- Billing began March 4, 2025, and a free tier was later added for Agent Engine Runtime. — [Agent Builder release notes](https://docs.cloud.google.com/agent-builder/release-notes)
- The pricing page has been rebranded "Agent Platform pricing" / Gemini Enterprise Agent Platform. — [Agent Platform pricing](https://cloud.google.com/products/gemini-enterprise-agent-platform/pricing)

**AWS Bedrock AgentCore (reference)**
- Runtime (microVM v2) consumption rates are $0.1505 per vCPU-hour and $0.0199 per GB-hour on x86, and $0.1276 per vCPU-hour and $0.0169 per GB-hour on arm. Committed baselines are $0.1176 and $0.0156 (x86). — [AgentCore pricing](https://aws.amazon.com/bedrock/agentcore/pricing/)
- Gateway is $0.005 per 1,000 invocations. Memory long-term storage is $0.75 per 1,000 records per month, and retrieval is $0.50 per 1,000. Browser and Code Interpreter are $0.0895 per vCPU-hour. Observability is billed at CloudWatch rates. Policy is $0.000025 per authorization request. Evaluations cost $0.50 per 1,000 tasks. — [AgentCore pricing](https://aws.amazon.com/bedrock/agentcore/pricing/)

**Azure AI Foundry Agent Service (reference)**
- Hosted agents are metered on vCPU-hours and GiB-hours of container compute. Model tokens and tools are billed separately. Foundry-native prompt/workflow agents have "no additional charge" to create or run, and hosted agents can also run on your own AKS at AKS prices. Actual rates were shown as placeholders ("$-") in all cached copies. — [Foundry Agent Service pricing](https://azure.microsoft.com/en-us/pricing/details/foundry-agent-service/)

**Databases, cache, messaging, logging**
- Cloud SQL for PostgreSQL Enterprise is $0.0413 per vCPU-hour and $0.007 per GiB-hour at the "default" (non-HA) rate. The HA vCPU rate is $0.0826 per hour (snippet; region not confirmed as us-central1). — [Cloud SQL pricing](https://cloud.google.com/sql/pricing)
- Memorystore for Redis Basic M1 (1 to 4 GiB) is $0.049 per GiB-hour, and the Standard M2 (5 to 10 GiB) tier is listed at $0.027 per GiB-hour (snippet; this looks low for the Standard tier, so verify it). Commitments give 20% off for 1 year and 40% off for 3 years. Redis Cluster nodes cost from $0.1425 per hour for a 6.5 GB node. — [Memorystore for Redis pricing](https://cloud.google.com/memorystore/docs/redis/pricing); [Memorystore Cluster pricing](https://cloud.google.com/memorystore/cluster/pricing)
- Pub/Sub: the first 10 GiB of message delivery throughput per billing account per month is free, then $40 per TiB in all regions. — [Pub/Sub pricing](https://cloud.google.com/pubsub/pricing)
- Cloud Logging is $0.50 per GiB ingested (this includes 30 days of retention), plus $0.01 per GiB per month for longer retention. Whether a 50 GiB per project per month free tier applies to general log ingestion was ambiguous in the snippets. — [Google Cloud Observability pricing](https://cloud.google.com/products/observability/pricing)

**Supabase (comparison with Cloud SQL)**
- Plans: Pro from $25 per month, Team from $599 per month, Enterprise custom. Pro and Team include $10 per month of compute credit. — [Supabase pricing](https://supabase.com/pricing)
- Compute add-ons: Large (2 dedicated vCPU, 8 GB) $110 per month, XL (4 vCPU, 16 GB) $210, 2XL (8 vCPU, 32 GB) $410, 4XL (16 vCPU, 64 GB) $960. — [Supabase pricing](https://supabase.com/pricing)
- Egress: 250 GB included, then $0.09 per GB. PITR costs $100 per month per 7 days of retention. SOC 2 comes only on Team and Enterprise. HIPAA is a paid add-on on Team and Enterprise. — [Supabase pricing](https://supabase.com/pricing)

### Inferences
Assumptions: one agent worker = 1 vCPU and 2 GiB (an agent is mostly I/O-bound, waiting on LLM APIs). The month is 730 hours. Rates are on-demand us-central1, with no free tier or CUDs applied.

| Option | $/hour per agent (1 vCPU, 2 GiB) | Always-on $/agent/month | 30 agents/mo | 100 agents/mo | Notes |
|---|---|---|---|---|---|
| GKE Autopilot | 0.0445 + 2 x 0.0049 = $0.0543 | ~$40 | ~$1,190 + $73 cluster fee | ~$3,965 + $73 | Cheapest on-demand. Spot or CUD cuts 30-70%. Needs K8s skills. |
| Cloud Run (instance-based) | 0.0648 + 2 x 0.0072* = $0.0792 | ~$58 | ~$1,735 | ~$5,780 | *Memory rate unverified. Zero cluster ops. Uses Cloud Build already in place. Scale-to-zero means scheduled agents pay only while running. |
| Cloud Run, scheduled agents (8 active h/day) | $0.0792 | ~$19 | ~$570 | ~$1,900 | Likely the realistic pattern for "scheduled autonomous work". |
| Vertex AI Agent Engine | 0.0994 + 2 x 0.0105 = $0.1204 | ~$88 | ~$2,635 | ~$8,790 | Late-2025 rate. Managed sessions and memory. GCP lock-in. |
| AWS AgentCore (x86) | 0.1505 + 2 x 0.0199 = $0.1903 | ~$139 | ~$4,170 | ~$13,890 | Upper bound. It bills consumption, so idle I/O wait may cost less (not verified here). Leaves the GCP stack. |

- Recommended default: Cloud Run services (dashboard and API) plus Cloud Run jobs or a worker pool for agents in the pilot and 30-agent phases. Move agent workers and test-player fleets to GKE Autopilot when concurrency or long-running sessions make Cloud Run costlier or limiting, roughly at 50 to 100 agents or when simulated-player fleets start. Agent Engine is worth a bake-off for memory and session features, but its per-hour premium (~2.2x Autopilot) and lock-in argue against it as the core runtime.
- Core data-tier estimates (my arithmetic):
  - Cloud SQL Enterprise, 4 vCPU / 16 GiB: about $202 per month single-zone, about $400+ per month with HA, plus storage.
  - Supabase XL (same size): $210 compute plus $599 Team plan (needed for SOC 2), about $809 per month. Supabase is simpler if the team already uses it. Cloud SQL keeps everything inside GCP IAM and VPC, which suits an insurance company's compliance needs.
  - Memorystore 5 GiB: about $100 to $180 per month.
  - Pub/Sub: under $50 per month at expected message volumes (agents emit KB-to-MB scale messages).
- Non-LLM infrastructure total: about $1.5k to $3k per month at 30 agents and about $4k to $9k per month at 100 agents, excluding game test fleets (section 3) and observability SaaS (section 6). These figures assume moderate logging (about 200 to 500 GiB per month, or $100 to $250 at $0.50 per GiB).

### Gaps
- I could not render the live Cloud Run, GKE or Vertex pages to confirm 2026 rates or "last updated" dates. The Cloud Run memory rate, the Cloud Run L4 GPU price, Cloud Run jobs specifics and the GKE free-tier credit are unverified.
- I found no 2026 Vertex AI Agent Engine rate sheet (only late-2025 release notes), and no Azure Foundry hosted-agent per-vCPU rates (placeholders on the page).
- AlloyDB, Cloud Storage and internet egress prices were not retrieved.

## 2. Queues, event bus and schedulers for 100+ agents

### Takeaway
At 100 agents, messaging and orchestration cost very little: Pub/Sub at $40 per TiB, and Temporal Cloud at about $50 per million actions with no base fee on pay-as-you-go. The choice should rest on durability and operations, not price. Temporal (Cloud or self-hosted) gives durable, resumable multi-step agent workflows with human-approval waits built in. Pub/Sub plus Cloud Scheduler is the cheapest native choice for fan-out and cron.

### Cited Findings
- Temporal Cloud pay-as-you-go has no base fee, and support costs 10% of usage. The Business plan costs $500 per month minimum (or 10% of usage if greater) and includes 2.5M actions, 2.5 GB of active storage and 100 GB of retained storage, with a P0 response within 2 business hours. Enterprise and Mission Critical require an annual contract. — [Temporal pricing](https://temporal.io/pricing)
- Temporal actions are priced per million, tiered: $50 for the first 5M, $45 to 10M, $40 to 20M, $35 to 50M, $30 to 100M and $25 to 200M. Active storage is $0.042 per GB-hour and retained storage is $0.00105 per GB-hour. HA replicas double actions and storage. — [Temporal pricing](https://temporal.io/pricing)
- Pub/Sub costs $40 per TiB after the first 10 GiB per month. — [Pub/Sub pricing](https://cloud.google.com/pubsub/pricing)
- Memorystore (Redis, usable for Redis Streams or queues) is billed on provisioned GiB-hours (see section 1). — [Memorystore pricing](https://cloud.google.com/memorystore/docs/redis/pricing)
- On AWS, AgentCore Gateway (tool routing) costs $0.005 per 1,000 invocations. — [AgentCore pricing](https://aws.amazon.com/bedrock/agentcore/pricing/)

### Inferences
- Temporal volume estimate. Assumptions: 100 agents x 50 tasks per day x ~30 actions per task = 150k actions per day, about 4.5M per month.
  - Pay-as-you-go: about $225 per month plus about 10% support.
  - Business plan: $500 per month minimum (2.5M included, then about 2M x $50 = $100, so the $500 minimum likely binds), which buys a faster SLA.
  - At 30 agents (about 1.35M actions per month): about $70 per month pay-as-you-go.
- Self-hosted Temporal on GKE Autopilot needs a Postgres or Cassandra store and about 4 to 8 vCPU of services, so roughly $200 to $500 per month in infrastructure plus on-call effort. That is rarely cheaper than Temporal Cloud at this scale once engineer time is counted.
- Pattern that fits the stack:
  - Cloud Scheduler (cron) triggers Pub/Sub topics or Temporal schedules.
  - Temporal workflows hold per-agent task state, retries and "wait for human approval" signals.
  - Postgres is the system of record (tasks, costs, approvals).
  - Redis holds rate limits and budget counters (kill switch).
- NATS is a viable self-hosted alternative but adds operational work. I have no cost data for it.

### Gaps
- Cloud Scheduler pricing was not retrieved. From memory it is about $0.10 per job per month with 3 free jobs, which is unverified.
- No NATS / Synadia Cloud pricing and no Temporal self-host benchmark data were retrieved.

## 3. Isolated test environments and simulated game players (100 / 300 / 500 concurrent)

### Takeaway
Headless CPU bot players are cheap: about $1.40, $4.10 and $6.80 per hour for 100, 300 and 500 concurrent players on GKE Autopilot on-demand, under my assumed 0.25 vCPU / 0.5 GiB per bot. Full Android emulators cost 10x to 15x more: about $19, $58 and $97 per hour on-demand, or about $6, $19 and $32 per hour on Spot, at 2 emulators per n2-standard-8. The best design runs most player simulation headless against the game server or API, plus a small emulator fleet for UI or real-client checks.

### Cited Findings
- Autopilot bills pod requests: $0.0445 per vCPU-hour and $0.0049225 per GiB-hour on-demand, and about $0.0133 per vCPU-hour on Spot (snippet). — [GKE pricing](https://cloud.google.com/kubernetes-engine/pricing)
- n2-standard-8 in us-central1 costs $0.3885 per hour on-demand and $0.1270 per hour Spot (third-party). — [Holori](https://calculator.holori.com/gcp/vm/n2-standard-8)
- GCE allows nested virtualization by default unless an admin disables it. It needs a Haswell-or-later CPU platform. Container-Optimized OS does not expose /dev/kvm, so a custom image is needed. — [android-emulator-container-scripts README](https://github.com/dmgolembiowski/android-emulator-container-scripts/blob/master/cloud-init/README.MD)
- Google publishes prebuilt Android Emulator containers that run with `--device /dev/kvm`. Cuttlefish (AOSP virtual device) natively supports Google Cloud and requires KVM. — [Cuttlefish get started](https://source.android.com/docs/devices/cuttlefish/get-started); [Build your own cloud emulator](https://source.android.com/docs/automotive/start/avd/cloud_emulator)
- A community source says nested virtualization works but is not the most efficient path. Bare-metal avoids it, and without KVM the emulator falls back to slow ARM emulation. — [Gist on emulator in cloud](https://gist.github.com/WestonThayer/75a5098c8d38cb51a3a44ffe55a1e23c)

### Inferences
Assumptions:
- Headless bot = 0.25 vCPU / 0.5 GiB pod.
- Emulator = about 4 vCPU / 16 GB, so 2 per n2-standard-8 host. KVM through nested virtualization is required.
- Test campaign = 2 hours per day x 30 days = 60 hours per month.

| Concurrent players | Headless, Autopilot on-demand $/h | Headless $/mo (60 h) | Emulators, on-demand $/h | Emulators, Spot $/h | Emulators, Spot $/mo (60 h) |
|---|---|---|---|---|---|
| 100 | ~$1.36 | ~$82 | ~$19.4 | ~$6.4 | ~$380 |
| 300 | ~$4.08 | ~$245 | ~$58.3 | ~$19.1 | ~$1,145 |
| 500 | ~$6.79 | ~$407 | ~$97.1 | ~$31.8 | ~$1,905 |

- Headless Spot pricing could cut CPU cost by about 70% ($0.0133 vs $0.0445). The Spot memory rate was not retrieved.
- Isolation pattern: use one GKE namespace per test run, with a NetworkPolicy, ResourceQuota and TTL controller, deleted on completion. Ephemeral preview environments come from Cloud Build per PR. For real-time multiplayer game servers, Agones (open-source game-server orchestration on Kubernetes) adds no licence cost (not verified here), but it is only needed if YesFig's game has dedicated stateful servers.
- GPU-rendered clients would multiply costs further. Use them only for visual-regression sampling, not for hundreds of concurrent players.
- If tests run 24/7 rather than 2 hours per day, multiply the monthly columns by 12.

### Gaps
- No verified per-emulator density benchmark (emulators per vCPU) on GCE nested virtualization. The 2-per-host figure is an assumption, so a 1-day load test is needed.
- No GCE GPU (L4/T4) prices or Agones documentation were retrieved, and no published cost-per-simulated-player case study was found.

## 4. Implementation timelines and failure/abandonment evidence

### Takeaway
The evidence base is mostly surveys, not timeline case studies. It points one way: most agentic projects stall in pilot. Gartner predicts over 40% of agentic AI projects will be canceled by end-2027. MIT NANDA found about 95% of GenAI pilots with no measurable P&L impact. Gartner's December 2026 survey says 35% of organizations remain stuck in the pilot phase, and roughly 10% report agentic AI in production. Success correlates with workflow redesign, systems that learn and retain context, narrow high-ROI use cases and measured value proof. A phased plan (pilot 3-5 agents, then 30, then 100) gated on measured ROI fits this evidence.

### Cited Findings
- On June 25, 2025, Gartner predicted that over 40% of agentic AI projects will be canceled by end of 2027 due to "escalating costs, unclear business value or inadequate risk controls". It estimated only about 130 of thousands of "agentic" vendors are real ("agent washing"). The supporting poll was 3,412 webinar attendees in January 2025, a non-representative sample. — [Gartner press release](https://www.gartner.com/en/newsroom/press-releases/2025-06-25-gartner-predicts-over-40-percent-of-agentic-ai-projects-will-be-canceled-by-end-of-2027)
- Gartner (December 8, 2026): 35% of organizations remain "locked in the AI pilot phase" (AI confined to a few production areas), and 31% cite value-proof hurdles. The survey covered 298 I&O and AI leaders, with fieldwork June to August 2026. — [Gartner press release, Dec 2026](https://www.gartner.com/en/newsroom/press-releases/2026-12-08-gartner-says-35-percent-of-organizations-remain-locked-in-the-ai-pilot-phase); [CXOToday summary](https://cxotoday.com/ai/gartner-35-of-organizations-remain-locked-in-ai-pilot-phase-as-31-cite-value-proof-hurdles/)
- A Gartner 2026 insights abstract says about 10% of organizations have agentic AI in production and about 80% are "on a journey" (abstract only). — [Gartner document](https://www.gartner.com/en/documents/7582133)
- Gartner (September 30, 2025): only 15% of IT application leaders are considering, piloting or deploying fully autonomous agents. — [Gartner press release](https://www.gartner.com/en/newsroom/press-releases/2025-09-30-gartner-survey-finds-just-15-percent-of-it-application-leaders-are-considering-piloting-or-deploying-fully-autonomous-ai-agents)
- Gartner (August 26, 2025) predicts 40% of enterprise apps will feature task-specific agents by 2026, up from under 5% in 2025. — [Gartner press release](https://gartner.com/en/newsroom/press-releases/2025-08-26-gartner-predicts-40-percent-of-enterprise-apps-will-feature-task-specific-ai-agents-by-2026-up-from-less-than-5-percent-in-2025)
- MIT NANDA, "The GenAI Divide: State of AI in Business 2025" (July 2025): about 95% of organizations see no measurable P&L return on $30 to 40B of enterprise GenAI spend. Only 5% of custom tools reach production. The authors cite a "learning gap", meaning systems that do not retain feedback or adapt. Buyers who treat vendors like BPO partners do better. The authors call the results preliminary (300+ public initiatives plus interviews, January to June 2025). — [The Register](https://www.theregister.com/2025/08/18/generative_ai_zero_return_95_percent); [Virtualization Review](https://virtualizationreview.com/articles/2025/08/19/mit-report-finds-most-ai-business-investments-fail-reveals-genai-divide.aspx); [RCP Mag](https://rcpmag.com/articles/2025/08/25/only-1-in-20-ai-investments-deliver-roi.aspx)
- McKinsey State of AI 2025: 62% of respondents' organizations are at least experimenting with agents, and 23% are scaling an agentic system somewhere. In any single function, at most 10% are scaling. High performers (about 6%, with 5%+ of EBIT from AI) are about 3x more likely to scale agents and about 3x more likely to fundamentally redesign workflows. — [McKinsey State of AI 2025](https://www.mckinsey.com/capabilities/quantumblack/our-insights/the-state-of-ai-2025)
- McKinsey State of AI 2026: 40% of large organizations (over $1B revenue) report scaling AI agents, up from 27%. Smaller organizations are flat at 22%. High performers are still about 6%. — [McKinsey State of AI 2026](https://www.mckinsey.com/capabilities/quantumblack/our-insights/the-state-of-ai)
- Forrester's 2026 view: "Companies are chasing, few are catching" (title only reviewed). — [Forrester blog](https://forrester.com/blogs/the-state-of-agentic-ai-in-2026-companies-are-chasing-few-are-catching)

### Inferences
Proposed phased timeline (my synthesis; not from a single cited case study):

| Phase | Weeks | Scope | Exit gate |
|---|---|---|---|
| 0. Discovery and baselines | 0-4 | Pick 3-5 high-volume, measurable workflows (e.g. insurance support triage, QA test runs, daily reporting). Capture human baseline time and cost. Set up security review. | Baselines signed off. Data-access approval. |
| 1. Pilot platform (MVP core) | 4-12 | Orchestrator (Temporal or Pub/Sub), 3-5 agents, approval queue, cost ledger, basic dashboard, tracing (Langfuse), kill switch. | Agents hit pre-agreed success rate and cost per task for 4 consecutive weeks. |
| 2. Scale to ~30 | 12-24 | Shared knowledge base (pgvector), integration connectors, scheduled jobs, daily reports, RBAC/SSO, first simulated-player fleet (100 headless). | Go/no-go per agent (section 7). Total spend within budget. |
| 3. Harden for production | 24-36 | SLOs, runbooks, audit logs, DR, pen test, GKE migration of workers, 300-500 simulated players. | SOC 2-style control evidence. Incident drills passed. |
| 4. Scale to 100+ | 36-52 | Add agents only where per-agent ROI is proven. Agent templates and self-service onboarding. | Portfolio ROI review each quarter. |

- MVP (pilot plus about 30 agents with a dashboard) takes about 4-6 months. Full rollout to 100+ with production hardening takes about 9-12 months. This matches the boss's framing. "Initial agent count validated through testing" means phase 2 may stop well below 30 if per-agent ROI fails.
- Distinguishing factors from the evidence:
  - workflow redesign rather than bolt-on (McKinsey)
  - feedback loops and memory (MIT "learning gap")
  - narrow use cases with clear ROI (Gartner)
  - cost and risk controls from day one (Gartner's three cancellation causes)

### Gaps
- I found no rigorous public case study giving week-by-week timelines for a 30-to-100-agent internal platform. The timeline above is an inference.
- I did not access BCG 2025-2026 agent surveys or the MIT NANDA PDF directly. MIT figures come from press coverage.

## 5. Team composition, build cost, and buy-vs-build comparison

### Takeaway
A 5-6 FTE core team builds the 4-6 month MVP. Estimated cost is about $230k to $470k, depending on how much of the team is offshore or contractors versus US hires. A 9-12 month full rollout with about 7 FTE costs about $0.65M to $1.4M. Commercial agent platforms price per action or outcome: Agentforce about $0.10 per action, Copilot Studio $0.01 per credit, and Sierra and Decagon in the six figures per year. They fit customer-support agents but do not cover internal game-testing fleets, which supports a hybrid approach: buy for insurance customer support, build the internal workforce platform.

### Cited Findings
**US salary benchmarks**
- BLS: software developers' median pay is $133,080 per year (May 2024; a Quick Facts box shows $131,450 or $63.20 per hour). Software QA analysts and testers earn $102,610. These figures are 2024 data and somewhat dated. — [BLS OOH Software Developers](https://www.bls.gov/ooh/computer-and-information-technology/software-developers.htm)
- Levels.fyi US median total comp: AI Engineer $155,000. Machine Learning Engineer $145,000 (snapshot August 2026). Applied AI Engineer $250,000 (October 2026). Senior AI engineer benchmark $382k median ($327k to $434k middle band, data November 2025 to May 2026, big-tech skewed). — [Levels.fyi AI Engineer](https://www.levels.fyi/t/software-engineer/title/ai-engineer); [Levels.fyi benchmark](https://www.levels.fyi/benchmark/roles/ai-engineer); [Levels.fyi Applied AI Engineer](https://www.levels.fyi/t/software-engineer/title/applied-ai-engineer)
- Salary.com reports an AI engineer average of $113,349 (June 2026). Talent.com reports a median of $130,175. — [Salary.com](https://www.salary.com/research/salary/hiring/artificial-intelligence-engineer-salary); [Talent.com](https://www.talent.com/en/salary?job=AI+Engineer)

**Offshore and nearshore rates (vendor and recruiter sources; vary widely)**
- Latin America is about $25 to $85 per hour (senior $50 to $85), or $35 to $75 per hour (2026). Lemon.io's marketplace average is $39 per hour. — [Index.dev LATAM rates](https://www.index.dev/blog/latam-developer-hourly-rates); [Lemon.io salary report](https://lemon.io/salary-report/)
- Eastern Europe is about $25 to $85 or $40 to $85 per hour. Lemon.io puts seniors at $39 to $42 per hour. — [Full Scale](https://fullscale.io/offshore-developer-rates-by-country/); [Lemon.io](https://lemon.io/salary-report/)
- Philippines / South-East Asia is about $25 to $60 per hour. Lemon.io places the Philippines below Eastern Europe and LATAM. — [DistantJob](https://distantjob.com/?p=125574); [Lemon.io Philippines](https://lemon.io/rate-calculator/philippines/)

**Commercial platforms**
- Salesforce Agentforce:
  - Flex Credits cost $500 per 100k credits, and an action uses 20 credits ($0.10).
  - Conversations cost $2 each.
  - The Agentforce User License is $5 per user per month and requires Flex Credits.
  - An unmetered employee add-on is $150 per user per month.
  - — [Agentforce pricing](https://www.salesforce.com/agentforce/pricing/); [Salesforce press release, May 2025](https://www.salesforce.com/news/press-releases/2025/05/15/agentforce-flexible-pricing-news/)
- Microsoft Copilot Studio costs $200 per tenant per month for 25,000 Copilot Credits (no rollover), or $0.01 per credit pay-as-you-go. — [Copilot Studio pricing](https://www.microsoft.com/en-us/microsoft-365-copilot/pricing/copilot-studio); [Licensing guidance](https://www.microsoft.com/licensing/guidance/microsoft-copilot-studio)
- Sierra uses custom, outcome-based pricing (pays on resolution, with per-conversation billing for simple interactions). Third-party estimates put it at about $1 to $2.50 per resolution and $150k to $350k+ per year. These figures are unconfirmed by Sierra and some come from competitors. — [Sierra blog](https://sierra.ai/de/blog/outcome-based-pricing-for-ai-agents); [Fin.ai on Sierra pricing](https://fin.ai/learn/sierra-ai-pricing)
- Decagon charges per conversation (most customers) or per resolution, on top of a reported $50k annual platform fee. Total annual cost is estimated at $95k to $590k+ (Vendr median about $386k, via a competitor's page). — [Decagon on pricing](https://decagon.ai/resources/pricing-ai-agent); [Fin.ai on Decagon](https://fin.ai/learn/decagon-ai-pricing)
- Fin (Intercom) advertises $0.99 per outcome. — [Fin.ai](https://fin.ai/learn/sierra-vs-decagon-vs-ada)

### Inferences
Roles for the MVP (FTE):
- Tech lead / agent architect: 1
- AI/agent engineer: 1-2
- Backend (Python/TS): 1
- Frontend (Next.js dashboard): 1
- DevOps/SRE (GCP, GKE, Cloud Build): 0.5
- QA / game-test automation engineer: 0.5-1
- Security/compliance (fractional; insurance data): 0.25
- Product owner: 0.5

Total: about 5.75-7 FTE.

Cost assumptions:
- US blended base about $150k (BLS $133k for developers, Levels.fyi $145k-$155k for AI/ML engineers).
- Fully loaded multiplier 1.3 (benefits, taxes, equipment; my assumption, not sourced), giving about $16.3k per FTE-month.
- Offshore contractors at about $50 per hour x 160 hours = $8k per FTE-month (mid-range of the cited bands).

| Scenario | MVP (5.75 FTE x 5 mo) | Full rollout (7 FTE x 12 mo, cumulative incl. MVP) |
|---|---|---|
| All US, loaded | ~$467k | ~$1.37M |
| Hybrid (US lead, AI engineer and PO; rest offshore) | ~$330k | ~$0.95M |
| Mostly offshore/contract ($40-60/h) | ~$185k-$275k | ~$0.54M-$0.81M |

- Add a 15-20% contingency. Also budget the LLM API cost of build-time testing, which another researcher covers.
- Run-phase staffing after go-live: about 2-3 FTE for platform maintenance, agent tuning and on-call (about $0.25M-$0.6M per year depending on location).
- Buy-vs-build cost comparison:
  - At $0.10 per action, an agent doing 2,000 actions per day costs about $6k per month on Agentforce, before Salesforce licences. That exceeds the self-built per-agent compute ($20-$60 per month) by roughly 100x. LLM tokens are still extra in the self-build case.
  - Commercial platforms avoid build cost but do not cover simulated game players, custom GitHub/Cloud Build integrations or cross-company dashboards.
  - Recommendation: build the core workforce platform. Optionally evaluate Sierra, Decagon or Fin for the insurance customer-facing support channel, where outcome pricing ($1-$2.50 per resolution) and compliance tooling may beat self-build.

### Gaps
- No Relevance AI or Lindy pricing was retrieved this session.
- No authoritative 2026 salary data by role for DevOps, frontend or product owner. No Glassdoor or Payscale data was retrieved.
- The fully-loaded multiplier is an assumption.
- Sierra and Decagon numbers are third-party estimates, some from a competitor (Fin).

## 6. Monitoring, operations, SLOs, kill switches, observability stack cost

### Takeaway
Observability SaaS for 100 agents is modest: Langfuse Pro is about $200-$500 per month at a few million trace units, and Grafana Cloud Pro is $19 per month plus usage. The operational controls matter more than tool cost: per-agent budgets with hard stops, global and per-agent kill switches, approval gates for irreversible actions, and SLOs on task success and latency.

### Cited Findings
- Langfuse Cloud plans:
  - Hobby: free, 50k units, 30-day access.
  - Core: $29 per month, 100k units, 90 days.
  - Pro: $199 per month, 100k units, 3 years.
  - Teams add-on: +$300 per month.
  - Enterprise: $2,499 per month.
  - Overage per 100k units: $8 (to 1M), $7 (to 10M), $6.50 (to 50M), $6 (50M+).
  - Self-hosting the open-source version is free.
  - — [Langfuse pricing](https://langfuse.com/pricing)
- Grafana Cloud:
  - Pro is "from $19/month + usage".
  - Metrics cost $6.50 per 1k series (volume discounts from July 1, 2026).
  - Logs cost $0.05 per GB processed, $0.40 per GB written and $0.10 per GB retained.
  - Included allowances (10k series; 50 GB logs, traces and profiles) were inconsistent across snippets.
  - — [Grafana pricing](https://grafana.com/pricing/); [Grafana support plans](https://grafana.com/support/plans/); [Volume discounts docs](https://grafana.com/docs/grafana-cloud/platform/pricing-and-usage/volume-discounts/)
- Cloud Logging costs $0.50 per GiB ingested, with 30 days included. — [Google Cloud Observability pricing](https://cloud.google.com/products/observability/pricing)
- AWS AgentCore observability is billed at CloudWatch rates. AgentCore Policy provides per-request authorization at $0.000025 per request (a managed guardrail/permission layer). — [AgentCore pricing](https://aws.amazon.com/bedrock/agentcore/pricing/)
- Gartner names "inadequate risk controls" and "escalating costs" as top causes of agentic project cancellation. — [Gartner](https://www.gartner.com/en/newsroom/press-releases/2025-06-25-gartner-predicts-over-40-percent-of-agentic-ai-projects-will-be-canceled-by-end-of-2027)

### Inferences
- Langfuse volume estimate. Assumptions: 100 agents x 50 tasks per day x 20 observations = about 3M units per month. Pro costs $199 + 9 x $8 + 20 x $7 = about $411 per month, or $711 with the Teams add-on (SSO/RBAC). At 30 agents: about $199 + 8 x $8 = about $263 per month. Self-hosted Langfuse on GKE (Postgres, ClickHouse, Redis, S3) likely costs $300-$700 per month in infrastructure plus operations time (assumption, not sourced).
- Total observability budget: about $300-$1,200 per month (Langfuse + Cloud Logging + Grafana or Cloud Monitoring).
- Suggested SLOs, per agent class (to be set from pilot baselines; these are illustrative, not sourced):
  - task success rate ≥ 90% on eval set
  - human-override rate ≤ 10%
  - p95 task latency within the agreed window
  - scheduled-job on-time start ≥ 99%
  - cost per task ≤ budget
  - zero unapproved irreversible actions
- Kill switches:
  - A global feature flag (Redis or Postgres) checked before every LLM or tool call.
  - Per-agent daily and monthly budget caps enforced by a cost ledger, with hard stop plus alert.
  - Temporal workflow cancel/terminate.
  - Revoking an agent's service account.
  - GCP budget alerts with Pub/Sub-triggered automatic shutdown.
- Runbooks to cover: runaway loop or cost spike, bad output reaching customers, credential leak, provider outage (fallback model), stuck approvals, and simulated-player fleet not tearing down.

### Gaps
- No published industry-standard SLO set for AI agents was found. The SLOs above are proposals.
- No Langfuse self-host enterprise licence price (the page links to /pricing-self-host, which was not fetched).
- GCP budget-alert automation pricing was not retrieved (believed free).

## 7. Validating the initial agent count through performance and cost testing

### Takeaway
Treat the "30 agents" target as a hypothesis. Each candidate agent must beat its human baseline on cost per completed task at an acceptable quality and override rate during a 4-8 week shadow-then-live pilot. Scale only the agents that pass, so the initial count is whatever number clears the gate. This matches Gartner's advice to pursue agents only where ROI is clear and McKinsey's finding that value comes from redesigned workflows.

### Cited Findings
- Gartner recommends pursuing agentic AI only where it delivers clear value or ROI. 31% of organizations cite difficulty proving value as a hurdle (2026). — [Gartner 2025](https://www.gartner.com/en/newsroom/press-releases/2025-06-25-gartner-predicts-over-40-percent-of-agentic-ai-projects-will-be-canceled-by-end-of-2027); [CXOToday on Gartner Dec 2026](https://cxotoday.com/ai/gartner-35-of-organizations-remain-locked-in-ai-pilot-phase-as-31-cite-value-proof-hurdles/)
- High performers are about 3x more likely to redesign workflows and to scale agents. — [McKinsey State of AI 2025](https://www.mckinsey.com/capabilities/quantumblack/our-insights/the-state-of-ai-2025)
- Outcome-based vendors (Sierra, Decagon) charge per resolution, and Decagon notes that defining a "successful outcome" is itself hard. This shows that the outcome definition must be fixed before measuring ROI. — [Decagon](https://decagon.ai/resources/pricing-ai-agent); [Sierra](https://sierra.ai/de/blog/outcome-based-pricing-for-ai-agents)
- AgentCore Evaluations ($0.50 per 1,000 tasks) shows that managed eval harnesses are becoming standard platform components. — [AgentCore pricing](https://aws.amazon.com/bedrock/agentcore/pricing/)

### Inferences
Pilot design (my proposal):
1. Baseline (2 weeks): for each candidate task, measure human minutes per task, volume per week, error or rework rate, and loaded hourly cost.
2. Offline eval (1-2 weeks): 50-200 historical tasks per agent, graded by rubric or LLM-judge plus human spot check. Measure success rate, tokens and cost per task.
3. Shadow mode (2 weeks): the agent runs in parallel and humans still do the work. Compare outputs.
4. Live with approvals (2-4 weeks): the agent acts and a human approves. Track the override and edit rate, plus approval time (the hidden human cost).

Metrics per agent:
- task success rate
- human-override or edit rate
- cost per completed task = (LLM + compute + tools + human review minutes x hourly rate) / successful tasks
- net hours saved per week
- incidents

Go/no-go thresholds (illustrative):
- Success ≥ 85-90% on eval and live.
- Override ≤ 10-15%.
- Fully loaded cost per completed task ≤ 50% of the human baseline.
- Zero severe incidents.
- Payback of the agent's build effort within 6-12 months.

Agent count: run 5-8 candidate agents in the pilot and expect perhaps half to pass (my assumption, consistent with the high failure rates cited above). Then add agents in batches of 5-10 per month, each with its own gate. Total and per-agent cost dashboards (cost ledger plus Langfuse) supply the evidence for each batch.

Load testing:
- Before going from 30 to 100, run a synthetic load test: N agents x peak schedule concurrency. Check LLM rate limits (TPM/RPM), Postgres connections, queue lag and monthly cost projection.
- The infrastructure cost tables above show compute is not the constraint. LLM throughput limits and human-approval bandwidth are.

### Gaps
- No published benchmark of agent "success rate" or "override rate" thresholds from insurers or game studios was found. The thresholds above are proposals.
- No peer-reviewed per-agent ROI methodology for multi-agent workforces was retrieved.
