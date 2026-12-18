# YesFig AI Workforce

Internal platform where YesFig's AI agents work tickets, delegate to each other, ask humans for approval, and show up live in a pixel-art virtual office.

**Pilot:** 10 agents across 7 departments, on Claude Haiku 5.5. **Target:** YesFig's own model on DigitalOcean.

| Folder | What it is |
|---|---|
| `api/` | Python control plane: FastAPI, agent runtime, worker, model router, evals and tests |
| `office/` | Virtual office dashboard: Vite + TypeScript + Phaser |
| `agents/` | One YAML spec per agent: mission, tools, model, data policy, budgets, schedule, look |
| `config/` | `models.yaml` (model aliases and providers), `office.yaml` (departments and rooms), `playbooks.yaml` (how the office reacts to what it notices) |
| `knowledge/` | Company knowledge base the agents search; the first folder is the namespace |
| `evals/` | Golden tasks per agent, used to choose models and gate go-live |
| `infra/` | Docker Compose for the control plane; `digitalocean/` for the GPU model server (Terraform + vLLM) |
| `docs/` | Planning set. Start with `docs/12-virtual-office-and-self-hosting.md` for the current decisions. |

## Run it locally

Requirements: Python 3.11+ with [uv](https://docs.astral.sh/uv/), and Node 20+.

```bash
cd api && uv sync
```

```bash
cd office && npm install
```

### Demo mode (no model, no cost)

Agents follow a scripted routine that exercises everything:
- knowledge search;
- delegation (characters walk to each other);
- approvals (they queue at the Approvals desk);
- closing tickets.

```bash
cd api && WORKFORCE_FORCE_MODEL=demo WORKFORCE_AUTH_REQUIRED=false WORKFORCE_DATABASE_URL=sqlite+aiosqlite:///../data/demo.db uv run workforce serve
```

`WORKFORCE_AUTH_REQUIRED=false` skips sign-in. Use it on your own machine only.

```bash
cd office && npx vite --port 5173
```

Open http://localhost:5173. Press **Report an issue**, or click an agent to chat with it.

### Sign-in, connections, playing games

- **Sign-in** is on by default. The first account comes from `WORKFORCE_ADMIN_EMAIL` and `WORKFORCE_ADMIN_PASSWORD` in `.env`; add more people under **Setup (gear) → People**. See `docs/16-sign-in-and-the-brain.md`.
- **Connections** (Setup → Connections) are what the office may read: GitHub, an inbox, websites, games, vendor accounts. Read-only by design. See `docs/13-browsers-and-connections.md`.
- **Signals** tab: what came in and what the office did about it. Rules live in `config/playbooks.yaml`.
- **Games**: add a game's web build as a connection and press **Play it now**. Needs Chrome on the API server. See `docs/15-game-lab.md`.

### With Claude Haiku

Get an API key from console.anthropic.com and export it. Never commit it.

```bash
export ANTHROPIC_API_KEY=...
```

```bash
cd api && uv run workforce serve
```

Pilot data rule: while agents use an external model, give them only internal, public or synthetic data.

### With OpenAI (gpt-6-luna)

Same list price as Haiku 5.5. Route every agent to it with `WORKFORCE_FORCE_MODEL=luna`, or set one agent's `model.primary: luna`.

Put the key in `fig-workforce/.env` (git-ignored; copy `.env.example`), then:

```bash
cd api && uv run workforce serve
```

`.env` sets `WORKFORCE_FORCE_MODEL=luna`. Variables already exported in your shell override the file.

## Everyday commands (from `api/`)

```bash
uv run workforce validate          # check agents/*.yaml, office.yaml, models.yaml
```

```bash
uv run pytest -q                   # offline tests (no network, no cost)
```

```bash
uv run workforce eval --agent ENG-01 --model haiku        # golden-task evals (calls the model; costs a few cents)
```

```bash
uv run workforce verify-audit      # check the hash-chained audit log
```

```bash
uv run workforce user add someone@yesfig.com   # also: user reset <email>, user list
```

```bash
uv run workforce secret-key        # a new WORKFORCE_SECRET_KEY for stored connection credentials
```

## Add an agent

1. Copy an existing file in `agents/<department>/` and change the following:
   - `id`, `name`, `mission`, `responsibilities` and `guardrails`;
   - `tools`, `delegates_to` and `limits`;
   - `appearance` (the office character).
2. Add `evals/<ID>.yaml` with real tasks and checks.
3. Run `uv run workforce validate` and `uv run workforce eval --agent <ID>`.
4. Restart the API. The office places the new desk automatically.

## Move to YesFig's own model

See `infra/digitalocean/README.md`. In short:
1. Provision the GPU node.
2. Set `SELFHOSTED_LLM_BASE_URL` and `SELFHOSTED_LLM_API_KEY`.
3. Compare models with `workforce eval --model haiku --model qwen-selfhosted`.
4. Switch each passing agent to `model.primary: qwen-selfhosted` with `allow_external_llm: false`.

## Configuration (environment, prefix `WORKFORCE_`)

| Variable | Default | Purpose |
|---|---|---|
| `WORKFORCE_DATABASE_URL` | SQLite in `data/` | Use `postgresql+asyncpg://…` in production |
| `WORKFORCE_AUTH_REQUIRED` | true | Sign-in for the office and API. `false` for local development only |
| `WORKFORCE_ADMIN_EMAIL`, `WORKFORCE_ADMIN_PASSWORD` | empty | Creates the first account once, at start |
| `WORKFORCE_API_TOKEN` | empty | Optional bearer token for scripts; cannot manage people or connections |
| `WORKFORCE_SECRET_KEY` | empty | Encrypts stored connection credentials (`uv run workforce secret-key`) |
| `WORKFORCE_CODE_ROOTS` | `[]` | Folders a "Code folder" connection may read |
| `WORKFORCE_ALLOW_PRIVATE_TARGETS` | false | Let connections and playtests reach this machine or network |
| `WORKFORCE_CHROME_BIN` | auto | Chrome or Chromium used to play games |
| `WORKFORCE_CORS_ORIGINS` | localhost:5173 | Dashboard origins; also enforced on the WebSocket |
| `WORKFORCE_FORCE_MODEL` | empty | Route every agent to one alias, e.g. `demo` |
| `WORKFORCE_KILL_SWITCH` | false | Stop all agent work |
| `WORKFORCE_MAX_CONCURRENT_RUNS` | 4 | Parallel agent runs |
| `WORKFORCE_TIMEZONE` | America/Chicago | For schedules and dates in prompts |
