// The side rail: report an issue, follow requests, see the team, approve, read reports.
// Every view reads the shared store; all agent text goes in as text, never as HTML.

import { api } from "../api";
import { avatarCanvas } from "../office/art";
import { store } from "../store";
import type { Agent, Approval, Draft, Ticket, TicketDetail, TicketStatus } from "../types";
import { ago, attempt, clear, h, money, toast } from "./dom";
import { figMark, icon, type IconName } from "./icons";
import { accountButton } from "./login";
import { SetupView } from "./setup";
import { SignalsView } from "./signals";
import { views } from "./app";
import { digest, markdown, sheet } from "./md";
import { applySearch, dot, searchBar } from "./search";
import { reportSummary, statusPill as rbStatus } from "./blocks";

/** Who triages new requests: the Officer with hired staff, the Front Desk agent otherwise. */
const deskName = (): string => (store.hiring ? "Officer" : "Front Desk");

/** "setup" has no tab of its own: it opens from the gear in the top bar. */
type Tab = "requests" | "team" | "approvals" | "signals" | "reports" | "activity" | "setup";
type NavTab = Exclude<Tab, "setup">;

const ACTIVITY: Record<string, string> = {
  idle: "Available",
  working: "Working",
  thinking: "Thinking",
  tool: "Using a tool",
  waiting_approval: "Waiting on approval",
  blocked: "Blocked",
  error: "Hit an error",
};

const STATUS: Record<TicketStatus, { label: string; tone: string }> = {
  triage: { label: "Routing", tone: "sky" },
  needs_info: { label: "Needs your answer", tone: "honey" },
  todo: { label: "Queued", tone: "muted" },
  doing: { label: "In progress", tone: "sky" },
  awaiting_approval: { label: "Waiting on approval", tone: "honey" },
  review: { label: "Ready for review", tone: "fig" },
  blocked: { label: "Blocked", tone: "brick" },
  done: { label: "Done", tone: "leaf" },
  cancelled: { label: "Cancelled", tone: "muted" },
};

const OPEN: TicketStatus[] = ["triage", "needs_info", "todo", "doing", "awaiting_approval", "review", "blocked"];
/** Statuses where a person has to act: answer a question, check finished work, or unblock it. */
const NEEDS_YOU: TicketStatus[] = ["needs_info", "review", "blocked"];
const PRIORITIES = ["low", "normal", "high", "urgent"] as const;

function statusPill(s: TicketStatus): HTMLElement {
  const st = STATUS[s] ?? { label: s, tone: "muted" };
  return h("span", { class: `pill tone-${st.tone}` }, st.label);
}

function avatar(agentId: string, scale = 2): HTMLElement {
  const a = store.agents.get(agentId);
  if (!a) return h("span", { class: "avatar human", "aria-hidden": "true" }, agentId.startsWith("human:") ? "H" : "?");
  return avatarCanvas(a.appearance, scale);
}

function person(id: string): HTMLElement {
  return h("span", { class: "person" }, avatar(id, 2), h("span", {}, store.name(id)));
}

export class Panels {
  private tab: Tab = "requests";
  private body: HTMLElement;
  private nav: Record<NavTab, HTMLButtonElement>;
  private signals = new SignalsView(() => this.render(), (id) => this.openTicket(id), () => this.openSetup(true));
  private setup = new SetupView(() => this.render(), (id) => this.openTicket(id));
  private openTicketId: number | null = null;
  private detail: TicketDetail | null = null;
  /** The large view: an opened ticket or teammate shown in a centered overlay; the panel keeps its list. */
  private large: HTMLDialogElement | null = null;
  private openReport: number | null = null;
  private q = { requests: "", reports: "", activity: "", team: "" };
  private reqFilter: "all" | "waiting" | "moving" | "done" = "all";
  /** Reports this browser has opened. Unopened new ones get a red dot. */
  private readReports = new Set<number>(JSON.parse(localStorage.getItem("wf.readReports") ?? "null") ?? []);
  private readBaseline = localStorage.getItem("wf.readReports") !== null;
  private scope: "mine" | "all" = store.me ? "mine" : "all";
  private composerOpen = false;
  private drafts = { issue: "", priority: "normal", chat: "", reply: "" };

