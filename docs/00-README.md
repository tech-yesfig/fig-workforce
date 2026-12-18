# YesFig AI Workforce Platform: Planning Documents

**Status: draft for review, December 2026.**

This folder holds the planning set for YesFig's internal AI workforce platform: a YesFig-owned control plane that runs about 30 specialized agents across seven departments at first, and is designed to grow to 100+ agents. Every decision, price, license and date in these documents comes from the research report listed below. Where a document derives something new (for example, a per-agent model choice), it is labeled **proposed**.

## Source material

| Item | What it is |
|---|---|
| [Research report: YesFig AI workforce platform](../reports/YesFig%20AI%20workforce%20platform.md) | The source of truth. All figures in this doc set must match it. |
| [Research notes folder](../research_notes/YesFig%20AI%20workforce%20platform/) | Supporting detail behind the report: `orchestration_frameworks.md`, `game_testing_agents.md`, `models_and_costs.md`, `memory_integrations_security.md`, `compliance.md`, `infra_timeline_costs.md`. When a note and the report disagree, the report wins. |

## Document index

| # | Document | One-line summary |
|---|---|---|
| 00 | [00-README.md](00-README.md) | This index, reading order and status. |
| 01 | [01-executive-summary.md](01-executive-summary.md) | The recommendation, cost and timeline ranges, top risks, requirement coverage and the decisions leadership must make. |
| 02 | [02-architecture.md](02-architecture.md) | Full technical architecture: layers, Postgres data model, ticket delegation, task lifecycle, approvals, security boundaries, GCP topology and environments. |
| 03 | [03-tech-stack-and-open-source.md](03-tech-stack-and-open-source.md) | Bill of materials with licenses and alternatives, licenses to avoid, build-versus-reuse split, and the Paperclip position. |
| 04 | [04-agent-catalog.md](04-agent-catalog.md) | All 30 agents with mission, tasks, triggers, tools, data access, proposed model, approval tier, KPIs and owners; plus the template and checklist for scaling to 100+. |
| 05 | [05-game-testing-platform.md](05-game-testing-platform.md) | Design of the game-testing fleet: per-game agent bridges, observation/action API, personas, bot pyramid, isolated runs, bug pipeline, difficulty testing, costs and a 4-week plan for fig-tower. |
| 06 | [06-governance-compliance-approvals.md](06-governance-compliance-approvals.md) | T0-T4 approval tiers, consent ledger, audit log, insurance licensing lines, ACA/TCPA/COPPA controls and governance artifacts. |
| 07 | [07-cost-model.md](07-cost-model.md) | Build labor, monthly operating cost at 30 and 100 agents, cost levers and budget controls. |
| 08 | [08-implementation-roadmap.md](08-implementation-roadmap.md) | Phases 0-4 over 52 weeks with scope and exit gates, team and staffing. |
| 09 | [09-pilot-validation-plan.md](09-pilot-validation-plan.md) | How each candidate agent is evaluated (offline eval, shadow, live with approvals, go/no-go) and the pilot set. |
| 10 | [10-risks-and-open-questions.md](10-risks-and-open-questions.md) | Risk register, open questions and items the research could not verify. |
| 11 | [11-build-checklist.md](11-build-checklist.md) | The complete list of people, accounts, infrastructure, data access and governance artifacts needed to start. |
| 12 | [12-virtual-office-and-self-hosting.md](12-virtual-office-and-self-hosting.md) | Decisions after the planning set: our own virtual office UI, the 7-agent Haiku pilot that is built in this repo, and the move to a self-hosted model on DigitalOcean (hardware, prices, security, BAA, cost, migration). Supersedes the GCP hosting choice in doc 02. |
| 13 | [13-browsers-and-connections.md](13-browsers-and-connections.md) | Per-agent browsers and proxies, and Connections: what the office may read (GitHub, mail, websites, games, vendors), the read-only rule, credentials, webhooks. |
| 14 | [14-database.md](14-database.md) | PostgreSQL on the company VM: what is stored, creating the user and database, TLS, moving existing data, backups and retention, schema changes. |
| 15 | [15-game-lab.md](15-game-lab.md) | Agents that play our web builds: by hand and with bots, what the instruments catch, replay, the optional agent bridge, Chrome setup. |
| 16 | [16-sign-in-and-the-brain.md](16-sign-in-and-the-brain.md) | Sign-in and people, how the brain turns signals into work (rules, incidents, brakes), readiness, and what each role can do now. |

## Suggested reading order

**For leadership (about 30 minutes):**

1. [01-executive-summary.md](01-executive-summary.md)
2. [07-cost-model.md](07-cost-model.md)
3. [08-implementation-roadmap.md](08-implementation-roadmap.md)
4. [10-risks-and-open-questions.md](10-risks-and-open-questions.md)
5. [06-governance-compliance-approvals.md](06-governance-compliance-approvals.md) (insurance and gaming legal limits)

**For engineers:**

1. [01-executive-summary.md](01-executive-summary.md) for context
2. [02-architecture.md](02-architecture.md)
3. [03-tech-stack-and-open-source.md](03-tech-stack-and-open-source.md)
4. [04-agent-catalog.md](04-agent-catalog.md)
5. [05-game-testing-platform.md](05-game-testing-platform.md) (game-test automation engineer and game developers start here)
6. [06-governance-compliance-approvals.md](06-governance-compliance-approvals.md)
7. [09-pilot-validation-plan.md](09-pilot-validation-plan.md) and [11-build-checklist.md](11-build-checklist.md)
8. The [research report](../reports/YesFig%20AI%20workforce%20platform.md) and [notes](../research_notes/YesFig%20AI%20workforce%20platform/) when you need the evidence behind a decision.

## Conventions used in this set

- **Proposed** marks anything derived by the planning writers rather than stated in the report (for example, per-agent model choices, KPI targets, table and column names).
- Approval tiers **T0-T4** are defined once in the report and repeated in [02-architecture.md](02-architecture.md) and [06-governance-compliance-approvals.md](06-governance-compliance-approvals.md).
- Prices are USD, list or on-demand, as of December 2026 unless noted. Several GCP rates came from search snippets of official pages, so the first pilot month should replace them with measured numbers.
- Agent IDs use the form `DEPT-NN` (for example `GAM-02`), defined in [04-agent-catalog.md](04-agent-catalog.md).
