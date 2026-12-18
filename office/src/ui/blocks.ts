// Visual blocks inside agent reports. The API stores reports as markdown with fenced blocks whose language names
// the block (```summary, ```kpis, ```decisions, ```findings, ```chart, ```table) and whose body is JSON (see
// api/src/workforce/reportfmt.py). Each is drawn here so a report reads in seconds: a status line, number tiles,
// decision cards with actions, a findings list, charts and tables with status chips and links. Everything is built
// with textContent.

import { api } from "../api";
import { store } from "../store";
import { attempt, h, toast } from "./dom";

export const BLOCKS = new Set(["summary", "kpis", "decisions", "findings", "chart", "table"]);

// Categorical order, checked for colour-blind separation on the card surface. Slot 2 is below 3:1 contrast,
// so every chart also has a legend, direct values on hover and a table view.
const SERIES = ["#3a86c8", "#c98a1b", "#8e4479", "#4f8a3a"];
const SVG = "http://www.w3.org/2000/svg";

type Level = "good" | "watch" | "bad" | "unknown";
interface Kpi { label: string; value: string | number; target?: string; status?: Level; note?: string }
interface Decision { title: string; why?: string; recommended?: string; options?: string[]; priority?: string; ticket_id?: number | null; approval_id?: number | null }
interface Finding { title: string; priority?: string; confidence?: string; evidence?: string; next_step?: string }
type Cell = string | number | { text: string; status?: Level };
interface TableRow { cells: Cell[]; ticket_id?: number; approval_id?: number; agent_id?: string }
interface Table { title?: string; columns: string[]; rows: TableRow[]; live?: boolean }
interface Chart { type: "bar" | "line" | "donut"; title?: string; unit?: string; labels: string[]; series: { name: string; values: number[] }[] }

const LEVEL: Record<Level, string> = { good: "Good", watch: "Watch", bad: "Needs action", unknown: "Not measured" };
const STATUS: Record<string, [string, string]> = { on_track: ["On track", "good"], watch: ["Watch", "watch"], off_track: ["Off track", "bad"] };
const PRIO: Record<string, number> = { high: 0, medium: 1, low: 2 };

/** Draw one block, or null if its JSON is broken (the caller then shows it as code). */
export function renderBlock(kind: string, raw: string): HTMLElement | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (kind === "summary" && data && typeof data === "object") return summary(data as { text: string; status?: string });
  if (kind === "kpis" && Array.isArray(data)) return kpis(data as Kpi[]);
  if (kind === "decisions" && Array.isArray(data)) return decisions(data as Decision[]);
  if (kind === "findings" && Array.isArray(data)) return findings(data as Finding[]);
  if (kind === "chart" && data && typeof data === "object") return chart(data as Chart);
  if (kind === "table" && data && typeof data === "object" && Array.isArray((data as Table).rows)) return table2(data as Table);
  return null;
}

/** The first summary block of a report, for list rows. */
export function reportSummary(md: string): { text: string; status: string } | null {
  const m = /```summary\n(.*?)\n```/s.exec(md || "");
  if (!m) return null;
  try {
    const d = JSON.parse(m[1]);
    return { text: String(d.text ?? ""), status: String(d.status ?? "") };
  } catch {
    return null;
  }
}

export function statusPill(status: string): HTMLElement | null {
  const s = STATUS[status];
  return s ? h("span", { class: `rb-status lv-${s[1]}` }, h("i", { "aria-hidden": "true" }), s[0]) : null;
}

function summary(d: { text: string; status?: string }): HTMLElement {
  return h("div", { class: "rb-summary" }, statusPill(d.status ?? ""), h("p", {}, d.text));
}

function kpis(list: Kpi[]): HTMLElement {
  return h(
    "div",
    { class: "rb-kpis" },
    ...list.map((k) => {
      const lv = (k.status ?? "unknown") as Level;
      const measured = !(lv === "unknown" && /not measured|n\/a|unknown|—/i.test(String(k.value)));
      return h(
        "div",
        { class: `rb-kpi lv-${lv}` },
        h("span", { class: "rb-kpi-label" }, k.label),
        h("span", { class: `rb-kpi-value num ${measured ? "" : "muted"}` }, measured ? String(k.value) : "—"),
        h(
          "span",
          { class: "rb-kpi-foot" },
          lv !== "unknown" || !measured ? h("span", { class: `rb-chip lv-${lv}` }, measured ? LEVEL[lv] : "Not measured") : null,
          k.target ? h("span", { class: "meta" }, `target ${k.target}`) : null,
        ),
        k.note ? h("span", { class: "rb-kpi-note" }, k.note) : null,
      );
    }),
  );
}

