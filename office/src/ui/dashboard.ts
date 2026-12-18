// The Reporter's dashboard: live numbers on the team's work, the written briefing, what needs a person,
// and the latest outputs. Numbers refresh as work moves; the briefing is written at set times each day.

import { staffApi } from "../api";
import type { Dashboard } from "../types";
import { ago, attempt, clear, h, money } from "./dom";
import { icon } from "./icons";
import { digest, markdown } from "./md";
import { pageHead, views, type PageView } from "./app";
import { face, statusPill } from "./staff";

const SVG = "http://www.w3.org/2000/svg";
const OPENED = "#3a86c8";
const DONE = "#8e4479";

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

/** A bar with 4px rounded top corners, square at the baseline. */
function bar(x: number, y: number, w: number, hgt: number): string {
  if (hgt <= 0) return "";
  const r = Math.min(4, w / 2, hgt);
  return `M${x},${y + hgt} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + hgt} Z`;
}

function day(iso: string, short = false): string {
  const d = new Date(`${iso}T12:00:00`);
  return d.toLocaleDateString(undefined, short ? { day: "numeric" } : { weekday: "short", month: "short", day: "numeric" });
}

/** "08:00" as "8 AM", "12:00" as "12 noon", "17:30" as "5:30 PM". */
function clock(t: string): string {
  const [hh, mm] = t.split(":").map(Number);
  if (hh === 12 && !mm) return "12 noon";
  const h12 = hh % 12 || 12;
  return `${h12}${mm ? `:${String(mm).padStart(2, "0")}` : ""} ${hh < 12 ? "AM" : "PM"}`;
}

/** The time zone's city, e.g. "America/Los_Angeles" as "Los Angeles". */
const city = (tz: string) => (tz.split("/").pop() ?? tz).replace(/_/g, " ");

/** When the Reporter writes, in words. */
function cadence(d: Pick<Dashboard, "briefing_schedule">): string {
  const s = d.briefing_schedule;
  if (!s?.times.length) return "No briefing times are set.";
  const times = s.times.map(clock);
  const list = times.length > 1 ? `${times.slice(0, -1).join(", ")} and ${times[times.length - 1]}` : times[0];
  return `The Reporter writes one every day at ${list} ${city(s.timezone)} time.`;
}

/** The next briefing time on the schedule's own clock, e.g. "Next Fri 8:00 AM Los Angeles". */
function nextBriefing(d: Pick<Dashboard, "briefing_schedule">): string {
  const s = d.briefing_schedule;
  if (!s?.next_at) return "";
  const when = new Date(s.next_at).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit", timeZone: s.timezone });
  return `Next ${when} ${city(s.timezone)}`;
}

export class DashboardView implements PageView {
  private data: Dashboard | null = null;
  private loading = false;
  private loadedAt = 0;
  private timer: number | undefined;

  changed(kind: string): boolean {
    if (["tickets", "staff", "reports", "approvals", "drafts", "office"].includes(kind)) {
      window.clearTimeout(this.timer);
      this.timer = window.setTimeout(() => void this.load(), 1200);
    }
    return false;
  }

  leave(): void {
    window.clearTimeout(this.timer);
  }

  private async load(): Promise<void> {
    this.loadedAt = Date.now();
    const d = await attempt(() => staffApi.dashboard());
    if (d) this.data = d;
    if (views().current === "dashboard") views().render();
  }

