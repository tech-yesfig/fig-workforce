# Agent virtual office UIs: research notes (as of 2026-12-13)

Scope: open-source "virtual office" UIs where AI agents appear as characters at desks, move between rooms and show their current work. Goal: pick a base or a reference for the YesFig agent-workforce control plane (FastAPI + Postgres + LLM gateway; 5-8 agents now, 30 next, then 100+; later self-hosted open-weight models).

Method: GitHub REST API via `gh` (stars, `pushed_at`, last commit on the default branch, latest release, license detected from the LICENSE file), cloned repos where it mattered, web search and itch.io pages for art licenses. Star counts and dates were read on 2026-12-13. "Last commit" means the newest commit on the default branch. "Pushed" can be newer because of pushes to other branches.

---

## 1. TL;DR

- **The screenshot style is from `KbWen/agent-virtual-office`** (MIT). It matches the cast (PM, Architect, Developer, QA, DevOps, Researcher, **Gatekeeper**, Designer), the room signs (ENGINEERING, REVIEW, PLANNING, LOUNGE, RESEARCH, MEETING) and the wall-mounted **SPRINT** board with **TODO / DOING / DONE** columns. Verified in source (details in section 2).
- **No existing project fits YesFig as-is.** Every mature candidate is tied to one agent runtime or one workflow (Claude Code hooks, OpenClaw/Hermes gateway, Paperclip plugin SDK, or its own built-in simulation), uses a fixed cast, or has an art-licensing problem.
- **Recommendation: (c) build our own Phaser 3 renderer** (TypeScript/Vite) inside the Next.js control plane, fed by our own FastAPI event stream (SSE first). Use MIT/Apache projects only as references (code may be copied with attribution): `pixel-agents` (state→animation mapping, layout editor, provider seam), `paperclip-office` (org chart → Tiled floor plan, approvals "Decision box", stuck detection), `agent-virtual-office` (look and feel, status contract), `Claw3D` (runtime seam, possible later 3D view).
- **Art:** do not reuse art from Star-Office-UI (non-commercial only), SkyOffice / Smallville / munder-difflin (they contain LimeZu art, which LimeZu forbids anyone to redistribute), or any repo with no LICENSE file. For our own build, start with CC0 art (Kenney, JIK-A-4 Metro City) or buy LimeZu Modern Interiors/Modern Office for internal use and keep it out of any public repo.

---

## 2. Which project the screenshot comes from

**`KbWen/agent-virtual-office`**: https://github.com/KbWen/agent-virtual-office

Evidence from a clone of commit `444e593` (2026-12-04):
- README "Meet the Team" lists exactly PM, Architect, Developer, QA, DevOps, Researcher, Gatekeeper ("Shield up: 'Prerequisites not met.'") and Designer. https://github.com/KbWen/agent-virtual-office#meet-the-team
- `src/components/PixelOffice.jsx` defines `SprintKanban` and renders the SVG text `SPRINT`, `TODO`, `DOING` and `DONE`. It also draws the room signs `ENGINEERING`, `REVIEW`, `PLANNING`, `LOUNGE`, `RESEARCH` and `MEETING`. https://github.com/KbWen/agent-virtual-office/blob/main/src/components/PixelOffice.jsx
- Two looks: "Classic" (SVG drawn in code) and "Pixel" (PNG sprites). The README screenshot is the Pixel look: https://raw.githubusercontent.com/KbWen/agent-virtual-office/main/docs/assets/pixel/office-pixel-en.jpg

