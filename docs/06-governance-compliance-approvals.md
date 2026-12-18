# 06. Governance, Compliance and Approvals

> **Not legal advice.** This document turns the research into engineering and operating requirements. Every item marked **[Counsel]** needs review by YesFig's outside insurance and privacy counsel before agents touch customers. Rules vary by state, and several regulations were still changing in late 2026. Section 13 lists everything counsel needs to review.

Related documents: [00-README.md](00-README.md), [01-executive-summary.md](01-executive-summary.md), [02-architecture.md](02-architecture.md), [04-agent-catalog.md](04-agent-catalog.md), [05-game-testing-platform.md](05-game-testing-platform.md), [07-cost-model.md](07-cost-model.md), [10-risks-and-open-questions.md](10-risks-and-open-questions.md), [11-build-checklist.md](11-build-checklist.md).

---

## 1. Principles

1. **Policy lives in code, not in prompts.** Consent, Do-Not-Call (DNC), calling hours, call caps, license checks, age gates and approval tiers are enforced by the control plane and the MCP gateway (Cerbos policy at the tool boundary). A prompt instruction is never the only control.
2. **Default is read-only.** Each agent is a non-human identity (a GCP service account) with a role, a tool allowlist, data scopes, spend limits and an approval tier. All of these are stored as policy in git. Changing them requires a reviewed pull request.
3. **Insurance autonomy stops at intake, scheduling and drafting.** Selling, soliciting, negotiating, quoting, coverage explanations, applications, binding and ACA enrollment stay with licensed humans.
4. **Disclose AI everywhere.** Every channel discloses AI at the start of the conversation and whenever asked.
5. **Two ledgers back every decision.** A consent ledger and an append-only, hash-chained audit log, mirrored to locked storage.
6. **Age gating is built into gaming agents from the first sprint.** Retrofitting it later costs far more.

---

## 2. Approval tiers T0–T4

The policy engine enforces five tiers. Each tool in each agent's allowlist is mapped to exactly one tier (the "approval-tier matrix", a required governance artifact; see section 12).

| Tier | Who approves | Definition (from the report) | Mechanism |
|---|---|---|---|
| **T0** | Nobody (autonomous) | Reads and internal drafts | Logged only |
| **T1** | Nobody up front; sampled post-hoc review | Internal posts and ticket updates | Logged; a sample goes to the department owner's review queue |
| **T2** | One approver | Outbound customer email or SMS, CRM bulk edits, small ad-spend changes, code merges | Temporal workflow waits on an approval signal; approval card in the dashboard inbox or Slack |
| **T3** | Licensed producer, with the license checked for the consumer's state and the product line | Anything that quotes, recommends, enrolls or changes a policy, plus ACA and Medicare communications | As T2, plus an automatic license and appointment check against the licensing-verification feed before the approver can act |
| **T4** | Two people (four-eyes) | Payments, large budget moves, production database writes, permission changes | Two distinct approvers; the second cannot be the requester or the first approver |

Dollar thresholds that separate "small" ad-spend changes (T2) from "large" budget moves (T4) are not set in the research. **Leadership must set them in week one** (see [11-build-checklist.md](11-build-checklist.md)).

### 2.1 Tier examples by department

| Department | T0 (autonomous) | T1 (autonomous, sampled review) | T2 (one approver) | T3 (licensed producer) | T4 (two people) |
|---|---|---|---|---|---|
| **Executive** (operations, task delegation, performance monitoring) | Read `agent_runs`, approvals and spend; draft plans | Create and assign tickets along the org chart; post the daily digest to internal Slack; flag SLA breaches | Change another agent's routine schedule; send a report outside the company | — | Change any agent's permissions, tool allowlist or budget ceiling |
| **Gaming** (gameplay, bugs, player sim, difficulty, design, monetization, competitors, retention) | Play builds in isolated test namespaces; read telemetry; write test reports | File deduplicated bug tickets; post balance findings | Live-ops content or A/B test changes for adults within approved bounds; Maestro flow changes merged to the test repo | — | New price points, loot-box or gacha changes, real-money offer types (human approval is required by policy; four-eyes is recommended for price changes) |
| **Marketing** (social, ads, SEO, content, email) | Keyword research, SEO briefs, drafts, A/B variants | Schedule drafts into the review queue | Publish generic brand or SEO content; send templated email to opted-in lists; small ad-spend changes | Any content naming insurance products, prices, benefits, carriers, "savings", or Medicare/ACA (compliance review plus carrier approval where the carrier is named) | Large ad budget moves |
| **Insurance** (lead gen, qualification, follow-ups, support) | Read the approved knowledge base; score leads internally | Update CRM notes on a single record | Outbound customer email or SMS (only after the pre-contact gate passes); CRM bulk edits | Quote presentation, product recommendation, coverage answers, application or policy changes, ACA and Medicare communications | — |
| **Engineering** (code review, testing, security, website) | Read repositories; run tests in sandboxes | Open pull requests; comment on pull requests | Merge code | — | Production database writes; production deploys that change permissions or infrastructure |
| **Finance** (revenue, expenses, profitability) | Read-only access to ledgers; categorize expenses; build forecasts | Post internal finance summaries | Send a report to an external party (for example, an accountant) | — | Any payment, refund or money movement (agents never move money; a human executes it) |
| **Business development** (partnerships, market research, growth) | Web research and briefs | Post research to internal channels | Outreach email to a named partner | — | Commit YesFig to a contract or spend |

