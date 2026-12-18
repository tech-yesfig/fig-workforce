# DigitalOcean Supporting (non-GPU) Infrastructure — Price Sheet and Stage Sizing (checked 2026-12-14)

All prices USD, excluding tax. "Checked" = date this researcher fetched the page (2026-12-14). "Verified" = the "last verified" date printed on the DO docs page, where shown. GPU inference node(s) are out of scope here (covered by another researcher); only their networking/bandwidth interplay is noted.

## Droplet prices for API + worker (Basic / General Purpose / CPU-Optimized)

### Takeaway
Basic (Regular, shared CPU) Droplets are the cheapest fit for the FastAPI brain + worker + a handful of Lightpanda processes: 4 vCPU/8 GiB is $48/mo and 8 vCPU/16 GiB is $96/mo. Dedicated-CPU General Purpose costs roughly 2.6x more per GiB ($63 for 2 vCPU/8 GiB). Billing moved to per-second (capped at the monthly price) on 1 Jan 2026.

### Cited Findings
Source for all rows: [DO Droplet pricing](https://www.digitalocean.com/pricing/droplets) (checked 2026-12-14).

| Family (Regular CPU) | vCPU | RAM | SSD | Transfer incl. | $/hr | $/mo |
|---|---|---|---|---|---|---|
| Basic | 2 | 4 GiB | 80 GiB | 4,000 GiB | $0.03571 | $24 |
| Basic | 4 | 8 GiB | 160 GiB | 5,000 GiB | $0.07143 | $48 |
| Basic | 8 | 16 GiB | 320 GiB | 6,000 GiB | $0.14286 | $96 |
| General Purpose (dedicated) | 2 | 8 GiB | 25 GiB | 4,000 GiB | $0.09375 | $63 |
| General Purpose (dedicated) | 4 | 16 GiB | 50 GiB | 5,000 GiB | $0.18750 | $126 |
| General Purpose (dedicated) | 8 | 32 GiB | 100 GiB | 6,000 GiB | $0.37500 | $252 |
| CPU-Optimized (dedicated) | 2 | 4 GiB | 25 GiB | 4,000 GiB | $0.06250 | $42 |
| CPU-Optimized (dedicated) | 4 | 8 GiB | 50 GiB | 5,000 GiB | $0.12500 | $84 |
| CPU-Optimized (dedicated) | 8 | 16 GiB | 100 GiB | 6,000 GiB | $0.25000 | $168 |
| Memory-Optimized (dedicated) | 2 | 16 GiB | 50 GiB | 4,000 GiB | $0.12500 | $84 |
| Memory-Optimized (dedicated) | 4 | 32 GiB | 100 GiB | 6,000 GiB | $0.25000 | $168 |

- Per-second billing effective 1 Jan 2026; minimum charge 60 s or $0.01; bundled plans are capped at the flat monthly price — [DO Droplet pricing](https://www.digitalocean.com/pricing/droplets)
- "v5" Droplets bill actual hours with no 672-hour cap; v5 public IPv4 is a separate line item, introduced at $0.00/hr "subject to change" — [DO Droplet pricing](https://www.digitalocean.com/pricing/droplets)
- Premium (Intel/AMD) variants offer NVMe and up to 10 Gbps outbound; prices not shown in fetched page — [DO Droplet pricing](https://www.digitalocean.com/pricing/droplets)
- Droplet backups: 20% of Droplet price (weekly) or 30% (daily); or usage-based from $0.01/GiB-month with up to every-4-hours frequency and 3-day to 6-month retention — [DO Droplet pricing](https://www.digitalocean.com/pricing/droplets)

### Inferences
- Lightpanda at ~50–150 MB each means even 20 concurrent browsers need only ~1–3 GiB RAM; the API+worker is I/O-bound (waiting on the GPU LLM), so shared-CPU Basic is adequate through the 30-agent stage. Dedicated CPU (General Purpose) becomes worth it only if worker CPU steal or latency jitter shows up at 100+ agents.
- If the API/worker Droplets are stateless (code in registry, data in Postgres/Spaces), Droplet backups can be skipped in favour of image rebuilds; keep backups on any Droplet holding state.

### Gaps
- Premium Intel/AMD Droplet prices were not rendered on the fetched page (likely JS toggle) — unconfirmed.
- Exact v5 Droplet price list not captured.

## Managed PostgreSQL (sizes, HA standby, storage, backups/PITR)

### Takeaway
Big change for this quote: since 30 Nov 2026, NEW Standard Edition clusters are limited to ≤4 GiB RAM plans and cannot add standby (HA) or read-only nodes. Single-node Standard (1/2/4 GiB at ~$15/$30/$61) is fine for pilot and 30-agent stages; HA requires Advanced Edition, from ~$130/mo per node, with each standby billed at the primary's rate (~$260/mo for 2-node HA). Daily backups + 7-day PITR are a feature of all managed clusters.

### Cited Findings
- Standard plans (pricing page): 1 GiB/1 vCPU, 10–30 GiB storage, $15.15/mo; 2 GiB/1 vCPU, 30–60 GiB, $30.45/mo; 4 GiB/2 vCPU, 60–120 GiB, $60.90/mo; 8 GiB/4 vCPU $122.10; 16 GiB/6 vCPU $244.35 (8 and 16 GiB no longer available for new Standard clusters — see below) — [DO Managed DB pricing](https://www.digitalocean.com/pricing/managed-databases) (checked 2026-12-14)
- Docs pricing page shows slightly different round figures: single node "from $15.00/month"; HA 2-node from $30.00 primary + $30.00 standby — [DO PostgreSQL pricing docs](https://docs.digitalocean.com/products/databases/postgresql/details/pricing/) (verified 30 Sep 2026). Conflict: marketing page $15.15/$30.45 vs docs $15.00/$30.00; use the marketing-page figures for budgeting.
- Advanced Edition: "from $130.00/month" for 8 GiB/2 vCPU primary; standby and read-only nodes billed at the same rate as the primary — [DO PostgreSQL pricing docs](https://docs.digitalocean.com/products/databases/postgresql/details/pricing/). A third-party listing shows Advanced General Purpose 8 GiB/2 vCPU at $135.75/mo with 50 GiB — [whtop.com](https://www.whtop.com/plans/digitalocean.com/159185) (third-party, unverified)
- Extra storage: Standard $0.215/GiB-mo; Advanced $0.115/GiB-mo; 10 GiB increments — [DO PostgreSQL pricing docs](https://docs.digitalocean.com/products/databases/postgresql/details/pricing/)
- Plan change: from 15 Oct 2026 (new accounts) and 30 Nov 2026 (all accounts), new Standard clusters cannot use plans >4 GiB RAM or add standby/read-only nodes; Standard keeps Basic Shared CPU 1/2/4 GiB plans; Advanced gains Basic Shared CPU 8–64 GiB plans on 15 Oct 2026; existing clusters unaffected — [DO release note: PostgreSQL and MySQL plan changes](https://docs.digitalocean.com/release-notes/upcoming/dbaas-plan-changes/)
- Conflict: the Advanced Edition how-to says Advanced does NOT offer Basic Shared CPU plans (only General Purpose and Storage-Optimized dedicated) — [DO Advanced Edition how-to](https://docs.digitalocean.com/products/databases/postgresql/how-to/use-advanced-edition-clusters/); contradicts the release note above. Confirm in Control Panel.
- Up to two standby nodes per cluster; ≥1 standby gives 99.95% monthly uptime SLA vs 99.5% without — [DO Advanced Edition how-to](https://docs.digitalocean.com/products/databases/postgresql/how-to/use-advanced-edition-clusters/)
- Advanced failover uses a platform-managed leader lease with pooler re-routing (no DNS cutover); Standard relies on DNS propagation — [DO Advanced Edition concepts](https://docs.digitalocean.com/products/databases/postgresql/concepts/advanced-edition/)
- Backups: daily full backups + WAL; 7-day retention with point-in-time restore anywhere in the window; listed as a feature of all managed clusters — [DO PostgreSQL features](https://docs.digitalocean.com/products/databases/postgresql/details/features/) (verified 18 Nov 2026)
- Traffic to/from managed databases does not count against bandwidth allowance — [DO PostgreSQL pricing docs](https://docs.digitalocean.com/products/databases/postgresql/details/pricing/)
- Advanced Edition was under Public Preview terms allowing price changes on 30 days' notice — [DO Advanced Edition preview terms](https://www.digitalocean.com/legal/managed-databases-advanced-edition) (status as of Dec 2026 unconfirmed)

### Inferences
- Pilot: Standard 2 GiB ($30.45) single node. 30 agents: Standard 4 GiB ($60.90) single node — the largest Standard size now allowed. 100+ agents or any SLA need: Advanced 8 GiB primary + 1 standby ≈ $260–272/mo before extra storage.
- 3-node Advanced HA (2 standbys) ≈ $390–407/mo (inference from "same rate as primary").
- Self-hosting Postgres on a Droplet + Volume is cheaper but loses managed PITR/failover; not recommended for a small team.

### Gaps
- Backup/PITR cost not explicitly stated as "included" (it is listed as a standard feature with no separate price; treat as included but unconfirmed).
- Full Advanced Edition price table not retrievable (rendered in Control Panel / JS).

## App Platform (static UI and/or API)

### Takeaway
The PWA can be hosted free on App Platform (3 static-site apps free, 1 GiB outbound each, $0.02/GiB overage). Hosting the API/worker on App Platform is more expensive per resource than Droplets (2 vCPU/4 GiB = $50 vs $24 Basic Droplet) and Lightpanda/browser processes fit better on Droplets.

### Cited Findings
- Static sites: 3 apps free; 1 GiB outbound transfer per app; extra static-only apps $3/mo each; overage $0.02/GiB — [DO App Platform pricing](https://www.digitalocean.com/pricing/app-platform) (checked 2026-12-14)
- Shared containers: 1 vCPU/512 MiB $5 (50 GiB transfer); 1 vCPU/1 GiB $10 (100 GiB) or $12 (150 GiB); 1 vCPU/2 GiB $25 (200 GiB); 2 vCPU/4 GiB $50 (250 GiB). Fixed-CPU shared instances limited to one instance (no horizontal scale) — [DO App Platform pricing](https://www.digitalocean.com/pricing/app-platform)
- Transfer allowances pooled across apps; overage $0.02/GiB; separate from Droplet pool — [DO App Platform pricing](https://www.digitalocean.com/pricing/app-platform); [DO bandwidth billing](https://docs.digitalocean.com/platform/billing/bandwidth/)
- Dev database $7/mo, 512 MiB, PostgreSQL only, tied to the app — [DO App Platform pricing](https://www.digitalocean.com/pricing/app-platform)

### Inferences
- Free static tier's 1 GiB/app transfer is tight but adequate for ~10–100 internal users of a cached PWA; at $0.02/GiB overage, even 20 GiB extra = $0.40. Alternative: serve the PWA from the API Droplet (Caddy/nginx) at $0 extra and keep everything inside one origin.
- App Platform cannot reach a private VPC as simply as Droplets (unconfirmed); keep the API on Droplets in the same VPC as the GPU node and DB.

### Gaps
- Dedicated-CPU App Platform prices not shown in fetched content.
- App Platform VPC egress/integration capability not checked.

## Spaces, Volumes, Snapshots

### Takeaway
Spaces is $5/mo for 250 GiB + 1 TiB egress; Volumes $0.10/GiB-mo; snapshots $0.06/GiB-mo. Storage is a rounding error at all three stages.

### Cited Findings
- Spaces: $5/mo base, up to 100 buckets, 250 GiB storage + 1 TiB outbound included; overage $0.02/GiB storage, $0.01/GiB transfer; cold storage $0.007/GiB; built-in CDN — [DO Spaces pricing](https://www.digitalocean.com/pricing/spaces-object-storage) (checked 2026-12-14)
- Volumes (Standard): $0.10/GiB-month; min 1 GiB — [DO Volumes pricing](https://docs.digitalocean.com/products/volumes/details/pricing/) (verified 11 Nov 2026)
- Snapshots: Droplet and volume snapshots $0.06/GiB-month, $0.01 minimum; from 1 Jan 2027 additional-region copies of Droplet snapshots billed at the same price as the original — [DO Snapshots pricing](https://docs.digitalocean.com/products/snapshots/details/pricing/)

### Inferences
- A 200 GiB Volume for model weights on the GPU node, if needed, = $20/mo.

### Gaps
- None material.

## Networking: Load Balancer, VPC, NAT Gateway, Reserved IPs, Firewalls, Monitoring, Droplet backups

### Takeaway
VPC and intra-VPC traffic are free; a regional HTTP LB is $12/node/mo; VPC NAT Gateway is $40/mo (100 GiB egress included); assigned Reserved IPs are free; platform metrics/alerts are free. None of these is required at pilot stage except the VPC.

### Cited Findings
- Regional HTTP LB $12/mo per node; regional network LB $15/node; Global LB $15/mo incl. 25M requests, 1 TB transfer, 5 domains (overage $0.70/M req, $0.02/GB, $0.14/domain); LB traffic counts toward the resources' bandwidth pool — [DO LB pricing](https://docs.digitalocean.com/products/networking/load-balancers/details/pricing/) (verified 10 Dec 2026)
- VPC: traffic within a VPC is free; peered VPCs same datacenter free; cross-datacenter peering $0.01/GiB — [DO VPC pricing](https://docs.digitalocean.com/products/networking/vpc/details/pricing/) (verified 10 Dec 2026)
- VPC NAT Gateway: $40/mo per size increment, 100 GiB outbound + 2 Gbps per increment, overage $0.01/GiB, inbound free; Droplet allowances do not apply to NAT traffic — [DO VPC pricing](https://docs.digitalocean.com/products/networking/vpc/details/pricing/)
- Reserved IPs: free when assigned (IPv4/IPv6); unassigned IPv4 $5/mo ($0.01/hr); BYOIP free — [DO Reserved IP pricing](https://docs.digitalocean.com/products/networking/reserved-ips/details/pricing/) (verified 10 Dec 2026)
- Monitoring (Insights): platform metrics, dashboards, alerts no additional cost; telemetry ingestion 5 GB/mo free then $0.50/GB; extended retention $0.025/GB-mo; log forwarding $0.10/GB — [DO Monitoring pricing](https://docs.digitalocean.com/products/monitoring/details/pricing/) (verified 8 Dec 2026)
- Droplet backups 20% (weekly) / 30% (daily) of Droplet price — [DO Droplet pricing](https://www.digitalocean.com/pricing/droplets)
- Traffic dropped by a DO Cloud Firewall rule isn't billed — [DO bandwidth billing](https://docs.digitalocean.com/platform/billing/bandwidth/)

### Inferences
- NAT Gateway only matters if the GPU node / workers are kept off the public internet (no public IP) but need outbound access (model downloads, package installs, web browsing by Lightpanda). For a private-LLM design, the cleanest pattern is: GPU node with no public IP behind a NAT Gateway ($40) or firewall-locked to VPC only.
- A Load Balancer is unnecessary with one API Droplet (use a Reserved IP + Caddy TLS); add one ($12) when running 2+ API Droplets.

### Gaps
- Cloud Firewalls price not fetched; historically free — unconfirmed for Dec 2026.
- Uptime checks pricing/free allowance not found on the Insights pricing page — unconfirmed.

## DOKS (Kubernetes)

### Takeaway
DOKS control plane is free; HA control plane is $40/mo. Worker nodes cost the same as Droplets, and GPU node pools are supported (billed at GPU Droplet rates, Spot GPU pools available). Not worth the complexity until 100+ agents.

### Cited Findings
- Control plane included at no cost; HA control plane $40/mo prorated hourly — [DOKS pricing](https://docs.digitalocean.com/products/kubernetes/details/pricing/) (verified 17 Nov 2026)
- Worker nodes billed per second at Droplet prices (bundled: 672-hour cap; v5: no cap) — [DOKS pricing](https://docs.digitalocean.com/products/kubernetes/details/pricing/)
- GPU worker nodes priced per second at GPU Droplet rates with no monthly cap; Spot GPU node pools exist; H100 reservations via sales — [DOKS pricing](https://docs.digitalocean.com/products/kubernetes/details/pricing/)
- Isolated worker nodes require a VPC NAT Gateway (billed at NAT rate); LBs/Volumes at normal rates; surge upgrades free — [DOKS pricing](https://docs.digitalocean.com/products/kubernetes/details/pricing/)

### Inferences
- GPU node pools have no 672-hour cap, so a 24/7 GPU node bills ~730 h/mo in DOKS — relevant for the GPU cost researcher.

### Gaps
- Specific GPU models supported in DOKS node pools not listed on the pricing page.

## Outbound bandwidth

### Takeaway
Droplet transfer allowances (4–6 TiB per 2–8 vCPU Droplet) pool at team level; overage is $0.01/GiB. Agent traffic (LLM calls in-VPC, DB traffic) is free; egress will almost certainly stay inside the pool at every stage.

### Cited Findings
- Allowance pooled cumulatively across all Droplets at team level; prorated by runtime; no rollover; overage $0.01/GiB; inbound free; only public-interface traffic counts — [DO bandwidth billing](https://docs.digitalocean.com/platform/billing/bandwidth/)
- DOKS worker nodes contribute to the same pool; App Platform has its own pool ($0.02/GiB overage); Spaces has its own 1,024 GiB allowance ($0.01/GiB overage) — [DO bandwidth billing](https://docs.digitalocean.com/platform/billing/bandwidth/)
- Managed DB traffic doesn't count against allowance — [DO PostgreSQL pricing docs](https://docs.digitalocean.com/products/databases/postgresql/details/pricing/)

### Gaps
- Whether GPU Droplets contribute a transfer allowance to the pool was not stated on the bandwidth page.

## Container Registry

### Takeaway
Starter (free, 1 repo, 500 MiB) is too small for a Python image set; Basic $5 (5 repos, 5 GiB) fits pilot/30-agent; Professional $20 (unlimited repos, 100 GiB) for 100+.

### Cited Findings
- Starter $0: 1 registry, 1 repo, 500 MiB. Basic $5: 1 registry, 5 repos, 5 GiB, $0.02/GiB extra. Professional $20: up to 10 registries, unlimited repos, 100 GiB, $0.02/GiB extra. Untagged images count toward quota — [DO Container Registry pricing](https://docs.digitalocean.com/products/container-registry/details/pricing/) (verified 26 Oct 2026)

### Gaps
- Registry egress pricing not stated.

## Support plans

### Takeaway
Starter free (24 h, email); Developer $24 (8 h, email); Standard $99 (2 h, email + 24/7 chat); Premium $999 (30 min, Slack + Solution Architect). Developer is enough for the pilot; Standard is the sensible choice once 30+ humans depend on the system.

### Cited Findings
- Starter free / 24 h / email; Developer $24/mo / 8 h / email; Standard $99/mo / 2 h / email + 24/7 live chat; Premium $999/mo / 30 min / email, chat, dedicated Slack, video calls, Solution Architect. Response time depends on plan, not severity; fixed monthly price; no prepay — [DO Support Plans](https://docs.digitalocean.com/platform/support-plans/) (checked 2026-12-14)
- Each team needs its own support plan — [DO Support docs](https://docs.digitalocean.com/support/)

### Gaps
- None.

## Taxes (US / Philippines)

### Takeaway
DO adds 12% VAT for Philippine-located customers (since 1 Jul 2025) unless a valid PH VAT ID is on the team; US customers pay state/local sales tax where applicable.

### Cited Findings
- Philippines: 12% VAT from 1 Jul 2025; adding a valid Philippine VAT ID removes tax from invoices — [DO Philippines tax info](https://docs.digitalocean.com/platform/billing/taxes/phl/)
- US: state and city sales tax charged as required, varies by location (e.g., Chicago 15% from 15 Jan 2026; Maryland digital services 3%); exemption certificates accepted — [DO tax info by country](https://docs.digitalocean.com/platform/billing/taxes/); [DO US tax info](https://docs.digitalocean.com/platform/billing/taxes/usa)

### Gaps
- Per-state US rates not compiled (location-specific).

## Recommended configuration and monthly cost by stage (non-GPU only, pre-tax)

### Takeaway
Supporting infra is small relative to GPU cost: about $122/mo pilot, ~$297/mo at 30 agents, ~$790/mo at 100+ agents (incl. HA Postgres and Standard support). Add 12% if billed to a PH entity without a VAT ID.

### Cited Findings
All unit prices cited in sections above (checked 2026-12-14).

**Pilot (8 agents, ~10 users)**
| Component | Choice | $/mo |
|---|---|---|
| API + worker + 3–5 Lightpanda | 1x Basic 4 vCPU/8 GiB | 48.00 |
| Droplet backups | weekly, 20% | 9.60 |
| Postgres | Standard single node 2 GiB/1 vCPU (7-day PITR) | 30.45 |
| PWA UI | App Platform free static (or served from Droplet) | 0.00 |
| Object storage | Spaces base | 5.00 |
| Registry | Basic | 5.00 |
| VPC, assigned Reserved IP, metrics/alerts | — | 0.00 |
| Support | Developer | 24.00 |
| **Total** | | **122.05** (98.05 on free Starter support) |

**30 agents (~30 users)**
| Component | Choice | $/mo |
|---|---|---|
| API Droplet | 1x Basic 4 vCPU/8 GiB | 48.00 |
| Worker + ~10 Lightpanda | 1x Basic 4 vCPU/8 GiB | 48.00 |
| Droplet backups | weekly, 20% x2 | 19.20 |
| Postgres | Standard single node 4 GiB/2 vCPU (max allowed for new Standard) | 60.90 |
| Load balancer | optional, 1-node regional HTTP | 12.00 |
| PWA UI | App Platform free static | 0.00 |
| Spaces | base | 5.00 |
| Registry | Basic | 5.00 |
| Support | Standard | 99.00 |
| **Total** | | **297.10** (285.10 without LB) |

**100+ agents (~100 users)**
| Component | Choice | $/mo |
|---|---|---|
| API Droplets | 2x Basic 4 vCPU/8 GiB | 96.00 |
| Worker + browser Droplets (~20–40 Lightpanda) | 2x Basic 8 vCPU/16 GiB | 192.00 |
| Droplet backups | weekly, 20% of $288 (optional if stateless) | 57.60 |
| Postgres | Advanced 8 GiB primary + 1 standby (99.95% SLA) | ~260.00 (~272 at $135.75/node) |
| Load balancer | regional HTTP, 1 node | 12.00 |
| VPC NAT Gateway | for private GPU/worker egress (optional) | 40.00 |
| Spaces | base + ~250 GiB overage | ~10.00 |
| Registry | Professional | 20.00 |
| Support | Standard | 99.00 |
| **Total** | | **~786.60** (~$689 without backups/NAT) |

Options: DOKS control plane $0 (HA $40) if moving to Kubernetes at 100+; switching worker Droplets to General Purpose 4 vCPU/16 GiB adds ~$30/node vs Basic 8/16.

### Inferences
- Sizing assumes the LLM runs on the GPU node(s) in the same VPC, so API/worker Droplets mostly wait on network I/O; RAM for Lightpanda (≤150 MB each) and Python workers drives sizing, not CPU.
- The Standard-Edition HA restriction means "cheap HA Postgres" (2x $30) is no longer available for new clusters; HA now starts ~$260/mo. Budget HA only at the 100+ stage unless the pilot has an uptime SLA.
- Tax: multiply totals by 1.12 for a PH-billed team without VAT ID.

### Gaps
- Advanced Edition exact list price ($130 docs vs $135.75 third-party) — confirm in Control Panel at cluster creation.
- Cloud Firewalls and uptime-check pricing not confirmed for Dec 2026 (historically free).
- Agent/user load figures (RAM per worker, concurrent browsers) are assumptions, not measured.