Facts:
- License: MIT, from the LICENSE file ("Copyright (c) 2026 KbWen"). https://github.com/KbWen/agent-virtual-office/blob/main/LICENSE
- 84 stars. Last commit 2026-12-04. Release v1.7.2 (2026-12-04). Created 2026-03-16.
- Stack: React 19 + Vite. The office is **pure SVG**, with no game engine and no canvas. A small Node server (`server.mjs`) has `POST /api/status`, `POST /api/event` and an SSE stream at `GET /api/status/stream`. https://github.com/KbWen/agent-virtual-office/blob/main/server.mjs
- Feed: any HTTP client can POST status. Adapters exist for Claude Code hooks, Codex hooks, Gemini CLI and a generic LLM bridge (`public/hooks/generic-llm-bridge.js`). https://github.com/KbWen/agent-virtual-office/blob/main/docs/INTEGRATIONS.md
- **Hard limit:** the roles are hard-coded. `VALID_ROLES = ['pm','arch','dev','qa','ops','res','gate','designer']` appears in `src/utils/statusContract.mjs` and `src/server/scanSessions.mjs`, and any other role returns HTTP 400. Desk positions are a static `DESK_DATA` array. So it shows **8 role slots, not N agents**, and it cannot scale to 30 or 100+ without a rewrite. INTEGRATIONS.md also says "Supported roles: pm · arch · dev · qa · ops · res · gate · designer".
- Art provenance: `public/assets/characters/pixel-v1/PROVENANCE.md` says the Pixel-look sprites come from an "office visual-direction kit", and the back and action views are "Gemini candidates generated from each role's ORIGINAL master". So the sprites are AI-assisted or AI-generated and ship under the repo's MIT license. Low legal risk. Note that US copyright protection for purely AI-generated art is doubtful, so we could not stop others from copying any of it that we reuse. https://github.com/KbWen/agent-virtual-office/blob/main/public/assets/characters/pixel-v1/PROVENANCE.md
- Security note from its own README: the dev launcher binds to the LAN with no auth by default, and `OFFICE_API_TOKEN` protects writes but not reads or SSE.

Verdict: **the best visual reference** for the look YesFig wants (rooms, sprint board, name tags, role-flavoured idle behaviour). It is **not a base**: fixed cast, SVG renderer and no control-plane features.

---

## 3. Candidates: agent-office projects from 2026

Columns: license as read from the LICENSE file · stars · last commit on the default branch · latest release · stack · how state is fed in · coupling.

### 3.1 Main candidates

