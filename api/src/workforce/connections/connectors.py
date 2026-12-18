"""One poll function per connection type. Each looks, compares with what it saw last time (state)
and returns the signals worth telling the brain about. None of them changes the thing it watches.
"""

from __future__ import annotations

import asyncio
import base64
import difflib
import email
import email.policy
import email.utils
import hashlib
import json
import re
import socket
import ssl
import time
import xml.etree.ElementTree as ET
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from urllib.parse import quote, urlparse

from bs4 import BeautifulSoup
from croniter import croniter

from . import net
from .net import NetError


@dataclass
class SignalIn:
    kind: str
    title: str
    summary: str = ""
    severity: str = "info"  # info | notice | warning | critical
    payload: dict[str, Any] = field(default_factory=dict)
    url: str = ""
    dedupe_key: str = ""
    incident_key: str = ""
    resolves: bool = False  # this signal says the incident with incident_key is over
    untrusted: bool | None = None  # None = the connection's default
    occurred_at: datetime | None = None


@dataclass
class PollResult:
    signals: list[SignalIn] = field(default_factory=list)
    state: dict[str, Any] = field(default_factory=dict)
    snapshot: dict[str, Any] = field(default_factory=dict)
    status: str = "ok"  # ok | degraded
    detail: str = ""


@dataclass
class Ctx:
    conn_id: int
    name: str
    config: dict[str, Any]
    secret: str
    state: dict[str, Any]
    now: datetime
    allow_private: bool = False
    code_roots: list[Path] = field(default_factory=list)


Poller = Callable[[Ctx], Awaitable[PollResult]]


def _flap(state: dict[str, Any], ok: bool, key: str = "down", after: int = 2) -> str | None:
    """Debounce: report 'down' after `after` bad checks in a row and 'up' after `after` good ones."""
    bad, good = f"{key}_bad", f"{key}_good"
    if ok:
        state[good], state[bad] = state.get(good, 0) + 1, 0
        if state.get(key) and state[good] >= after:
            state[key] = False
            return "up"
    else:
        state[bad], state[good] = state.get(bad, 0) + 1, 0
        if not state.get(key) and state[bad] >= after:
            state[key] = True
            return "down"
    return None


def _num(v: Any, default: float) -> float:
    try:
        return float(v) if v not in (None, "") else default
    except (TypeError, ValueError):
        return default


def page_text(html: bytes | str) -> tuple[str, str]:
    """(title, visible text) of an HTML page."""
    soup = BeautifulSoup(html, "html.parser")
    title = (soup.title.string or "").strip() if soup.title and soup.title.string else ""
    for tag in soup(["script", "style", "noscript", "svg", "template"]):
        tag.decompose()
    lines = [" ".join(line.split()) for line in soup.get_text("\n").splitlines()]
    return title, "\n".join(line for line in lines if line)


# ---------------------------------------------------------------- website


