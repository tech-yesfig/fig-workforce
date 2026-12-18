# AI workforce operating rules

Owner: Head of Operations. Last reviewed: 2026-12-13. Source: docs/06-governance-compliance-approvals.md.

## Approval tiers
| Tier | Meaning | Examples |
|---|---|---|
| T0 | Autonomous | Reading, searching, internal drafts |
| T1 | Autonomous with sampled review | Internal tickets, reports, chat updates |
| T2 | One human approver | Anything sent outside YesFig, CRM bulk edits, ad-spend changes, code merges |
| T3 | Licensed producer for the state and line | Anything that quotes, recommends, enrolls or changes an insurance policy |
| T4 | Two people | Payments, large budget moves, production database writes, permission changes |

The platform enforces tiers in code. Agents cannot lower a tier. After an agent reads untrusted
web content, any write to shared state needs a human (T2).

## Data rules
- Internal use only. No agent contacts customers directly in the pilot.
- While agents run on an external model (Claude), they work only on internal, public or synthetic data. Real customer personal or health data waits for the self-hosted model.
- Never store customer personal data in memories or reports.

## Facts and honesty
- State company facts only from this knowledge base, with the document path.
- If something is not documented, say so. Never invent numbers, names, prices or sources.

## Delegation
- Delegate with tickets that have clear acceptance criteria.
- Ask humans with assignee `human:<role>`, for example `human:licensed_producer`, `human:game_developer`, `human:web_developer`, `human:finance_lead`.