| Project | License (LICENSE file) | Stars | Last commit / release | Stack | State feed | Coupling / notes |
|---|---|---|---|---|---|---|
| **pixel-agents** https://github.com/pixel-agents-hq/pixel-agents (formerly `pablodelucca/pixel-agents`) | MIT ("Copyright (c) 2026 Pablo De Lucca") | 10,661 | 2026-11-10 / v1.6.0 2026-11-10 | TS. React 19 + **Canvas 2D** webview, Fastify server. VS Code extension + standalone `npx pixel-agents` web app | Fastify `POST /api/hooks/:providerId` + `GET /ws` (WebSocket). Protocol documented in `core/asyncapi.yaml`. `HookProvider` interface in `core/src/provider.ts` | "Claude Code is supported today; Codex, Gemini, Cursor, and others are on the roadmap" (README). Built around CLI agents in terminals (Directories, embedded terminal, transcripts). Has a layout editor (floors, walls, furniture, named Areas, JSON export), a character wardrobe and pixel editor, and external asset packs |
| **agent-virtual-office** https://github.com/KbWen/agent-virtual-office | MIT | 84 | 2026-12-04 / v1.7.2 | React 19 + SVG, Node server | HTTP POST + SSE | Generic HTTP input, but only the fixed 8 roles (see section 2) |
| **Claw3D** https://github.com/iamlukethedev/Claw3D | MIT | 2,525 | 2026-11-04 / v0.1.4 2026-04-23 | Next.js 16, React 19, three 0.183, @react-three/fiber 9, drei, **and phaser 3.90** (`src/features/office/phaser/OfficeBuilderScene.ts`, `OfficeViewerScene.ts`) | Runtime profiles `openclaw`/`hermes`/`demo` over a WebSocket gateway. `local`/`claw3d`/`custom` use an HTTP seam: `GET /health`, `GET /state`, `GET /registry`, `POST /v1/chat/completions`, plus `agents.message`/`agents.handoff`. https://github.com/iamlukethedev/Claw3D/blob/main/docs/runtime-profiles.md | "Unofficial project… not affiliated with… OpenClaw". It has fleet management, chat, approvals, a layout builder (`/office/builder`), standups and PR review rooms. The HTTP `custom` seam is the closest thing to model-agnostic among the big projects. Release cadence is slow (last release in April) |
| **Star-Office-UI** https://github.com/ringhyacinth/Star-Office-UI | **Split: MIT for code; art is NON-COMMERCIAL ONLY**; guest characters use LimeZu with attribution. https://raw.githubusercontent.com/ringhyacinth/Star-Office-UI/master/LICENSE | 7,611 | 2026-03-11 / v1.0.0 2026-03-06 | Phaser 3.80.1 frontend (`frontend/index.html`, `frontend/game.js`), Flask backend (`backend/app.py`) | `set_state.py` / HTTP push of `state.json`. Join keys let several agents share one office | Made for OpenClaw but drivable over HTTP. Only one state per agent (writing/error/idle…). **The art cannot be used by a company**: its LICENSE says commercial users must replace all art. No commits since March 2026 |
| **munder-difflin** https://github.com/HarnessMD/munder-difflin (formerly `chaitanyagiri/munder-difflin`) | MIT for code ("Copyright (c) 2026 Chaitanya Giri"). The README says the bundled art is LimeZu Modern Interiors, carved out in `LICENSE-ASSETS` | 10,584 | pushed 2026-12-13 / v0.5.5 2026-10-01 | Electron 32 + PixiJS 8 + React 18, node-pty/xterm | Its own orchestrator ("Michael") plus 12 CLI engines and local models. Files-and-git "hive". Webhooks can post work in | A full desktop agent product, not a renderer. **Risk:** it commits LimeZu art to a public repo, but LimeZu's terms say "You can't… distribute the asset to others". Do not copy its assets. It is themed on the TV show *The Office* |
| **paperclip-office** https://github.com/Kshitijm7/paperclip-office | Apache-2.0 | 20 | 2026-11-04 / v0.1.2 2026-10-05 | Paperclip plugin. React 19 + PixiJS 8, with the munder-difflin engine vendored unchanged | Paperclip plugin SDK snapshot per poll (agents, issues, runs, approvals, costs) | Paperclip only. **Best design ideas for scale**: the floor plan is generated as a Tiled map from the org chart ("Departments become rooms"), handoff envelopes fly between desks, a "Decision box" has Accept/Reject buttons, stuck agents get a red desk, name plates change with zoom, and seeding is deterministic. Art: "Scandi wood" was generated for the project. LimeZu is optional and "never committed" |
| **cubicle** https://github.com/caglarutkuguler/cubicle | MIT | 64 | 2026-11-24 / v0.38.2 | JS web app with themes as single files in `public/themes/` | Paperclip, Claude Code, or "any tool that can write a small JS" adapter | Has a KPI board, a waiting/approval hand-raise, per-agent monthly spend and HD themes. Credits: "uses no code or assets from" pixel-agents |
| **claude-office** https://github.com/paulrobello/claude-office | MIT | 636 | 2026-12-08 / no releases | Next.js + PixiJS + **FastAPI** + Zustand | Hooks POST to `http://localhost:8000/api/v1/events`, then the backend pushes over WebSocket to the UI | Claude Code / OpenCode only. Useful because its **FastAPI event-ingest → WebSocket** shape matches YesFig's backend. Has a multi-floor building and a kanban whiteboard mode. Art provenance is not stated and no credits file was found (unverified) |
| **Claude-Office** https://github.com/W17ant/Claude-Office | MIT | 457 | 2026-11-18 / v1.3.0 2026-11-16 | TS | Claude Code (hooks/webhook) | Has rooms (corridor, meeting, server, lunch) and "payroll, electricity and memory meters" (cost, tokens per minute, context). **IP risk**: its "Dunder Mifflin mode" uses characters from the TV show *The Office* |
| **claw-empire** https://github.com/GreenSheep01201/claw-empire | Apache-2.0 | 1,479 | 2026-03-16 / v2.0.4 2026-03-12 | PixiJS 8, WebSocket (`ws`) | Its own orchestrator. Providers via CLI, OAuth or API keys | A complete "CEO desk" sim: 6 departments, kanban (Inbox→Done), meeting minutes, approvals, worktrees. No commits since March |
| **agent-office** (harishkotra) https://github.com/harishkotra/agent-office | MIT | 447 | 2026-09-25 / no releases | **Phaser + Colyseus** + React overlay (TaskBoard, ChatPanel, SystemLog, LayoutEditor) | Agents run their own think loop via Ollama or any OpenAI-compatible API. State syncs through Colyseus | Model-agnostic, but it is a simulation where agents have built-in "brains", not a view of external agents. Vendors a copy of pixel-agents (`pixel-agents-repo/`). The closest existing **Phaser** codebase |
| **my-virtual-office** https://github.com/eliautobot/my-virtual-office | AGPL-3.0 | 497 | 2026-12-12 / v0.17.0 | JS, 2D and 3D | OpenClaw gateway WebSocket, Hermes, Claude Code provider | **Open-core**: the README has a "Demo and Full License" section and a license key gates features. AGPL. Not suitable as a base |
| **pixtuoid** https://github.com/pixtuoid/pixtuoid | MIT | 612 | 2026-12-13 / v0.23.0 | Rust, terminal UI | Coding-agent sessions | Terminal only. Not a web option |
| **Agent-Pixels** (Paperclip plugin) https://github.com/gcampton/Agent-Pixels | **No LICENSE file** (API 404), so all rights reserved | 156 | 2026-06-08 | TS | Paperclip | Do not use its code |
| **agent-town** https://github.com/geezerrrr/agent-town | **No LICENSE file** | 266 | 2026-10-10 | Phaser + Tiled | OpenClaw | Do not use its code |
| **AgentFleet** https://github.com/DBell-workshop/AgentFleet | **BSL 1.1** (Change Date 2030-03-15, then Apache-2.0) | 85 | 2026-04-04 | Python, Phaser | own | Source-available, not open source |
| **pixelfloor** https://github.com/fumeilab/pixelfloor | MIT | 1 | 2026-03-13 | Single HTML file, Canvas 2D. Optional FastAPI server | WebSocket or REST: `POST /api/event {agent,state,speech}`, `POST /api/particle` | A drop-in renderer driven by **external events**, which is the pattern YesFig wants. Toy scale (9 desks) |
| Others seen (small or stale) | MIT unless noted | | | | | `Pixel-Process-UG/agent-office` (74★, last 2026-03-19), `wickedapp/openclaw-office` (220★, 2026-03-24, OpenClaw), `teknium1/hermes-pixel-office` (100★, Hermes), `basriayaz/pixel-office` (40★, Claude Agent SDK), `New-Altitude/Oddboro` (Apache-2.0, 97★, PixiJS Mac app), `androoAGI/starnet` (MIT code; name, logo and station artwork **not** licensed), `KalebKE/PixelOffice` (Apache-2.0, Kotlin), `shahar061/the-office` (ISC, Electron), `psinetron/opencode-visualiser` (MIT, OpenCode), `rullerzhou-afk/clawd-on-desk` (AGPL-3.0, desktop pet, not an office) |