  render(root: HTMLElement): void {
    if (!this.loading && Date.now() - this.loadedAt > 3000) { // opened again: refresh, show the last copy meanwhile
      this.loading = true;
      void this.load().finally(() => (this.loading = false));
    }
    const d = this.data;
    root.append(
      pageHead(
        "Dashboard",
        `What the team did, what is stuck, and what needs you. Numbers are live. ${d ? cadence(d) : ""}`.trim(),
        h(
          "button",
          { class: "btn", disabled: !!d?.briefing_running, "data-tip": d ? `${cadence(d)} This writes one now and uses credits.` : "Ask the Reporter for a briefing now", onclick: () => void attempt(() => staffApi.briefNow(), "The Reporter is writing a briefing").then(() => this.load()) },
          icon("report", 16),
          d?.briefing_running ? "Writing the briefing…" : "Write a briefing now",
        ),
      ),
    );
    if (!d) return void root.append(h("p", { class: "empty" }, "Loading…"));
    const k = d.kpis;
    const tile = (label: string, value: string, tone = "", note = "") =>
      h("div", { class: `kpi ${tone}` }, h("span", { class: "kpi-label" }, label), h("span", { class: "kpi-value num" }, value), note ? h("span", { class: "kpi-note" }, note) : null);
    root.append(
      h(
        "div",
        { class: "kpis" },
        tile("Open", String(k.open)),
        tile("In progress", String(k.in_progress)),
        tile("Waiting on people", String(k.waiting_on_people), k.waiting_on_people ? "attention" : ""),
        tile("Blocked", String(k.blocked), k.blocked ? "danger" : ""),
        tile("Done today", String(k.done_today)),
        tile("Done in 7 days", String(k.done_7d)),
        tile("Spend today", money(k.spend_today_usd), "", `${money(k.spend_7d_usd)} in 7 days`),
      ),
    );
    const grid = h("div", { class: "dash-grid" });
    const left = h("div", { class: "stack-lg" });
    const right = h("div", { class: "stack-lg" });
    grid.append(left, right);
    root.append(grid);

    // briefing
    const brief = h("section", { class: "card briefing" }, h("div", { class: "card-head" }, face("plum", "REPORTER", 1.4), h("h3", { class: "card-title" }, "Briefing"), h("span", { class: "meta grow" }, d.briefing ? `written ${ago(d.briefing.created_at)}` : ""), h("span", { class: "pill tone-muted", "data-tip": cadence(d) }, icon("clock", 13), nextBriefing(d) || "No schedule")));
    if (d.briefing) brief.append(markdown(d.briefing.body_md, "md in-dash")); // the page already shows the live numbers and charts
    else brief.append(h("p", { class: "hint" }, `No briefing yet. ${cadence(d)} Or ask for one now with the button above.`));
    left.append(brief);

    // needs a person
    const need = h("section", { class: "card" }, h("h3", { class: "card-title" }, "Needs a person", h("span", { class: "count" }, String(d.attention.length))));
    if (!d.attention.length) need.append(h("p", { class: "hint" }, "Nothing is waiting on anyone."));
    else
      need.append(
        h(
          "ul",
          { class: "attention" },
          ...d.attention.map((a) =>
            h(
              "li",
              { class: `att att-${a.kind}` },
              h("span", { class: `pill ${a.kind === "blocked" || a.kind === "plugin" || a.kind === "hiring" ? "tone-brick" : "tone-honey"}` }, { blocked: "Blocked", question: "Question", approval: "Approval", drafts: "Drafts", hiring: "Hiring", plugin: "Plugin" }[a.kind] ?? a.kind),
              h("div", { class: "grow" }, h("strong", {}, a.ticket_id ? `#${a.ticket_id} ${a.title}` : a.title), h("span", { class: "meta block" }, [a.who, a.since ? ago(a.since) : ""].filter(Boolean).join(" · ")), a.detail ? h("span", { class: "hint block clamp2" }, a.detail) : null),
              this.action(a),
            ),
          ),
        ),
      );
    left.append(need);

    // flow chart
    right.append(this.flow(d));

    // team
    const team = h("section", { class: "card dash-team" }, h("h3", { class: "card-title" }, "By agent"));
    const table = h("table", { class: "team-table" }, h("thead", {}, h("tr", {}, ...["Agent", "Now", "Open", "Blocked", "Review", "Done 7d", "Spend 7d"].map((t, i) => h("th", { scope: "col", class: i > 1 ? "num" : "" }, t)))));
    const body = h("tbody", {});
    for (const a of d.agents)
      body.append(
        h(
          "tr",
          {},
          h("th", { scope: "row" }, h("span", { class: "person" }, face(a.fruit, a.id, 1), h("span", {}, h("strong", {}, a.name), h("span", { class: "meta block" }, a.position)))),
          h("td", {}, a.status === "employed" ? h("span", { class: `state st-${a.activity}` }, a.activity === "idle" ? "Available" : a.activity.replace("_", " ")) : statusPill(a.status)),
          h("td", { class: "num" }, String(a.open)),
          h("td", { class: `num ${a.blocked ? "bad" : ""}` }, String(a.blocked)),
          h("td", { class: "num" }, String(a.review)),
          h("td", { class: "num" }, String(a.done_7d)),
          h("td", { class: "num" }, money(a.spend_7d_usd)),
        ),
      );
    table.append(body);
    team.append(h("div", { class: "table-scroll" }, table));
    root.append(team);

    // outputs
    const outs = h("section", { class: "card" }, h("h3", { class: "card-title" }, "Latest outputs"));
    if (!d.outputs.length) outs.append(h("p", { class: "hint" }, "Nothing finished yet."));
    for (const o of d.outputs)
      outs.append(
        h(
          "article",
          { class: "output" },
          h("div", { class: "output-head" }, h("button", { class: "linkish", onclick: () => this.openTicket(o.ticket_id) }, `#${o.ticket_id} ${o.title}`), o.status === "review" ? h("span", { class: "pill tone-fig" }, "Ready for review") : null, o.relation ? h("span", { class: "pill tone-muted" }, { copy: "copy", handoff: "hand-off", approve: "approval" }[o.relation] ?? o.relation) : null),
          h("span", { class: "meta" }, `${o.who} · ${ago(o.at)}`),
          digest(o.result, "md small", 1, 220),
        ),
      );
    right.append(outs);
  }

  private openTicket(id: number): void {
    views().go("office");
    window.dispatchEvent(new CustomEvent("workforce:open-ticket", { detail: id }));
  }

