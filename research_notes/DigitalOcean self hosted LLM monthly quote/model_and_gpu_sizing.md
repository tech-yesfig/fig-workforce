# Open-weight model choice and GPU sizing for the YesFig agent workforce on DigitalOcean (December 2026)

Research date: 2026-12-14. Labels: **[V]** verified on the cited page this session; **[S]** secondary or aggregator source, or an unofficial data copy; **[E]** my estimate, with the arithmetic shown. Earlier notes: `research_notes/Agent virtual office and self hosting/digitalocean_self_hosting.md` (DO prices and regions there were not re-verified here).

Units: "total tok/s" = input (including cached input) + output tokens per second. Month = 22 working days (matches docs/07-cost-model.md per-agent costs). Working day = 10 hours = 36,000 s. GPU month = 730 h.

---

## Q1. Which open-weight models fit agentic tool calling at small / medium / large scale, and how do they compare with Claude Haiku/Sonnet?

### Takeaway
Small MoE models (Qwen3.6-35B-A3B, Apache-2.0) are the practical single-GPU workhorse, but on published coding/agentic scores they trail Claude Haiku 5.5 (SWE-bench Pro 49.5 vs 64.8). Sonnet-class open models (Qwen3.5-397B-A17B Apache-2.0, GLM-5.3-Flash MIT, DeepSeek-V4-Flash MIT) need an 8-GPU node. Route Class C (code review, heavy reasoning) to the big-model tier, not the 35B workhorse. Choose with an in-house golden set: public agentic leaderboards do not cover these models on a common harness.