Sources for the table: each repo URL above, `gh api repos/<repo>` / `/license` / `/releases/latest` / `/commits`. Paperclip has **no built-in office view**. A GitHub code search of `paperclipai/paperclip` `ui/src` found no office or pixel scene. Office views come only from third-party plugins (paperclip-office, cubicle, Agent-Pixels). Paperclip itself is MIT with 121,453 stars, last commit 2026-12-13, release v2026.1207.0: https://github.com/paperclipai/paperclip

### 3.2 Classic and research projects

| Project | License (file) | Stars | Last commit | Stack | Feed / coupling | Notes |
|---|---|---|---|---|---|---|
| **a16z AI Town** https://github.com/a16z-infra/ai-town | MIT | 10,923 | 2026-12-08 (no releases) | **Convex** (game engine + DB + vector search), PixiJS 7 + @pixi/react, React 18 | The agents are **simulated inside Convex**: the town is the runtime. LLM is configurable (Ollama, OpenAI-compatible, Together) | Not a renderer you can feed. Moving to FastAPI/Postgres would mean rewriting the backend. Art credits are opengameart.org (George Bailey 16x16, hilau 16x16, ansimuz) and Mounir Tohami's GUI. Check each pack's license before reuse |
| **Stanford Generative Agents (Smallville)** https://github.com/joonspk-research/generative_agents | Apache-2.0 | 22,480 | **2023-08-11** | Django + Phaser 3 front end (`environment/frontend_server/templates/...`) | Offline simulation and replay. Coupled | Abandoned. **Art**: background by PixyMoon, furniture/interior by **LimeZu**, characters by pipoya, all committed to the repo. Apache-2.0 does not relicense that third-party art, so do not reuse it |
| **SkyOffice** https://github.com/kevinshen56714/SkyOffice | MIT | 1,324 | 2025-12-20 | **Phaser 3 + React + Redux + PeerJS + Colyseus**, Tiled `map.tmx` | Multiplayer for humans, no agents | Good **structural** reference (Phaser + Tiled + React overlay + Colyseus). **Art is LimeZu** (`Room_Builder_Office.png`, characters `adam/ash/lucy`), and the README credits LimeZu. Do not reuse the art |
| **WorkAdventure** https://github.com/workadventure/workadventure | **AGPL-3.0 + Commons Clause** for most of it (`play/LICENSE.txt`). The Room API client is MIT. GitHub shows no license because there is no root LICENSE | 5,988 | 2026-12-11 / v1.35.7 | Phaser + Svelte, LiveKit, Synapse, many services | Human virtual office. Has a Room/scripting API | Heavy to run. AGPL network copyleft + Commons Clause. Built for human video meetings. Not a fit for an agent dashboard |
| **ChatDev** https://github.com/OpenBMB/ChatDev | Apache-2.0 | 34,963 | 2026-10-30 / v2.2.0 2026-03-23 | Python | The old pixel "visualizer" (Flask `visualizer/app.py`, `replay.html`) exists only on the `chatdev1.0` branch. It **replays logs** and is not a live office | ChatDev 2.0 `main` has no visualizer directory |
| **MetaGPT** https://github.com/FoundationAgents/MetaGPT | MIT | 71,636 | 2026-01-21 / v0.8.1 (2024) | Python | No office renderer in the open-source repo | MGX/"Atoms" is the closed commercial product (https://www.producthunt.com/p/metagpt-x/mgx). No open "virtual office" view found (unverified beyond marketing pages) |
| **AgentVerse** https://github.com/OpenBMB/AgentVerse | Apache-2.0 (the `ui/` Phaser template carries MIT © Richard Davey) | 5,176 | **2024-09-09** | Python + Phaser `ui/` | The "Pokemon" walking demo exists "only in `release-0.1`" | Abandoned |

