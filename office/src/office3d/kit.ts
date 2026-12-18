// Low-poly furniture kit: desks, chairs, plants, sofas and so on, built from a few rounded boxes,
// cylinders and faceted blobs. Units are office tiles (1 unit = 1 tile of the 2D map). Every piece
// stands on y = 0 with its front facing +z, so the caller only places and turns it.
// Geometries and materials are shared through small caches: a hundred desks reuse one set.

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { seeded } from "./textures";

// ---------------------------------------------------------------- shared materials and shapes

const mats = new Map<string, THREE.MeshStandardMaterial>();
const geos = new Map<string, THREE.BufferGeometry>();

export interface MatOpts {
  rough?: number;
  flat?: boolean; // faceted shading for the low-poly look on organic shapes
  emissive?: string;
  emissiveIntensity?: number;
  map?: THREE.Texture;
}

/** A matte pastel material, shared by colour and options. */
export function mat(color: string, o: MatOpts = {}): THREE.MeshStandardMaterial {
  const key = `${color}|${o.rough ?? 0.85}|${o.flat ? 1 : 0}|${o.emissive ?? ""}|${o.emissiveIntensity ?? 1}|${o.map?.uuid ?? ""}`;
  let m = mats.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      roughness: o.rough ?? 0.85,
      metalness: 0,
      flatShading: o.flat ?? false,
      map: o.map ?? null,
    });
    if (o.emissive) {
      m.emissive.set(o.emissive);
      m.emissiveIntensity = o.emissiveIntensity ?? 1;
    }
    mats.set(key, m);
  }
  return m;
}

function geo<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  let g = geos.get(key) as T | undefined;
  if (!g) {
    g = make();
    geos.set(key, g);
  }
  return g;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** Box with gently rounded edges (the "bevel" that makes things look soft). */
export function rbox(w: number, h: number, d: number, r = 0.04): THREE.BufferGeometry {
  const rr = Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001);
  return geo(`rb:${r3(w)}:${r3(h)}:${r3(d)}:${r3(rr)}`, () => new RoundedBoxGeometry(w, h, d, 2, Math.max(0.001, rr)));
}

export function cyl(top: number, bottom: number, h: number, seg = 12): THREE.BufferGeometry {
  return geo(`cy:${r3(top)}:${r3(bottom)}:${r3(h)}:${seg}`, () => new THREE.CylinderGeometry(top, bottom, h, seg));
}

export function sphere(r: number, w = 14, h = 10): THREE.BufferGeometry {
  return geo(`sp:${r3(r)}:${w}:${h}`, () => new THREE.SphereGeometry(r, w, h));
}

/** Faceted blob (icosahedron) for leaves, bushes and tree crowns. */
export function ico(r: number, detail = 0): THREE.BufferGeometry {
  return geo(`ic:${r3(r)}:${detail}`, () => new THREE.IcosahedronGeometry(r, detail));
}

export interface Place {
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
  shadow?: boolean; // casts a shadow (default true)
}

/** Adds a mesh to `parent` with its centre at (x, y, z). */
export function put(parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, p: Place = {}): THREE.Mesh {
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(x, y, z);
  mesh.rotation.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0);
  mesh.scale.set(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1);
  mesh.castShadow = p.shadow ?? true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Rounded box standing on `y0` (its bottom), centred on x/z. */
export function block(parent: THREE.Object3D, w: number, h: number, d: number, color: string | THREE.Material, x: number, y0: number, z: number, r = 0.04, p: Place = {}): THREE.Mesh {
  return put(parent, rbox(w, h, d, r), typeof color === "string" ? mat(color) : color, x, y0 + h / 2, z, p);
}

// ---------------------------------------------------------------- palette

export const WOOD = "#e9cfa8";
export const WOOD_DARK = "#c99d72";
export const CREAM = "#f7efe2";
export const INK = "#4a3a36";
export const TERRACOTTA = "#d98b65";
const LEAVES = ["#6fb06a", "#5d9e5f", "#82c178"];

// ---------------------------------------------------------------- office furniture

export const DESK_H = 0.74;

/** Work desk: soft wooden top on two pastel side panels with a modesty panel at the front. */
export function desk(w = 2.4, d = 1.0, side = "#f3e6d4"): THREE.Group {
  const g = new THREE.Group();
  block(g, w, 0.09, d, WOOD, 0, DESK_H - 0.09, 0, 0.035);
  for (const sx of [-1, 1]) block(g, 0.09, DESK_H - 0.09, d * 0.88, side, sx * (w / 2 - 0.14), 0, 0, 0.03);
  block(g, w - 0.4, 0.34, 0.05, side, 0, 0.3, d / 2 - 0.12, 0.02);
  return g;
}

