// Auto-layout: one continuous office floor computed from the org chart, so adding agents or
// departments needs no map editing. Areas sit side by side in rows inside one building, share
// partition walls, open onto corridors through doorways, and grow with headcount (fine for 100+).

import type { Office } from "../types";
import { byOrder, emptyPlan, type LayoutPlan } from "./plan";

export const TILE = 16;
const SLOT_W = 4; // desk slot, in tiles
const SLOT_H = 4;
export const WALL = 2; // wall face at the back of every area, in tiles
const CORR = 3; // corridor between rows of areas, in tiles
const MARGIN = 1; // void around the building, in tiles

export type RoomKind = "lobby" | "dept" | "planning" | "humans" | "meeting" | "lounge";

export interface Pt {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Seat extends Pt {
  agentId: string;
  roomId: string;
  slotX: number; // slot origin, world px
  slotY: number;
}

export interface Room extends Rect {
  id: string;
  label: string;
  color: string;
  kind: RoomKind;
  row: number;
  door: number; // x of this area's doorways (top and bottom), world px
}

export interface Layout {
  rooms: Room[];
  rows: number;
  seats: Map<string, Seat>;
  width: number;
  height: number;
  building: Rect;
  corridors: Rect[]; // corridors[k] runs between row k and row k+1
  entrance: Pt; // front door in the outer wall, below the lobby
  meetingSpots: Pt[];
  loungeSpots: Pt[]; // in front of the sofa
  pingPong: { table: Rect; left: Pt; right: Pt }; // table tennis in the lounge
  approvalQueue: Pt[]; // where agents wait for a human decision
  humanDesk: Pt; // where the human approver sits
  board: Rect;
}

interface Box {
  id: string;
  label: string;
  color: string;
  kind: RoomKind;
  tw: number; // tiles
  th: number;
  agents: string[];
  cols: number;
}

export function computeLayout(office: Office, aspect = 1.6, plan: LayoutPlan = emptyPlan()): Layout {
  // Seating areas: departments plus the person's own named areas. An agent sits in the area the
  // plan gives it, else in its department's.
  const seatable = new Map<string, { label: string; color: string }>();
  for (const d of office.departments) seatable.set(d.id, { label: d.label, color: d.color });
  for (const c of plan.custom) if (!seatable.has(c.id)) seatable.set(c.id, { label: c.label, color: c.color });
  const byArea = new Map<string, string[]>();
  const desk = office.dispatcher && office.agents.some((a) => a.id === office.dispatcher) ? office.dispatcher : null;
  for (const a of office.agents) {
    if (a.id === desk) continue; // the front desk sits at reception, not in a department area
    const want = plan.seats[a.id];
    const area = want && seatable.has(want) ? want : a.department;
    const list = byArea.get(area) ?? [];
    list.push(a.id);
    byArea.set(area, list);
  }
  const style = (id: string, label: string, color: string) => ({ label: plan.rooms[id]?.label || label, color: plan.rooms[id]?.color || color });
  let main: Box[] = [
    { id: "planning", ...style("planning", "Planning", "#8a9bb0"), kind: "planning", tw: 12, th: 9, agents: [], cols: 0 },
    { id: "humans", ...style("humans", "Approvals", "#c9a227"), kind: "humans", tw: 9, th: 9, agents: [], cols: 0 },
  ];
  const custom = new Set(plan.custom.map((c) => c.id));
  for (const [id, info] of seatable) {
    const ids = (byArea.get(id) ?? []).sort();
    if (!ids.length && !custom.has(id)) continue; // empty departments are hidden; new areas show
    const cols = Math.min(5, Math.max(2, Math.ceil(Math.sqrt(ids.length * 1.4))));
    const rows = Math.max(1, Math.ceil(ids.length / cols));
    main.push({ id, ...style(id, info.label, info.color), kind: "dept", tw: cols * SLOT_W + 2, th: rows * SLOT_H + WALL + 2, agents: ids, cols });
  }
  main = byOrder(main, plan.order);
  // The front row faces the entrance: meeting room, reception, lounge.
  const front: Box[] = byOrder(
    [
      { id: "meeting", ...style("meeting", "Meeting", "#6a8caf"), kind: "meeting", tw: 11, th: 9, agents: [], cols: 0 },
      ...(desk ? [{ id: "lobby", ...style("lobby", "Front Desk", "#6d2e5b"), kind: "lobby" as RoomKind, tw: 12, th: 9, agents: [desk], cols: 1 }] : []),
      { id: "lounge", ...style("lounge", "Lounge", "#b07a9c"), kind: "lounge", tw: 11, th: 9, agents: [], cols: 0 },
    ],
    plan.front,
  );

  // Shelf-pack the main areas into rows sized so the whole floor matches the canvas shape.
  const all = [...main, ...front];
  const area = all.reduce((s, b) => s + b.tw * (b.th + CORR), 0);
  const frontW = front.reduce((s, b) => s + b.tw, 0);
  const target = Math.max(frontW, ...main.map((b) => b.tw), Math.ceil(Math.sqrt(area * Math.max(0.6, Math.min(3, aspect)))));
  // Balanced split: pick the row count, then cut where the running width crosses each share, so
  // no row is left with a lone area stretched across the whole floor.
  const totalW = main.reduce((s, b) => s + b.tw, 0);
  const nRows = Math.max(1, Math.min(main.length, Math.round(totalW / target)));
  const perRow = totalW / nRows;
  const rowsOfBoxes: Box[][] = [];
  let cur: Box[] = [];
  let run = 0;
  for (const b of main) {
    if (cur.length && run + b.tw / 2 > perRow * (rowsOfBoxes.length + 1) && rowsOfBoxes.length < nRows - 1) {
      rowsOfBoxes.push(cur);
      cur = [];
    }
    cur.push(b);
    run += b.tw;
  }
  if (cur.length) rowsOfBoxes.push(cur);
  rowsOfBoxes.push(front);

  // Every row spans the full building: spare width is shared out so areas meet wall to wall.
  const innerW = Math.max(...rowsOfBoxes.map((r) => r.reduce((s, b) => s + b.tw, 0)));
  for (const row of rowsOfBoxes) {
    let extra = innerW - row.reduce((s, b) => s + b.tw, 0);
    const share = Math.floor(extra / row.length);
    for (const b of row) {
      b.tw += share;
      extra -= share;
    }
    row[Math.floor(row.length / 2)].tw += extra;
    const th = Math.max(...row.map((b) => b.th));
    for (const b of row) b.th = th;
  }

  const rooms: Room[] = [];
  const seats = new Map<string, Seat>();
  const corridors: Rect[] = [];
  let ty = MARGIN;
  rowsOfBoxes.forEach((row, r) => {
    if (r > 0) {
      corridors.push({ x: MARGIN * TILE, y: ty * TILE, w: innerW * TILE, h: CORR * TILE });
      ty += CORR;
    }
    let tx = MARGIN;
    for (const b of row) {
      const room: Room = {
        id: b.id,
        label: b.label,
        color: b.color,
        kind: b.kind,
        row: r,
        x: tx * TILE,
        y: ty * TILE,
        w: b.tw * TILE,
        h: b.th * TILE,
        door: (tx + Math.floor(b.tw / 2)) * TILE,
      };
      rooms.push(room);
      if (b.kind === "lobby") {
        const slotX = room.x + room.w / 2 - 2 * TILE;
        const slotY = room.y + WALL * TILE + TILE;
        seats.set(b.agents[0], { agentId: b.agents[0], roomId: room.id, slotX, slotY, x: slotX + 38, y: slotY + 40 });
      } else if (b.agents.length) {
        // Centre the desk grid in the (possibly widened) area, leaving the doorway lane clear below.
        const gridW = b.cols * SLOT_W;
        const left = room.x + Math.floor((b.tw - gridW) / 2) * TILE;
        b.agents.forEach((agentId, i) => {
          const slotX = left + (i % b.cols) * SLOT_W * TILE;
          const slotY = room.y + WALL * TILE + Math.floor(i / b.cols) * SLOT_H * TILE;
          seats.set(agentId, { agentId, roomId: room.id, slotX, slotY, x: slotX + 38, y: slotY + 40 });
        });
      }
      tx += b.tw;
    }
    ty += row[0].th;
  });

  const building: Rect = { x: MARGIN * TILE, y: MARGIN * TILE, w: innerW * TILE, h: (ty - MARGIN) * TILE };
  const find = (id: string) => rooms.find((r) => r.id === id)!;
  const meeting = find("meeting");
  const lounge = find("lounge");
  const humans = find("humans");
  const planning = find("planning");
  const lobby = rooms.find((r) => r.id === "lobby") ?? meeting;
  const floorTop = (r: Room) => r.y + WALL * TILE;

  const meetingSpots: Pt[] = [];
  const mx = meeting.x + meeting.w / 2 - 51;
  for (let i = 0; i < 4; i++) {
    meetingSpots.push({ x: mx + i * 34, y: floorTop(meeting) + 30 });
    meetingSpots.push({ x: mx + i * 34, y: floorTop(meeting) + 74 });
  }
  const loungeSpots: Pt[] = [];
  const lx = lounge.x + lounge.w / 2 - 54;
  for (let i = 0; i < 3; i++) loungeSpots.push({ x: lx + i * 44 + 10, y: floorTop(lounge) + 42 });
  const pcx = lounge.x + lounge.w / 2;
  const pTop = floorTop(lounge) + 58;
  const pingPong = {
    table: { x: pcx - 30, y: pTop, w: 60, h: 26 },
    left: { x: pcx - 44, y: pTop + 22 },
    right: { x: pcx + 44, y: pTop + 22 },
  };
  const approvalQueue: Pt[] = [];
  const qx = humans.x + humans.w / 2 - 39;
  for (let i = 0; i < 8; i++) approvalQueue.push({ x: qx + (i % 4) * 26, y: humans.y + humans.h - 14 - Math.floor(i / 4) * 22 });
  const boardW = Math.min(planning.w - 2 * TILE, 18 * TILE);

  return {
    rooms,
    rows: rowsOfBoxes.length,
    seats,
    width: (innerW + 2 * MARGIN) * TILE,
    height: (ty + MARGIN) * TILE,
    building,
    corridors,
    entrance: { x: lobby.door, y: building.y + building.h },
    meetingSpots,
    loungeSpots,
    pingPong,
    approvalQueue,
    humanDesk: { x: humans.x + humans.w / 2, y: floorTop(humans) + 34 },
    board: { x: planning.x + (planning.w - boardW) / 2, y: floorTop(planning) + 4, w: boardW, h: planning.h - WALL * TILE - TILE - 8 },
  };
}

// ---------------------------------------------------------------- walking routes

function inside(r: Rect, p: Pt): boolean {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h + 2;
}

/**
 * Waypoints from one spot to another that use doorways and corridors instead of cutting through
 * walls. Rows connect only through areas, so moving between corridors means walking through one.
 */
export function route(L: Layout, from: Pt, to: Pt): Pt[] {
  const roomAt = (p: Pt) => L.rooms.find((r) => inside(r, p));
  const corrAt = (p: Pt) => L.corridors.findIndex((c) => inside(c, p));
  const mid = (k: number) => L.corridors[k].y + L.corridors[k].h / 2;
  const lane = (r: Room, y: number) => Math.min(r.y + r.h - 8, y + 16); // walkway just below desks
  const A = roomAt(from);
  const B = roomAt(to);
  const pts: Pt[] = [];

  if (A && B && A.id === B.id) {
    const y = lane(A, from.y);
    return [{ x: from.x, y }, { x: to.x, y }, to];
  }

  // Leave the starting area by the doorway facing the destination.
  let c: number;
  const targetRow = B?.row ?? (corrAt(to) >= 0 ? corrAt(to) + 0.5 : 0);
  if (A) {
    // Same row: step out into the corridor below (the front row uses the one above).
    const down = A.row < L.corridors.length && targetRow >= A.row;
    const up = !down && A.row > 0;
    if (!down && !up) return [{ x: from.x, y: lane(A, from.y) }, { x: to.x, y: lane(A, from.y) }, to];
    c = down ? A.row : A.row - 1;
    pts.push({ x: from.x, y: lane(A, from.y) }, { x: A.door, y: lane(A, from.y) }, { x: A.door, y: mid(c) });
  } else {
    c = Math.max(0, corrAt(from));
    pts.push({ x: from.x, y: mid(c) });
  }

  // Corridor the destination opens onto.
  let tc = c;
  if (B) tc = c <= B.row - 1 ? B.row - 1 : B.row < L.corridors.length ? B.row : B.row - 1;
  else if (corrAt(to) >= 0) tc = corrAt(to);

  // Hop between corridors through whichever area lies closest to where we are heading.
  while (c !== tc) {
    const viaRow = tc > c ? c + 1 : c;
    const options = L.rooms.filter((r) => r.row === viaRow);
    const via = options.reduce((best, r) => (Math.abs(r.door - to.x) < Math.abs(best.door - to.x) ? r : best), options[0]);
    pts.push({ x: via.door, y: mid(c) });
    c = tc > c ? c + 1 : c - 1;
    pts.push({ x: via.door, y: mid(c) });
  }

  if (B) {
    const enterY = B.row === tc + 1 ? B.y + WALL * TILE + 6 : B.y + B.h - 8;
    const y = lane(B, to.y);
    pts.push({ x: B.door, y: mid(tc) }, { x: B.door, y: enterY }, { x: B.door, y }, { x: to.x, y }, to);
  } else {
    pts.push({ x: to.x, y: mid(tc) }, to);
  }
  return pts;
}