### 3.3 3D options

| Project | License | Stars | Last commit | Stack | Coupling | Notes |
|---|---|---|---|---|---|---|
| **Claw3D** https://github.com/iamlukethedev/Claw3D | MIT | 2,525 | 2026-11-04 | Next 16 + R3F 9 + drei + three 0.183 | OpenClaw/Hermes gateway, or generic HTTP seam | The most complete 3D agent office. Furniture GLBs are in `public/office-assets/models/furniture/` (`chairDesk.glb`, `loungeDesignChair.glb`…). The file names match Kenney's CC0 Furniture Kit, but no credit file was found, so provenance is **unverified** |
| **hermes-virtual-office** https://github.com/JuniorXcoder/hermes-virtual-office | MIT | 188 | 2026-10-09 | Three.js | Hermes Agent | Desks per division, meeting minutes |
| **agent-office-3d** https://github.com/vitormenoli/agent-office-3d | MIT | 72 | 2026-12-05 (new) | React Three Fiber | Claude Code | Too new to judge |
| **Agentshire** https://github.com/Agentshire/Agentshire | MIT | 1,322 | 2026-04-15 | Three.js | OpenClaw/QClaw plugin | Town and office with KayKit + Kenney models (see its `THIRD_PARTY_NOTICES.md`) |
| **my-office** https://github.com/khanh020905/my-office | MIT | 321 | 2026-11-14 | Three.js | Claude Code | Its credits table lists Kenney Car Kit (CC0) |
| **DeskRPG** https://github.com/dandacompany/deskrpg | **Sustainable Use License** (source-available, not OSI). Read from `LICENSE.md` | 243 | 2026-10-19 | Three.js, Quaternius CC0 bases | Hermes | The license restricts running it as a managed service for others |
| **AgentOfficeHQ** https://github.com/enciyo/AgentOfficeHQ | MIT | 30 | 2026-12-01 | 3D | Coding agents | Small |
| **ai-office** https://github.com/Gaurav2693/ai-office | MIT | 75 | 2026-03-31 | Three.js isometric | 9 fixed agents | Demo |

