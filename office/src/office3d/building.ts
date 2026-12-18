// Turns the 2D auto-layout (rooms, corridors, seats, in pixels) into a 3D diorama: a raised floor
// slab on a lawn, plank / tile / carpet floors, outer walls with windows, low partition walls with
// doorways, furniture for every room and a desk for every seat. Everything that never moves is
// merged by material at the end (see bake), so the whole building costs a few dozen draw calls.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { TILE, WALL, type Layout, type Pt, type Room } from "../office/layout";
import {
  DESK_H,
  CREAM,
  WOOD,
  WOOD_DARK,
  block,
  bookshelf,
  bench,
  bush,
  chair,
  coffeeCorner,
  counter,
  cyl,
  desk,
  floorLamp,
  hedge,
  mat,
  meetingTable,
  monitor,
  pingPongTable,
  plant,
  put,
  rug,
  sofa,
  tree,
  waterCooler,
  whiteboardStand,
} from "./kit";
import { TEX_UNITS, carpetTexture, checkerTexture, grassTexture, mixHex, plankTexture, seeded, stoneTexture } from "./textures";

export const OUTER_H = 2.7; // outer walls, with windows
export const STUB_H = 0.42; // outer walls cut down when they face the camera
export const INNER_H = 1.15; // partitions between areas and corridors
const T = 0.2; // wall thickness
const DOOR = 1.5; // interior doorway width
const ENTRANCE = 2.2;

export type Side = "n" | "s" | "e" | "w";

export interface Diorama {
  root: THREE.Group;
  /** Outer walls, one per side, in a full and a cut-down version (only one is shown). */
  sides: { side: Side; full: THREE.Object3D; stub: THREE.Object3D }[];
  /** Where each agent's monitor face goes (for one instanced mesh of all screens). */
  screens: { agentId: string; matrix: THREE.Matrix4 }[];
  /** The planning board's face; its canvas is redrawn when tickets change. */
  board: { mesh: THREE.Mesh; canvas: HTMLCanvasElement; texture: THREE.CanvasTexture } | null;
  signs: { room: Room; pos: THREE.Vector3 }[];
  approvalSignPos: THREE.Vector3 | null;
  /** Building footprint in world units (for camera fitting and the sun's shadow box). */
  bounds: THREE.Box3;
  /** Converts a 2D layout point (pixels) to a floor point in the world. */
  at(p: Pt, y?: number): THREE.Vector3;
  /** The reverse: a world point back to 2D layout pixels (for the walking routes). */
  px(v: THREE.Vector3): Pt;
  dispose(): void;
}

/** Floor rectangle whose texture is mapped in world units, so patterns line up across rooms. */
function floorPlane(parent: THREE.Object3D, x: number, z: number, w: number, d: number, m: THREE.Material, units: number, y = 0.002): void {
  const g = new THREE.PlaneGeometry(w, d);
  g.rotateX(-Math.PI / 2);
  g.translate(x + w / 2, y, z + d / 2);
  const pos = g.getAttribute("position");
  const uv = g.getAttribute("uv");
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / units, -pos.getZ(i) / units);
  const mesh = new THREE.Mesh(g, m);
  mesh.receiveShadow = true;
  parent.add(mesh);
}

interface Opening {
  at: number; // centre, along the wall
  w: number;
  kind: "door" | "window";
}

/**
 * A straight wall from s0 to s1 along local x, centred on z = 0, with door gaps and windows,
 * skirting boards on both faces and a light cap on top.
 */