const dismissKey = (title: string) => `wf.dismissed.${title.toLowerCase().replace(/\s+/g, " ").slice(0, 120)}`;

function decisions(list: Decision[]): HTMLElement {
  const wrap = h("div", { class: "rb-decisions" });
  const filter = priorityFilter(list, wrap);
  const draw = () => {
    wrap.replaceChildren(
      ...[...list]
        .sort((a, b) => (PRIO[a.priority ?? "medium"] ?? 1) - (PRIO[b.priority ?? "medium"] ?? 1))
        .map((d) => {
          const key = dismissKey(d.title);
          if (localStorage.getItem(key))
            return h(
              "div",
              { class: "rb-decision dismissed" },
              h("span", { class: "meta" }, `Dismissed: ${d.title}`),
              h("button", { class: "btn ghost small", onclick: () => (localStorage.removeItem(key), draw()) }, "Undo"),
            );
          const make = h("button", { class: "btn primary small", "data-tip": "File this as a request. The Officer routes it to the right agent." }, "Make it a request");
          make.addEventListener("click", async () => {
            const text = [d.title, d.why && `Why: ${d.why}`, d.recommended && `Recommended: ${d.recommended}`, "From a report decision."].filter(Boolean).join("\n\n");
            const t = await attempt(() => api.intake(text, d.priority === "high" ? "high" : "normal", store.me));
            if (t) {
              localStorage.setItem(key + ".filed", String(t.id));
              toast(`Request #${t.id} filed`);
              draw();
            }
          });
          const filed = localStorage.getItem(key + ".filed");
          return h(
            "article",
            { class: `rb-decision pr-${d.priority ?? "medium"}` },
            h("div", { class: "rb-dhead" }, h("span", { class: `rb-chip pr-${d.priority ?? "medium"}` }, d.priority ?? "medium"), h("strong", {}, d.title)),
            d.why ? h("p", { class: "rb-why" }, d.why) : null,
            d.recommended ? h("p", { class: "rb-rec" }, h("span", {}, "Recommended"), d.recommended) : null,
            d.options?.length ? h("div", { class: "chips" }, ...d.options.map((o) => h("span", { class: "chip" }, o))) : null,
            h(
              "div",
              { class: "actions tight" },
              d.approval_id
                ? h("button", { class: "btn primary small", "data-tip": "Open the approval waiting on this decision", onclick: () => openApprovals() }, "Review approval")
                : null,
              d.ticket_id
                ? h("button", { class: "btn small", "data-tip": "Open the request this is about", onclick: () => openTicket(d.ticket_id!) }, `Open #${d.ticket_id}`)
                : d.approval_id
                  ? null
                  : filed
                  ? h("button", { class: "btn small", "data-tip": "Open the request filed from this decision", onclick: () => openTicket(Number(filed)) }, `Filed as #${filed}`)
                  : make,
              h("button", { class: "btn ghost small", "data-tip": "Hide it on this browser. Undo is one click.", onclick: () => (localStorage.setItem(key, "dismissed"), draw()) }, "Dismiss"),
            ),
          );
        }),
    );
  };
  draw();
  return filter ? h("div", {}, filter, wrap) : wrap;
}

function openTicket(id: number): void {
  window.dispatchEvent(new CustomEvent("wf:open-ticket", { detail: id }));
}

function openApprovals(): void {
  window.dispatchEvent(new CustomEvent("wf:open-approvals"));
}

/**
 * Filter chips above a list, one per value present, shown only when the list is long enough to need them.
 * `onPick` gets the chosen value, or "" when "All" (or the chosen chip again) clears the filter.
 */