/** Monitor on a stand, screen facing -z (toward the person sitting behind the desk). */
export function monitor(): THREE.Group {
  const g = new THREE.Group();
  put(g, cyl(0.16, 0.18, 0.03, 16), mat("#5b5f6e"), 0, 0.015, 0);
  put(g, rbox(0.06, 0.26, 0.05, 0.02), mat("#5b5f6e"), 0, 0.16, 0.02);
  block(g, 0.84, 0.52, 0.07, "#3f4252", 0, 0.22, 0.02, 0.03);
  return g;
}

/** The glowing face of a monitor: one shared plane, drawn for every desk at once (instanced). */
export const SCREEN_W = 0.76;
export const SCREEN_H = 0.44;

/** Office chair: cushion and back in the area's colour, a post and a round foot. Back toward -z. */
export function chair(color: string): THREE.Group {
  const g = new THREE.Group();
  put(g, cyl(0.26, 0.3, 0.05, 14), mat("#6b6f7d"), 0, 0.03, 0);
  put(g, cyl(0.035, 0.035, 0.36, 8), mat("#8a8e9b"), 0, 0.22, 0);
  block(g, 0.6, 0.11, 0.58, color, 0, 0.4, 0, 0.05);
  block(g, 0.58, 0.56, 0.11, color, 0, 0.5, -0.27, 0.05);
  return g;
}

/** Potted plant: terracotta pot with a few faceted leaf clusters. `tall` makes a floor plant. */
export function plant(seed = 1, tall = false): THREE.Group {
  const g = new THREE.Group();
  const rnd = seeded(seed * 97 + 13);
  const ph = tall ? 0.42 : 0.3;
  put(g, cyl(0.24, 0.18, ph, 12), mat(TERRACOTTA), 0, ph / 2, 0);
  put(g, cyl(0.26, 0.26, 0.05, 12), mat("#e7a07c"), 0, ph, 0);
  put(g, cyl(0.21, 0.21, 0.02, 12), mat("#6b4a3a"), 0, ph + 0.02, 0, { shadow: false });
  const n = tall ? 5 : 3;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd();
    const rad = tall ? 0.16 : 0.1;
    const y = ph + (tall ? 0.25 + i * 0.18 : 0.18 + rnd() * 0.1);
    put(g, ico(tall ? 0.26 : 0.22, 0), mat(LEAVES[i % LEAVES.length], { flat: true }), Math.cos(a) * rad, y, Math.sin(a) * rad, {
      ry: rnd() * 3,
      rx: rnd(),
      sy: 0.85,
    });
  }
  return g;
}

/** Bookshelf against a wall, books in mixed pastel colours. Front toward +z. */
export function bookshelf(w = 1.6, h = 1.7, seed = 1): THREE.Group {
  const g = new THREE.Group();
  const d = 0.42;
  const frame = mat(WOOD_DARK);
  block(g, w, h, 0.05, frame, 0, 0, -d / 2 + 0.025, 0.02);
  for (const sx of [-1, 1]) block(g, 0.06, h, d, frame, sx * (w / 2 - 0.03), 0, 0, 0.02);
  const shelves = 4;
  const rnd = seeded(seed * 31 + 7);
  const colors = ["#e58f8f", "#8fb8e5", "#f2c879", "#9fd3a8", "#c3a3d9", "#f4b6c2", "#7fc7c2"];
  for (let s = 0; s < shelves; s++) {
    const y = (s * (h - 0.06)) / shelves;
    block(g, w - 0.08, 0.05, d, frame, 0, y, 0, 0.01);
    if (s === shelves - 1 && rnd() < 0.5) continue;
    let x = -w / 2 + 0.12;
    while (x < w / 2 - 0.2) {
      const bw = 0.06 + rnd() * 0.06;
      const bh = 0.22 + rnd() * 0.12;
      block(g, bw, bh, 0.28, colors[Math.floor(rnd() * colors.length)], x + bw / 2, y + 0.05, 0.02, 0.01, { shadow: false });
      x += bw + 0.01 + (rnd() < 0.12 ? 0.15 : 0);
    }
  }
  block(g, w, 0.05, d, frame, 0, h - 0.05, 0, 0.01);
  return g;
}

