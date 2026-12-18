"""The connection catalog: every kind of thing the office can watch, and what it gets from it.

The office UI builds its "Add a connection" forms from this file. `ready` types have a connector in
connectors.py. `planned` types are listed so people can see what is coming and ask for it; they
cannot be added yet.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class Field:
    key: str
    label: str
    kind: str = "text"  # text | url | number | bool | list | textarea
    required: bool = False
    default: Any = None
    help: str = ""
    placeholder: str = ""


@dataclass(frozen=True)
class ConnectorType:
    id: str
    label: str
    category: str  # code | inbox | web | games | vendor | analytics | generic | planned
    summary: str
    watches: str  # what the office notices, in plain words
    reads: str  # exactly what access is used (the read-only promise)
    fields: tuple[Field, ...] = ()
    secret_label: str = ""  # empty = this type needs no credential
    secret_help: str = ""
    secret_required: bool = False
    default_interval: int = 300
    min_interval: int = 60
    ready: bool = True
    used_by: tuple[str, ...] = ()  # agent ids that work better with it
    signals: tuple[str, ...] = ()
    untrusted_content: bool = True  # default for "people outside YesFig can write what this returns"
    polled: bool = True

    def public(self) -> dict[str, Any]:
        return {
            "id": self.id, "label": self.label, "category": self.category, "summary": self.summary,
            "watches": self.watches, "reads": self.reads, "ready": self.ready, "polled": self.polled,
            "fields": [f.__dict__ for f in self.fields], "secret_label": self.secret_label,
            "secret_help": self.secret_help, "secret_required": self.secret_required,
            "default_interval": self.default_interval, "min_interval": self.min_interval,
            "used_by": list(self.used_by), "signals": list(self.signals),
            "untrusted_content": self.untrusted_content, "tools": list(PLUGIN_TOOLS.get(self.id, ())),
            "builtin": self.id in BUILTIN,
        }


F = Field

READY: tuple[ConnectorType, ...] = (
    ConnectorType(
        "github", "GitHub", "code",
        "Repositories: issues, pull requests, failed builds, pushes and releases.",
        "A new issue or pull request, a failed workflow run, a push to the main branch, a new release.",
        "GitHub REST API, GET requests only. With a token, give it read-only scopes "
        "(fine-grained: Contents, Issues, Pull requests, Actions, Metadata = Read).",
        fields=(
            F("repos", "Repositories", "list", True, help="One per line, as owner/name.", placeholder="yesfig/fig-tower"),
            F("watch_issues", "New issues", "bool", default=True),
            F("watch_pulls", "New pull requests", "bool", default=True),
            F("watch_ci", "Failed workflow runs", "bool", default=True),
            F("watch_pushes", "Pushes to the default branch", "bool", default=False),
            F("watch_releases", "New releases", "bool", default=False),
        ),
        secret_label="Access token (read-only)",
        secret_help="Needed for private repositories. Public ones work without it, at 60 requests an hour.",
        used_by=("ENG-01", "GAM-01", "GAM-02", "EXE-01"),
        signals=("github.issue.opened", "github.pr.opened", "github.ci.failed", "github.ci.recovered",
                 "github.push", "github.release.published"),
    ),
    ConnectorType(
        "local_code", "Code folder on this server", "code",
        "A checked-out repository on the office server, for code review without GitHub.",
        "New commits (when the folder is a git repository).",
        "Reads files under the folder and runs read-only git commands (rev-parse, log, show, diff). "
        "Key, certificate and .env files are never read.",
        fields=(
            F("path", "Folder", "text", True, help="Must be inside a folder listed in WORKFORCE_CODE_ROOTS.",
              placeholder="/srv/yesfig/fig-tower"),
            F("description", "What is in it", "text", placeholder="fig-tower game client (Phaser 3)"),
        ),
        default_interval=600, used_by=("ENG-01", "GAM-02"), signals=("repo.commit",), untrusted_content=False,
    ),
    ConnectorType(
        "game", "Game", "games",
        "One of our games, so the gaming agents can open it, play it and report what they find.",
        "The build stops loading; a scheduled smoke playtest comes due.",
        "Opens the play address in a headless Chrome the way a player would. Clicks and keys go only to the game.",
        fields=(
            F("title", "Game title", "text", True, placeholder="fig-tower"),
            F("play_url", "Play address (web build)", "url", True, placeholder="https://play.yesfig.com/fig-tower/"),
            F("code", "Code connection", "text", help="Name of the GitHub or code-folder connection with its source (optional).",
              placeholder="Games on GitHub"),
            F("repo", "Repository", "text", help="owner/name, used to match issues to this game (optional).",
              placeholder="yesfig/fig-tower"),
            F("engine", "Engine", "text", placeholder="Phaser 3"),
            F("viewport", "Screen", "text", default="phone", help="phone, tablet or desktop."),
            F("how_to_play", "How to play", "textarea",
              help="Controls and the goal in a few lines. The playtest agents read this before they play."),
            F("smoke_cron", "Automatic smoke test", "text", help="Cron schedule for a routine playtest (optional).",
              placeholder="0 6 * * *"),
        ),
        default_interval=600, used_by=("GAM-01", "GAM-02"),
        signals=("game.unreachable", "game.recovered", "game.smoke.due"), untrusted_content=False,
    ),
    ConnectorType(
        "email", "Email inbox (Gmail, Outlook, any IMAP)", "inbox",
        "An inbox. Mail from the senders you list is read; the office drafts a reply for you to send.",
        "A new message from an allowed sender. Mail from anyone else is counted and never opened.",
        "IMAP with the mailbox opened read-only (EXAMINE) and messages fetched with BODY.PEEK, so nothing is "
        "marked read, moved or deleted. The office has no way to send mail: replies are drafts you send yourself.",
        fields=(
            F("host", "IMAP server", "text", True, default="imap.gmail.com", placeholder="imap.gmail.com"),
            F("port", "Port", "number", default=993),
            F("username", "Mailbox address", "text", True, placeholder="hello@yesfig.com"),
            F("folder", "Folder", "text", default="INBOX"),
            F("allowed_senders", "Senders the office may read", "list", True,
              help="One per line: a full address, or @domain.com for everyone at a company.",
              placeholder="partner@studio.com\n@assurity.com"),
            F("max_per_poll", "Most messages per check", "number", default=10),
        ),
        secret_label="App password",
        secret_help="For Gmail: Google Account → Security → 2-Step Verification → App passwords. Not your normal password.",
        secret_required=True, default_interval=120, used_by=("EXE-02", "EXE-00"),
        signals=("email.received",),
    ),
    ConnectorType(
        "website", "Website monitor", "web",
        "A page that must stay up: uptime, speed, expected words, content changes, certificate expiry.",
        "The page goes down or comes back, turns slow, loses a word that must be there, changes, "
        "or its certificate is about to expire.",
        "One GET request per check, like a visitor.",
        fields=(
            F("url", "Address", "url", True, placeholder="https://yesfig.com/"),
            F("keyword", "Must contain", "text", help="A word or phrase that proves the right page loaded (optional)."),
            F("slow_ms", "Slow above (ms)", "number", default=3000),
            F("watch_content", "Tell me when the text changes", "bool", default=False),
            F("tls_warn_days", "Warn before certificate expiry (days)", "number", default=14),
            F("target_keywords", "SEO target phrases", "list",
              help="Phrases this page should rank for, one per line. The SEO agent checks them."),
            F("monthly_visits_target", "Monthly visits target", "number", help="Used with a Cloudflare connection (optional)."),
            F("min_performance", "Minimum performance score", "number", default=70, help="Used with PageSpeed (0 to 100)."),
        ),
        default_interval=120, used_by=("MKT-03", "EXE-01"),
        signals=("site.down", "site.recovered", "site.slow", "site.fast_again", "site.changed", "site.tls_expiring",
                 "site.keyword_missing"),
    ),
    ConnectorType(
        "cloudflare", "Cloudflare analytics", "analytics",
        "Traffic for a zone: requests, visits, page views, cache rate, threats, error rate.",
        "Traffic falls or jumps against the last week; server errors rise.",
        "Cloudflare GraphQL Analytics API (a read query). Token permission: Zone → Analytics → Read.",
        fields=(F("zone_id", "Zone ID", "text", True, help="Cloudflare dashboard → your site → Overview → API."),),
        secret_label="API token (Analytics: Read)", secret_required=True, default_interval=3600, min_interval=900,
        used_by=("MKT-03", "EXE-01"), signals=("traffic.drop", "traffic.spike", "errors.spike"), untrusted_content=False,
    ),
    ConnectorType(
        "pagespeed", "PageSpeed Insights", "analytics",
        "Google's performance score and Core Web Vitals for a page.",
        "The score falls below your minimum or drops sharply.",
        "Google PageSpeed Insights API v5 (GET). Works without a key at low volume.",
        fields=(
            F("url", "Page", "url", True, placeholder="https://yesfig.com/"),
            F("strategy", "Device", "text", default="mobile", help="mobile or desktop."),
            F("min_score", "Minimum score", "number", default=70),
        ),
        secret_label="API key (optional)", default_interval=86400, min_interval=3600,
        used_by=("MKT-03",), signals=("perf.low", "perf.regressed", "perf.recovered"), untrusted_content=False,
    ),
    ConnectorType(
        "search_console", "Google Search Console", "analytics",
        "How the site does in Google Search: clicks, impressions, position, top queries and pages.",
        "Search clicks fall against the previous four weeks.",
        "Search Console API searchAnalytics.query with the webmasters.readonly scope, through a service "
        "account you add to the property as a Restricted user.",
        fields=(F("site_url", "Property", "text", True, placeholder="sc-domain:yesfig.com",
                  help="Exactly as shown in Search Console: sc-domain:example.com or https://example.com/"),),
        secret_label="Service account key (JSON)", secret_required=True, default_interval=86400, min_interval=3600,
        used_by=("MKT-03",), signals=("search.clicks.drop",), untrusted_content=False,
    ),
    ConnectorType(
        "rss", "News or blog feed (RSS/Atom)", "web",
        "A feed to follow: competitors, platform news, store policy updates.",
        "A new entry.",
        "One GET request for the feed.",
        fields=(F("url", "Feed address", "url", True, placeholder="https://example.com/feed.xml"),
                F("topic", "What it is about", "text", placeholder="Competitor releases")),
        default_interval=1800, used_by=("BD-02", "MKT-03"), signals=("feed.item",),
    ),
    ConnectorType(
        "meshy", "Meshy", "vendor",
        "Credit balance of the Meshy 3D account.",
        "Credits fall below your floor.",
        "Meshy API GET /openapi/v1/balance. Nothing is generated or spent.",
        fields=(F("low_credits", "Warn below (credits)", "number", default=300),),
        secret_label="API key", secret_required=True, default_interval=3600, min_interval=600,
        used_by=("FIN-02",), signals=("credits.low", "credits.ok"), untrusted_content=False,
    ),
    ConnectorType(
        "elevenlabs", "ElevenLabs", "vendor",
        "Character quota of the ElevenLabs account.",
        "The remaining quota falls below your floor.",
        "ElevenLabs API GET /v1/user/subscription. Nothing is generated or spent.",
        fields=(F("low_percent", "Warn below (% left)", "number", default=15),),
        secret_label="API key", secret_required=True, default_interval=3600, min_interval=600,
        used_by=("FIN-02",), signals=("quota.low", "quota.ok"), untrusted_content=False,
    ),
    ConnectorType(
        "http_json", "Any JSON API (number watch)", "generic",
        "Watch one value in any JSON API: a balance, a queue length, a status field.",
        "The value crosses a limit you set, or changes.",
        "One GET request. The credential, if any, is sent as a bearer token or in the header you name.",
        fields=(
            F("url", "Address", "url", True),
            F("pointer", "Value to watch", "text", True, help="Path into the JSON, for example data.balance or items.0.status."),
            F("label", "What it is", "text", placeholder="DigitalOcean balance (USD)"),
            F("below", "Alert below", "number"),
            F("above", "Alert above", "number"),
            F("on_change", "Tell me when it changes", "bool", default=False),
            F("header", "Credential header", "text", default="Authorization",
              help="Authorization sends 'Bearer <credential>'. Any other name sends the credential as is."),
        ),
        secret_label="Credential (optional)", default_interval=900,
        used_by=("FIN-02", "EXE-01"), signals=("metric.below", "metric.above", "metric.changed", "metric.ok"),
        untrusted_content=False,
    ),
    ConnectorType(
        "webhook", "Incoming webhook", "generic",
        "Let another system tell the office something: a deploy finished, a form was filled, a store review arrived.",
        "Each signed message that arrives.",
        "The office only receives. Messages must be signed with the shared secret (HMAC-SHA256).",
        fields=(F("topic", "What it reports", "text", placeholder="Deploys from the build server"),),
        secret_label="Signing secret", secret_required=True, polled=False, default_interval=0, min_interval=0,
        used_by=("EXE-00",), signals=("webhook.received",),
    ),
)


# A plugin gives the agents allowed to use it every tool listed here (on top of the tools every agent has).
# MCP plugins give the tools their server offers (plugins.py).
PLUGIN_TOOLS: dict[str, tuple[str, ...]] = {
    "github": ("code_list_files", "code_read_file", "code_search", "code_history", "github_get_issue", "github_get_pull"),
    "local_code": ("code_list_files", "code_read_file", "code_search", "code_history"),
    "game": ("list_games", "game_start", "game_act", "game_look", "game_finish", "playtest_game", "replay_playtest",
             "list_playtests"),
    "email": ("draft_email_reply",),
    "website": ("seo_audit_page", "seo_crawl_site", "seo_check_targets", "site_performance"),
    "pagespeed": ("site_performance",),
    "cloudflare": ("site_traffic",),
    "search_console": ("search_performance",),
    "web_reader": ("fetch_webpage",),
}
# Plugins that need no account: the office adds one of each so they can be granted like any other.
BUILTIN = ("web_reader",)

BUILTINS: tuple[ConnectorType, ...] = (
    ConnectorType(
        "web_reader", "Web reader", "web",
        "Read any public web page as text: competitors, guides, documentation, search result pages you give it.",
        "Nothing: it is used on demand.",
        "One GET request per page, like a visitor. Private network addresses are refused.",
        polled=False, default_interval=0, min_interval=0,
    ),
    ConnectorType(
        "mcp", "MCP server", "generic",
        "Any Model Context Protocol server reachable over HTTP. Agents allowed to use it get its tools.",
        "Nothing: the office only lists the server's tools (about once an hour) so agents know what is there.",
        "Tools the server marks read-only run on their own. Every other tool waits for a person to approve each call. "
        "Only servers reached over HTTP(S) are supported; the office never starts local programs for MCP.",
        fields=(
            F("url", "Server address", "url", True, placeholder="https://mcp.example.com/mcp",
              help="The Streamable HTTP endpoint of the MCP server."),
            F("header", "Credential header", "text", default="Authorization",
              help="Authorization sends 'Bearer <credential>'. Any other name sends the credential as is."),
        ),
        secret_label="Credential (optional)", secret_help="An API key or token for the server, if it needs one.",
        default_interval=3600, min_interval=300,
    ),
)


def _planned(id: str, label: str, summary: str, used_by: tuple[str, ...] = ()) -> ConnectorType:
    return ConnectorType(id, label, "planned", summary, "", "", ready=False, used_by=used_by, polled=False)


PLANNED: tuple[ConnectorType, ...] = (
    _planned("ga4", "Google Analytics 4", "Sessions, users, conversions and channels for the site and game pages.", ("MKT-03",)),
    _planned("app_store", "App Store Connect", "Ratings, reviews, crashes and sales for the iOS games.", ("GAM-01", "GAM-02")),
    _planned("google_play", "Google Play Console", "Ratings, reviews, ANRs, crashes and installs for the Android games.", ("GAM-01", "GAM-02")),
    _planned("crashlytics", "Firebase Crashlytics / Sentry", "Crash and error groups from live builds, straight into bug triage.", ("GAM-02", "ENG-01")),
    _planned("slack", "Slack or Discord channel", "Read a channel where people report problems; mentions become requests.", ("EXE-00",)),
    _planned("stripe", "Stripe (restricted read key)", "Payments, refunds and disputes for spend and revenue watch.", ("FIN-02",)),
    _planned("digitalocean", "DigitalOcean", "Droplet health, GPU node status and month-to-date bill for the self-hosted model.", ("FIN-02", "EXE-01")),
    _planned("llm_usage", "Model provider usage", "Organisation-level spend from the model providers, to check our own ledger.", ("FIN-02",)),
    _planned("crm", "CRM / agency management system", "Lead and policy records for insurance intake (needs the self-hosted model first).", ("INS-02",)),
    _planned("brevo", "Brevo", "Campaign results and list health.", ("MKT-03",)),
    _planned("tracker", "Linear / Jira", "Issues and sprints, read and mirrored as requests.", ("EXE-01", "ENG-01")),
    _planned("drive", "Google Drive folder", "Documents to index into the knowledge base.", ("EXE-01",)),
    _planned("postgres", "Database (read replica)", "Read-only SQL on a replica for product numbers.", ("FIN-02", "BD-02")),
    _planned("social", "Social accounts", "Followers, reach and comments on YesFig's channels.", ("MKT-03",)),
)

TYPES: dict[str, ConnectorType] = {t.id: t for t in (*READY, *BUILTINS, *PLANNED)}


def get_type(type_id: str) -> ConnectorType:
    t = TYPES.get(type_id)
    if t is None or not t.ready:
        raise ValueError(f"Unknown connection type '{type_id}'")
    return t


def clean_config(type_id: str, raw: dict[str, Any]) -> dict[str, Any]:
    """Validate and normalise what the admin typed. Unknown keys are dropped."""
    spec = get_type(type_id)
    out: dict[str, Any] = {}
    for f in spec.fields:
        v = raw.get(f.key, f.default)
        if f.kind == "list":
            if isinstance(v, str):
                v = v.replace(",", "\n").splitlines()
            v = [str(x).strip()[:300] for x in (v or []) if str(x).strip()][:100]
            if f.required and not v:
                raise ValueError(f"{f.label}: add at least one")
        elif f.kind == "bool":
            v = bool(v) if not isinstance(v, str) else v.strip().lower() in ("1", "true", "yes", "on")
        elif f.kind == "number":
            if v in (None, ""):
                v = None
            else:
                try:
                    v = float(v)
                except (TypeError, ValueError) as e:
                    raise ValueError(f"{f.label}: must be a number") from e
                v = int(v) if v == int(v) else v
        else:
            v = "" if v is None else str(v).strip()[: 4000 if f.kind == "textarea" else 1000]
            if f.kind == "url" and v and not v.startswith(("http://", "https://")):
                raise ValueError(f"{f.label}: must start with http:// or https://")
            if f.required and not v:
                raise ValueError(f"{f.label}: required")
        out[f.key] = v
    return out
