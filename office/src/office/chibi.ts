// Chibi fruit characters, drawn pixel by pixel in code: a round fruit body that is also the face,
// big shiny eyes, blush, stubby arms with white gloves, little legs and sneakers. YesFig's own
// mascot is the fig; every agent picks a fruit (`appearance.fruit` in agents/*.yaml), its shirt
// colour becomes its sneakers, and its accessory (glasses, headset, tie, hard hat) is worn on top.
// No third-party sprites, so no licences to track, and new agents never need new art files.

import Phaser from "phaser";
import type { Appearance } from "../types";

export const CHAR_W = 20;
export const CHAR_H = 26;

export const FRUITS = ["fig", "apple", "orange", "pear", "lemon", "strawberry", "peach", "pineapple", "plum", "kiwi"] as const;
export type Fruit = (typeof FRUITS)[number];

type Dir = "down" | "up" | "side";
type Eyes = "open" | "blink" | "closed";
interface Pose {
  bob: number; // body drops by this many px (squash on steps, breathing)
  stepL: number; // foot lifted
  stepR: number;
  armL: number; // 1 = hand swung up, 2 = hand forward on the keyboard
  armR: number;
  eyes: Eyes;
}

const P = (p: Partial<Pose>): Pose => ({ bob: 0, stepL: 0, stepR: 0, armL: 0, armR: 0, eyes: "open", ...p });

/** Frame name -> direction and pose. "idle" is an alias kept for code that shows a still figure. */
const FRAMES: Record<string, [Dir, Pose]> = {
  idle: ["down", P({})],
  "down-idle": ["down", P({})],
  "down-blink": ["down", P({ eyes: "blink" })],
  "down-pass": ["down", P({ bob: 1 })],
  "down-w1": ["down", P({ stepL: 1, armR: 1 })],
  "down-w2": ["down", P({ stepR: 1, armL: 1 })],
  "down-type1": ["down", P({ armL: 2 })],
  "down-type2": ["down", P({ armR: 2, bob: 1 })],
  "down-sleep1": ["down", P({ eyes: "closed" })],
  "down-sleep2": ["down", P({ eyes: "closed", bob: 1 })],
  "up-idle": ["up", P({})],
  "up-pass": ["up", P({ bob: 1 })],
  "up-w1": ["up", P({ stepL: 1, armR: 1 })],
  "up-w2": ["up", P({ stepR: 1, armL: 1 })],
  "side-idle": ["side", P({})],
  "side-pass": ["side", P({ bob: 1 })],
  "side-w1": ["side", P({ stepL: 1, armL: 1 })],
  "side-w2": ["side", P({ stepR: 1, armR: 1 })],
};

// ---------------------------------------------------------------- colour helpers

function rgb(hex: string): [number, number, number] {
  const c = Phaser.Display.Color.HexStringToColor(hex);
  return [c.red, c.green, c.blue];
}