  private action(a: Dashboard["attention"][number]): HTMLElement | null {
    if (a.ticket_id) return h("button", { class: "btn", onclick: () => this.openTicket(a.ticket_id!) }, "Open");
    if (a.kind === "approval" || a.kind === "drafts") return h("button", { class: "btn", onclick: () => (views().go("office"), window.dispatchEvent(new CustomEvent("workforce:approvals"))) }, "Review");
    if (a.kind === "hiring") return h("button", { class: "btn", onclick: () => views().go("staff") }, "Staff");
    if (a.kind === "plugin") return h("button", { class: "btn", onclick: () => views().go("plugins") }, "Plugins");
    return null;
  }

  /** Opened and finished per day over two weeks: paired bars, one axis, hover for the numbers. */
  private flow(d: Dashboard): HTMLElement {
    const card = h("section", { class: "card" });
    const total = d.flow.reduce((n, x) => n + x.opened + x.done, 0);
    card.append(
      h(
        "div",
        { class: "card-head" },
        h("h3", { class: "card-title" }, "Work in and out", h("span", { class: "count" }, "last 14 days")),
        h("span", { class: "legend grow" }, h("span", { class: "key" }, h("i", { style: `background:${OPENED}` }), "Opened"), h("span", { class: "key" }, h("i", { style: `background:${DONE}` }), "Done")),
      ),
    );
    if (!total) {
      card.append(h("p", { class: "hint" }, "No work opened or finished in the last two weeks."));
      return card;
    }
    const tip = h("div", { class: "chart-tip", role: "status", hidden: true });
    const wrap = h("div", { class: "chart-wrap" }, tip);
    // Drawn at the card's real width so tick text stays 11px; redrawn when the card resizes.
    const draw = (W: number) => {
      wrap.querySelector("svg")?.remove();
      const H = 190, padL = 26, padB = 22, padT = 10;
      const max = Math.max(1, ...d.flow.map((x) => Math.max(x.opened, x.done)));
      const step = max <= 4 ? 1 : Math.ceil(max / 4);
      const top = Math.ceil(max / step) * step;
      const plotH = H - padB - padT;
      const y = (v: number) => padT + plotH - (v / top) * plotH;
      const slot = (W - padL) / d.flow.length;
      const bw = Math.max(3, Math.min(14, (slot - 6) / 2));
      const chart = svg("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, class: "flow-chart", role: "img", "aria-label": `Tickets opened and done per day, last 14 days. ${total} movements in total.` });
      for (let v = 0; v <= top; v += step) {
        chart.append(svg("line", { x1: padL, x2: W, y1: y(v), y2: y(v), class: v === 0 ? "axis" : "grid" }));
        const t = svg("text", { x: padL - 6, y: y(v) + 4, "text-anchor": "end", class: "tick" });
        t.textContent = String(v);
        chart.append(t);
      }
      const every = slot < 26 ? 2 : 1;
      d.flow.forEach((x, i) => {
        const cx = padL + slot * i + slot / 2;
        const g = svg("g", { class: "day" });
        g.append(svg("rect", { x: cx - slot / 2, y: padT, width: slot, height: plotH, class: "hit" }));
        g.append(svg("path", { d: bar(cx - bw - 1, y(x.opened), bw, y(0) - y(x.opened)), fill: OPENED }), svg("path", { d: bar(cx + 1, y(x.done), bw, y(0) - y(x.done)), fill: DONE }));
        if ((d.flow.length - 1 - i) % every === 0) {
          const t = svg("text", { x: cx, y: H - 5, "text-anchor": "middle", class: "tick" });
          t.textContent = day(x.day, true);
          g.append(t);
        }
        g.addEventListener("pointerenter", () => {
          tip.hidden = false;
          clear(tip);
          tip.append(h("strong", {}, day(x.day)), h("span", {}, h("i", { style: `background:${OPENED}` }), `Opened ${x.opened}`), h("span", {}, h("i", { style: `background:${DONE}` }), `Done ${x.done}`));
          tip.style.left = `${cx.toFixed(0)}px`;
          tip.style.transform = cx < W * 0.2 ? "translateX(0)" : cx > W * 0.8 ? "translateX(-100%)" : "translateX(-50%)";
          g.classList.add("on");
        });
        g.addEventListener("pointerleave", () => ((tip.hidden = true), g.classList.remove("on")));
        chart.append(g);
      });
      wrap.prepend(chart);
    };
    let lastW = 0;
    new ResizeObserver(([e]) => {
      const w = Math.floor(e.contentRect.width);
      if (w > 0 && w !== lastW) draw((lastW = w));
    }).observe(wrap);
    const rows = d.flow.map((x) => h("tr", {}, h("th", { scope: "row" }, day(x.day)), h("td", { class: "num" }, String(x.opened)), h("td", { class: "num" }, String(x.done))));
    card.append(
      wrap,
      h("details", { class: "table-view" }, h("summary", {}, "Show as a table"), h("table", { class: "team-table" }, h("thead", {}, h("tr", {}, h("th", {}, "Day"), h("th", { class: "num" }, "Opened"), h("th", { class: "num" }, "Done"))), h("tbody", {}, ...rows))),
    );
    return card;
  }
}
