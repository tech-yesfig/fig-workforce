# AI workforce spend controls

Owner: Finance lead. Last reviewed: 2026-12-13.

## Budgets
Each agent has a daily model budget and a per-run cap in its spec (agents/*.yaml). When either is
reached, the platform stops the agent and marks its work blocked. Pilot budgets: about $0.50-$1.00
per agent per day.

## Prices in use (USD per 1M tokens)
| Model | Input | Output | Cache read |
|---|---|---|---|
| Claude Haiku 5.5 (`claude-haiku-5-5`) | 0.10 | 0.50 | 0.01 |
| Self-hosted model on DigitalOcean | 0 per token | 0 per token | GPU Droplet hourly cost instead |

Haiku prices apply to prompts up to 100K tokens; above that they are $0.50 / $2.50.

## What counts as an anomaly
An agent's daily spend over 2x its 7-day average, or over 80% of its daily budget.