### Cited Findings
**Qwen3.6-35B-A3B (workhorse candidate)**
- Apache-2.0, released April 2026, 35B total / 3B active MoE. 40 layers, of which only 10 use full (gated) attention: 3 Gated DeltaNet layers per 1 attention layer. The attention layers have 2 KV heads with head dim 256. Native context is 262,144 tokens, extendable to ~1.01M with YaRN. [V] — [HF model card](https://huggingface.co/Qwen/Qwen3.6-35B-A3B); layer list confirmed in [config.json](https://huggingface.co/Qwen/Qwen3.6-35B-A3B/raw/main/config.json)
- Vendor-reported scores: SWE-bench Verified 73.4, SWE-bench Pro 49.5, Terminal-Bench 2.0 51.5, TAU3-Bench 67.2, MCP-Atlas 62.8, MCPMark 37.0, Tool Decathlon 26.9, Claw-Eval avg 68.7. On the same card, Gemma4-31B scores SWE-bench Verified 52.0 and TAU3 67.5, and Gemma4-26B-A4B scores 17.4 and 59.0. BFCL and TAU2 are not reported. [V] — [HF model card](https://huggingface.co/Qwen/Qwen3.6-35B-A3B)

**Claude reference points**
- Claude Haiku 5.5: SWE-Bench Pro 64.8 (Sonnet 5.5: 81.3); SWE-bench Multilingual 83.7 (Sonnet 5.5: 90.3); Terminal-Bench 4.0 39.2% at max effort (Sonnet 5.5: 70.6%). Artificial Analysis measured Haiku 5.5 at 33% on Terminal-Bench 4.0 in its own harness. Anthropic reportedly did not publish SWE-bench Verified or tau-bench for Haiku 5.5. [S] — [computingforgeeks](https://computingforgeeks.com/claude-haiku-5-5-released-features-benchmarks/), [apidog](https://apidog.com/blog/claude-haiku-5-5-benchmarks/)

**Qwen3.5-397B-A17B (Sonnet-class escalation candidate)**
- Apache-2.0, 262K native context (up to 1.01M). Vendor-reported: BFCL-V4 72.9, TAU2-Bench 86.7, SWE-bench Verified 76.4, Terminal Bench 2 52.5, MCP-Mark 46.1, Tool Decathlon 38.3. On the same table Claude 4.5 Opus scores BFCL-V4 77.5, TAU2 91.6, SWE-bench Verified 80.9 and Terminal Bench 2 59.3. [V] — [HF model card](https://huggingface.co/Qwen/Qwen3.5-397B-A17B)

**Other large candidates**
- GLM-5.3-Flash: MIT, 320B total / 18B active, Deep SWE 63.4. The card says it "outperforms GLM-5.2" and approaches Claude Opus 4.8, but gives no numbers in text (the chart is an image). [V] — [HF model card](https://huggingface.co/zai-org/GLM-5.3-Flash)
- DeepSeek-V4-Flash: 284B total / 13B active. The 0731 checkpoint scores Terminal Bench 2.1 82.7 and DeepSWE 54.4; the preview scored 61.8 and 7.3. [V] — [vLLM recipe](https://recipes.vllm.ai/deepseek-ai/DeepSeek-V4-Flash.md)

**Qwen4-35B-A3B (newest workhorse candidate)**
- Released December 2026: 35B / 3B active, plus 20B N-gram embeddings and a 2B MTP module. Native context 1,048,576 tokens. vLLM day-0 support lists NVIDIA Hopper/Blackwell and AMD **MI350X/MI355X**; **MI300X, MI325X, H100 and H200 are not named**. No BFCL, tau or SWE-bench scores in the vLLM post. [V] — [vLLM blog](https://vllm.ai/blog/2026-12-04-qwen4-35b-a3b)

**gpt-oss-120b**
- Accuracy scores at low/mid/high effort: GPQA 65.3 / 72.4 / 79.4 and AIME25 51.2 / 79.6 / 93.0. Tool parser `openai`, reasoning parser `openai_gptoss`. [V] — [vLLM recipe](https://recipes.vllm.ai/openai/gpt-oss-120b.md)

**Aggregate rankings**
- Artificial Analysis Intelligence Index v4.3 (via a LinkedIn repost): GLM-5.3 and Kimi K3 lead open weights at 44, then GLM-5.3-Flash 42, Qwen3.8 2.4T-A95B 40, DeepSeek V4 Pro 0813 (max) 36. [S] — [search summary of AA v4.3 announcement](https://artificialanalysis.ai/es/articles/artificial-analysis-intelligence-index-v4-3)
- The Artificial Analysis agentic page now shows Intelligence Index v5.0.2, but the fetched page carried no per-model scores. [V] — [AA agentic capabilities](https://artificialanalysis.ai/models/capabilities/agentic)

### Inferences
- **Small-model gap to Haiku 5.5.** Qwen3.6-35B-A3B scores SWE-bench Pro 49.5 against Haiku 5.5's 64.8 (secondary). Expect a quality gap on coding and long multi-step tool use. Class A (triage, lead scoring) is the safest workload to move first.
- **Class C needs the big tier.** Code review and heavy reasoning should go to the 8x-node model (Qwen3.5-397B-A17B, GLM-5.3-Flash or DeepSeek-V4-Flash-0731).
- **Qwen4-35B-A3B is not ready to commit to.** Its day-0 AMD support names only MI350X/MI355X. It is trained for an NVFP4 KV cache that Hopper and MI300X cannot use natively. Treat it as unverified on DO's on-demand MI300X/H100/H200 until tested.
- **gpt-oss-120b** is text-only (earlier notes), so it cannot serve Class D computer-use QA. Keep it as a text-only fallback.
- **The earlier pilot choice still holds on quality and licence grounds:** Qwen3.6-35B-A3B-FP8.

### Gaps
- No common-harness BFCL / tau2 / tau3 scores exist for Qwen3.6-35B-A3B, Qwen4-35B-A3B, GLM-5.3-Flash, DeepSeek-V4-Flash and Claude Haiku 5.5 together. BFCL V4 was last updated 2026-04-12, per the earlier notes.
- Haiku 5.5 numbers come from secondary blogs. The Anthropic system card was not fetched.
- The GLM-5.3-Flash benchmark chart is an image and could not be read.

---

## Q2. VRAM footprint (weights + KV cache at 128K) and which models fit on 1 GPU vs need 8x

### Takeaway
Qwen3.6-35B-A3B-FP8 fits comfortably on one MI300X/H200/H100 because only 10 of its 40 layers keep a KV cache (~20 KiB/token in BF16). One MI300X can hold ~50 full 128K contexts. gpt-oss-120b fits one H100 by weights but leaves only ~7-12 GB for KV (~36 KiB/token), about 1-2 full 128K contexts. It needs an MI300X or H200 for agent concurrency. The 300-400B models need an 8x node; DeepSeek-V4-Flash is the only one with a validated 1x MI325X path, and only at 4K context.

### Cited Findings
**Qwen3.6-35B-A3B**
- FP8 runs on a single H100 or H200, or on 1x MI300X, MI325X or MI355X. BF16 needs 1x H200 or 2x H100. [V] — [vLLM recipe](https://recipes.vllm.ai/Qwen/Qwen3.6-35B-A3B.md)
- FP8 at TP1 with 0.9 GPU memory utilization leaves a GPU KV cache of about 36 GiB. Because of the hybrid layout, effective prefix-cache capacity in that test was ~2.2M tokens.
- Prefix caching is marked "experimental" for the Mamba-style hybrid layers.
- KV offload to CPU needs vLLM ≥0.31.0. It was validated with a 64 GiB CPU tier, and the CPU tier must be larger than the GPU KV cache. [V] — [vLLM recipe](https://recipes.vllm.ai/Qwen/Qwen3.6-35B-A3B.md)

**Model configs used for the KV arithmetic** [V] — [Qwen3.6 config](https://huggingface.co/Qwen/Qwen3.6-35B-A3B/raw/main/config.json), [gpt-oss-120b config](https://huggingface.co/openai/gpt-oss-120b/raw/main/config.json)
- Qwen3.6-35B-A3B: 40 layers (10 full attention, the rest linear attention), 2 KV heads, head dim 256.
- gpt-oss-120b: 36 layers alternating sliding (window 128) and full attention, 8 KV heads, head dim 64.

**gpt-oss-120b**
- The vLLM recipe runs it at TP1 on H100/H200. It notes H100 TP1 "can hit OOM", fixed by lowering `--max-num-batched-tokens` to 1024. FP8 KV (`--kv-cache-dtype fp8`) is recommended on Blackwell/TPU; the Hopper examples omit it. [V] — [vLLM recipe](https://recipes.vllm.ai/openai/gpt-oss-120b.md)

**Qwen4-35B-A3B**
- FP8 checkpoint is 39.7 GB plus a 20.5 GB N-gram table. BF16 is 72.7 GB plus a 41 GB table.
- KV is held only in the 10 sparse-attention layers, in NVFP4: 8 GiB per 1M tokens (vs 80 GiB for BF16 full attention). [V] — [vLLM blog](https://vllm.ai/blog/2026-12-04-qwen4-35b-a3b)

**DeepSeek-V4-Flash**
- Fused checkpoint ~167 GB, with FP4 experts and FP8 attention.
- Verified on 8x MI300X; recipe default is 8x H200 at TP8.
- 1x MI325X (256 GB) works only at TP1 with 4K context in eager mode, and TP2+ did not validate.
- Community 4x H100 runs exist but are not verified. Think Max needs `--max-model-len >= 393216`. [V] — [vLLM recipe](https://recipes.vllm.ai/deepseek-ai/DeepSeek-V4-Flash.md)

**Qwen3.5-397B-A17B**
- The vLLM recipe is verified on 8x H200, 8x MI300X/MI355X and GB200 with the official FP8 checkpoint.
- Max-throughput mode is `-dp 8 --enable-expert-parallel`. On ROCm, MTP should pair with `--kv-cache-dtype fp8`. [S, via search summary of the recipe] — [vLLM recipe](https://recipes.vllm.ai/Qwen/Qwen3.5-397B-A17B)

### Inferences — KV and fit arithmetic [E]
**KV bytes per token**
- Qwen3.6-35B-A3B: 10 layers × 2 (K, V) × 2 heads × 256 dim × 2 B = **20,480 B ≈ 20 KiB/token (BF16)**, or 10 KiB (FP8 KV). A 128K context takes 2.5 GiB (BF16) or 1.25 GiB (FP8). The DeltaNet recurrent state is a fixed ~30 MB per sequence: 30 layers × 32 heads × 128 × 128 × 2 B.
- gpt-oss-120b: 18 full-attention layers × 2 × 8 × 64 × 2 B = **36,864 B ≈ 36 KiB/token (BF16)**. A 128K context takes 4.5 GiB. The sliding layers add only ~4.7 MB per sequence.

**Fit table at 0.9 memory utilization, BF16 KV**

| GPU (DO) | Qwen3.6-35B-A3B-FP8 (~36 GB weights) | gpt-oss-120b MXFP4 (~65 GB weights, earlier notes) | Qwen4-35B-A3B FP8 (60.2 GB) |
|---|---|---|---|
| L40S 48 GB (TOR1 only) | ~7 GB KV: ~2-3 contexts at 128K, ~10 at 32K | Does not fit | Does not fit |
| H100 80 GB | ~36 GiB KV: ~14 at 128K, ~55 at 32K (recipe: ~2.2M effective tokens) | ~7-12 GB KV: **1-2 at 128K**, ~6-10 at 32K | ~12 GB KV, tight |
| H200 141 GB | ~91 GB: ~34 at 128K | ~62 GB: ~13 at 128K | ~67 GB |
| MI300X 192 GB | ~137 GB: **~50 at 128K, ~200 at 32K** | ~108 GB: ~22 at 128K, ~90 at 32K | ~113 GB, but MI300X support unconfirmed |
| MI325X 256 GB | ~194 GB: ~72 at 128K | ~165 GB: ~35 at 128K | ~170 GB |

**Agent-context residency**
- Per-request context in our loops is well below the per-task totals. A Class B task of 200K input over ~10 calls averages ~20K per call (max ~35K). Class C (1M input over ~25 calls) averages ~40K. Class D (3.15M over 100 steps) averages ~31.5K.
- Keeping 100 agents' prefixes warm (100 × ~40K = 4M tokens) needs ~82 GB BF16 (~41 GB FP8) on Qwen3.6. That fits **one MI300X**.
- The same 4M tokens need ~147 GB for gpt-oss-120b. That is about 2 MI300X, or more than a dozen H100s.

**Fit verdicts**
- **1 GPU:** Qwen3.6-35B-A3B, Qwen3.6-27B, Gemma 4, gpt-oss-20b/120b. Mistral Small 4 (119B FP8) and Nemotron 3.5 Super (120B FP8) fit only on MI300X/MI325X (earlier notes).
- **8x node:** Qwen3.5-397B, GLM-5.3-Flash, DeepSeek-V4-Flash at useful context.

### Gaps
- No exact on-disk size was found for gpt-oss-120b (the ~65 GB is from the earlier notes) or for Qwen3.5-397B FP8. No per-token KV size was found for Qwen3.5-397B, GLM-5.3-Flash or DeepSeek-V4-Flash.
- Whether vLLM supports FP8 KV for Qwen3.6's hybrid layers on ROCm was not verified.
- Qwen4's NVFP4 KV fallback (FP8 or BF16) on Hopper and MI300X is not documented.

---

## Q3. Measured serving throughput (vLLM/SGLang) per GPU, prefill vs decode, and prefix-caching effects

### Takeaway
SemiAnalysis InferenceX now publishes an **agentic-traces** scenario ("AgentX": replayed Claude Code sessions, ~200:1 input:output, 95%+ prefix-cache hits). For Qwen3.5-397B-A17B FP8 at ~75 tok/s/user it shows ~9.7k total tok/s per MI300X, ~6.1k per H100 and ~24k per H200. The figures are per chip, on multi-GPU nodes, and count cached input. No public agentic-trace number exists for Qwen3.6-35B-A3B on one GPU. The only measured single-GPU data is short-prompt decode: 3.9k (vLLM) and 5.4k (SGLang) output tok/s at 32 concurrent on one H100. The earlier note's "8-9k tok/s per GPU" for gpt-oss-120b is an **8k-in/1k-out chat** number and should not be used for agent sizing.

### Cited Findings
**AgentX workload (SemiAnalysis, 2026-08-24)** [V] — [SemiAnalysis AgentX article](https://newsletter.semianalysis.com/p/agentx-inferencexv3-does-cuda-moat)
- Built from 393 anonymized Claude Code traces replayed with AIPerf, with context up to 1M tokens.
- For DeepSeek V4 Pro: input length p50 88k / p90 272k / p99 675k; output length p50 413 / p90 2.2k / p99 8.6k (≈200:1 at the median).
- Prefix hit rates 95%+. B300 vLLM at 384 concurrent traces reached a 91% HBM hit rate plus 1.36% from DRAM. B200 at concurrency 196 reached 73% from HBM plus ~20% from DRAM offload.
- DRAM offload is write-through and works best when DRAM is 1.5-3x the HBM KV capacity.
- Reloading a 32K-token prefix from CPU took ~0.32 s vs ~2.5 s to recompute.
- The article argues fixed 8k/1k single-turn benchmarks "no longer reflect production traffic".

**Throughput definition**
- For GLM-5.3, InferenceX states "Total tokens include input and generated output, including cached input history reused across turns." [V] — [InferenceX llms-full.txt](https://inferencex.semianalysis.com/llms-full.txt)

**Qwen3.5-397B-A17B, agentic traces, FP8, tok/s per chip** (all three compare pages are flagged as an unofficial copy, "interpolated from real benchmark data", that "may be out of date") [S]

| Comparison | Interactivity (tok/s/user) | First chip | MI355X or MI300X | Source |
|---|---|---|---|---|
| H200 vs MI300X | 75 | H200 24,069 ($0.014/M) | MI300X 9,479 ($0.028/M) | [H200 vs MI300X](https://inferencex.semianalysis.com/compare/qwen-3-5-h200-vs-mi300x) |
| H200 vs MI300X | 116 | H200 17,879 | MI300X 6,025 | same |
| H200 vs MI300X | 157 | H200 16,491 | MI300X 3,954 | same |
| MI300X vs MI355X | 73 | MI300X 9,695 (~20 concurrent) | MI355X 46,249 | [MI300X vs MI355X](https://inferencex.semianalysis.com/compare/qwen-3-5-mi300x-vs-mi355x) |
| MI300X vs MI355X | 115 | MI300X 6,090 (~17) | MI355X 35,579 | same |
| MI300X vs MI355X | 156 | MI300X 3,993 (~11) | MI355X 26,225 | same |
| H100 vs MI355X | 81 | H100 6,053 (~12, $0.054/M) | MI355X 45,394 | [H100 vs MI355X](https://inferencex.semianalysis.com/compare/qwen-3-5-h100-vs-mi355x) |
| H100 vs MI355X | 130 | H100 3,379 (~6) | MI355X 31,665 | same |
| H100 vs MI355X | 179 | H100 2,476 (~4) | MI355X 21,816 | same |

**gpt-oss-120b, 8k in / 1k out, FP4, tok/s per chip** [S]

| Interactivity (tok/s/user) | H100 | MI300X | Source |
|---|---|---|---|
| 89 | 6,413 (~32 concurrent) | 5,144 (~13) | [H100 vs MI300X](https://inferencex.semianalysis.com/compare/gptoss-120b-h100-vs-mi300x) |
| 142 | 4,180 | 3,406 | same |
| 194 | 2,714 | 1,102 | same |

| Interactivity (tok/s/user) | H200 | MI300X | Source |
|---|---|---|---|
| 79 | 7,241 ($0.047/M) | 5,702 ($0.046/M) | [H200 vs MI300X](https://inferencex.semianalysis.com/compare/gptoss-120b-h200-vs-mi300x) |
| 135 | 4,908 | 3,552 | same |
| 191 | 3,143 | 1,150 | same |

- Earlier notes cited 8,973 (H100), 9,319 (H200) and 8,067 (MI300X) at 50 tok/s/user, on the same 8k/1k scenario. [S] — earlier notes

**Qwen3.6-35B-A3B, measured on single GPUs**
- Spheron, 2026-11-21, 220 input / 256 output tokens: [S, vendor marketing benchmark] — [Spheron](https://www.spheron.network/tools/llm-benchmarks/models/qwen3-6-35b-a3b/)
  - 1x H100 SXM, vLLM FP8: 265 / 1,506 / 2,839 / 3,873 output tok/s at concurrency 1 / 8 / 16 / 32. TTFT p50 is 831 ms at c=32.
  - 1x H100 SXM, SGLang FP8: 1,871 / 3,161 / 5,433 output tok/s at concurrency 8 / 16 / 32. TTFT p50 is 88 ms at c=32.
  - 1x H200 BF16, vLLM: 3,820 output tok/s at c=32.
  - 1x RTX 6000 Ada (48 GB, the closest proxy for L40S), vLLM FP8: 1,578 output tok/s at c=32.
- DGX Spark (GB10), NVFP4, 8K input / 256 output at c=1: ~6,265 prefill tok/s and 97.7 decode tok/s. [V] — [vLLM recipe](https://recipes.vllm.ai/Qwen/Qwen3.6-35B-A3B.md)
- Millstone AI measured the predecessor Qwen3.5-35B-A3B FP8 on 1x H100 with vLLM at 907.7 tok/s (10 concurrent, 1K context). [S, via search summary] — [markaicode](https://markaicode.com/benchmarks/hugging-face-qwen-3-h100-throughput-benchmark/)

**Qwen4-35B-A3B** [V] — [vLLM blog](https://vllm.ai/blog/2026-12-04-qwen4-35b-a3b)
- FP8 on 1x B300: 514 tok/s per request at c=1 (MTP-3).
- 1x GB200: uncached 8K in / 1K out reached 4,251 tok/s at c=32.

**Prefix-cache effects at scale** [V] — [InferenceX llms-full.txt](https://inferencex.semianalysis.com/llms-full.txt)
- GLM-5.3 on B200: GPU prompt reuse fell from 90.3% to 54.8% as concurrency rose from 8 to 16. Host offload kept the total hit rate above 95%.
- llm-d cache-aware routing raised Qwen3.5 decode cache hit rates from 56% to 76%.

### Inferences [E]
**Big-model chip value (InferenceX, unofficial copy)**
- On the Qwen3.5-397B agentic scenario, **H200 delivers ~2.5x MI300X per chip** at ~75 tok/s/user, for 1.73x the DO on-demand price ($4.47 vs $2.59/GPU-hr).
- H200 is therefore ~1.45x better tokens per dollar for the 8x big-model node: 24,069/4.47 = 5,385 vs 9,479/2.59 = 3,660 tok/s per $/hr.
- **H100 is the worst value:** 6,053/4.41 = 1,373.

**gpt-oss-120b 8k/1k value**
- MI300X is the better value: 5,702/2.59 = 2,202 vs H200 7,241/4.47 = 1,620 tok/s per $/hr.
- MI300X falls off sharply above ~140 tok/s/user.

**What drives agent throughput**
- Throughput is set by output decode streams plus the *uncached* slice of input. Cached input is counted in "total tok/s" but costs little compute.
- Our workload is ~27:1 input:output, so per-GPU total tok/s on our mix should sit between the 8k/1k chat numbers (8:1, no reuse) and the AgentX numbers (~200:1, 95% reuse).

**Single-GPU capacity for Qwen3.6-35B-A3B (first principles; it has ~5.7x fewer active parameters than Qwen3.5-397B)**
- Decode: ~3.9k output tok/s on vLLM at c=32 on short prompts. Derate by ~50% for 20-40K contexts and tool-call turns: **~1.6-2k output tok/s per H100/MI300X**.
- Uncached prefill for a 3B-active model is estimated at ≥30k tok/s per H100-class GPU. This rests on GB10's 6.3k at c=1 and H100's much higher compute, and it is not binding.
- Total capacity at our 27:1 mix, if prefix hits are ~90%: ~27 × 1.8k ≈ **~45-50k total tok/s per GPU (optimistic)**.
- Discount for cache misses at 80% hit, prefill/decode interference and burst queuing: **~20k total tok/s per MI300X/H200 is a reasonable planning figure.**
- Use **~8-10k as the conservative floor**: no better than the 397B model's per-chip AgentX result.
- H100 should be planned lower (~12k) because its 36 GiB of KV cannot keep 100 agents' prefixes resident.

**Corrections to the background notes**
- The "~8-9k tok/s per GPU, ~20 streams at 50 tok/s/user" figure is real InferenceX data, but for **8k/1k chat**.
- The current compare pages show concurrency of ~32 on H100 but ~13 on MI300X at ~89 tok/s/user for gpt-oss-120b. The "~20 streams" figure is chip-dependent.

### Gaps
- No public agentic-trace (AgentX) or long-context vLLM benchmark exists for Qwen3.6-35B-A3B, gpt-oss-120b, Qwen4-35B-A3B or GLM-5.3-Flash on H100, H200 or MI300X. The planning figures above are estimates.
- Nothing was found for MI325X on InferenceX in the fetched pages. No L40S data was found; RTX 6000 Ada is used as a proxy.
- The AMD day-0 Qwen3.6 article timed out on fetch, so no measured MI300X number exists for Qwen3.6.
- InferenceX compare pages do not state framework, version or TP/EP, and are labelled an unofficial copy. Official dashboard values may differ.
- Benchmark on DO with `vllm bench serve` (or AIPerf AgentX-style trace replay) using real YesFig traces before committing.

---

## Q4. Workload token volumes and required sustained tokens/s (pilot, 30, 100 agents)

### Takeaway
At medium volume the 100-agent fleet needs ~1.14B input + 44M output tokens per working day. That is ~25B input + ~1B output per month, or ~33k total tok/s sustained over 10 hours (~66k at a 2x burst peak). The 30-agent fleet needs ~9.9k total tok/s average and the pilot ~1.8k. The workload is ~27:1 input:output, so with 80-90% prefix hits the real compute load is ~1.2k-3.6k decode tok/s plus ~3-6k uncached prefill tok/s at 100 agents (medium).

### Cited Findings
- Task classes per docs/07-cost-model.md §4.2: [V] — local file `docs/07-cost-model.md`

  | Class | Input per task | Output per task | Tasks/agent/day (low / medium / high) |
  |---|---|---|---|
  | A | 30K | 2K | 100 / 300 / 1,000 |
  | B | 200K | 10K | 10 / 30 / 80 |
  | C | 1M | 40K | 5 / 15 / 40 |
  | D | ~3.15M (150K write + 3M read) | 30K | 4 / 12 / 30 sessions |

- Fleet mix: 30 = 8A + 14B + 5C + 3D; 100 = 30A + 45B + 15C + 10D. [V] — `docs/07-cost-model.md`
- The per-agent monthly costs in that doc imply 22 working days per month: A medium = 300 × $0.002 × 22 ≈ $13. [V/E]

### Inferences — arithmetic [E]
Method:
- Daily tokens = Σ agents × tasks/day × tokens/task.
- Sustained rate = daily ÷ 36,000 s (10 h).
- Peak = 2x average (burst assumption).
- Pilot = 4A + 4B, an assumption for "mostly A/B". Swapping one B for one C (4A + 3B + 1C) raises medium to 1,917 in / 108 out tok/s.

**Medium examples**
- 100 agents, input: A 30×300×30K = 0.27B; B 45×30×200K = 0.27B; C 15×15×1M = 0.225B; D 10×12×3.15M = 0.378B. Total **1.143B/day**.
- 100 agents, output: A 18M + B 13.5M + C 9M + D 3.6M = **44.1M/day**.
- Rates: 1.143e9 / 36,000 = **31,750 in tok/s**; 44.1e6 / 36,000 = **1,225 out tok/s**.

| Fleet | Level | Input/day | Output/day | Input/month (22 d) | Output/month | Avg input tok/s | Avg output tok/s | Avg total tok/s | Peak total (2x) | Uncached input at 90% / 80% hit |
|---|---|---|---|---|---|---|---|---|---|---|
| Pilot 4A+4B | low | 0.020B | 1.2M | 0.44B | 0.03B | 556 | 33 | 589 | 1.2k | 56 / 111 |
| Pilot | medium | 0.060B | 3.6M | 1.3B | 0.08B | 1,667 | 100 | 1,767 | 3.5k | 167 / 333 |
| Pilot | high | 0.184B | 11.2M | 4.0B | 0.25B | 5,111 | 311 | 5,422 | 10.8k | 511 / 1,022 |
| 30 agents | low | 0.115B | 4.4M | 2.5B | 0.10B | 3,189 | 121 | 3,310 | 6.6k | 319 / 638 |
| 30 agents | medium | 0.344B | 13.1M | 7.6B | 0.29B | 9,567 | 363 | 9,930 | 19.9k | 957 / 1,913 |
| 30 agents | high | 0.948B | 37.9M | 20.8B | 0.83B | 26,319 | 1,053 | 27,372 | 54.7k | 2,632 / 5,264 |
| 100 agents | low | 0.381B | 14.7M | 8.4B | 0.32B | 10,583 | 408 | 10,992 | 22.0k | 1,058 / 2,117 |
| 100 agents | medium | 1.143B | 44.1M | 25.1B | 0.97B | 31,750 | 1,225 | 32,975 | 66.0k | 3,175 / 6,350 |
| 100 agents | high | 3.165B | 129.0M | 69.6B | 2.84B | 87,917 | 3,583 | 91,500 | 183.0k | 8,792 / 17,583 |

**Medium class split**
- 30 agents: input A 72M / B 84M / C 75M / D 113M per day.
- 100 agents: input A 270M / B 270M / C 225M / D 378M per day. Class D (computer-use QA) is the largest single input consumer.

**Comparison with the earlier notes**
- The earlier notes assumed a "typical" 5M input/agent/day.
- These classes average ~4.3M (pilot), ~11.5M (30 agents) and ~11.4M (100 agents) at medium, so roughly 2.3x higher at scale.
- That is the main reason the GPU counts below exceed the earlier "3-4 GPUs at 100 agents".

### Gaps
- The burst factor (2x) and the 10-hour window are assumptions. Real agent schedules (overnight batch, Temporal retries) could flatten or sharpen the peak.
- Prefix-hit rates (80-90%) are assumed from the cost model's cache-read shares (Class A 80%, B 85%, C 90%, D ~95%) and AgentX's 95%+. They are not measured on vLLM with our prompts.

---

## Q5. GPUs needed and recommended deployment per stage (with headroom)

### Takeaway
- **Pilot:** 1x MI300X with Qwen3.6-35B-A3B-FP8 is ample (≤20% loaded at medium). The earlier pilot choice is confirmed.
- **30 agents:** 2-4 single MI300X (1-3 active + 1 HA) on the workhorse model, depending on volume.
- **100 agents at medium:** ~5 MI300X (4 + 1 HA) if everything runs on the 35B model, ~10 at the conservative floor. The quality-correct design is a split: 2 single MI300X for Class A plus one 8x node with a Sonnet-class model for B, C and D.

### Cited Findings
- DO sells GPU Droplets only as 1x or 8x. On-demand $/GPU-hr: MI300X 2.59, MI325X 3.80, H100 4.41, H200 4.47, L40S 1.57 (TOR1 only). 12-month reserved: MI300X 1.91, MI325X 2.88, H100 3.26, H200 3.40. [V in earlier notes, not re-verified] — [DO GPU pricing](https://www.digitalocean.com/pricing/gpu-droplets)
- DO's 1x MI300X droplet has 240 GiB RAM and 1x MI325X has 164 GiB. This RAM is usable as a KV offload tier; the Qwen3.6 recipe validated a 64 GiB CPU tier. [V in earlier notes; recipe V] — [vLLM recipe](https://recipes.vllm.ai/Qwen/Qwen3.6-35B-A3B.md)
- Qwen3.5-397B-A17B on MI300X, agentic traces: ~9,695 tok/s/chip at 73 tok/s/user (≈77.6k per 8x node), ~6,090 at 115 (≈48.7k per node). H200: ~24,069 at 75 (≈192k per node). [S] — [InferenceX MI300X vs MI355X](https://inferencex.semianalysis.com/compare/qwen-3-5-mi300x-vs-mi355x), [InferenceX H200 vs MI300X](https://inferencex.semianalysis.com/compare/qwen-3-5-h200-vs-mi300x)

### Inferences — GPU counts [E]
GPUs = ceil(peak total tok/s ÷ per-GPU capacity), with peak = 2x average. HA (+1) is listed separately. Capacity scenarios for Qwen3.6-35B-A3B-FP8 on 1x MI300X or H200 (from Q3):
- floor: 8k total tok/s per GPU
- **plan: 20k**
- optimistic: 40k

H100 should be planned at ~12k and needs ~1.7x the MI300X count.

**Option 1: all classes on Qwen3.6-35B-A3B, single-GPU replicas behind LiteLLM with prefix-aware (session-sticky) routing**

| Fleet | Level | Peak total tok/s | GPUs @ floor 8k | **GPUs @ plan 20k** | GPUs @ 40k | Plan + 1 HA (MI300X) | Monthly on-demand / reserved (MI300X) |
|---|---|---|---|---|---|---|---|
| Pilot | low / med | 1.2k / 3.5k | 1 / 1 | **1 / 1** | 1 / 1 | 1 (no HA in pilot) | $1,891 / $1,394 |
| Pilot | high | 10.8k | 2 | **1** | 1 | 1-2 | $1,891-3,782 / $1,394-2,789 |
| 30 | low | 6.6k | 1 | **1** | 1 | 2 | $3,782 / $2,789 |
| 30 | medium | 19.9k | 3 | **1** | 1 | **2** | $3,782 / $2,789 |
| 30 | high | 54.7k | 7 | **3** | 2 | 4 | $7,563 / $5,577 |
| 100 | low | 22.0k | 3 | **2** | 1 | 3 | $5,672 / $4,183 |
| 100 | medium | 66.0k | 9 | **4** | 2 | **5** | $9,454 / $6,971 |
| 100 | high | 183k | 23 | **10** | 5 | 11 (or 2x 8x node) | $20,798 / $15,337 (11 singles) |

Checks behind the plan column:
- **Decode:** 100-agent medium peak output is 2,450 tok/s, about 1.3-1.5 GPUs at ~1.6-2k out/s each. 100-agent high peak is 7,167 out/s, about 4-5 GPUs. The plan column covers both.
- **KV residency:** 100 agents × ~40K prefix ≈ 82 GB BF16, which fits one MI300X (137 GB free). Across 4-5 replicas each holds ~20-25 agents' prefixes, so session-sticky routing keeps the hit rate high.
- **H100 instead of MI300X:** at ~12k plan capacity, 100-agent medium needs ~6 + 1 = 7 H100 = $22,535/month on demand vs $9,454 for 5 MI300X. **MI300X is clearly cheaper for the 35B workhorse.**

**Option 2 (recommended at 30-100 agents for quality): split by class**

Class A goes to Qwen3.6-35B-A3B on single GPUs. Classes B, C and D go to one 8x node with a Sonnet-class model: Qwen3.5-397B-A17B (Apache-2.0, has vision for Class D) or GLM-5.3-Flash (MIT, multimodal).

**100 agents, medium**
- Class A peak is 16k total tok/s, so 1 MI300X + 1 HA.
- Classes B+C+D peak is ~50k total tok/s. An 8x MI300X node runs at ~64% of 77.6k (at ~73 tok/s/user) or ~103% of 48.7k (at ~115 tok/s/user). It fits if ~70-80 tok/s/user interactivity is acceptable.
- Total: 10 MI300X GPUs = 2 singles + one 8x node:
  - on-demand: 2 × $1,891 + $15,126 = **$18,908/month**
  - reserved: 2 × $1,394 + $11,154 = **$13,942/month**
- With an **8x H200** node instead (≈192k tok/s, ~26% loaded): $26,105 on demand / ~$19,856 reserved ($3.40 × 8 × 730). It has much more headroom (covers the high level at ~130k peak) and better $/token on the InferenceX data.

**100 agents, high**
- B+C+D peak is ~130k. That needs about 2x 8x MI300X (1.67 nodes at 73 tok/s/user) or **1x 8x H200 node** (~68% loaded).
- Class A peak is 53k: ~3 MI300X + 1 HA.

**30 agents**
- B+C+D peak is 15.6k (medium) or 40.5k (high), which uses only 20-50% of an 8x MI300X node.
- A full 8x node ($11.2-15.1k/month) is hard to justify at 30 agents. Two options:
  - run B/C/D on the 35B workhorse (Option 1, 2-4 MI300X) and gate quality with the golden set; or
  - send only Class C to the big model during scheduled windows, using a DOKS 8x pool that scales to zero.

**Recommended stages (MI300X in ATL1; H200 in NYC2/ATL1 for the big-model node)**

| Stage | Workhorse (Qwen3.6-35B-A3B-FP8, vLLM, prefix caching, KV offload to host RAM) | Big-model tier | GPUs | Monthly on-demand / reserved |
|---|---|---|---|---|
| Pilot (8, mostly A/B) | 1x MI300X (H100 also works for Qwen3.6, at 1.7x the price) | none: escalate to Claude for non-PHI only | 1 | $1,891 / $1,394 |
| 30 agents | 2x MI300X at medium (1 active + 1 HA); 4x at high | optional DOKS 8x pool, scale-to-zero, Class C batch windows | 2-4 | $3,782-7,563 / $2,789-5,577, plus any big-node hours |
| 100 agents | 2x MI300X for Class A (3-4 at high) | 1x 8x MI300X at medium; 1x 8x H200 at medium-high (H200 preferred on InferenceX perf/$); 2 nodes at high on MI300X | 10-12 | ~$18.9k (MI300X) or ~$29.9k (H200 node + 2 MI300X) on demand; ~$13.9k / ~$22.6k reserved |
| 100 agents, single-model alternative | 5x MI300X at medium (4 + HA), 11 at high | none | 5-11 | $9,454 / $6,971 (medium) |

**Headroom rules used**
- 2x burst over the 10-hour average.
- Keep plan utilization ≤ ~65% on the big node.
- +1 GPU for HA on the workhorse from 30 agents on.

**Model-specific notes**
- **gpt-oss-120b** as the workhorse needs MI300X or H200 (not H100) because of its 36 KiB/token KV. Expect ~1.5-2x more GPUs than Qwen3.6 for the same agent count; this follows from the KV arithmetic and the 8k/1k throughput.
- **L40S** (TOR1 only, $1.57/hr) can run Qwen3.6-35B-A3B-FP8 with only ~7 GB of KV: ~10 concurrent 32K contexts and ~1.6k output tok/s at c=32 (proxy: RTX 6000 Ada). It fails US residency and is unsuitable beyond a dev box.
- **MI325X** ($3.80) offers 256 GB but has no agentic benchmark. Prefer it only to run DeepSeek-V4-Flash on one GPU, and that path is validated only at 4K context, so it is not practical.

### Gaps
- No measured agent-workload throughput exists for the workhorse model on DO hardware. The 20k plan figure carries ±2x uncertainty: the GPU counts span the 8k floor to the 40k optimistic case shown in the table.
- InferenceX big-model numbers are per chip on vendor-tuned stacks (possibly SGLang, ATOM or llm-d with cache-aware routing). A plain vLLM deployment on DO droplets may land lower.
- DO quota and availability for 8x H200 / 8x MI300X in US regions are unconfirmed (see the earlier notes, §9).
- Reserved H200 monthly = $3.40 × 8 × 730 = $19,856. The reserved-price terms (per node vs per GPU) are unconfirmed.
- Next step to close these gaps: rent 1x MI300X and 1x H200 for a day. Replay 50-100 real YesFig agent traces with AIPerf or `vllm bench serve` (multi-turn, prefix reuse). Measure total tok/s, uncached prefill, decode tok/s/user, TTFT p95 and prefix-hit rate, then redo the table with measured capacity.