/** Long meeting table on two pedestals. */
export function meetingTable(w: number, d: number): THREE.Group {
  const g = new THREE.Group();
  block(g, w, 0.1, d, WOOD, 0, DESK_H - 0.1, 0, 0.05);
  for (const sx of [-1, 1]) {
    put(g, cyl(0.09, 0.09, DESK_H - 0.12, 10), mat("#bfa58a"), sx * w * 0.3, (DESK_H - 0.1) / 2, 0);
    block(g, 0.55, 0.05, d * 0.55, "#bfa58a", sx * w * 0.3, 0, 0, 0.02);
  }
  return g;
}

/** Plump sofa with two seat cushions. Back toward -z. */
export function sofa(w: number, color: string): THREE.Group {
  const g = new THREE.Group();
  const d = 1.0;
  block(g, w, 0.3, d, color, 0, 0.08, 0, 0.08);
  block(g, w - 0.1, 0.62, 0.28, color, 0, 0.2, -d / 2 + 0.14, 0.1);
  for (const sx of [-1, 1]) block(g, 0.28, 0.5, d, color, sx * (w / 2 - 0.14), 0.08, 0, 0.1);
  const cw = (w - 0.6) / 2;
  for (const sx of [-1, 1]) block(g, cw - 0.04, 0.16, d - 0.34, mat(color, { rough: 0.95 }), sx * (cw / 2 + 0.01), 0.38, 0.12, 0.07);
  for (const sx of [-1, 1]) put(g, cyl(0.04, 0.03, 0.1, 6), mat(WOOD_DARK), sx * (w / 2 - 0.2), 0.04, d / 2 - 0.15);
  return g;
}

/** Table-tennis table: green top with white lines and a net across the middle (x is the long side). */
export function pingPongTable(w: number, d: number): THREE.Group {
  const g = new THREE.Group();
  const top = DESK_H - 0.05;
  block(g, w, 0.05, d, "#4f9e86", 0, top, 0, 0.02);
  const line = mat("#ffffff", { rough: 0.6 });
  block(g, w - 0.04, 0.012, 0.04, line, 0, top + 0.05, d / 2 - 0.04, 0.005, { shadow: false });
  block(g, w - 0.04, 0.012, 0.04, line, 0, top + 0.05, -d / 2 + 0.04, 0.005, { shadow: false });
  block(g, w - 0.04, 0.012, 0.02, line, 0, top + 0.05, 0, 0.005, { shadow: false });
  block(g, 0.03, 0.16, d + 0.12, "#f4f1ea", 0, top + 0.05, 0, 0.01);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) put(g, cyl(0.04, 0.04, top, 8), mat("#6b6f7d"), sx * (w / 2 - 0.2), top / 2, sz * (d / 2 - 0.15));
  return g;
}

/** Reception counter with a wooden top and a coloured band at the front. */
export function counter(w: number, accent: string): THREE.Group {
  const g = new THREE.Group();
  block(g, w, 1.0, 0.7, CREAM, 0, 0, 0, 0.06);
  block(g, w + 0.1, 0.08, 0.82, WOOD, 0, 1.0, 0, 0.03);
  block(g, w - 0.3, 0.12, 0.04, accent, 0, 0.6, 0.35, 0.02, { shadow: false });
  return g;
}

export function waterCooler(): THREE.Group {
  const g = new THREE.Group();
  block(g, 0.44, 0.9, 0.42, "#eef1f4", 0, 0, 0, 0.05);
  put(g, cyl(0.17, 0.17, 0.45, 14), mat("#9fd0ef", { rough: 0.25 }), 0, 1.12, 0);
  put(g, rbox(0.08, 0.06, 0.06, 0.02), mat("#5aa0d8"), 0, 0.7, 0.22);
  return g;
}

/** Coffee machine on a small cabinet, with a mug. */
export function coffeeCorner(): THREE.Group {
  const g = new THREE.Group();
  block(g, 1.1, 0.8, 0.55, "#f0e2cf", 0, 0, 0, 0.04);
  block(g, 1.16, 0.05, 0.6, WOOD, 0, 0.8, 0, 0.02);
  block(g, 0.42, 0.52, 0.38, "#4a4e5c", -0.2, 0.85, -0.02, 0.06);
  block(g, 0.3, 0.06, 0.2, "#c9ccd4", -0.2, 0.85, 0.1, 0.02);
  put(g, cyl(0.06, 0.05, 0.11, 10), mat("#ffffff"), 0.28, 0.91, 0.05);
  return g;
}