def _tls_days_left(host: str, port: int) -> int | None:
    try:
        ctx = ssl.create_default_context()
        with socket.create_connection((host, port), timeout=8) as sock, ctx.wrap_socket(sock, server_hostname=host) as tls:
            cert = tls.getpeercert()
        return int((ssl.cert_time_to_seconds(cert["notAfter"]) - time.time()) // 86400) if cert else None
    except Exception:
        return None


async def poll_website(ctx: Ctx) -> PollResult:
    cfg, st = ctx.config, dict(ctx.state)
    url = cfg["url"]
    sigs: list[SignalIn] = []
    ik = f"site:{ctx.conn_id}"
    problem, fetched = "", None
    try:
        fetched = await net.get(url, allow_private=ctx.allow_private, timeout=20)
        if fetched.status >= 400:
            problem = f"answered HTTP {fetched.status}"
    except NetError as e:
        problem = str(e)
    title, text = page_text(fetched.content) if fetched and "html" in fetched.headers.get("content-type", "html") else ("", "")
    keyword = (cfg.get("keyword") or "").strip()
    keyword_missing = bool(fetched and not problem and keyword and keyword.lower() not in (text or fetched.text).lower())

    change = _flap(st, ok=not problem)
    if change == "down":
        sigs.append(SignalIn("site.down", f"{ctx.name} is down: {problem}", f"{url} {problem}. Two checks in a row failed.",
                             "critical", {"url": url, "problem": problem}, url, f"down:{ctx.now:%Y%m%d%H%M}", ik))
    elif change == "up":
        sigs.append(SignalIn("site.recovered", f"{ctx.name} is back up", f"{url} answers again.", "notice",
                             {"url": url}, url, f"up:{ctx.now:%Y%m%d%H%M}", ik, resolves=True))

    if fetched and not problem:
        kchange = _flap(st, ok=not keyword_missing, key="kw")
        if kchange == "down":
            sigs.append(SignalIn("site.keyword_missing", f"{ctx.name}: “{keyword}” is missing from the page",
                                 f"{url} loads but no longer contains “{keyword}”. It may be showing an error or the wrong page.",
                                 "warning", {"url": url, "keyword": keyword}, url, f"kw:{ctx.now:%Y%m%d%H%M}", f"site-kw:{ctx.conn_id}"))
        elif kchange == "up":
            sigs.append(SignalIn("site.recovered", f"{ctx.name}: “{keyword}” is back", "", "info", {"url": url}, url,
                                 f"kwup:{ctx.now:%Y%m%d%H%M}", f"site-kw:{ctx.conn_id}", resolves=True))

        slow_ms = _num(cfg.get("slow_ms"), 3000)
        lat = (st.get("lat") or [])[-19:] + [fetched.ms]
        st["lat"] = lat
        schange = _flap(st, ok=fetched.ms <= slow_ms, key="slow", after=3)
        if schange == "down":
            sigs.append(SignalIn("site.slow", f"{ctx.name} is slow ({fetched.ms} ms)",
                                 f"Three checks in a row took longer than {int(slow_ms)} ms. Recent: {lat[-5:]} ms.", "warning",
                                 {"url": url, "ms": fetched.ms, "limit_ms": slow_ms}, url, f"slow:{ctx.now:%Y%m%d%H%M}", f"site-slow:{ctx.conn_id}"))
        elif schange == "up":
            sigs.append(SignalIn("site.fast_again", f"{ctx.name} is fast again ({fetched.ms} ms)", "", "info", {"url": url}, url,
                                 f"fast:{ctx.now:%Y%m%d%H%M}", f"site-slow:{ctx.conn_id}", resolves=True))

        if cfg.get("watch_content") and text:
            digest = hashlib.sha256(text.encode()).hexdigest()
            if st.get("hash") and st["hash"] != digest:
                old = (st.get("text") or "").splitlines()
                diff = [d for d in difflib.unified_diff(old, text.splitlines(), lineterm="", n=0) if not d.startswith(("---", "+++", "@@"))]
                sigs.append(SignalIn("site.changed", f"{ctx.name}: the page text changed", "\n".join(diff[:40])[:3000], "notice",
                                     {"url": url, "lines_changed": len(diff)}, url, f"chg:{digest[:16]}"))
            st["hash"], st["text"] = digest, text[:20000]

    parsed = urlparse(url)
    days_left = st.get("tls_days")
    if parsed.scheme == "https" and net.transport is None and time.time() - st.get("tls_at", 0) > 12 * 3600:
        days_left = await asyncio.to_thread(_tls_days_left, parsed.hostname or "", parsed.port or 443)
        st["tls_at"], st["tls_days"] = time.time(), days_left
        warn = _num(cfg.get("tls_warn_days"), 14)
        if days_left is None or days_left > warn:
            st.pop("tls_bucket", None)
        else:
            bucket = next(b for b in (1, 3, 7, 14, 30, 10**6) if days_left <= b)
            if bucket < st.get("tls_bucket", 10**7):  # once per step closer to expiry, not every check
                st["tls_bucket"] = bucket
                sigs.append(SignalIn("site.tls_expiring", f"{ctx.name}: certificate expires in {days_left} days",
                                     f"The TLS certificate of {parsed.hostname} expires in {days_left} days. Visitors will see a "
                                     "security warning after that.", "critical" if days_left <= 3 else "warning",
                                     {"url": url, "days_left": days_left}, url, f"tls:{bucket}:{ctx.now:%Y%m%d}"))

    for sig in sigs:  # only the page-text diff carries words written outside; the rest is the office's own measurement
        sig.untrusted = sig.kind == "site.changed"
    hist = (st.get("hist") or [])[-59:] + [[int(ctx.now.timestamp()), 0 if problem else 1, fetched.ms if fetched else 0]]
    st["hist"] = hist
    snap = {"url": url, "up": not st.get("down"), "last_ok": not problem, "problem": problem,
            "status": fetched.status if fetched else None, "ms": fetched.ms if fetched else None,
            "final_url": fetched.url if fetched else None, "redirects": len(fetched.chain) if fetched else 0,
            "title": title[:200], "bytes": len(fetched.content) if fetched else 0, "tls_days_left": days_left,
            "uptime_recent": round(sum(h[1] for h in hist) / len(hist), 4), "checks": len(hist), "history": hist[-30:],
            "keyword_ok": None if not keyword else not keyword_missing}
    detail = problem or (f"“{keyword}” missing" if keyword_missing else f"HTTP {fetched.status} in {fetched.ms} ms" if fetched else "")
    return PollResult(sigs, st, snap, "degraded" if problem or keyword_missing else "ok", detail)


# ---------------------------------------------------------------- GitHub

REPO = re.compile(r"^[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$")
GITHUB = "https://api.github.com"
TEAM = {"OWNER", "MEMBER", "COLLABORATOR"}


def github_headers(token: str) -> dict[str, str]:
    h = {"Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"}
    if token:
        h["Authorization"] = f"Bearer {token}"
    return h


async def github_get(path: str, token: str, params: dict | None = None, etags: dict[str, str] | None = None,
                     accept: str | None = None) -> Any:
    """GET from the GitHub API. Returns None when nothing changed since the stored ETag."""
    headers = github_headers(token)
    if accept:
        headers["Accept"] = accept
    key = path + "?" + "&".join(f"{k}={v}" for k, v in sorted((params or {}).items()))
    if etags is not None and etags.get(key):
        headers["If-None-Match"] = etags[key]
    r = await net.get(GITHUB + path, headers=headers, params=params, timeout=25)
    if r.status == 304:
        return None
    if r.status in (403, 429) and r.headers.get("x-ratelimit-remaining") == "0":
        reset = r.headers.get("x-ratelimit-reset", "")
        when = datetime.fromtimestamp(int(reset), timezone.utc).strftime("%H:%M UTC") if reset.isdigit() else "later"
        raise NetError(f"GitHub rate limit reached; it resets at {when}." + ("" if token else " Add a read-only token for 5,000 requests an hour."))
    if r.status == 401:
        raise NetError("GitHub rejected the token")
    if r.status == 404:
        raise NetError(f"GitHub cannot find {path.split('?')[0]} (wrong name, or the token cannot see it)")
    if r.status >= 400:
        raise NetError(f"GitHub answered HTTP {r.status}")
    if etags is not None and r.headers.get("etag"):
        etags[key] = r.headers["etag"]
    if accept and "json" not in accept:
        return r.text
    return r.json()


async def poll_github(ctx: Ctx) -> PollResult:
    cfg, st = ctx.config, dict(ctx.state)
    etags: dict[str, str] = dict(st.get("etags") or {})
    repos_state: dict[str, dict[str, Any]] = {k: dict(v) for k, v in (st.get("repos") or {}).items()}
    sigs: list[SignalIn] = []
    snap: dict[str, Any] = {"repos": {}}
    problems: list[str] = []
    for repo in cfg.get("repos", []):
        if not REPO.match(repo):
            problems.append(f"{repo}: not an owner/name")
            continue
        rs = repos_state.setdefault(repo, {})
        seeded = bool(rs.get("seeded"))
        try:
            if cfg.get("watch_issues", True) or cfg.get("watch_pulls", True):
                items = await github_get(f"/repos/{repo}/issues", ctx.secret,
                                         {"state": "open", "sort": "created", "direction": "desc", "per_page": 20}, etags)
                if items is not None:
                    last = int(rs.get("issue", 0))
                    for it in sorted(items, key=lambda x: x["number"]):
                        n = int(it["number"])
                        is_pr = "pull_request" in it
                        if n <= last or not seeded or not cfg.get("watch_pulls" if is_pr else "watch_issues", True):
                            continue
                        author = (it.get("user") or {}).get("login", "")
                        team = it.get("author_association") in TEAM
                        body = (it.get("body") or "")[:8000]
                        sigs.append(SignalIn(
                            "github.pr.opened" if is_pr else "github.issue.opened", f"{repo}#{n}: {it.get('title', '')}"[:300],
                            body[:600], "notice",
                            {"repo": repo, "number": n, "title": it.get("title", ""), "body": body, "author": author,
                             "labels": [x.get("name", "") for x in it.get("labels", [])][:20], "team_author": team,
                             "what": "pull request" if is_pr else "issue"},
                            it.get("html_url", ""), f"{repo}#{n}", untrusted=not team))
                    if items:
                        rs["issue"] = max(last, max(int(x["number"]) for x in items))
            if cfg.get("watch_ci", True):
                data = await github_get(f"/repos/{repo}/actions/runs", ctx.secret, {"per_page": 15}, etags)
                if data is not None:
                    last = int(rs.get("run", 0))
                    failing: dict[str, bool] = dict(rs.get("failing") or {})
                    runs = [r for r in data.get("workflow_runs", []) if r.get("status") == "completed"]
                    for r in sorted(runs, key=lambda x: x["id"]):
                        if int(r["id"]) <= last or not seeded:
                            continue
                        key = f"ci:{repo}:{r.get('workflow_id')}:{r.get('head_branch')}"
                        name = f"{r.get('name', 'workflow')} on {r.get('head_branch', '?')}"
                        if r.get("conclusion") in ("failure", "timed_out", "startup_failure"):
                            failing[key] = True
                            sigs.append(SignalIn(
                                "github.ci.failed", f"{repo}: {name} failed", (r.get("display_title") or "")[:300], "warning",
                                {"repo": repo, "workflow": r.get("name"), "branch": r.get("head_branch"),
                                 "sha": (r.get("head_sha") or "")[:12], "actor": (r.get("actor") or {}).get("login", ""),
                                 "commit_title": r.get("display_title", ""), "run_id": r["id"]},
                                r.get("html_url", ""), f"run:{r['id']}", key, untrusted=False))
                        elif r.get("conclusion") == "success" and failing.pop(key, None):
                            sigs.append(SignalIn("github.ci.recovered", f"{repo}: {name} passes again", "", "info",
                                                 {"repo": repo, "workflow": r.get("name"), "branch": r.get("head_branch")},
                                                 r.get("html_url", ""), f"run:{r['id']}", key, resolves=True, untrusted=False))
                    if runs:
                        rs["run"] = max(last, max(int(r["id"]) for r in runs))
                    rs["failing"] = failing
            if cfg.get("watch_pushes"):
                commits = await github_get(f"/repos/{repo}/commits", ctx.secret, {"per_page": 10}, etags)
                if commits:
                    head, last_sha = commits[0]["sha"], rs.get("sha")
                    if seeded and last_sha and head != last_sha:
                        new = []
                        for c in commits:
                            if c["sha"] == last_sha:
                                break
                            new.append({"sha": c["sha"][:7], "author": ((c.get("commit") or {}).get("author") or {}).get("name", ""),
                                        "message": ((c.get("commit") or {}).get("message") or "").splitlines()[0][:160]})
                        sigs.append(SignalIn("github.push", f"{repo}: {len(new)} new commit(s)",
                                             "\n".join(f"{c['sha']} {c['message']}" for c in new), "info",
                                             {"repo": repo, "commits": new, "head": head[:12]},
                                             f"https://github.com/{repo}/commits", f"push:{head[:12]}", untrusted=False))
                    rs["sha"] = head
            if cfg.get("watch_releases"):
                rels = await github_get(f"/repos/{repo}/releases", ctx.secret, {"per_page": 5}, etags)
                if rels:
                    last = int(rs.get("release", 0))
                    for rel in sorted(rels, key=lambda x: x["id"]):
                        if int(rel["id"]) > last and seeded and not rel.get("draft"):
                            sigs.append(SignalIn("github.release.published", f"{repo}: release {rel.get('tag_name', '')}",
                                                 (rel.get("body") or "")[:600], "notice",
                                                 {"repo": repo, "tag": rel.get("tag_name"), "name": rel.get("name")},
                                                 rel.get("html_url", ""), f"rel:{rel['id']}", untrusted=False))
                    rs["release"] = max(last, max(int(x["id"]) for x in rels))
            if time.time() - rs.get("info_at", 0) > 3600 or "info" not in rs:
                info = await github_get(f"/repos/{repo}", ctx.secret)
                rs["info"] = {"open_issues": info.get("open_issues_count"), "default_branch": info.get("default_branch"),
                              "private": info.get("private"), "pushed_at": info.get("pushed_at"), "language": info.get("language")}
                rs["info_at"] = time.time()
            rs["seeded"] = True  # the first look only records where we are; nothing old is replayed
        except NetError as e:
            problems.append(f"{repo}: {e}")
        snap["repos"][repo] = {**(rs.get("info") or {}), "failing_builds": len(rs.get("failing") or {})}
    st["repos"] = {k: v for k, v in repos_state.items() if k in cfg.get("repos", [])}
    st["etags"] = dict(list(etags.items())[-200:])
    if problems and len(problems) >= len(cfg.get("repos", []) or [1]):
        raise NetError("; ".join(problems)[:500])
    return PollResult(sigs, st, snap, "degraded" if problems else "ok", "; ".join(problems)[:500] or f"{len(snap['repos'])} repositories")


# ---------------------------------------------------------------- email (IMAP, read-only)


def sender_allowed(address: str, allowed: list[str]) -> bool:
    address = address.strip().lower()
    for entry in allowed:
        entry = entry.strip().lower()
        if entry and (address == entry or (entry.startswith("@") and address.endswith(entry))):
            return True
    return False


def _auth_verdict(msg: email.message.Message) -> str:
    """pass | fail | unknown, from the receiving server's Authentication-Results header."""
    results = " ".join(str(v) for v in (msg.get_all("Authentication-Results") or [])).lower()
    if not results:
        return "unknown"
    if "dmarc=fail" in results or ("spf=fail" in results and "dkim=pass" not in results):
        return "fail"
    if "dmarc=pass" in results or ("spf=pass" in results and "dkim=pass" in results):
        return "pass"
    return "unknown"


def parse_email(raw: bytes) -> dict[str, Any]:
    msg = email.message_from_bytes(raw, policy=email.policy.default)
    name, address = email.utils.parseaddr(str(msg.get("From", "")))
    body, attachments = "", []
    for part in msg.walk() if msg.is_multipart() else [msg]:
        if part.get_content_maintype() == "multipart":
            continue
        filename = part.get_filename()
        if filename or part.get_content_disposition() == "attachment":
            attachments.append(str(filename or "unnamed")[:120])
            continue
        ctype = part.get_content_type()
        if ctype not in ("text/plain", "text/html") or (body and ctype == "text/html"):
            continue
        try:
            content = part.get_content()
        except Exception:
            continue
        if ctype == "text/html":
            content = page_text(content)[1]
        if ctype == "text/plain" or not body:
            body = str(content)
    when = None
    try:
        when = email.utils.parsedate_to_datetime(str(msg.get("Date")))
    except Exception:
        pass
    return {"from": address.lower(), "from_name": name[:120], "to": str(msg.get("To", ""))[:300],
            "subject": str(msg.get("Subject", ""))[:300], "date": when.isoformat() if when else "",
            "message_id": str(msg.get("Message-ID", ""))[:300], "body": body.strip()[:12000],
            "attachments": attachments[:20], "sender_verified": _auth_verdict(msg)}


def _imap_read(host: str, port: int, username: str, password: str, folder: str, last_uid: int, validity: str,
               allowed: list[str], limit: int) -> dict[str, Any]:
    """Runs in a thread. Opens the mailbox read-only and peeks; it never stores flags, moves or deletes."""
    import imaplib

    box = imaplib.IMAP4_SSL(host, port, timeout=25)
    try:
        box.login(username, password)
        typ, _ = box.select(f'"{folder}"', readonly=True)  # EXAMINE: the server itself refuses writes
        if typ != "OK":
            raise NetError(f"Cannot open the folder “{folder}”")
        now_validity = (box.response("UIDVALIDITY")[1] or [b""])[0]
        now_validity = now_validity.decode() if isinstance(now_validity, bytes) else str(now_validity or "")
        seed = last_uid <= 0 or (validity and now_validity != validity)
        typ, data = box.uid("SEARCH", None, "ALL" if seed else f"UID {last_uid + 1}:*")
        uids = sorted(int(x) for x in (data[0] or b"").split()) if typ == "OK" and data else []
        if seed:
            return {"uid": max(uids, default=0), "validity": now_validity, "messages": [], "ignored": 0, "seeded": True}
        uids = [u for u in uids if u > last_uid]
        messages, ignored, top = [], 0, last_uid
        for uid in uids[: max(1, limit)]:
            top = max(top, uid)
            typ, head = box.uid("FETCH", str(uid), "(RFC822.SIZE BODY.PEEK[HEADER.FIELDS (FROM)])")
            if typ != "OK" or not head or not isinstance(head[0], tuple):
                continue
            sender = email.utils.parseaddr(email.message_from_bytes(head[0][1], policy=email.policy.default).get("From", ""))[1]
            if not sender_allowed(sender, allowed):
                ignored += 1  # not on the list: the body is never fetched
                continue
            size = re.search(rb"RFC822\.SIZE (\d+)", head[0][0])
            part = "BODY.PEEK[]<0.300000>" if size and int(size.group(1)) > 3_000_000 else "BODY.PEEK[]"
            typ, full = box.uid("FETCH", str(uid), f"({part})")
            if typ == "OK" and full and isinstance(full[0], tuple):
                messages.append({**parse_email(full[0][1]), "uid": uid})
        return {"uid": top, "validity": now_validity, "messages": messages, "ignored": ignored, "seeded": False}
    finally:
        try:
            box.logout()
        except Exception:
            pass


async def poll_email(ctx: Ctx) -> PollResult:
    cfg, st = ctx.config, dict(ctx.state)
    if not ctx.secret:
        raise NetError("No app password is set for this inbox")
    try:
        res = await asyncio.to_thread(
            _imap_read, cfg["host"], int(_num(cfg.get("port"), 993)), cfg["username"], ctx.secret, cfg.get("folder") or "INBOX",
            int(st.get("uid", 0)), str(st.get("validity", "")), cfg.get("allowed_senders", []), int(_num(cfg.get("max_per_poll"), 10)))
    except NetError:
        raise
    except Exception as e:  # imaplib.IMAP4.error, socket errors: describe without echoing server text that may hold the login
        kind = type(e).__name__
        raise NetError("The mail server refused the sign-in. Check the address and the app password."
                       if "error" in kind.lower() and "auth" in str(e).lower() else f"Could not read the inbox ({kind})") from e
    st["uid"], st["validity"] = res["uid"], res["validity"]
    st["ignored_total"] = int(st.get("ignored_total", 0)) + res["ignored"]
    st["read_total"] = int(st.get("read_total", 0)) + len(res["messages"])
    sigs = []
    for m in res["messages"]:
        spoof = m["sender_verified"] == "fail"
        who = f"{m['from_name']} <{m['from']}>" if m["from_name"] else m["from"]
        sigs.append(SignalIn(
            "email.received", f"Email from {who}: {m['subject']}"[:300], m["body"][:600], "warning" if spoof else "notice",
            {k: m[k] for k in ("from", "from_name", "to", "subject", "date", "message_id", "body", "attachments", "sender_verified")},
            "", f"uid:{res['validity']}:{m['uid']}", untrusted=True,
            occurred_at=datetime.fromisoformat(m["date"]) if m["date"] else None))
    snap = {"mailbox": cfg["username"], "folder": cfg.get("folder") or "INBOX", "allowed_senders": len(cfg.get("allowed_senders", [])),
            "read_total": st["read_total"], "ignored_total": st["ignored_total"], "last_uid": st["uid"]}
    detail = "Watching from now on; older mail is left alone." if res["seeded"] else f"{len(sigs)} new from allowed senders, {res['ignored']} ignored"
    return PollResult(sigs, st, snap, "ok", detail)


# ---------------------------------------------------------------- RSS / Atom


def _tag(el: ET.Element) -> str:
    return el.tag.split("}")[-1].lower()


def parse_feed(content: bytes) -> list[dict[str, str]]:
    root = ET.fromstring(content)
    out = []
    for el in root.iter():
        if _tag(el) not in ("item", "entry"):
            continue
        d: dict[str, str] = {}
        for c in el:
            t = _tag(c)
            if t == "link":
                d.setdefault("link", (c.get("href") or c.text or "").strip())
            elif t in ("title", "guid", "id", "description", "summary", "pubdate", "updated", "published"):
                d.setdefault({"id": "guid", "summary": "description", "pubdate": "date", "updated": "date", "published": "date"}.get(t, t),
                             (c.text or "").strip())
        d["guid"] = d.get("guid") or d.get("link") or d.get("title", "")
        if d["guid"]:
            out.append(d)
    return out


async def poll_rss(ctx: Ctx) -> PollResult:
    st = dict(ctx.state)
    r = await net.get(ctx.config["url"], allow_private=ctx.allow_private)
    if r.status >= 400:
        raise NetError(f"The feed answered HTTP {r.status}")
    try:
        items = parse_feed(r.content)
    except ET.ParseError as e:
        raise NetError("That address does not return an RSS or Atom feed") from e
    seen: list[str] = list(st.get("seen") or [])
    known = set(seen)
    sigs = []
    for it in reversed(items[:50]):  # oldest first
        gid = hashlib.sha1(it["guid"].encode()).hexdigest()[:20]
        if gid in known:
            continue
        seen.append(gid)
        if st.get("seeded"):
            text = page_text(it.get("description", ""))[1] if "<" in it.get("description", "") else it.get("description", "")
            sigs.append(SignalIn("feed.item", f"{ctx.name}: {it.get('title', '(untitled)')}"[:300], text[:600], "info",
                                 {"title": it.get("title", ""), "text": text[:4000], "date": it.get("date", ""),
                                  "topic": ctx.config.get("topic", "")}, it.get("link", "")[:1000], f"item:{gid}"))
    st["seen"], st["seeded"] = seen[-300:], True
    return PollResult(sigs, st, {"items": len(items), "latest": items[0].get("title", "")[:200] if items else ""}, "ok", f"{len(items)} entries")


# ---------------------------------------------------------------- generic JSON value


def json_pointer(data: Any, pointer: str) -> Any:
    cur = data
    for part in [p for p in pointer.strip().strip(".").split(".") if p]:
        if isinstance(cur, list):
            cur = cur[int(part)]
        elif isinstance(cur, dict):
            cur = cur[part]
        else:
            raise KeyError(part)
    return cur


def _threshold(ctx: Ctx, st: dict[str, Any], value: float, label: str, below: Any, above: Any, prefix: str,
               url: str = "") -> list[SignalIn]:
    """Signals for crossing a floor or ceiling, once on the way out and once on the way back."""
    breach = "below" if below not in (None, "") and value < float(below) else "above" if above not in (None, "") and value > float(above) else ""
    prev = st.get("breach", "")
    st["breach"] = breach
    ik = f"{prefix}:{ctx.conn_id}"
    if breach and breach != prev:
        limit = below if breach == "below" else above
        return [SignalIn(f"{prefix}.{breach}" if prefix == "metric" else f"{prefix}.low", f"{label} is {value:g} ({breach} {float(limit):g})",
                         "", "warning", {"value": value, "limit": float(limit), "label": label}, url, f"{breach}:{ctx.now:%Y%m%d%H}", ik,
                         untrusted=False)]
    if prev and not breach:
        return [SignalIn(f"{prefix}.ok", f"{label} is back in range ({value:g})", "", "info", {"value": value, "label": label}, url,
                         f"ok:{ctx.now:%Y%m%d%H}", ik, resolves=True, untrusted=False)]
    return []


async def poll_http_json(ctx: Ctx) -> PollResult:
    cfg, st = ctx.config, dict(ctx.state)
    headers = {"Accept": "application/json"}
    if ctx.secret:
        name = (cfg.get("header") or "Authorization").strip()
        headers[name] = f"Bearer {ctx.secret}" if name.lower() == "authorization" else ctx.secret
    r = await net.get(cfg["url"], headers=headers, allow_private=ctx.allow_private)
    if r.status >= 400:
        raise NetError(f"The API answered HTTP {r.status}")
    try:
        value = json_pointer(r.json(), cfg["pointer"])
    except (KeyError, IndexError, ValueError, TypeError) as e:
        raise NetError(f"“{cfg['pointer']}” is not in the answer") from e
    label = cfg.get("label") or ctx.name
    sigs: list[SignalIn] = []
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        sigs += _threshold(ctx, st, float(value), label, cfg.get("below"), cfg.get("above"), "metric", cfg["url"])
    shown = value if isinstance(value, (int, float, str, bool)) or value is None else json.dumps(value)[:300]
    if cfg.get("on_change") and "value" in st and st["value"] != shown:
        sigs.append(SignalIn("metric.changed", f"{label} changed: {str(st['value'])[:80]} → {str(shown)[:80]}", "", "notice",
                             {"label": label, "old": st["value"], "new": shown}, cfg["url"],
                             f"chg:{hashlib.sha1(str(shown).encode()).hexdigest()[:12]}:{ctx.now:%Y%m%d%H%M}", untrusted=False))
    st["value"] = shown
    return PollResult(sigs, st, {"label": label, "value": shown}, "ok", f"{label}: {str(shown)[:80]}")


# ---------------------------------------------------------------- vendors


async def poll_meshy(ctx: Ctx) -> PollResult:
    st = dict(ctx.state)
    r = await net.get("https://api.meshy.ai/openapi/v1/balance", headers={"Authorization": f"Bearer {ctx.secret}"})
    if r.status in (401, 403):
        raise NetError("Meshy rejected the API key")
    if r.status >= 400:
        raise NetError(f"Meshy answered HTTP {r.status}")
    balance = float(r.json().get("balance", 0))
    sigs = _threshold(ctx, st, balance, "Meshy credits", _num(ctx.config.get("low_credits"), 300), None, "credits")
    hist = (st.get("hist") or [])[-29:] + [[f"{ctx.now:%Y-%m-%d %H:%M}", balance]]
    st["hist"] = hist
    return PollResult(sigs, st, {"credits": balance, "floor": _num(ctx.config.get("low_credits"), 300), "history": hist[-10:]},
                      "ok", f"{balance:g} credits")


async def poll_elevenlabs(ctx: Ctx) -> PollResult:
    st = dict(ctx.state)
    r = await net.get("https://api.elevenlabs.io/v1/user/subscription", headers={"xi-api-key": ctx.secret})
    if r.status in (401, 403):
        raise NetError("ElevenLabs rejected the API key (it needs the user_read permission)")
    if r.status >= 400:
        raise NetError(f"ElevenLabs answered HTTP {r.status}")
    d = r.json()
    used, limit = float(d.get("character_count", 0)), float(d.get("character_limit", 0) or 0)
    left_pct = round(100 * (limit - used) / limit, 1) if limit else 0.0
    sigs = _threshold(ctx, st, left_pct, "ElevenLabs quota left (%)", _num(ctx.config.get("low_percent"), 15), None, "quota")
    reset = d.get("next_character_count_reset_unix")
    snap = {"tier": d.get("tier"), "characters_used": used, "characters_limit": limit, "left_percent": left_pct,
            "resets": datetime.fromtimestamp(reset, timezone.utc).strftime("%Y-%m-%d") if reset else None}
    return PollResult(sigs, st, snap, "ok", f"{left_pct:g}% of the quota left")


# ---------------------------------------------------------------- Cloudflare analytics

CF_QUERY = """query($zone: String!, $since: Date!, $until: Date!) {
  viewer { zones(filter: {zoneTag: $zone}) {
    httpRequests1dGroups(limit: 40, filter: {date_geq: $since, date_leq: $until}, orderBy: [date_ASC]) {
      dimensions { date }
      sum { requests pageViews cachedRequests bytes threats responseStatusMap { edgeResponseStatus requests } }
      uniq { uniques }
    } } } }"""


async def cloudflare_days(zone: str, token: str, days: int, today: date | None = None) -> list[dict[str, Any]]:
    today = today or datetime.now(timezone.utc).date()
    r = await net.get("https://api.cloudflare.com/client/v4/graphql", method="POST", timeout=30,
                      headers={"Authorization": f"Bearer {token}"},
                      json_body={"query": CF_QUERY, "variables": {"zone": zone, "since": str(today - timedelta(days=days)), "until": str(today)}})
    if r.status in (401, 403):
        raise NetError("Cloudflare rejected the token (it needs Zone → Analytics → Read)")
    if r.status >= 400:
        raise NetError(f"Cloudflare answered HTTP {r.status}")
    body = r.json()
    if body.get("errors"):
        raise NetError("Cloudflare: " + str(body["errors"][0].get("message", "query failed"))[:200])
    zones = ((body.get("data") or {}).get("viewer") or {}).get("zones") or []
    if not zones:
        raise NetError("Cloudflare returned no data for that zone ID")
    out = []
    for g in zones[0].get("httpRequests1dGroups", []):
        s = g["sum"]
        status = {int(x["edgeResponseStatus"]): int(x["requests"]) for x in s.get("responseStatusMap", [])}
        req = int(s.get("requests", 0))
        out.append({"date": g["dimensions"]["date"], "requests": req, "page_views": int(s.get("pageViews", 0)),
                    "visits": int((g.get("uniq") or {}).get("uniques", 0)), "threats": int(s.get("threats", 0)),
                    "cache_rate": round(int(s.get("cachedRequests", 0)) / req, 3) if req else 0.0,
                    "errors_4xx": sum(v for k, v in status.items() if 400 <= k < 500),
                    "errors_5xx": sum(v for k, v in status.items() if k >= 500),
                    "mb": round(int(s.get("bytes", 0)) / 1e6, 1)})
    return out


async def poll_cloudflare(ctx: Ctx) -> PollResult:
    st = dict(ctx.state)
    today = ctx.now.astimezone(timezone.utc).date()
    days = await cloudflare_days(ctx.config["zone_id"], ctx.secret, 30, today)
    full = [d for d in days if d["date"] < str(today)]  # today is still filling up
    sigs: list[SignalIn] = []
    if len(full) >= 4:
        last, base = full[-1], full[-8:-1]
        mean = sum(d["visits"] for d in base) / len(base)
        if mean >= 20:
            change = (last["visits"] - mean) / mean
            if change <= -0.4:
                sigs.append(SignalIn("traffic.drop", f"{ctx.name}: visits fell {abs(change):.0%} on {last['date']}",
                                     f"{last['visits']} visits against a {mean:.0f} daily average over the week before.", "warning",
                                     {"date": last["date"], "visits": last["visits"], "baseline": round(mean), "change": round(change, 3)},
                                     "", f"drop:{last['date']}", untrusted=False))
            elif change >= 1.0:
                sigs.append(SignalIn("traffic.spike", f"{ctx.name}: visits rose {change:.0%} on {last['date']}",
                                     f"{last['visits']} visits against a {mean:.0f} daily average over the week before.", "notice",
                                     {"date": last["date"], "visits": last["visits"], "baseline": round(mean), "change": round(change, 3)},
                                     "", f"spike:{last['date']}", untrusted=False))
        if last["requests"] >= 200 and last["errors_5xx"] / last["requests"] > 0.02:
            sigs.append(SignalIn("errors.spike", f"{ctx.name}: {last['errors_5xx'] / last['requests']:.1%} of requests failed on {last['date']}",
                                 f"{last['errors_5xx']} server errors out of {last['requests']} requests.", "warning",
                                 {"date": last["date"], "errors_5xx": last["errors_5xx"], "requests": last["requests"]},
                                 "", f"5xx:{last['date']}", untrusted=False))
    month = sum(d["visits"] for d in full[-30:])
    snap = {"days": days[-30:], "visits_30d": month, "page_views_30d": sum(d["page_views"] for d in full[-30:]),
            "yesterday": full[-1] if full else None}
    return PollResult(sigs, st, snap, "ok", f"{month} visits in the last {min(30, len(full))} days")


# ---------------------------------------------------------------- PageSpeed Insights


async def pagespeed(url: str, strategy: str = "mobile", key: str = "") -> dict[str, Any]:
    params: list[tuple[str, str]] = [("url", url), ("strategy", "desktop" if strategy == "desktop" else "mobile")]
    params += [("category", c) for c in ("performance", "seo", "accessibility", "best-practices")]
    if key:
        params.append(("key", key))
    r = await net.get("https://www.googleapis.com/pagespeedonline/v5/runPagespeed", params=params, timeout=110, max_bytes=8_000_000)  # type: ignore[arg-type]
    if r.status == 429:
        raise NetError("PageSpeed is rate limiting us. Add an API key to the connection.")
    if r.status >= 400:
        try:
            raise NetError("PageSpeed: " + str(r.json()["error"]["message"])[:200])
        except (KeyError, ValueError, TypeError):
            raise NetError(f"PageSpeed answered HTTP {r.status}") from None
    d = r.json()
    lh = d.get("lighthouseResult") or {}
    audits = lh.get("audits") or {}
    cats = {k: round((v.get("score") or 0) * 100) for k, v in (lh.get("categories") or {}).items()}

    def ms(name: str) -> int | None:
        v = (audits.get(name) or {}).get("numericValue")
        return int(v) if v is not None else None

    fixes = sorted(({"title": a.get("title", ""), "saves_ms": int((a.get("details") or {}).get("overallSavingsMs") or 0)}
                    for a in audits.values() if (a.get("details") or {}).get("type") == "opportunity"),
                   key=lambda x: -x["saves_ms"])
    seo_refs = [(x.get("id")) for x in ((lh.get("categories") or {}).get("seo") or {}).get("auditRefs", [])]
    field_data = {k: {"p75": v.get("percentile"), "rating": v.get("category")}
                  for k, v in ((d.get("loadingExperience") or {}).get("metrics") or {}).items()}
    cls = (audits.get("cumulative-layout-shift") or {}).get("numericValue")
    return {"url": url, "strategy": strategy, "scores": cats, "lcp_ms": ms("largest-contentful-paint"), "fcp_ms": ms("first-contentful-paint"),
            "tbt_ms": ms("total-blocking-time"), "speed_index_ms": ms("speed-index"), "cls": round(cls, 3) if cls is not None else None,
            "real_users": field_data, "real_users_verdict": (d.get("loadingExperience") or {}).get("overall_category"),
            "top_fixes": [f for f in fixes if f["saves_ms"] > 0][:6],
            "seo_failures": [audits[i].get("title", i) for i in seo_refs if i in audits and audits[i].get("score") == 0][:12]}


async def poll_pagespeed(ctx: Ctx) -> PollResult:
    st = dict(ctx.state)
    res = await pagespeed(ctx.config["url"], ctx.config.get("strategy") or "mobile", ctx.secret)
    score = res["scores"].get("performance", 0)
    floor = _num(ctx.config.get("min_score"), 70)
    sigs: list[SignalIn] = []
    ik = f"perf:{ctx.conn_id}"
    prev = st.get("score")
    low = score < floor
    if low and not st.get("low"):
        sigs.append(SignalIn("perf.low", f"{ctx.name}: performance score {score} (minimum {floor:g})",
                             "Biggest wins: " + "; ".join(f"{f['title']} (~{f['saves_ms']} ms)" for f in res["top_fixes"][:3]), "warning",
                             {"score": score, "floor": floor, "lcp_ms": res["lcp_ms"], "url": res["url"]}, res["url"], f"low:{ctx.now:%Y%m%d}", ik,
                             untrusted=False))
    elif not low and st.get("low"):
        sigs.append(SignalIn("perf.recovered", f"{ctx.name}: performance score back to {score}", "", "info", {"score": score}, res["url"],
                             f"ok:{ctx.now:%Y%m%d}", ik, resolves=True, untrusted=False))
    elif prev is not None and prev - score >= 10 and not low:
        sigs.append(SignalIn("perf.regressed", f"{ctx.name}: performance score fell from {prev} to {score}", "", "notice",
                             {"score": score, "previous": prev, "url": res["url"]}, res["url"], f"reg:{ctx.now:%Y%m%d}", untrusted=False))
    st["score"], st["low"] = score, low
    return PollResult(sigs, st, res, "ok", f"performance {score}, LCP {res['lcp_ms']} ms")


# ---------------------------------------------------------------- Google Search Console


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


async def google_token(service_account_json: str, scope: str) -> str:
    """Access token for a service account (JWT bearer grant). The scope is always a read-only one."""
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import padding

    try:
        sa = json.loads(service_account_json)
        key = serialization.load_pem_private_key(sa["private_key"].encode(), password=None)
        # Always Google's own token address. The key file's token_uri is ignored: a doctored file could
        # otherwise make the office send a signed request to any address.
        claims = {"iss": sa["client_email"], "scope": scope, "aud": net.GOOGLE_TOKEN_URL,
                  "iat": int(time.time()), "exp": int(time.time()) + 600}
    except (ValueError, KeyError, TypeError) as e:
        raise NetError("That is not a service account key file (JSON with client_email and private_key)") from e
    signing = _b64url(json.dumps({"alg": "RS256", "typ": "JWT"}).encode()) + "." + _b64url(json.dumps(claims).encode())
    signature = key.sign(signing.encode(), padding.PKCS1v15(), hashes.SHA256())  # type: ignore[call-arg, union-attr]
    async with net.client(20) as c:
        r = await c.post(net.GOOGLE_TOKEN_URL, data={"grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
                                              "assertion": signing + "." + _b64url(signature)})
    if r.status_code >= 400:
        raise NetError("Google did not accept the service account key")
    return r.json()["access_token"]


async def search_console(site_url: str, service_account_json: str, days: int = 28, today: date | None = None) -> dict[str, Any]:
    token = await google_token(service_account_json, "https://www.googleapis.com/auth/webmasters.readonly")
    end = (today or datetime.now(timezone.utc).date()) - timedelta(days=3)  # Search Console data lags about two days
    start, prev_end = end - timedelta(days=days - 1), end - timedelta(days=days)
    prev_start = prev_end - timedelta(days=days - 1)
    api = f"https://www.googleapis.com/webmasters/v3/sites/{quote(site_url, safe='')}/searchAnalytics/query"

    async def q(a: date, b: date, dims: list[str], limit: int) -> list[dict[str, Any]]:
        r = await net.get(api, method="POST", headers={"Authorization": f"Bearer {token}"}, timeout=40,
                          json_body={"startDate": str(a), "endDate": str(b), "dimensions": dims, "rowLimit": limit})
        if r.status in (401, 403):
            raise NetError("Search Console refused: add the service account's email to the property as a user")
        if r.status >= 400:
            raise NetError(f"Search Console answered HTTP {r.status}")
        return r.json().get("rows", [])

    def row(r: dict[str, Any]) -> dict[str, Any]:
        return {"clicks": int(r.get("clicks", 0)), "impressions": int(r.get("impressions", 0)),
                "ctr": round(r.get("ctr", 0), 4), "position": round(r.get("position", 0), 1)}

    now_rows, prev_rows = await q(start, end, [], 1), await q(prev_start, prev_end, [], 1)
    queries, pages = await q(start, end, ["query"], 100), await q(start, end, ["page"], 50)
    zero = {"clicks": 0, "impressions": 0, "ctr": 0.0, "position": 0.0}
    return {"site": site_url, "period": f"{start} to {end}", "now": row(now_rows[0]) if now_rows else zero,
            "previous": row(prev_rows[0]) if prev_rows else zero,
            "queries": [{"query": r["keys"][0], **row(r)} for r in queries],
            "pages": [{"page": r["keys"][0], **row(r)} for r in pages]}


async def poll_search_console(ctx: Ctx) -> PollResult:
    st = dict(ctx.state)
    res = await search_console(ctx.config["site_url"], ctx.secret, 28, ctx.now.astimezone(timezone.utc).date())
    now, prev = res["now"]["clicks"], res["previous"]["clicks"]
    sigs = []
    if prev >= 50 and (now - prev) / prev <= -0.25:
        sigs.append(SignalIn("search.clicks.drop", f"{ctx.name}: search clicks fell {abs((now - prev) / prev):.0%}",
                             f"{now} clicks in {res['period']} against {prev} in the four weeks before.", "warning",
                             {"clicks": now, "previous": prev}, "", f"drop:{res['period']}", untrusted=False))
    return PollResult(sigs, st, res, "ok", f"{now} clicks, average position {res['now']['position']}")


# ---------------------------------------------------------------- code folder on this server


def code_root(path: str, roots: list[Path]) -> Path:
    """The folder of a local-code connection, if it is inside an allowed root."""
    p = Path(path).expanduser().resolve()
    for root in roots:
        r = Path(root).expanduser().resolve()
        if p == r or r in p.parents:
            if not p.is_dir():
                raise NetError(f"{p} is not a folder on this server")
            return p
    raise NetError("That folder is not inside WORKFORCE_CODE_ROOTS, so the office may not read it")


async def git(root: Path, *args: str, timeout: float = 15) -> str:
    """Run a read-only git command in a repository."""
    if args[0] not in ("rev-parse", "log", "show", "diff", "ls-files", "status", "blame", "grep"):
        raise NetError("Only read-only git commands are allowed")
    proc = await asyncio.create_subprocess_exec(
        "git", "--no-pager", "-c", "core.hooksPath=/dev/null", "-C", str(root), *args,
        stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE,
        env={"GIT_OPTIONAL_LOCKS": "0", "GIT_TERMINAL_PROMPT": "0", "PATH": "/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin", "LC_ALL": "C"})
    try:
        out, err = await asyncio.wait_for(proc.communicate(), timeout)
    except asyncio.TimeoutError as e:
        proc.kill()
        raise NetError("git took too long") from e
    if proc.returncode != 0:
        raise NetError("git: " + err.decode(errors="replace").strip()[:200])
    return out.decode(errors="replace")


async def poll_local_code(ctx: Ctx) -> PollResult:
    st = dict(ctx.state)
    root = code_root(ctx.config["path"], ctx.code_roots)
    if not (root / ".git").exists():
        return PollResult([], st, {"path": str(root), "git": False}, "ok", "Folder found (not a git repository)")
    head = (await git(root, "rev-parse", "HEAD")).strip()
    sigs = []
    last = st.get("head")
    if last and last != head and re.fullmatch(r"[0-9a-f]{40}", last):
        try:
            log = await git(root, "log", "--pretty=%h%x09%an%x09%s", "-n", "20", f"{last}..{head}")
        except NetError:
            log = await git(root, "log", "--pretty=%h%x09%an%x09%s", "-n", "5")
        commits = [dict(zip(("sha", "author", "message"), line.split("\t", 2))) for line in log.splitlines() if line]
        sigs.append(SignalIn("repo.commit", f"{ctx.name}: {len(commits)} new commit(s)",
                             "\n".join(f"{c['sha']} {c.get('message', '')}" for c in commits), "info",
                             {"commits": commits, "head": head[:12]}, "", f"head:{head[:12]}", untrusted=False))
    st["head"] = head
    branch = (await git(root, "rev-parse", "--abbrev-ref", "HEAD")).strip()
    return PollResult(sigs, st, {"path": str(root), "git": True, "head": head[:12], "branch": branch}, "ok", f"{branch} at {head[:7]}")


# ---------------------------------------------------------------- game


async def poll_game(ctx: Ctx) -> PollResult:
    cfg, st = ctx.config, dict(ctx.state)
    sigs: list[SignalIn] = []
    problem, ms = "", None
    try:
        r = await net.get(cfg["play_url"], allow_private=ctx.allow_private, timeout=20)
        ms = r.ms
        if r.status >= 400:
            problem = f"answered HTTP {r.status}"
    except NetError as e:
        problem = str(e)
    ik = f"game:{ctx.conn_id}"
    change = _flap(st, ok=not problem)
    if change == "down":
        sigs.append(SignalIn("game.unreachable", f"{cfg['title']}: the build does not load ({problem})",
                             f"{cfg['play_url']} {problem}. Players and playtests cannot start the game.", "critical",
                             {"game": cfg["title"], "url": cfg["play_url"], "problem": problem}, cfg["play_url"],
                             f"down:{ctx.now:%Y%m%d%H%M}", ik, untrusted=False))
    elif change == "up":
        sigs.append(SignalIn("game.recovered", f"{cfg['title']}: the build loads again", "", "notice", {"game": cfg["title"]},
                             cfg["play_url"], f"up:{ctx.now:%Y%m%d%H%M}", ik, resolves=True, untrusted=False))
    cron = (cfg.get("smoke_cron") or "").strip()
    if cron and croniter.is_valid(cron):
        last = datetime.fromtimestamp(st["smoke_at"], timezone.utc) if st.get("smoke_at") else None
        if last is None:
            st["smoke_at"] = ctx.now.timestamp()  # start counting from now; do not back-fire
        elif croniter(cron, last).get_next(datetime) <= ctx.now and not problem:
            st["smoke_at"] = ctx.now.timestamp()
            sigs.append(SignalIn("game.smoke.due", f"{cfg['title']}: routine smoke playtest", "Scheduled check that the build still plays.",
                                 "info", {"game": cfg["title"], "url": cfg["play_url"]}, cfg["play_url"], f"smoke:{ctx.now:%Y%m%d%H%M}",
                                 untrusted=False))
    snap = {"title": cfg["title"], "play_url": cfg["play_url"], "engine": cfg.get("engine", ""), "loads": not problem,
            "problem": problem, "ms": ms, "repo": cfg.get("repo", ""), "code": cfg.get("code", "")}
    return PollResult(sigs, st, snap, "degraded" if problem else "ok", problem or f"Loads in {ms} ms")


POLLERS: dict[str, Poller] = {
    "website": poll_website, "github": poll_github, "email": poll_email, "rss": poll_rss, "http_json": poll_http_json,
    "meshy": poll_meshy, "elevenlabs": poll_elevenlabs, "cloudflare": poll_cloudflare, "pagespeed": poll_pagespeed,
    "search_console": poll_search_console, "local_code": poll_local_code, "game": poll_game,
}