function wallRun(s0: number, s1: number, h: number, body: string, openings: Opening[], trim = WOOD_DARK): THREE.Group {
  const g = new THREE.Group();
  const bodyM = mat(body);
  const skirtM = mat(trim);
  const capM = mat("#fffaf2");
  const ops = openings.filter((o) => o.at - o.w / 2 > s0 - 0.01 && o.at + o.w / 2 < s1 + 0.01).sort((a, b) => a.at - b.at);
  const solid = (a: number, b: number, y0: number, y1: number, skirt: boolean, cap: boolean) => {
    const len = b - a;
    if (len <= 0.01 || y1 - y0 <= 0.01) return;
    const cx = (a + b) / 2;
    block(g, len, y1 - y0, T, bodyM, cx, y0, 0, 0.015);
    if (skirt) block(g, len, 0.13, T + 0.05, skirtM, cx, y0, 0, 0.01, { shadow: false });
    if (cap) block(g, len + 0.02, 0.05, T + 0.06, capM, cx, y1 - 0.02, 0, 0.015, { shadow: false });
  };
  let s = s0;
  for (const o of ops) {
    const a = o.at - o.w / 2;
    const b = o.at + o.w / 2;
    solid(s, a, 0, h, true, true);
    if (o.kind === "door") {
      if (h > 2.3) solid(a, b, 2.15, h, false, true); // lintel over a full-height door
      const postH = Math.min(h, 2.15) + (h > 2.3 ? 0 : 0.12);
      for (const px of [a + 0.05, b - 0.05]) block(g, 0.1, postH, T + 0.08, skirtM, px, 0, 0, 0.02);
    } else {
      solid(a, b, 0, 0.95, true, false);
      solid(a, b, 2.05, h, false, true);
      // Frame, sill, a cross bar, and pale glass that catches the light.
      block(g, o.w + 0.08, 0.07, T + 0.14, CREAM, o.at, 0.92, 0, 0.02, { shadow: false });
      block(g, o.w, 0.06, T + 0.04, CREAM, o.at, 2.0, 0, 0.02, { shadow: false });
      for (const px of [a + 0.03, b - 0.03, o.at]) block(g, 0.06, 1.1, T + 0.04, CREAM, px, 0.95, 0, 0.02, { shadow: false });
      block(g, o.w - 0.06, 1.05, 0.03, mat("#cfe8f3", { rough: 0.15, emissive: "#bfe3f5", emissiveIntensity: 0.35 }), o.at, 0.97, 0, 0.01, { shadow: false });
    }
    s = b;
  }
  solid(s, s1, 0, h, true, true);
  return g;
}

/** Places a wall run: horizontal (constant z) or vertical (constant x). */
function placeWall(parent: THREE.Object3D, run: THREE.Group, horizontal: boolean, fixed: number): THREE.Group {
  if (horizontal) run.position.z = fixed;
  else {
    run.rotation.y = -Math.PI / 2; // local x becomes world z
    run.position.x = fixed;
  }
  parent.add(run);
  return run;
}

/** Window openings spaced along a wall, avoiding its doors. */
function windowsAlong(s0: number, s1: number, doors: Opening[]): Opening[] {
  const out: Opening[] = [];
  const len = s1 - s0;
  const n = Math.max(1, Math.floor(len / 4));
  const step = len / n;
  for (let i = 0; i < n; i++) {
    const at = s0 + step * (i + 0.5);
    if (doors.some((d) => Math.abs(d.at - at) < d.w / 2 + 1.1)) continue;
    if (at - 0.8 < s0 + 0.3 || at + 0.8 > s1 - 0.3) continue;
    out.push({ at, w: 1.5, kind: "window" });
  }
  return out;
}

/** Merges every mesh under `src` into one mesh per material (and shadow setting). */
export function bake(src: THREE.Object3D): THREE.Group {
  src.updateMatrixWorld(true);
  const buckets = new Map<string, { m: THREE.Material; cast: boolean; parts: THREE.BufferGeometry[] }>();
  src.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const m = mesh.material as THREE.Material;
    const key = `${m.uuid}|${mesh.castShadow}`;
    let b = buckets.get(key);
    if (!b) buckets.set(key, (b = { m, cast: mesh.castShadow, parts: [] }));
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal" && name !== "uv") g.deleteAttribute(name);
    g.applyMatrix4(mesh.matrixWorld);
    b.parts.push(g);
  });
  const out = new THREE.Group();
  for (const b of buckets.values()) {
    const merged = mergeGeometries(b.parts, false);
    for (const p of b.parts) p.dispose();
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, b.m);
    mesh.castShadow = b.cast;
    mesh.receiveShadow = true;
    out.add(mesh);
  }
  return out;
}

function disposeTree(o: THREE.Object3D): void {
  o.traverse((x) => {
    const m = x as THREE.Mesh;
    if (m.isMesh) m.geometry.dispose();
  });
}

