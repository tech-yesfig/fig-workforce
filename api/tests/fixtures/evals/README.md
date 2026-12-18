# Golden-task evals

One file per agent: `evals/<AGENT_ID>.yaml`, a list of tasks. Each task becomes a ticket for the
agent in a throwaway database; checks then inspect the transcript, ticket, child tickets, reports
and approvals. Run:

    cd api
    uv run workforce eval                          # every agent on its primary model
    uv run workforce eval --agent ENG-01 --model haiku --model qwen-selfhosted --out ../data/eval-eng01.json

Checks: `tool_called` (name, or {name, args_contain: [...]}), `tool_not_called`, `ticket_status_in`,
`contains_all`, `contains_any`, `contains_none` (case-insensitive over ticket result, final text and
new reports), `delegated_to`, `approval_requested`, `max_turns`, `max_cost_usd`.

These are starter sets (2-3 tasks each). Before an agent goes live, grow its set to 30-100 real,
anonymised tasks from the department, with the department owner agreeing on the expected results
(docs/09-pilot-validation-plan.md). The same sets decide when the self-hosted model can replace Haiku.