export function bench(w: number): THREE.Group {
  const g = new THREE.Group();
  block(g, w, 0.08, 0.45, WOOD, 0, 0.38, 0, 0.03);
  for (const sx of [-1, 1]) block(g, 0.08, 0.38, 0.38, WOOD_DARK, sx * (w / 2 - 0.2), 0, 0, 0.02);
  return g;
}

export function rug(w: number, d: number, color: string): THREE.Group {
  const g = new THREE.Group();
  block(g, w, 0.025, d, mat(color, { rough: 1 }), 0, 0.004, 0, 0.012, { shadow: false });
  block(g, w - 0.3, 0.026, d - 0.3, mat(color, { rough: 1, emissive: "#ffffff", emissiveIntensity: 0.12 }), 0, 0.006, 0, 0.012, { shadow: false });
  return g;
}

/** Floor lamp with a warm cone shade. */
export function floorLamp(): THREE.Group {
  const g = new THREE.Group();
  put(g, cyl(0.2, 0.22, 0.04, 14), mat("#6b6f7d"), 0, 0.02, 0);
  put(g, cyl(0.025, 0.025, 1.5, 8), mat("#8a8e9b"), 0, 0.77, 0);
  put(g, cyl(0.14, 0.3, 0.32, 14), mat("#fff1d1", { emissive: "#ffd9a0", emissiveIntensity: 0.35 }), 0, 1.58, 0);
  return g;
}

/** Whiteboard on legs; the board face is a separate textured plane the caller adds. */
export function whiteboardStand(w: number, h: number): THREE.Group {
  const g = new THREE.Group();
  for (const sx of [-1, 1]) {
    put(g, cyl(0.03, 0.03, h + 0.7, 8), mat("#9aa0ad"), sx * (w / 2 + 0.05), (h + 0.7) / 2, 0);
    block(g, 0.08, 0.04, 0.5, "#9aa0ad", sx * (w / 2 + 0.05), 0, 0, 0.015);
  }
  block(g, w + 0.16, h + 0.16, 0.06, "#8a6a52", 0, 0.62, 0, 0.03);
  block(g, w * 0.98, 0.06, 0.16, "#8a6a52", 0, 0.62, 0.06, 0.02); // marker tray
  return g;
}

// ---------------------------------------------------------------- outdoors

/** Trimmed hedge along x, `len` long. */
export function hedge(len: number): THREE.Group {
  const g = new THREE.Group();
  block(g, len, 0.75, 0.8, mat("#5f9e57", { flat: true, rough: 1 }), 0, 0, 0, 0.18);
  return g;
}

export function tree(seed: number): THREE.Group {
  const g = new THREE.Group();
  const rnd = seeded(seed * 53 + 1);
  const s = 0.8 + rnd() * 0.5;
  put(g, cyl(0.12 * s, 0.17 * s, 1.3 * s, 7), mat("#9b6b4a", { flat: true }), 0, 0.65 * s, 0);
  const greens = ["#6aad62", "#7dbb6c", "#5c9d58"];
  for (let i = 0; i < 3; i++)
    put(g, ico((0.75 - i * 0.12) * s, 0), mat(greens[i], { flat: true, rough: 1 }), (rnd() - 0.5) * 0.4 * s, (1.5 + i * 0.5) * s, (rnd() - 0.5) * 0.4 * s, { ry: rnd() * 3 });
  return g;
}

/** Round bush, sometimes with a few flowers. */
export function bush(seed: number): THREE.Group {
  const g = new THREE.Group();
  const rnd = seeded(seed * 71 + 3);
  const s = 0.6 + rnd() * 0.4;
  put(g, ico(0.5 * s, 1), mat("#6aa95f", { flat: true, rough: 1 }), 0, 0.35 * s, 0, { sy: 0.8 });
  if (rnd() < 0.6) {
    const c = ["#f7a8b8", "#fff3a6", "#ffffff", "#c9a8f2"][Math.floor(rnd() * 4)];
    for (let i = 0; i < 5; i++) {
      const a = rnd() * Math.PI * 2;
      put(g, sphere(0.06, 6, 4), mat(c), Math.cos(a) * 0.38 * s, (0.4 + rnd() * 0.25) * s, Math.sin(a) * 0.38 * s, { shadow: false });
    }
  }
  return g;
}