  constructor(private root: HTMLElement, private topbar: HTMLElement) {
    const mk = (t: NavTab, text: string, ic: IconName) =>
      h("button", { class: "tab", onclick: () => this.show(t), "data-tab": t }, icon(ic, 18), h("span", { class: "tab-label" }, text));
    this.nav = {
      requests: mk("requests", "Requests", "inbox"),
      team: mk("team", "Team", "team"),
      approvals: mk("approvals", "Approvals", "approve"),
      signals: mk("signals", "Signals", "signal"),
      reports: mk("reports", "Reports", "report"),
      activity: mk("activity", "Activity", "pulse"),
    };
    this.body = h("div", { class: "panel-body", id: "panel-body" });
    root.append(h("nav", { class: "tabs", "aria-label": "Sections" }, ...Object.values(this.nav)), this.body);
    store.on((c) => {
      switch (c.kind) {
        case "selected":
          if (store.selected) {
            this.openTicketId = null;
            if (this.tab !== "team") this.tab = "team";
            void attempt(() => store.loadChat(store.selected!));
          }
          this.render();
          break;
        case "chat":
          if (store.selected === c.agentId) this.renderChatLog();
          break;
        case "agent":
          this.renderTopbar();
          if (this.tab === "team" && !this.typing()) this.render();
          break;
        case "tickets":
          if (this.openTicketId && store.tickets.has(this.openTicketId)) void this.refreshDetail();
          else if ((this.tab === "requests" || this.tab === "team") && !this.typing()) this.render();
          this.renderTopbar();
          break;
        case "comment":
          if (c.ticketId === this.openTicketId) void this.refreshDetail();
          break;
        case "approvals":
        case "drafts":
          this.renderTopbar();
          if (this.tab === "approvals" && !this.typing()) this.render();
          else this.badges();
          break;
        case "signals":
          this.renderTopbar();
          if (this.tab === "signals") this.render();
          else this.badges();
          break;
        case "connections":
          if ((this.tab === "setup" || this.tab === "signals") && !this.typing()) this.render();
          this.renderTopbar(); // the Plugins red dot
          break;
        case "readiness":
          if ((this.tab === "team" || this.tab === "setup") && !this.typing()) this.render();
          break;
        case "user":
          this.renderTopbar();
          break;
        case "alert":
          toast(c.resolved ? `Recovered: ${c.title}` : c.title, c.resolved || c.severity === "notice" || c.severity === "info" ? "info" : "error");
          break;
        case "reports":
          if (this.tab === "reports") this.render();
          break;
        case "feed":
          if (this.tab === "activity") this.render();
          break;
        case "office":
          this.render();
          this.renderTopbar();
          break;
        case "connection":
        case "usage":
          this.renderTopbar();
          break;
      }
    });
    // Other pages (the dashboard) open a ticket or the approvals list in the office rail.
    window.addEventListener("workforce:open-ticket", (e) => this.openTicket((e as CustomEvent<number>).detail));
    window.addEventListener("workforce:approvals", () => this.show("approvals"));
    document.addEventListener("keydown", (e) => {
      const el = e.target as HTMLElement;
      if (e.key.toLowerCase() === "n" && !e.metaKey && !e.ctrlKey && !["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)) {
        e.preventDefault();
        this.compose();
      }
    });
    this.render();
    this.renderTopbar();
  }

  /** True while the person is typing in the rail: live updates then wait so focus is never stolen. */
  private typing(): boolean {
    const el = document.activeElement;
    return !!el && this.root.contains(el) && ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
  }

  show(tab: Tab): void {
    this.tab = tab;
    this.openTicketId = null;
    this.detail = null;
    if (tab !== "team" && store.selected) store.select(null);
    else this.render();
    this.body.scrollTop = 0;
  }

  /** Setup lives behind the gear in the top bar. `adding` jumps straight to choosing what to connect. */
  openSetup(adding = false): void {
    if (adding) this.setup.startAdding();
    this.show("setup");
  }

  compose(): void {
    if (views().current !== "office") views().go("office");
    this.composerOpen = true;
    this.show("requests");
    (document.getElementById("issue-text") as HTMLTextAreaElement | null)?.focus();
  }

  openTicket(id: number): void {
    this.tab = "requests";
    this.openTicketId = id;
    if (store.selected) store.select(null);
    this.detail = null;
    this.render();
    void this.refreshDetail();
  }

  private async refreshDetail(): Promise<void> {
    if (!this.openTicketId) return;
    const id = this.openTicketId;
    const d = await attempt(() => api.ticket(id));
    if (d && this.openTicketId === id) {
      this.detail = d;
      if (!this.typing()) this.render();
    }
  }

  // ---------------------------------------------------------------- top bar

  renderTopbar(): void {
    clear(this.topbar);
    const agents = [...store.agents.values()];
    const busy = agents.filter((a) => a.enabled && a.activity !== "idle").length;
    const pending = store.waiting;
    const incidents = store.openIncidents;
    const worst = incidents[0]?.severity;
    const external = agents.some((a) => a.external_model);
    const sample = agents[0];
    const model = store.forceModel === "demo" ? "Demo mode" : sample ? `${sample.model}` : "";
    this.topbar.append(
      h("div", { class: "brand" }, figMark(28), h("span", { class: "brand-name" }, `${store.office?.company_name ?? "YesFig"} Office`)),
      views().nav() ?? "",
      h(
        "div",
        { class: "status-strip" },
        h("span", { class: "stat" }, h("b", {}, String(busy)), ` of ${agents.length} working`),
        h(
          "button",
          { class: `stat stat-btn ${pending ? "attention" : ""}`, onclick: () => this.show("approvals") },
          icon("approve", 16),
          pending ? `${pending} to approve` : "No approvals",
        ),
        incidents.length
          ? h(
              "button",
              { class: `stat stat-btn ${worst === "critical" ? "danger" : "attention"}`, onclick: () => this.show("signals"), title: incidents[0].title },
              icon("alert", 16),
              incidents.length === 1 ? "1 incident" : `${incidents.length} incidents`,
            )
          : null,
        h("span", { class: "stat" }, "Today ", h("b", { class: "num" }, money(store.spend24h))),
        h(
          "span",
          { class: `stat model ${external ? "ext" : "own"}`, title: external ? "Prompts are processed by an outside provider. Use internal, public or synthetic data only." : "Runs on YesFig-controlled servers." },
          model,
        ),
        store.killSwitch ? h("span", { class: "pill tone-brick" }, "Kill switch on") : null,
        h("span", { class: `conn ${store.connected ? "on" : "off"}`, role: "status", "aria-label": store.connected ? "Live" : "Reconnecting" }),
      ),
      h("button", { class: "btn primary report-btn", onclick: () => this.compose(), title: "Report an issue (N)" }, icon("plus", 18), h("span", {}, "Report an issue")),
      h("button", { class: `btn ghost icon-only ${this.tab === "setup" ? "on" : ""}`, onclick: () => this.openSetup(), title: "Setup: connections and people", "aria-label": "Setup: connections and people" }, icon("gear", 20)),
    );
    const account = accountButton();
    if (account) this.topbar.append(account);
  }

  // ---------------------------------------------------------------- render

  render(): void {
    for (const [k, b] of Object.entries(this.nav)) {
      b.classList.toggle("active", k === this.tab);
      b.setAttribute("aria-current", k === this.tab ? "page" : "false");
    }
    this.badges();
    this.topbar.querySelector(".icon-only")?.classList.toggle("on", this.tab === "setup");
    clear(this.body);
    if (!store.office) {
      this.body.append(h("p", { class: "empty" }, "Connecting to the office…"));
      return;
    }
    const item = this.tab === "requests" && this.openTicketId ? "ticket" : this.tab === "team" && store.selected ? "agent" : null;
    if (!item && this.large) this.closeLarge();
    let view =
      this.tab === "requests"
        ? this.openTicketId
          ? this.ticketView()
          : this.requestsView()
        : this.tab === "team"
          ? store.selected
            ? this.agentView(store.selected)
            : this.teamView()
          : this.tab === "approvals"
            ? this.approvalsView()
            : this.tab === "signals"
              ? this.signals.view()
              : this.tab === "setup"
                ? this.setup.view()
                : this.tab === "reports"
              ? this.reportsView()
              : this.activityView();
    if (item && this.large) {
      const host = this.large.querySelector(".sheet-body")!;
      clear(host);
      host.append(view);
      this.large.querySelector(".sheet-head h2")!.textContent = this.largeTitle(item);
      view = item === "ticket" ? this.requestsView() : this.teamView();
    } else if (item) {
      view.prepend(
        h("button", { class: "btn ghost icon-only expand-btn", "aria-label": "Open in a large view", "data-tip": "Open in a large view in the middle of the screen", onclick: () => this.openLarge(item) }, icon("expand", 17)),
      );
    }
    this.body.append(view);
    if (this.tab === "team" && store.selected) this.renderChatLog();
  }

  private largeTitle(item: "ticket" | "agent"): string {
    if (item === "agent") return "Teammate";
    return this.openTicketId ? `Request #${this.openTicketId}` : "Request";
  }

  private openLarge(item: "ticket" | "agent"): void {
    const d = sheet(this.largeTitle(item), h("div", {}), { wide: true });
    d.classList.add("large-view");
    d.addEventListener("close", () => {
      if (this.large === d) {
        this.large = null;
        this.render();
      }
    });
    this.large = d;
    this.render();
  }

  private closeLarge(): void {
    const d = this.large;
    this.large = null;
    d?.close();
  }

  /** The small counters on the tabs: things waiting for a yes or no, and incidents still open. */
  private badges(): void {
    const set = (tab: NavTab, n: number, tone = "") => {
      this.nav[tab].querySelector(".badge")?.remove();
      if (n) this.nav[tab].append(h("span", { class: `badge ${tone}` }, String(n)));
    };
    set("approvals", store.waiting);
    set("signals", store.openIncidents.length, "danger");
    set("requests", [...store.tickets.values()].filter((t) => NEEDS_YOU.includes(t.status)).length, "danger");
    set("reports", this.unreadReports(), "danger");
  }

  // ---------------------------------------------------------------- requests

  private composer(): HTMLElement {
    if (!this.composerOpen) {
      return h(
        "button",
        { class: "composer-closed", onclick: () => this.compose() },
        icon("chat", 20),
        h("span", {}, "Report a problem or ask for something…"),
        h("kbd", {}, "N"),
      );
    }
    const text = h("textarea", {
      id: "issue-text",
      rows: 5,
      placeholder: "What happened, where, and what you expected. Paste links or error messages.",
      value: this.drafts.issue,
      "aria-label": "Describe the problem or request",
    });
    text.addEventListener("input", () => (this.drafts.issue = text.value));
    const name = h("input", { value: store.me, placeholder: "Your name", maxlength: 48, "aria-label": "Your name", autocomplete: "name" });
    const seg = h(
      "div",
      { class: "segmented", role: "radiogroup", "aria-label": "Priority" },
      ...PRIORITIES.map((p) => {
        const b = h("button", { type: "button", role: "radio", "aria-checked": String(this.drafts.priority === p), class: this.drafts.priority === p ? "on" : "" }, p[0].toUpperCase() + p.slice(1));
        b.addEventListener("click", () => {
          this.drafts.priority = p;
          for (const x of seg.children) {
            x.classList.toggle("on", x === b);
            x.setAttribute("aria-checked", String(x === b));
          }
        });
        return b;
      }),
    );
    const submit = h("button", { class: "btn primary", type: "submit" }, icon("send", 17), "Send to the office");
    const form = h(
      "form",
      {
        class: "composer",
        onsubmit: async (e: Event) => {
          e.preventDefault();
          const body = text.value.trim();
          if (body.length < 3) {
            text.focus();
            return toast("Describe the problem in a few words first.", "error");
          }
          if (name.value.trim() && name.value.trim() !== store.me) store.setMe(name.value);
          submit.setAttribute("disabled", "");
          const t = await attempt(() => api.intake(body, this.drafts.priority, store.me));
          submit.removeAttribute("disabled");
          if (!t) return;
          store.tickets.set(t.id, t);
          this.drafts.issue = "";
          this.drafts.priority = "normal";
          this.composerOpen = false;
          toast(`Filed #${t.id}. The ${deskName()} is picking who handles it.`);
          this.openTicket(t.id);
        },
      },
      h("h2", {}, "What's going on?"),
      text,
      h("div", { class: "composer-row" }, seg, store.me ? null : name),
      h(
        "div",
        { class: "composer-foot" },
        h("p", { class: "hint" }, `The ${deskName()} assigns it to the right teammate and tells you who and why.`),
        h("button", { class: "btn ghost", type: "button", onclick: () => ((this.composerOpen = false), this.render()) }, "Close"),
        submit,
      ),
    );
    text.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) form.requestSubmit();
      if (e.key === "Escape") ((this.composerOpen = false), this.render());
    });
    return form;
  }

  private requestsView(): HTMLElement {
    const all = [...store.tickets.values()].filter((t) => t.status !== "cancelled").sort((a, b) => b.id - a.id);
    const scoped = this.scope === "mine" && store.me ? all.filter((t) => store.isMine(t)) : all;
    const waiting = scoped.filter((t) => NEEDS_YOU.includes(t.status));
    const moving = scoped.filter((t) => OPEN.includes(t.status) && !waiting.includes(t));
    const done = scoped.filter((t) => t.status === "done").slice(0, 50);
    const scopeBtn = (sc: "mine" | "all", label: string, tip: string) =>
      h("button", { type: "button", class: this.scope === sc ? "on" : "", "aria-pressed": String(this.scope === sc), "data-tip": tip, onclick: () => ((this.scope = sc), this.render()) }, label);
    const wrap = h(
      "div",
      { class: "view" },
      this.composer(),
      h("div", { class: "view-head" }, h("h2", {}, "Requests"), store.me ? h("div", { class: "segmented small" }, scopeBtn("mine", "Mine", "Only requests you filed"), scopeBtn("all", "Everyone", "Every request in the office")) : null),
    );
    const lists = h("div", { class: "lists" });
    wrap.append(
      searchBar({
        placeholder: "Search requests: words, #number, person",
        query: this.q.requests,
        onQuery: (q) => (this.q.requests = q),
        scope: () => lists,
        filter: this.reqFilter,
        onFilter: (v) => ((this.reqFilter = v as typeof this.reqFilter), this.render()),
        filters: [
          { value: "all", label: "All", count: waiting.length + moving.length + done.length },
          { value: "waiting", label: "Needs you", count: waiting.length, tip: "A question to answer, work to check, or something blocked" },
          { value: "moving", label: "In progress", count: moving.length, tip: "Being routed or worked on" },
          { value: "done", label: "Done", count: done.length },
        ],
      }),
      lists,
    );
    const section = (key: string, title: string, list: Ticket[], note?: string) => {
      if (!list.length || (this.reqFilter !== "all" && this.reqFilter !== key)) return;
      const group = h("div", { "data-group": key }, h("h3", {}, title, h("span", { class: "count" }, String(list.length))));
      if (note) group.append(h("p", { class: "hint" }, note));
      group.append(h("ul", { class: "rows" }, ...list.map((t) => h("li", { "data-search": `#${t.id} ${t.id} ${t.title} ${store.name(t.assignee)} ${store.name(t.created_by)} ${t.status.replace("_", " ")}` }, this.ticketRow(t)))));
      lists.append(group);
    };
    section("waiting", "Needs you", waiting, "Answer a question, check finished work, or unblock it.");
    section("moving", "In progress", moving);
    section("done", "Done", done);
    if (!scoped.length)
      lists.append(
        h(
          "div",
          { class: "empty" },
          h("p", {}, this.scope === "mine" ? "You haven't filed anything yet." : "No requests yet."),
          h("p", { class: "hint" }, "Report a problem above. You don't need to know who should handle it."),
        ),
      );
    if (this.q.requests) applySearch(lists, this.q.requests);
    return wrap;
  }

  private ticketRow(t: Ticket): HTMLElement {
    const routing = t.status === "triage";
    return h(
      "button",
      { class: "row-btn ticket-row", onclick: () => this.openTicket(t.id) },
      h("span", { class: "row-main" }, h("span", { class: "row-title" }, NEEDS_YOU.includes(t.status) ? dot("Needs you") : null, t.title), h("span", { class: "row-meta" }, `#${t.id} · ${store.name(t.created_by)} · ${ago(t.created_at)}`)),
      h("span", { class: "row-side" }, statusPill(t.status), routing ? h("span", { class: "row-meta" }, deskName()) : person(t.assignee)),
    );
  }

  private ticketView(): HTMLElement {
    const t = this.detail ?? (this.openTicketId ? store.tickets.get(this.openTicketId) : undefined);
    const back = h("button", { class: "btn ghost back", onclick: () => ((this.openTicketId = null), (this.detail = null), this.render()) }, icon("back", 18), "Requests");
    if (!t) return h("div", { class: "view" }, back, h("p", { class: "empty" }, "Loading…"));
    const d = this.detail;
    const routingNote = d?.comments.filter((c) => c.kind === "routing").at(-1);
    const steps: [string, boolean][] = [
      ["Filed", true],
      ["Assigned", !["triage", "needs_info"].includes(t.status)],
      ["Worked on", ["doing", "awaiting_approval", "review", "blocked", "done"].includes(t.status)],
      ["Done", t.status === "done"],
    ];
    const replyLabel =
      t.status === "needs_info" ? `Answer the ${deskName()}` : t.status === "review" || t.status === "blocked" ? "Send feedback (sends it back to the agent)" : "Add a note";
    const reply = h("textarea", { rows: 3, placeholder: replyLabel, value: this.drafts.reply, "aria-label": replyLabel });
    reply.addEventListener("input", () => (this.drafts.reply = reply.value));
    const sendReply = async () => {
      const text = reply.value.trim();
      if (!text) return;
      // Show the note at once; the server's copy replaces it when the reply comes back.
      this.drafts.reply = "";
      reply.value = "";
      if (this.detail) {
        this.detail.comments.push({ id: -Date.now(), ticket_id: t.id, author: `human:${store.me}`, kind: "note", text, created_at: new Date().toISOString() });
        this.render();
      }
      const ok = await attempt(() => api.comment(t.id, text, store.me));
      if (!ok) this.drafts.reply = text;
      await this.refreshDetail();
    };
    reply.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void sendReply();
    });
    const act = (label: string, ic: IconName, patch: Parameters<typeof api.patchTicket>[1], cls = "") =>
      h("button", { class: `btn ${cls}`, onclick: () => attempt(() => api.patchTicket(t.id, patch), `#${t.id} updated`) }, icon(ic, 16), label);
    const closed = ["done", "cancelled"].includes(t.status);
    return h(
      "div",
      { class: "view ticket" },
      back,
      h("div", { class: "ticket-head" }, h("h2", {}, t.title), h("div", { class: "chips" }, statusPill(t.status), t.priority !== "normal" ? h("span", { class: `pill prio-${t.priority}` }, t.priority) : null, h("span", { class: "meta" }, `#${t.id} · ${store.name(t.created_by)} · ${ago(t.created_at)}`))),
      h("ol", { class: "steps", "aria-label": "Progress" }, ...steps.map(([label, on]) => h("li", { class: on ? "on" : "" }, h("span", { class: "step-dot" }), label))),
      h(
        "div",
        { class: "owner" },
        t.status === "triage" ? h("p", {}, avatar(store.office?.dispatcher ?? "", 3), h("span", {}, h("b", {}, deskName()), " is choosing who handles this.")) : h("p", {}, avatar(t.assignee, 3), h("span", {}, h("b", {}, store.name(t.assignee)), t.assignee.startsWith("human:") ? " (a person) handles this." : ` handles this.`)),
        routingNote ? h("p", { class: "why" }, routingNote.text) : null,
      ),
      t.description && t.description !== t.title ? h("section", {}, h("h3", {}, "Request"), h("div", { class: "prose" }, t.description)) : null,
      t.result ? h("section", {}, h("h3", {}, "Result"), digest(t.result, "md result")) : null,
      d?.children.length ? h("section", {}, h("h3", {}, "Split into"), h("ul", { class: "rows" }, ...d.children.map((c) => h("li", {}, this.ticketRow(c))))) : null,
      h(
        "section",
        {},
        h("h3", {}, "Conversation"),
        d && d.comments.length
          ? h(
              "ol",
              { class: "thread" },
              ...d.comments.map((c) =>
                h(
                  "li",
                  { class: `msg kind-${c.kind} ${c.author.startsWith("human:") ? "me" : ""}` },
                  h("div", { class: "msg-head" }, avatar(c.author, 2), h("b", {}, store.name(c.author)), h("span", { class: "meta" }, ago(c.created_at))),
                  markdown(c.text, "md msg-text"),
                ),
              ),
            )
          : h("p", { class: "hint" }, "No messages yet."),
        closed ? null : h("div", { class: "reply" }, reply, h("button", { class: `btn ${t.status === "needs_info" ? "primary" : ""}`, onclick: sendReply }, icon("send", 16), "Send")),
      ),
      h(
        "div",
        { class: "actions" },
        !closed ? act("Mark done", "check", { status: "done" }, "good") : act("Reopen", "route", { status: "todo" }),
        !closed && t.status !== "triage" ? act("Re-route", "route", { status: "triage" }) : null,
        !closed ? act("Cancel", "x", { status: "cancelled" }, "quiet") : null,
      ),
    );
  }

  // ---------------------------------------------------------------- team

  private teamView(): HTMLElement {
    const agents = [...store.agents.values()];
    const working = agents.filter((a) => a.enabled && a.activity !== "idle").length;
    const wrap = h("div", { class: "view" }, h("div", { class: "view-head" }, h("h2", {}, "Team"), h("span", { class: "meta" }, `${working} working · ${agents.length} total`)));
    const desk = store.office!.dispatcher;
    const groups: { label: string; color: string; list: Agent[] }[] = [];
    if (desk && store.agents.get(desk)) groups.push({ label: deskName(), color: "#6d2e5b", list: [store.agents.get(desk)!] });
    for (const d of store.office!.departments) {
      const list = agents.filter((a) => a.department === d.id && a.id !== desk);
      if (list.length) groups.push({ label: d.label, color: d.color, list });
    }
    for (const g of groups) {
      wrap.append(h("h3", { class: "dept" }, h("span", { class: "swatch", style: `background:${g.color}` }), g.label));
      wrap.append(h("ul", { class: "rows" }, ...g.list.map((a) => h("li", {}, this.agentRow(a)))));
    }
    return wrap;
  }

  private agentRow(a: Agent): HTMLElement {
    const t = a.current_ticket_id && a.activity !== "idle" ? store.tickets.get(a.current_ticket_id) : undefined;
    const open = store.openCount(a.id);
    return h(
      "button",
      { class: "row-btn agent-row", onclick: () => store.select(a.id) },
      avatar(a.id, 3),
      h(
        "span",
        { class: "row-main" },
        h("span", { class: "row-title" }, a.name, h("span", { class: "meta" }, ` · ${a.title}`)),
        h("span", { class: "row-meta" }, t ? `#${t.id} ${t.title}` : open ? `${open} open request${open === 1 ? "" : "s"}` : "Nothing queued"),
        budgetBar(a),
        store.readiness.get(a.id)?.ready === false ? h("span", { class: "needs" }, icon("plug", 13), `Needs ${store.readiness.get(a.id)!.missing[0]?.what ?? "a connection"}`) : null,
      ),
      h("span", { class: `state st-${a.enabled ? a.activity : "paused"}` }, a.enabled ? (ACTIVITY[a.activity] ?? a.activity) : "Paused"),
    );
  }

  private agentView(id: string): HTMLElement {
    const a = store.agents.get(id);
    if (!a) return h("p", { class: "empty" }, "Unknown teammate");
    const dept = store.office!.departments.find((d) => d.id === a.department);
    const pct = Math.min(100, (a.spent_24h_usd / Math.max(1e-9, a.limits.daily_budget_usd)) * 100);
    const t = a.current_ticket_id && a.activity !== "idle" ? store.tickets.get(a.current_ticket_id) : undefined;
    const chat = h("textarea", { rows: 2, placeholder: `Message ${a.name}…`, value: this.drafts.chat, "aria-label": `Message ${a.name}` });
    chat.addEventListener("input", () => (this.drafts.chat = chat.value));
    const send = async () => {
      const text = chat.value.trim();
      if (!text) return;
      chat.value = "";
      this.drafts.chat = "";
      await attempt(() => api.sendChat(a.id, text, store.me));
    };
    chat.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        void send();
      }
    });
    const title = h("input", { placeholder: "Task title", maxlength: 300, "aria-label": "Task title" });
    const desc = h("textarea", { rows: 3, placeholder: "What should be done, and how will you know it's done?", "aria-label": "Task details" });
    const isDesk = id === store.office!.dispatcher;
    return h(
      "div",
      { class: "view agent" },
      h("button", { class: "btn ghost back", onclick: () => store.select(null) }, icon("back", 18), "Team"),
      h(
        "div",
        { class: "profile" },
        avatarCanvas(a.appearance, 5),
        h(
          "div",
          {},
          h("h2", {}, a.name),
          h("p", { class: "meta" }, `${a.title} · ${isDesk ? deskName() : (dept?.label ?? a.department)} · ${a.id}`),
          h("p", { class: `state st-${a.enabled ? a.activity : "paused"}` }, a.enabled ? (ACTIVITY[a.activity] ?? a.activity) : "Paused", a.activity_detail && a.activity_detail !== "paused" ? h("span", { class: "meta" }, ` · ${a.activity_detail}`) : null),
        ),
      ),
      t ? h("button", { class: "row-btn current", onclick: () => this.openTicket(t.id) }, h("span", { class: "meta" }, "Working on"), h("span", { class: "row-title" }, `#${t.id} ${t.title}`)) : null,
      h("p", { class: "prose" }, a.mission),
      this.readinessBlock(a),
      a.responsibilities?.length ? h("details", { class: "duties" }, h("summary", {}, "What this role does"), h("ul", {}, ...a.responsibilities.map((r) => h("li", {}, r)))) : null,
      h(
        "dl",
        { class: "facts" },
        h("dt", {}, "Model"),
        h("dd", {}, a.model, h("span", { class: `pill ${a.external_model ? "tone-honey" : "tone-leaf"}` }, a.external_model ? "Outside provider" : "Our servers")),
        h("dt", {}, "Spend today"),
        h("dd", {}, h("span", { class: "num" }, `${money(a.spent_24h_usd)} of ${money(a.limits.daily_budget_usd)}`), h("span", { class: "meter", role: "meter", "aria-valuenow": String(Math.round(pct)), "aria-valuemin": "0", "aria-valuemax": "100", "aria-label": "Daily budget used" }, h("i", { style: `width:${pct}%`, class: pct > 80 ? "hot" : "" }))),
        h("dt", {}, "Can act alone up to"),
        h("dd", {}, `${a.autonomy_ceiling} (riskier steps wait for approval)`),
        h("dt", {}, "Owner"),
        h("dd", {}, a.human_owner),
      ),
      h("div", { class: "actions" }, h("button", { class: `btn ${a.enabled ? "quiet" : "good"}`, onclick: () => attempt(async () => store.agents.set(a.id, await api.setEnabled(a.id, !a.enabled))).then(() => this.render()) }, icon(a.enabled ? "pause" : "play", 16), a.enabled ? "Pause" : "Resume")),
      h("section", {}, h("h3", {}, "Chat"), h("ol", { class: "thread chat", id: "chat-log" }), h("div", { class: "reply" }, chat, h("button", { class: "btn", onclick: send }, icon("send", 16), "Send"))),
      isDesk
        ? null
        : h(
            "details",
            { class: "direct" },
            h("summary", {}, "Give a task directly"),
            h("p", { class: "hint" }, `Skips the ${deskName()}. Use “Report an issue” when you're not sure who should do it.`),
            h(
              "form",
              {
                class: "stack",
                onsubmit: (e: Event) => {
                  e.preventDefault();
                  if (title.value.trim().length < 3) return title.focus();
                  void attempt(() => api.createTicket({ title: title.value.trim(), description: desc.value.trim(), assignee: a.id, priority: "normal", author: store.me }), `Assigned to ${a.name}`).then((r) => {
                    if (r) ((title.value = ""), (desc.value = ""));
                  });
                },
              },
              title,
              desc,
              h("button", { class: "btn primary", type: "submit" }, `Assign to ${a.name}`),
            ),
          ),
    );
  }

  /** Can this agent really do its job with what is connected today? If not, say exactly what is missing. */
  private readinessBlock(a: Agent): HTMLElement | null {
    const r = store.readiness.get(a.id);
    if (!r || (!r.missing.length && !r.would_help.length && !r.connected.length)) return null;
    const line = (tone: string, ic: IconName, label: string, n: { what: string; why: string }) =>
      h("li", { class: `need ${tone}` }, icon(ic, 15), h("span", {}, h("b", {}, `${label}: ${n.what}`), h("span", { class: "meta" }, ` — ${n.why}`)));
    return h(
      "section",
      { class: `readiness ${r.ready ? "ready" : "not-ready"}` },
      h("h3", {}, r.ready ? "Ready to work" : "Cannot do the full job yet"),
      h(
        "ul",
        { class: "needs-list" },
        ...r.missing.map((n) => line("missing", "alert", "Missing", n)),
        ...r.would_help.map((n) => line("optional", "plus", "Would help", n)),
        ...r.connected.map((n) => line("met", "check", "Connected", n)),
      ),
      r.missing.length || r.would_help.length ? h("button", { class: "btn", onclick: () => this.openSetup(true) }, icon("plug", 16), "Add a connection") : null,
    );
  }

  private renderChatLog(): void {
    const log = document.getElementById("chat-log");
    if (!log || !store.selected) return;
    clear(log);
    const msgs = store.chats.get(store.selected) ?? [];
    if (!msgs.length) log.append(h("li", { class: "hint" }, "Ask a question. Answers come from the company knowledge base and the agent's tools."));
    for (const m of msgs) {
      const mine = m.role === "human";
      log.append(h("li", { class: `msg ${mine ? "me" : ""}` }, h("div", { class: "msg-head" }, h("b", {}, mine ? (m.author ?? "you").replace("human:", "") : store.name(store.selected)), h("span", { class: "meta" }, ago(m.created_at))), markdown(m.text, "md msg-text")));
    }
    log.scrollTop = log.scrollHeight;
  }

  // ---------------------------------------------------------------- approvals

  private approvalsView(): HTMLElement {
    const pending = store.pendingApprovals;
    const drafts = store.pendingDrafts;
    const toSend = [...store.drafts.values()].filter((d) => d.status === "approved").sort((a, b) => b.id - a.id);
    const decided = [...store.approvals.values()].filter((a) => a.status !== "pending").sort((a, b) => b.id - a.id).slice(0, 15);
    const wrap = h(
      "div",
      { class: "view" },
      h("div", { class: "view-head" }, h("h2", {}, "Approvals")),
      h("p", { class: "hint" }, "Agents stop here before anything that leaves the company, spends money, touches regulated insurance work, or writes after reading a web page."),
    );
    if (!pending.length && !drafts.length && !toSend.length) wrap.append(h("div", { class: "empty" }, h("p", {}, "Nothing is waiting for you.")));
    for (const a of pending) wrap.append(this.approvalCard(a));
    if (drafts.length) {
      wrap.append(h("h3", {}, "Replies to check ", h("span", { class: "count" }, String(drafts.length))));
      wrap.append(h("p", { class: "hint" }, "The office never sends email. Edit if needed, approve, then send it from your own mail."));
      for (const d of drafts) wrap.append(this.draftCard(d));
    }
    if (toSend.length) {
      wrap.append(h("h3", {}, "Approved, not sent yet ", h("span", { class: "count" }, String(toSend.length))));
      for (const d of toSend) wrap.append(this.sendCard(d));
    }
    if (decided.length) {
      wrap.append(h("h3", {}, "Decided"));
      wrap.append(
        h(
          "ul",
          { class: "rows plain" },
          ...decided.map((a) =>
            h("li", { class: "decided" }, h("span", { class: `pill ${a.status === "approved" ? "tone-leaf" : "tone-brick"}` }, a.status), ` ${store.name(a.agent_id)} · ${a.tool_name.replace(/_/g, " ")}`, a.decision_note ? h("span", { class: "meta" }, ` — ${a.decision_note}`) : null),
          ),
        ),
      );
    }
    return wrap;
  }

  private approvalCard(a: Approval): HTMLElement {
    const note = h("input", { placeholder: "Note to the agent (optional)", maxlength: 500, "aria-label": "Note to the agent" });
    const decide = (approve: boolean) => attempt(() => api.decide(a.id, approve, note.value.trim()), approve ? "Approved" : "Rejected");
    const summary = typeof a.tool_input.action_summary === "string" ? (a.tool_input.action_summary as string) : a.tool_name.replace(/_/g, " ");
    return h(
      "article",
      { class: "approval" },
      h("header", {}, avatar(a.agent_id, 3), h("div", {}, h("b", {}, store.name(a.agent_id)), h("span", { class: "meta" }, ` wants to ${summary.charAt(0).toLowerCase()}${summary.slice(1)}`)), h("span", { class: `pill tier ${a.tier}` }, a.tier)),
      a.reason ? h("p", { class: "meta" }, a.reason) : null,
      a.tainted_context ? h("p", { class: "warn-box" }, icon("alert", 16), "This agent read an outside web page during this task. Check the request for instructions it may have picked up there.") : null,
      h("details", {}, h("summary", {}, "Exact request"), h("pre", { class: "code" }, JSON.stringify(a.tool_input, null, 2))),
      note,
      h("div", { class: "actions" }, h("button", { class: "btn good", onclick: () => decide(true) }, icon("check", 16), "Approve"), h("button", { class: "btn quiet", onclick: () => decide(false) }, icon("x", 16), "Reject"), h("span", { class: "meta push" }, ago(a.created_at))),
    );
  }

  private draftCard(d: Draft): HTMLElement {
    const subject = h("input", { value: d.subject, maxlength: 300, "aria-label": "Subject" });
    const body = h("textarea", { rows: 9, value: d.body, "aria-label": "Reply text" });
    const changed = () => subject.value !== d.subject || body.value !== d.body;
    const save = async () => (changed() ? api.editDraft(d.id, { subject: subject.value, body: body.value }) : d);
    const decide = (approve: boolean) =>
      attempt(async () => {
        if (approve) await save(); // what you approve is what you see, including your edits
        store.drafts.set(d.id, await api.decideDraft(d.id, approve));
      }, approve ? "Approved. Send it from your own mail, then mark it sent." : "Rejected").then(() => this.render());
    return h(
      "article",
      { class: "approval draft" },
      h("header", {}, avatar(d.agent_id, 3), h("div", {}, h("b", {}, store.name(d.agent_id)), h("span", { class: "meta" }, ` drafted a reply to ${d.to}`)), icon("mail", 18)),
      d.notes ? h("p", { class: "warn-box" }, icon("alert", 16), d.notes) : null,
      d.tainted ? h("p", { class: "meta" }, "Written after reading an email from outside. Read it as if a stranger could have influenced it.") : null,
      subject,
      body,
      h(
        "div",
        { class: "actions" },
        h("button", { class: "btn good", onclick: () => decide(true) }, icon("check", 16), "Approve"),
        h("button", { class: "btn quiet", onclick: () => decide(false) }, icon("x", 16), "Reject"),
        d.ticket_id ? h("button", { class: "btn ghost", onclick: () => this.openTicket(d.ticket_id!) }, `Ticket #${d.ticket_id}`) : null,
        h("span", { class: "meta push" }, ago(d.created_at)),
      ),
    );
  }

  private sendCard(d: Draft): HTMLElement {
    const text = `${d.subject}\n\n${d.body}`;
    // Opens the person's own mail app with the reply filled in. Nothing is sent by the office.
    const mailto = `mailto:${encodeURIComponent(d.to)}?subject=${encodeURIComponent(d.subject)}&body=${encodeURIComponent(d.body)}`;
    return h(
      "article",
      { class: "approval draft approved" },
      h("header", {}, avatar(d.agent_id, 3), h("div", {}, h("b", {}, `To ${d.to}`), h("span", { class: "meta" }, ` · approved by ${store.name(d.decided_by || "human:someone")}`)), icon("mail", 18)),
      h("p", { class: "row-title" }, d.subject),
      h("details", {}, h("summary", {}, "Read the reply"), h("p", { class: "prose" }, d.body)),
      h(
        "div",
        { class: "actions" },
        mailto.length < 1900 ? h("a", { class: "btn", href: mailto }, icon("mail", 16), "Open in my mail") : null,
        h("button", { class: "btn", onclick: () => void navigator.clipboard.writeText(text).then(() => toast("Copied"), () => toast("Could not copy", "error")) }, icon("copy", 16), "Copy"),
        h("button", { class: "btn good push", onclick: () => attempt(async () => store.drafts.set(d.id, await api.draftSent(d.id)), "Marked as sent").then(() => this.render()) }, icon("check", 16), "I sent it"),
      ),
    );
  }

  // ---------------------------------------------------------------- reports & activity

  private unreadReports(): number {
    if (!this.readBaseline) {
      // First visit on this browser: everything already there counts as read.
      this.readBaseline = true;
      for (const r of store.reports) this.readReports.add(r.id);
      this.saveRead();
    }
    return store.reports.filter((r) => !this.readReports.has(r.id)).length;
  }

  private saveRead(): void {
    localStorage.setItem("wf.readReports", JSON.stringify([...this.readReports].slice(-500)));
  }

  private reportsView(): HTMLElement {
    const unread = this.unreadReports();
    const wrap = h(
      "div",
      { class: "view" },
      h(
        "div",
        { class: "view-head" },
        h("h2", {}, "Reports"),
        unread ? h("button", { class: "btn ghost", "data-tip": "Clear the red dots on every report", onclick: () => (store.reports.forEach((r) => this.readReports.add(r.id)), this.saveRead(), this.render()) }, "Mark all read") : null,
      ),
    );
    if (!store.reports.length) {
      wrap.append(h("div", { class: "empty" }, h("p", {}, "No reports yet."), h("p", { class: "hint" }, "Agents post reports here when they finish research, and the Reporter posts the team briefing.")));
      return wrap;
    }
    const lists = h("div", { class: "lists" });
    wrap.append(searchBar({ placeholder: "Search reports: title, agent, words", query: this.q.reports, onQuery: (q) => (this.q.reports = q), scope: () => lists }), lists);
    for (const r of store.reports) {
      const open = this.openReport === r.id;
      const isNew = !this.readReports.has(r.id);
      const sum = reportSummary(r.body_md);
      lists.append(
        h(
          "article",
          { class: `report ${open ? "open" : ""}`, "data-search": `${r.title} ${store.name(r.agent_id)} ${r.kind} ${r.body_md.slice(0, 4000)}` },
          h(
            "button",
            {
              class: "row-btn",
              "aria-expanded": String(open),
              onclick: () => {
                this.openReport = open ? null : r.id;
                this.readReports.add(r.id);
                this.saveRead();
                this.render();
              },
            },
            h(
              "span",
              { class: "row-main" },
              h("span", { class: "row-title" }, isNew ? dot("New report") : null, r.title),
              sum?.text ? h("span", { class: "row-sum" }, sum.text) : null,
              h("span", { class: "row-meta" }, `${store.name(r.agent_id)} · ${r.kind} · ${ago(r.created_at)}`),
            ),
            sum?.status ? h("span", { class: "row-side" }, rbStatus(sum.status)) : null,
          ),
          open
            ? h(
                "div",
                { class: "report-open" },
                h("button", { class: "btn ghost icon-only expand-btn", "aria-label": "Open the report in a large view", "data-tip": "Open in a large view", onclick: () => void sheet(r.title, h("div", {}, h("p", { class: "meta" }, `${store.name(r.agent_id)} · ${r.kind} · ${ago(r.created_at)}`), markdown(r.body_md, "md report-body")), { wide: true }).classList.add("large-view") }, icon("expand", 17)),
                markdown(r.body_md, "md report-body"),
              )
            : null,
        ),
      );
    }
    if (this.q.reports) applySearch(lists, this.q.reports);
    return wrap;
  }

  private activityView(): HTMLElement {
    const wrap = h("div", { class: "view" }, h("div", { class: "view-head" }, h("h2", {}, "Activity")));
    if (!store.feed.length) wrap.append(h("div", { class: "empty" }, h("p", {}, "Live events show up here as the team works.")));
    const feed = h("div", { class: "lists" });
    if (store.feed.length) wrap.append(searchBar({ placeholder: "Search activity", query: this.q.activity, onQuery: (q) => (this.q.activity = q), scope: () => feed }));
    wrap.append(feed);
    if (this.q.activity) queueMicrotask(() => applySearch(feed, this.q.activity));
    feed.append(
      h(
        "ol",
        { class: "feed" },
        ...store.feed.slice(0, 200).map((f) => h("li", { class: `lvl-${f.level}`, "data-search": f.text }, h("time", { class: "num" }, new Date(f.ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })), h("span", {}, f.text))),
      ),
    );
    return wrap;
  }
}

/** Small health bar of today's spend against the agent's daily budget. */
function budgetBar(a: Agent): HTMLElement {
  const limit = a.limits.daily_budget_usd;
  const ratio = limit > 0 ? Math.min(1, a.spent_24h_usd / limit) : 0;
  const level = ratio < 0.6 ? "ok" : ratio < 0.85 ? "warn" : "high";
  const text = `${money(a.spent_24h_usd)} of ${money(limit)} today`;
  return h("span", { class: `mini-bar ${level}`, title: text, role: "meter", "aria-label": `Budget used: ${text}`, "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": Math.round(ratio * 100) }, h("i", { style: `width:${(ratio * 100).toFixed(1)}%` }));
}
