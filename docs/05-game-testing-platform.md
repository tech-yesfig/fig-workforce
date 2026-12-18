# Game Testing Platform

**Status: draft for review, December 2026.** Source of truth: [research report](../reports/YesFig%20AI%20workforce%20platform.md); supporting detail from [game_testing_agents.md](../research_notes/YesFig%20AI%20workforce%20platform/game_testing_agents.md) and [infra_timeline_costs.md](../research_notes/YesFig%20AI%20workforce%20platform/infra_timeline_costs.md). API shapes, persona parameter values, run templates and the 4-week plan are **proposed**. Cost figures marked "estimate" are calculations from cited unit prices, not published numbers; per-bot and per-emulator density figures are unbenchmarked assumptions that the pilot must replace with measurements.

Related: [02-architecture.md](02-architecture.md), [04-agent-catalog.md](04-agent-catalog.md) (GAM-01 to GAM-08), [07-cost-model.md](07-cost-model.md), [06-governance-compliance-approvals.md](06-governance-compliance-approvals.md) (COPPA and monetization limits).

---

## 1. Principles

1. **Agents play through state APIs, not screenshots.** Pure pixel agents are still poor at real-time play: on VideoGameBench the best frontier model completed 0.48% of real-time games and Claude Sonnet 3.7 scored 0% ([arXiv 2505.18134](https://arxiv.org/abs/2505.18134v2)). TITAN fed an LLM abstracted game-state JSON with about five pruned candidate actions and a reflection step, and reached 95-96% task completion versus 82-83% for deep-RL and ReAct baselines; removing the state abstraction alone dropped completion to 72% ([arXiv 2509.22170](https://arxiv.org/html/2509.22170v1)).
2. **Bots do the volume, LLMs do the judgment.** RL throughput is about 130,000 environment frames per second on one machine, against about 90-130 actions per hour for LLM long-horizon play ([Sample Factory](https://arxiv.org/pdf/2006.11751)).
3. **Real-time games need a split brain.** For fig-fighters, the LLM sets goals while a scripted or RL controller executes frame-level inputs.
4. **Cheap deterministic checks first, expensive judgment last**, and every LLM-reported bug is verified by deterministic replay (TITAN's bug reports were about 30% false alarms).
5. **Bridges never ship.** Every hook is test-build-only and gated so it cannot reach the app stores.
6. **Isolation per run.** Each run has its own namespace, seeded data, deny-by-default egress and a time-to-live teardown.

---

## 2. Per-game integration hooks

Game stack versions below come from inspecting the local repositories on 2026-12-12 and should be rechecked when work starts.

| Game | Stack | Hook | Driver | Notes |
|---|---|---|---|---|
| fig-fighters | Godot 4; dedicated multiplayer server (Go); Android and iOS exports | `AgentBridge.gd` autoload running a WebSocket server, compiled only into builds with the `agent` feature tag | Python or Go bot clients over the bridge; thin protocol-level clients against the server for load | Simulated `Input` events do not reach the engine in headless mode, so actions are injected at the gameplay-command layer. GdUnit4 v7 runs unit tests headless by default; end-to-end tests need `xvfb` ([gdUnit4-action](https://github.com/godot-gdunit-labs/gdUnit4-action)). Mirrors Godot RL Agents ([godot_rl_agents](https://github.com/edbeeching/godot_rl_agents)). On Android exports, reach the same socket with `adb forward` from the emulator pod |
| fig-tower | Phaser 3 (^3.90) + Vite 7 + Capacitor 8; Vitest; has a `server/` folder | Dev/test-only `window.__agent` object wrapping the Phaser game, scenes and registry | Playwright on headless Chromium with SwiftShader | Because fig-tower is wrapped in Capacitor, most gameplay testing runs at Chromium scale; emulators and devices are reserved for native-bridge, IAP, performance and device checks. **First game to integrate (Phase 1).** |
| yesfig.com mini-games | Next.js + Phaser | Same `window.__agent` contract | Playwright | Same pitfalls as fig-tower |
| fig-mayhem | Expo (~57) / React Native 0.86.3 + server | `__DEV__`-gated state endpoint (debug HTTP endpoint or deep link) returning state JSON and accepting commands | Maestro flows that agents can write and edit; protocol-level clients for the server | Detox is the gray-box option for React Native. Most player simulation bypasses the app UI and runs as protocol-level clients |
| last-tap | Expo (^54) / React Native 0.81.5 mobile + server | Same `__DEV__`-gated endpoint pattern as fig-mayhem | Maestro; protocol-level clients | Same as fig-mayhem |

### 2.1 Web pitfalls to guard against

- Keyboard presses do not reliably trigger Phaser's `JustDown()` in headless Chromium, so agents call `window.__agent.act()` rather than pressing keys ([AI Gaming Dev](https://aigamingdev.com/testing/)).
- A blank canvas can pass naive checks, so tests sample pixels (for example `WebGLRenderer.snapshotPixel()`) ([TimeToBuildBob](https://timetobuildbob.com/blog/a-blank-canvas-passed-my-game-eval/)).
- Standard flags for GPU-less CI: `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader` (plus `--ignore-gpu-blocklist` in one Phaser smoke test). SwiftShader screenshots matched exactly across machines while GPU renders drifted, so pin the renderer for visual baselines.

### 2.2 Keeping bridges out of store builds (proposed)

| Game | Gate | CI check |
|---|---|---|
| fig-fighters | `OS.has_feature("agent")`; a dedicated `agent-test` export preset sets `custom_features="agent"`; release presets leave it empty | Release export job fails if the `agent` feature appears in a release preset or if `AgentBridge` is in the release autoload list |
| fig-tower, web mini-games | `import.meta.env.VITE_AGENT_BRIDGE === "1"` (or Vite `mode === "agent"`), so the code is tree-shaken from production bundles | Production build job greps the bundle for `__agent` and fails if found |
| fig-mayhem, last-tap | `__DEV__` plus an `EXPO_PUBLIC_AGENT_BRIDGE` flag | Release (EAS) build job fails if the flag is set; endpoint returns 404 when `__DEV__` is false |

---

## 3. Observation and action API

One logical contract for every game, carried over WebSocket (Godot), `page.evaluate` (web) or HTTP (Expo). Proposed version `agent-bridge/v1`.

### 3.1 Operations

| Operation | Purpose |
|---|---|
| `hello` | Returns game, build SHA, bridge version, supported operations, tick rate |
| `get_state` | Returns the abstracted state (see 3.2) |
| `get_actions` | Returns legal actions, pruned to about five candidates for LLM agents (full list for scripted/RL bots) |
| `act` | Executes one action at the gameplay-command layer; returns an ack and the tick it applied on |
| `step` | Advances N ticks (headless, deterministic mode) |
| `set_seed` | Fixes the RNG seed (`seed()` in Godot, `Phaser.Math.RND.sow([seed])` in Phaser) |
| `set_time_scale` | Speeds up or slows the simulation |
| `snapshot` / `restore` | Saves and restores full game state for deterministic repro |
| `load_scene` / `reset` | Jumps to a level or menu with fixture data |
| `subscribe_events` | Streams errors, `push_error` output, assertion failures, `window.onerror`, unhandled promise rejections, React Native red boxes, server 5xx |

### 3.2 Example: `get_state` response (fig-tower, illustrative)

Values are bucketed for the LLM view, as in TITAN (for example HP High/Medium/Low); scripted bots can request `"view": "raw"`.

```json
{
  "bridge": "agent-bridge/v1",
  "game": "fig-tower",
  "build": "a1b2c3d",
  "run_id": "qa-run-20261212-0412",
  "tick": 18342,
  "seed": 734121,
  "time_scale": 4.0,
  "scene": "climb",
  "view": "llm",
  "objective": { "id": "reach_floor_12", "progress": "floor 9 of 12" },
  "player": {
    "floor": 9,
    "position": { "x": 412, "y": -3880, "zone": "canopy-platform" },
    "hp": "medium",
    "currency": { "coins": 340, "gems": 2 },
    "status_effects": ["gale_boost"]
  },
  "nearby": [
    { "type": "enemy", "id": "evil-03", "distance": "near", "threat": "high" },
    { "type": "pickup", "id": "charm-7", "distance": "far" }
  ],
  "ui": { "modal_open": false, "buttons": ["pause", "shop"] },
  "store": { "iap_sandbox": true, "player_age_flag": "adult" },
  "invariants": { "hp_in_bounds": true, "currency_non_negative": true, "state_hash": "9f31e0c4" },
  "progress_metric": 0.75,
  "last_progress_tick": 18190
}
```

### 3.3 Example: `get_actions` and `act`

```json
{ "op": "get_actions", "max": 5 }
```

```json
{
  "candidates": [
    { "id": "a1", "action": "jump", "params": { "direction": "left" }, "hint": "toward charm-7" },
    { "id": "a2", "action": "dash", "params": { "direction": "up" } },
    { "id": "a3", "action": "use_item", "params": { "item": "gale_boost" } },
    { "id": "a4", "action": "wait", "params": { "ticks": 30 } },
    { "id": "a5", "action": "open_shop", "params": {} }
  ]
}
```

```json
{ "op": "act", "action": "jump", "params": { "direction": "left" }, "client_seq": 412 }
```

```json
{ "ok": true, "applied_tick": 18343, "client_seq": 412, "events": [] }
```

### 3.4 Example: event stream message

```json
{
  "type": "invariant_violation",
  "tick": 20511,
  "invariant_id": "currency_non_negative",
  "scene": "shop",
  "detail": { "coins": -15 },
  "stack": "shop.ts:212 purchase() <- shop-view.ts:88 onClick()",
  "stack_hash": "c7d2...e1",
  "input_log_offset": 1893
}
```

### 3.5 Determinism requirements

- Fix the seed per run; step physics at a fixed tick (`Engine.physics_ticks_per_second` in Godot); log the full input stream with tick numbers.
- `snapshot`/`restore` must round-trip so a replay starting from a snapshot reproduces the same state hash.
- Keep a ring-buffer video of the last 30-60 seconds plus the input log and seed; together they are the repro.

---

## 4. Player persona model

Each simulated player gets a parameter vector (from the research notes):

| Parameter | Meaning |
|---|---|
| `reaction_delay_ms` | Delay between observation and action |
| `timing_noise_sigma` | Aim or timing noise |
| `error_rate` | Probability of a wrong or missed action |
| `risk_appetite` | Preference for risky versus safe options |
| `session_length` | Distribution of session lengths |
| `spend_propensity` | Likelihood of buying in the IAP sandbox |
| `patience` | Quits after K consecutive fails or time without reward |
| `age_flag` | Synthetic adult or minor flag, used to test that age gates hold |

Archetypes (names from the research notes; parameter values are proposed starting points to calibrate against real analytics once live data exists):

| Archetype | Reaction delay | Error rate | Risk | Session | Spend | Patience |
|---|---|---|---|---|---|---|
| Casual commuter | 450-700 ms | 0.15 | Low | 3-8 min | Low | Quits after 3 fails |
| Completionist | 250-400 ms | 0.05 | Medium | 20-60 min | Medium | Quits after 10 fails |
| Whale | 300-500 ms | 0.08 | High | 15-40 min | High | Quits after 6 fails |
| New to genre | 600-900 ms | 0.25 | Low | 2-10 min | None | Quits after 2 fails |
| Skilled competitor (fig-fighters) | 120-200 ms or RL checkpoint | 0.02 | High | 10-30 min | Low | Quits after 12 fails |
| Minor (age-gate test) | any | any | any | any | Must see no personalized offers | any |

Churn proxy: a simulated player "quits" when its frustration counter (consecutive fails, time without reward) passes its patience threshold. The fleet reports simulated drop-off per level. No 2025-2026 study validates LLM-persona churn predictions against real retention, so this is a relative signal until calibrated.

LLM personas: a smaller set, 10-20 per build, play key flows on state JSON and write qualitative think-aloud feedback for the design, monetization and retention agents.

---

## 5. Bot mix: the pyramid

The report's recommended mix for a 500-player run:

| Layer | Count | Share | Model / engine | What it is for | Estimated cost |
|---|---|---|---|---|---|
| Scripted or RL bots with persona parameters | about 460 | 92% | No LLM; headless clients on state APIs | Load, Monte Carlo difficulty, fuzzing | about $1-3/hour compute |
| LLM agents on state JSON | about 30 | 6% | Haiku 5.5 | Exploration and flow coverage | about $3.3/hour |
| LLM think-aloud agents | 8 | 1.6% | Sonnet 5.5 | Qualitative feedback | about $18/hour |
| Vision or computer-use agents | 2 | 0.4% | Sonnet 5.5 (or Opus) + computer use | Visual and UX checks | about $1-20/hour depending on model |
| Android emulators | 5-10 (in addition) | n/a | Real client in an emulator | Native client checks | about $0.5/hour self-hosted |
| **Total** | **500 players** | | | | **about $25-45/hour (estimate)** |

For comparison, the same 500 players as Sonnet agents playing from pixels would cost roughly $4,700/hour. About 100 Haiku state-mode players cost about $11/hour, and the same 100 players' compute costs under $1-5/hour. In percentage terms: scripted/RL about 92%, LLM-on-state about 7.6%, LLM-on-screenshots about 0.4% (the research notes give the general rule as 90-95%, 5-10% and about 1%).

Smaller runs keep the same shape. Proposed defaults:

| Run size | Scripted/RL | Haiku state | Sonnet think-aloud | Vision | Emulators |
|---|---|---|---|---|---|
| PR smoke (web) | 20 | 2 | 0 | 0 | 0 |
| Nightly regression | 50 | 5 | 1 | 1 | 0-2 |
| 100-player fleet (Phase 2) | 90 | 8 | 2 | 0 | 2-5 |
| 300-500 player fleet (Phase 3) | 275-460 | 18-30 | 5-8 | 2 | 5-10 |

---

## 6. Isolated test environments

```mermaid
flowchart LR
    AG[Gaming agent creates ticket] --> WF[GameTestRunWorkflow - Temporal]
    WF --> NS[Create namespace qa-run-id]
    NS --> FIX[Seed DB and Redis from fixtures]
    NS --> FLEET[Agones Fleet: pre-warmed game servers]
    NS --> BOTS[Bot Jobs: scripted/RL, LLM players, emulators]
    BOTS -->|state API| FLEET
    BOTS -->|LLM calls via gateway| GW[LLM gateway]
    BOTS --> EV[(game_events + clips)]
    EV --> QA[GAM-02 QA lead pipeline]
    WF --> TTL[TTL teardown + cost record]
```

Per-run resources (proposed names; pattern from the report and notes):

- Namespace `qa-run-<id>` in the `yf-wf-gamelab` GKE Autopilot cluster, with ResourceQuota and labels for cost attribution.
- An Agones `Fleet` of game servers, **pre-warmed**; do not allocate per bot (Google's case study found the Kubernetes control plane, not the game servers, limited fleet size ([Google Cloud blog](https://cloud.google.com/blog/products/containers-kubernetes/making-online-containerized-games-with-managed-services))).
- A database and Redis seeded from fixtures; IAP only against App Store and Google Play sandbox accounts.
- Bot workloads as Kubernetes Jobs with `ttlSecondsAfterFinished`.
- NetworkPolicy: deny all egress except the run's own services and the LLM gateway.
- TTL teardown of the namespace; GCP budget alerts wired to automatic shutdown of test fleets.
- Android emulators only on KVM-capable Linux nodes. GCE supports nested virtualization by default, but Container-Optimized OS does not expose `/dev/kvm`, so the emulator node pool needs a custom image (from the notes); confirm the machine series before sizing.
- iOS simulators need macOS: a small pool (EC2 Mac at about $0.88-$1.23/hour with a 24-hour minimum, or office Macs) for smoke tests only.
- Firebase Test Lab for real-device spot checks ($5/hour physical, $1/hour virtual).

Example egress policy:

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: deny-egress-except-run
  namespace: qa-run-20261212-0412
spec:
  podSelector: {}
  policyTypes: [Egress]
  egress:
    - to:
        - podSelector: {}                 # services inside this run's namespace
    - to:
        - namespaceSelector:
            matchLabels: { name: llm-gateway }
      ports: [{ port: 4000, protocol: TCP }]
    - to:                                 # cluster DNS
        - namespaceSelector: {}
          podSelector:
            matchLabels: { k8s-app: kube-dns }
      ports: [{ port: 53, protocol: UDP }]
```

---

## 7. Bug detection pipeline and replay verification

### 7.1 Detection layers

| Layer | Detects | Cost |
|---|---|---|
| 1. Crash and exception streams | Engine errors, `push_error`, `window.onerror`, unhandled rejections, React Native red boxes, server 5xx | Near zero |
| 2. Invariants every tick | HP within bounds, no negative currency, no entity outside navmesh bounds, server and client state hashes agree, IAP receipt matches inventory | Near zero |
| 3. Softlock detection | State hash unchanged or progress metric flat for N seconds; the agent then tries an escape policy | Near zero |
| 4. Curiosity-driven exploration | Coverage gaps (state-action visitation map; novelty rewards in RL bots, as in EA SEED's CCPT and Inspector; LLM planner targets unvisited states) ([EA SEED](https://www.ea.com/seed/news/gameplay-testing-curiosity); [arXiv 2207.08379](https://arxiv.org/pdf/2207.08379)) | Low |
| 5. Cheap vision sweep | Visual glitches on sampled frames (for example one frame per 10 seconds) with a cheap model; only flagged frames escalate to a stronger model | Low |

### 7.2 QA-lead aggregation (GAM-02)

1. Events land in `game_events` with run ID, build, seed, persona, event type, stack-trace hash, state snapshot and clip URL.
2. Cluster by stack-trace hash, invariant ID and scene or location.
3. **Replay verification:** for each cluster, restore the seed (and snapshot if available), replay the input log headless, and check that the same event fires with the same stack hash or invariant. Mark `replay_confirmed`, `flaky` (fires in some replays) or `not_reproduced`. Only `replay_confirmed` and `flaky` clusters become tickets; `not_reproduced` goes to a weekly review list. This filters TITAN's roughly 30% false positives.
4. The LLM writes the ticket through the Batch API (Sonnet, escalating to Opus): title, severity, frequency across N runs, minimal repro steps derived from the input log, the clip, and a suspected subsystem.
5. Deduplicate against open issues in the tracker (GitHub or Linear).
6. Humans triage the top-K tickets. Human confirm/reject decisions feed GAM-02's KPIs.

### 7.3 Bug ticket format

```markdown
## [fig-tower] Coins go negative after buying a charm during gale_boost

**Severity:** High (economy invariant)        **Status:** replay_confirmed (5/5 replays)
**Frequency:** 23 occurrences in 4 of 12 runs (builds a1b2c3d, d4e5f6a)
**First seen:** run qa-run-20261212-0412, tick 20511, persona "whale"
**Suspected subsystem:** shop purchase flow (shop.ts:212 purchase)
**Cluster:** stack_hash c7d2...e1, invariant currency_non_negative, scene shop

### Minimal repro
1. `set_seed 734121`, `load_scene climb` (floor 9 fixture), `set_time_scale 1`
2. `use_item gale_boost`
3. `open_shop`, then `buy charm-7` twice within 10 ticks
4. Observe `coins = -15`

### Evidence
- Clip (last 45 s): gs://.../qa-run-20261212-0412/clips/c7d2.mp4
- Input log: gs://.../input-log.jsonl (offset 1893)
- Snapshot: gs://.../snapshot-20400.json
- Replay command: `bridge-replay --run qa-run-20261212-0412 --cluster c7d2`

### Notes
Likely missing balance re-check on rapid double purchase. Related open issues: none found.
_Filed by GAM-02 (QA lead). Replay-verified; please confirm or reject._
```

Machine fields stored with the ticket (proposed): `game`, `build_sha`, `run_ids[]`, `seed`, `persona`, `cluster_id`, `stack_hash`, `invariant_id`, `scene`, `severity`, `occurrences`, `replay_status`, `replays_passed`, `clip_uri`, `input_log_uri`, `snapshot_uri`, `suspected_subsystem`, `duplicate_of`.

---

## 8. Difficulty testing method

Difficulty testing uses Monte Carlo win-rate and fail-point curves from the bot fleet. LLM agents are not human-level players but do track relative difficulty ([arXiv 2410.02829](https://arxiv.org/abs/2410.02829)), so they add qualitative signal while bots supply the statistics.

1. **Target bands.** The lead game designer sets, per level, a target win-rate band and time-to-beat band for each persona (proposed: stored next to level data in the repository).
2. **Sweep.** GAM-04 runs 1k-100k sessions per level with persona-parameterized scripted, MCTS or RL bots at increased time scale. For fig-fighters, self-play RL checkpoints serve as "skill tiers" (an optional contract RL specialist builds these if scripted bots prove too weak).
3. **Metrics.** Win rate, level completion curve, time-to-beat, fail points (where and how players fail), simulated drop-off from the churn proxy.
4. **Flag.** Levels whose metrics fall outside the band for any persona are flagged with the curve, fail-point heatmap and comparison with the previous build.
5. **Qualitative pass.** 10-20 LLM personas play flagged levels on state JSON and explain what felt unfair or confusing.
6. **Proposal.** GAM-05 proposes changes; game developers merge (T2); GAM-04 re-runs the sweep to confirm.
7. **Calibration.** Once live analytics exist, compare simulated curves with real ones and adjust persona parameters.

---

## 9. How the eight gaming agents use the fleet

| Agent | Uses | Typical run |
|---|---|---|
| GAM-01 Autonomous Gameplay | LLM planner over the state API plus scripted/RL executors; a few vision runs per build | Nightly regression; per-build flow checks |
| GAM-02 Bug Detection (QA lead) | Oracles in section 7 plus replay; consumes every run's events | After every run |
| GAM-03 Player Simulation | Persona-parameterized bots at Monte Carlo scale plus 10-20 LLM personas | Weekly 100-500 player fleets |
| GAM-04 Difficulty Testing | Win-rate and fail-point curves from simulation; flags levels outside target bands | Per content build |
| GAM-05 Game Design | No fleet of its own; reads aggregated telemetry and persona feedback and proposes changes | Weekly |
| GAM-06 Monetization | Simulated economy and spend-persona runs against store and IAP sandboxes (test mode only); verifies age gates with minor personas | Monthly and per store build |
| GAM-07 Competitor Research | No gameplay infrastructure needed | n/a |
| GAM-08 Player Retention | Simulated churn proxy until real analytics replace it | Weekly |

---

## 10. Cost per run

### 10.1 Unit costs

| Unit | Cost | Source |
|---|---|---|
| Headless protocol bots (0.05-0.1 vCPU each, c3d spot) | 100 players about $0.10/h; 500 about $0.52/h | Notes estimate |
| Headless Godot clients (0.25-0.5 vCPU) | 100 about $0.26-0.52/h; 500 about $1.3-2.6/h | Notes estimate |
| Headless Chromium + SwiftShader Phaser clients (about 1 vCPU) | 100 about $1.0/h; 500 about $5.2/h | Notes estimate |
| Headless bots on GKE Autopilot on-demand (0.25 vCPU / 0.5 GiB) | 100 about $1.36/h; 300 about $4.08/h; 500 about $6.79/h | Notes estimate |
| Android emulators, self-hosted (about 4 vCPU each) | 100 about $4.2/h (c3d spot) or about $6.4/h (n2 spot, 2 per host); about $19.4/h on-demand | Notes estimates (two machine assumptions) |
| Firebase Test Lab | $1/h virtual device, $5/h physical device | [Firebase pricing](https://firebase.google.com/docs/test-lab/usage-quotas-pricing) |
| LLM player, state JSON (1 decision per 10 s) | Haiku 5.5 about $0.11/h; Sonnet 5.5 about $2.2/h; Opus 5.5 about $4.3/h | Notes estimate |
| LLM player, pixels (1 step per 5 s) | Haiku 5.5 about $0.47/h; Sonnet 5.5 about $9.4/h; Opus 5.5 about $18.7/h | Notes estimate |
| Computer-use QA session, 100 steps | Sonnet 5.5 about $0.98; Opus 5.5 about $1.95 | Cost-model task profile D |
| EC2 Mac (iOS) | about $0.88-$1.23/h, 24-hour minimum | [AWS EC2 Mac FAQ](https://aws.amazon.com/ec2/instance-types/mac/faqs/) |
| GKE cluster management | $0.10 per cluster-hour | [GKE pricing](https://cloud.google.com/kubernetes-engine/pricing) |

### 10.2 Example runs (derived estimates)

| Run | Composition | Duration | Estimated cost |
|---|---|---|---|
| PR smoke, fig-tower web | 20 Chromium scripted bots, 2 Haiku state agents | 30 min | under $1 |
| Nightly regression, one game | 50 scripted bots, 5 Haiku state, 1 Sonnet think-aloud, one 100-step Sonnet computer-use session | 1 h | about $3-6 |
| 100-player headless fleet (Phase 2) | 90 headless bots, 8 Haiku state, 2 Sonnet think-aloud | 2 h | about $10-20 |
| 500-player pyramid (Phase 3) | Report mix (460 / 30 / 8 / 2 + 5-10 emulators) | 2 h | about $50-90 (at $25-45/h) |
| Monte Carlo difficulty sweep | 10k sessions, scripted bots only, accelerated time scale | Compute only | Cents to a few dollars |
| iOS smoke on EC2 Mac | One host allocation | 24 h minimum | about $21-30 per allocation |
| Same 500 players, all Sonnet from pixels (not recommended) | 500 vision agents | 1 h | about $4,700 |

Monthly budget line from the report: game test fleets at 60 hours per month cost about $0.5k / $1.5k / $3k (low / medium / high) at 30 agents and $0.5k / $2k / $4k at 100 agents; headless 100-500 player runs at 60 hours per month cost about $82-$407. See [07-cost-model.md](07-cost-model.md).

---

## 11. Compliance guardrails for gaming agents

- Bridges and debug endpoints exist only in test builds (section 2.2).
- IAP testing only in App Store and Google Play sandbox accounts.
- Monetization and retention agents are gated on player age, never target minors with personalized offers, and get human approval for any new price point or offer type. Amended COPPA (in full effect since April 22, 2026) requires separate parental consent for third-party disclosures such as targeted ads ([Federal Register](https://www.federalregister.gov/documents/2025/04/22/2025-05904/childrens-online-privacy-protection-rule)); the FTC's $20M HoYoverse settlement banned loot-box sales to under-16s without parental consent ([FTC](https://www.ftc.gov/news-events/news/press-releases/2025/01/genshin-impact-game-developer-will-be-banned-selling-lootboxes-teens-under-16-without-parental-consent-pay-20-million-fine)); Colorado HB 26-1263, effective January 1, 2027, prohibits giving minors rewards at unpredictable intervals to drive chatbot engagement ([Colorado HB26-1263](https://leg.colorado.gov/bills/hb26-1263)).
- Minor personas in the fleet verify that age gates hold before any offer change ships.
- Player data stays in the gaming data class and is never shared with insurance marketing.

---

## 12. First 4-week implementation plan: fig-tower

fig-tower is the report's choice for the first agent bridge (Phase 1). Its web build runs in Chromium at scale, and bug detection on that build is a pilot agent (GAM-02). Proposed staffing: the game-test automation engineer full time, a fig-tower developer part time, and an AI engineer for weeks 3-4.

| Week | Deliverables | Done when |
|---|---|---|
| 1. Bridge and harness | `window.__agent` (`hello`, `getState`, `getActions`, `act`, `setSeed` via `Phaser.Math.RND.sow`, `setTimeScale`, `snapshot`/`restore` where feasible, events from `window.onerror`, unhandled rejections and `console.error`) behind the Vite agent flag; state schema v0 for the main scenes, agreed with the fig-tower developer; Vitest contract tests for the bridge; Playwright harness with SwiftShader flags and pixel sampling; CI check that production bundles contain no `__agent` | A Playwright script can start a seeded run, read state, act, and detect a blank canvas; production build check passes |
| 2. Scripted bots and oracles | Scripted bot with persona parameters (casual commuter, completionist, new to genre); invariant list from the developer (for example currency never negative, floor index monotonic within a run); softlock detector; input log, seed and ring-buffer video capture; replay runner; namespace template and `GameTestRunWorkflow` running 20-50 bots on GKE Autopilot with deny-by-default egress and TTL teardown; fixture seeding for the `server/` backend if the flows use it | A 50-bot run completes, tears down cleanly, and a planted bug is caught and reproduced by replay |
| 3. LLM player and QA lead | Haiku 5.5 state agent with about five pruned candidate actions and a reflection step after 20 actions without progress; one Sonnet computer-use UX session per build; QA-lead pipeline (cluster, replay-verify, Batch write-up, dedupe, file issue in GitHub or Linear) using the ticket format in section 7.3 | Replay-verified tickets are filed automatically for a test build; false positives are visibly filtered |
| 4. CI, measurement and shadow | Cloud Build trigger runs the PR smoke and nightly regression; first difficulty curves for three to five levels; dashboard panel for runs, bugs and cost per run; shadow comparison of GAM-02 tickets against human QA findings on the same builds; short write-up of the bridge contract for fig-fighters, fig-mayhem and last-tap | Measured cost per run, ticket precision against human QA, and time from build to ticket are available as GAM-02 go/no-go evidence |

Exit criteria for the four weeks (proposed): the bridge is in every fig-tower test build and absent from production builds; nightly runs complete without manual help; at least one real bug found and replay-confirmed; measured cost per run replaces the estimates in section 10; agreed list of follow-ups for the 100-player fleet in Phase 2.

Next games (Phase 2, per the roadmap): agent bridges in the remaining games (fig-fighters `AgentBridge.gd`, fig-mayhem and last-tap `__DEV__` endpoints, yesfig.com mini-games) and the first 100-player headless fleet. Phase 3 adds 300-500 player fleets and the emulator pool.
