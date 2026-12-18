# 16. Sign-in, people, and the brain

## Sign-in

The office and every API route sit behind sign-in. There is one kind of account: everyone who can
sign in can do everything (approve, connect, add people). Add only people you would trust with that.

- **First account**: set `WORKFORCE_ADMIN_EMAIL` and `WORKFORCE_ADMIN_PASSWORD` in `.env` and start
  the API. The account is created once. After signing in, change the password from the account
  menu (top right) and delete `WORKFORCE_ADMIN_PASSWORD` from `.env`.
- **More people**: Setup → People → Add a person. The office shows a temporary password once; send
  it privately. They must choose their own at first sign-in. Reset, disable and remove are on the
  same screen. You cannot disable or remove yourself, and the last active account cannot be removed.
- **Locked out**: on the server, `uv run workforce user reset you@yesfig.com` prints a new temporary
  password. `uv run workforce user add` and `user list` also exist.

How it is protected:

- Passwords are stored as scrypt hashes; minimum 12 characters.
- The session is an HttpOnly, SameSite=Strict cookie (Secure when served over https). Only a hash
  of it is stored. It ends after 12 hours without use and at most 7 days after sign-in
  (`WORKFORCE_SESSION_HOURS`, `WORKFORCE_SESSION_MAX_DAYS`). Changing or resetting a password signs
  that person out everywhere.
- Five wrong passwords for one email from one address within 15 minutes pauses further tries.
- Requests that change anything must come from the office's own address (Origin check), and the
  live connection (WebSocket) needs the same cookie.
- Who did what is taken from the session, never from what the browser claims, and written to the
  audit log (sign-ins, failed sign-ins, people added, connections changed, drafts decided).
- `WORKFORCE_API_TOKEN` still works for scripts as a bearer token, but it cannot manage people or
  connections. `WORKFORCE_AUTH_REQUIRED=false` turns sign-in off for local development only.

Serve the office over https in production. Run the API behind the same address as the office (the
Vite dev server and the production proxy both forward `/api` and `/ws`), so the cookie stays
same-site.

## The brain

Everything the office notices arrives as a **signal**: from a connection, from a webhook, or from
the office watching itself. The brain (`api/src/workforce/brain.py`) handles each one the same way:

1. **Drop repeats.** The same thing from the same connection is counted, not repeated.
2. **Respect mutes** set by people in the Signals tab.
3. **Storm brake.** If one connection floods, the flood is summarised into a single alert.
4. **Understand it.** Without calling a model: what kind of thing is it (bug, playtest request,
   code review, security report, SEO, billing, outage) and which game or site is it about.
5. **Correlate.** Problems on the same thing join one **incident** instead of opening many. A
   recovery signal closes the incident by itself.
6. **Pick a rule** from `config/playbooks.yaml` (first match wins) and act: open a ticket for the
   right agent with instructions, open an incident, alert people, or just record it.
7. **Guard.** Content from outside is fenced and the ticket marked untrusted. Connections marked
   private go to a person when the agent runs on an outside model. No more than
   `WORKFORCE_BRAIN_MAX_TICKETS_PER_HOUR` (30) tickets are opened by signals per hour; past that
   the brain alerts people and waits.
8. **Explain.** Every signal keeps a trace ("What the office did") shown in the Signals tab.

### What happens for common events

| Event | Reaction |
|---|---|
| Email from an allowed sender | EXE-02 reads it and drafts a reply into Approvals. Nothing is sent. |
| GitHub issue asking to test a game | GAM-01 plays the game and reports bugs, feedback, recommendations |
| GitHub issue asking for a code review, or a new pull request | ENG-01 reviews the code |
| GitHub issue reporting a game bug | GAM-02 reproduces it by playing and traces it in the code |
| New release of a game | GAM-01 smoke-tests it |
| Build failed | ENG-01 reads the failure |
| Website down | Incident, alert to people, EXE-01 follows it; closes itself on recovery |
| Certificate expiring | Alert, and a ticket for a person in operations |
| Site slow, expected words missing | Alert, and MKT-03 looks into it |
| A game's build stops loading | Alert, and a ticket for the game's developer |
| Traffic, search clicks or performance moved | MKT-03 analyses against the targets |
| Vendor credits or quota low | FIN-02 checks spend and tells people |
| Security report from anywhere | Straight to a person, high priority, not to an agent |

Change the reactions by editing `config/playbooks.yaml` (plain text; `uv run workforce validate`
checks it). Each rule has a `when` (kind of signal, intent, whether it names a game) and what to do.

### The office watching itself

The brain also raises signals about the office: an agent that keeps failing, a ticket stuck,
approvals or reply drafts waiting too long, a budget nearly used, a flood of signals from one
connection, its own hourly brake. These show in Signals like any other and alert people.

### Readiness

Each agent declares what it needs to do its job (`needs:` in its YAML). The Team tab shows
"Needs ..." beside any agent that is missing something, and the agent's page says exactly what and
why, with a button to add the connection. Agents are told the same, so they say "I cannot do this
yet because no game is connected" instead of inventing an answer.

## Roles, as they stand

| Agent | What it can really do now |
|---|---|
| GAM-01 Playtest Agent (new) | Plays connected games by hand and with bots; reports bugs with steps and screenshots, feedback and recommendations |
| GAM-02 Bug Detection Agent | Reproduces reported bugs by playing and replaying; reads the game's code to find the cause |
| ENG-01 Code Review Agent | Reads connected repositories (files, search, history, issues, pull requests); reviews on request, on new pull requests and on failed builds |
| MKT-03 SEO Agent | Audits pages and crawls the site; checks performance, real traffic and search numbers against targets set on the website connection |
| EXE-02 Inbox Agent (new) | Reads mail from allowed senders and drafts replies for approval |
| EXE-01 Operations Agent | Follows incidents and the office's own health; sees every connection's status |
| FIN-02 Expense Agent | Watches vendor balances and quotas alongside model spend |
| BD-02 Market Research Agent | Receives industry and competitor feeds; browses and researches |
| EXE-00 Front Desk | Routes requests and anything the rules do not cover |
| INS-02 Customer Qualification | Unchanged; insurance data stays off outside models |
