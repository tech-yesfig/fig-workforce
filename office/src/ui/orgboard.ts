// The org board: connect two agents with an action word. The arrow points the way output moves, and the
// behaviour says what the receiver does with it: gets a copy, continues the work, or must approve it first.

import { staffApi } from "../api";
import type { Relationship, StaffMember } from "../types";
import { attempt, h, toast } from "./dom";
import { icon } from "./icons";
import { sheet } from "./md";
import { picker } from "./picker";
import { pageHead, views, type PageView } from "./app";
import { BEHAVIOR, face, lineSentence } from "./staff";

const SVG = "http://www.w3.org/2000/svg";
const W = 1100;
const H = 620;
const NW = 176;
const NH = 58;
const SUGGEST: Record<string, string[]> = {
  copy: ["reports to", "informs", "sends findings to", "keeps in the loop"],
  handoff: ["hands off to", "passes work to", "escalates to"],
  approve: ["validates", "reviews", "approves", "signs off"],
};

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

export class OrgBoardView implements PageView {
  private staff: StaffMember[] | null = null;
  private lines: Relationship[] = [];
  private loading = false;
  private loadedAt = 0;
  private connecting: string | null | false = false; // false = off, null = pick the first agent, id = pick the second
  private pos = new Map<string, { x: number; y: number }>();

  changed(kind: string): boolean {
    if (kind === "staff") void this.load();
    return false;
  }

  private async load(): Promise<void> {
    this.loadedAt = Date.now();
    const [list, lines] = await Promise.all([attempt(() => staffApi.list()), attempt(() => staffApi.relationships())]);
    // Hired people only (not still hiring, not terminated), with the Officer and Reporter for special arrangements.
    if (list) this.staff = list.staff.filter((a) => a.status === "employed" || a.status === "on_leave");
    if (lines) this.lines = lines;
    this.layout();
    views().render();
  }

  private layout(): void {
    const all = this.staff ?? [];
    const gap = 150;
    const row = (list: StaffMember[], y0: number, cols: number) => {
      const left = (W - (Math.min(cols, list.length) * NW + (Math.min(cols, list.length) - 1) * gap)) / 2;
      list.forEach((a, i) => {
        if (a.board && typeof a.board.x === "number" && typeof a.board.y === "number") this.pos.set(a.id, { x: a.board.x, y: a.board.y });
        else if (!this.pos.has(a.id)) this.pos.set(a.id, { x: left + (i % cols) * (NW + gap), y: y0 + Math.floor(i / cols) * 150 });
      });
    };
    const team = all.filter((a) => !a.permanent);
    row(all.filter((a) => a.permanent), 30, 4);
    row(team, 190, Math.max(1, Math.min(4, Math.ceil(Math.sqrt(team.length)))));
  }

  private name(id: string): string {
    return this.staff?.find((a) => a.id === id)?.name ?? id;
  }