**3D vs 2D trade-offs.** This is engineering judgment, not measured.
- 3D costs more art (GLB models, rigging, animation clips), camera UX (orbit, zoom, occlusion by walls) and GPU load on office laptops. Name tags and status text are harder to keep readable (billboards or a DOM overlay).
- 3D gets worse as density grows. 100+ agents means many skinned meshes, and you need instancing plus LOD.
- A 2D top-down tilemap stays readable at high density, is cheap on mobile, and matches the team's Phaser skills.
- Claw3D proves that R3F works for a 3D agent office and could be added later as an optional "showcase" view on the **same event stream**.
- CC0 3D art exists (Kenney Furniture Kit, KayKit, Quaternius), so art is not the blocker for 3D. Effort and readability are.

---

## 4. Art asset licenses

| Asset | Price | Commercial use | Redistribution | Credit | Source |
|---|---|---|---|---|---|
| **LimeZu Modern Interiors** (complete) | ≥ $1.50 | "use the asset in any commercial or non commercial project" | **"You can't: Resell or distribute the asset to others"** | "Credits required" | https://limezu.itch.io/moderninteriors |
| LimeZu Modern Interiors (free version) | free | Reported as personal projects only. This comes from itch comments; we could not read the license file in the free zip (**unverified**) | no | yes | https://limezu.itch.io/moderninteriors (comments) |
| **LimeZu Modern Office** | $5 ($2.50 on sale at time of check) | yes | **"CAN'T resell or distribute the asset to others"** | "Credits required" | https://limezu.itch.io/modernoffice |
| **Office Interior Tileset 16x16** (Donarg, now RetroPi-Art; recommended by pixel-agents docs) | ≥ $2 | yes | **"CAN NOT resell and distribute… (even if the tileset is edited)"** | "Credit is Required" | https://retropi-art.itch.io/officetileset |
| **JIK-A-4 Metro City** characters (pixel-agents art base) | free | yes (author: "Yes you can also use it in a commercial project") | CC0 | optional | https://jik-a-4.itch.io/metrocity-free-topdown-character-pack |
| **Kenney** (e.g. Roguelike Indoors, 480 assets; 3D Furniture Kit) | free | CC0 | CC0 | not required | https://kenney.nl/assets/roguelike-indoors |
| **0x72 DungeonTileset II** | free | CC0 ("use this tileset for whatever you like") | CC0 | optional | https://0x72.itch.io/dungeontileset-ii (dungeon theme, not an office) |
| **Pipoya RPG Tileset 32x32** | free | "For commercial or personal use" | **"Not redistribute or resell this assets"** | optional | https://pipoya.itch.io/pipoya-rpg-tileset-32x32 |
| Star-Office-UI art | n/a | **Non-commercial only. Commercial users must replace all art** | n/a | n/a | https://raw.githubusercontent.com/ringhyacinth/Star-Office-UI/master/LICENSE |

**Flags**
- **Do not use:** Star-Office-UI art, in any YesFig context. Internal business use is still commercial use.
- **Do not copy from these repos:** LimeZu-derived files committed in SkyOffice, Smallville and munder-difflin. Those repos' own licenses (MIT/Apache) cannot grant rights to LimeZu art. If we want LimeZu, buy it ourselves.
- **Do not reuse code from repos with no LICENSE file** (Agent-Pixels, agent-town). By default, all rights are reserved.
- **LimeZu or Donarg for YesFig:** buying one copy is fine for an internal tool, because commercial use is allowed. Keep the files in a **private** repo and never publish them, the same way paperclip-office keeps LimeZu out of git. Serving the sprites to employees' browsers as part of the app is use of the asset, not handing the pack to others. Note that this reading of "distribute" is our interpretation, not legal advice.
- **AI-generated sprites** (agent-virtual-office, paperclip-office "Scandi wood") can be reused under those repos' MIT/Apache licenses. Our own exclusivity over such art would be weak.
- **IP:** W17ant/Claude-Office and munder-difflin use names and characters from the TV show *The Office*. Avoid those themes.
- **Safe default for a public or open-sourced build:** Kenney (CC0) and JIK-A-4 Metro City (CC0), plus our own game-studio art. YesFig is a game studio, so commissioning a custom office tileset and role sprites is cheap and removes every license question.

