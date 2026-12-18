# Hiring model: agents you hire, train, connect and organise

Approved in chat on 2026-12-17. Replaces the ten fixed YAML agents.

## Why

Ten hand-written agents with fixed tool lists were hard to run and hard to change. The admin wants to treat agents like staff: hire one by describing the position, give it access to plugins, connect it to colleagues, and train it with plain instructions, files and voice notes. Two permanent officers keep the place running: an Officer who receives every issue and assigns it, and a Reporter who turns all output into a decision dashboard.

## Goals

- Hire, put on leave, return, and terminate agents from the office. Name, position (free text) and context (free text) are all the admin gives.
- GPT Luna (whatever `WORKFORCE_FORCE_MODEL` routes to) writes two job descriptions: short (cards) and long (opens in a modal). Both are stored in the database only.
- Plugins are generic: a plugin grants an agent every tool that comes with it. Existing connection types become plugins; add a built-in Web reader and an MCP server plugin.
- An org board where the admin draws lines between agents with an action word and one of three behaviours.
- Permanent Officer (intake and routing) and Reporter (dashboard and briefing). They cannot be hired, put on leave or terminated. They can be trained.
- Training: chat, voice note, long text and up to 30 files per session, in any order. The agent turns it into updated instructions, a workflow, and triggers; the admin confirms a summary before it takes effect. Every confirmed version is kept and can be restored.
- Start with two hired agents: a Playtest agent and an SEO agent.

## Non-goals

- No change to the read-only rule for outside systems, drafting-only email, or the approval tiers.
- No self-hosted model work here. The hiring and training calls use the same model route as the agents.
- No native mobile app testing, no new outside data sources beyond MCP.

## Anti-goals

- An agent that can write to an outside system without a person approving the call.
- Training that silently changes an agent: nothing takes effect until the admin confirms.
- A Reporter that burns money re-writing the same briefing on every tiny change.

## Decisions

### Employment terms

| Status | Meaning |
|---|---|
| `hiring` | Job description is being written (or failed; retry available). Gets no work. |
| `employed` | Works normally. |
| `on_leave` | Gets no new work, triggers off, runs pause. Tickets wait or go to the Officer. |
| `terminated` | Kept in records read-only. Open tickets go back to the Officer; plugin grants and org lines are removed. |

Permanent staff: `OFFICER` and `REPORTER`. Hired agents get ids `AG-001`, `AG-002`, ...

### Data model (migration 0003)

- `agents`: id, name, position, context, status, role (`officer` | `reporter` | `worker`), permanent, jd_short, jd_long, jd_error, instructions_version, fruit, limits (JSON: daily, per run, turns), board (JSON x/y), hired_by, created_at, updated_at, terminated_at.
- `agent_instructions`: id, agent_id, version, summary, instructions_md, triggers (JSON), session_id, created_by, created_at.
- `training_sessions`: id, agent_id, status (`open` | `synthesizing` | `proposed` | `confirmed` | `discarded` | `error`), proposal (JSON), error, created_by, created_at, decided_at.
- `training_inputs`: id, session_id, kind (`chat_admin` | `chat_agent` | `voice` | `text` | `file`), text, filename, path, bytes, status (`ok` | `unsupported` | `error`), note, created_at.
- `relationships`: id, from_agent (the producer), to_agent (the receiver), verb, behavior (`copy` | `handoff` | `approve`), created_by, created_at.
- `tickets.relation` (JSON, nullable): links a follow-up ticket to the relationship and the ticket it came from.

### Runtime

- The `Registry` is rebuilt from the database at start and after every change (hire, status, training confirm, plugin grant, org line). Its `AgentSpec` objects are what the loop, worker and brain already use.
- An agent's tools = always-on tools + core tools for its role + the tools of every plugin it is granted.
- Plugin tool map: `game` → play tools; `website` → SEO audit, crawl, targets, PageSpeed; `pagespeed` → PageSpeed; `cloudflare` → traffic; `search_console` → search results; `github`/`local_code` → code and issue tools; `email` → drafting; `web_reader` (built-in, no config) → fetch_webpage; `mcp` → that server's tools.
- MCP: Streamable HTTP servers only (no local commands). Tools the server marks read-only run freely (T0); every other tool needs a person's approval for each call (T2). Results count as outside content.
- New connections start with no agents granted. Existing grants map GAM-01/GAM-02 to the Playtest agent, MKT-03 to the SEO agent; `*` becomes no one.
- Old YAML agents and their evals move to `api/tests/fixtures/` and stay only as test fixtures. When `agents_dir` holds YAML files the registry loads them instead of the database (tests).

