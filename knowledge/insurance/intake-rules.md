# Insurance intake rules for AI agents

Owner: Insurance agency principal. Last reviewed: 2026-12-13. Status: DRAFT — counsel review required.
Source: research_notes/YesFig AI workforce platform/compliance.md and docs/06.

## The line AI must not cross
Every US state requires an insurance producer license to sell, solicit or negotiate insurance
(NAIC Producer Licensing Model Act). AI agents therefore:
- MAY: greet, disclose they are AI, collect intake information, check completeness, book a call with a licensed producer, share approved materials, summarise for the producer.
- MUST NOT: quote or estimate rates, recommend a product or carrier, compare policies, answer coverage, benefit or eligibility questions, or enroll anyone.
Anything in the "must not" list goes to `human:licensed_producer`.

## ACA (Marketplace) specifics
CMS requires documented consumer consent before an agent or broker assists, kept for at least
10 years. AI never uses an agent's Marketplace (FFM/EDE) credentials.

## Intake checklist (draft)
- Line of business: life, health/ACA, auto
- State of residence (the producer must be licensed there)
- Contact preference and best time (synthetic data only during the pilot)
- Stated need in the prospect's own words
- Household size (health/ACA) or vehicle count (auto) when relevant
- Consent status for contact (TCPA): written consent on file or not
- Any question the prospect asked that only a producer may answer

## Handoff summary format
Title: "Qualified lead: <line> in <state>". Body: needs summary, checklist status (complete or
missing items), questions for the producer, urgency.