---

## 5. Scaling from 5 to 100+ agents (visual)

Seen in candidates:
- agent-virtual-office: 8 fixed slots. Does not scale.
- pixel-agents: free-form layout plus named Areas. Scales to tens with a hand-made layout.
- paperclip-office: floor plan generated from the org chart, rooms per department, zoom-dependent plates. Designed for "fifteen agents" and up.
- claude-office: multi-floor building.
- claw-empire: six departments.

What YesFig needs at 30 and at 100+:
1. **Generated layout, not hand-placed desks.** Department/team → room, agent → stable desk. Generate Tiled JSON from Postgres (`teams`, `agents`) the way paperclip-office does (`src/layout/generate.ts`). Also allow hand-edited Tiled rooms for special spaces (meeting room, lounge, Gatekeeper's review desk).
2. **Multiple floors or tabs** per division, plus a minimap. Camera pan/zoom with "fly to agent" from a roster search.
3. **Level of detail.** Zoomed out: status dot and first name only, plus per-room counters ("Engineering 12 working / 2 blocked / 1 waiting approval"). Zoomed in: full sprite, tool bubble, task tag. Use Phaser BitmapText for tags rather than DOM so 100+ labels stay cheap.
4. **Event coalescing.** The server keeps the authoritative snapshot. Send a snapshot on connect, then deltas. The client throttles per-agent updates to a few per second. Walking or ambient animation must never be read as evidence of work (agent-virtual-office states this explicitly in its README).
5. **Decoration off by default above N agents.** Pets, wandering and coffee breaks become noise at 100.
6. Phaser 3 easily renders hundreds of animated sprites. The real limits are human readability and text rendering, not the engine (engineering judgment).

---

## 6. Recommendation for YesFig

**Choose (c): build our own renderer in Phaser 3 + TypeScript/Vite, embedded in the Next.js/React control plane. Use existing projects as references only.**

Why not (a) adopt or (b) fork:
- **Coupling.** pixel-agents is built around CLI agents in terminals (Directories, embedded terminals, Claude transcripts). Claw3D speaks its gateway protocol and keeps its own "Studio" state. Paperclip plugins need Paperclip. AI Town is a Convex simulation. Star Office, agent-virtual-office and claw-empire each assume their own state model. YesFig's source of truth is FastAPI + Postgres, and the office must be a **view** of it, not a second runtime.
- **Renderer mismatch.** The top candidates use Canvas 2D (pixel-agents), SVG (agent-virtual-office), PixiJS (paperclip-office, munder-difflin, claw-empire, claude-office) or R3F (Claw3D). The team's skill is Phaser 3 + Tiled. Owning the scene code means we can customize it without limit and change runtimes freely (Claude Haiku now, open-weight models later). Only the event schema matters.
- **Licensing.** The biggest-looking projects carry art we cannot use (Star Office, LimeZu in SkyOffice, Smallville and munder-difflin), or they use AGPL, Commons Clause, BSL or Sustainable Use licenses.
- **Scale.** Nothing open source today is proven at 100+ concurrently visible agents.

The renderer itself is a normal game-studio task for this team: a tilemap, sprites, pathing between rooms, bubbles and a camera. The control-plane panels are ordinary React.

If speed matters more than fit (prototype in days): **fork `pixel-agents` (MIT)**. Write a `HookProvider` that subscribes to our FastAPI SSE stream instead of Claude hooks, and hide the terminal/Directory features. Treat it as a throwaway demo, not the base.

**What to borrow, all from permissive licenses; keep each NOTICE/attribution:**

| From | Borrow |
|---|---|
| pixel-agents (MIT) | Activity→animation mapping (typing when editing, reading when searching, bubble when waiting); layout JSON and editor concepts; character wardrobe; the provider seam (`core/src/provider.ts`, `core/asyncapi.yaml`) |
| agent-virtual-office (MIT) | The look: rooms, sprint board, role cast, desk-seated "working" pose; its status contract and SSE stream (`src/utils/statusContract.mjs`, `server.mjs`); the rule that ambient scenes are never evidence |
| paperclip-office (Apache-2.0) | Org chart → Tiled map generation, handoff envelopes, "Decision box" approvals, stuck detection (no run events for N minutes), zoom-dependent name plates, deterministic seeding |
| Claw3D (MIT) | Runtime seam (`/health`, `/state`, `/registry`); approvals and chat UX; optional later 3D view on the same stream |
| claude-office (MIT) | FastAPI ingest (`/api/v1/events`) → WebSocket push pattern |
| SkyOffice (MIT **code only**) | Phaser 3 + Tiled + React overlay + Colyseus project structure (not the art) |

**Suggested architecture**
- Backend: FastAPI keeps the authoritative agent, task, approval and cost state in Postgres. Every state change emits a domain event (Postgres `LISTEN/NOTIFY` or an outbox table).
  - `GET /office/snapshot`
  - `GET /office/stream` (SSE: simple, proxy-friendly, auto-reconnect with `Last-Event-ID`)
  - REST `POST` for commands (chat, approve/reject, pause, reassign)
  - Upgrade to WebSocket only if needed.
- Event schema, runtime-agnostic:
  - `agent.status {agent_id, status: idle|thinking|working|waiting_input|waiting_approval|blocked|error|offline, activity: read|write|run|search|review|meet, task_id, label, room_hint}`
  - `task.moved {task_id, from, to, assignee}`
  - `handoff {from_agent, to_agent, task_id}`
  - `approval.requested|resolved`
  - `cost.updated {agent_id, usd, tokens, model}`
  - `message {agent_id, preview}`
  - The LLM gateway and agent workers emit these events. The office never talks to a model or an agent runtime directly.
- Frontend: a Next.js shell (roster, inspector, chat, approvals inbox, board, cost) plus a `<PhaserOffice/>` canvas component. Maps are Tiled JSON: generated per org, with hand-made special rooms. Phaser web runs in mobile browsers. React Native can embed it in a WebView.
- Godot 4 is possible, but its web export is a WASM build that is heavier to load and harder to mix with React panels (judgment). Keep Godot for a possible native or desktop client later.

**UI features that matter for managing agents (build these first):**
1. Live status ring or colour per agent: working / waiting on human / blocked / error / idle. Plus **stuck detection** (no events for N minutes).
2. **Approvals inbox** (Gatekeeper's desk): accept/reject with context, also badged on the character.
3. **Click agent → inspector**: current task, last tool calls, recent output tail, chat/steer box, pause/stop.
4. **Task board** (TODO/DOING/REVIEW/DONE) linked to agents. The wall sprint board can be a mini-view that opens the real board.
5. **Cost meter**: per agent, per team and per day, with budget alerts. Show the model in use, which matters for the Haiku → open-weight switch.
6. **Activity log / timeline** with filters, plus handoff visualisation between agents.
7. Roster search with "fly to", and per-room counters at high zoom-out.

**Decoration (optional, off at scale):** coffee and lounge wandering, pets, plants, day/night cycle, seasonal themes, postcards, idle chatter, music.

**Licensing risk summary for (c):** low. We own the code. Permissive references need attribution only (MIT/Apache NOTICE). Art risk goes to zero with CC0 or commissioned art. Paid LimeZu or Donarg is acceptable in a private repo for internal use, with credit given.

---

## 7. Not verified / caveats
- pixel-agents art: the README says the art is "based on" JIK-A-4 Metro City (CC0). CHANGELOG says PR #117 "Replaces bundled proprietary tileset with open-source assets". No per-asset license or credits file was found in the repo, so the exact license of every bundled furniture PNG is **unverified**. https://github.com/pixel-agents-hq/pixel-agents/blob/main/CHANGELOG.md
- Claw3D furniture GLBs: probably Kenney (CC0) judging by file names. No credit file found. **Unverified.**
- claude-office (paulrobello) art provenance: not stated. **Unverified.**
- LimeZu free-version terms come from itch comments, not the license file. **Unverified.**
- MGX (MetaGPT X) office view: only marketing pages found. No public repo. **Unverified.**
- Star counts change daily. Values are from the GitHub API on 2026-12-13.
- Several projects (agent-office-3d, AgentOfficeHQ, Oddboro) are weeks old. Maturity is unknown.
- Performance statements about Phaser, 3D and Godot web export are engineering judgment, not benchmarks.
