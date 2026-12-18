# AI Game-Testing Agents: Playing, Bug-Finding, Player Simulation and Difficulty Testing at Scale (as of Dec 2026)

Scope: how YesFig's 8 gaming agents can actually play fig-fighters (Godot 4 + multiplayer server), fig-tower (Phaser 3 + Vite + Capacitor), fig-mayhem (Expo / React Native 0.86 + server), last-tap (mobile + server) and the Next.js/Phaser mini-games, and how to run hundreds of simulated players in isolated environments. Research ran 2026-12-12. Many sources are 2024-2025 papers; dates are flagged. Cost figures marked "(estimate)" are my calculations from cited unit prices, not published numbers.

---

## 1. Approaches compared: scripted bots vs RL vs LLM/VLM computer-use vs hybrid (accuracy, speed, cost)

### Takeaway
Pure screenshot-driven LLM/VLM agents remain slow, expensive and weak at real-time play. Frontier VLMs completed under 2% of VideoGameBench in 2025. Long-horizon wins such as Pokémon took hundreds of hours and heavy harnesses. The approach that works in production is a hybrid: an LLM reasoner fed an abstracted game-state JSON and a pruned action list, executing through engine hooks. TITAN reached 95% task completion and was deployed in 8 commercial QA pipelines. Use scripted and RL bots for volume.

