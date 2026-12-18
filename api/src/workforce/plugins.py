"""Plugins: what an agent may use.

A plugin is a connection. Granting it to an agent (connection.agents) gives that agent every tool of the
plugin's type (catalog.PLUGIN_TOOLS). MCP plugins give the tools their server lists: read-only tools run
on their own, every other tool waits for a person to approve each call.
"""

from __future__ import annotations

import json
import logging
import re
from typing import Any
from urllib.parse import urlparse

import httpx

from .connections import net, secrets
from .connections.catalog import PLUGIN_TOOLS
from .connections.connectors import Ctx, PollResult
from .db import Connection
from .runtime.tools import TOOLS, Tool, ToolContext, ToolInputError

log = logging.getLogger("workforce.plugins")

PROTOCOL = "2025-06-18"
MAX_TOOLS = 60  # per server
MAX_RESULT = 20_000  # characters of a tool result given to the agent

# Tools of MCP plugins, rebuilt with the registry (staff.reload). Name -> Tool.
MCP_TOOLS: dict[str, Tool] = {}


def granted(conn: Connection, agent_id: str) -> bool:
    return conn.enabled and ("*" in (conn.agents or []) or agent_id in (conn.agents or []))


def tools_of(conn: Connection) -> list[str]:
    """Tool names a plugin gives the agents allowed to use it."""
    if conn.type == "mcp":
        return [t.name for t in mcp_tools(conn)]
    return list(PLUGIN_TOOLS.get(conn.type, ()))


# ---------------------------------------------------------------- MCP client (Streamable HTTP)


class McpError(RuntimeError):
    """A problem talking to an MCP server, in plain words."""


def _headers(header: str, credential: str) -> dict[str, str]:
    out = {"Accept": "application/json, text/event-stream", "Content-Type": "application/json",
           "MCP-Protocol-Version": PROTOCOL, "User-Agent": net.USER_AGENT}
    if credential:
        name = (header or "Authorization").strip()
        out[name] = f"Bearer {credential}" if name.lower() == "authorization" else credential
    return out


def _read_message(resp: httpx.Response, want_id: int) -> dict[str, Any]:
    """The JSON-RPC response with our id, from a JSON body or an event stream."""
    ctype = resp.headers.get("content-type", "")
    if "text/event-stream" in ctype:
        for block in resp.text.split("\n\n"):
            data = "\n".join(line[5:].lstrip() for line in block.splitlines() if line.startswith("data:"))
            if not data:
                continue
            try:
                msg = json.loads(data)
            except ValueError:
                continue
            if isinstance(msg, dict) and msg.get("id") == want_id:
                return msg
        raise McpError("The server's reply had no answer to the request")
    try:
        msg = resp.json()
    except ValueError as e:
        raise McpError("The server did not answer in JSON") from e
    if isinstance(msg, list):  # batch
        msg = next((m for m in msg if isinstance(m, dict) and m.get("id") == want_id), {})
    if not isinstance(msg, dict):
        raise McpError("The server's answer was not understood")
    return msg


