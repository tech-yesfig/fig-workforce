"""Outbound HTTP for connectors: read-only verbs, public addresses only, bounded size and time."""

from __future__ import annotations

import asyncio
import ipaddress
import re
import socket
import time
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import urljoin, urlparse

import httpx

USER_AGENT = "YesFig-Workforce/0.1 (internal monitor)"
MAX_BYTES = 3_000_000

# Tests replace this with an httpx.MockTransport so no connector test touches the network.
transport: httpx.AsyncBaseTransport | None = None


class NetError(RuntimeError):
    """A network problem described in plain words (safe to show; carries no credentials)."""


async def assert_public(host: str, allow_private: bool = False) -> None:
    if allow_private:
        return
    try:
        infos = await asyncio.get_running_loop().getaddrinfo(host, None, type=socket.SOCK_STREAM)
    except socket.gaierror as e:
        raise NetError(f"Cannot find the address {host}") from e
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_multicast or ip.is_reserved or ip.is_unspecified:
            raise NetError(f"{host} is an internal address. Only public addresses can be watched "
                           "(set WORKFORCE_ALLOW_PRIVATE_TARGETS=true to allow internal ones).")


@dataclass
class Fetched:
    status: int
    url: str  # final URL after redirects
    headers: httpx.Headers
    content: bytes
    ms: int
    chain: list[tuple[int, str]] = field(default_factory=list)  # (status, url) of each redirect hop

    @property
    def text(self) -> str:
        ctype = self.headers.get("content-type", "")
        enc = "utf-8"
        if "charset=" in ctype:
            enc = ctype.split("charset=")[-1].split(";")[0].strip() or "utf-8"
        try:
            return self.content.decode(enc, errors="replace")
        except LookupError:
            return self.content.decode("utf-8", errors="replace")

    def json(self):
        import json

        try:
            return json.loads(self.content)
        except ValueError as e:  # an error page, a login wall, a proxy: say so instead of crashing the check
            raise NetError(f"Expected data but got something else (HTTP {self.status})") from e


# The only places a connector may POST to. Each one is a query: it returns numbers and changes nothing.
# Adding a line here is a security decision; a POST anywhere else is refused before it leaves.
QUERY_ENDPOINTS: tuple[tuple[str, str], ...] = (
    ("api.cloudflare.com", r"/client/v4/graphql"),  # analytics queries (the token is Analytics: Read)
    ("www.googleapis.com", r"/webmasters/v3/sites/[^/]+/searchAnalytics/query"),  # Search Console numbers
)
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"  # exchanges a service-account key for a read-only token


def _is_query_endpoint(url: str) -> bool:
    parsed = urlparse(url)
    return parsed.scheme == "https" and any(parsed.hostname == host and re.fullmatch(path, parsed.path) for host, path in QUERY_ENDPOINTS)


def client(timeout: float = 20, headers: dict[str, str] | None = None) -> httpx.AsyncClient:
    return httpx.AsyncClient(timeout=timeout, follow_redirects=False, transport=transport,
                             headers={"User-Agent": USER_AGENT, **(headers or {})})


async def get(url: str, *, headers: dict[str, str] | None = None, params: Any = None,
              allow_private: bool = False, timeout: float = 20, max_redirects: int = 5,
              method: str = "GET", json_body: dict | None = None, max_bytes: int = MAX_BYTES) -> Fetched:
    """One read request. `method` may be GET or HEAD; POST is allowed only for read-only query
    APIs (GraphQL analytics, Search Console queries) and is never used to change anything."""
    if method not in ("GET", "HEAD", "POST"):
        raise NetError("Connectors are read-only")
    if method == "POST" and not _is_query_endpoint(url):
        raise NetError("Connectors are read-only: this address is not a known query-only endpoint")
    chain: list[tuple[int, str]] = []
    started = time.monotonic()
    async with client(timeout, headers) as c:
        for _ in range(max_redirects + 1):
            parsed = urlparse(url)
            if parsed.scheme not in ("http", "https") or not parsed.hostname:
                raise NetError("Only http(s) addresses can be watched")
            await assert_public(parsed.hostname, allow_private)  # re-checked on every hop (SSRF guard)
            try:
                async with c.stream(method, url, params=params, json=json_body) as resp:
                    if resp.is_redirect and resp.headers.get("location") and method != "POST":
                        chain.append((resp.status_code, url))
                        url, params = urljoin(url, resp.headers["location"]), None
                        continue
                    body = bytearray()
                    async for chunk in resp.aiter_bytes():
                        body.extend(chunk)
                        if len(body) >= max_bytes:
                            break
                    return Fetched(resp.status_code, url, resp.headers, bytes(body[:max_bytes]),
                                   int((time.monotonic() - started) * 1000), chain)
            except httpx.TimeoutException as e:
                raise NetError(f"No answer within {int(timeout)} seconds") from e
            except httpx.HTTPError as e:
                raise NetError(f"Could not connect: {type(e).__name__}") from e
    raise NetError("Too many redirects")