/** amount < 0 darkens toward a warm brown (not grey), amount > 0 lightens toward cream. */
function shade(hex: string, amount: number): string {
  const [r, g, b] = rgb(hex);
  const [tr, tg, tb] = amount < 0 ? [40, 22, 26] : [255, 246, 232];
  const t = Math.abs(amount);
  const to = (v: number, w: number) => Math.round(v + (w - v) * t);
  return `#${[to(r, tr), to(g, tg), to(b, tb)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

const INK = "#3a2826"; // outline: warm dark brown reads softer than black
const EYE = "#2b2230";
const IRIS = "#6a4f8a";
const BLUSH = "#f2939b";
const MOUTH = "#8c3a3a";
const GLOVE = "#fbf6ee";
const SOLE = "#f4ede2";
const LENS = "#3d3133";
const TIE = "#c23b3b";
const HEADSET = "#5b6680";
const HEADSET_PAD = "#8a94ad";
const HARDHAT = "#f2c230";
const STEM = "#6b4a2a";
const LEAF = "#5aa13a";
const LEAF_DARK = "#2f7a35";

// ---------------------------------------------------------------- fruit shapes

/** Half-width of the body at row y (unbobbed); 0 or less = no body on that row. */
type Shape = (y: number) => number;

const ellipse = (cy: number, rx: number, ry: number): Shape => (y) => {
  const v = (y + 0.5 - cy) / ry;
  return Math.abs(v) > 1 ? 0 : rx * Math.sqrt(1 - v * v);
};
const circle = (cy: number, r: number): Shape => (y) => {
  const d = y + 0.5 - cy;
  return Math.abs(d) > r ? 0 : Math.sqrt(r * r - d * d);
};

interface FruitArt {
  base: string;
  shape: Shape;
  top: "stem-leaf" | "fig" | "crown" | "pineapple" | "nub";
  /** Surface pattern: a colour for this pixel, or null for the plain skin. */
  texture?: (x: number, y: number, top: number) => string | null;
}

const FRUIT_ART: Record<Fruit, FruitArt> = {
  fig: {
    base: "#7a3b7e",
    // A teardrop: narrow neck at the top, full round bottom.
    shape: (y) => {
      const v = (y + 0.5 - 12.9) / 8;
      if (Math.abs(v) > 1) return 0;
      return 7.4 * Math.sqrt(1 - v * v) * (0.5 + 0.5 * Math.min(1, (v + 1) / 1.35));
    },
    top: "fig",
    texture: (x, y, top) => ((x === 6 || x === 13) && y > top + 4 && y < top + 13 && y % 3 !== 0 ? "#9d5c9c" : null),
  },
  apple: { base: "#d93a3e", shape: ellipse(12.9, 7.1, 7.6), top: "stem-leaf" },
  orange: {
    base: "#f28a1e",
    shape: ellipse(12.8, 7.2, 7.6),
    top: "stem-leaf",
    texture: (x, y) => ((x * 7 + y * 13) % 11 === 0 ? "#d9731a" : null),
  },
  pear: {
    base: "#b5cf4a",
    shape: (y) => Math.max(circle(8.6, 4.1)(y), circle(14.4, 6.6)(y)),
    top: "stem-leaf",
    texture: (x, y) => ((x * 5 + y * 3) % 13 === 0 ? "#8fae35" : null),
  },
  lemon: {
    base: "#f6d43a",
    shape: ellipse(13, 7.2, 7.4),
    top: "nub",
    texture: (x, y) => ((x * 3 + y * 7) % 9 === 0 ? "#e5bd25" : null),
  },
  strawberry: {
    base: "#e2373f",
    // Round shoulders, tapering to a point.
    shape: (y) => {
      const v = (y + 0.5 - 12.6) / 8;
      if (Math.abs(v) > 1) return 0;
      if (v < -0.35) return 7.2 * Math.sqrt(1 - ((v + 0.35) / 0.65) ** 2);
      return 7.2 * (1 - 0.78 * ((v + 0.35) / 1.35) ** 1.6);
    },
    top: "crown",
    texture: (x, y, top) => (y > top + 2 && y % 2 === 0 && (x + y) % 4 === 0 ? "#ffe27a" : null),
  },
  peach: {
    base: "#f9a27c",
    shape: ellipse(12.9, 7.1, 7.5),
    top: "stem-leaf",
    // The cleft: a soft curved line down from the stem.
    texture: (x, y, top) => (y >= top && y <= top + 5 && x === 10 - Math.floor((y - top) / 3) ? "#e0805f" : null),
  },
  pineapple: {
    base: "#e7b031",
    shape: ellipse(13.7, 6.3, 7.1),
    top: "pineapple",
    texture: (x, y) => ((x + y) % 4 === 0 || (x - y + 40) % 4 === 0 ? "#b67f1f" : null),
  },
  plum: {
    base: "#6b3fa0",
    shape: ellipse(12.8, 6.6, 7.9),
    top: "stem-leaf",
    texture: (x, y) => ((x * 11 + y * 5) % 17 === 0 ? "#9c80c8" : null),
  },
  kiwi: {
    base: "#8a6b3c",
    shape: ellipse(13, 6.9, 7.3),
    top: "nub",
    // Fuzzy skin: short darker flecks.
    texture: (x, y) => ((x * 5 + y * 9) % 7 === 0 ? "#6e5229" : (x * 3 + y * 4) % 13 === 0 ? "#a5854f" : null),
  },
};

/** The fruit an agent is drawn as: its own choice, else one picked from its shirt colour. */
export function fruitOf(a: Appearance): Fruit {
  if (a.fruit && (FRUITS as readonly string[]).includes(a.fruit)) return a.fruit as Fruit;
  let h = 0;
  for (const ch of a.shirt ?? "") h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return FRUITS[h % FRUITS.length];
}

// ---------------------------------------------------------------- the figure

type Grid = (string | null)[][];

function figure(a: Appearance, dir: Dir, p: Pose): Grid {
  const g: Grid = Array.from({ length: CHAR_H }, () => Array<string | null>(CHAR_W).fill(null));
  const set = (x: number, y: number, c: string) => {
    if (y >= 1 && y < CHAR_H - 1 && x >= 1 && x < CHAR_W - 1) g[y][x] = c;
  };
  const fruit = fruitOf(a);
  const art = FRUIT_ART[fruit];
  const hy = p.bob;
  const base = art.base;
  const dark = shade(base, -0.28);
  const light = shade(base, 0.32);
  const limb = shade(base, -0.5);
  const shoe = a.shirt || "#4a78c2";

  // Body extent (unbobbed): rows with a half-width of at least about one pixel.
  const rows: number[] = [];
  for (let y = 0; y < CHAR_H; y++) if (art.shape(y) >= 0.9) rows.push(y);
  const top = rows[0];
  const bottom = rows[rows.length - 1];
  const inBody = (x: number, y: number) => y - hy >= top && y - hy <= bottom && Math.abs(x + 0.5 - 10) <= art.shape(y - hy);
  const leftAt = (y: number) => Math.ceil(10 - art.shape(y - hy) - 0.5);
  const rightAt = (y: number) => 19 - leftAt(y);

  const ey = Math.min(top + 6, 12); // top row of the eyes (unbobbed)
  const onFaceRow = (y: number) => y >= ey - 1 && y <= ey + 5;

  // ---- legs first (they do not bob; the body squashes onto them)
  const legXs = dir === "side" ? [8, 11] : [7, 12];
  legXs.forEach((lx, i) => {
    const lifted = dir === "up" ? (i === 0 ? p.stepR : p.stepL) : i === 0 ? p.stepL : p.stepR;
    const footY = lifted ? 23 : 24;
    for (let y = bottom - 1; y < footY; y++) set(lx, y, limb);
    const toes = dir === "side" ? [lx - 1, lx, lx + 1, lx + 2] : [lx - 1, lx, lx + 1];
    toes.forEach((x) => set(x, footY, shoe));
    set(toes[toes.length - 1], footY, SOLE);
  });

  // ---- body, lit softly from the upper left
  for (let y = 1; y < CHAR_H - 1; y++) {
    const yy = y - hy;
    if (yy < top || yy > bottom) continue;
    const hw = art.shape(yy);
    for (let x = 1; x < CHAR_W - 1; x++) {
      if (!inBody(x, y)) continue;
      const nx = (x + 0.5 - 10) / Math.max(1, hw);
      const ny = (yy + 0.5 - (top + bottom + 1) / 2) / ((bottom - top + 1) / 2);
      let c = base;
      if (nx * 0.75 + ny * 0.75 > 0.78 || ny > 0.86) c = dark;
      else if ((nx + 0.5) ** 2 + (ny + 0.55) ** 2 < 0.06) c = light;
      const onFace = dir !== "up" && onFaceRow(yy) && (dir === "down" ? x >= 4 && x <= 15 : x >= 11);
      const tex = !onFace && c !== light ? art.texture?.(x, yy, top) : null;
      set(x, y, tex ?? c);
    }
  }
  const shineY = top + Math.max(1, Math.round((bottom - top) * 0.22)) + hy;
  set(leftAt(shineY) + 2, shineY, "#ffffff");
  if (fruit === "apple") {
    g[top + hy][9] = null; // the dip around the stem
    g[top + hy][10] = null;
  }

  // ---- what grows on top
  const ty = top + hy;
  if (art.top === "stem-leaf" || art.top === "fig") {
    const stem = art.top === "fig" ? LEAF_DARK : STEM;
    set(10, ty - 1, stem);
    set(10, ty - 2, stem);
    if (art.top === "fig") set(9, ty - 2, stem);
    const leaf: [number, number][] = [
      [11, ty - 2],
      [12, ty - 2],
      [12, ty - 3],
      [13, ty - 3],
      [11, ty - 1],
    ];
    leaf.forEach(([x, y], i) => set(dir === "up" ? 19 - x : x, y, i === 1 ? LEAF_DARK : LEAF));
  } else if (art.top === "nub") {
    set(9, ty - 1, shade(base, -0.15));
    set(10, ty - 1, shade(base, -0.15));
  } else if (art.top === "crown") {
    set(10, ty - 1, LEAF_DARK);
    for (let x = 4; x <= 15; x++) if (inBody(x, ty) || inBody(x, ty + 1)) set(x, ty, LEAF);
    [5, 7, 9, 10, 12, 14].forEach((x) => set(x, ty + 1, x % 2 ? LEAF_DARK : LEAF));
    [6, 10, 13].forEach((x) => set(x, ty + 2, LEAF_DARK));
    [8, 11].forEach((x) => set(x, ty - 1, LEAF));
  } else if (art.top === "pineapple") {
    const crown: [number, number[]][] = [
      [ty - 5, [9, 10]],
      [ty - 4, [8, 10, 11]],
      [ty - 3, [7, 9, 10, 12]],
      [ty - 2, [6, 8, 9, 10, 11, 13]],
      [ty - 1, [7, 8, 9, 10, 11, 12]],
    ];
    crown.forEach(([y, xs]) => xs.forEach((x) => set(x, y, (x + y) % 3 === 0 ? LEAF_DARK : LEAF)));
  }

  // ---- arms with white gloves
  const ay = ey + 3 + hy; // shoulder row
  if (dir === "side") {
    const hx = p.armL ? 12 : p.armR ? 7 : 9;
    set(9, ay, limb);
    set(hx, ay + 1, GLOVE);
    set(hx + 1, ay + 1, GLOVE);
  } else {
    const arm = (side: -1 | 1, lift: number) => {
      const edge = side < 0 ? leftAt(ay) : rightAt(ay);
      set(edge + side, ay, limb);
      if (lift === 2) {
        // Hand forward, resting on the keyboard in front of the body.
        set(edge, ay + 1, limb);
        set(edge - side, ay + 2, GLOVE);
        set(edge - side * 2, ay + 2, GLOVE);
        return;
      }
      const hand = ay + 1 - lift;
      set(edge + side * 2, hand, GLOVE);
      set(edge + side * 2, hand + 1, GLOVE);
    };
    arm(-1, dir === "up" ? p.armR : p.armL);
    arm(1, dir === "up" ? p.armL : p.armR);
  }

  // ---- face
  const fy = ey + hy;
  if (dir === "down") {
    for (const ex of [6, 12]) {
      if (p.eyes === "open") {
        for (let y = fy; y <= fy + 2; y++) {
          set(ex, y, EYE);
          set(ex + 1, y, EYE);
        }
        set(ex, fy, "#ffffff");
        set(ex + 1, fy + 2, IRIS);
      } else {
        const row = p.eyes === "blink" ? fy + 2 : fy + 1;
        set(ex, row, EYE);
        set(ex + 1, row, EYE);
      }
    }
    set(5, fy + 3, BLUSH);
    set(14, fy + 3, BLUSH);
    set(9, fy + 4, MOUTH);
    if (p.eyes !== "closed") set(10, fy + 4, MOUTH);
  } else if (dir === "side") {
    if (p.eyes === "open") {
      for (let y = fy; y <= fy + 2; y++) {
        set(13, y, EYE);
        set(14, y, EYE);
      }
      set(13, fy, "#ffffff");
      set(14, fy + 2, IRIS);
    } else {
      set(13, fy + 2, EYE);
      set(14, fy + 2, EYE);
    }
    set(15, fy + 3, BLUSH);
    set(Math.min(16, rightAt(fy + 4) - 1), fy + 4, MOUTH);
  }

  // ---- accessories
  if (a.accessory === "glasses" && dir !== "up") {
    const box = (x0: number) => {
      for (let x = x0; x <= x0 + 3; x++) {
        set(x, fy - 1, LENS);
        set(x, fy + 3, LENS);
      }
      for (let y = fy; y <= fy + 2; y++) {
        set(x0, y, LENS);
        set(x0 + 3, y, LENS);
      }
    };
    if (dir === "down") {
      box(5);
      box(11);
    } else {
      box(12);
      for (let x = Math.max(leftAt(fy) + 1, 9); x <= 11; x++) set(x, fy, LENS);
    }
  }
  if (a.accessory === "tie" && dir === "down") {
    // White collar points with a knot between them, the tie below.
    set(8, fy + 6, GLOVE);
    set(11, fy + 6, GLOVE);
    set(9, fy + 6, TIE);
    set(10, fy + 6, TIE);
    set(9, fy + 7, TIE);
    set(10, fy + 7, shade(TIE, -0.15));
    set(9, fy + 8, shade(TIE, -0.15));
  }
  if (a.accessory === "headset") {
    // Band over the top of the fruit, ear cups at the sides, a mic toward the mouth.
    for (let x = 5; x <= 14; x++) {
      let y = ty;
      while (y < CHAR_H - 1 && !inBody(x, y)) y++;
      if (y < CHAR_H - 1 && !g[y - 1]?.[x]) set(x, y - 1, HEADSET);
    }
    if (dir === "side") {
      set(8, fy, HEADSET);
      set(8, fy + 1, HEADSET);
      set(9, fy + 2, HEADSET);
      [10, 11, 12].forEach((x) => set(x, fy + 3, HEADSET));
    } else {
      const l = leftAt(fy + 1);
      const r = rightAt(fy + 1);
      for (let y = fy; y <= fy + 2; y++) {
        set(l - 1, y, HEADSET);
        set(l, y, y === fy + 1 ? HEADSET_PAD : HEADSET);
        set(r + 1, y, HEADSET);
        set(r, y, y === fy + 1 ? HEADSET_PAD : HEADSET);
      }
      if (dir === "down") [l + 1, l + 2, l + 3].forEach((x, i) => set(x, fy + 3 + (i ? 1 : 0), HEADSET));
    }
  }
  if (a.accessory === "hardhat") {
    for (let y = ty - 3; y <= ty + 1; y++)
      for (let x = 4; x <= 15; x++)
        if (((x + 0.5 - 10) / 5.5) ** 2 + ((y + 0.5 - (ty + 1)) / 3.6) ** 2 <= 1) set(x, y, y === ty - 2 && x < 9 ? "#ffe27a" : HARDHAT);
    for (let x = 3; x <= 16; x++) set(x, ty + 1, shade(HARDHAT, -0.2));
  }

  // ---- outline: every empty pixel touching the figure becomes ink
  const out = g.map((row) => row.slice());
  for (let y = 0; y < CHAR_H; y++)
    for (let x = 0; x < CHAR_W; x++) {
      if (g[y][x]) continue;
      const near = [g[y - 1]?.[x], g[y + 1]?.[x], g[y]?.[x - 1], g[y]?.[x + 1]].some(Boolean);
      if (near) out[y][x] = INK;
    }
  return out;
}

function paint(ctx: CanvasRenderingContext2D, grid: Grid, ox: number, oy: number, scale = 1, crop?: { x: number; y: number; w: number; h: number }): void {
  const c = crop ?? { x: 0, y: 0, w: CHAR_W, h: CHAR_H };
  for (let y = c.y; y < c.y + c.h; y++)
    for (let x = c.x; x < c.x + c.w; x++) {
      const v = grid[y]?.[x];
      if (!v) continue;
      ctx.fillStyle = v;
      ctx.fillRect(ox + (x - c.x) * scale, oy + (y - c.y) * scale, scale, scale);
    }
}

/** Portrait for the DOM panels (3:4, same pixels as the office sprite). */
export function avatarCanvas(a: Appearance, scale = 3): HTMLCanvasElement {
  const crop = { x: 1, y: 0, w: 18, h: 24 };
  const canvas = document.createElement("canvas");
  canvas.width = crop.w * scale;
  canvas.height = crop.h * scale;
  canvas.className = "avatar";
  paint(canvas.getContext("2d")!, figure(a, "down", P({})), 0, 0, scale, crop);
  return canvas;
}

/** Every pose of one look side by side, for checking the art (dev only). */
export function contactSheet(a: Appearance, scale = 4): HTMLCanvasElement {
  const names = Object.keys(FRAMES);
  const canvas = document.createElement("canvas");
  canvas.width = CHAR_W * names.length * scale;
  canvas.height = CHAR_H * scale;
  const ctx = canvas.getContext("2d")!;
  names.forEach((name, i) => paint(ctx, figure(a, ...FRAMES[name]), i * CHAR_W * scale, 0, scale));
  return canvas;
}

/** Creates (once) every frame for an agent's look. Returns the texture key. */
export function ensureCharacterTexture(scene: Phaser.Scene, key: string, a: Appearance): string {
  if (scene.textures.exists(key)) return key;
  const names = Object.keys(FRAMES);
  const tex = scene.textures.createCanvas(key, CHAR_W * names.length, CHAR_H);
  if (!tex) throw new Error(`could not create texture ${key}`);
  const ctx = tex.getContext();
  names.forEach((name, i) => {
    const [dir, pose] = FRAMES[name];
    paint(ctx, figure(a, dir, pose), i * CHAR_W, 0);
    tex.add(name, 0, i * CHAR_W, 0, CHAR_W, CHAR_H);
  });
  tex.refresh();
  return key;
}

export type Anim = "walk-down" | "walk-up" | "walk-side" | "idle" | "type" | "sleep" | "play";

/** Registers this character's animations (once) and returns their keys. */
export function ensureAnims(scene: Phaser.Scene, key: string): Record<Anim, string> {
  const keys = {
    "walk-down": `${key}-walk-down`,
    "walk-up": `${key}-walk-up`,
    "walk-side": `${key}-walk-side`,
    idle: `${key}-idle`,
    type: `${key}-type`,
    sleep: `${key}-sleep`,
    play: `${key}-play`,
  } as Record<Anim, string>;
  const make = (anim: string, frames: (string | [string, number])[], frameRate: number) => {
    if (scene.anims.exists(anim)) return;
    scene.anims.create({
      key: anim,
      frames: frames.map((f) => (Array.isArray(f) ? { key, frame: f[0], duration: f[1] } : { key, frame: f })),
      frameRate,
      repeat: -1,
    });
  };
  for (const d of ["down", "up", "side"]) make(`${key}-walk-${d}`, [`${d}-w1`, `${d}-pass`, `${d}-w2`, `${d}-pass`], 8);
  // Idle: still, with a blink now and then (and a double blink).
  make(keys.idle, [["down-idle", 2600], ["down-blink", 110], ["down-idle", 1900], ["down-blink", 90], ["down-idle", 120], ["down-blink", 90]], 1);
  make(keys.type, ["down-type1", "down-type2"], 6);
  make(keys.sleep, ["down-sleep1", "down-sleep2"], 1.2);
  make(keys.play, ["side-idle", "side-pass"], 4); // bouncing on the toes, side on to the table
  return keys;
}
