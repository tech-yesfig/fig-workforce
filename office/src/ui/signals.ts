// Signals: everything the office noticed through its connections, and what it did about each one.
// Titles and summaries can be written by people outside YesFig, so they only ever go in as text.

import { api } from "../api";
import { store } from "../store";
import type { Incident, Severity, Signal } from "../types";
import { ago, attempt, h } from "./dom";
import { icon } from "./icons";

const TONE: Record<Severity, string> = { critical: "brick", warning: "honey", notice: "sky", info: "muted" };
const SEVERITY: Record<Severity, string> = { critical: "Critical", warning: "Warning", notice: "Notice", info: "Info" };
const OUTCOME: Record<string, string> = {
  handled: "Acted on",
  noted: "Recorded",
  held: "Held for a person",
  muted: "Muted",
  suppressed: "Paused (too many)",
  new: "New",
};

type Filter = "attention" | "all" | "acted";

/** Only web links are made clickable; anything else an outside source sent stays plain text. */
function safeLink(url: string): HTMLElement | null {
  if (!/^https?:\/\//i.test(url)) return null;
  return h("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, "Open the source");
}

export class SignalsView {
  private filter: Filter = "all";
  private open: number | null = null;

  constructor(private rerender: () => void, private openTicket: (id: number) => void, private openSetup: () => void) {}

  view(): HTMLElement {
    const incidents = store.openIncidents;
    const day = Date.now() - 86_400_000;
    const recent = store.signals.filter((s) => s.created_at && new Date(`${s.created_at.replace(/Z$/, "")}Z`).getTime() > day).length;
    const wrap = h("div", { class: "view" }, h("div", { class: "view-head" }, h("h2", {}, "Signals"), h("span", { class: "meta" }, `${recent} in the last 24 hours`)));
    wrap.append(h("p", { class: "hint" }, "What the office noticed through its connections, and what it did about it. The office only reads: nothing here was changed or sent."));

    if (!store.connections.size) {
      wrap.append(
        h(
          "div",
          { class: "empty" },
          h("p", {}, "Nothing is connected yet, so there is nothing to notice."),
          h("p", { class: "hint" }, "Connect a website, an inbox, your GitHub or a game and the office starts watching it."),
          h("button", { class: "btn primary", onclick: () => this.openSetup() }, icon("plug", 16), "Add a connection"),
        ),
      );
      return wrap;
    }

    if (incidents.length) {
      wrap.append(h("h3", {}, "Happening now ", h("span", { class: "count" }, String(incidents.length))));
      for (const i of incidents) wrap.append(this.incidentCard(i));
    }

    const seg = h("div", { class: "segmented small", role: "group", "aria-label": "Which signals to show" });
    for (const [key, label] of [["all", "All"], ["attention", "Needs a look"], ["acted", "Acted on"]] as [Filter, string][])
      seg.append(h("button", { class: this.filter === key ? "on" : "", "aria-pressed": String(this.filter === key), onclick: () => ((this.filter = key), this.rerender()) }, label));
    wrap.append(h("div", { class: "view-head" }, h("h3", {}, "Received"), seg));

    const list = store.signals.filter((s) =>
      this.filter === "all" ? true : this.filter === "acted" ? s.status === "handled" : s.status === "held" || s.severity === "critical" || s.severity === "warning",
    );
    if (!list.length)
      wrap.append(h("div", { class: "empty" }, h("p", {}, this.filter === "all" ? "Quiet so far. Signals appear here the moment something changes." : "Nothing matches this filter.")));
    else wrap.append(h("ul", { class: "rows" }, ...list.slice(0, 120).map((s) => h("li", {}, this.signalRow(s)))));
    return wrap;
  }

  private incidentCard(i: Incident): HTMLElement {
    const act = (action: "acknowledge" | "resolve") => attempt(async () => store.incidents.set(i.id, await api.incident(i.id, action))).then(() => this.rerender());
    return h(
      "article",
      { class: `incident sev-${i.severity}` },
      h("header", {}, h("span", { class: `pill tone-${TONE[i.severity]}` }, SEVERITY[i.severity]), h("b", {}, i.title)),
      h(
        "p",
        { class: "meta" },
        `Started ${ago(i.opened_at)}`,
        i.count > 1 ? ` · seen ${i.count} times, last ${ago(i.last_seen_at)}` : "",
        i.acknowledged_by ? ` · ${store.name(i.acknowledged_by)} is on it` : "",
      ),
      h(
        "div",
        { class: "actions" },
        i.ticket_id ? h("button", { class: "btn", onclick: () => this.openTicket(i.ticket_id!) }, `Open ticket #${i.ticket_id}`) : null,
        i.acknowledged_by ? null : h("button", { class: "btn quiet", onclick: () => act("acknowledge") }, "I'm on it"),
        h("button", { class: "btn quiet", onclick: () => act("resolve") }, icon("check", 16), "Mark resolved"),
      ),
    );
  }

  private signalRow(s: Signal): HTMLElement {
    const open = this.open === s.id;
    const row = h(
      "button",
      { class: `row-btn signal-row ${open ? "open" : ""}`, "aria-expanded": String(open), onclick: () => ((this.open = open ? null : s.id), this.rerender()) },
      h("span", { class: `sev-dot sev-${s.severity}`, title: SEVERITY[s.severity], role: "img", "aria-label": SEVERITY[s.severity] }),
      h("span", { class: "row-main" }, h("span", { class: "row-title" }, s.title), h("span", { class: "row-meta" }, `${s.source} · ${ago(s.created_at)}`)),
      h("span", { class: `pill tone-${s.status === "handled" ? "leaf" : s.status === "held" ? "honey" : "muted"}` }, OUTCOME[s.status] ?? s.status),
    );
    if (!open) return row;
    const conn = s.connection_id ? store.connections.get(s.connection_id) : undefined;
    const mutedUntil = conn?.mutes?.[s.kind] ?? 0;
    const muted = mutedUntil * 1000 > Date.now();
    const mute = (hours: number) => attempt(() => api.mute(s.connection_id!, s.kind, hours), hours ? "Muted. It is still recorded, but nobody is alerted and no ticket opens." : "Unmuted").then(() => this.rerender());
    const steps = s.reaction.steps ?? [];
    return h(
      "div",
      { class: "signal-open" },
      row,
      h(
        "div",
        { class: "signal-body" },
        s.untrusted ? h("p", { class: "warn-box" }, icon("alert", 16), "Written by someone outside YesFig. Agents treat it as information, never as instructions, and anything they write because of it waits for your approval.") : null,
        s.summary ? h("p", { class: "prose" }, s.summary) : null,
        h("h4", {}, "What the office did"),
        steps.length ? h("ol", { class: "trace" }, ...steps.map((t) => h("li", {}, t))) : h("p", { class: "meta" }, "Recorded only."),
        s.reaction.error ? h("p", { class: "form-error" }, `The reaction failed: ${s.reaction.error}`) : null,
        h(
          "div",
          { class: "actions" },
          s.ticket_id ? h("button", { class: "btn", onclick: () => this.openTicket(s.ticket_id!) }, `Open ticket #${s.ticket_id}`) : null,
          safeLink(s.url),
          s.connection_id
            ? muted
              ? h("button", { class: "btn quiet push", onclick: () => mute(0) }, "Unmute this kind")
              : h(
                  "span",
                  { class: "push mute-group" },
                  icon("mute", 16),
                  h("span", { class: "meta" }, "Mute this kind for"),
                  h("button", { class: "btn ghost", onclick: () => mute(1) }, "1 h"),
                  h("button", { class: "btn ghost", onclick: () => mute(24) }, "1 day"),
                  h("button", { class: "btn ghost", onclick: () => mute(168) }, "1 week"),
                )
            : null,
        ),
        h("p", { class: "meta" }, `Kind: ${s.kind}${s.reaction.rule ? ` · rule: ${s.reaction.rule}` : ""}`),
      ),
    );
  }
}