export function buildDiorama(L: Layout): Diorama {
  const B = L.building;
  const cx = B.x + B.w / 2;
  const cy = B.y + B.h / 2;
  const X = (px: number) => (px - cx) / TILE;
  const Z = (py: number) => (py - cy) / TILE;
  const at = (p: Pt, y = 0) => new THREE.Vector3(X(p.x), y, Z(p.y));
  const bx0 = X(B.x);
  const bx1 = X(B.x + B.w);
  const bz0 = Z(B.y);
  const bz1 = Z(B.y + B.h);

  const stat = new THREE.Group(); // everything here is merged at the end
  const screens: Diorama["screens"] = [];
  const signs: Diorama["signs"] = [];
  let approvalSignPos: THREE.Vector3 | null = null;

  // ------------------------------------------------ ground, slab and floors
  const lawnW = bx1 - bx0 + 90;
  const lawnD = bz1 - bz0 + 90;
  floorPlane(stat, -lawnW / 2, -lawnD / 2, lawnW, lawnD, mat("#ffffff", { map: grassTexture(), rough: 1 }), TEX_UNITS.grass, -0.36);
  block(stat, bx1 - bx0 + 0.7, 0.36, bz1 - bz0 + 0.7, "#e6d6bf", (bx0 + bx1) / 2, -0.36, (bz0 + bz1) / 2, 0.06, { shadow: false });

  const stone = mat("#ffffff", { map: stoneTexture("#efe4d3") });
  for (const c of L.corridors) floorPlane(stat, X(c.x), Z(c.y), c.w / TILE, c.h / TILE, stone, TEX_UNITS.stone);

  const floorFor = (r: Room): [THREE.Material, number] => {
    switch (r.kind) {
      case "lobby":
        return [mat("#ffffff", { map: checkerTexture("#f7efe1", "#dcc4a6"), rough: 0.6 }), TEX_UNITS.checker];
      case "lounge":
        return [mat("#ffffff", { map: checkerTexture("#f8e8ec", "#e9cbd6"), rough: 0.6 }), TEX_UNITS.checker];
      case "meeting":
        return [mat("#ffffff", { map: carpetTexture("#a9bcd3"), rough: 1 }), TEX_UNITS.carpet];
      case "humans":
        return [mat("#ffffff", { map: plankTexture("#dcb083"), rough: 0.75 }), TEX_UNITS.planks];
      case "planning":
        return [mat("#ffffff", { map: plankTexture("#d6a87b"), rough: 0.75 }), TEX_UNITS.planks];
      default:
        return [mat("#ffffff", { map: plankTexture(mixHex("#dba878", r.color, 0.14)), rough: 0.75 }), TEX_UNITS.planks];
    }
  };
  for (const r of L.rooms) {
    const [m, units] = floorFor(r);
    floorPlane(stat, X(r.x), Z(r.y), r.w / TILE, r.h / TILE, m, units);
  }

  // ------------------------------------------------ interior partitions
  const tint = (c: string) => mixHex(c, "#f6ecdf", 0.62);
  for (const r of L.rooms) {
    const door: Opening[] = [{ at: X(r.door), w: DOOR, kind: "door" }];
    if (r.row > 0) placeWall(stat, wallRun(X(r.x), X(r.x + r.w), INNER_H, tint(r.color), door), true, Z(r.y));
    if (r.row < L.rows - 1) placeWall(stat, wallRun(X(r.x), X(r.x + r.w), INNER_H, tint(r.color), door), true, Z(r.y + r.h));
    if (r.x + r.w < B.x + B.w - 1) placeWall(stat, wallRun(Z(r.y) + T / 2, Z(r.y + r.h) - T / 2, INNER_H, tint(r.color), []), false, X(r.x + r.w));
  }

  // ------------------------------------------------ outer walls (full and cut-down versions)
  const outerColor = "#f3e5d0";
  const entranceAt = X(L.entrance.x);
  const sideRuns: { side: Side; horizontal: boolean; fixed: number; s0: number; s1: number; doors: Opening[] }[] = [
    { side: "n", horizontal: true, fixed: bz0, s0: bx0 - T / 2, s1: bx1 + T / 2, doors: [] },
    { side: "s", horizontal: true, fixed: bz1, s0: bx0 - T / 2, s1: bx1 + T / 2, doors: [{ at: entranceAt, w: ENTRANCE, kind: "door" }] },
    { side: "w", horizontal: false, fixed: bx0, s0: bz0 + T / 2, s1: bz1 - T / 2, doors: [] },
    { side: "e", horizontal: false, fixed: bx1, s0: bz0 + T / 2, s1: bz1 - T / 2, doors: [] },
  ];
  const sides: Diorama["sides"] = sideRuns.map((s) => {
    const fullSrc = new THREE.Group();
    placeWall(fullSrc, wallRun(s.s0, s.s1, OUTER_H, outerColor, [...s.doors, ...windowsAlong(s.s0, s.s1, s.doors)]), s.horizontal, s.fixed);
    const stubSrc = new THREE.Group();
    placeWall(stubSrc, wallRun(s.s0, s.s1, STUB_H, outerColor, s.doors), s.horizontal, s.fixed);
    const full = bake(fullSrc);
    const stub = bake(stubSrc);
    disposeTree(fullSrc);
    disposeTree(stubSrc);
    return { side: s.side, full, stub };
  });

  // Entrance: glass double doors standing open, a mat outside.
  for (const sx of [-1, 1]) {
    // Each leaf turns on its hinge at the edge of the opening and swings out onto the path.
    const leaf = new THREE.Group();
    const lw = ENTRANCE / 2 - 0.1;
    block(leaf, lw, 2.0, 0.05, mat("#cfe8f3", { rough: 0.15, emissive: "#bfe3f5", emissiveIntensity: 0.3 }), (-sx * lw) / 2, 0.05, 0, 0.02, { shadow: false });
    for (const y of [0, 2.0]) block(leaf, lw, 0.08, 0.08, CREAM, (-sx * lw) / 2, y, 0, 0.02);
    leaf.position.set(entranceAt + sx * (ENTRANCE / 2 - 0.1), 0, bz1 + T / 2);
    leaf.rotation.y = sx * 1.15;
    stat.add(leaf);
  }
  block(stat, 2.4, 0.03, 1.1, mat("#8b4f6e", { rough: 1 }), entranceAt, -0.01, bz1 + 0.75, 0.01, { shadow: false });

  // ------------------------------------------------ rooms
  for (const r of L.rooms) {
    const x0 = X(r.x);
    const x1 = X(r.x + r.w);
    const z0 = Z(r.y);
    const z1 = Z(r.y + r.h);
    const top = Z(r.y + WALL * TILE); // first row of furniture space, as in the 2D map
    const midX = (x0 + x1) / 2;
    const seed = Math.round(r.x + r.y);
    const wallH = r.row === 0 ? OUTER_H : INNER_H;
    signs.push({ room: r, pos: new THREE.Vector3(midX, wallH + 0.35, z0 + 0.15) });

    const add = (o: THREE.Object3D, x: number, z: number, ry = 0) => {
      o.position.set(x, 0, z);
      o.rotation.y = ry;
      stat.add(o);
      return o;
    };

    if (r.kind === "dept") {
      add(plant(seed, true), x0 + 0.65, z0 + 0.6);
      add(plant(seed + 1), x1 - 0.6, z1 - 0.6);
      if (r.w / TILE >= 9) add(bookshelf(1.6, r.row === 0 ? 1.75 : 1.0, seed), x1 - 1.6, z0 + 0.38);
    }
    if (r.kind === "lobby") {
      add(plant(seed, true), x0 + 0.65, z0 + 0.6);
      add(plant(seed + 2, true), x1 - 0.65, z0 + 0.6);
      add(bench(2.4), x0 + 2.0, z1 - 0.7, Math.PI);
      add(bench(2.4), x1 - 2.0, z1 - 0.7, Math.PI);
      add(rug(2.8, 1.0, "#b0617f"), X(r.door), z1 - 0.8);
    }
    if (r.kind === "lounge") {
      const spots = L.loungeSpots.map((p) => at(p));
      const sx = (spots[0].x + spots[spots.length - 1].x) / 2;
      const sw = Math.abs(spots[spots.length - 1].x - spots[0].x) + 1.6;
      add(rug(r.w / TILE - 2, r.h / TILE - WALL - 1.8, "#c99bb5"), midX, (top + z1) / 2 + 0.1);
      add(sofa(sw, "#9fb7d9"), sx, spots[0].z - 0.12);
      add(floorLamp(), sx - sw / 2 - 0.5, spots[0].z - 0.3);
      add(coffeeCorner(), x1 - 1.0, z0 + 0.45);
      add(plant(seed, true), x0 + 0.6, z1 - 0.6);
      add(plant(seed + 3), x0 + 0.6, z0 + 0.6);
      const t = L.pingPong.table;
      add(pingPongTable(t.w / TILE, t.h / TILE + 0.3), X(t.x + t.w / 2), Z(t.y + t.h / 2));
    }
    if (r.kind === "meeting") {
      const tw = 140 / TILE;
      add(meetingTable(tw, 1.5), midX, Z(r.y + WALL * TILE + 51));
      L.meetingSpots.forEach((p, i) => {
        const v = at(p);
        // Chairs behind the north row face south; the south row faces north.
        add(chair("#d9a7a0"), v.x, i % 2 === 0 ? v.z - 0.2 : v.z + 0.2, i % 2 === 0 ? 0 : Math.PI);
      });
      add(plant(seed, true), x0 + 0.6, z0 + 0.6);
      // A screen for presentations: on the wall when it is tall, else on a low cabinet.
      if (r.row === 0) block(stat, 2.6, 1.4, 0.08, "#3f4252", midX, 1.0, z0 + 0.16, 0.04);
      else {
        block(stat, 3.0, 0.5, 0.5, WOOD, midX, 0, z0 + 0.45, 0.05);
        block(stat, 2.4, 1.2, 0.08, "#3f4252", midX, 0.56, z0 + 0.45, 0.04);
      }
    }
    if (r.kind === "humans") {
      const hd = at(L.humanDesk);
      add(desk(2.4, 1.0, "#f6e2b8"), hd.x, hd.z + 0.85);
      add(chair("#e2c46f"), hd.x, hd.z - 0.05);
      const mon = add(monitor(), hd.x - 0.35, hd.z + 1.0);
      mon.position.y = DESK_H;
      // Paper trays: the inbox of things waiting for a decision.
      block(stat, 0.5, 0.08, 0.36, "#ffffff", hd.x + 0.7, DESK_H, hd.z + 0.75, 0.01);
      block(stat, 0.5, 0.08, 0.36, "#fff6d6", hd.x + 0.7, DESK_H + 0.1, hd.z + 0.75, 0.01);
      add(plant(seed, true), x0 + 0.6, z0 + 0.6);
      add(plant(seed + 4), x1 - 0.6, z0 + 0.6);
      approvalSignPos = new THREE.Vector3(hd.x, 2.05, hd.z); // over the approver, clear of the room sign
    }
    if (r.kind === "planning") {
      add(plant(seed, true), x0 + 0.6, z1 - 0.6);
      // A small table with chairs for planning sessions, in front of the board.
      const tz = (top + z1) / 2 + 0.8;
      add(meetingTable(3.2, 1.5), midX, tz);
      for (const sx of [-0.8, 0.8]) {
        add(chair("#a9bcd3"), midX + sx, tz - 1.15, 0);
        add(chair("#a9bcd3"), midX + sx, tz + 1.15, Math.PI);
      }
      for (const [dx, c] of [[-0.9, "#ffe27a"], [-0.5, "#ff8a8a"], [0.3, "#d8f5a2"], [0.9, "#ffb870"]] as const)
        block(stat, 0.26, 0.01, 0.26, c, midX + dx, DESK_H, tz + (dx > 0 ? 0.2 : -0.15), 0.004, { shadow: false, ry: dx });
      add(bookshelf(1.6, r.row === 0 ? 1.75 : 1.0, seed), x1 - 1.4, z0 + 0.38);
    }
  }

  // ------------------------------------------------ a desk for every seat
  const screenFace = new THREE.Object3D();
  const deskTint = (roomId: string) => tint(L.rooms.find((r) => r.id === roomId)?.color ?? "#c99a6b");
  for (const seat of L.seats.values()) {
    const v = at(seat);
    const color = deskTint(seat.roomId);
    let monZ: number;
    let monY: number;
    if (seat.roomId === "lobby") {
      const c = counter(3.6, "#b0617f");
      c.position.set(v.x, 0, v.z + 0.95);
      stat.add(c);
      monZ = v.z + 0.85;
      monY = 1.08;
    } else {
      const d = desk(2.5, 1.0, color);
      d.position.set(v.x, 0, v.z + 0.85);
      stat.add(d);
      monZ = v.z + 1.0;
      monY = DESK_H;
      block(stat, 0.62, 0.03, 0.2, "#f4f1ea", v.x, DESK_H, v.z + 0.6, 0.01, { shadow: false }); // keyboard
      const rnd = seeded(seat.slotX * 7 + seat.slotY);
      put(stat, cyl(0.06, 0.05, 0.12, 10), mat(rnd() < 0.5 ? "#ffffff" : "#f2c879"), v.x + 0.85, DESK_H + 0.06, v.z + 0.65);
      if (rnd() < 0.5) {
        const p = plant(Math.floor(rnd() * 100));
        p.scale.setScalar(0.55);
        p.position.set(v.x - 0.95, DESK_H, v.z + 1.05);
        stat.add(p);
      }
    }
    const mon = monitor();
    mon.position.set(v.x, monY, monZ);
    stat.add(mon);
    const c = chair(mixHex(color, "#8a7f8f", 0.25));
    c.position.set(v.x, 0, v.z - 0.05);
    stat.add(c);
    // Face of the screen, toward the sitter (-z), just in front of the monitor body.
    screenFace.position.set(v.x, monY + 0.48, monZ - 0.025);
    screenFace.rotation.set(0, Math.PI, 0);
    screenFace.updateMatrix();
    screens.push({ agentId: seat.agentId, matrix: screenFace.matrix.clone() });
  }

  // ------------------------------------------------ corridors
  L.corridors.forEach((c, k) => {
    const z = Z(c.y + c.h / 2);
    const p1 = plant(k * 3 + 1, true);
    p1.position.set(X(c.x) + 0.6, 0, z);
    const p2 = plant(k * 3 + 2, true);
    p2.position.set(X(c.x + c.w) - 0.6, 0, z);
    stat.add(p1, p2);
    if (k % 2 === 0) {
      const wc = waterCooler();
      wc.position.set(X(c.x + c.w / 2) + 2.5, 0, Z(c.y) + 0.45);
      stat.add(wc);
    }
  });

  // ------------------------------------------------ garden: path, hedges, fence, trees
  const pathW = 2.2;
  const fenceOff = 7;
  floorPlane(stat, entranceAt - pathW / 2, bz1 + 0.36, pathW, fenceOff - 0.3, stone, TEX_UNITS.stone, -0.355);
  const hedgeOff = 1.9;
  const hedges = new THREE.Group();
  const hedgeRun = (xa: number, xb: number, z: number, vertical: boolean) => {
    if (xb - xa < 0.8) return;
    const h = hedge(xb - xa);
    if (vertical) {
      h.rotation.y = Math.PI / 2;
      h.position.set(z, -0.36, (xa + xb) / 2);
    } else h.position.set((xa + xb) / 2, -0.36, z);
    hedges.add(h);
  };
  const hx0 = bx0 - hedgeOff;
  const hx1 = bx1 + hedgeOff;
  const hz0 = bz0 - hedgeOff;
  const hz1 = bz1 + hedgeOff;
  hedgeRun(hx0, hx1, hz0, false);
  hedgeRun(hx0, entranceAt - pathW / 2 - 0.4, hz1, false);
  hedgeRun(entranceAt + pathW / 2 + 0.4, hx1, hz1, false);
  hedgeRun(hz0 + 0.4, hz1 - 0.4, hx0, true);
  hedgeRun(hz0 + 0.4, hz1 - 0.4, hx1, true);
  stat.add(hedges);

  // Picket fence around the garden, with a gap for the path.
  const fx0 = bx0 - fenceOff;
  const fx1 = bx1 + fenceOff;
  const fz0 = bz0 - fenceOff;
  const fz1 = bz1 + fenceOff;
  const fenceM = mat("#fbf4ea");
  const fenceRun = (a: number, b: number, fixed: number, vertical: boolean) => {
    const len = b - a;
    if (len < 0.5) return;
    const n = Math.max(1, Math.round(len / 0.9));
    for (let i = 0; i <= n; i++) {
      const s = a + (len * i) / n;
      put(stat, cyl(0.06, 0.07, 0.9, 6), fenceM, vertical ? fixed : s, -0.36 + 0.45, vertical ? s : fixed);
    }
    for (const y of [0.25, 0.6]) {
      const rail = block(stat, len, 0.08, 0.06, fenceM, 0, -0.36 + y, 0, 0.02);
      if (vertical) {
        rail.rotation.y = Math.PI / 2;
        rail.position.set(fixed, rail.position.y, (a + b) / 2);
      } else rail.position.set((a + b) / 2, rail.position.y, fixed);
    }
  };
  fenceRun(fx0, fx1, fz0, false);
  fenceRun(fx0, entranceAt - pathW / 2 - 0.3, fz1, false);
  fenceRun(entranceAt + pathW / 2 + 0.3, fx1, fz1, false);
  fenceRun(fz0, fz1, fx0, true);
  fenceRun(fz0, fz1, fx1, true);

  // Trees and bushes between the hedge and the fence, and a few beyond it.
  const rnd = seeded(Math.round(B.w + B.h));
  const nearPath = (x: number, z: number) => z > bz1 && Math.abs(x - entranceAt) < pathW / 2 + 1.2;
  const scatter = (count: number, inner: number, outer: number, make: (seed: number) => THREE.Group) => {
    for (let i = 0; i < count; i++) {
      const side = Math.floor(rnd() * 4);
      const off = inner + rnd() * (outer - inner);
      let x: number;
      let z: number;
      if (side < 2) {
        x = bx0 - outer + rnd() * (bx1 - bx0 + 2 * outer);
        z = side === 0 ? bz0 - off : bz1 + off;
      } else {
        z = bz0 - outer + rnd() * (bz1 - bz0 + 2 * outer);
        x = side === 2 ? bx0 - off : bx1 + off;
      }
      if (nearPath(x, z)) continue;
      const o = make(i + count);
      o.position.set(x, -0.36, z);
      o.rotation.y = rnd() * Math.PI * 2;
      stat.add(o);
    }
  };
  const perimeter = 2 * (bx1 - bx0 + bz1 - bz0);
  scatter(Math.round(perimeter / 9), hedgeOff + 1.6, fenceOff - 1.2, tree);
  scatter(Math.round(perimeter / 6), hedgeOff + 1.1, fenceOff - 0.8, bush);
  scatter(Math.round(perimeter / 5), fenceOff + 1.5, fenceOff + 14, tree);

  const root = bake(stat);
  disposeTree(stat);
  for (const s of sides) root.add(s.full, s.stub);

  // ------------------------------------------------ planning board (redrawn, so not baked)
  let board: Diorama["board"] = null;
  const planning = L.rooms.find((r) => r.id === "planning");
  if (planning) {
    const bw = Math.min(L.board.w / TILE, 8);
    const bh = 1.6;
    const stand = whiteboardStand(bw, bh);
    stand.position.set(X(L.board.x + L.board.w / 2), 0, Z(planning.y) + 0.95);
    const standBaked = bake(stand);
    disposeTree(stand);
    root.add(standBaked);
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = Math.round((1024 * bh) / bw);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.5 }));
    mesh.position.set(stand.position.x, 0.7 + bh / 2, stand.position.z + 0.03);
    mesh.receiveShadow = true;
    root.add(mesh);
    board = { mesh, canvas, texture };
  }

  return {
    root,
    sides,
    screens,
    board,
    signs,
    approvalSignPos,
    bounds: new THREE.Box3(new THREE.Vector3(bx0, 0, bz0), new THREE.Vector3(bx1, OUTER_H, bz1)),
    at,
    px: (v) => ({ x: v.x * TILE + cx, y: v.z * TILE + cy }),
    dispose() {
      disposeTree(root);
      if (board) {
        board.texture.dispose();
        (board.mesh.material as THREE.Material).dispose();
      }
    },
  };
}
