# 13. Agent browsers, proxies and connections

How agents browse the web: each one gets its own lightweight browser, optionally behind its own
(residential) proxy, with the same safety rules as every other tool.

## Why Lightpanda

[Lightpanda](https://lightpanda.io) is a headless browser written from scratch for automation. It
runs JavaScript and builds the DOM but does not paint pixels, so it uses a fraction of Chrome's
memory and starts in milliseconds. That makes one browser per agent affordable even at 100 agents.
It speaks the Chrome DevTools Protocol (CDP) and supports an outbound proxy per process.

Trade-offs we accepted:

- No screenshots. Agents read pages as text plus a numbered list of links, buttons and fields.
  The office shows what each agent is reading (page title in the Activity feed and a speech bubble).
- Some heavy single-page apps may not render fully. For those, a person checks, or we later add a
  Chromium fallback for specific agents.
- License is AGPL-3.0. We run the unmodified binary as a separate process and do not distribute it,
  so this does not affect our code.

## How it works

- `api/src/workforce/runtime/browser.py` keeps one Lightpanda process per agent
  (`lightpanda serve --host 127.0.0.1 --port <free> [--http-proxy <url>]`), started on the agent's
  first browser call and stopped after `idle_minutes` without use, or when the API shuts down.
- Each process has its own browser context: agents never share cookies or logins.
- Telemetry is turned off (`LIGHTPANDA_DISABLE_TELEMETRY=true`).

## Tools

| Tool | Tier | What it does |
|---|---|---|
| `browser_open` | T0 | Open a public URL; returns text and numbered elements |
| `browser_read` | T0 | Re-read the current page |
| `browser_follow_link` | T0 | Open a link by number |
| `browser_click` | T2 | Click a button (can submit forms), so a person approves |
| `browser_type` | T2 | Fill a field, optionally submit; a person approves |
| `browser_close` | T0 | Close the browser |

All page content comes back wrapped as untrusted, and any browser tool marks the run as having
read outside content, which raises later writes to approval (see docs/06).

Granted today: BD-02 (Market Research, all tools) and MKT-03 (SEO, read-only tools).
Grant more by adding the tool names to an agent's `tools:` list.

## Safety rules (enforced in code)

- Only public `http(s)` addresses. Internal and private addresses are refused before navigation
  and again after redirects.
- Password fields are never filled. Logging in is done by a person.
- CAPTCHA and bot-check pages are detected and reported. Agents are told to stop and ask a person;
  they never try to solve or bypass them.
- Clicking and typing on outside sites need a human approval each time.

Residual risk: without a proxy, a page's own scripts or sub-resources could reach addresses on the
server's network. In production, give every browsing agent a proxy (or `default_proxy`), so all
traffic leaves through it, and run the API host with no access to sensitive internal services.

## Setup

1. Install Lightpanda on the API server (about 90 MB):

   ```bash
   mkdir -p fig-workforce/.bin
   curl -L -o fig-workforce/.bin/lightpanda https://github.com/lightpanda-io/browser/releases/download/nightly/lightpanda-aarch64-macos
   chmod +x fig-workforce/.bin/lightpanda
   ```

   On Linux servers use `lightpanda-x86_64-linux`. Or set `WORKFORCE_LIGHTPANDA_BIN` to its path.

2. Proxies: put each proxy URL in `.env` (git-ignored), for example
   `PROXY_RESIDENTIAL_US=http://user:password@gate.example.com:7000`, then map agents to it in
   `config/browser.yaml`:

   ```yaml
   proxies:
     residential-us: PROXY_RESIDENTIAL_US
   agents:
     BD-02: residential-us
   ```

   Use proxies for research and validation only, within the provider's terms and each site's terms.

## Connections

A connection is one place the office may **read**: a repository, an inbox, a website, a game, a
vendor account. People add them in the office under **Setup (gear) → Connections**. The office
checks each one on a timer, turns what it finds into *signals*, and the brain decides what to do
with each signal (see [16-sign-in-and-the-brain.md](16-sign-in-and-the-brain.md)).

### The read-only rule

Connections never change anything outside the office. This is enforced in code, not by promise:

- Every outbound call goes through one guard (`api/src/workforce/connections/net.py`) that allows
  only `GET`, plus `POST` to a short allow-list of query-only endpoints (Cloudflare GraphQL
  analytics, Search Console search analytics, Google's token endpoint).
- Mail is opened with IMAP `EXAMINE` (read-only mailbox) and fetched with `BODY.PEEK`, so messages
  are not even marked as read. There is no SMTP code in the project: the office cannot send mail.
- A reply is a **draft** in the Approvals tab. A person edits and approves it, then sends it from
  their own mail ("Open in my mail" or Copy) and marks it sent.
- Agents never see a credential. Tools ask the server to fetch on their behalf.
- Internal and private addresses are refused before the request and after every redirect
  (override for local testing only: `WORKFORCE_ALLOW_PRIVATE_TARGETS=true`).

Use read-only credentials anyway (fine-grained GitHub token with read scopes, Cloudflare
"Analytics: Read", a Gmail app password on a mailbox made for this). The guard is the second lock.

### What can be connected today

| Type | The office notices | Credential | Most useful to |
|---|---|---|---|
| GitHub | new issues and pull requests, failed and recovered builds, pushes, releases | fine-grained token, read-only | ENG-01, GAM-01, GAM-02, EXE-01 |
| Code folder on this server | new commits in a checked-out repository | none (folder must be inside `WORKFORCE_CODE_ROOTS`) | ENG-01, GAM-02 |
| Game | build stops loading, routine playtest due | none | GAM-01, GAM-02 |
| Email inbox (IMAP) | mail from the senders you list, nothing else | app password | EXE-02 |
| Website monitor | down, recovered, slow, content changed, certificate expiring, expected words missing | none | MKT-03, EXE-01 |
| Cloudflare analytics | traffic drop or spike, error spike | API token, Analytics: Read | MKT-03, EXE-01 |
| PageSpeed Insights | low or regressed performance score | API key (optional) | MKT-03 |
| Google Search Console | search clicks drop | service account key (JSON) | MKT-03 |
| News or blog feed | new items | none | BD-02, MKT-03 |
| Meshy | credits low | API key | FIN-02 |
| ElevenLabs | character quota low | API key | FIN-02 |
| Any JSON API | a number goes below or above a limit, or changes | optional | FIN-02, EXE-01 |
| Incoming webhook | another system posts a message (HMAC-signed) | signing secret | EXE-00 |

Listed in Setup as "not built yet": Google Analytics 4, App Store Connect, Google Play Console,
Crashlytics/Sentry, Slack/Discord, Stripe, DigitalOcean, model provider usage, CRM, Brevo,
Linear/Jira, Google Drive, read-replica database, social accounts. "Any JSON API" and "Incoming
webhook" cover many of these until then.

### Options on every connection

- **Who may read it**: the whole team, or only the agents you pick.
- **Only YesFig people can write here** (off by default for GitHub, mail, feeds, webhooks): while
  off, the text is treated as information from a stranger. It reaches agents fenced and labelled,
  the ticket is marked untrusted, and anything the agent then wants to *write* waits for approval.
- **Holds private or personal data**: agents that run on an outside model provider are not shown
  the content; a person gets the item instead. Use it for anything with customer data until the
  self-hosted model is live.
- **Mute** one kind of signal for 1 hour, 1 day or 1 week from the Signals tab.

### Credentials

- Typed once in Setup, encrypted with `WORKFORCE_SECRET_KEY` (Fernet) and never returned by the
  API: the browser only learns "saved". Create the key with `uv run workforce secret-key`. Losing
  or changing the key makes stored credentials unreadable; re-enter them.
- To keep a credential out of the database, type `env:NAME` and set `NAME` on the server.
- Error messages from failed checks are scrubbed of credentials before they are stored or shown.

### Webhooks

Setup shows the address (`/api/hooks/<id>`) and, once, a signing secret. The sender puts
`HMAC-SHA256(body, secret)` as hex in the `X-Signature` header (`X-Hub-Signature-256` with a
`sha256=` prefix, the GitHub form, also works). Unsigned or oversized messages are
refused, and the content is always treated as untrusted.

### Settings

| Variable | Default | Purpose |
|---|---|---|
| `WORKFORCE_SECRET_KEY` | empty | Encrypts stored credentials. Without it only `env:NAME` works. |
| `WORKFORCE_CODE_ROOTS` | `[]` | Folders a "Code folder" connection may read |
| `WORKFORCE_ALLOW_PRIVATE_TARGETS` | false | Allow addresses on this machine or network |
| `WORKFORCE_CONNECTIONS_ENABLED` | true | Turn the checker off without removing connections |
| `WORKFORCE_SIGNAL_RETENTION_DAYS` | 90 | Quiet signals older than this are deleted |

### Not yet proven against live accounts

The connectors are tested offline against recorded response shapes. GitHub, IMAP, Cloudflare,
Search Console, PageSpeed, Meshy and ElevenLabs have not been run against YesFig's real accounts
yet. Use **Test** on each connection after adding it; it tries the call and records nothing.