  render(root: HTMLElement): void {
    if (!this.loading && Date.now() - this.loadedAt > 3000) { // opened again: refresh, show the last copy meanwhile
      this.loading = true;
      void this.load().finally(() => (this.loading = false));
    }
    const drawing = this.connecting !== false;
    root.append(
      pageHead(
        "Org board",
        "Draw who passes work to whom. The arrow points the way output moves; the action word says how they relate.",
        h("button", { class: `btn ${drawing ? "on-fig" : ""}`, "data-tip": "Click one agent, then another, to connect them. The arrow goes from the first to the second.", "aria-pressed": String(drawing), onclick: () => ((this.connecting = drawing ? false : null), views().render()) }, icon("route", 16), drawing ? "Stop drawing" : "Draw a line"),
        h("button", { class: "btn primary", "data-tip": "Choose two agents and how work passes between them.", onclick: () => this.lineSheet() }, icon("plus", 18), "Add a line"),
      ),
      drawing
        ? h("p", { class: "org-permanent drawing", role: "status" }, typeof this.connecting === "string" ? `Now click who receives ${this.name(this.connecting)}'s output.` : "Click whose output it is first.")
        : h(
            "div",
            { class: "org-permanent" },
            h("span", {}, h("strong", {}, "Officer"), " receives every issue and assigns it."),
            h("span", {}, h("strong", {}, "Reporter"), " reads every output for the dashboard."),
            h("span", { class: "meta" }, "Both already see all work. Connect them only for special arrangements, such as the Officer approving someone's work."),
          ),
    );
    if (!this.staff) return void root.append(h("p", { class: "empty" }, "Loading…"));
    if (this.staff.filter((a) => !a.permanent).length < 1) {
      root.append(h("div", { class: "empty card" }, h("p", {}, "Hire an agent to start connecting people."), h("button", { class: "btn primary", onclick: () => views().go("staff") }, "Go to Staff")));
      return;
    }
    root.append(h("div", { class: "board-wrap card" }, this.board()));
    root.append(this.legend());

    const list = h("section", { class: "card" }, h("h3", { class: "card-title" }, "All lines", h("span", { class: "count" }, String(this.lines.length))));
    if (!this.lines.length) list.append(h("p", { class: "hint" }, "No lines yet. Without one, an agent's output goes back to whoever asked."));
    else
      list.append(
        h(
          "ul",
          { class: "line-list" },
          ...this.lines.map((r) =>
            h(
              "li",
              {},
              h("span", { class: `beh beh-${r.behavior}`, "aria-hidden": "true" }),
              h("span", { class: "grow" }, lineSentence(r, (id) => this.name(id))),
              h("span", { class: "pill tone-muted" }, BEHAVIOR[r.behavior].label),
              h("button", { class: "btn ghost", onclick: () => this.lineSheet(r) }, "Edit"),
            ),
          ),
        ),
      );
    root.append(list);
  }

  private legend(): HTMLElement {
    return h(
      "div",
      { class: "org-legend" },
      ...Object.entries(BEHAVIOR).map(([k, b]) => h("span", { class: "legend-item", title: b.help }, h("span", { class: `beh beh-${k}`, "aria-hidden": "true" }), b.label)),
    );
  }