function filterBar(values: { key: string; label: string; count: number }[], onPick: (key: string) => void): HTMLElement {
  let current = "";
  const bar = h("div", { class: "rb-filter", role: "toolbar", "aria-label": "Filter" });
  const draw = () =>
    bar.replaceChildren(
      ...[{ key: "", label: "All", count: values.reduce((a, v) => a + v.count, 0) }, ...values].map((v) =>
        h(
          "button",
          {
            class: `fchip${current === v.key ? " on" : ""}`,
            "aria-pressed": String(current === v.key),
            onclick: () => {
              current = current === v.key ? "" : v.key;
              onPick(current);
              draw();
            },
          },
          v.label,
          h("span", { class: "fcount num" }, String(v.count)),
        ),
      ),
    );
  draw();
  return bar;
}

const PRIO_LABEL: Record<string, string> = { high: "High", medium: "Medium", low: "Low" };

/** Priority chips over a list of items that carry a pr-<priority> class. */
function priorityFilter(list: { priority?: string }[], target: HTMLElement): HTMLElement | null {
  if (list.length < 4) return null;
  const counts = new Map<string, number>();
  for (const x of list) counts.set(x.priority ?? "medium", (counts.get(x.priority ?? "medium") ?? 0) + 1);
  if (counts.size < 2) return null;
  const values = ["high", "medium", "low"].filter((k) => counts.has(k)).map((k) => ({ key: k, label: PRIO_LABEL[k], count: counts.get(k)! }));
  return filterBar(values, (key) => {
    for (const el of target.children) (el as HTMLElement).hidden = !!key && !el.classList.contains(`pr-${key}`);
  });
}

const cellText = (c: Cell) => (typeof c === "object" && c ? c.text : String(c ?? ""));
const cellLevel = (c: Cell): Level | null => (typeof c === "object" && c && c.status ? c.status : null);

/** A table block: status cells become chips, linked rows get an action, long tables get status filters. */
function table2(t: Table): HTMLElement {
  const statusCol = t.columns.findIndex((_, i) => t.rows.some((r) => cellLevel(r.cells[i]) !== null));
  const linked = t.rows.some((r) => r.ticket_id || r.approval_id);
  const body = h(
    "tbody",
    {},
    ...t.rows.map((r) => {
      const lv = statusCol >= 0 ? cellLevel(r.cells[statusCol]) : null;
      return h(
        "tr",
        { "data-level": lv ?? "" },
        ...t.columns.map((_, i) => {
          const c = r.cells[i] ?? "";
          const level = cellLevel(c);
          if (level) return h("td", {}, h("span", { class: `rb-chip lv-${level}` }, cellText(c)));
          return h("td", { class: typeof c === "number" ? "num" : "" }, typeof c === "number" ? fmt(c) : cellText(c));
        }),
        linked
          ? h(
              "td",
              { class: "rb-act" },
              r.approval_id
                ? h("button", { class: "btn small", onclick: () => openApprovals() }, "Review")
                : r.ticket_id
                  ? h("button", { class: "btn small", "data-tip": `Open request #${r.ticket_id}`, onclick: () => openTicket(r.ticket_id!) }, "Open")
                  : null,
            )
          : null,
      );
    }),
  );
  let filter: HTMLElement | null = null;
  if (statusCol >= 0 && t.rows.length >= 6) {
    const counts = new Map<string, number>();
    for (const r of t.rows) {
      const l = cellLevel(r.cells[statusCol]);
      if (l) counts.set(l, (counts.get(l) ?? 0) + 1);
    }
    if (counts.size > 1)
      filter = filterBar(
        (["bad", "watch", "good", "unknown"] as Level[]).filter((k) => counts.has(k)).map((k) => ({ key: k, label: LEVEL[k], count: counts.get(k)! })),
        (key) => {
          for (const tr of body.children) (tr as HTMLElement).hidden = !!key && (tr as HTMLElement).dataset.level !== key;
        },
      );
  }
  return h(
    "section",
    { class: `rb-table${t.live ? " rb-live" : ""}` },
    t.title ? h("h4", { class: "rb-table-title" }, t.title, h("span", { class: "count num" }, String(t.rows.length))) : null,
    filter,
    h(
      "div",
      { class: "md-table" },
      h("table", {}, h("thead", {}, h("tr", {}, ...t.columns.map((c) => h("th", { scope: "col" }, c)), linked ? h("th", { "aria-label": "Action" }) : null)), body),
    ),
  );
}

