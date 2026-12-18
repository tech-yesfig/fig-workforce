// Renderer-neutral state. The 2D Phaser office and the DOM panels both subscribe to it; a 3D
// renderer (e.g. Three.js / React Three Fiber) can subscribe to the same changes later.

import { api, connectEvents } from "./api";
import type { Agent, Approval, ChatMsg, Connection, Draft, Incident, Office, Readiness, Report, Signal, Ticket, User, WsEvent } from "./types";

export type Change =
  | { kind: "office" }
  | { kind: "agent"; id: string }
  | { kind: "tickets" }
  | { kind: "approvals" }
  | { kind: "reports" }
  | { kind: "chat"; agentId: string }
  | { kind: "said"; agentId: string; text: string }
  | { kind: "delegation"; from: string; to: string; ticketId: number }
  | { kind: "feed" }
  | { kind: "selected" }
  | { kind: "connection" }
  | { kind: "comment"; ticketId: number }
  | { kind: "me" }
  | { kind: "usage" }
  | { kind: "notify"; agentId: string; text: string; tone: NotifyTone }
  | { kind: "layout" }
  | { kind: "signals" }
  | { kind: "connections" }
  | { kind: "drafts" }
  | { kind: "readiness" }
  | { kind: "user" }
  | { kind: "alert"; severity: string; title: string; resolved: boolean }
  /** Hiring model: the roster, plugin access, org board or someone's instructions changed. */
  | { kind: "staff"; agentId?: string; trainingId?: number };

/** Moments a person should notice: a chime plays and the agent shows a speech bubble. */
export type NotifyTone = "attention" | "question" | "done";

export interface FeedItem {
  ts: string;
  agentId?: string;
  text: string;
  level: "info" | "warn" | "error" | "good";
}

type Listener = (c: Change) => void;

class Store {
  office: Office | null = null;
  agents = new Map<string, Agent>();
  tickets = new Map<number, Ticket>();
  approvals = new Map<number, Approval>();
  reports: Report[] = [];
  chats = new Map<string, ChatMsg[]>();
  feed: FeedItem[] = [];
  selected: string | null = null;
  /** Name this person files requests under (kept on this device). */
  me: string = localStorage.getItem("workforce.me") ?? "";
  connected = false;
  /** Who is signed in (null when the office runs without sign-in). */
  user: User | null = null;
  signals: Signal[] = [];
  incidents = new Map<number, Incident>();
  connections = new Map<number, Connection>();
  drafts = new Map<number, Draft>();
  readiness = new Map<string, Readiness>();
  forceModel = "";
  killSwitch = false;
  /** True when the office hires its staff (agents live in the database, not YAML files). */
  get hiring(): boolean {
    return [...this.agents.values()].some((a) => a.role === "officer");
  }
  private staffTimer: number | undefined;
  private listeners = new Set<Listener>();
  private disconnect: (() => void) | null = null;