  private board(): SVGSVGElement {
    const s = svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "board", role: "img", "aria-label": "Org board" });
    const defs = svg("defs");
    for (const k of Object.keys(BEHAVIOR)) {
      const m = svg("marker", { id: `arrow-${k}`, viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 8, markerHeight: 8, orient: "auto-start-reverse" });
      m.append(svg("path", { d: "M0,0 L10,5 L0,10 z", class: `arrowhead beh-${k}` }));
      defs.append(m);
    }
    s.append(defs);
    const edges = svg("g", { class: "edges" });
    const nodes = svg("g", { class: "nodes" });
    s.append(edges, nodes);
    const drawEdges = () => {
      while (edges.firstChild) edges.firstChild.remove();
      const seen = new Map<string, number>();
      for (const r of this.lines) {
        const a = this.pos.get(r.from_agent);
        const b = this.pos.get(r.to_agent);
        if (!a || !b) continue;
        const key = [r.from_agent, r.to_agent].sort().join("|");
        const n = seen.get(key) ?? 0;
        seen.set(key, n + 1);
        const ax = a.x + NW / 2, ay = a.y + NH / 2, bx = b.x + NW / 2, by = b.y + NH / 2;
        const dx = bx - ax, dy = by - ay;
        const len = Math.hypot(dx, dy) || 1;
        // leave the boxes at their edges
        const t = (box: number) => Math.min((NW / 2 + 6) / Math.abs(dx || 1e-6), (NH / 2 + 6) / Math.abs(dy || 1e-6), box);
        const ta = t(0.45), tb = t(0.45);
        const sx = ax + dx * ta, sy = ay + dy * ta, ex = bx - dx * tb, ey = by - dy * tb;
        const bend = (n % 2 ? -1 : 1) * Math.ceil(n / 2) * 46 + (r.from_agent > r.to_agent ? 18 : -18);
        const mx = (sx + ex) / 2 - (dy / len) * bend, my = (sy + ey) / 2 + (dx / len) * bend;
        const g = svg("g", { class: `edge beh-${r.behavior}`, tabindex: 0, role: "button", "aria-label": lineSentence(r, (id) => this.name(id)) });
        g.append(svg("path", { d: `M${sx},${sy} Q${mx},${my} ${ex},${ey}`, class: "edge-line", "marker-end": `url(#arrow-${r.behavior})` }));
        const lx = 0.25 * sx + 0.5 * mx + 0.25 * ex, ly = 0.25 * sy + 0.5 * my + 0.25 * ey;
        const label = svg("text", { x: lx, y: ly + 4, "text-anchor": "middle", class: "edge-label" });
        label.textContent = r.verb;
        const pad = svg("rect", { x: lx - (r.verb.length * 3.6 + 10), y: ly - 10, width: r.verb.length * 7.2 + 20, height: 20, rx: 10, class: "edge-pill" });
        g.append(pad, label);
        g.addEventListener("click", () => this.lineSheet(r));
        g.addEventListener("keydown", (e) => (e as KeyboardEvent).key === "Enter" && this.lineSheet(r));
        edges.append(g);
      }
    };
    for (const a of this.staff ?? []) {
      const p = this.pos.get(a.id)!;
      const g = svg("g", { class: `node st-${a.status}${a.permanent ? " perm" : ""} ${this.connecting === a.id ? "picked" : ""}`, transform: `translate(${p.x},${p.y})`, tabindex: 0, role: "button", "aria-label": `${a.name}, ${a.position}` });
      g.append(svg("rect", { width: NW, height: NH, rx: 12, class: "node-box" }));
      const fo = svg("foreignObject", { x: 8, y: 7, width: 32, height: 44 });
      const pic = face(a.fruit, a.id, 1.6);
      pic.style.width = "29px";
      pic.style.height = "38px";
      fo.append(pic);
      g.append(fo);
      const nm = svg("text", { x: 46, y: 25, class: "node-name" });
      nm.textContent = a.name.length > 16 ? `${a.name.slice(0, 15)}…` : a.name;
      const ps = svg("text", { x: 46, y: 43, class: "node-pos" });
      ps.textContent = a.position.length > 22 ? `${a.position.slice(0, 21)}…` : a.position;
      g.append(nm, ps);
      if (a.status === "on_leave") {
        const leave = svg("text", { x: NW - 8, y: 16, "text-anchor": "end", class: "node-leave" });
        leave.textContent = "on leave";
        g.append(leave);
      }
      this.dragOrPick(s, g, a, drawEdges);
      nodes.append(g);
    }
    drawEdges();
    return s;
  }

  private dragOrPick(s: SVGSVGElement, g: SVGGElement, a: StaffMember, redraw: () => void): void {
    const pick = () => {
      if (this.connecting === null) {
        this.connecting = a.id;
        views().render();
      } else if (typeof this.connecting === "string" && this.connecting !== a.id) {
        const from = this.connecting;
        this.connecting = false;
        views().render();
        this.lineSheet(undefined, from, a.id);
      }
    };
    g.addEventListener("keydown", (e) => (e as KeyboardEvent).key === "Enter" && this.connecting !== false && pick());
    g.addEventListener("pointerdown", (e) => {
      if (this.connecting !== false) return pick();
      const ctm = s.getScreenCTM();
      if (!ctm) return;
      const inv = ctm.inverse();
      const at = (ev: PointerEvent) => new DOMPoint(ev.clientX, ev.clientY).matrixTransform(inv);
      const start = at(e);
      const p0 = { ...this.pos.get(a.id)! };
      let moved = false;
      g.setPointerCapture(e.pointerId);
      const move = (ev: PointerEvent) => {
        const q = at(ev);
        const x = Math.max(0, Math.min(W - NW, p0.x + q.x - start.x));
        const y = Math.max(0, Math.min(H - NH, p0.y + q.y - start.y));
        moved ||= Math.abs(q.x - start.x) + Math.abs(q.y - start.y) > 3;
        this.pos.set(a.id, { x, y });
        g.setAttribute("transform", `translate(${x},${y})`);
        redraw();
      };
      const up = () => {
        g.removeEventListener("pointermove", move);
        g.removeEventListener("pointerup", up);
        if (moved) {
          const p = this.pos.get(a.id)!;
          a.board = { x: Math.round(p.x), y: Math.round(p.y) };
          void staffApi.patch(a.id, { board: { x: Math.round(p.x), y: Math.round(p.y) } }).catch(() => toast("Could not save the position", "error"));
        }
      };
      g.addEventListener("pointermove", move);
      g.addEventListener("pointerup", up);
    });
  }

  private lineSheet(r?: Relationship, from?: string, to?: string): void {
    const team = this.staff ?? [];
    const pickAgent = (id: string, label: string, value?: string) =>
      picker({ id, label, value, onChange: () => show(), options: team.map((a) => ({ value: a.id, label: a.name, hint: a.permanent ? `${a.position} · permanent` : a.position, icon: face(a.fruit, a.id, 0.8) })) });
    const a = pickAgent("line-from", "Whose output", r?.from_agent ?? from ?? team.find((x) => !x.permanent)?.id);
    const b = pickAgent("line-to", "Goes to", r?.to_agent ?? to ?? team.filter((x) => !x.permanent)[1]?.id ?? team[0]?.id);
    a.disabled = b.disabled = !!r;
    let behavior = r?.behavior ?? "copy";
    const verb = h("input", { id: "line-verb", maxlength: "60", value: r?.verb ?? SUGGEST[behavior][0], autocomplete: "off" });
    const dl = h("div", { class: "chips suggest", role: "group", "aria-label": "Suggested words" });
    const preview = h("p", { class: "line-preview" });
    const fillSuggest = () => {
      dl.replaceChildren(...SUGGEST[behavior].map((v) => h("button", { type: "button", class: "chip-btn", onclick: () => ((verb.value = v), show()) }, v)));
    };
    const show = () => {
      preview.textContent = lineSentence({ id: 0, from_agent: a.value, to_agent: b.value, verb: verb.value.trim() || "…", behavior, created_by: "", created_at: null } as Relationship, (id) => this.name(id));
    };
    const radios = h("div", { class: "behaviours" });
    for (const [k, info] of Object.entries(BEHAVIOR)) {
      const rb = h("input", { type: "radio", name: "line-beh", id: `beh-${k}`, value: k });
      rb.checked = k === behavior;
      rb.addEventListener("change", () => {
        const wasSuggested = SUGGEST[behavior].includes(verb.value.trim());
        behavior = k as Relationship["behavior"];
        if (wasSuggested || !verb.value.trim()) verb.value = SUGGEST[behavior][0];
        fillSuggest();
        show();
      });
      radios.append(h("span", { class: "check" }, rb, h("label", { for: `beh-${k}` }, h("span", { class: `beh beh-${k}`, "aria-hidden": "true" }), " ", info.label), h("span", { class: "hint" }, info.help)));
    }
    verb.addEventListener("input", show);
    fillSuggest();
    show();
    const err = h("p", { class: "form-error", role: "alert" });
    const body = h(
      "div",
      { class: "stack" },
      h("div", { class: "form-grid two" }, h("div", { class: "field" }, h("label", { for: "line-from" }, "Whose output"), a.el), h("div", { class: "field" }, h("label", { for: "line-to" }, "Goes to"), b.el)),
      h("fieldset", {}, h("legend", {}, "What the receiver does"), radios),
      h("div", { class: "field" }, h("label", { for: "line-verb" }, "Action word"), verb, dl, h("p", { class: "hint" }, "Any words: reports to, validates, informs…")),
      preview,
      err,
    );
    const save = h("button", { class: "btn primary" }, r ? "Save" : "Add the line");
    const d = sheet(r ? "Edit line" : "Add a line", body, {
      wide: true,
      actions: [
        save,
        r ? h("button", { class: "btn danger-quiet", onclick: () => void attempt(() => staffApi.removeLine(r.id), "Line removed").then((x) => x && (d.close(), this.load())) }, "Remove line") : null,
        h("button", { class: "btn quiet", onclick: () => d.close() }, "Cancel"),
      ].filter(Boolean) as Node[],
    });
    save.addEventListener("click", async () => {
      err.textContent = "";
      try {
        if (r) await staffApi.editLine(r.id, { verb: verb.value.trim(), behavior });
        else await staffApi.addLine({ from_agent: a.value, to_agent: b.value, verb: verb.value.trim(), behavior });
        d.close();
        toast(r ? "Line saved" : "Line added");
        await this.load();
      } catch (x) {
        err.textContent = x instanceof Error ? x.message : String(x);
      }
    });
  }
}
