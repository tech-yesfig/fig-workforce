// Setup: what the office is allowed to read (connections), and who may sign in (people).
// Credentials go to the API once and never come back: the browser only ever learns "stored", "env:NAME" or "none".

import { api } from "../api";
import { store } from "../store";
import type { Catalog, Connection, ConnectionInput, ConnectorType, FieldSpec, Playtest, TestResult, User } from "../types";
import { ago, attempt, h, toast } from "./dom";
import { picker } from "./picker";
import { icon, type IconName } from "./icons";

type Page = { kind: "list" } | { kind: "pick" } | { kind: "edit"; id: number | null; type: string };

interface Form {
  name: string;
  config: Record<string, string | boolean>;
  secret: string;
  interval: number;
  everyone: boolean;
  agents: Set<string>;
  trusted: boolean;
  sensitive: boolean;
  enabled: boolean;
}

const CATEGORY: Record<string, { label: string; icon: IconName }> = {
  code: { label: "Code", icon: "report" },
  inbox: { label: "Inboxes", icon: "mail" },
  web: { label: "Websites", icon: "eye" },
  games: { label: "Games", icon: "game" },
  analytics: { label: "Numbers", icon: "pulse" },
  vendor: { label: "Tools and vendors", icon: "plug" },
  generic: { label: "Anything else", icon: "route" },
};

const STATUS: Record<string, { label: string; tone: string }> = {
  ok: { label: "Watching", tone: "leaf" },
  new: { label: "Not checked yet", tone: "muted" },
  degraded: { label: "Problem seen", tone: "honey" },
  error: { label: "Cannot connect", tone: "brick" },
  paused: { label: "Paused", tone: "muted" },
};

const INTERVALS: [number, string][] = [
  [60, "every minute"],
  [300, "every 5 minutes"],
  [900, "every 15 minutes"],
  [3600, "every hour"],
  [21600, "every 6 hours"],
  [86400, "once a day"],
];

const FACT: Record<string, string> = { ms: "Response time (ms)", url: "Address", play_url: "Play address", final_url: "Ends up at", tls_days_left: "Certificate days left", uptime_recent: "Recent uptime (0–1)" };