Approval cards must show the **exact payload** (the diff, message text or API arguments) and **which untrusted sources fed it**. Research on "loopjacking" shows that approval prompts can themselves be hijacked, and rubber-stamping is a known failure mode ([arXiv 2609.21081](https://arxiv.org/pdf/2609.21081); [beri.net HITL guide](https://www.beri.net/article/human-in-the-loop-agent-approval-gates-buyers-guide-reviewer-cost-kill-switch)). Approver edits are captured in the audit log.

Long waits are expected. Temporal workflows block for hours or days on an approval signal. Practitioner guidance is to use Temporal whenever approvals often wait longer than a working day ([Cadenya](https://cadenya.com/other-content/human-in-the-loop-approvals-for-ai-agents)).

---

## 3. Insurance activity table

Every state requires a license to sell, solicit or negotiate insurance. Practitioners say licensed duties cannot be outsourced to AI, and liability stays with the producer ([Husch Blackwell](https://www.huschblackwell.com/newsandinsights/deploying-ai-as-a-tool-for-your-insurance-business-risks-opportunities)). Iowa's unlicensed-personnel guidance draws the practical line: unlicensed staff may hand out approved materials, record application data, book appointments and route people to a licensed agent. They may not discuss coverage features, rates or how a product works, or answer insurance questions ([Iowa Insurance Division](https://iid.iowa.gov/information-unlicensed-personnel)). Texas Bulletin B-0003-26 (June 2026) expects "a person to review and agree with all decisions before action is taken" for consequential AI decisions ([TDI](https://tdi.texas.gov/bulletins/2026/b-0003-26.html)).

| Activity | Mode | Tier | Key conditions and disclosures |
|---|---|---|---|
| Inbound chat or voice greeting, AI disclosure, intake of contact and needs data | **Autonomous** | T0/T1 | AI disclosure at start; privacy notice link; call-recording consent in all-party-consent states |
| Lead scoring and qualification (internal prioritization) | **Autonomous** | T0 | No protected-class inputs; log features; never used to deny coverage |
| Appointment booking; reminders on existing appointments | **Autonomous** | T1 (T2 if outbound to a new channel) | Consent-ledger check for the channel; quiet hours |
| Factual process FAQ (hours, documents needed, application status) | **Autonomous** | T0 | Retrieval only from the approved knowledge base; no coverage interpretation |
| Sending carrier- or compliance-approved static materials | **Autonomous** | T1 | Material must be on the approved list |
| Answering coverage, benefit, exclusion or rate questions | **Licensed human only**, or AI draft that the producer sends | T3 | Producer licensed in that state and line |
| Product, carrier or plan recommendation or comparison | **Licensed human only** | T3 | Recorded rationale; suitability and needs notes |
| Quote presentation | **Human approval** | T3 | Neutral, unranked carrier output; producer reviews before sending. AI "personalized quotes" are a grey zone **[Counsel]** |
| Application completion or submission; binding auto coverage; policy changes | **Licensed human only** | T3 | Consumer e-signature; producer attestation |
| ACA consent capture | **Autonomous capture of a consumer action** | T1 | All five CMS consent elements; stored before any FFM/EDE action; 10-year retention |
| ACA plan selection, enrollment, or FFM/EDE login | **Licensed human only** (FFM-registered agent) | T3 | AI must never use an agent's Marketplace credentials |
| Medicare scope of appointment (SOA), plan discussion, enrollment | **Licensed human only** (licensed, appointed, certified) | T3 | TPMO disclaimer, call recording, SOA |
| Outbound AI-voice or autodialed calls and texts | **Human approval of the campaign**; per-contact sends are autonomous only with prior express written consent (PEWC) on file | T2 for the campaign | AI voice **off by default**; DNC scrub; state hours and caps; opt-out; 10DLC for SMS |
| Marketing email sends | **Human approval of the template**; autonomous sends to opted-in lists | T2 | CAN-SPAM footer; suppression list |
| Social posts, ads and landing pages mentioning insurance | **Human approval** (compliance, plus carrier where named) | T3 | AI label on realistic synthetic media; license number where required |
| Customer complaints, cancellations, claims-related or adverse-action communications | **Licensed human only** | T3 | Complaint log (state DOI complaint registers) |

Sources: [CMS consent FAQ](https://cms.gov/files/document/frequently-asked-questions-consumer-consent-application-review-requirements.pdf); [FCC 24-17](https://docs.fcc.gov/public/attachments/FCC-24-17A1.pdf); [eCFR 42 CFR 422.2274](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-B/part-422/subpart-V/section-422.2274); [FTC CAN-SPAM guide](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business).

**Scope of the four insurance agents.** They are intake and preparation agents. They can greet with an AI disclosure, capture needs and contact data, pre-screen (capture data, not determine eligibility), book, follow up on existing appointments, and draft answers for a licensed producer to send.

---

## 4. Regulatory requirements by area

### 4.1 ACA / CMS Marketplace

- **Consent before assisting.** CMS requires documented consumer consent **before** an agent or broker assists. The documentation must include five elements: (1) scope, purpose and duration; (2) the date consent was given; (3) the consumer's or authorized representative's name; (4) the agent's or agency's name; (5) a process to rescind ([CMS consent FAQ](https://cms.gov/files/document/frequently-asked-questions-consumer-consent-application-review-requirements.pdf)).
- **Application review.** Document that the consumer reviewed and confirmed the eligibility application information.
- **Retention.** At least **10 years**, producible to CMS on request, even after the agent leaves the agency.
- **Credentials.** Marketplace (FFM) and Enhanced Direct Enrollment (EDE) credentials are individual. An AI must never use them ([CMS EDE identity proofing FAQ](https://www.cms.gov/marketplace/agents-brokers/files/ede-identity-proofing-agent-broker-authorization-faqs.pdf)).
- **Enforcement climate.** GAO found at least 160,000 likely unauthorized agent changes in plan year 2024 ([GAO-26-108041](https://www.gao.gov/assets/gao-26-108041.pdf)).
- **Marketing.** No misleading "free" or "$0" claims and no implied government affiliation ([CMS tip sheet](https://www.cms.gov/files/document/tip-sheet-agent-broker-web-broker-guidelines-compliant-marketplace-advertising-marketing.pdf-0)).
- **Platform flow.** The AI may collect pre-screen data and generate the consent request. The consent itself must be a consumer action (e-signature, recorded verbal consent or text reply) stored in the consent ledger before any human agent logs into FFM/EDE.

### 4.2 Medicare (if YesFig sells it)

- TPMO disclaimer, recording of all marketing, sales and enrollment calls (including virtual), and scope of appointment (42 CFR 422.2274 / 423.2274) ([eCFR](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-B/part-422/subpart-V/section-422.2274)).
- The CY2027 rule (effective June 1, 2026) removes the 48-hour SOA waiting period and the 12-hour educational-to-sales gap for marketing from October 1, 2026. The TPMO disclaimer must now be given before benefits are discussed ([CMS slides](https://www.cms.gov/files/document/changes-medicare-advantage-organization-medicare-drug-plan-sponsors-marketing-guidelines.pdf); [NABIP summary](https://nabip.org/media/10879/medicare-final-rule_final.pdf)).
- Retention: the report sets 10 years for Medicare-related records (42 CFR 422.504(d)). A secondary source claims call-recording retention dropped to 6 years under CY2027; this is unverified **[Counsel]**.
- All Medicare plan discussion and enrollment is T3, licensed, appointed and certified humans only.

### 4.3 TCPA and outbound calling

- AI voices count as "artificial voice" under the TCPA. AI-voiced marketing calls need **prior express written consent** ([FCC 24-17](https://docs.fcc.gov/public/attachments/FCC-24-17A1.pdf)).
- The FCC one-to-one consent rule was vacated in January 2025 ([MoFo](https://www.mofo.com/resources/insights/250130-eleventh-circuit-vacates-fcc-s-tcpa-one-to-one-consent-rule)). Consent must still be genuine and name YesFig.
- Revocation rules were rewritten again in October 2026: "revoke all" was replaced with a narrower category rule, and callers may designate an exclusive revocation method. The reported effective date (November 25, 2026) must be confirmed against the Federal Register ([Manatt](https://www.manatt.com/insights/newsletters/client-alert/fcc-replaces-revoke-all-rule-and-permits-callers-to-designate-an-exclusive-revocation-method)) **[Counsel]**.
- Federal calling hours are 8 a.m. to 9 p.m. in the called party's local time. National and internal DNC lists apply ([eCFR 47 CFR 64.1200](https://www.ecfr.gov/current/title-47/chapter-I/subchapter-B/part-64/subpart-L/section-64.1200)).
- State "mini-TCPAs" are stricter. Florida: 8 a.m. to 8 p.m. and at most 3 calls per 24 hours on the same subject ([Fla. Stat. §501.059](http://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0500-0599/0501/Sections/0501.059.html)). Oklahoma has a similar law ([15 O.S. §775C](https://www.oscn.net/applications/oscn/DeliverDocument.asp?CiteID=488934)).
- Purchased leads need per-lead proof of consent naming YesFig (consent text, seller list, timestamp, IP, page URL, TrustedForm or Jornaya certificate).
- **AI outbound voice ships off by default.** Whether it is in scope at all is a week-one leadership decision.
- Inbound AI voice carries less TCPA risk but still needs AI disclosure and call-recording consent in all-party-consent states (for example CA, FL, PA, WA, IL) **[Counsel]**.

### 4.4 CAN-SPAM (email)

Honest headers and subject lines, identification as an advertisement, a physical address, opt-out honored within 10 business days, and liability for vendors YesFig hires ([FTC CAN-SPAM guide](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business)). Brevo templates must carry the footer, and the suppression list is checked before every send.

### 4.5 SMS and 10DLC

US carriers require brand and campaign registration through The Campaign Registry for application-to-person SMS on 10-digit numbers. CTIA Messaging Principles require opt-in and STOP/HELP handling ([The Campaign Registry](https://www.campaignregistry.com/); [CTIA](https://www.ctia.org/the-wireless-industry/industry-commitments/messaging-interoperability-sms-mms)). No SMS agent goes live before registration completes.

### 4.6 State AI disclosure and chatbot laws

| Law | What it requires | Relevance |
|---|---|---|
| California BOT Act (B&P Code §§17940–17943) | Unlawful to use a bot to mislead a person about its artificial identity to incentivize a sale; safe harbor for clear disclosure ([§17941](https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?lawCode=BPC&sectionNum=17941)) | Insurance and marketing bots |
| Utah AI Policy Act as amended by SB 226 | Disclosure for "high-risk" interactions in regulated occupations; safe harbor if the AI discloses at the outset and throughout; fines up to $2,500 per violation; sunset extended to July 1, 2027 ([Utah SB 226](https://le.utah.gov/Session/2025/bills/enrolled/SB0226.pdf)) | Whether producers are a "regulated occupation" is unconfirmed **[Counsel]**; disclose anyway |
| 15 state chatbot laws (10 signed in 2026) | Nearly all require up-front AI disclosure; several add private rights of action ([Bloomberg Law](https://news.bloomberglaw.com/artificial-intelligence/ai-chatbot-laws-are-emerging-as-a-hot-ticket-item-for-states)) | All channels |
| California SB 243 (companion chatbots, Jan 1, 2026) | Non-human disclosure, crisis protocols, minor protections. Excludes customer-service bots and game bots limited to game replies ([SB 243](https://leginfo.legislature.ca.gov/faces/billNavClient.xhtml?bill_id=202520260SB243)) | Gaming character or companion bots may fall in scope **[Counsel]** |
| Oregon SB 1546 and Washington chatbot disclosure act (Jan 1, 2027) | Disclosure; private rights of action ($1,000 per violation in Oregon) ([Orrick](https://www.orrick.com/en/Insights/2026/04/2026-State-Chatbot-Laws-Key-Provisions-and-Regulatory-Trends)) | Bill numbers need verification **[Counsel]** |
| New York GBL Art. 47 (AI companions, Nov 5, 2025) | Clear, regular AI disclosures and self-harm protocols ([Orrick](https://www.orrick.com/en/Insights/2026/04/2026-State-Chatbot-Laws-Key-Provisions-and-Regulatory-Trends)) | Gaming companion features |
| California CCPA ADMT regulations | ADMT used for "significant decisions" must comply by **January 1, 2027** (pre-use notice, opt-out, access) ([White & Case](https://www.whitecase.com/insight-alert/cppa-finalizes-rules-admt-risk-assessments-and-cybersecurity-audits-requirements)) | Insurance-adjacent decisions may qualify **[Counsel]** |

**Universal platform rule:** disclose AI at the start of every conversation, on every channel, and whenever asked. This covers the common denominator of these laws at negligible cost.

The December 11, 2025 federal executive order seeks to preempt state AI laws, but it does not itself invalidate them; they remain enforceable unless repealed or struck down ([DLA Piper](https://www.dlapiper.com/en/insights/publications/2025/12/new-executive-order-aims-to-preempt-state-ai-regulation)). Insurance remains state-regulated under McCarran-Ferguson.

### 4.7 Colorado laws effective January 1, 2027

| Law | Effect on YesFig |
|---|---|
| **HB 26-1263, Colorado Chatbot Safety Act** (signed May 29, 2026) | Operators of conversational AI must disclose AI; age estimation and recurring disclosures for minors; parental controls for under-13 access; **prohibits giving minors points or rewards at unpredictable intervals to drive engagement**; violations are deceptive trade practices ([HB26-1263](https://leg.colorado.gov/bills/hb26-1263)). This directly constrains AI-driven gaming retention mechanics. |
| **SB 26-189** (signed May 14, 2026) | Repeals and replaces the Colorado AI Act (SB 24-205) with a narrower automated decision-making technology law focused on notice, recordkeeping and consumer rights for high-impact decisions. xAI has signaled it may challenge it ([Davis Wright Tremaine](https://www.dwt.com/blogs/privacy--security-law-blog/2026/05/colorado-ai-act-repeal-new-transparency-law)). |
| **Colorado Regulation 10-1-1** (amended, effective October 15, 2025) | Extends algorithm governance from life insurers to private passenger auto and health benefit plan insurers; reaches YesFig through carrier contracts ([CO DOI](https://doi.colorado.gov/announcements/notice-of-adoption-amended-regulation-10-1-1-governance-and-risk-management-framework)). |

### 4.8 Insurance AI governance flowing down from carriers

The NAIC AI Model Bulletin binds insurers in adopting states (about half of states plus DC as of 2026). It requires vendor oversight with audit rights, so carriers such as Assurity will push AI inventories, testing evidence and audit cooperation down to YesFig ([NAIC adoption map](https://content.naic.org/sites/default/files/legal-adoption-map-ai-model-bulletin.pdf)). NY DFS Circular Letter No. 7 (2024) applies to insurers' underwriting and pricing, not directly to agencies ([NY DFS CL 2024-07](https://www.dfs.ny.gov/industry-guidance/circular-letters/cl2024-07)). The platform must be able to export its AI inventory, model change log, test results and incident log on request.

### 4.9 Insurance data security

Insurance data security falls under state laws based on **NAIC Model #668**, not the FTC Safeguards Rule. YesFig needs a written information-security program (WISP), risk assessment, third-party service-provider oversight, and a **72-hour** incident-notice process ([NAIC Model 668](https://content.naic.org/sites/default/files/model-law-668.pdf)). NY-licensed agencies are also subject to 23 NYCRR 500 (MFA, asset inventory, access controls) ([NY DFS Part 500](https://www.dfs.ny.gov/industry_guidance/cybersecurity)). HIPAA applies if a carrier relationship makes YesFig a business associate; this is a week-one question ([HHS](https://www.hhs.gov/hipaa/for-professionals/privacy/guidance/business-associates/index.html)) **[Counsel]**.

### 4.10 COPPA and monetization limits for gaming agents

- **Amended COPPA** is in full effect since **April 22, 2026**. It requires separate verifiable parental consent for third-party disclosures such as targeted ads, a written data-retention policy and a written information-security program ([Federal Register](https://www.federalregister.gov/documents/2025/04/22/2025-05904/childrens-online-privacy-protection-rule)).
- **FTC v. HoYoverse** ($20M, January 2025): banned loot-box sales to under-16s without parental consent and required real-money odds disclosure ([FTC](https://www.ftc.gov/news-events/news/press-releases/2025/01/genshin-impact-game-developer-will-be-banned-selling-lootboxes-teens-under-16-without-parental-consent-pay-20-million-fine)).
- **FTC v. Epic Games** ($275M COPPA penalty plus $245M refunds) targeted dark patterns that caused unwanted purchases ([FTC](https://www.ftc.gov/news-events/news/press-releases/2022/12/fortnite-video-game-maker-epic-games-pay-more-half-billion-dollars-over-ftc-allegations)).
- **App stores** require loot-box odds disclosure; Apple Guideline 5.1.2(i) requires disclosure and explicit permission before sharing personal data with third-party AI ([Apple](https://developer.apple.com/app-store/review/guidelines/); [Google Play](https://support.google.com/googleplay/android-developer/answer/9858738)).
- **Colorado HB 26-1263** bans variable-interval rewards for minors from January 1, 2027.

**Code-enforced rules for the monetization and retention agents:**

| Rule | Enforcement |
|---|---|
| Every action is gated on a player age signal | Cerbos policy checks the `minor` flag (and age band) on the target segment |
| No AI-personalized offers, urgency nudges or loot-box promotions to users under 16 | Hard deny at the gateway |
| No variable-interval reward mechanics for minors (under 18 for Colorado chatbot mechanics) | Hard deny for minor segments |
| Any new price point, offer type or segmentation rule | Human approval (see tier table) |
| Monetization simulations run only against store and IAP sandboxes | Production store credentials are not in the agent's scope |
| No sharing of player data with the insurance side (or vice versa) for marketing without notice and consent; never for minors | Separate data domain; no cross-domain tool grants |

Whether any players of any title may be minors is a week-one decision. Until it is answered, treat all titles as potentially reaching minors.

### 4.11 FTC reviews, endorsements and advertising

- The FTC rule on consumer reviews and testimonials (16 CFR Part 465, effective October 21, 2024) bans fake reviews, including AI-generated reviews attributed to people who do not exist or did not have the experience ([eCFR 16 CFR 465](https://www.ecfr.gov/current/title-16/chapter-I/subchapter-D/part-465)).
- The Endorsement Guides (16 CFR 255) require disclosure of material connections; virtual influencers count as endorsers ([eCFR 16 CFR 255](https://www.ecfr.gov/current/title-16/chapter-I/subchapter-B/part-255)).
- Insurance advertising must meet state unfair-trade-practice and advertising rules (NAIC Models 880, 570, 580) and often carrier pre-approval ([NAIC Model 880](https://content.naic.org/sites/default/files/model-law-880.pdf)).
- Meta, YouTube and TikTok require labels on realistic AI-generated media. Insurance and financial ads fall into restricted ad categories with limited targeting; confirm current platform policy before the ads agent runs targeting.

**Marketing agent rules:** drafting is autonomous. Publishing anything that names insurance products, prices, benefits or carriers needs compliance review (and carrier approval where named). Prohibited outright: AI personas presented as real customers or agents, AI-generated reviews or testimonials, and bulk fake engagement.

---

## 5. Consent ledger

An immutable, append-only table in Postgres, mirrored to locked storage. Every outbound action references a consent record ID.

| Field | Description |
|---|---|
| `consent_id` | Primary key |
| `contact_id` | Person the consent belongs to |
| `channel` | Call, SMS, email, AI voice |
| `consent_type` | PEWC, prior express consent, CMS ACA consent, call-recording consent, COPPA parental consent |
| `consent_language` | Exact text shown to the consumer |
| `seller_names` | Seller name(s) listed in the consent (must include YesFig) |
| `captured_at` | Timestamp |
| `ip_address`, `device` | Capture context |
| `source_url` | Page where consent was captured |
| `lead_vendor`, `certificate_id` | Lead vendor and TrustedForm or Jornaya certificate for purchased leads |
| `scope`, `purpose`, `duration` | What the consent covers and for how long (CMS element 1) |
| `consumer_name` / `authorized_rep_name` | CMS element 3 |
| `agent_or_agency_name` | CMS element 4 |
| `revocation_method` | How the consumer can revoke (CMS element 5; TCPA designated method) |
| `revocation_events` | Append-only list of revocations with timestamp, channel and scope |
| `retention_class`, `retention_until` | Retention clock (10 years for ACA/Medicare; at least 5 years for telemarketing) |
| `legal_hold` | Boolean; blocks deletion |
| `prev_hash`, `row_hash` | Tamper evidence |

---

## 6. Audit log

An append-only, hash-chained Postgres table (UPDATE and DELETE revoked), mirrored to Cloud Storage with Bucket Lock retention or a locked Cloud Logging bucket. One row per agent action.

| Field | Description |
|---|---|
| `action_id` | Primary key |
| `ticket_id`, `workflow_run_id` | Link to the ticket and Temporal run |
| `agent_id` | Non-human identity |
| `model`, `model_version`, `prompt_version` / `template_version` | Exact model and prompt used |
| `llm_org` | HIPAA-ready or standard Claude organization (or fallback provider) |
| `tools_called`, `tool_args_hash` | Tools and a hash of the arguments |
| `inputs_data_classes` | Data-class tags of all inputs (see section 8) |
| `untrusted_sources` | External content that fed the action |
| `output_text` / `output_pointer` | Output or a pointer to it |
| `recipient`, `channel` | For outbound actions |
| `policy_checks` | Each policy evaluated (consent, DNC, hours, caps, license, age, budget) with result |
| `policy_decision` | Allow, deny or escalate, with the tier |
| `approver_id`, `approver_license_number`, `approver_license_state`, `approval_timestamp`, `approval_decision`, `approver_edits` | Human approval record |
| `consent_record_id` | Link to the consent ledger |
| `related_entity_ids` | Lead, policy, application, game build, pull request |
| `recording_pointer` / `transcript_pointer` | Call recording or transcript |
| `cost_usd`, `tokens_in`, `tokens_out` | Cost attribution |
| `prev_hash`, `row_hash` | Hash chain |

Retention: 10 years for ACA- and Medicare-related records (including AI decision logs touching enrollment), at least 5 years for telemarketing consent, with legal-hold capability. State producer record-retention periods (commonly 3–7 years) were not verified **[Counsel]**.

---

## 7. Pre-contact gate checks (code-enforced)

Before any outbound email, SMS, call or AI-voice action, the control plane runs these checks in order. Any failure blocks the action and writes a denied row to the audit log. None of these checks may be delegated to a prompt.

| # | Check | Fails when |
|---|---|---|
| 1 | Global and per-agent kill switch | Either switch is on |
| 2 | Channel enabled | AI voice is requested and the AI-voice flag is off (default off) |
| 3 | Consent present | No consent record for this contact and channel |
| 4 | Consent in scope | Consent type, seller name (YesFig), purpose or duration does not cover this message |
| 5 | Consent not revoked | Any revocation event covers this category of contact |
| 6 | National DNC | Number is on the National DNC registry (unless a valid exemption is recorded) |
| 7 | Internal DNC / suppression list | Contact is on the internal DNC or email suppression list |
| 8 | State calling window | Outside 8 a.m.–9 p.m. local time federally, or the stricter state window (for example 8 a.m.–8 p.m. in Florida) |
| 9 | State call caps | Cap reached (for example 3 calls per 24 hours on the same subject in Florida) |
| 10 | License and appointment | The consumer's state and the product line are not covered by an active license (and appointment where needed) for the responsible producer |
| 11 | Age / minor flag | Contact is flagged as a minor, or age is unknown for a gaming monetization or retention action |
| 12 | 10DLC registration | SMS is sent from a number without a registered brand and campaign |
| 13 | Required disclosures present | Template lacks the AI disclosure, CAN-SPAM footer, opt-out instructions, TPMO disclaimer (Medicare) or license number (where required) |
| 14 | Recording consent | Call would be recorded in an all-party-consent state without recording consent |
| 15 | Approval tier satisfied | Required T2/T3/T4 approval is missing or expired |
| 16 | Budget | Remaining agent or department budget is below the estimated cost of the action |

---

## 8. Data classification and allowed LLM accounts

YesFig runs **two Claude API organizations**. Under Claude's HIPAA readiness, the Messages API, prompt caching, computer use and the memory tool are eligible. The Batch API, Files API, code execution, the MCP connector, Managed Agents and Claude Code are **not** eligible, and the setting is permanent per organization ([Claude data retention](https://platform.claude.com/docs/en/build-with-claude/zero-data-retention)). The research notes add that context editing, web fetch, Agent Skills and message threads are also not eligible, and that the API returns a 400 error for non-eligible features under HIPAA readiness. Fable 5.2 requires 30-day retention, so the HIPAA-ready organization runs synchronously on **Haiku, Sonnet and Opus 5.5 only**. US-only inference adds a **1.1x** multiplier ([Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing)).

| Class | Contents | Allowed LLM account | Not allowed | Other handling |
|---|---|---|---|---|
| **Class 4: Health and highly sensitive** | PHI, health conditions and medications, SSN, driver's license, bank data | **HIPAA-ready Claude org only** (Haiku/Sonnet/Opus 5.5, synchronous). Fallback: Gemini through **Vertex AI under the Google Cloud BAA** (not AI Studio), or OpenAI only with a BAA plus zero or modified data retention ([Paubox](https://www.paubox.com/hubfs/gated-assets/ai-healthcare-toolkit/ai-healthcare-hipaa-toolkit.pdf?hsLang=en); [OpenAI HIPAA guide](https://cdn.openai.com/osa/hipaa-guide.pdf)) | Standard org, Batch API, Files API, code execution, MCP connector, Managed Agents, Fable 5.2, hosted memory services without a BAA | Encrypted; never used in marketing or model training; separate GCP project for regulated data |
| **Class 3: Insurance application and policy data** | Applications, policy details (nonpublic personal information under GLBA) | **HIPAA-ready org by default** (recommendation: applications, especially ACA, often contain health and income data) **[Counsel]** | Batch API; standard org unless counsel confirms the specific data carries no health information | Regulated-data GCP project; Row-Level Security by role |
| **Class 2: Contact and lead data** | Names, phone, email, lead source, consent records | HIPAA-ready org for insurance agents (lead forms may contain health details); standard org only for de-identified or marketing-list data | Batch API when the record may contain health details | Consent ledger linkage required for any outbound use |
| **Class 1: Public** | Published marketing content, public web research, competitor data | **Standard org**; Batch API allowed at half price; Fable 5.2 allowed | — | No restrictions beyond brand review |
| **Gaming player data** | Telemetry, accounts, purchases of adult players | **Standard org** | Sharing with the insurance domain for marketing | Separate data domain |
| **Children's data** | Any player who is or may be a minor | Standard org, with agents working on aggregated or pseudonymized telemetry only (recommendation) **[Counsel]** whether raw children's data may go to any LLM vendor under COPPA | Personalized offers, targeted ads without parental consent, cross-domain sharing | Separate tenant or domain; COPPA retention policy |

Every knowledge-base chunk is tagged with department, sensitivity class and source system. Row-Level Security enforces access by the calling agent's role claims, not by prompt instructions ([Supabase RAG with permissions](https://supabase.com/docs/guides/ai/rag-with-permissions)). The LLM gateway routes each request to the correct organization based on the highest data class in the request; a request containing Class 3 or 4 data that targets the standard org is blocked.

---

## 9. Prompt-injection and agent-security controls

Prompt injection is handled structurally, following CaMeL and "design patterns for securing LLM agents" ([arXiv 2503.18813](https://arxiv.org/abs/2503.18813); [arXiv 2506.08837](https://arxiv.org/html/2506.08837v3)):

- External content (emails, web pages, lead forms, player chat, carrier PDFs) is tagged **untrusted**.
- Any context that reads untrusted content gets **no write tools** (plan-then-execute or dual-LLM pattern).
- Plans are fixed before untrusted data is processed.
- Agent-written code runs in E2B Firecracker microVMs with egress allowlists and no ambient credentials ([beri.net sandbox pricing](https://www.beri.net/article/e2b-vs-modal-vs-daytona-agent-sandbox-pricing-isolation-2026)).
- Agents never see OAuth tokens; the MCP gateway holds them, backed by GCP Secret Manager.

### 9.1 OWASP Top 10 for Agentic Applications (2026) mapping

Published December 9, 2025 ([Giskard](https://www.giskard.ai/knowledge/owasp-top-10-for-agentic-application-2026); [Teleport](https://goteleport.com/blog/owasp-top-10-agentic-applications/)).

| ID | Risk | YesFig control |
|---|---|---|
| ASI01 | Agent goal hijack | Untrusted-content tagging; no write tools in contexts that read untrusted data; fixed plans; per-ticket turn caps |
| ASI02 | Tool misuse and exploitation | Cerbos policy check on every tool call by agent identity, tool, data class and amount; typed, read-mostly first-party MCP servers; no generic SQL tool outside analytics |
| ASI03 | Identity and privilege abuse | One GCP service account per agent; least privilege; policy in git with reviewed PRs; T4 for permission changes; tokens brokered by the gateway |
| ASI04 | Agentic supply chain (malicious MCP servers or tools) | Allowlist of vetted vendor MCP servers; pinned versions; license and security review of every new component |
| ASI05 | Unexpected code execution | E2B microVMs or Cloud Run jobs; egress allowlists; no ambient credentials |
| ASI06 | Memory and context poisoning | Agents write to a "proposed" memory table that a validator promotes; provenance on every memory; nothing from emails, web pages, lead forms or player chat auto-promotes to company-wide memory; SOPs change only through reviewed PRs |
| ASI07 | Insecure inter-agent communication | Delegation happens through tickets in YesFig's database, not free-form agent chat; A2A only if needed later |
| ASI08 | Cascading agent failures | Budgets checked before each call; per-agent and global kill switches; Temporal retries with caps; anomaly alerts (any key above 3x its 7-day average) |
| ASI09 | Human-agent trust exploitation | Approval cards show exact payload and untrusted sources; sampled re-review of approvals to detect rubber-stamping; approver workload monitored |
| ASI10 | Rogue agents | Revoke the service account; terminate Temporal workflows; kill switch; immutable audit log |

The widely cited OWASP LLM Top 10 is the 2025 edition; a claimed 2026 edition is unverified ([genai.owasp.org](https://genai.owasp.org/llm-top-10/)).

---

## 10. Approval workflow requirements

- Approval queue with an SLA per tier; stalled approvals are flagged by the performance-monitoring agent.
- T3 approvers must hold an active license for the consumer's state and line, checked automatically against a licensing-verification feed (NIPR sync is suggested in the research).
- Approver edits are captured and counted toward the agent's override rate.
- Four-eyes review for marketing claims about insurance and for gaming price changes.
- Approval bandwidth is a binding constraint. Agents that generate approval work faster than producers can clear it fail the cost-per-completed-task gate (see [09-pilot-validation-plan.md](09-pilot-validation-plan.md)).

---

## 11. Retention schedule

| Record | Minimum retention | Source |
|---|---|---|
| ACA consent and application-review records | 10 years | [CMS consent FAQ](https://cms.gov/files/document/frequently-asked-questions-consumer-consent-application-review-requirements.pdf) |
| Medicare-related records | 10 years (call-recording period under CY2027 unverified) | [42 CFR 422.504](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-B/part-422/subpart-K/section-422.504) |
| AI decision logs touching enrollment | 10 years | Report |
| Telemarketing and TCPA consent records | At least 5 years (TSR); TCPA's federal limitation period is 4 years | [16 CFR 310.5](https://www.ecfr.gov/current/title-16/chapter-I/subchapter-C/part-310/section-310.5) |
| State producer records | Commonly 3–7 years; per-state minimums to be set by counsel | **[Counsel]** |
| Children's data | Per the COPPA written retention policy | [Federal Register](https://www.federalregister.gov/documents/2025/04/22/2025-05904/childrens-online-privacy-protection-rule) |

---

## 12. Required governance documents

These must exist before agents touch customers:

1. AI system inventory and written AI program in the NAIC-bulletin style that carriers will request.
2. T0–T4 approval-tier matrix mapped to every tool.
3. Data-classification scheme separating health, policy, contact, public and gaming/children's data (section 8).
4. Consent-ledger specification (section 5).
5. Audit-log specification (section 6).
6. Retention schedule (section 11).
7. Model 668-style written information-security program with a 72-hour incident-notice runbook.
8. Vendor due-diligence files with BAAs and DPAs.
9. Per-agent SLOs and eval rubrics (see [09-pilot-validation-plan.md](09-pilot-validation-plan.md)).
10. Budget policy (see [07-cost-model.md](07-cost-model.md)).
11. Runbooks for runaway cost, bad customer-facing output, credential leaks, provider outages, stuck approvals and test fleets that fail to tear down.
12. Model change log, bias and accuracy test results, and incident log (exportable for carriers and regulators).
13. COPPA written data-retention policy and information-security program for gaming titles (if any title may reach children).

---

## 13. Items for counsel review

| # | Item | Why |
|---|---|---|
| 1 | List of states and lines YesFig is licensed for; per-state unlicensed-employee rules | The research verified only IA, LA, WA, PA and TX |
| 2 | AI-generated "personalized quotes" and plan ranking | No state bulletin squarely addresses an AI recommending a policy |
| 3 | Whether any carrier relationship makes YesFig a HIPAA business associate | Determines BAA scope and the Class 3 routing rule |
| 4 | Whether Class 3 and Class 2 data may ever use the standard Claude org | Section 8 defaults them to the HIPAA-ready org |
| 5 | TCPA revocation rule effective date and exclusive revocation method | October 2026 order; date unconfirmed in the Federal Register |
| 6 | AI outbound voice: whether to enable at all, and consent language | AI voice is "artificial voice" under the TCPA |
| 7 | Call-recording consent in all-party-consent states | Inbound AI voice |
| 8 | Utah "regulated occupation" coverage of insurance producers | Unconfirmed |
| 9 | Whether gaming companion or character bots fall under CA SB 243, NY Art. 47, OR/WA laws and Colorado HB 26-1263; verify OR/WA bill numbers | Gaming carries more chatbot-law exposure than insurance |
| 10 | COPPA: whether raw children's data may be sent to any LLM vendor; parental-consent flows | Amended COPPA third-party disclosure rules |
| 11 | Loot-box and variable-reward mechanics in each title, by age band | HoYoverse order; Colorado 2027 ban |
| 12 | Medicare call-recording retention under CY2027 (10 vs claimed 6 years) | Unverified secondary source |
| 13 | Per-state producer record-retention minimums | Not verified |
| 14 | Carrier contract terms on AI use, audit rights and marketing pre-approval | NAIC bulletin flow-down |
| 15 | Lead referral fees and any cross-sell between the gaming studio and insurance | Regulated state by state |
| 16 | CCPA ADMT applicability to lead scoring or qualification | Compliance by January 1, 2027 |
| 17 | Colorado SB 26-189 applicability | Effective January 1, 2027; possible challenge |
| 18 | Whether CMS restricts automated tools on HealthCare.gov or EDE partner sites | Not confirmed in research |
| 19 | Restrictive licenses: AutoGPT Platform (Polyform Shield), Dify, Inngest (SSPL), Restate (BSL), n8n (Sustainable Use), Open WebUI and LobeHub, Langfuse and Mastra `ee/` directories | Avoid or review before any use |
| 20 | Platform ad policies for insurance (Meta special ad category, Google Ads insurance rules) | Not verified in research |
