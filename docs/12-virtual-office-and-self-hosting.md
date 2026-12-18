# 12. Virtual office, pilot build and self-hosting on DigitalOcean

**Status: decided for the pilot, December 2026.** This document records three decisions made after docs 00–11:

1. the "virtual office" UI;
2. starting with Claude Haiku on 7 agents;
3. moving every agent to a YesFig-hosted open-weight model on DigitalOcean.

It also describes what was built in this repository.

Sources:
- `research_notes/Agent virtual office and self hosting/virtual_offices.md`
- `research_notes/Agent virtual office and self hosting/digitalocean_self_hosting.md`

Claims there are tagged verified, secondary, estimate or unverified, with URLs.

> **Supersedes:** doc 02 placed hosting on Google Cloud. Model hosting now goes to DigitalOcean, per leadership's rule that agent data must stay on servers YesFig controls. The simplest layout puts the control plane in the same DigitalOcean VPC. Everything else in docs 02–11 still applies: tiers, governance, the agent catalog and the roadmap.

## 1. Decisions at a glance

| Question | Decision | Why |
|---|---|---|
| Which agent virtual office? | **Build our own**: a Phaser renderer (`office/`) on our own API and event stream. Borrow ideas only, no code or art. | No existing project is runtime-neutral, scales past a few hard-coded roles and has clean art licensing (section 2). |
| 2D or 3D? | **2D pixel office now; 3D later on the same event stream.** | The office reads from a renderer-neutral store (`office/src/store.ts`), so a Three.js / React Three Fiber view can be added without touching the agents. |
| Models now | **Claude Haiku 5.5** (`claude-haiku-5-5`) for the 7 pilot agents. | Cheapest capable model: $0.10 / $0.50 per 1M input/output tokens. Lets us measure accuracy and cost per agent now. |
| Models long term | **Self-hosted open-weight model on a DigitalOcean GPU Droplet, served by vLLM**, private to our VPC. Default: Qwen3.6-35B-A3B-FP8 (Apache-2.0) on 1x MI300X in ATL1. | Prompts and customer data never leave YesFig-controlled infrastructure. |
| How do we switch? | **One alias per agent** in `config/models.yaml`, switched only after the agent passes its golden-task evals on the new model. | Neither code nor prompts change: the runtime already speaks both APIs. A test proves the self-hosted path end to end. |

## 2. Virtual office

### 2.1 Where the screenshot comes from

The reference image is **KbWen/agent-virtual-office**:
- MIT license, React + SVG, v1.7.2 released 2026-12-04;
- the same cast (PM, Architect, Developer, QA, Gatekeeper…), the same room signs, and the TODO/DOING/DONE sprint board.

It supports only 8 hard-coded roles, so it cannot represent 30–100+ agents in seven departments.

### 2.2 Options compared

| Project | License | Fit for YesFig | Verdict |
|---|---|---|---|
| KbWen/agent-virtual-office | MIT | The look we want; only 8 fixed roles; status-only API | Idea source |
| pixel-agents | MIT, 10.7k★ | Best layout and character editors; built around Claude Code terminals | Idea source; could serve as a throwaway demo fork |
| Claw3D | MIT, 2.5k★ | Strongest 3D office (Next.js + React Three Fiber); generic HTTP feed | Reference for the 3D phase |
| paperclip-office | Apache-2.0 | Generates the floor plan from the org chart; approvals box; stuck-agent flags | Idea source for scaling |
| Star-Office-UI | MIT code, **non-commercial art** | Phaser + Flask | Do not use the art |
| munder-difflin | MIT code | Commits LimeZu art publicly, against LimeZu's terms | Do not copy assets |
| AI Town / Smallville / SkyOffice | MIT / Apache-2.0 | Agents are simulated inside them; LimeZu art | Not suitable |
| WorkAdventure, AgentFleet, DeskRPG, my-virtual-office | AGPL + Commons Clause / BSL / AGPL open-core | License risk | Avoid |

Art: Kenney packs and JIK-A-4 Metro City are CC0. LimeZu and Donarg are paid packs that allow commercial use but forbid redistribution, so they are fine in a **private** repo with credit. The pilot office draws all its pixel art in code, so there is nothing to license yet.