function pretty(key: string): string {
  if (FACT[key]) return FACT[key];
  const t = key.replace(/_/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function shown(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : v.toFixed(2);
  if (typeof v === "string") return v.length > 160 ? `${v.slice(0, 160)}…` : v;
  if (Array.isArray(v) && v.length <= 8 && v.every((x) => typeof x === "string" || typeof x === "number")) return v.join(", ");
  return null;
}

/** A value that is shown exactly once (a temporary password, a webhook signing secret). */
function onceBox(title: string, value: string, note: string, dismiss: () => void): HTMLElement {
  return h(
    "div",
    { class: "once-box", role: "status" },
    h("b", {}, title),
    h("code", { class: "once-value" }, value),
    h("p", { class: "hint" }, note),
    h(
      "div",
      { class: "actions" },
      h("button", { class: "btn", onclick: () => void navigator.clipboard.writeText(value).then(() => toast("Copied"), () => toast("Could not copy. Select the text instead.", "error")) }, icon("copy", 16), "Copy"),
      h("button", { class: "btn quiet", onclick: dismiss }, "I saved it"),
    ),
  );
}

/** A destructive button that asks once more in place, so a stray click removes nothing. */
function confirmButton(label: string, sure: string, run: () => void): HTMLElement {
  const b = h("button", { class: "btn quiet danger", type: "button" }, icon("trash", 16), label);
  let armed = false;
  b.addEventListener("click", () => {
    if (armed) return run();
    armed = true;
    b.lastChild!.textContent = sure;
    b.classList.add("armed");
    setTimeout(() => {
      armed = false;
      b.lastChild!.textContent = label;
      b.classList.remove("armed");
    }, 4000);
  });
  return b;
}

export class SetupView {
  section: "connections" | "people" = "connections";
  private page: Page = { kind: "list" };
  private catalog: Catalog | null = null;
  private loading = false;
  private form: Form | null = null;
  private users: User[] | null = null;
  private once: { title: string; value: string; note: string } | null = null;
  private tested: TestResult | null = null;
  private playtests: Playtest[] | null = null;
  private openPlaytest: number | null = null;
  private newUser = { email: "", name: "" };

  /** Shown inside the Plugins page: no Setup heading and no People section. */
  embedded = false;

  constructor(private rerender: () => void, private openTicket: (id: number) => void) {}

  /** Jump straight to the list of connection types (used by "Add a connection" elsewhere). */
  startAdding(): void {
    this.section = "connections";
    this.page = { kind: "pick" };
  }

  /** True while showing the list (not choosing a type or editing one). */
  get listing(): boolean {
    return this.page.kind === "list";
  }

  /** Open one existing connection's settings. */
  editConnection(id: number, type: string): void {
    this.section = "connections";
    this.go({ kind: "edit", id, type });
  }

  /** Open the form for a new connection of one type (e.g. "mcp"). */
  startType(type: string): void {
    this.section = "connections";
    this.go({ kind: "edit", id: null, type });
  }

  private type(id: string): ConnectorType | undefined {
    return this.catalog?.ready.find((t) => t.id === id);
  }

  private go(page: Page): void {
    this.page = page;
    this.form = null;
    this.tested = null;
    this.playtests = null;
    this.openPlaytest = null;
    this.rerender();
    (this.embedded ? document.getElementById("view") : document.getElementById("panel-body"))?.scrollTo({ top: 0 });
  }

  view(): HTMLElement {
    if (!this.catalog && !this.loading) {
      this.loading = true;
      void attempt(api.catalog).then((c) => {
        this.loading = false;
        if (c) this.catalog = c;
        this.rerender();
      });
    }
    const wrap = h("div", { class: "view" });
    if (this.embedded) this.section = "connections";
    if (this.page.kind === "list" && !this.embedded) {
      const seg = h("div", { class: "segmented", role: "group", "aria-label": "Setup section" });
      for (const [key, label] of [["connections", "Connections"], ["people", "People"]] as const)
        seg.append(h("button", { class: this.section === key ? "on" : "", "aria-pressed": String(this.section === key), onclick: () => ((this.section = key), (this.once = null), this.rerender()) }, label));
      wrap.append(h("div", { class: "view-head" }, h("h2", {}, "Setup"), seg));
    }
    if (this.once) wrap.append(onceBox(this.once.title, this.once.value, this.once.note, () => ((this.once = null), this.rerender())));
    if (!this.catalog) return wrap.append(h("p", { class: "empty" }, "Loading…")), wrap;
    if (this.section === "people" && this.page.kind === "list") wrap.append(this.people());
    else if (this.page.kind === "pick") wrap.append(this.picker());
    else if (this.page.kind === "edit") wrap.append(this.editor(this.page));
    else wrap.append(this.connectionList());
    return wrap;
  }

  // ---------------------------------------------------------------- connections: list

  private connectionList(): HTMLElement {
    const list = [...store.connections.values()].sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
    const box = h("div", {});
    box.append(
      h("p", { class: "hint" }, "Connect the places the office should watch. It only reads from them: it never sends, posts, pays or changes anything there. When something comes in, the right agent reacts, and anything that would leave the office waits for your approval."),
      h("button", { class: "btn primary", onclick: () => this.go({ kind: "pick" }) }, icon("plus", 16), "Add a connection"),
    );
    if (!list.length) {
      box.append(h("div", { class: "empty" }, h("p", {}, "Nothing is connected yet."), h("p", { class: "hint" }, "A good first one is your website (no password needed) or a game the team should play.")));
      return box;
    }
    box.append(
      h(
        "ul",
        { class: "rows conn-list" },
        ...list.map((c) => {
          const st = STATUS[c.status] ?? { label: c.status, tone: "muted" };
          return h(
            "li",
            {},
            h(
              "button",
              { class: "row-btn", onclick: () => this.go({ kind: "edit", id: c.id, type: c.type }) },
              h("span", { class: "row-main" }, h("span", { class: "row-title" }, c.name), h("span", { class: "row-meta" }, `${c.type_label}${c.status_detail ? ` · ${c.status_detail}` : ""}`)),
              h("span", { class: "row-side" }, h("span", { class: `pill tone-${st.tone}` }, st.label), c.last_polled_at ? h("span", { class: "meta" }, ago(c.last_polled_at)) : null),
            ),
          );
        }),
      ),
    );
    const notReady = [...store.readiness.values()].filter((r) => !r.ready);
    if (notReady.length) {
      box.append(h("h3", {}, "Still missing"));
      box.append(
        h(
          "ul",
          { class: "rows plain" },
          ...notReady.map((r) => h("li", {}, h("b", {}, r.name), ` needs ${r.missing.map((m) => m.what).join(" and ")}`, h("span", { class: "meta" }, ` — ${r.missing[0]?.why ?? ""}`))),
        ),
      );
    }
    return box;
  }

  // ---------------------------------------------------------------- connections: choose a type

  private picker(): HTMLElement {
    const cat = this.catalog!;
    const box = h("div", {}, h("button", { class: "btn ghost back", onclick: () => this.go({ kind: "list" }) }, icon("back", 18), this.embedded ? "Plugins" : "Setup"), h("h2", {}, "What do you want to connect?"));
    for (const [key, meta] of Object.entries(CATEGORY)) {
      const types = cat.ready.filter((t) => t.category === key);
      if (!types.length) continue;
      box.append(h("h3", {}, meta.label));
      box.append(
        h(
          "ul",
          { class: "rows" },
          ...types.map((t) =>
            h("li", {}, h("button", { class: "row-btn", onclick: () => this.go({ kind: "edit", id: null, type: t.id }) }, icon(meta.icon, 20), h("span", { class: "row-main" }, h("span", { class: "row-title" }, t.label), h("span", { class: "row-meta wrap" }, t.summary)))),
          ),
        ),
      );
    }
    if (cat.planned.length) {
      box.append(h("h3", {}, "Not built yet"));
      box.append(h("p", { class: "hint" }, "Planned next. Until then, “Any JSON API” or “Incoming webhook” above can cover many of these."));
      box.append(h("ul", { class: "rows plain" }, ...cat.planned.map((t) => h("li", {}, h("b", {}, t.label), h("span", { class: "meta" }, ` — ${t.summary}`)))));
    }
    return box;
  }

  // ---------------------------------------------------------------- connections: one connection

  private startForm(t: ConnectorType, c: Connection | undefined): Form {
    const config: Record<string, string | boolean> = {};
    for (const f of t.fields) {
      const v = c ? c.config[f.key] : f.default;
      if (f.kind === "bool") config[f.key] = v === true;
      else if (f.kind === "list") config[f.key] = Array.isArray(v) ? v.join("\n") : typeof v === "string" ? v : "";
      else config[f.key] = v === null || v === undefined ? "" : String(v);
    }
    const agents = c?.agents ?? (store.hiring ? [] : ["*"]); // hired staff: nobody until access is given
    return {
      name: c?.name ?? "",
      config,
      secret: "",
      interval: c?.interval_seconds ?? t.default_interval,
      everyone: agents.includes("*"),
      agents: new Set(agents.filter((a) => a !== "*")),
      trusted: c?.trusted ?? false,
      sensitive: c?.sensitive ?? false,
      enabled: c?.enabled ?? true,
    };
  }

  private input(t: ConnectorType, form: Form): ConnectionInput {
    const config: Record<string, unknown> = {};
    for (const f of t.fields) {
      const v = form.config[f.key];
      if (f.kind === "bool") config[f.key] = v === true;
      else if (f.kind === "list") {
        const items = String(v).split(/[\n,]/).map((x) => x.trim()).filter(Boolean);
        if (items.length) config[f.key] = items;
      } else if (f.kind === "number") {
        if (String(v).trim() !== "") config[f.key] = Number(v);
      } else if (String(v).trim() !== "") config[f.key] = String(v).trim();
    }
    return {
      type: t.id,
      name: form.name.trim(),
      config,
      secret: form.secret.trim() ? form.secret.trim() : null, // null = keep what the server already has
      enabled: form.enabled,
      interval_seconds: t.polled ? form.interval : null,
      agents: form.everyone ? ["*"] : [...form.agents],
      trusted: form.trusted,
      sensitive: form.sensitive,
    };
  }

  private field(f: FieldSpec, form: Form): HTMLElement {
    const id = `cf-${f.key}`;
    if (f.kind === "bool") {
      const box = h("input", { type: "checkbox", id });
      box.checked = form.config[f.key] === true;
      box.addEventListener("change", () => (form.config[f.key] = box.checked));
      return h("div", { class: "check" }, box, h("label", { for: id }, f.label), f.help ? h("p", { class: "hint" }, f.help) : null);
    }
    const value = String(form.config[f.key] ?? "");
    const el =
      f.kind === "list" || f.kind === "textarea"
        ? h("textarea", { id, rows: f.kind === "list" ? 3 : 4, placeholder: f.placeholder, value, spellcheck: "false" })
        : h("input", { id, type: f.kind === "number" ? "number" : f.kind === "url" ? "url" : "text", placeholder: f.placeholder, value, spellcheck: "false", autocapitalize: "none", ...(f.required ? { required: true } : {}) });
    el.addEventListener("input", () => (form.config[f.key] = el.value));
    return h("div", { class: "field" }, h("label", { for: id }, f.label, f.required ? null : h("span", { class: "meta" }, " (optional)")), el, f.help || f.kind === "list" ? h("p", { class: "hint" }, [f.help, f.kind === "list" ? "One per line." : ""].filter(Boolean).join(" ")) : null);
  }

  private editor(page: { id: number | null; type: string }): HTMLElement {
    const t = this.type(page.type);
    const c = page.id === null ? undefined : store.connections.get(page.id);
    const back = h("button", { class: "btn ghost back", onclick: () => this.go({ kind: "list" }) }, icon("back", 18), this.embedded ? "Plugins" : "Setup");
    if (!t || (page.id !== null && !c)) return h("div", {}, back, h("p", { class: "empty" }, "This connection no longer exists."));
    const form = (this.form ??= this.startForm(t, c));
    const box = h("div", { class: "conn-page" }, back, h("h2", {}, c ? c.name : `Connect ${t.label}`), h("p", { class: "meta" }, t.label));

    if (c) box.append(this.statusBlock(c, t));

    box.append(
      h("dl", { class: "facts promise" }, h("dt", {}, "The office notices"), h("dd", {}, t.watches), h("dt", {}, "Access it uses"), h("dd", {}, t.reads)),
    );

    const name = h("input", { id: "cf-name", value: form.name, maxlength: 80, required: true, placeholder: `For example “${t.label}”` });
    name.addEventListener("input", () => (form.name = name.value));
    const fields = h("form", { class: "stack conn-form", onsubmit: (e: Event) => (e.preventDefault(), void save()) }, h("div", { class: "field" }, h("label", { for: "cf-name" }, "Name"), name));
    for (const f of t.fields) fields.append(this.field(f, form));

    if (t.secret_label) {
      const stored = c && c.secret !== "none";
      const secret = h("input", { id: "cf-secret", type: "password", autocomplete: "new-password", value: form.secret, spellcheck: "false", placeholder: stored ? "Saved. Leave empty to keep it." : this.catalog!.can_store_secrets ? "" : "env:NAME" });
      secret.addEventListener("input", () => (form.secret = secret.value));
      fields.append(
        h(
          "div",
          { class: "field" },
          h("label", { for: "cf-secret" }, t.secret_label, t.secret_required ? null : h("span", { class: "meta" }, " (optional)")),
          secret,
          h("p", { class: "hint" }, t.secret_help, " Use a read-only credential. It is encrypted on the server and never shown again, to anyone. To keep it out of the database, write env:NAME and set that variable on the server."),
          this.catalog!.can_store_secrets ? null : h("p", { class: "warn-box" }, icon("alert", 16), "This server has no WORKFORCE_SECRET_KEY, so it cannot store credentials. Write env:NAME here and set that variable on the server instead."),
          stored ? h("p", { class: "meta" }, c!.secret === "stored" ? "A credential is saved." : `Read from the server variable ${c!.secret.slice(4)}.`) : null,
        ),
      );
    }

    if (t.polled) {
      const choices = INTERVALS.filter(([sec]) => sec >= t.min_interval).map(([sec, label]) => ({ value: String(sec), label }));
      if (!INTERVALS.some(([sec]) => sec === form.interval)) choices.push({ value: String(form.interval), label: `every ${Math.round(form.interval / 60)} minutes` });
      const every = picker({ id: "cf-interval", label: "How often to check", options: choices, value: String(form.interval), onChange: (v) => (form.interval = Number(v)) });
      fields.append(h("div", { class: "field" }, h("label", { for: "cf-interval" }, "Check it"), every.el));
    }

    // who may read it
    const all = h("input", { type: "radio", name: "share", id: "share-all" });
    const some = h("input", { type: "radio", name: "share", id: "share-some" });
    all.checked = form.everyone;
    some.checked = !form.everyone;
    const picks = h("div", { class: "agent-picks" });
    for (const a of store.agents.values()) {
      if (a.permanent || a.role === "officer") continue; // the Officer and Reporter never use plugins
      const cb = h("input", { type: "checkbox", id: `share-${a.id}` });
      cb.checked = form.agents.has(a.id);
      cb.addEventListener("change", () => (cb.checked ? form.agents.add(a.id) : form.agents.delete(a.id)));
      picks.append(h("span", { class: "check inline" }, cb, h("label", { for: `share-${a.id}` }, a.name)));
    }
    picks.hidden = form.everyone;
    all.addEventListener("change", () => ((form.everyone = true), (picks.hidden = true)));
    some.addEventListener("change", () => ((form.everyone = false), (picks.hidden = false)));
    const useful = t.used_by.map((id) => store.agents.get(id)?.name).filter(Boolean);
    fields.append(
      h(
        "fieldset",
        {},
        h("legend", {}, store.hiring ? "Who may use it" : "Who may read it"),
        h("span", { class: "check inline" }, all, h("label", { for: "share-all" }, "The whole team")),
        h("span", { class: "check inline" }, some, h("label", { for: "share-some" }, "Only these agents")),
        picks,
        useful.length ? h("p", { class: "hint" }, `Most useful to ${useful.join(", ")}.`) : null,
      ),
    );

    const toggle = (id: string, label: string, help: string, get: () => boolean, set: (v: boolean) => void) => {
      const cb = h("input", { type: "checkbox", id });
      cb.checked = get();
      cb.addEventListener("change", () => set(cb.checked));
      return h("div", { class: "check" }, cb, h("label", { for: id }, label), h("p", { class: "hint" }, help));
    };
    if (t.untrusted_content)
      fields.append(toggle("cf-trusted", "Only YesFig people can write here", "Leave off if anyone outside can post, email or comment here. While off, agents treat its text as information only, and anything they write because of it waits for your approval.", () => form.trusted, (v) => (form.trusted = v)));
    fields.append(
      toggle("cf-sensitive", "Holds private or personal data", "Agents that run on an outside AI provider are not shown its content; a person gets the item instead.", () => form.sensitive, (v) => (form.sensitive = v)),
      toggle("cf-enabled", "Watch it", "Turn off to pause without losing the settings.", () => form.enabled, (v) => (form.enabled = v)),
    );

    const save = async () => {
      if (form.name.trim().length < 2) return name.focus();
      const body = this.input(t, form);
      const saved = await attempt(() => (c ? api.saveConnection(c.id, body) : api.addConnection(body)), c ? "Saved" : "Connected. The first check runs now.");
      if (!saved) return;
      store.connections.set(saved.id, saved);
      if (saved.signing_secret)
        this.once = { title: `Signing secret for “${saved.name}”`, value: saved.signing_secret, note: "Give this to the system that will send the webhook. It signs each message with it. It is not shown again; to replace it, save a new one in the connection." };
      this.form = null;
      this.page = { kind: "edit", id: saved.id, type: saved.type };
      store.emit({ kind: "connections" });
      store.refreshReadiness();
      if (!c && t.polled) void api.checkConnection(saved.id).then((fresh) => (store.connections.set(fresh.id, fresh), store.emit({ kind: "connections" }))).catch(() => undefined);
    };
    fields.append(
      h(
        "div",
        { class: "actions" },
        h("button", { class: "btn primary", type: "submit" }, c ? "Save changes" : "Connect"),
        c ? confirmButton("Remove", "Click again to remove", () => void attempt(() => api.removeConnection(c.id), "Removed").then((ok) => ok && (store.connections.delete(c.id), store.refreshReadiness(), this.go({ kind: "list" })))) : null,
      ),
    );
    box.append(h("h3", {}, c ? "Settings" : "Details"), fields);
    if (c?.type === "game") box.append(this.playtestBlock(c));
    return box;
  }

  private statusBlock(c: Connection, t: ConnectorType): HTMLElement {
    const st = STATUS[c.status] ?? { label: c.status, tone: "muted" };
    const refresh = (fresh: Connection | undefined) => fresh && (store.connections.set(fresh.id, fresh), this.rerender());
    const facts = Object.entries(c.snapshot).map(([k, v]) => [pretty(k), shown(v)] as const).filter(([, v]) => v !== null).slice(0, 12);
    const muted = Object.entries(c.mutes).filter(([, until]) => until * 1000 > Date.now());
    const box = h(
      "section",
      { class: "status-block" },
      h("p", { class: "chips" }, h("span", { class: `pill tone-${st.tone}` }, st.label), h("span", {}, c.status_detail), c.last_polled_at ? h("span", { class: "meta" }, `checked ${ago(c.last_polled_at)}`) : null),
      h(
        "div",
        { class: "actions" },
        t.polled ? h("button", { class: "btn", onclick: () => void attempt(() => api.checkConnection(c.id)).then(refresh) }, "Check now") : null,
        h("button", { class: "btn quiet", title: "Tries the connection without recording anything", onclick: () => void attempt(() => api.testConnection(c.id)).then((r) => r && ((this.tested = r), this.rerender())) }, "Test"),
        c.type === "game" ? h("button", { class: "btn good", onclick: () => void attempt(() => api.playtestNow(c.id), "The Playtest Agent is on it.").then((tk) => tk && this.openTicket(tk.id)) }, icon("game", 16), "Play it now") : null,
      ),
    );
    if (this.tested) box.append(h("p", { class: this.tested.ok ? "ok-box" : "warn-box" }, icon(this.tested.ok ? "check" : "alert", 16), `${this.tested.ok ? "Works" : "Did not work"}: ${this.tested.detail}`));
    if (c.type === "webhook")
      box.append(h("div", { class: "field" }, h("label", {}, "Send messages to"), h("code", { class: "once-value" }, `${location.origin}/api/hooks/${c.id}`), h("p", { class: "hint" }, "POST the message body and sign it: HMAC-SHA256 of the body with the signing secret, hex, in the X-Signature header. Unsigned messages are refused.")));
    if (facts.length) box.append(h("dl", { class: "facts" }, ...facts.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)])));
    if (muted.length)
      box.append(
        h("p", { class: "meta" }, "Muted: "),
        h("ul", { class: "rows plain" }, ...muted.map(([kind, until]) => h("li", {}, `${kind} until ${new Date(until * 1000).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })} `, h("button", { class: "btn ghost", onclick: () => void attempt(() => api.mute(c.id, kind, 0)).then(refresh) }, "Unmute")))),
      );
    return box;
  }

  private playtestBlock(c: Connection): HTMLElement {
    const title = String(c.config.title ?? c.name);
    if (this.playtests === null) {
      this.playtests = [];
      void api.playtests(title).then((p) => ((this.playtests = p), this.rerender())).catch(() => undefined);
    }
    const box = h("section", {}, h("h3", {}, "Playtests"));
    if (!this.playtests.length) return box.append(h("p", { class: "hint" }, "Nobody has played it yet. Press “Play it now”, or open a GitHub issue that asks for a test.")), box;
    for (const p of this.playtests) {
      const found = p.summary.findings ?? [];
      const open = this.openPlaytest === p.id;
      const fps = p.summary.performance?.fps_median;
      const item = h(
        "article",
        { class: `report ${open ? "open" : ""}` },
        h(
          "button",
          { class: "row-btn", "aria-expanded": String(open), onclick: () => ((this.openPlaytest = open ? null : p.id), this.rerender()) },
          h("span", { class: "row-main" }, h("span", { class: "row-title" }, `#${p.id} · ${p.mode === "auto" ? `${p.persona} bot` : "played by hand"}${p.replay_of ? ` (replay of #${p.replay_of})` : ""}`), h("span", { class: "row-meta" }, `${store.name(p.agent_id)} · ${p.seconds}s${fps ? ` · ${fps} fps` : ""} · ${ago(p.created_at)}`)),
          h("span", { class: `pill tone-${p.status === "failed" ? "brick" : found.length ? "honey" : "leaf"}` }, p.status === "failed" ? "Could not run" : found.length ? `${found.length} finding${found.length === 1 ? "" : "s"}` : "Clean"),
        ),
      );
      if (open) {
        const body = h("div", { class: "prose" });
        if (p.summary.error) body.append(h("p", {}, p.summary.error));
        for (const f of found)
          body.append(h("p", {}, h("span", { class: `pill tone-${f.severity === "S1" ? "brick" : f.severity === "S2" ? "honey" : "muted"}` }, f.severity), ` ${f.what}${f.count > 1 ? ` (×${f.count})` : ""}`, f.steps_before.length ? h("span", { class: "meta" }, `\nAfter: ${f.steps_before.join(" → ")}`) : null));
        const shots = p.summary.screenshots ?? [];
        if (shots.length)
          body.append(h("div", { class: "shots" }, ...shots.slice(0, 8).map((name) => h("a", { href: `/api/playtests/${p.id}/shots/${encodeURIComponent(name)}`, target: "_blank", rel: "noopener" }, h("img", { src: `/api/playtests/${p.id}/shots/${encodeURIComponent(name)}`, loading: "lazy", alt: `Screenshot ${name.replace(/\.png$/, "").replace(/-/g, " ")}` })))));
        if (!found.length && !p.summary.error) body.append(h("p", {}, `No problems seen across ${p.summary.coverage?.distinct_screens ?? "several"} different screens.`));
        item.append(body);
      }
      box.append(item);
    }
    return box;
  }

  // ---------------------------------------------------------------- people

  private loadUsers(): void {
    void attempt(api.users).then((u) => {
      this.users = u ?? [];
      this.rerender();
    });
  }

  private people(): HTMLElement {
    if (this.users === null) {
      this.users = [];
      this.loadUsers();
    }
    const box = h("div", {}, h("p", { class: "hint" }, "Everyone here can do everything in the office: approve, connect, add people. Add only people you would trust with that."));
    const me = store.user?.id;
    box.append(
      h(
        "ul",
        { class: "rows people" },
        ...this.users.map((u) => {
          const set = (patch: { disabled: boolean }) => void attempt(() => api.patchUser(u.id, patch), patch.disabled ? "Disabled. They were signed out." : "Enabled").then(() => this.loadUsers());
          const reset = () =>
            void attempt(() => api.resetUser(u.id)).then((r) => {
              if (!r) return;
              this.once = { title: `Temporary password for ${u.email}`, value: r.temporary_password, note: "Send it to them privately. They were signed out everywhere and must choose their own password at the next sign-in. It is not shown again." };
              this.loadUsers();
            });
          return h(
            "li",
            { class: "person-row" },
            h("span", { class: "avatar human", "aria-hidden": "true" }, (u.name || u.email).charAt(0).toUpperCase()),
            h(
              "span",
              { class: "row-main" },
              h("span", { class: "row-title" }, u.name, u.id === me ? h("span", { class: "meta" }, " (you)") : null),
              h("span", { class: "row-meta" }, `${u.email} · ${u.disabled ? "disabled" : u.must_change_password ? "has not chosen a password yet" : u.last_login_at ? `signed in ${ago(u.last_login_at)}` : "never signed in"}`),
            ),
            u.id === me
              ? null
              : h(
                  "span",
                  { class: "row-actions" },
                  h("button", { class: "btn ghost", onclick: reset }, "Reset password"),
                  h("button", { class: "btn ghost", onclick: () => set({ disabled: !u.disabled }) }, u.disabled ? "Enable" : "Disable"),
                  confirmButton("Remove", "Click again", () => void attempt(() => api.removeUser(u.id), "Removed").then(() => this.loadUsers())),
                ),
          );
        }),
      ),
    );
    const email = h("input", { type: "email", id: "nu-email", required: true, placeholder: "name@yesfig.com", value: this.newUser.email, autocapitalize: "none", spellcheck: "false", autocomplete: "off" });
    const name = h("input", { id: "nu-name", placeholder: "Their name", maxlength: 80, value: this.newUser.name, autocomplete: "off" });
    email.addEventListener("input", () => (this.newUser.email = email.value));
    name.addEventListener("input", () => (this.newUser.name = name.value));
    box.append(
      h("h3", {}, "Add a person"),
      h(
        "form",
        {
          class: "stack",
          onsubmit: (e: Event) => {
            e.preventDefault();
            void attempt(() => api.addUser(email.value.trim(), name.value.trim())).then((r) => {
              if (!r) return;
              this.newUser = { email: "", name: "" };
              this.once = { title: `Temporary password for ${r.user.email}`, value: r.temporary_password, note: "Send it to them privately, not in a group chat. They must choose their own password at first sign-in. It is not shown again." };
              this.loadUsers();
            });
          },
        },
        h("div", { class: "field" }, h("label", { for: "nu-email" }, "Email"), email),
        h("div", { class: "field" }, h("label", { for: "nu-name" }, "Name", h("span", { class: "meta" }, " (optional)")), name),
        h("div", { class: "actions" }, h("button", { class: "btn primary", type: "submit" }, icon("plus", 16), "Add person")),
      ),
    );
    return box;
  }
}