### Officer

- Every issue still goes to the Officer (`config/office.yaml` dispatcher). Playbook rules that send things to people (security, certificates, unreachable games) still run first.
- Then agents' event triggers are checked (exact match, free). A match assigns straight to that agent, with the Officer named as the router in the ticket thread.
- Otherwise the Officer reads the roster (position, short job description, triggers, who is on leave) and assigns.

### Relationships

- The line always points the way output moves, from producer to receiver. The action word is free text for display and for the receiver's ticket title.
- When a producer's ticket finishes (`done` or `review`):
  1. If it has `approve` lines, it waits in `review` and each approver gets a validation ticket. The approver calls `validate_work` with approve or reject and notes. All approve → the ticket is done and the other lines fire. A reject → back to the producer with the notes. Three rejections → blocked for a person.
  2. Otherwise `copy` lines give each receiver a ticket with the output to act on per its own instructions, and `handoff` lines give the receiver a ticket to continue the work.
- Guards: no self-lines, no duplicate lines, follow-up chains stop at depth 5.

### Reporter

- `GET /api/dashboard` computes the numbers live: open, in progress, waiting, blocked, done today and this week, spend, 14-day flow, per-agent table, items needing a decision, latest outputs.
- A written briefing is a Reporter run when tickets moved since the last briefing and the last one is at least 10 minutes old. Its final text is saved as a `briefing` report and shown at the top of the dashboard.

### Hiring

- `POST /api/staff/hire` stores the agent as `hiring` and starts a background call that returns JSON `{short, long}`. Long covers purpose, responsibilities, inputs, outputs and format, quality bar, boundaries, escalation. Success → `employed`.
- Failure keeps `hiring` with the error and a Retry button.

### Training

- A session collects inputs in order. Chat messages get a reply from the agent (no tools), which asks clarifying questions.
- Voice notes and audio files are transcribed with OpenAI (`WORKFORCE_TRANSCRIBE_MODEL`, default `whisper-1`) until the self-hosted model exists.
- Files upload one at a time as raw bodies (no size limit in the app; streamed to `data/training/`). Text is read from plain text, Markdown, CSV, JSON, HTML, Word, Excel and PowerPoint. PDF needs the `pypdf` package. Images are kept but not read.
- Long material is condensed per file before synthesis.
- "Update instructions" returns JSON `{summary, instructions, triggers, questions}`. Instructions cover role, inputs and where they come from, workflow steps, outputs and required format, where outputs go, quality checks, boundaries and escalation. Triggers are either event triggers (`kind`, `type`, `source`, `min_severity`, `where` on payload fields) or schedules (`cron`, `title`). Invalid triggers are dropped with a note.
- Confirm stores a new `agent_instructions` version and rebuilds the registry. Restore makes an old version current again.

### Office UI

- Top navigation switches full-screen views: Office (pixel office and side panel, unchanged), Staff, Plugins, Org board, Dashboard.
- Staff: cards, Hire form, agent page with job description modal, status actions, budgets, plugins, org lines, instruction history and Train.
- Training: timeline of inputs, composer tabs Chat / Voice / Text / Files, Update instructions, proposal review with Confirm and Discard.
- Plugins: the existing connection setup plus built-ins and MCP, with the agents allowed to use each.
- Org board: drag agents, drag from a handle to another agent to draw a line, then type the action word and pick the behaviour.
- Dashboard: briefing, numbers, flow chart, per-agent table, decisions needed, latest outputs.

## Build order

1. Schema, models, registry from the database, bootstrap, fixtures for old tests.
2. Hire, leave, return, terminate, job descriptions, staff API.
3. Plugins: tool map, Web reader, MCP client and tools, access API.
4. Org lines, follow-up engine, `validate_work`.
5. Officer triggers in the brain; Reporter dashboard and briefing.
6. Training: sessions, inputs, extraction, transcription, synthesis, confirm, restore.
7. Office UI views.
8. Bootstrap the Playtest and SEO agents with their plugins; tests and an end-to-end run on the demo model.

## Left to the builder

Exact prompt wording, chart styling, file-type coverage beyond the list above, and the fruit each new hire is drawn as.