### 2.3 What is built (`office/`)

- **Layout from the org chart.** Rooms are auto-laid out from `config/office.yaml` and `agents/*.yaml`:
  - one room per department, with desks that grow with headcount;
  - plus Planning (sprint board), Approvals (the human approver's desk), Meeting and Lounge.
  - Adding an agent or a department needs no map editing.
- **Live behaviour.** Characters are driven by real runtime events over a WebSocket:
  - status bubbles: *thinking*, tool name, *needs approval*, *blocked*;
  - monitor glow shows the current state;
  - speech bubbles show what the agent said;
  - on delegation, the agent walks to the teammate's desk;
  - an agent waiting for a human queues at the Approvals desk;
  - idle agents take coffee breaks or play table tennis. Breaks switch off above 60 agents.
- **Chibi fruit characters.** Every agent is a fruit drawn in code (`office/src/office/chibi.ts`), set by `appearance.fruit` in its YAML: fig, apple, orange, pear, lemon, strawberry, peach, pineapple or plum. The Front Desk is the YesFig fig. `shirt` colours the sneakers; `accessory` adds glasses, a headset, a tie or a hard hat.
- **Ideas taken from pixel-agents** (MIT; ideas only, no code or art copied):
  - *Chimes and bubbles.* When an agent needs approval, gets stuck, asks a question or finishes a ticket, it shows a coloured speech bubble and a short WebAudio chime plays. The **Sound** button turns chimes off on that device.
  - *Budget bars.* A small bar under each agent's name tag, and on each Team row, shows today's spend against its daily budget. It turns amber past 60% and red past 85%.
  - *Layout editor.* **Edit layout** renames, recolours and reorders areas, adds named areas (e.g. "Pilot squad") and seats any agent in any area. The plan is saved in the browser; **Export**/**Import** share it as JSON, and imported files are checked before use. Anything the plan does not mention is still laid out automatically.
  - *Event contract.* `api/asyncapi.yaml` documents every WebSocket event (AsyncAPI 3). `api/tests/test_event_contract.py` fails if the API publishes an event the file does not list.
- **Management panels**, the part that matters more than the art:
  - agent inspector with **chat**, task assignment, pause/resume, model and data-policy badge, and spend against the daily budget;
  - sprint board with ticket detail and actions;
  - **approvals inbox** (approve or reject with a note; warns when the agent read untrusted web content);
  - reports;
  - live activity feed.
- **Security.**
  - All agent text is rendered as text, never HTML.
  - The API token goes in the WebSocket's first message, not the URL.
  - The server rejects WebSocket connections from other origins.

### 2.4 Going 3D

Add a second renderer that subscribes to `store.on(...)`, as `OfficeScene.ts` does. The data, events and panels stay the same.

Claw3D shows the approach: Next.js + React Three Fiber. Its 3D model provenance is unverified, so do not reuse its models.

Do this after the pilot. Accuracy and approvals are worth more than visuals.

## 3. Agent capability and accuracy (what the runtime enforces)

The office is a view. The agents' quality comes from the runtime in `api/`.

| Concern | Mechanism | Where |
|---|---|---|
| Grounded answers | `search_knowledge` / `read_knowledge` over `knowledge/` (BM25 on headings, by namespace). The global rules require searching before stating facts and saying when something is not documented. | `knowledge.py`, `runtime/prompts.py` |
| Scoped tools | Each agent gets only the tools listed in its spec. Inputs are validated against JSON Schema before running. | `runtime/tools.py`, `runtime/loop.py` |
| Delegation | `create_ticket` only to teammates in `delegates_to`, or to `human:<role>`. Parent/child tickets are tracked. | `runtime/tools.py` |
| Human approval | Tier T2+ or above the agent's ceiling pauses the run and creates an approval. The decision (with note) goes back to the agent. Untrusted web content forces writes to T2. | `runtime/loop.py` |
| Regulated insurance work | INS-02 never quotes, recommends or answers coverage questions. It hands off to `human:licensed_producer`. Synthetic data only while on an external model. | `agents/insurance/INS-02.yaml`, `knowledge/insurance/` |
| Cost control | Per-agent daily budget, per-run cap and turn limit. Global kill switch. Cost ledger per call. | `runtime/loop.py`, `/api/usage` |
| Data control | `data_policy.allow_external_llm: false` makes the router refuse any external provider for that agent. | `llm/router.py` |
| Proof | Golden-task evals per agent (`evals/*.yaml`) in a throwaway database. The same sets compare Haiku with the self-hosted model. | `evals.py`, `evals/` |
| Audit | Hash-chained audit log (`workforce verify-audit`). | `db.py`, `cli.py` |

The eval sets are **starters** (2–3 tasks per agent). Grow each to 30–100 anonymised real tasks with the department owner before an agent goes live (doc 09).

## 4. Model phases

| Phase | Agents | Model | Data allowed |
|---|---|---|---|
| **0: now** | 7 pilot agents | Haiku 5.5 via the official Anthropic SDK | Internal, public, synthetic. **No real customer PII/PHI.** |
| **1: self-hosted pilot** | 8–30 | Qwen3.6-35B-A3B-FP8 on 1x MI300X (ATL1) or 1x H100 (NYC2). Text-only alternative: gpt-oss-120b. | Real lead data, once the BAA (if needed) and counsel sign-off are in place. Move INS-02 and FIN-02 first. |
| **2: scale** | 30–100+ | Same workhorse on 3–5 single GPUs, plus an optional 8x escalation node (Qwen3.5-397B-A17B, GLM-5.3-Flash or DeepSeek-V4-Flash) for code review, finance analysis and hard delegation. | All, inside the VPC. |

Model provenance matters to some reviewers in insurance:
- **Qwen** is Alibaba's; **gpt-oss** is OpenAI's (open weights). Both run entirely on YesFig's server.
- If leadership's rule is "no OpenAI or Chinese-vendor models at all," shortlist **Gemma 4 31B** (Google, Apache-2.0) and **Mistral Small 4** (Apache-2.0, fits one MI300X at FP8). Pick by eval results.
- Avoid MiniMax (revenue gates, attribution) and Kimi K3 / Qwen3.8-Max (custom licenses). Llama 4 is weak at tool use.

## 5. DigitalOcean specifics

### 5.1 Hardware and prices (on demand, effective 2026-08-01)

| GPU | VRAM | Slug (1x) | $/GPU-hr | ≈ $/month 1x | Regions |
|---|---|---|---|---|---|
| AMD MI300X | 192 GB | `gpu-mi300x1-192gb` | **2.59** (reserved 12 mo: 1.91) | ≈ 1,891 | ATL1 |
| AMD MI325X | 256 GB | `gpu-mi325x1-256gb` | 3.80 | ≈ 2,774 | NYC2, TOR1 |
| NVIDIA H100 | 80 GB | `gpu-h100x1-80gb` | 4.41 (reserved: 3.26) | ≈ 3,219 | NYC2 |
| NVIDIA H200 | 141 GB | `gpu-h200x1-141gb` | 4.47 (reserved: 3.40) | ≈ 3,263 | NYC2, ATL1 |

Traps:
- GPU Droplets come only as 1x or 8x (no 2x/4x).
- L40S and RTX Ada exist only in Toronto, so there is no cheap small GPU in a US region.
- **A powered-off GPU Droplet still bills.** Destroy it (Terraform) to stop charges.
- The default GPU quota is undocumented. Request an increase early.

### 5.2 Serving

- vLLM v0.35.0, using the official images: `vllm/vllm-openai-rocm` on AMD, `vllm/vllm-openai` on NVIDIA.
- Endpoint: OpenAI-compatible `/v1/chat/completions`, with `--enable-auto-tool-choice` and the model's tool parser:

  | Model | Tool parser |
  |---|---|
  | Qwen3.6 | `qwen3_coder` |
  | Qwen4 | `qwen4` |
  | gpt-oss | `openai` |
  | GLM | `glm47` |
  | DeepSeek V4 | `deepseek_v4` |

- Throughput reference: gpt-oss-120b sustains about 8–9k tokens/s per GPU at 50 tok/s per user on H100, H200 or MI300X. That is roughly 20 concurrent agent streams per GPU (third-party InferenceX data).
- DigitalOcean's managed **Serverless Inference** is multi-tenant, so it does not meet "our own server." **Dedicated Inference** is in public preview and is **not** covered by the BAA. Use plain GPU Droplets.

### 5.3 Security and compliance

- **Network**
  - One VPC.
  - vLLM binds to the private IP only, with an API key.
  - The cloud firewall admits port 8000 only from the control-plane tag.
  - SSH is allowed only from admin IPs.
  - A VPC NAT Gateway can remove the GPU node's public egress after the model is cached.
- **BAA**
  - DigitalOcean signs a BAA through Sales.
  - Covered: GPU Droplets, Kubernetes, Volumes, Spaces, VPC, Firewalls, and Managed Postgres/MySQL.
  - **Not covered:** Gradient / Inference Hub.
  - DigitalOcean holds SOC 2 Type II.
- **Confirm with DigitalOcean**
  - the support-plan requirement for the BAA;
  - encryption of local GPU disks and of VPC traffic;
  - GPU quota and lead time.
- **Confirm with counsel**
  - whether YesFig is a HIPAA business associate for the health/ACA leads;
  - CMS Marketplace (EDE) rules, GLBA and state insurance data-security rules for lead PII.

### 5.4 Cost: honest comparison

Assumption: 5M input + 0.5M output tokens per agent per day.

| Agents | Haiku 5.5 (70% cache hits / no cache) | DigitalOcean self-hosted |
|---|---|---|
| 8 | $104–180 / month | 1–2x MI300X: $1.9–3.8k / month |
| 30 | $392–675 / month | 2x MI300X: ≈ $3.8k / month (reserved ≈ $2.8k) |
| 100 | $1.3–2.3k / month (heavy use $5.2–9k) | 4x MI300X: $5.6–7.6k / month (heavy: ≈ $11k reserved 8x) |

**Self-hosting costs more than Haiku at every planned scale.** It is a data-protection cost, not a saving.

Break-even with no-cache Haiku needs a reserved MI300X kept at least ~50% busy, 24/7. Against well-cached Haiku it needs about 84% (reserved) and is not reachable on demand.

Not included: the control-plane Droplet and Postgres (~$100–300/month) and about 0.25–0.5 FTE of MLOps time.

Ways to lower it:
- move the sensitive agents first;
- pack several models on one 192 GB MI300X;
- use 12-month reserved AMD pricing;
- run batch work (SEO drafts, research) in scheduled windows on an autoscaling DOKS GPU pool.

### 5.5 Migration, agent by agent

1. **Stand up the GPU node** (`infra/digitalocean/`). Rent it for an eval week, and destroy it if the numbers say wait.
2. **Replay the golden sets** on both models:
   `uv run workforce eval --model haiku --model qwen-selfhosted --out ../data/compare.json`
   Compare pass rate, turns, latency and cost per successful task.
3. **Switch an agent** that passes: set `model.primary: qwen-selfhosted` in its YAML, then `data_policy.allow_external_llm: false` so it can never fall back to Claude.
   Suggested order:
   1. INS-02 (the data win);
   2. FIN-02;
   3. EXE-01;
   4. ENG-01;
   5. MKT-03 and BD-02 last (least sensitive, cheapest on Haiku).
4. **Optional shadowing.** Put LiteLLM in front of both and use `silent_model` traffic mirroring. **Never mirror PII/PHI** before the self-hosted stack is approved.
5. **Re-evaluate quarterly.** Open models turn over every 2–3 months. Pin the model revision and the vLLM image digest, and upgrade only through the eval gate.
6. **Finish.** When every agent is on the self-hosted alias, remove `ANTHROPIC_API_KEY` from the control plane.

## 6. Open items

- A valid Anthropic API key for the Haiku phase. The key in the development shell returned `401 invalid x-api-key` on 2026-12-13, so only offline/demo runs have been executed.
- DigitalOcean: GPU quota, BAA form and support plan, disk and VPC encryption, reserved-pricing terms.
- Counsel: HIPAA business-associate status; EDE, GLBA and state insurance data-security rules; the model-provenance policy (section 4).
- Terraform (`infra/digitalocean/terraform`) has not yet been applied or run through `terraform validate`. The Docker images have not been built here (no Docker daemon).
