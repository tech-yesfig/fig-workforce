// The office layout plan: the person's own changes on top of the automatic floor plan. Areas can
// be renamed, recoloured and reordered, new named areas added, and agents seated in any area.
// Kept on this device; export/import as JSON to share it. Anything the plan does not mention
// (new departments, new agents) still gets placed automatically.

import { store } from "../store";

export interface AreaStyle {
  label?: string;
  color?: string;
}

export interface CustomArea {
  id: string;
  label: string;
  color: string;
}

export interface LayoutPlan {
  version: 1;
  rooms: Record<string, AreaStyle>; // by area id (department id, or planning/humans/meeting/lobby/lounge)
  order: string[]; // order of the back areas (planning, approvals, departments, custom areas)
  front: string[]; // order of the front row (meeting, lobby, lounge)
  custom: CustomArea[];
  seats: Record<string, string>; // agent id -> area id it sits in
}

const KEY = "workforce.layout";
const HEX = /^#[0-9a-fA-F]{6}$/;
const ID = /^[a-z0-9][a-z0-9_-]{0,39}$/;

export function emptyPlan(): LayoutPlan {
  return { version: 1, rooms: {}, order: [], front: [], custom: [], seats: {} };
}

/** Keeps only well-formed values, so a hand-edited or shared file cannot break the office. */
export function cleanPlan(raw: unknown): LayoutPlan {
  const p = emptyPlan();
  if (!raw || typeof raw !== "object") return p;
  const r = raw as Record<string, unknown>;
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  if (r.rooms && typeof r.rooms === "object")
    for (const [id, v] of Object.entries(r.rooms as Record<string, unknown>)) {
      if (!ID.test(id) || !v || typeof v !== "object") continue;
      const s = v as Record<string, unknown>;
      const style: AreaStyle = {};
      const label = str(s.label, 40);
      if (label) style.label = label;
      if (typeof s.color === "string" && HEX.test(s.color)) style.color = s.color;
      p.rooms[id] = style;
    }
  const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && ID.test(x)).slice(0, 500) : []);
  p.order = ids(r.order);
  p.front = ids(r.front);
  if (Array.isArray(r.custom))
    for (const c of r.custom.slice(0, 50)) {
      if (!c || typeof c !== "object") continue;
      const o = c as Record<string, unknown>;
      const id = str(o.id, 40);
      const label = str(o.label, 40);
      if (!ID.test(id) || !label || p.custom.some((x) => x.id === id)) continue;
      p.custom.push({ id, label, color: typeof o.color === "string" && HEX.test(o.color) ? o.color : "#8a9bb0" });
    }
  if (r.seats && typeof r.seats === "object")
    for (const [agent, area] of Object.entries(r.seats as Record<string, unknown>))
      if (/^[A-Za-z0-9_-]{1,40}$/.test(agent) && typeof area === "string" && ID.test(area)) p.seats[agent] = area;
  return p;
}

function load(): LayoutPlan {
  try {
    return cleanPlan(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return emptyPlan();
  }
}

let current = load();

export function getPlan(): LayoutPlan {
  return current;
}

/** Saves the plan and redraws the office. */
export function setPlan(next: LayoutPlan): void {
  current = cleanPlan(next);
  localStorage.setItem(KEY, JSON.stringify(current));
  store.emit({ kind: "layout" });
}

export function resetPlan(): void {
  current = emptyPlan();
  localStorage.removeItem(KEY);
  store.emit({ kind: "layout" });
}

/** Sorts items by their position in `order`; anything not listed keeps its place after them. */
export function byOrder<T extends { id: string }>(items: T[], order: string[]): T[] {
  const rank = (id: string) => {
    const i = order.indexOf(id);
    return i < 0 ? order.length : i;
  };
  return items.map((it, i) => ({ it, i })).sort((a, b) => rank(a.it.id) - rank(b.it.id) || a.i - b.i).map((x) => x.it);
}