function findings(list: Finding[]): HTMLElement {
  const sorted = [...list].sort((a, b) => (PRIO[a.priority ?? "medium"] ?? 1) - (PRIO[b.priority ?? "medium"] ?? 1));
  const el = h(
    "div",
    { class: "rb-findings", role: "list" },
    ...sorted.map((f) =>
      h(
        "details",
        { class: `rb-finding pr-${f.priority ?? "medium"}`, role: "listitem" },
        h(
          "summary",
          {},
          h("span", { class: `rb-chip pr-${f.priority ?? "medium"}` }, f.priority ?? "medium"),
          h("span", { class: "rb-ftitle" }, f.title),
          f.confidence ? h("span", { class: "meta" }, f.confidence) : null,
        ),
        f.evidence ? h("p", {}, h("span", { class: "rb-k" }, "Evidence"), f.evidence) : null,
        f.next_step ? h("p", {}, h("span", { class: "rb-k" }, "Next step"), f.next_step) : null,
      ),
    ),
  );
  const filter = priorityFilter(sorted, el);
  return filter ? h("div", {}, filter, el) : el;
}

// ---------------------------------------------------------------- charts

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, ...kids: (SVGElement | string)[]): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  for (const c of kids) el.append(c);
  return el;
}

const fmt = (v: number, unit = "") => `${Number.isInteger(v) ? v : v.toFixed(1)}${unit}`;

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 2.5, 5, 10].find((m) => m * p >= v) ?? 10) * p;
}

