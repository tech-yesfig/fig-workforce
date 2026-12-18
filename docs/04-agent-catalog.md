# Agent Catalog

**Status: draft for review, December 2026.** Source of truth: [research report](../reports/YesFig%20AI%20workforce%20platform.md). The department structure (30 agents in seven departments), the model-routing matrix, the T0-T4 tiers and the legal limits come from the report. **Per-agent model choices, triggers, tools, KPIs, owners and IDs are proposed** and must be validated by each agent's golden set and pilot (see [09-pilot-validation-plan.md](09-pilot-validation-plan.md)).

Related: [02-architecture.md](02-architecture.md) (tickets, gateways, data classes), [05-game-testing-platform.md](05-game-testing-platform.md) (gaming agents' fleet), [06-governance-compliance-approvals.md](06-governance-compliance-approvals.md) (tiers in legal detail), [07-cost-model.md](07-cost-model.md).

---

## 1. How to read this catalog

### 1.1 Approval tiers (from the report)

| Tier | Meaning | Examples |
|---|---|---|
| T0 | Autonomous | Reads, internal drafts |
| T1 | Autonomous with sampled post-hoc review | Internal posts, ticket updates |
| T2 | One approver | Outbound customer email or SMS, CRM bulk edits, small ad-spend changes, code merges |
| T3 | Licensed producer, license checked for the state and line | Anything that quotes, recommends, enrolls or changes a policy; ACA and Medicare communications |
| T4 | Two people | Payments, large budget moves, production database writes, permission changes |

Each agent lists its **autonomous ceiling** (the highest tier it may act on without a human) and **actions requiring approval** (with tier). The policy engine assigns tiers; agents cannot lower them.

### 1.2 Model tiers and cost classes

Model choices follow the report's department routing matrix. Each agent also has a **cost class** used in the report's cost model, which assumes a 30-agent fleet of 8 light Haiku agents (A), 14 standard Sonnet agents (B), 5 heavy Opus agents (C) and 3 computer-use QA agents (D). The proposed assignments below reproduce that 8/14/5/3 mix exactly.

| Class | Model | Assumed task profile in the cost model |
|---|---|---|
| A Light | Haiku 5.5 | Triage, support reply, lead score: about $0.002 per task |
| B Standard | Sonnet 5.5 | Content draft, research brief, finance analysis: about $0.19 per task with caching |
| C Heavy | Opus 5.5 | Code review, security, heavy reasoning: about $1.48 per task with caching |
| D Computer-use QA | Sonnet 5.5 + computer use (Haiku on state JSON for volume) | About $0.98 per 100-step session |

Agents in the Insurance department run in the **HIPAA-ready Claude organization** (synchronous, Haiku/Sonnet/Opus 5.5 only, no Batch); all others run in the **standard organization**.

### 1.3 Data access classes

From [02-architecture.md](02-architecture.md#73-data-classes): **C4** health/highly sensitive, **C3** policy, **C2** contact/lead, **C1** public, **G** gaming (children's data in a separate domain), **I** internal business data (proposed addition).

### 1.4 Shared tools

Every agent gets the first-party **control-plane MCP server** (read its queue, comment, create tickets for allowed agents, request approval) and **KB search** limited by its data classes. These are not repeated below.

### 1.5 Pilot agents

The report's suggested pilot set (one per department, high-volume and measurable) is marked **[Pilot]**: EXE-01, GAM-02, MKT-03, INS-02, ENG-01, FIN-02, BD-02.

---

## 2. Roster summary

| ID | Agent | Dept | Cost class | Primary model (proposed) | Autonomous ceiling | Human owner role (proposed) |
|---|---|---|---|---|---|---|
| EXE-01 | Operations [Pilot] | Executive | A | Haiku 5.5 | T1 | Head of Operations |
| EXE-02 | Task Delegation | Executive | B | Sonnet 5.5 | T1 | Head of Operations |
| EXE-03 | Performance Monitoring | Executive | A | Haiku 5.5 | T1 | AI program lead |
| GAM-01 | Autonomous Gameplay | Gaming | D | Haiku 5.5 (state) / Sonnet 5.5 + computer use | T0 (test env) | Game producer |
| GAM-02 | Bug Detection (QA lead) [Pilot] | Gaming | D | Sonnet 5.5 (Batch) | T1 | QA lead / game producer |
| GAM-03 | Player Simulation | Gaming | D | Haiku 5.5 (state) / Sonnet 5.5 | T0 (test env) | Game producer |
| GAM-04 | Difficulty Testing | Gaming | A | Haiku 5.5 | T0 | Lead game designer |
| GAM-05 | Game Design | Gaming | B | Sonnet 5.5 | T1 | Lead game designer |
| GAM-06 | Monetization | Gaming | B | Sonnet 5.5 | T0 | Game producer + compliance lead |
| GAM-07 | Competitor Research | Gaming | B | Sonnet 5.5 + web search | T0 | Head of Games |
| GAM-08 | Player Retention | Gaming | B | Sonnet 5.5 | T1 | Game producer |
| MKT-01 | Social Media | Marketing | B | Sonnet 5.5 | T0 | Marketing lead |
| MKT-02 | Paid Ads | Marketing | B | Sonnet 5.5 | T0 | Marketing lead |
| MKT-03 | SEO [Pilot] | Marketing | B | Sonnet 5.5 (Batch for bulk) | T1 | Marketing lead |
| MKT-04 | Content | Marketing | B | Sonnet 5.5 | T0 | Marketing lead |
| MKT-05 | Email Marketing | Marketing | B | Sonnet 5.5 | T0 | Marketing lead |
| INS-01 | Lead Generation | Insurance | A | Haiku 5.5 | T0 | Insurance agency principal |
| INS-02 | Customer Qualification [Pilot] | Insurance | A | Haiku 5.5 | T1 | Insurance agency principal |
| INS-03 | Follow-ups | Insurance | A | Haiku 5.5 | T0 | Insurance agency principal |
| INS-04 | Customer Support | Insurance | A | Haiku 5.5 | T1 | Insurance agency principal |
| ENG-01 | Code Review [Pilot] | Engineering | C | Opus 5.5 (high effort) | T1 | Tech lead |
| ENG-02 | Testing | Engineering | C | Opus 5.5 (high effort) | T1 | Tech lead |
| ENG-03 | Security | Engineering | C | Opus 5.5; Fable 5.2 for audits | T1 | Security and compliance lead |
| ENG-04 | Website | Engineering | C | Opus 5.5 (high effort) | T1 | Tech lead / web owner |
| FIN-01 | Revenue | Finance | B | Sonnet 5.5 + code execution | T0 | Finance lead |
| FIN-02 | Expenses [Pilot] | Finance | A | Haiku 5.5 | T0 | Finance lead |
| FIN-03 | Profitability | Finance | B | Sonnet 5.5 + code execution | T0 | Finance lead |
| BD-01 | Partnerships | BizDev | B | Sonnet 5.5 + web search | T0 | Head of BizDev |
| BD-02 | Market Research [Pilot] | BizDev | C | Opus 5.5 lead + Sonnet 5.5 subagents | T0 | Head of BizDev |
| BD-03 | Growth | BizDev | B | Sonnet 5.5 | T0 | Head of BizDev |

Class totals: A = 8, B = 14, C = 5, D = 3 (matches the report's cost model).

```mermaid
flowchart TB
    EXE01[EXE-01 Operations] --> EXE02[EXE-02 Delegation]
    EXE03[EXE-03 Performance] -.monitors.-> ALL[All agents]
    EXE02 --> GAM[Gaming 8]
    EXE02 --> MKT[Marketing 5]
    EXE02 --> INS[Insurance 4]
    EXE02 --> ENG[Engineering 4]
    EXE02 --> FIN[Finance 3]
    EXE02 --> BD[BizDev 3]
```

---

## 3. Executive Management (3)

### EXE-01 Operations Agent [Pilot]

| Field | Value |
|---|---|
| Mission | Turn incoming work into well-formed tickets and run the daily operating rhythm, including the company daily report. |
| Key tasks | Triage Slack requests, email and webhooks into tickets with acceptance criteria, budget and data classes; deduplicate requests; keep the routine calendar; produce the daily company digest with `DailyReportWorkflow`; escalate items no agent can handle. |
| Triggers / schedule | Event: new inbound request or webhook. Schedule: triage sweep every 30 minutes in business hours; daily digest at 07:00 company time. |
| Tools (MCP) | Control plane; Slack (official server); Brevo (digest email); reporting views (read-only aggregate SQL views); Google Workspace (developer preview, read-only, optional). |
| Data access | I (aggregates), C1. No raw C2-C4. |
| Model | Haiku 5.5 for triage; Sonnet 5.5 for the digest narrative; Opus 5.5 for board-level documents. Class A. |
| Autonomy | Ceiling T1 (ticket creation, internal Slack posts with sampled review). Nothing external. |
| KPIs | Triage routed to the correct department; share of tickets with complete acceptance criteria; median time from request to ticket; digest delivered on time (target at least 99%, matching the scheduled-job SLO in the notes). |
| Delegates to / receives from | Delegates to EXE-02. Receives from humans, webhooks and every agent's run data. |
| Human owner | Head of Operations. |

### EXE-02 Task Delegation Agent

| Field | Value |
|---|---|
| Mission | Assign every ticket along the org chart, split large work into child tickets, and keep queues moving. |
| Key tasks | Assign unassigned tickets by department, capability and queue depth; split work into child tickets with carved-out budgets; set priorities; reassign stalled tickets; route cross-department requests; write the weekly operating plan. |
| Triggers / schedule | Event: ticket created without assignee, ticket blocked, lock expired. Schedule: queue rebalance every 15 minutes; weekly plan on Monday. |
| Tools (MCP) | Control plane (assign, create child, reprioritize, read queues); Slack. |
| Data access | I (ticket metadata and summaries). Does not read C3/C4 ticket bodies; regulated tickets are routed by metadata only. |
| Model | Sonnet 5.5; Opus 5.5 for plans. Class B. |
| Autonomy | Ceiling T1 (internal ticket updates). Reassigning a ticket away from a human assignee: T2. |
| KPIs | Reassignment rate after first assignment; time to assignment; number of stalled tickets older than their SLA; queue balance across agents. |
| Delegates to / receives from | Delegates to all department agents. Receives from EXE-01, humans and agents that create child tickets. |
| Human owner | Head of Operations. |

### EXE-03 Performance Monitoring Agent

| Field | Value |
|---|---|
| Mission | Watch quality, cost and service levels for every agent and flag problems before owners notice. |
| Key tasks | Read `agent_runs`, `cost_ledger` and approvals; flag SLO breaches, cost anomalies (any key above 3x its 7-day average), stalled tickets and rising override rates; publish weekly per-agent scorecards; assemble go/no-go evidence for the pilot gates and the quarterly portfolio review. |
| Triggers / schedule | Hourly checks; daily section of the digest; weekly scorecards on Monday. |
| Tools (MCP) | Reporting views (read-only); Langfuse API (read); control plane; Slack. |
| Data access | I (aggregate metrics only). |
| Model | Haiku 5.5 for checks and summaries; Sonnet 5.5 for weekly analysis. Class A. |
| Autonomy | Ceiling T1 (flags, tickets, internal posts). Requesting a pause of another agent: T2 (department owner approves). Automatic budget stops and kill switches are code, not this agent. |
| KPIs | Time to detect anomalies; false-alert rate; share of breaches flagged before the owner reported them; scorecards on time. |
| Delegates to / receives from | Creates tickets for EXE-02 and department owners. Reads data from all agents. |
| Human owner | AI program lead (product owner). |

---

## 4. Gaming (8)

All gaming agents work only in test environments and the game test lab. Monetization and retention agents carry the most legal risk of any gaming role: they must be gated on player age, must never target minors with personalized offers, and must get human approval for any new price point or offer type (amended COPPA; FTC HoYoverse settlement; Colorado HB 26-1263 from January 1, 2027). See [05-game-testing-platform.md](05-game-testing-platform.md) for the fleet each agent uses.

### GAM-01 Autonomous Gameplay Agent

| Field | Value |
|---|---|
| Mission | Play every YesFig game build through its agent bridge to verify core flows and explore for problems. |
| Key tasks | Run flow-completion sessions on each new build with an LLM planner over state JSON and scripted or RL executors for frame-level input; run a few vision or computer-use sessions per build for UX; maintain the state-coverage map and target unvisited states; write a session report per build. |
| Triggers / schedule | Event: new test build from Cloud Build or GitHub. Schedule: nightly regression per game. On request from game developers. |
| Tools (MCP) | Game lab (start and stop `GameTestRunWorkflow`, fetch results); game bridge (get_state, act, set_seed, snapshot/restore); GitHub (read builds and changelogs). |
| Data access | G (fixture data only). |
| Model | Haiku 5.5 on game-state JSON; Sonnet 5.5 + computer use for pixel runs; Opus 5.5 on stuck states. Class D. |
| Autonomy | Ceiling T0 inside test environments. No production access. |
| KPIs | Flow completion rate per build; state coverage per build; sessions per build; cost per session; time from build to report. |
| Delegates to / receives from | Sends anomalies to GAM-02 and level data to GAM-04. Receives work from EXE-02, CI and game developers. |
| Human owner | Game producer. |

### GAM-02 Bug Detection Agent (QA lead) [Pilot]

| Field | Value |
|---|---|
| Mission | Turn raw test events into verified, deduplicated bug tickets with repro steps. |
| Key tasks | Consume oracle events (crashes, invariant violations, softlocks, visual flags); cluster by stack-trace hash and location; replay each cluster's seed and input log headless to filter false positives (TITAN saw about 30%); write tickets with repro steps and a video clip; deduplicate against open issues; track regressions. Pilot scope: fig-tower's web build. |
| Triggers / schedule | Event: test run finished. Schedule: nightly batch write-up. |
| Tools (MCP) | Game lab (events, replay, clips); GitHub or Linear (create and update issues); Sentry (read). |
| Data access | G (test data). |
| Model | Sonnet 5.5 through the Batch API for ticket write-ups; Opus 5.5 for hard clusters; Haiku 5.5 for sampled-frame sweeps. Class D. |
| Autonomy | Ceiling T1 (filing and updating internal issues, sampled review by QA). |
| KPIs | Share of filed tickets confirmed by humans; duplicate rate; replay-confirmation rate; time from run end to ticket; severity agreement with human triage. |
| Delegates to / receives from | Receives from GAM-01, GAM-03 and CI test runs. Files issues for game developers; may create tickets for ENG-02 (missing tests). |
| Human owner | QA lead or game producer. |

### GAM-03 Player Simulation Agent

| Field | Value |
|---|---|
| Mission | Run fleets of persona-driven simulated players for load, economy and experience testing. |
| Key tasks | Configure the bot pyramid and persona mix for each run; run 100-500 player fleets; collect think-aloud feedback from 10-20 LLM personas per build; compute the simulated churn proxy; report server load metrics (tick budget, errors). |
| Triggers / schedule | Schedule: weekly per game; pre-release. On request from GAM-05, GAM-06 and GAM-08. |
| Tools (MCP) | Game lab; game bridge; analytics (read). |
| Data access | G (synthetic). |
| Model | Haiku 5.5 for state-JSON players; Sonnet 5.5 for think-aloud personas and computer-use UX checks. Class D. |
| Autonomy | Ceiling T0 in test environments. Proposed: any single run projected above a per-run cost cap needs T2 approval from the game producer. |
| KPIs | Fleet cost per run against estimate; clean teardown rate; server tick budget held; usefulness of persona feedback as rated by the design owner. |
| Delegates to / receives from | Feeds GAM-04, GAM-05, GAM-06, GAM-08. Receives requests from them and EXE-02. |
| Human owner | Game producer. |

### GAM-04 Difficulty Testing Agent

| Field | Value |
|---|---|
| Mission | Measure difficulty curves and flag levels outside their target bands. |
| Key tasks | Run Monte Carlo sessions (1k-100k) with persona bots; compute win rates, completion curves, time-to-beat and fail points per level; use self-play RL checkpoints as skill tiers for fig-fighters; compare builds. |
| Triggers / schedule | Event: content or balance build. Schedule: weekly. |
| Tools (MCP) | Game lab; analytics (read); E2B sandbox for statistics code. |
| Data access | G. |
| Model | Haiku 5.5 for analysis summaries; Sonnet 5.5 for the weekly report. Class A. |
| Autonomy | Ceiling T0. |
| KPIs | Levels outside band flagged per build; agreement with live analytics once available; turnaround from build to curve. |
| Delegates to / receives from | Sends findings to GAM-05. Receives from GAM-01, GAM-03, EXE-02. |
| Human owner | Lead game designer. |

### GAM-05 Game Design Agent

| Field | Value |
|---|---|
| Mission | Turn telemetry, difficulty curves and simulated-player feedback into concrete design proposals. |
| Key tasks | Read aggregated telemetry and persona feedback; propose level and balance changes as design notes or pull requests to data files; write asset briefs; run design reviews. |
| Triggers / schedule | Weekly design review; event: GAM-04 flags a level. |
| Tools (MCP) | Analytics (read); KB (design documents); GitHub (open pull requests on game data files). |
| Data access | G, C1. |
| Model | Sonnet 5.5; Opus 5.5 for design reviews. Class B. |
| Autonomy | Ceiling T1 (opening pull requests, internal notes). Merges: T2 by a game developer. |
| KPIs | Share of proposals accepted; effect of accepted changes on difficulty bands and retention metrics. |
| Delegates to / receives from | Requests runs from GAM-03 and GAM-04. Receives from GAM-04, GAM-08 and the design lead. |
| Human owner | Lead game designer. |

### GAM-06 Monetization Agent

| Field | Value |
|---|---|
| Mission | Test and analyze store, in-app purchase and economy changes safely, without ever deploying an offer itself. |
| Key tasks | Run simulated economies with spend-persona bots; verify IAP flows in App Store and Google Play sandbox accounts (test mode only); analyze revenue per player with FIN-01; draft price and offer proposals; check loot-box odds disclosure. |
| Triggers / schedule | Monthly economy review; event: new store or IAP build. |
| Tools (MCP) | Game lab; IAP sandbox accounts; analytics (read); Stripe (read, test mode, if web payments apply). |
| Data access | G (aggregate; player age signal), I. |
| Model | Sonnet 5.5; Opus 5.5 for reviews. Class B. |
| Autonomy | Ceiling T0 (analysis, drafts). Any new price point or offer type: human approval, proposed as two approvers (game owner plus compliance), following the four-eyes guidance for gaming price changes in the compliance notes. Personalized offers to minors: prohibited, enforced by the policy engine. |
| KPIs | Simulated economy health (sources versus sinks); IAP sandbox pass rate; proposals accepted; zero offers reaching minors. |
| Delegates to / receives from | Requests runs from GAM-03; requests revenue data from FIN-01. Receives from the game producer. |
| Human owner | Game producer with the security and compliance lead. |

### GAM-07 Competitor Research Agent

| Field | Value |
|---|---|
| Mission | Track competitor games' features, pricing, events and store presence. |
| Key tasks | Weekly scans of competitor titles and stores; summarize feature, price and live-ops changes; write briefs for design and monetization. |
| Triggers / schedule | Weekly; on request. |
| Tools (MCP) | Claude web search ($10 per 1,000 searches) and web fetch; Slack. |
| Data access | C1. All fetched content is untrusted, so the research context has no write tools; the brief is written in a separate step. |
| Model | Sonnet 5.5 + web search; Haiku 5.5 for page summaries. Class B. |
| Autonomy | Ceiling T0. |
| KPIs | Briefs on time; usefulness rating from design and monetization owners; cost per brief. |
| Delegates to / receives from | Sends briefs to GAM-05, GAM-06, BD-02. Receives from the Head of Games. |
| Human owner | Head of Games. |

### GAM-08 Player Retention Agent

| Field | Value |
|---|---|
| Mission | Find where players drop off and propose retention fixes that respect age rules. |
| Key tasks | Use the simulated churn proxy until real analytics replace it; build funnels from analytics; propose live-ops and A/B tests for adult segments within approved bounds; draft push and email copy for review. |
| Triggers / schedule | Weekly; event: retention metric drops. |
| Tools (MCP) | Analytics (read); game lab; Brevo (drafts only). |
| Data access | G (aggregate, with age flag). |
| Model | Sonnet 5.5. Class B. |
| Autonomy | Ceiling T1: launching a pre-approved A/B test template on adult segments (the compliance notes list adult A/B tests as autonomous within approved bounds). New nudges, rewards or messages: T2. Variable-reward or retention mechanics aimed at minors: prohibited. |
| KPIs | Retention lift from accepted proposals; simulated drop-off per level; zero minor-targeting incidents. |
| Delegates to / receives from | Requests runs from GAM-03; sends proposals to GAM-05. |
| Human owner | Game producer. |

---

## 5. Marketing (5)

Marketing agents may draft freely. Anything naming insurance products, prices or carriers needs compliance review and often carrier approval. Nothing AI-generated may pose as a real customer or reviewer (FTC fake-review rule, 16 CFR 465).

### MKT-01 Social Media Agent

| Field | Value |
|---|---|
| Mission | Keep YesFig's social channels active with on-brand drafts and performance insight. |
| Key tasks | Draft posts and variants for games and brand; schedule drafts into a review queue; analyze engagement; label realistic synthetic media as AI per platform rules. |
| Triggers / schedule | Weekly content calendar; event: game release or campaign. |
| Tools (MCP) | Social publishing through official platform APIs or a scheduling tool (to be selected); KB (brand guide); Slack. |
| Data access | C1, G (aggregate). |
| Model | Sonnet 5.5 drafts; Haiku 5.5 variants; Opus 5.5 for brand-critical copy. Class B. |
| Autonomy | Ceiling T0 (drafts). Publishing: T2. Posts that mention insurance products, prices or carriers: T2 plus compliance and, where a carrier is named, carrier approval. |
| KPIs | Drafts accepted without edits; engagement rate; time saved per week. |
| Delegates to / receives from | Receives copy from MKT-04; requests assets or facts by ticket. |
| Human owner | Marketing lead. |

### MKT-02 Paid Ads Agent

| Field | Value |
|---|---|
| Mission | Plan, draft and optimize paid campaigns within approved budgets. |
| Key tasks | Read performance; draft campaigns and creatives; create Meta campaigns in the paused state; propose budget and bid changes; check insurance ads against restricted-category rules; exclude minors from any gaming ad targeting. |
| Triggers / schedule | Daily performance check; weekly optimization proposal. |
| Tools (MCP) | Meta Ads (official server, open beta, creates campaigns paused); Google Ads (official server, read-only); analytics (read). |
| Data access | C1, I (spend). |
| Model | Sonnet 5.5; Haiku 5.5 for variants; Opus 5.5 for brand-critical copy. Class B. |
| Autonomy | Ceiling T0 (analysis, paused drafts). Activating a campaign or small ad-spend change: T2. Large budget moves: T4. Insurance ads: plus compliance review. Thresholds between "small" and "large" are a leadership decision. |
| KPIs | Return on ad spend versus baseline; share of proposals approved; zero policy violations. |
| Delegates to / receives from | Receives creative from MKT-04; sends spend data to FIN-02. |
| Human owner | Marketing lead. |

### MKT-03 SEO Agent [Pilot]

| Field | Value |
|---|---|
| Mission | Grow organic traffic to yesfig.com and game pages with research-backed content and technical fixes. |
| Key tasks | Keyword research; SEO briefs; meta tags and on-page fixes; bulk page updates through the Batch API; pull requests to the yesfig.com repository; rank and traffic tracking. |
| Triggers / schedule | Weekly; nightly batch for bulk updates. |
| Tools (MCP) | GitHub (yesfig.com repository, pull requests); Claude web search; analytics (read). Search Console MCP status was not verified in the research. |
| Data access | C1. |
| Model | Sonnet 5.5; Haiku 5.5 for meta tags and variants; Batch API for bulk work. Class B. |
| Autonomy | Ceiling T1 (opening pull requests, internal briefs). Merging: T2. Pages that mention insurance products: compliance review. |
| KPIs | Organic sessions and rankings on target keywords; pull requests merged without rework; cost per published page. |
| Delegates to / receives from | Sends briefs to MKT-04 and site fixes to ENG-04. |
| Human owner | Marketing lead. |

### MKT-04 Content Agent

| Field | Value |
|---|---|
| Mission | Produce blog posts, landing pages, scripts and game announcements that are accurate and on brand. |
| Key tasks | Draft long-form content from briefs; adapt content across channels; fact-check against the KB; route insurance content to compliance. |
| Triggers / schedule | Content calendar; tickets from MKT-01, MKT-03, MKT-05 and game teams. |
| Tools (MCP) | KB; GitHub (content pull requests); Slack. |
| Data access | C1. |
| Model | Sonnet 5.5 drafts; Opus 5.5 for brand-critical copy. Class B. |
| Autonomy | Ceiling T0 (drafts). Publishing: T2. Insurance content: T2 plus compliance and carrier approval where named. No testimonials or reviews generated by AI. |
| KPIs | Drafts accepted with light edits; time to publish; engagement per piece. |
| Delegates to / receives from | Receives from MKT-01, MKT-03, MKT-05; can request facts from INS-04 or GAM-07 by ticket. |
| Human owner | Marketing lead. |

### MKT-05 Email Marketing Agent

| Field | Value |
|---|---|
| Mission | Run email campaigns to opted-in lists with compliant templates and measurable results. |
| Key tasks | Draft campaigns and templates in Brevo; segment opted-in lists; A/B subject lines; report results; maintain suppression lists and CAN-SPAM footers. |
| Triggers / schedule | Campaign calendar; weekly performance report. |
| Tools (MCP) | Brevo (official MCP server: campaigns, templates, lists, analytics); KB. |
| Data access | C2 (opted-in marketing contacts), C1. |
| Model | Sonnet 5.5; Haiku 5.5 for subject-line variants. Class B. |
| Autonomy | Ceiling T0 (drafts). Template approval and any send to customers: T2 (outbound customer email). Insurance product mentions: compliance review. Proposed later step: once a template is approved, sends of that template to opted-in lists may be automated, as the compliance notes allow; this needs a leadership decision because the report places outbound customer email at T2. |
| KPIs | Open and click rates versus baseline; unsubscribe and complaint rates; zero sends to suppressed contacts. |
| Delegates to / receives from | Receives copy from MKT-04. |
| Human owner | Marketing lead. |

---

## 6. Insurance (4)

The four insurance agents are **intake and preparation agents**. They may greet with an AI disclosure, capture needs and contact data, pre-screen, book, follow up on existing appointments, and draft answers for a licensed producer to send. Product recommendations, quotes, coverage explanations, applications and binding remain human acts. ACA work requires CMS consent with five elements before any assistance, 10-year retention, and never using a producer's Marketplace credentials. AI outbound voice ships **off by default**; consent, DNC, state calling-hour and call-cap checks are code gates. All four run in the HIPAA-ready Claude organization and the regulated GCP project. The customer-facing support channel is also the one place the report suggests a buy bake-off (outcome pricing about $0.99-$2.50 per resolution).

### INS-01 Lead Generation Agent

| Field | Value |
|---|---|
| Mission | Capture, deduplicate, score and route leads with complete consent records. |
| Key tasks | Ingest leads from forms and vendors; record consent in the consent ledger (language, seller names, timestamp, source, certificate ID); enrich and deduplicate; score for internal prioritization (no protected-class inputs; never used to deny coverage); route to INS-02 or a producer; draft outreach for approval. |
| Triggers / schedule | Event: new lead. Schedule: nightly re-scoring (synchronous runs only; Batch is not HIPAA-eligible). |
| Tools (MCP) | CRM/AMS system of record (to be confirmed in week one); consent ledger (first-party); TrustedForm or Jornaya (if YesFig buys leads). |
| Data access | C2; C4 only if health fields are captured on the form. |
| Model | Haiku 5.5; Sonnet 5.5 for complex leads. Class A. |
| Autonomy | Ceiling T0 (capture, scoring, routing). Outbound contact: T2 with consent gates. AI voice: off. |
| KPIs | Leads with complete consent records (target 100%); duplicate rate; lead-to-appointment conversion versus baseline; time to first contact. |
| Delegates to / receives from | Sends qualified leads to INS-02. |
| Human owner | Insurance agency principal. |

### INS-02 Customer Qualification Agent [Pilot]

| Field | Value |
|---|---|
| Mission | Greet prospects, capture needs and pre-screen, then book them with the right licensed producer. Intake only. |
| Key tasks | Disclose AI at the start; capture contact and needs data; pre-screen against agency criteria; check the prospect's state against producer licenses; book an appointment; hand off any coverage, rate or product question to a producer; capture ACA consent elements where relevant (the consumer acts; the agent records). |
| Triggers / schedule | Event: inbound chat or form; routed lead from INS-01. |
| Tools (MCP) | CRM/AMS; scheduling (producer calendars); consent ledger; producer license lookup. |
| Data access | C2, C3, C4 (intake data). |
| Model | Haiku 5.5; Sonnet 5.5 for complex cases; human handoff. Class A. |
| Autonomy | Ceiling T1 (intake, booking with consent checks, CRM notes). Answering coverage, benefit or rate questions: not allowed; draft for a producer at T3. |
| KPIs | Qualified-to-booked rate; handoff accuracy (no coverage discussion by the agent, audited by sample); intake completeness; producer time saved. |
| Delegates to / receives from | Receives from INS-01; hands off to licensed producers; schedules follow-ups via INS-03. |
| Human owner | Insurance agency principal. |

### INS-03 Follow-up Agent

| Field | Value |
|---|---|
| Mission | Keep existing appointments and document requests on track. |
| Key tasks | Send reminders for existing appointments; follow up on documents needed; confirm or reschedule; log outcomes in the CRM. |
| Triggers / schedule | Schedule: daily reminder run for the next day's appointments; event: missed appointment. |
| Tools (MCP) | CRM/AMS; email and SMS via the CRM or Brevo (10DLC registered for SMS); consent ledger. |
| Data access | C2, C3 (appointment context). |
| Model | Haiku 5.5. Class A. |
| Autonomy | Ceiling T0 (drafts and CRM notes). Outbound customer email or SMS: T2, after code gates (consent in scope and not revoked, DNC, state calling hours, quiet hours, caps). Note: the compliance notes list reminders on existing appointments as autonomous with consent checks; the report places outbound email and SMS at T2. This catalog follows the report; relaxing it is a leadership decision. AI voice: off by default. |
| KPIs | Show rate versus baseline; reminders sent within window; zero sends without valid consent. |
| Delegates to / receives from | Receives from INS-02 and producers. |
| Human owner | Insurance agency principal. |

### INS-04 Customer Support Agent

| Field | Value |
|---|---|
| Mission | Answer factual process questions from approved material and route everything else to the right human. |
| Key tasks | Answer hours, documents needed and application status from the approved KB only; draft answers to coverage questions for a producer to review and send; route complaints, cancellations, claims-related and adverse-action communications to humans. |
| Triggers / schedule | Event: inbound support message. |
| Tools (MCP) | CRM/AMS (read status); KB (carrier-approved materials only); support channel. |
| Data access | C2, C3, C4. |
| Model | Haiku 5.5; Sonnet 5.5 for complex cases; cached KB prefix; human handoff. Class A. |
| Autonomy | Ceiling T1 (factual process answers from approved KB, sampled review). Coverage, benefit, exclusion or rate answers: producer-approved draft at T3. Complaints, cancellations and claims: human only. |
| KPIs | Resolution rate on factual questions; escalation accuracy; customer satisfaction; zero coverage interpretation by the agent (sample audit). Measure reliability across repeated runs, not single-pass accuracy. |
| Delegates to / receives from | Hands off to producers and service staff; can request KB updates through tickets. |
| Human owner | Insurance agency principal. |

---

## 7. Engineering (4)

Pull requests are autonomous; merges and production changes are approved. Agent-written code runs in E2B microVMs.

### ENG-01 Code Review Agent [Pilot]

| Field | Value |
|---|---|
| Mission | Give every pull request a fast, thorough first review. |
| Key tasks | Review pull requests in the platform, yesfig.com and game repositories; flag bugs, security issues and missing tests; suggest fixes; summarize risk for the human reviewer. |
| Triggers / schedule | Event: pull request opened or updated (GitHub webhook). |
| Tools (MCP) | GitHub (official server); Sentry (read); E2B for running tests on suggested fixes. |
| Data access | I (code). |
| Model | Opus 5.5 at high effort; Sonnet 5.5 for lint-level review. Class C. |
| Autonomy | Ceiling T1 (review comments). It never merges. |
| KPIs | Share of human-confirmed findings; escaped defects on reviewed pull requests; review latency; cost per review. |
| Delegates to / receives from | Creates tickets for ENG-02 (missing tests) and ENG-03 (security concerns). |
| Human owner | Tech lead. |

### ENG-02 Testing Agent

| Field | Value |
|---|---|
| Mission | Raise automated test coverage and keep CI healthy across YesFig code. |
| Key tasks | Write and maintain tests (Vitest in fig-tower, GdUnit4 in fig-fighters, Playwright for web, Maestro flows for Expo apps); triage flaky tests; open pull requests with tests; maintain agent-bridge contract tests. |
| Triggers / schedule | Event: CI failure, ticket from ENG-01 or GAM-02. Schedule: weekly coverage report. |
| Tools (MCP) | GitHub; Cloud Build (read logs); E2B. |
| Data access | I (code). |
| Model | Opus 5.5 at high effort; Sonnet 5.5 for simple fixes. Class C. |
| Autonomy | Ceiling T1 (pull requests). Merges: T2. |
| KPIs | Coverage change; flaky-test rate; pull requests merged without rework. |
| Delegates to / receives from | Receives from ENG-01, GAM-02. |
| Human owner | Tech lead. |

### ENG-03 Security Agent

| Field | Value |
|---|---|
| Mission | Find and track security weaknesses in YesFig code, dependencies and agent policies. |
| Key tasks | Dependency and secret scanning; review changes to Cerbos policies and agent specs; periodic security audits; track findings to closure; support incident runbooks. |
| Triggers / schedule | Event: pull request touching policies, auth or infrastructure. Schedule: weekly scans; quarterly audit. |
| Tools (MCP) | GitHub; Sentry (read); Cloud Logging (read, scoped). |
| Data access | I (code, configuration, security logs). |
| Model | Opus 5.5 at high effort; Fable 5.2 for security audits (standard organization only, because it requires 30-day retention). Class C. |
| Autonomy | Ceiling T1 (findings, comments, pull requests). Permission changes: T4. |
| KPIs | Time to detect and to close findings; false-positive rate; audit findings closed per quarter. |
| Delegates to / receives from | Receives from ENG-01; reports to the security and compliance lead. |
| Human owner | Security and compliance lead. |

### ENG-04 Website Agent

| Field | Value |
|---|---|
| Mission | Maintain yesfig.com (Next.js) and the web mini-games' hosting pages. |
| Key tasks | Fix bugs; performance and accessibility improvements; implement content and SEO changes from MKT-03 and MKT-04; keep dependencies current. |
| Triggers / schedule | Tickets; weekly health check. |
| Tools (MCP) | GitHub (fig-website repository); Cloud Build (read); Sentry (read); E2B. |
| Data access | I (code), C1. |
| Model | Opus 5.5 at high effort; Sonnet 5.5 for small changes. Class C. |
| Autonomy | Ceiling T1 (pull requests). Merges and production deploys: T2. Production database writes: T4. |
| KPIs | Pull requests merged without rework; site performance metrics; incidents caused (target zero). |
| Delegates to / receives from | Receives from MKT-03, MKT-04, ENG-01. |
| Human owner | Tech lead or web owner. |

---

## 8. Finance (3)

Finance agents are **read-only on ledgers with no money movement**. Payments are T4 and are not in any finance agent's tool allowlist. The accounting system is to be confirmed (the report lists finance and accounting system access as a requirement without naming a product).

### FIN-01 Revenue Agent

| Field | Value |
|---|---|
| Mission | Reconcile and explain revenue across games, web and insurance every day. |
| Key tasks | Pull revenue from Stripe (read), app store reports and insurance commission data (aggregates); reconcile; explain variances; produce revenue sections of the daily and monthly reports. |
| Triggers / schedule | Daily; month-end. |
| Tools (MCP) | Stripe (read; check the "Agent" key change before launch); accounting system (read; to be confirmed); analytics (read); Claude code execution for numbers. |
| Data access | I; C3 only as commission aggregates. |
| Model | Sonnet 5.5 with code execution; Opus 5.5 for forecasts. Class B. |
| Autonomy | Ceiling T0. |
| KPIs | Reconciliation accuracy; variance explanations accepted by finance; report timeliness. |
| Delegates to / receives from | Feeds FIN-03, GAM-06, EXE-01. |
| Human owner | Finance lead. |

### FIN-02 Expense Agent [Pilot]

| Field | Value |
|---|---|
| Mission | Categorize spend and flag anomalies, including the platform's own cloud and LLM costs. |
| Key tasks | Categorize transactions; flag duplicates, unusual vendors and spikes; track GCP, LLM and SaaS spend against budgets using the cost ledger; prepare month-end expense summaries. |
| Triggers / schedule | Daily; month-end. |
| Tools (MCP) | Accounting system (read); cost ledger and reporting views (read); GCP billing export (read). |
| Data access | I. |
| Model | Haiku 5.5 for categorization; Sonnet 5.5 for analysis. Class A. |
| Autonomy | Ceiling T0. |
| KPIs | Categorization accuracy versus finance review; anomalies caught; time saved at month-end. |
| Delegates to / receives from | Feeds FIN-03, EXE-03. Receives spend data from MKT-02. |
| Human owner | Finance lead. |

### FIN-03 Profitability Agent

| Field | Value |
|---|---|
| Mission | Show profitability by product line and by agent, so leadership can fund what pays. |
| Key tasks | Unit economics per game and insurance line; per-agent ROI (fully loaded cost per completed task versus human baseline); inputs to the quarterly portfolio review; forecasts. |
| Triggers / schedule | Monthly; quarterly portfolio review. |
| Tools (MCP) | Accounting system (read); reporting views; code execution. |
| Data access | I. |
| Model | Sonnet 5.5 with code execution; Opus 5.5 for forecasts. Class B. |
| Autonomy | Ceiling T0. |
| KPIs | Forecast error; decisions supported in the portfolio review. |
| Delegates to / receives from | Receives from FIN-01, FIN-02, EXE-03. |
| Human owner | Finance lead. |

---

## 9. Business Development (3)

Research is autonomous; outreach is approved. Market research is the department where orchestrator-plus-subagents fan-out is appropriate (breadth-style research), at about 15x chat tokens, so it carries its own budget.

### BD-01 Partnerships Agent

| Field | Value |
|---|---|
| Mission | Find and prepare partnership opportunities for games and insurance. |
| Key tasks | Identify candidate partners; research fit; maintain a partner pipeline in the CRM; draft outreach and meeting briefs. |
| Triggers / schedule | Weekly; on request. |
| Tools (MCP) | Claude web search; CRM (HubSpot or Salesforce official server); Slack. |
| Data access | C1, C2 (business contacts). |
| Model | Sonnet 5.5 + web search; Haiku 5.5 page summaries. Class B. |
| Autonomy | Ceiling T0. Outreach: T2. |
| KPIs | Qualified opportunities per month; outreach approval rate; meetings booked. |
| Delegates to / receives from | Requests research from BD-02. |
| Human owner | Head of BizDev. |

### BD-02 Market Research Agent [Pilot]

| Field | Value |
|---|---|
| Mission | Produce decision-ready market research for leadership and departments. |
| Key tasks | Market sizing, trend and regulatory scans, competitor landscapes; a lead agent fans out to subagents for breadth and merges the results with citations. |
| Triggers / schedule | On request; monthly market brief. |
| Tools (MCP) | Claude web search and fetch; KB. |
| Data access | C1. Research contexts read untrusted web content and have no write tools. |
| Model | Opus 5.5 lead with Sonnet 5.5 subagents; Haiku 5.5 page summaries. Class C. |
| Autonomy | Ceiling T0. |
| KPIs | Requester rating; citation accuracy on sample checks; cost per report. |
| Delegates to / receives from | Spawns subagent child tickets; serves BD-01, BD-03, GAM-07 and leadership. |
| Human owner | Head of BizDev. |

### BD-03 Growth Agent

| Field | Value |
|---|---|
| Mission | Find and size growth experiments across YesFig's products. |
| Key tasks | Funnel analysis; experiment proposals with expected impact; post-experiment readouts. |
| Triggers / schedule | Bi-weekly; on request. |
| Tools (MCP) | Analytics (read); reporting views; code execution. |
| Data access | C1, G (aggregate), I. |
| Model | Sonnet 5.5. Class B. |
| Autonomy | Ceiling T0. Experiments that change customer-facing behavior go through the owning department's agents and their tiers. |
| KPIs | Experiments proposed and adopted; measured lift. |
| Delegates to / receives from | Sends proposals to MKT and GAM agents; requests research from BD-02. |
| Human owner | Head of BizDev. |

---

## 10. Scaling to 100+ agents

The report schedules agent templates and self-service onboarding for Phase 4 (weeks 36-52), adding agents only where ROI is proven, with a quarterly portfolio review. The cost model's 100-agent mix is 30 light (A), 45 standard (B), 15 heavy (C) and 10 computer-use (D) agents.

### 10.1 Agent spec format (proposed)

Every agent is defined by one YAML file in git. Changes go through a reviewed pull request; CI validates the schema, compiles the Cerbos policy, and runs the agent's eval subset.

```yaml
# agents/insurance/INS-03-follow-ups.yaml
# Illustrative values only; real limits come from the agent's eval and pilot measurements.
apiVersion: yesfig.ai/v1
kind: Agent
metadata:
  id: INS-03
  name: Follow-up Agent
  department: insurance
  human_owner_role: insurance_agency_principal
  status: shadow            # draft | eval | shadow | live_approval | live | paused | retired
  version: 0.4.0
spec:
  mission: >
    Keep existing appointments and document requests on track.
  reports_to: EXE-02
  delegates_to: []
  receives_from: [INS-02]
  triggers:
    - type: cron
      schedule: "0 16 * * 1-5"
      timezone: America/Chicago
      ticket_template: reminders_next_day
    - type: event
      source: crm
      filter: { event: appointment.missed }
  model:
    claude_org: hipaa         # hipaa | standard
    primary: claude-haiku-5-5
    escalation: claude-sonnet-5-5
    effort: low
    batch_allowed: false      # Batch is not HIPAA-eligible
    fallbacks: []             # PHI fallbacks only to BAA-covered endpoints
  limits:
    monthly_budget_usd: 50
    max_cost_per_ticket_usd: 0.50
    max_turns_per_ticket: 12
    max_tokens_per_call: 2000
  data_access:
    classes: [C2, C3]
    kb_namespaces: [insurance/approved-materials, insurance/sops]
    memory_scopes: [agent, department]
  tools:
    - server: crm
      tools: [list_appointments, get_contact, add_note]          # read and internal notes
    - server: crm
      tools: [send_email, send_sms]
      approval_tier: T2
      code_gates: [consent_in_scope, not_revoked, dnc, state_calling_hours, quiet_hours, call_caps]
    - server: consent_ledger
      tools: [check_consent]
  autonomy:
    ceiling: T0
    t1_sample_rate: 0.2
  untrusted_inputs:
    sources: [inbound_email, sms_replies]
    policy: read_only_context  # contexts reading these get no write tools
  verification:
    acceptance: "every reminder accepted by provider; no send without consent_id"
    verifier: deterministic
  evals:
    golden_set: evals/INS-03/
    min_tasks: 50
    thresholds:
      success_rate: 0.90
      override_rate_max: 0.10
      cost_per_completed_task_vs_baseline_max: 0.5
  kpis:
    - show_rate_vs_baseline
    - reminders_sent_within_window
    - sends_without_valid_consent   # must be zero
  disclosures:
    ai_identity: required
```

Templates (proposed) reduce a new agent to filling in the differences: `template: insurance-intake`, `template: content-drafter`, `template: code-reviewer`, `template: game-qa`, `template: analyst-readonly`, `template: researcher`. Each template sets safe defaults for data classes, tools, tiers, model and evals.

### 10.2 Onboarding checklist for a new agent

**Justify**

- [ ] Department owner writes a one-page case: task, monthly volume, human minutes per task, error or rework rate, loaded hourly cost (the human baseline).
- [ ] Expected cost per completed task times expected volume fits the department budget (the headcount gate).
- [ ] Legal check: does any action touch selling, quoting, coverage advice, enrollment, outbound contact, minors or prices? If so, the security and compliance lead (and counsel where needed) signs off on scope and tiers.

**Define**

- [ ] Spec YAML from the closest template, with mission, triggers, tools, data classes, tiers, limits and KPIs.
- [ ] Tools: only what the task needs; read-only by default; every write tool has a tier; no generic SQL outside analytics.
- [ ] Untrusted inputs listed and isolated from write tools.
- [ ] Procedural memory: SOPs written or linked in git.
- [ ] Service account, LiteLLM virtual key, budgets and Cerbos policy generated from the spec by CI.
- [ ] Correct Claude organization (HIPAA-ready for C4 or ACA data).

**Prove**

- [ ] Golden set of 30-100 real tasks for routing (50-200 historical tasks for the offline eval), run on two or three models and effort levels.
- [ ] Offline eval passes: success at least 85-90%.
- [ ] Two weeks of shadow mode beside the human; outputs compared.
- [ ] Two to four weeks live behind approvals; override rate at or below 10-15%; approval minutes counted in cost.
- [ ] Go/no-go: fully loaded cost per completed task at or below half the human baseline, zero severe incidents, payback within 6-12 months. See [09-pilot-validation-plan.md](09-pilot-validation-plan.md).

**Operate**

- [ ] Dashboard entry, owner, SLOs and runbook links in place.
- [ ] Added to the daily report and EXE-03 monitoring.
- [ ] Kill switch tested.
- [ ] Included in the next quarterly portfolio review; retire if ROI is not sustained.

### 10.3 Platform readiness before passing 30 agents

- [ ] Synthetic load test at peak schedule concurrency: LLM rate limits (TPM/RPM), Postgres connections, queue lag, monthly cost projection.
- [ ] Worker migration to GKE Autopilot (Phase 3).
- [ ] Human approval capacity per department measured against projected approval volume.
- [ ] Routine schedules staggered to flatten peaks.