  on(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  emit(c: Change): void {
    for (const l of this.listeners) {
      try {
        l(c);
      } catch (err) {
        console.error(err);
      }
    }
  }

  name(id: string): string {
    if (id.startsWith("human:")) return id.slice(6).replace(/_/g, " ");
    return this.agents.get(id)?.name ?? id;
  }

  get spend24h(): number {
    let total = 0;
    for (const a of this.agents.values()) total += a.spent_24h_usd;
    return total;
  }

  get pendingApprovals(): Approval[] {
    return [...this.approvals.values()].filter((a) => a.status === "pending").sort((a, b) => a.id - b.id);
  }

  get pendingDrafts(): Draft[] {
    return [...this.drafts.values()].filter((d) => d.status === "pending").sort((a, b) => a.id - b.id);
  }

  /** Everything waiting for a person's yes or no. */
  get waiting(): number {
    return this.pendingApprovals.length + this.pendingDrafts.length;
  }

  get openIncidents(): Incident[] {
    const rank = { critical: 0, warning: 1, notice: 2, info: 3 } as Record<string, number>;
    return [...this.incidents.values()].filter((i) => i.status === "open").sort((a, b) => (rank[a.severity] ?? 9) - (rank[b.severity] ?? 9) || b.id - a.id);
  }

  async loadAll(): Promise<void> {
    const [office, tickets, approvals, decided, reports, health, me, signals, incidents, connections, drafts, readiness] = await Promise.all([
      api.office(),
      api.tickets(),
      api.approvals("pending"),
      api.approvals("approved,rejected"),
      api.reports(),
      api.health(),
      api.me(),
      api.signals(),
      api.incidents(),
      api.connections(),
      api.drafts(),
      api.readiness(),
    ]);
    this.user = me.user;
    const label = me.user ? me.user.name || me.user.email : "";
    if (label && this.me !== label) this.setMe(label); // signed in: the session says who you are, not an old saved name
    this.signals = signals;
    this.incidents = new Map(incidents.map((i) => [i.id, i]));
    this.connections = new Map(connections.map((c) => [c.id, c]));
    this.drafts = new Map(drafts.map((d) => [d.id, d]));
    this.readiness = new Map(readiness.map((r) => [r.agent_id, r]));
    this.office = office;
    this.agents = new Map(office.agents.map((a) => [a.id, a]));
    this.tickets = new Map(tickets.map((t) => [t.id, t]));
    this.approvals = new Map([...approvals, ...decided.slice(0, 50)].map((a) => [a.id, a]));
    this.reports = reports;
    this.forceModel = health.force_model;
    this.killSwitch = health.kill_switch;
    this.emit({ kind: "office" });
    this.emit({ kind: "tickets" });
    this.emit({ kind: "approvals" });
    this.emit({ kind: "reports" });
    this.emit({ kind: "user" });
    this.emit({ kind: "signals" });
    this.emit({ kind: "connections" });
    this.emit({ kind: "drafts" });
    this.emit({ kind: "readiness" });
  }

  private readinessTimer: number | undefined;

  /** What each agent can do depends on what is connected: re-ask shortly after connections change. */
  refreshReadiness(): void {
    window.clearTimeout(this.readinessTimer);
    this.readinessTimer = window.setTimeout(() => {
      void api
        .readiness()
        .then((r) => {
          this.readiness = new Map(r.map((x) => [x.agent_id, x]));
          this.emit({ kind: "readiness" });
        })
        .catch(() => undefined);
    }, 600);
  }

  /** Stop the live stream (used when signing out). */
  stop(): void {
    this.disconnect?.();
    this.disconnect = null;
  }

  /** The roster changed: rebuild the office only when someone joined, left or changed name or fruit. */
  reloadStaff(): void {
    window.clearTimeout(this.staffTimer);
    this.staffTimer = window.setTimeout(() => {
      void api
        .office()
        .then((office) => {
          const sig = (o: Office) => o.agents.map((a) => `${a.id}:${a.name}:${a.appearance.fruit ?? ""}:${a.department}`).sort().join("|");
          const rebuilt = !this.office || sig(this.office) !== sig(office);
          this.office = office;
          this.agents = new Map(office.agents.map((a) => [a.id, a]));
          if (rebuilt) this.emit({ kind: "office" });
          else for (const a of office.agents) this.emit({ kind: "agent", id: a.id });
          this.emit({ kind: "staff" });
        })
        .catch(() => undefined);
    }, 250);
  }

  /** Refresh agent numbers (spend, state) without rebuilding the office. */
  async refreshAgents(): Promise<void> {
    const office = await api.office();
    for (const a of office.agents) {
      this.agents.set(a.id, a);
      this.emit({ kind: "agent", id: a.id });
    }
    this.emit({ kind: "usage" });
  }

  connect(): void {
    this.disconnect?.();
    this.disconnect = connectEvents(
      (e) => this.handle(e),
      (ok) => {
        this.connected = ok;
        this.emit({ kind: "connection" });
        if (ok) void this.loadAll().catch(() => undefined); // catch up on anything missed
      },
    );
  }

  setMe(name: string): void {
    this.me = name.trim().slice(0, 48);
    localStorage.setItem("workforce.me", this.me);
    this.emit({ kind: "me" });
  }

  isMine(t: Ticket): boolean {
    return !!this.me && t.created_by.toLowerCase() === `human:${this.me}`.toLowerCase();
  }

  /** Open tickets per assignee, for the team view and load balancing at a glance. */
  openCount(agentId: string): number {
    let n = 0;
    for (const t of this.tickets.values())
      if (t.assignee === agentId && !["done", "cancelled"].includes(t.status)) n++;
    return n;
  }

  select(id: string | null): void {
    this.selected = id;
    this.emit({ kind: "selected" });
  }

  async loadChat(agentId: string): Promise<void> {
    this.chats.set(agentId, await api.chat(agentId));
    this.emit({ kind: "chat", agentId });
  }

  private log(text: string, level: FeedItem["level"] = "info", agentId?: string, ts = new Date().toISOString()): void {
    this.feed.unshift({ ts, text, level, agentId });
    if (this.feed.length > 300) this.feed.length = 300;
    this.emit({ kind: "feed" });
  }

  handle(e: WsEvent): void {
    const s = (k: string) => (typeof e[k] === "string" ? (e[k] as string) : "");
    const n = (k: string) => (typeof e[k] === "number" ? (e[k] as number) : 0);
    switch (e.type) {
      case "agent.activity": {
        const a = this.agents.get(s("agent_id"));
        if (!a) return;
        a.activity = s("activity");
        a.activity_detail = s("detail");
        if (typeof e.ticket_id === "number") a.current_ticket_id = e.ticket_id;
        if (a.activity === "tool") this.log(`${a.name} is using ${a.activity_detail}`, "info", a.id, e.ts);
        if (a.activity === "error") this.log(`${a.name}: ${a.activity_detail || "error"}`, "error", a.id, e.ts);
        if (a.activity === "blocked") {
          this.log(`${a.name} is blocked: ${a.activity_detail}`, "warn", a.id, e.ts);
          this.emit({ kind: "notify", agentId: a.id, text: "I'm stuck, can someone help?", tone: "attention" });
        }
        if (s("detail") === "paused") a.enabled = false;
        this.emit({ kind: "agent", id: a.id });
        break;
      }
      case "agent.said": {
        const id = s("agent_id");
        this.emit({ kind: "said", agentId: id, text: s("text") });
        this.log(`${this.name(id)}: “${s("text")}”`, "info", id, e.ts);
        break;
      }
      case "delegation": {
        const from = s("from_agent");
        const to = s("to");
        this.emit({ kind: "delegation", from, to, ticketId: n("ticket_id") });
        this.log(`${this.name(from)} handed ticket #${n("ticket_id")} to ${this.name(to)}`, "good", from, e.ts);
        break;
      }
      case "ticket.created":
      case "ticket.updated": {
        const t = e.ticket as Ticket;
        const before = this.tickets.get(t.id);
        this.tickets.set(t.id, t);
        this.emit({ kind: "tickets" });
        if (e.type === "ticket.created")
          this.log(t.status === "triage" ? `${this.name(t.created_by)} filed #${t.id}: ${t.title}` : `New ticket #${t.id} for ${this.name(t.assignee)}: ${t.title}`, "info", undefined, e.ts);
        else if (before?.status !== t.status && t.status === "done") {
          this.log(`${this.name(t.assignee)} finished #${t.id}: ${t.title}`, "good", t.assignee, e.ts);
          this.emit({ kind: "notify", agentId: t.assignee, text: `Done! #${t.id} ${t.title}`, tone: "done" });
        }
        break;
      }
      case "ticket.comment": {
        const id = n("ticket_id");
        this.emit({ kind: "comment", ticketId: id });
        if (s("kind") === "question") {
          this.log(`${this.name(s("author"))} asked about #${id}: “${s("text")}”`, "warn", s("author"), e.ts);
          this.emit({ kind: "notify", agentId: s("author"), text: `Question on #${id}: ${s("text")}`, tone: "question" });
        }
        if (s("kind") === "routing") this.log(`#${id}: ${s("text")}`, "good", s("author"), e.ts);
        break;
      }
      case "browser.page": {
        const who = s("agent_id");
        const where = s("title") || s("url");
        this.log(`${this.name(who)} is browsing: ${where}`, "info", who, e.ts);
        if (e.captcha) this.log(`${this.name(who)} hit a CAPTCHA on ${s("url")} and needs a person`, "warn", who, e.ts);
        this.emit({ kind: "said", agentId: who, text: `Reading ${where.slice(0, 60)}` });
        break;
      }
      case "approval.created":
      case "approval.decided": {
        const a = e.approval as Approval;
        this.approvals.set(a.id, a);
        this.emit({ kind: "approvals" });
        if (e.type === "approval.created") {
          this.log(`${this.name(a.agent_id)} needs approval (${a.tier}) for ${a.tool_name}`, "warn", a.agent_id, e.ts);
          this.emit({ kind: "notify", agentId: a.agent_id, text: `Need your OK: ${a.tool_name.replace(/_/g, " ")}`, tone: "attention" });
        }
        else this.log(`Approval #${a.id} ${a.status} by ${a.decided_by ?? "?"}`, "info", a.agent_id, e.ts);
        break;
      }
      case "chat.message": {
        const id = s("agent_id");
        const list = this.chats.get(id);
        if (list) list.push({ role: s("role"), author: s("author"), text: s("text"), created_at: e.ts });
        this.emit({ kind: "chat", agentId: id });
        break;
      }
      case "staff.changed":
        this.reloadStaff();
        break;
      case "staff.updated":
        this.emit({ kind: "staff", agentId: s("agent_id"), trainingId: typeof e["training_id"] === "number" ? n("training_id") : undefined });
        this.reloadStaff();
        break;
      case "report.created":
        this.log(`${this.name(s("agent_id"))} published a report: ${s("title")}`, "good", s("agent_id"), e.ts);
        void api.reports().then((r) => {
          this.reports = r;
          this.emit({ kind: "reports" });
        });
        break;
      case "usage": {
        const a = this.agents.get(s("agent_id"));
        if (a) {
          a.spent_24h_usd += n("cost_usd");
          this.emit({ kind: "agent", id: a.id });
          this.emit({ kind: "usage" });
        }
        break;
      }
      case "run.updated": {
        const status = s("status");
        if (["failed", "budget_blocked"].includes(status))
          this.log(`${this.name(s("agent_id"))}: run #${n("run_id")} ${status.replace("_", " ")}`, "error", s("agent_id"), e.ts);
        break;
      }
      case "signal.created": {
        const sig = e.signal as Signal;
        this.signals = [sig, ...this.signals.filter((x) => x.id !== sig.id)].slice(0, 300);
        this.emit({ kind: "signals" });
        if (sig.severity !== "info") this.log(`${sig.source}: ${sig.title}`, sig.severity === "critical" ? "error" : sig.severity === "warning" ? "warn" : "info", undefined, e.ts);
        break;
      }
      case "incident.updated": {
        const inc = e.incident as Incident;
        this.incidents.set(inc.id, inc);
        this.emit({ kind: "signals" });
        break;
      }
      case "alert": {
        const resolved = e.resolved === true;
        this.log(resolved ? `Recovered: ${s("title")}` : `Alert: ${s("title")}`, resolved ? "good" : s("severity") === "critical" ? "error" : "warn", undefined, e.ts);
        this.emit({ kind: "alert", severity: s("severity"), title: s("title"), resolved });
        break;
      }
      case "connection.updated": {
        const c = e.connection as Connection;
        if (c.deleted) this.connections.delete(c.id);
        else this.connections.set(c.id, c);
        this.emit({ kind: "connections" });
        this.refreshReadiness();
        break;
      }
      case "draft.created":
      case "draft.decided": {
        const d = e.draft as Draft;
        this.drafts.set(d.id, d);
        this.emit({ kind: "drafts" });
        if (e.type === "draft.created") {
          this.log(`${this.name(d.agent_id)} drafted a reply to ${d.to}. It waits for your approval`, "warn", d.agent_id, e.ts);
          this.emit({ kind: "notify", agentId: d.agent_id, text: "I drafted a reply. Can you check it?", tone: "attention" });
        } else this.log(`Reply to ${d.to} ${d.status}${d.decided_by ? ` by ${this.name(d.decided_by)}` : ""}`, "info", d.agent_id, e.ts);
        break;
      }
      case "playtest.finished": {
        const pt = e.playtest as { id: number; agent_id: string; game: string; summary?: { findings?: unknown[] } };
        const found = pt.summary?.findings?.length ?? 0;
        this.log(`${this.name(pt.agent_id)} finished playing ${pt.game}: ${found ? `${found} finding${found === 1 ? "" : "s"}` : "no problems found"}`, found ? "warn" : "good", pt.agent_id, e.ts);
        this.emit({ kind: "connections" });
        break;
      }
      case "memory.proposed":
        this.log(`${this.name(s("agent_id"))} proposed a shared memory for review`, "info", s("agent_id"), e.ts);
        break;
    }
  }
}

export const store = new Store();