function chart(c: Chart): HTMLElement {
  const series = c.series.slice(0, SERIES.length);
  const plot = h("div", { class: "rb-plot" });
  let asTable = false;
  const toggle = h("button", { class: "btn ghost small", "aria-pressed": "false", "data-tip": "Show the numbers as a table" }, "Table");
  const legend =
    c.type === "donut"
      ? null
      : series.length > 1
        ? h("div", { class: "legend" }, ...series.map((s, i) => h("span", { class: "key" }, h("i", { style: `background:${SERIES[i]}` }), s.name)))
        : null;
  const fig = h("figure", { class: "rb-chart" }, h("div", { class: "rb-chart-head" }, h("figcaption", {}, c.title || ""), toggle), legend, plot);
  const draw = () => {
    plot.replaceChildren();
    if (asTable) return plot.append(table(c, series));
    const w = Math.max(260, plot.clientWidth || 520);
    // A handful of named categories (agents, pages) reads better as horizontal bars with the full name beside each
    // bar; dates and other ordered labels keep vertical bars so time runs left to right.
    const ordered = c.labels.every((l) => /^[\d$€£#.:/-]/.test(l.trim()));
    const longNames = c.labels.length <= 10 && !ordered;
    plot.append(c.type === "donut" ? donut(c, w) : c.type === "line" ? line(c, series, w) : longNames ? hbars(c, series) : bars(c, series, w));
  };
  toggle.addEventListener("click", () => {
    asTable = !asTable;
    toggle.textContent = asTable ? "Chart" : "Table";
    toggle.setAttribute("aria-pressed", String(asTable));
    draw();
  });
  let lastW = 0;
  new ResizeObserver(() => {
    const w = plot.clientWidth;
    if (w && Math.abs(w - lastW) > 8) {
      lastW = w;
      draw();
    }
  }).observe(plot);
  queueMicrotask(draw);
  return fig;
}

function table(c: Chart, series: Chart["series"]): HTMLElement {
  return h(
    "div",
    { class: "md-table" },
    h(
      "table",
      {},
      h("thead", {}, h("tr", {}, h("th", {}, ""), ...series.map((s) => h("th", {}, s.name)))),
      h("tbody", {}, ...c.labels.map((l, i) => h("tr", {}, h("th", {}, l), ...series.map((s) => h("td", { class: "num" }, fmt(s.values[i] ?? 0, c.unit)))))),
    ),
  );
}

/** Axis top: a round number; for whole-number data, an even whole number so the middle tick is whole too. */
function axisMax(values: number[]): number {
  const top = Math.max(0, ...values);
  if (values.every((v) => Number.isInteger(v))) {
    const m = Math.max(2, Math.ceil(niceMax(top)));
    return m % 2 ? m + 1 : m;
  }
  return niceMax(top);
}

function frame(w: number, H: number, max: number, unit: string) {
  const pad = { l: 34, r: 8, t: 8, b: 26 };
  const g = svg("svg", { width: w, height: H, viewBox: `0 0 ${w} ${H}`, class: "rb-svg", role: "img" });
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  for (const f of [0, 0.5, 1]) {
    g.append(svg("line", { x1: pad.l, x2: w - pad.r, y1: y(max * f), y2: y(max * f), class: f ? "grid" : "axis" }));
    g.append(svg("text", { x: pad.l - 6, y: y(max * f) + 4, "text-anchor": "end", class: "tick" }, fmt(max * f, unit)));
  }
  return { g, pad, y };
}

function xTicks(g: SVGSVGElement, labels: string[], x: (i: number) => number, H: number, w: number) {
  const every = Math.max(1, Math.ceil(labels.length / Math.max(2, Math.floor(w / 64))));
  labels.forEach((l, i) => {
    if (i % every === 0 || i === labels.length - 1)
      g.append(svg("text", { x: x(i), y: H - 8, "text-anchor": "middle", class: "tick" }, l.length > 12 ? l.slice(0, 11) + "…" : l));
  });
}

const tipFor = (c: Chart, series: Chart["series"], i: number) => `${c.labels[i]}: ${series.map((s) => `${s.name} ${fmt(s.values[i] ?? 0, c.unit)}`).join(", ")}`;

function bars(c: Chart, series: Chart["series"], w: number): SVGSVGElement {
  const H = 200;
  const max = axisMax(series.flatMap((s) => s.values));
  const { g, pad, y } = frame(w, H, max, c.unit ?? "");
  const n = c.labels.length;
  const slot = (w - pad.l - pad.r) / n;
  const bw = Math.max(3, Math.min(22, (slot * 0.7 - 2 * (series.length - 1)) / series.length));
  const x = (i: number) => pad.l + slot * i + slot / 2;
  for (let i = 0; i < n; i++) {
    const group = svg("g", { class: "rb-hit", "data-tip": tipFor(c, series, i) });
    group.append(svg("rect", { x: pad.l + slot * i, y: pad.t, width: slot, height: H - pad.t - pad.b, class: "hitbox" }));
    const total = series.length * bw + (series.length - 1) * 2;
    series.forEach((s, j) => {
      const v = s.values[i] ?? 0;
      const top = y(v);
      const hgt = Math.max(v > 0 ? 2 : 0, y(0) - top);
      const bx = x(i) - total / 2 + j * (bw + 2);
      // Rounded at the data end only: a path with a 4px radius on the top corners, square at the baseline.
      const r = Math.min(4, bw / 2, hgt);
      group.append(
        svg("path", {
          d: `M${bx},${y(0)} V${y(0) - hgt + r} Q${bx},${y(0) - hgt} ${bx + r},${y(0) - hgt} H${bx + bw - r} Q${bx + bw},${y(0) - hgt} ${bx + bw},${y(0) - hgt + r} V${y(0)} Z`,
          fill: SERIES[j],
        }),
      );
    });
    g.append(group);
  }
  xTicks(g, c.labels, x, H, w);
  g.setAttribute("aria-label", c.title || "Bar chart");
  return g;
}

function hbars(c: Chart, series: Chart["series"]): HTMLElement {
  const max = Math.max(1e-9, ...series.flatMap((s) => s.values));
  return h(
    "div",
    { class: "rb-hbars", role: "img", "aria-label": c.title || "Bar chart" },
    ...c.labels.map((l, i) =>
      h(
        "div",
        { class: "rb-hrow", "data-tip": tipFor(c, series, i) },
        h("span", { class: "rb-hlabel" }, l),
        h(
          "span",
          { class: "rb-hbar-set" },
          ...series.map((s, j) =>
            h(
              "span",
              { class: "rb-hbar-line" },
              h("i", { style: `width:calc((100% - 48px) * ${Math.max((s.values[i] ?? 0) > 0 ? 0.006 : 0, (s.values[i] ?? 0) / max).toFixed(4)});background:${SERIES[j]}` }),
              h("b", { class: "num" }, fmt(s.values[i] ?? 0, c.unit)),
            ),
          ),
        ),
      ),
    ),
  );
}

function line(c: Chart, series: Chart["series"], w: number): SVGSVGElement {
  const H = 200;
  const max = axisMax(series.flatMap((s) => s.values));
  const { g, pad, y } = frame(w, H, max, c.unit ?? "");
  const n = c.labels.length;
  const x = (i: number) => (n === 1 ? (pad.l + w - pad.r) / 2 : pad.l + ((w - pad.l - pad.r) * i) / (n - 1));
  series.forEach((s, j) => {
    g.append(svg("polyline", { points: s.values.map((v, i) => `${x(i)},${y(v ?? 0)}`).join(" "), fill: "none", stroke: SERIES[j], "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }));
  });
  for (let i = 0; i < n; i++) {
    const half = n === 1 ? (w - pad.l - pad.r) / 2 : (w - pad.l - pad.r) / (n - 1) / 2;
    const group = svg("g", { class: "rb-hit", "data-tip": tipFor(c, series, i) });
    group.append(svg("rect", { x: x(i) - half, y: pad.t, width: half * 2, height: H - pad.t - pad.b, class: "hitbox" }));
    series.forEach((s, j) => group.append(svg("circle", { cx: x(i), cy: y(s.values[i] ?? 0), r: 4, fill: SERIES[j], class: "dot", stroke: "#fffcf6", "stroke-width": 2 })));
    g.append(group);
  }
  xTicks(g, c.labels, x, H, w);
  g.setAttribute("aria-label", c.title || "Line chart");
  return g;
}

function donut(c: Chart, w: number): HTMLElement {
  const s = c.series[0];
  let items = c.labels.map((l, i) => ({ l, v: Math.max(0, s.values[i] ?? 0) })).sort((a, b) => b.v - a.v);
  if (items.length > SERIES.length) items = [...items.slice(0, SERIES.length - 1), { l: "Other", v: items.slice(SERIES.length - 1).reduce((a, b) => a + b.v, 0) }];
  const total = items.reduce((a, b) => a + b.v, 0) || 1;
  const R = 70;
  const r = 46;
  const g = svg("svg", { width: 160, height: 160, viewBox: "-80 -80 160 160", class: "rb-svg", role: "img", "aria-label": c.title || "Donut chart" });
  let a0 = -Math.PI / 2;
  items.forEach((it, i) => {
    const a1 = a0 + (it.v / total) * Math.PI * 2;
    const gap = items.length > 1 ? 0.02 : 0;
    const p = (a: number, rad: number) => `${Math.cos(a) * rad},${Math.sin(a) * rad}`;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    if (it.v > 0)
      g.append(
        svg("path", {
          d: it.v >= total ? `M0,${-R} A${R},${R} 0 1 1 -0.01,${-R} L-0.01,${-r} A${r},${r} 0 1 0 0,${-r} Z` : `M${p(a0 + gap, R)} A${R},${R} 0 ${large} 1 ${p(a1 - gap, R)} L${p(a1 - gap, r)} A${r},${r} 0 ${large} 0 ${p(a0 + gap, r)} Z`,
          fill: SERIES[i],
          "data-tip": `${it.l}: ${fmt(it.v, c.unit)} (${Math.round((it.v / total) * 100)}%)`,
        }),
      );
    a0 = a1;
  });
  g.append(svg("text", { x: 0, y: 6, "text-anchor": "middle", class: "rb-donut-total" }, fmt(total === 1 && !items.some((x) => x.v) ? 0 : total, c.unit)));
  return h(
    "div",
    { class: "rb-donut", style: `--w:${w}px` },
    g,
    h("ul", { class: "rb-donut-keys" }, ...items.map((it, i) => h("li", {}, h("i", { style: `background:${SERIES[i]}` }), h("span", {}, it.l), h("strong", { class: "num" }, fmt(it.v, c.unit))))),
  );
}