### Cited Findings
**LLM/VLM agents that play from pixels (approach c)**
- VideoGameBench (Princeton, May 2025): the best model, Gemini 2.5 Pro, completed only 0.48% of the real-time benchmark and 1.6% of the "Lite" version, which pauses the game while the model thinks. GPT-4o scored 0.09% and Claude Sonnet 3.7 scored 0% in real time. Inference latency was a major factor. Frontier VLMs also failed basic dragging, 2D grid navigation and clicking tasks, which reveals weak spatial grounding. [arXiv 2505.18134](https://arxiv.org/abs/2505.18134v2); [HF papers](https://huggingface.co/papers/2505.18134). Dated May 2025; no newer update found.
- BALROG (ICLR 2025): the best model on NetHack, o1-preview, reached only 1.5% average progression. Several models did worse when given visual rather than text observations. [arXiv 2411.13543](https://arxiv.org/abs/2411.13543). An NVIDIA blog reports DeepSeek-R1 at 34.9% overall vs Claude 3.5 Sonnet at 32.6%. That is a secondary figure. [NVIDIA](https://developer.nvidia.com/blog/benchmarking-agentic-llm-and-vlm-reasoning-for-gaming-with-nvidia-nim/)
- Pokémon long-horizon runs:
  - Gemini 2.5 Pro beat Pokémon Blue in May 2025 with developer harness interventions. [TechCrunch](https://techcrunch.com/2025/05/03/googles-gemini-has-beaten-pokemon-blue-with-a-little-help/)
  - LessWrong tallies put the first Gemini run at about 106,505 reasoning steps over about 813 hours. Its second run took 36,801 actions over 406 hours.
  - Claude Opus 4.7 beat Pokémon Red in May 2026 in about 325 hours.
  - Claude Fable 5 reportedly beat FireRed with a vision-only harness in June 2026.
  - Sources: [LessWrong – A year late, Claude finally beats Pokémon](https://www.lesswrong.com/posts/sehJYg5Yny9fvpbpt/a-year-late-claude-finally-beats-pokemon); [LessWrong – Opus 4.5 insights](https://www.lesswrong.com/posts/u6Lacc7wx4yYkBQ3r/insights-into-claude-opus-4-5-from-pokemon)
  - Implied speed: about 36,801 actions / 406 h ≈ 90 actions per hour ≈ 0.025 actions/sec. The 106,505 steps / 813 h run is ≈ 131 steps/h. (Derived.)
  - Harness differences make cross-model comparisons unreliable, as the developer himself said. [TechCrunch](https://techcrunch.com/2025/05/03/googles-gemini-has-beaten-pokemon-blue-with-a-little-help/)
- Cradle (ICML 2025): screen video in, keyboard and mouse out. It was the first foundation agent to follow the Red Dead Redemption 2 main story and complete 40-minute missions. It was also tested on Cities: Skylines, Stardew Valley and Dealer's Life 2. [arXiv 2403.03186](https://arxiv.org/html/2403.03186v2); [ICML poster](https://icml.cc/virtual/2025/poster/46393)
- UI-TARS-1.5 (ByteDance, Apr 2025): claimed 100% on 13 of 14 Poki browser games, each capped at 1,000 steps. All systems scored 0 on Cubinko. Caveat: the open UI-TARS-1.5-7B checkpoint "is not specifically optimized for game-based scenarios". The headline game numbers come from the larger unreleased model. [ByteDance Seed blog](https://seed.bytedance.com/en/blog/bytedance-seed-agent-model-ui-tars-1-5-open-source-achieving-sota-performance-in-various-benchmarks); [GitHub bytedance/UI-TARS](https://github.com/bytedance/ui-tars); [HF UI-TARS-1.5-7B](https://huggingface.co/ByteDance-Seed/UI-TARS-1.5-7B). UI-TARS-2 (multi-turn RL) technical report: [arXiv 2509.02544](https://arxiv.org/pdf/2509.02544)
- General computer-use ceiling, OSWorld 2.0 (June 2026), long-horizon tasks: the best configuration, Claude Opus 4.8 at max thinking, reached 20.6% binary and 54.8% partial success. No model passed 10% on 137–163-minute tasks. [arXiv 2606.29537](https://arxiv.org/html/2606.29537v1)
  - On the original OSWorld-Verified, aggregators list claude-fable-5 at about 86% and Claude Opus 5 at about 83%, against a 72.36% human baseline. These are aggregator snapshots that disagree with each other. [Steel leaderboard](https://leaderboard.steel.dev/leaderboards/osworld/); [presenc.ai](https://presenc.ai/research/osworld-computer-use-leaderboard-2026)
  - OpenAI's CUA/Operator launched at 38.1% on OSWorld (Jan 2025). [Wikipedia – OpenAI Operator](https://en.wikipedia.org/wiki/OpenAI_Operator)

**Hybrid LLM-on-state agents (approach d), the strongest evidence for production QA**
- TITAN (arXiv 2509.22170, Sep 2025) is an LLM agent for MMORPG testing. [arXiv 2509.22170](https://arxiv.org/html/2509.22170v1)
  - Design:
    - Perception abstraction: location, objectives, vitals and nearby entities, with continuous values bucketed (e.g. HP High/Medium/Low).
    - Action optimization: rules plus RAG over docs prune the options to about 5 candidate actions, with syntax validation.
    - Reflection: triggered after 20 actions without progress, plus a cross-run coverage memory.
    - Three oracles: crash monitor, task-status diagnosis and execution-time anomaly detection.
  - Results with GPT-4o at temperature 0:
    - Task completion: 95–96%, vs Wuji (DRL) about 82%, ReAct about 83% and humans 100%.
    - State coverage: 73% vs 55–60%.
    - Bugs found: 15 vs 9 (Wuji), 7 (ReAct) and 5 (humans). The paper's percentages and table totals do not match.
    - False alarm rate: 30%.
  - Deployed in 8 real QA pipelines, where it found 4 previously unknown bugs: clipping into a void, a hang and a step-count bug.
  - Ablation: removing perception abstraction dropped completion to 72%.
  - Setup took under 5 minutes per game. Cost per run and actions per minute were not reported.

**RL agents (approach b)**
- Wuji (ASE 2019) combines evolutionary multi-objective optimization with DRL for combat-game testing. It was the ~82%-completion baseline in TITAN. [TITAN paper](https://arxiv.org/html/2509.22170v1)
- Sample Factory reports about 130,000 environment frames/sec on one 36-core, 1-GPU machine. That is orders of magnitude above LLM agents. Dated 2020. [arXiv 2006.11751](https://arxiv.org/pdf/2006.11751)
- Godot RL Agents (AAAI-2022 workshop) uses parallel actor processes feeding a learner. Training runs on headless clusters by dropping `--viz`. Each env's Sync node has a "Speed Up" property; the HF course suggests up to 8x. The env periodically freezes during SB3 model updates. [arXiv 2112.03636](https://www.arxiv.org/pdf/2112.03636); [GitHub edbeeching/godot_rl_agents](https://github.com/edbeeching/godot_rl_agents); [PyPI godot-rl](https://pypi.org/project/godot-rl/0.4.3); [HF Deep RL course](https://huggingface.co/learn/deep-rl-course/en/unitbonus3/godotrl)

**LLM unit prices (Anthropic first-party, cached 2026-11-03)**
- Prices per million tokens, input / output. [Anthropic pricing](https://claude.com/pricing); corroborated by aggregators [sentra.app](https://www.sentra.app/articles/claude-api-pricing) and [nops.io](https://www.nops.io/blog/claude-api-pricing/)
  - Claude Haiku 5.5: $0.10 / $0.50 for prompts up to 100K tokens ($0.50 / $2.50 beyond).
  - Sonnet 5.5: $2 / $10.
  - Opus 5.5: $4 / $20.
  - Fable 5.2: $8 / $40.
  - The Batch API halves these prices.
- On Claude Opus 5.5 / Sonnet 5.5, computer use is only available through `computer_toolset_20260801` on the Claude API. [Anthropic docs](https://platform.claude.com/docs/en/build-with-claude/vision)
- Screenshot token cost is ⌈width/28⌉ × ⌈height/28⌉ visual tokens.
  - A 1000×1000 image is 1,296 tokens.
  - A 1920×1080 image is 1,560 tokens on the standard tier (downscaled to 1456×819) or 2,691 on the high-res tier.
  - The docs' example: a 1000×1000 image costs about $5.18 per 1,000 images on Opus 5.5 high-res.
  - [Claude Vision docs](https://platform.claude.com/docs/en/build-with-claude/vision)
- Gemini 3.8 Flash input is $0.75/M through 2026-12-31, rising to $1.50/M on 2027-01-01. Gemini 3.6/3.7 Flash are $0.75 / $3.75 through 2026, then $1.5 / $7.5. Batch/Flex input is $0.375/M. A "Computer Use Tool" line of $2.50 per 1,000 is listed but its unit is unclear. [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing); [Vertex pricing](https://cloud.google.com/vertex-ai/generative-ai/pricing); [Model Garden pricing](https://cloud.google.com/model-garden/pricing)

### Inferences
- **Cost per hour of LLM-driven play (estimate).** These figures exclude compute and assume no batching.
  - Pixel/VLM mode assumptions:
    - 1 step every 5 s, so 720 steps/h.
    - A 1280×720 screenshot is 46×26 = 1,196 visual tokens.
    - About 5k input tokens per step with recent history, plus 300 output tokens.
  - Pixel/VLM mode cost per hour:
    - Haiku 5.5: about 3.6M in + 0.22M out ≈ **$0.47/h**.
    - Sonnet 5.5: ≈ **$9.4/h**.
    - Opus 5.5: ≈ **$18.7/h**.
    - Prompt caching of the stable system prompt and tool list can cut input cost by a large fraction.
  - State-JSON mode assumptions:
    - TITAN-style abstracted state, no image.
    - 1 decision per 10 s, so 360 calls/h.
    - About 2k in / 200 out per call.
  - State-JSON mode cost per hour:
    - Haiku 5.5: ≈ **$0.11/h**.
    - Sonnet 5.5: ≈ **$2.2/h**.
    - Opus 5.5: ≈ **$4.3/h**.
  - Scripted and RL inference bots cost about $0 per hour in API fees. Their cost is CPU only; see section 7.
- **Speed (estimate).**
  - LLM agents: about 0.03–0.5 actions/sec. Pokémon runs were ~0.025/s; a fast model with short outputs might reach 0.2–0.5/s.
  - Scripted bots via engine hooks: 10–60+ actions/sec, bounded by the tick rate.
  - RL policies: thousands to 100k+ env frames/sec in batched headless training. Sample Factory reached 130k fps.
  - Real-time action games like fig-fighters therefore cannot be played competently by a pure LLM loop. The LLM must set goals while a scripted or RL controller executes frame-level inputs.
- **Accuracy.**
  - Pixel-only VLMs fail at fine motor and grid tasks (VideoGameBench), so pixel play is unsuitable for fighting and timing games.
  - LLMs over structured state with pruned actions are strong at quest/flow completion (TITAN 95%).
  - Expect about 30% false positives from LLM bug diagnosis without a verification step (TITAN).
- Casual tap and turn-based games (fig-tower, last-tap menus, Phaser mini-games) are the best fit for LLM agents. Twitch combat is a poor fit.

### Gaps
- No published actions/sec or $/hour for TITAN, Cradle or UI-TARS game play. The cost figures above are my estimates.
- OSWorld leaderboard numbers for late-2026 models come from aggregators and could not be verified on the official leaderboard.
- No authoritative per-action latency figures for Claude, OpenAI or Gemini computer-use in games.

---

## 2. Godot 4 specifics (fig-fighters): headless, GdUnit4/GUT, determinism, agent API, Docker

### Takeaway
Godot 4 runs headless (`--headless`) for unit tests, dedicated servers and RL training. However, simulated `Input` events do not reach the engine in headless mode, so UI/E2E tests need xvfb. The robust pattern for agents is a custom autoload "agent API" that exposes state and accepts actions over WebSocket/TCP, the same pattern godot_rl_agents uses. Run gameplay logic and headless bot clients against the dedicated server in containers.

### Cited Findings
- GdUnit4 v7 runs headless by default; the GitHub Action exposes a `headless` input that requires v7+. GdUnit4 6.x exits with code 103 in headless mode unless `--ignoreHeadlessMode` is passed. [gdUnit4-action](https://github.com/godot-gdunit-labs/gdUnit4-action); [PR #130](https://github.com/godot-gdunit-labs/gdUnit4-action/pull/130); [ziva.sh](https://ziva.sh/blogs/godot-automated-playtesting)
- Simulated input does not reach the engine in headless mode, so UI-interaction tests fail there. The recommended split is two jobs: unit tests headless, and E2E tests under `xvfb-run`. [ziva.sh – How to automate playtesting in Godot](https://ziva.sh/blogs/godot-automated-playtesting); [DEV mirror](https://dev.to/ziva/how-to-automate-playtesting-in-godot-simulated-input-bots-mcp-servers-and-ai-agents-4cb1)
- A bot autoload can run headless in CI, but screenshots and video need a display. The community commonly uses the `abarichello/godot-ci` Docker image, though one maintainer traced CI failures to that image. [ziva.sh](https://ziva.sh/blogs/godot-automated-playtesting); [gdUnit4 discussion #295](https://github.com/godot-gdunit-labs/gdUnit4/discussions/295)
- Godot RL Agents bridges a Godot env (Sync node and AIController) to Python (SB3, Sample Factory, CleanRL, Ray) over a socket. It supports headless cluster training, parallel envs and speed-up. [GitHub edbeeching/godot_rl_agents](https://github.com/edbeeching/godot_rl_agents); [HF course](https://huggingface.co/learn/deep-rl-course/en/unitbonus3/godotrl)
- Godot MCP servers and AI agents for playtesting are an emerging community pattern. [ziva.sh](https://ziva.sh/blogs/godot-automated-playtesting)

### Inferences
- Recommended fig-fighters agent API: an autoload `AgentBridge.gd` that runs a WebSocket server (Godot's `WebSocketMultiplayerPeer` / `TCPServer`) with these calls:
  - `get_state()` returns JSON with positions, HP, frame, scene, RNG seed and server tick.
  - `act({action, params})` injects actions at the gameplay-command layer, not through `Input`, which sidesteps the headless input limitation.
  - `set_seed`, `set_time_scale` and `snapshot/restore` support deterministic repro.
  - `events` streams errors, push_error output and assertion failures.
  - Gate it behind a build feature tag (`OS.has_feature("agent")`) so it never ships to stores.
- Determinism: fix `seed()` per run, step physics at a fixed tick (`Engine.physics_ticks_per_second`), and log the input stream. This enables replay-based repro steps.
- Run the dedicated multiplayer server headless in one container per test match, with N headless bot clients connecting. Bot clients can be thin network clients speaking the game protocol rather than full Godot instances.

### Gaps
- No published per-vCPU or per-RAM density for headless Godot 4 clients or servers. Benchmark locally.
- Not verified: GUT headless status in Godot 4.x, and the official `--headless` documentation page. I did not fetch docs.godotengine.org.

---

## 3. Web/Phaser specifics (fig-tower, Next.js mini-games): Playwright, window-exposed state, WebGL in containers

### Takeaway
Drive Phaser with Playwright on headless Chromium using SwiftShader (ANGLE) for WebGL. Expose the game and scene on `window` so agents read state and call actions directly, and do not rely on keyboard events alone. Check for blank canvases with pixel sampling.

### Cited Findings
- Standard flags for GPU-less CI are `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader`, plus `--ignore-gpu-blocklist` in a Phaser 4 smoke test. `--use-angle=vulkan` unlocks a real GPU in headless Chromium, verified only on AMD. [ScriptHammer PR #1469](https://github.com/TortoiseWolfe/ScriptHammer/pull/1469); [game-bridge-builder PR #1](https://github.com/setnessconsulting/game-bridge-builder/pull/1); [Barth Cave blog](https://barthpaleologue.github.io/Blog/posts/webgl-webgpu-playwright-setup/)
- Pattern: set `window.__scene = this` in the Phaser `create()` method, then read game state via `page.evaluate`. Renderer checks can use `game.getFrame()` and `WebGLRenderer.snapshotPixel()`. [AI Gaming Dev testing guide](https://aigamingdev.com/testing/); [game-bridge-builder PR](https://github.com/setnessconsulting/game-bridge-builder/pull/1)
- Pitfalls:
  - A blank-but-correctly-sized canvas can pass naive checks under SwiftShader, so add pixel-content checks. [TimeToBuildBob](https://timetobuildbob.com/blog/a-blank-canvas-passed-my-game-eval/)
  - `page.keyboard.press()` does not reliably trigger Phaser `JustDown()` in headless Chrome. [AI Gaming Dev](https://aigamingdev.com/testing/)
  - SwiftShader screenshots matched exactly across machines, while GPU renders drifted. Pin the renderer for visual baselines. [Barth Cave](https://barthpaleologue.github.io/Blog/posts/webgl-webgpu-playwright-setup/)
- UI-TARS-1.5 reportedly cleared 13 of 14 Poki HTML5 games from pixels. This was the large unreleased model. [ByteDance Seed](https://seed.bytedance.com/en/blog/bytedance-seed-agent-model-ui-tars-1-5-open-source-achieving-sota-performance-in-various-benchmarks)
- AWS Device Farm desktop browser testing costs $0.005 per instance-minute ($0.30/h), per a third-party listing. [VibeView](https://vibeview.io/alternatives/aws-device-farm/)

### Inferences
- Add a dev/test-only `window.__agent = { getState(), act(cmd), setSeed(n), setTimeScale(x), events[] }` to fig-tower and the mini-games. It would wrap Phaser `game.scene`, the registry and `Phaser.Math.RND.sow([seed])`. This makes LLM agents run on state, not pixels, cutting tokens about 5x versus screenshots per the section 1 estimates.
- Because fig-tower is Capacitor-wrapped, most gameplay testing can run in the web build at Chromium-container scale. Reserve emulators and devices for native-bridge, IAP, performance and device-specific checks.
- Density (estimate, unsourced): about 1 vCPU and 0.5–1 GB RAM per headless Chromium plus SwiftShader instance for a 2D Phaser game. At about $0.0104/vCPU-hr (c3d spot, section 7), 100 concurrent web players ≈ $1/h of compute.

### Gaps
- No official Phaser or Playwright docs found on canvas game testing. The sources are community posts.
- No measured Chromium/SwiftShader instances-per-vCPU benchmark found.

---

## 4. Mobile specifics (fig-mayhem Expo/RN, last-tap, Capacitor/Godot exports): Maestro, Appium, Detox, emulators, iOS, device farms

### Takeaway
Android emulators run in Docker only on Linux hosts with KVM; nested virtualization degrades performance. iOS simulators require macOS, and EC2 Mac has a 24-hour minimum at about $0.88–$1.23/h. Use emulator pods for scale and device farms for spot checks on real devices. Firebase Test Lab virtual devices at $1/h are the cheapest managed option.

### Cited Findings
- google/android-emulator-container-scripts: KVM must be enabled on the host. Nested virtualization gives "reduced performance". [GitHub](https://github.com/google/android-emulator-container-scripts)
- budtmo/docker-android works only on a Linux host or a KVM node with nested virt enabled. Images are about 4.3–5.9 GB per API level. [ThakiCloud](https://thakicloud.com/tech-blog/en/dev/docker-android-k8s-emulator/)
- keda-android-farm: Kubernetes plus KEDA scales budtmo/docker-android emulator pods from a Redis job queue, with scale-to-zero. [GitHub edocsprojects/keda-android-farm](https://github.com/edocsprojects/keda-android-farm)
- Firebase Test Lab charges $5/h per physical device and $1/h per virtual device, billed per minute. The Blaze plan includes 30 physical and 60 virtual minutes per day free. Budget alerts do not cap spend. [Firebase pricing](https://firebase.google.com/docs/test-lab/usage-quotas-pricing)
- AWS Device Farm (third-party summaries of AWS pricing):
  - $0.17 per device-minute ($10.20/h).
  - Unmetered: $250 per slot per month.
  - Private devices: from $200 per device per month.
  - Trial: 250 minutes, with a possible 1,000-minute promotion.
  - [devicelab.dev](https://devicelab.dev/blog/aws-device-farm-pricing-2026); [VibeView](https://vibeview.io/alternatives/aws-device-farm/)
- EC2 Mac (third-party, us-east-1):
  - mac2-m2.metal: about $0.878/h.
  - mac-m4.metal: about $1.23/h, about $898/month.
  - The 24-hour minimum host allocation follows Apple licensing. 1 instance runs per dedicated host. Savings Plans offer up to 44% off.
  - [AWS EC2 Mac FAQ](https://aws.amazon.com/ec2/instance-types/mac/faqs/); [macyou.co](https://macyou.co/blog/aws-ec2-mac-pricing-explained); [computingforgeeks](https://computingforgeeks.com/ec2-mac-instance/)
- Industrial mobile-game testing research uses widget detection on screenshots (Wu et al. 2023; Ye et al. 2021), cited in [TITAN](https://arxiv.org/html/2509.22170v1).

### Inferences
- **fig-mayhem (Expo/RN):**
  - Maestro YAML flows suit an LLM agent that writes or edits flows. Detox is the gray-box option for RN.
  - Add a dev-only deep link or debug HTTP endpoint (e.g. `__DEV__`-gated) that returns game state JSON, mirroring the web `window.__agent`.
  - For the server, most player simulation can bypass the app UI entirely and run as protocol-level clients (section 7).
- **Godot Android export:** reuse the AgentBridge socket. Use `adb forward` from the emulator pod.
- **iOS:**
  - Run a small macOS pool for smoke and regression tests only; it is not suited to hundreds of players.
  - A cost-efficient design keeps hundreds of simulated players on web and headless clients, about 10–50 Android emulators, and a few iOS simulators.
- **GCP emulators:** running them needs nested virtualization or bare metal. Confirm the machine series before sizing; this was not verified here.
- Estimate: Firebase Test Lab virtual devices at $1/h means 100 emulator-hours ≈ $100. Self-hosted emulators at about 4 vCPU each (unsourced assumption) on spot cost ≈ 100 × 4 × $0.0104 ≈ $4.2/h plus overhead. Self-hosting is about 20x cheaper at scale but takes ops effort.

### Gaps
- BrowserStack App Automate pricing was not found.
- No sourced per-emulator vCPU/RAM sizing for budtmo/docker-android. Benchmark it.
- Not confirmed: Maestro, Appium and Detox specifics for RN 0.86 / new architecture, and the number of parallel iOS simulators per Mac.
- GCP nested-virtualization support per machine family was not verified.

---

## 5. Bug detection techniques

### Takeaway
Layer cheap deterministic oracles under expensive LLM/VLM judgment:
1. Crash and exception logs.
2. Invariant and assertion checks on the state API.
3. Stuck/softlock detection (no progress for N actions, or time anomalies).
4. Curiosity/novelty exploration for coverage.
5. VLM visual-glitch review on sampled frames.
6. An LLM that dedupes and writes repro tickets with replay video.

Expect high false positives from LLM diagnosis, about 30% in TITAN, so verify by deterministic replay.

### Cited Findings
- TITAN's oracles are a crash monitor, a task-status monitor that produces diagnosis reports, and an execution-time monitor that flags deviation from expected duration. It triggers reflection after 20 actions with no progress. Its 30% false-alarm rate came mostly from imperfect state abstraction. [arXiv 2509.22170](https://arxiv.org/html/2509.22170v1)
- Inspector (2022) is a pixel-only testing agent. It explores using an RND curiosity reward and detects and inspects key in-game objects. It needs no deep engine integration. [arXiv 2207.08379](https://arxiv.org/pdf/2207.08379)
- EA SEED's CCPT (curiosity-conditioned proximal trajectories) combines curiosity with imitation of expert demos. It explores near known paths and reports higher coverage and bug discovery than baselines. [EA SEED](https://www.ea.com/seed/news/gameplay-testing-curiosity); [IEEE](https://ieeexplore.ieee.org/document/9970382/)
- World of Bugs is a platform for automated bug detection research in 3D games. "Learning to Identify Perceptual Bugs in 3D Video Games" covers visual bug detection. [arXiv 2206.11037](https://arxiv.org/pdf/2206.11037); [arXiv 2202.12884](https://arxiv.org/pdf/2202.12884)
- A detailed game-bug taxonomy is available. [arXiv 2311.16645](https://arxiv.org/pdf/2311.16645)
- VideoGameQA-Bench (2025) is a benchmark evaluating VLMs on game QA tasks such as visual glitch detection. [arXiv 2505.15952](https://arxiv.org/html/2505.15952v1)
- Curiosity-driven agents have detected collision bugs in levels (Aalto thesis), and cMarlTest applies curiosity-driven multi-agent RL to testing 3D games. [Aalto](https://aaltodoc.aalto.fi/bitstreams/61e51a64-1de6-451c-aace-0c4fc443baa4/download)
- A preference-conditioned pixel-based testing agent is described in [arXiv 2308.09289](https://arxiv.org/pdf/2308.09289).
- Other cited works include RL regression testing across MMORPG versions (Wu et al. 2020), GameRTS regression testing (2023), the GBGallery bug benchmark (2022) and AdvTest (2024). [TITAN related work](https://arxiv.org/html/2509.22170v1)
- Razer's AI QA Copilot (2025) tags bugs according to game design and includes reproduction steps; Razer calls it a copilot, not a tester replacement. Its current status is unclear. [Razer newsroom](https://www.razer.com/newsroom/company-news/razer-reveals-wyvrn-ai-powered-gaming-ecosystem-for-game-developers)

### Inferences
- **Pipeline per run:**
  - Agent API event stream feeds `push_error` output, JS `window.onerror`, unhandled promise rejections, RN red boxes and server 5xx into structured logs.
  - Invariants are checked every tick, for example: HP in [0, max], currency never negative, no entity outside navmesh bounds, server/client state hash agreement, IAP receipt matches inventory.
  - Softlock detector: state-hash unchanged or progress metric flat for N seconds triggers a flag, and the agent tries an escape policy.
  - Ring-buffer video of the last 30–60 s, plus input log and seed, gives deterministic replay as the repro.
  - A VLM sweeps sampled frames (e.g. 1 frame per 10 s) for visual glitches using a cheap model. Only flagged frames escalate to a stronger model.
- **Coverage:**
  - Track a state-action visitation map, as TITAN does.
  - Reward novelty (RND/count-based) in RL bots, as Inspector and CCPT do.
  - Have the LLM planner target unvisited states.

### Gaps
- No specific "GameBugs" video dataset paper was retrieved in this pass; only taxonomy and benchmark papers were found.
- No published false-positive rates for VLM glitch detection were retrieved. See the VideoGameQA-Bench paper for details.

---

## 6. Player simulation and difficulty testing (personas, skill variation, churn, balance, Monte Carlo)

### Takeaway
LLM agents are not human-level players, but they are usable difficulty testers: relative difficulty orderings track human data. Persona and skill variation is cheaper to produce with parameterized scripted, MCTS or RL bots (noise, reaction delay, imperfect policies) at Monte Carlo scale. LLM personas add value for qualitative feedback (fun, confusion, frustration). Commercial vendors sell this, but public, verifiable benchmarks are scarce.

### Cited Findings
- "LLMs May Not Be Human-Level Players, But They Can Be Testers: Measuring Game Difficulty with LLM Agents" (Xiao & Yang, Oct 2024) proposes a general game-testing framework with LLM agents, evaluated on Wordle and Slay the Spire. [arXiv 2410.02829](https://arxiv.org/abs/2410.02829)
- Procedural personas via MCTS with evolved utility functions automatically evaluate levels for playability per persona. Dated 2018. [arXiv 1802.06881](https://arxiv.org/pdf/1802.06881)
- RPGBench (2025) evaluates LLMs as RPG game engines with LLM-judge scoring. It is adjacent work, not difficulty testing. [arXiv 2502.00595](https://arxiv.org/pdf/2502.00595)
- Commercial references (capabilities only, vendor-reported):
  - modl.ai: black-box, integration-free agents for bugs, glitches and performance. Supports Unity, Unreal and custom engines, with CI/CD hooks. [Naavik – State of AI for Game QA](https://naavik.co/ai-gaming/the-state-of-ai-for-game-qa/); [aiconjured](https://aiconjured.com/ai-game-dev-tools/playtesting-qa/)
  - nunu.ai: multimodal agents that play like human testers, with test cases in plain English. Claims a 30% QA cost reduction and 5x faster testing in one case study (vendor claim). About $6M raised by Mar 2025. [testriq](https://www.testriq.com/blog/post/ai-game-testing-ai-agents-game-qa); [CB Insights](https://www.cbinsights.com/compare/modlai-vs-nunuai)
  - The sector is early and fragmented. modl.ai and nunu.ai have raised a combined ~$35.8M, neither at Series B. [Naavik](https://naavik.co/ai-gaming/the-state-of-ai-for-game-qa/)
  - Razer AI QA Copilot: see section 5. Regression Games and GameDriver: no current details found.

### Inferences
- **Persona/skill model (recommended):** each simulated player gets a parameter vector:
  - reaction delay (ms)
  - aim/timing noise (σ)
  - action error rate
  - risk appetite
  - session length distribution
  - spend propensity
  - patience (quits after K fails)
  - Run these through scripted or RL policies at Monte Carlo scale (1k–100k sessions) to produce win rates, level completion curves, time-to-beat and fail-points per level. For fig-fighters, use self-play RL at several checkpoints as "skill tiers".
- **Churn proxy:** simulate "quit" when the frustration counter (consecutive fails, time without reward) passes the persona threshold, and report the simulated D1 drop-off per level. Calibrate thresholds against real analytics once live data exists.
- **LLM personas:** use a smaller set, e.g. 10–20 per build. Names like "casual commuter", "completionist", "whale" or "new to genre" play key flows on state-JSON and write qualitative think-aloud feedback for the game-design, monetization and retention agents.

### Gaps
- No 2025–2026 peer-reviewed study validating LLM-persona churn predictions against real retention data was found.
- No public, verifiable benchmark numbers for modl.ai, nunu.ai, GameDriver, Regression Games or Razer.

---

## 7. Load-testing hundreds of simulated multiplayer clients; isolated environments; GCP cost

### Takeaway
For hundreds of concurrent players, use headless protocol-level bot clients, not rendered clients. They cost about 100x less CPU. Run them as Kubernetes Jobs against an ephemeral per-run namespace with Agones-managed game servers. GKE plus spot VMs puts 100–500 scripted players at a few dollars per hour of compute. LLM tokens, not compute, dominate cost if many players are LLM-driven.

### Cited Findings
- Google's Agones case study built a headless game client and a Node load-test client that "acted like a user". It ran thousands of simulated users as Kubernetes Jobs on GKE and found an optimal fleet of about 6,000 GameServers. The Kubernetes control plane, not the game servers, limited fleet size, because session churn loaded the API server. This is about 4 years old. [Google Cloud blog](https://cloud.google.com/blog/products/containers-kubernetes/making-online-containerized-games-with-managed-services)
- A WebSocket load test on GCP cost about $100 total across several runs. It was a different workload. [Google Cloud – I/O Adventure load test](https://cloud.google.com/blog/topics/developers-practitioners/load-testing-io-adventure-cloud-run)
- k6 has been used for Agones fleet load tests (matchmaking API, lobby WebSockets) at 1K virtual users. [tech-insider k6 tutorial](https://tech-insider.org/k6-load-testing-game-servers-kubernetes-2026/)
- An open-source 128-tick C++ shooter runs headless bots in Kubernetes/Agones. Its load generator exits nonzero if the server misses its tick budget, which works as a CI gate. [GitHub KDim67/agones-128tick-engine](https://github.com/KDim67/agones-128tick-engine)
- An AWS Agones-on-EKS demo uses in-cluster simulated UDP players, with cost and teardown in the runbook. [AWS guidance PR #520](https://github.com/aws-solutions-library-samples/guidance-for-game-backend-and-infrastructure-agentic-workflows/pull/520)
- GKE charges $0.10 per cluster-hour, offset by a $74.40/month credit per billing account. Third-party source. [tech-insider](https://tech-insider.org/agones-oracle-cloud-oke-game-server-setup-2026/)
- GCP compute (third-party, us-central1, late 2026):
  - c3d-standard-8 spot: about $0.083/h (≈ $0.0104/vCPU-h) vs about $0.363/h on demand.
  - n2d-standard-8 spot: about $0.171/h.
  - On-demand N2D: about $0.0275/vCPU-h; C3D: about $0.0296/vCPU-h.
  - Google states spot discounts are generally 60–91%.
  - [economize.cloud](https://www.economize.cloud/resources/gcp/pricing/compute-engine/); [devzero](https://www.devzero.io/blog/google-cloud-server-cost); [Google Confidential VM pricing](https://cloud.google.com/confidential-computing/confidential-vm/pricing)
- GCP L4 GPU (g2-standard-4): about $0.70/h on demand and about $0.42–0.47/h spot. Useful if self-hosting UI-TARS-7B-class VLMs or GPU rendering. [gpucompare](https://gpucompare.com/providers/google-cloud); [getotium Oct 2026](https://getotium.ai/market/2026-10); [gridstackhub](https://gridstackhub.ai/providers/gcp-l4)

### Inferences
- **Isolation per run:**
  - Each test run gets a K8s namespace (e.g. `qa-run-<id>`) with its own game server fleet (Agones `Fleet`), a DB/Redis seeded from fixtures, and a bot Job.
  - Use a NetworkPolicy deny-egress except to the run's services and the LLM API.
  - Teardown uses TTL controllers or `ttlSecondsAfterFinished`. Preview environments per PR reuse the same template.
  - Agones control-plane churn is the known bottleneck (Google blog). Pre-warm fleets and avoid allocating per bot.
- **Cost per concurrent simulated players (estimate, compute only, c3d spot at $0.0104/vCPU-h):**
  - Headless protocol bots (Node/Go/Python, 0.05–0.1 vCPU each):
    - 100 players ≈ 10 vCPU ≈ **$0.10/h**.
    - 500 players ≈ 50 vCPU ≈ **$0.52/h**.
  - Headless Godot clients (assume 0.25–0.5 vCPU):
    - 100 players ≈ **$0.26–0.52/h**.
    - 500 players ≈ **$1.3–2.6/h**.
  - Headless Chromium plus SwiftShader Phaser clients (assume 1 vCPU):
    - 100 players ≈ **$1.0/h**.
    - 500 players ≈ **$5.2/h**.
  - Android emulators (assume 4 vCPU):
    - 100 emulators ≈ **$4.2/h** self-hosted, needs KVM; vs **$100/h** on Firebase Test Lab virtual devices.
  - Game servers (Agones): add the server vCPU; e.g. 1 vCPU per 8–10-player match is an assumption.
  - On-demand pricing is about 3x these figures. GKE adds $0.10 per cluster-hour.
- **LLM cost dominates.** Using section 1 estimates, 100 LLM players on Haiku 5.5 in state mode cost ≈ $11/h, and 100 on Sonnet 5.5 cost ≈ $220/h. Compute for the same 100 is under $1–5/h.

### Gaps
- Per-instance density benchmarks (headless Godot, Chromium/SwiftShader, budtmo emulator) were not found in published sources. The numbers above are assumptions to validate.
- No Locust or Artillery game-specific references were retrieved. Not verified: GCP nested-virtualization machine families for Android emulators.

---

## 8. Recommended architecture: LLM vs scripted/RL mix, and LLM "QA lead" aggregation into tickets

### Takeaway
Use a pyramid:
- About 90–95% of simulated players are scripted, persona-parameterized or RL bots running on state APIs, for load, Monte Carlo difficulty and fuzzing.
- About 5–10% are LLM agents on state-JSON with pruned actions, for exploratory, flow and design feedback. Use a cheap model such as Haiku-class, escalating to Sonnet/Opus.
- About 1% are VLM/computer-use agents on pixels, for visual and UX checks.
- An LLM "QA lead" dedupes events, verifies by deterministic replay, and files tickets.

### Cited Findings
- State abstraction, action pruning and reflection drove TITAN from 72% to 96% completion. Removing perception abstraction alone cost 24 points, which supports LLM-on-state over LLM-on-pixels. [arXiv 2509.22170](https://arxiv.org/html/2509.22170v1)
- Pixel-only VLMs perform near zero on real-time games and fail basic clicks and drags. [VideoGameBench](https://arxiv.org/abs/2505.18134v2)
- RL throughput is about 130k fps per machine (Sample Factory). LLM long-horizon play runs at about 90–130 actions/h (Pokémon). [Sample Factory](https://arxiv.org/pdf/2006.11751); [LessWrong](https://www.lesswrong.com/posts/sehJYg5Yny9fvpbpt/a-year-late-claude-finally-beats-pokemon)
- LLM diagnosis false alarms are about 30%. [TITAN](https://arxiv.org/html/2509.22170v1)
- Razer's copilot positions AI as attaching repro steps and design-based bug tags for human QA, not replacing it. [Razer](https://www.razer.com/newsroom/company-news/razer-reveals-wyvrn-ai-powered-gaming-ecosystem-for-game-developers)
- Batch API pricing is 50% off, suitable for offline log triage and report writing. [Anthropic pricing](https://claude.com/pricing)

### Inferences
- **Mapping to the 8 required agents:**
  1. Autonomous Gameplay: LLM planner over state API, plus scripted/RL executors. Includes a few VLM pixel runs per build.
  2. Bug Detection: oracles from section 5, plus the LLM QA lead.
  3. Player Simulation: persona-parameterized bots at Monte Carlo scale, plus 10–20 LLM personas for qualitative output.
  4. Difficulty Testing: win-rate and fail-point curves from simulation, flagging levels outside target bands.
  5. Game Design: reads aggregated telemetry and LLM-persona feedback and proposes changes.
  6. Monetization: runs simulated economy and spend-persona sims against store and IAP sandboxes (test mode only).
  7. Competitor Research: no gameplay infrastructure needed.
  8. Player Retention: uses the simulated churn proxy until real analytics replace it.
- **Example fleet for "hundreds of players":** 500 concurrent, made of:
  - 460 protocol/headless scripted+RL bots: about $1–3/h compute.
  - 30 LLM state agents on Haiku 5.5: about $3.3/h.
  - 8 Sonnet-class LLM agents: about $18/h.
  - 2 VLM pixel agents: about $1–20/h depending on model.
  - About 5–10 Android emulators: about $0.5/h self-hosted.
  - Total ≈ **$25–45/h** (estimate), dominated by the stronger LLM agents.
  - An all-LLM 500-player fleet on Sonnet in pixel mode would be about $4,700/h. That is why the mix matters.
- **QA-lead aggregation flow:**
  1. Events land in a store (ClickHouse/BigQuery/Supabase): `run_id`, build, seed, persona, event type, stack trace hash, state snapshot, video clip URL.
  2. Cluster by stack-trace hash, invariant ID and scene/location.
  3. Auto-replay each cluster's seed and input log headless to confirm reproducibility, which filters the ~30% false positives.
  4. The LLM (Sonnet/Opus via Batch API) writes a ticket with title, severity, frequency across N runs, minimal repro steps from the input log, the clip and a suspected subsystem.
  5. Dedupe against open tickets in the tracker.
  6. Humans triage the top-K tickets.

### Gaps
- No published industry ratio of LLM vs scripted simulated players was found. The pyramid split is a recommendation derived from the cost and accuracy evidence above.
- LLM prices for Claude 5.x models come from the skill's cached table (2026-11-03) and aggregators; confirm on the official pricing page before budgeting. Gemini prices change on 2027-01-01.