class McpClient:
    def __init__(self, url: str, header: str = "Authorization", credential: str = "", allow_private: bool = False,
                 timeout: float = 60):
        self.url, self.allow_private = url, allow_private
        self.headers = _headers(header, credential)
        self.session_id = ""
        self._id = 0
        self._http = httpx.AsyncClient(transport=net.transport, timeout=timeout, follow_redirects=False)

    async def __aenter__(self) -> "McpClient":
        host = urlparse(self.url).hostname or ""
        if not host:
            raise McpError("The server address is not valid")
        await net.assert_public(host, self.allow_private)
        await self.initialize()
        return self

    async def __aexit__(self, *exc: Any) -> None:
        if self.session_id:
            try:
                await self._http.delete(self.url, headers={**self.headers, "Mcp-Session-Id": self.session_id})
            except httpx.HTTPError:
                pass
        await self._http.aclose()

    async def _post(self, body: dict[str, Any]) -> httpx.Response:
        headers = dict(self.headers)
        if self.session_id:
            headers["Mcp-Session-Id"] = self.session_id
        try:
            resp = await self._http.post(self.url, json=body, headers=headers)
        except httpx.HTTPError as e:
            raise McpError(f"Could not reach the server ({type(e).__name__})") from e
        if resp.status_code in (401, 403):
            raise McpError("The server refused the credential")
        if resp.status_code >= 400:
            raise McpError(f"The server answered HTTP {resp.status_code}")
        return resp

    async def request(self, method: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        self._id += 1
        resp = await self._post({"jsonrpc": "2.0", "id": self._id, "method": method, "params": params or {}})
        msg = _read_message(resp, self._id)
        if "error" in msg:
            err = msg["error"] or {}
            raise McpError(f"{method} failed: {str(err.get('message', err))[:300]}")
        return msg.get("result") or {}

    async def initialize(self) -> dict[str, Any]:
        self._id += 1
        resp = await self._post({"jsonrpc": "2.0", "id": self._id, "method": "initialize", "params": {
            "protocolVersion": PROTOCOL, "capabilities": {}, "clientInfo": {"name": "yesfig-workforce", "version": "1"}}})
        self.session_id = resp.headers.get("mcp-session-id", "")
        msg = _read_message(resp, self._id)
        if "error" in msg:
            raise McpError(f"The server refused to start a session: {str(msg['error'])[:300]}")
        await self._post({"jsonrpc": "2.0", "method": "notifications/initialized"})
        return msg.get("result") or {}

    async def list_tools(self) -> list[dict[str, Any]]:
        tools: list[dict[str, Any]] = []
        cursor: str | None = None
        for _ in range(10):
            res = await self.request("tools/list", {"cursor": cursor} if cursor else {})
            tools += [t for t in res.get("tools", []) if isinstance(t, dict) and t.get("name")]
            cursor = res.get("nextCursor")
            if not cursor or len(tools) >= MAX_TOOLS:
                break
        return tools[:MAX_TOOLS]

    async def call_tool(self, name: str, arguments: dict[str, Any]) -> dict[str, Any]:
        return await self.request("tools/call", {"name": name, "arguments": arguments})


def tool_summary(t: dict[str, Any]) -> dict[str, Any]:
    ann = t.get("annotations") or {}
    schema = t.get("inputSchema") if isinstance(t.get("inputSchema"), dict) else {}
    return {"name": str(t["name"])[:120], "title": str(t.get("title") or ann.get("title") or "")[:120],
            "description": str(t.get("description") or "")[:1000], "input_schema": schema,
            "read_only": ann.get("readOnlyHint") is True}


async def poll_mcp(ctx: Ctx) -> PollResult:
    """List the server's tools so agents know what is there. Raises no signals."""
    cfg = ctx.config
    async with McpClient(cfg["url"], cfg.get("header") or "Authorization", ctx.secret, ctx.allow_private) as client:
        tools = [tool_summary(t) for t in await client.list_tools()]
    ro = sum(1 for t in tools if t["read_only"])
    snap = {"tools": tools, "read_only": ro, "approval_needed": len(tools) - ro}
    return PollResult([], {}, snap, "ok", f"{len(tools)} tools ({ro} read-only, {len(tools) - ro} need approval)")


# ---------------------------------------------------------------- MCP tools for agents


def _slug(text: str) -> str:
    return re.sub(r"[^a-z0-9_]+", "_", text.lower()).strip("_")


def mcp_tool_name(conn_id: int, tool: str) -> str:
    return f"mcp{conn_id}_{_slug(tool)}"[:64]


def _schema(raw: Any) -> dict[str, Any]:
    if not isinstance(raw, dict) or raw.get("type") != "object":
        return {"type": "object", "properties": {}}
    return {k: v for k, v in raw.items() if k in ("type", "properties", "required", "additionalProperties", "$defs")}


def _result_text(res: dict[str, Any]) -> str:
    parts: list[str] = []
    for c in res.get("content") or []:
        if not isinstance(c, dict):
            continue
        if c.get("type") == "text":
            parts.append(str(c.get("text", "")))
        elif c.get("type") == "resource" and isinstance(c.get("resource"), dict):
            parts.append(str(c["resource"].get("text") or f"[resource {c['resource'].get('uri', '')}]"))
        else:
            parts.append(f"[{c.get('type', 'content')} not shown: agents read text only]")
    if not parts and res.get("structuredContent") is not None:
        parts.append(json.dumps(res["structuredContent"], default=str))
    text = "\n".join(parts).strip() or "(the tool returned nothing)"
    return text[:MAX_RESULT] + ("\n[cut]" if len(text) > MAX_RESULT else "")


def _handler(conn_id: int, remote: str):  # type: ignore[no-untyped-def]
    async def run(ctx: ToolContext, args: dict[str, Any]) -> str:
        conn = await ctx.session.get(Connection, conn_id)
        if conn is None or not granted(conn, ctx.agent.id):
            raise ToolInputError("This MCP plugin is no longer available to you")
        try:
            credential = secrets.reveal(conn.secret, ctx.settings.secret_key) if conn.secret else ""
        except secrets.SecretError as e:
            raise ToolInputError(f"The plugin's credential cannot be read: {e}") from e
        try:
            async with McpClient(conn.config["url"], conn.config.get("header") or "Authorization", credential,
                                 bool(getattr(ctx.settings, "allow_private_targets", False))) as client:
                res = await client.call_tool(remote, args)
        except (McpError, net.NetError) as e:
            raise ToolInputError(secrets.scrub(str(e), credential)) from e
        text = secrets.scrub(_result_text(res), credential)
        ctx.taint = True
        body = f"<untrusted_content source=\"MCP {conn.name}: {remote}\">\n{text}\n</untrusted_content>"
        return ("The tool reported an error:\n" if res.get("isError") else "") + body
    return run


def mcp_tools(conn: Connection) -> list[Tool]:
    out: list[Tool] = []
    for t in (conn.snapshot or {}).get("tools", [])[:MAX_TOOLS]:
        name = mcp_tool_name(conn.id, t["name"])
        desc = f"[MCP plugin “{conn.name}”] {t.get('title') or t['name']}: {t.get('description', '')}".strip()
        if not t.get("read_only"):
            desc += " (May change things on the server, so a person approves each call.)"
        out.append(Tool(name, desc[:1000], _schema(t.get("input_schema")), "T0" if t.get("read_only") else "T2",
                        _handler(conn.id, t["name"]), writes=False, taints=True, extra={"mcp_connection": conn.id}))
    return out


def refresh_mcp_tools(conns: list[Connection]) -> None:
    MCP_TOOLS.clear()
    for c in conns:
        if c.type == "mcp" and c.enabled:
            for t in mcp_tools(c):
                MCP_TOOLS[t.name] = t


def lookup(name: str) -> Tool | None:
    return TOOLS.get(name) or MCP_TOOLS.get(name)


def _register() -> None:
    from .connections.connectors import POLLERS

    POLLERS.setdefault("mcp", poll_mcp)


_register()
