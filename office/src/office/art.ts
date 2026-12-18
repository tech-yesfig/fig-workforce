// Pixel art drawn in code: no third-party sprite sheets, so no asset licences to track.
// A sprite pack (e.g. CC0 Kenney, or a purchased pack kept in a private repo) can replace these
// later without touching the scene logic: keep the texture keys and frame names.

import Phaser from "phaser";
import type { Appearance } from "../types";

export { CHAR_W, CHAR_H, avatarCanvas, contactSheet, ensureCharacterTexture, ensureAnims, fruitOf, type Anim } from "./chibi";

export const HUMAN_LOOK: Appearance = {
  skin: "#e0ac69",
  hair: "#3b3b3b",
  hair_style: "short",
  shirt: "#6d2e5b",
  pants: "#343a40",
  accessory: "tie",
  fruit: "plum",
};

// ------------------------------------------------------------------ furniture (Graphics)

export const COLORS = {
  void: 0x2a2220,
  wall: 0xe9dcc6,
  wallTop: 0xf6ecdb,
  wallTrim: 0x8c6a4f,
  baseboard: 0x6b4f3a,
  outline: 0x1e1816,
  ink: 0x3a2826,
  deskTop: 0xd2a06a,
  deskFront: 0x9a6c43,
  chair: 0x7a4a6a,
  monitor: 0x2b2826,
  plantPot: 0xb4643d,
  plant: 0x5f9a45,
  plantDark: 0x3f7531,
  sofa: 0x8e4479,
  sofaDark: 0x6d2e5b,
  table: 0xb3824f,
  rug: 0x5f8a3a,
  board: 0xfbf6ea,
  boardFrame: 0x7a5a3f,
  paper: 0xffffff,
  counter: 0x6d2e5b,
  counterTop: 0xf1e2ec,
};

export function hex(color: string): number {
  return Phaser.Display.Color.HexStringToColor(color).color;
}

export function mix(a: number, b: number, t: number): number {
  const ca = Phaser.Display.Color.IntegerToColor(a);
  const cb = Phaser.Display.Color.IntegerToColor(b);
  const r = Math.round(ca.red + (cb.red - ca.red) * t);
  const g = Math.round(ca.green + (cb.green - ca.green) * t);
  const bl = Math.round(ca.blue + (cb.blue - ca.blue) * t);
  return Phaser.Display.Color.GetColor(r, g, bl);
}


/** Chibi furniture: soft rounded shapes with a warm ink outline and a highlight edge. */
function blob(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, color: number, r = 3): void {
  g.fillStyle(COLORS.ink, 1);
  g.fillRoundedRect(x - 1, y - 1, w + 2, h + 2, r + 1);
  g.fillStyle(color, 1);
  g.fillRoundedRect(x, y, w, h, r);
}

export function drawFloor(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, tint: number, tile: number): void {
  // Warm wood planks, lightly tinted by the department colour; staggered seams read as real boards.
  const base = mix(0xc79a6b, tint, 0.12);
  const alt = mix(0xbd8f60, tint, 0.14);
  const seam = mix(0x9c7149, tint, 0.1);
  const plank = tile / 2;
  for (let ty = 0, row = 0; ty < h; ty += plank, row++) {
    const rh = Math.min(plank, h - ty);
    g.fillStyle(row % 2 ? alt : base, 1);
    g.fillRect(x, y + ty, w, rh);
    g.fillStyle(seam, 1);
    g.fillRect(x, y + ty + rh - 1, w, 1);
    const offset = (row * 23) % (tile * 3);
    for (let tx = offset; tx < w; tx += tile * 3) g.fillRect(x + tx, y + ty, 1, rh - 1);
  }
}

export function drawWall(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, tint: number): void {
  g.fillStyle(mix(COLORS.wall, tint, 0.1), 1);
  g.fillRect(x, y, w, h);
  g.fillStyle(COLORS.wallTop, 1);
  g.fillRect(x, y, w, 3);
  // Windows let daylight in along the back wall.
  for (let wx = x + 10; wx + 18 < x + w - 6; wx += 44) {
    g.fillStyle(COLORS.wallTrim, 1);
    g.fillRect(wx - 1, y + 5, 20, 15);
    g.fillStyle(0xbfe0f0, 1);
    g.fillRect(wx, y + 6, 18, 13);
    g.fillStyle(0xe6f4fa, 1);
    g.fillRect(wx + 2, y + 7, 5, 5);
    g.fillStyle(COLORS.wallTrim, 1);
    g.fillRect(wx + 8, y + 6, 1, 13);
  }
  g.fillStyle(COLORS.baseboard, 1);
  g.fillRect(x, y + h - 3, w, 3);
}

export function drawDesk(g: Phaser.GameObjects.Graphics, x: number, y: number, w = 44): void {
  g.fillStyle(COLORS.ink, 1);
  g.fillRoundedRect(x + 1, y + 14, 5, 6, 1); // stubby legs
  g.fillRoundedRect(x + w - 6, y + 14, 5, 6, 1);
  g.fillStyle(0x8a5f3c, 1);
  g.fillRect(x + 2, y + 15, 3, 4);
  g.fillRect(x + w - 5, y + 15, 3, 4);
  blob(g, x, y, w, 16, COLORS.deskFront, 4);
  g.fillStyle(COLORS.deskTop, 1);
  g.fillRoundedRect(x, y, w, 9, { tl: 4, tr: 4, bl: 1, br: 1 });
  g.fillStyle(0xeac08e, 1);
  g.fillRect(x + 3, y + 1, w - 6, 1); // shine on the top edge
  g.fillStyle(0x7d5434, 1);
  g.fillRect(x + 1, y + 9, w - 2, 1);
  g.fillStyle(0xb98455, 1);
  g.fillRoundedRect(x + w - 15, y + 11, 10, 3, 1); // drawer
  g.fillStyle(0xf3d9a8, 1);
  g.fillRect(x + w - 11, y + 12, 2, 1);
}

export function drawChairBack(g: Phaser.GameObjects.Graphics, cx: number, feetY: number): void {
  blob(g, cx - 9, feetY - 22, 18, 15, COLORS.chair, 6);
  g.fillStyle(0x9a6488, 1);
  g.fillRoundedRect(cx - 6, feetY - 20, 12, 9, 4); // cushion
  g.fillStyle(0xc391b2, 1);
  g.fillRect(cx - 4, feetY - 19, 4, 1);
}

export function drawPlant(g: Phaser.GameObjects.Graphics, x: number, y: number): void {
  // A little potted fig tree: round leafy crown, purple figs, terracotta pot.
  g.fillStyle(COLORS.ink, 1);
  g.fillCircle(x + 6, y + 4, 7);
  g.fillCircle(x + 2, y + 7, 5);
  g.fillCircle(x + 10, y + 7, 5);
  g.fillStyle(COLORS.plantDark, 1);
  g.fillCircle(x + 6, y + 4, 6);
  g.fillCircle(x + 2, y + 7, 4);
  g.fillCircle(x + 10, y + 7, 4);
  g.fillStyle(COLORS.plant, 1);
  g.fillCircle(x + 5, y + 3, 4);
  g.fillCircle(x + 9, y + 6, 3);
  g.fillStyle(0x8cc46a, 1);
  g.fillRect(x + 3, y + 1, 3, 1);
  g.fillRect(x + 8, y + 4, 2, 1);
  g.fillStyle(0x6d2e5b, 1); // figs
  g.fillRect(x + 2, y + 6, 2, 2);
  g.fillRect(x + 9, y + 2, 2, 2);
  g.fillRect(x + 7, y + 8, 2, 2);
  blob(g, x + 2, y + 10, 8, 7, COLORS.plantPot, 2);
  g.fillStyle(0xd98a5c, 1);
  g.fillRect(x + 1, y + 10, 10, 2); // rim
  g.fillStyle(0xf0b088, 1);
  g.fillRect(x + 3, y + 10, 3, 1);
}

export function drawSofa(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number): void {
  blob(g, x, y, w, 13, COLORS.sofaDark, 5); // back
  const seats = Math.max(1, Math.round((w - 8) / 22));
  const sw = (w - 8) / seats;
  for (let i = 0; i < seats; i++) {
    blob(g, x + 4 + i * sw, y + 4, sw - 1, 8, COLORS.sofa, 4); // back cushions
    blob(g, x + 4 + i * sw, y + 11, sw - 1, 8, COLORS.sofa, 3); // seat cushions
    g.fillStyle(0xb36a9e, 1);
    g.fillRect(x + 7 + i * sw, y + 12, Math.max(2, sw - 8), 1);
  }
  blob(g, x, y + 6, 6, 14, COLORS.sofaDark, 3); // plump arms
  blob(g, x + w - 6, y + 6, 6, 14, COLORS.sofaDark, 3);
  g.fillStyle(0xa25790, 1);
  g.fillRect(x + 1, y + 7, 3, 1);
  g.fillRect(x + w - 5, y + 7, 3, 1);
}

export function drawCoffeeMachine(g: Phaser.GameObjects.Graphics, x: number, y: number): void {
  blob(g, x, y + 9, 18, 13, 0xd9d2c7, 3);
  blob(g, x + 3, y, 12, 13, 0x5a4a48, 3);
  g.fillStyle(0xe8657a, 1);
  g.fillRoundedRect(x + 5, y + 3, 8, 3, 1);
  g.fillStyle(0x8fd4a8, 1);
  g.fillRect(x + 6, y + 8, 2, 2);
  blob(g, x + 6, y + 15, 6, 5, 0xffffff, 1); // cup
  g.fillStyle(0xffffff, 0.7); // steam
  g.fillRect(x + 8, y + 12, 1, 2);
  g.fillRect(x + 9, y + 10, 1, 2);
}

export function drawMeetingTable(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number): void {
  for (let i = 0; i < 4; i++) {
    const cx = x + 10 + (i * (w - 20)) / 3;
    blob(g, cx - 6, y - 9, 12, 8, COLORS.chair, 3);
    blob(g, cx - 6, y + h + 1, 12, 8, COLORS.chair, 3);
  }
  blob(g, x, y, w, h, COLORS.table, 6);
  g.fillStyle(0xd6a774, 1);
  g.fillRect(x + 6, y + 2, w - 12, 1);
  g.fillStyle(0x8a6340, 1);
  g.fillRoundedRect(x + 3, y + h - 4, w - 6, 3, 2);
  blob(g, x + w / 2 - 6, y + 6, 12, 7, 0xfffaf0, 2); // papers
  g.fillStyle(0xbfb3a0, 1);
  g.fillRect(x + w / 2 - 4, y + 8, 8, 1);
  g.fillRect(x + w / 2 - 4, y + 10, 6, 1);
}

export function drawRug(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number): void {
  g.fillStyle(COLORS.rug, 1);
  g.fillRoundedRect(x, y, w, h, 6);
  g.lineStyle(1, 0xd4a5c4, 0.6);
  g.strokeRoundedRect(x + 3, y + 3, w - 6, h - 6, 4);
}

export function drawCounter(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number): void {
  blob(g, x, y, w, 19, COLORS.counter, 4);
  g.fillStyle(COLORS.counterTop, 1);
  g.fillRoundedRect(x, y, w, 7, { tl: 4, tr: 4, bl: 0, br: 0 });
  g.fillStyle(0xffffff, 1);
  g.fillRect(x + 4, y + 1, w - 8, 1);
  g.fillStyle(0x8e4479, 1);
  for (let i = x + 6; i < x + w - 6; i += 10) g.fillRoundedRect(i, y + 10, 5, 6, 2);
  // a round fig badge in the middle of the counter
  g.fillStyle(COLORS.ink, 1);
  g.fillCircle(x + w / 2, y + 13, 5);
  g.fillStyle(0xf1e2ec, 1);
  g.fillCircle(x + w / 2, y + 13, 4);
  g.fillStyle(0x6d2e5b, 1);
  g.fillCircle(x + w / 2, y + 14, 2);
  g.fillStyle(0x5f9a45, 1);
  g.fillRect(x + w / 2, y + 10, 2, 1);
}

export function drawBench(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number): void {
  g.fillStyle(COLORS.ink, 1);
  g.fillRect(x + 2, y + 5, 4, 6);
  g.fillRect(x + w - 6, y + 5, 4, 6);
  blob(g, x, y, w, 5, 0xa8774d, 2);
  g.fillStyle(0xd09a68, 1);
  g.fillRect(x + 2, y + 1, w - 4, 1);
}

// ---------------------------------------------------------------- continuous floor

/** Polished stone for corridors: large pale slabs with faint joints. */
export function drawStone(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, tile: number): void {
  g.fillStyle(0xe4dccd, 1);
  g.fillRect(x, y, w, h);
  g.fillStyle(0xd6ccba, 1);
  for (let ty = 0; ty < h; ty += tile) g.fillRect(x, y + ty, w, 1);
  for (let ty = 0, row = 0; ty < h; ty += tile, row++)
    for (let tx = row % 2 ? tile : 0; tx < w; tx += tile * 2) g.fillRect(x + tx, y + ty, 1, Math.min(tile, h - ty));
  g.fillStyle(0xf0eadf, 1);
  for (let tx = 6; tx < w; tx += tile * 3) g.fillRect(x + tx, y + 3, 3, 1);
}

/** Soft carpet with a woven speckle (meeting room, lounge). */
export function drawCarpet(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, base: number): void {
  g.fillStyle(base, 1);
  g.fillRect(x, y, w, h);
  g.fillStyle(mix(base, 0x000000, 0.08), 1);
  for (let ty = 2; ty < h; ty += 6) for (let tx = (ty / 6) % 2 ? 3 : 0; tx < w; tx += 6) g.fillRect(x + tx, y + ty, 1, 1);
}

/** Checkered entrance tiles for reception. */
export function drawTiles(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, tile: number): void {
  const half = tile / 2;
  for (let ty = 0; ty < h; ty += half)
    for (let tx = 0; tx < w; tx += half) {
      g.fillStyle(((tx + ty) / half) % 2 ? 0xe9dfcf : 0xf6efe2, 1);
      g.fillRect(x + tx, y + ty, Math.min(half, w - tx), Math.min(half, h - ty));
    }
}

/** Interior wall face: no windows, but framed pictures, a clock or shelving so each area has character. */
export function drawPartitionFace(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, tint: number, seed: number): void {
  g.fillStyle(mix(COLORS.wall, tint, 0.16), 1);
  g.fillRect(x, y, w, h);
  g.fillStyle(COLORS.wallTop, 1);
  g.fillRect(x, y, w, 2);
  let k = seed;
  for (let wx = x + 12; wx + 20 < x + w - 8; wx += 40) {
    k = (k * 9301 + 49297) % 233280;
    const pick = k % 3;
    if (pick === 0) {
      // framed picture
      g.fillStyle(COLORS.wallTrim, 1);
      g.fillRect(wx, y + 7, 16, 12);
      g.fillStyle(mix(tint, 0xffffff, 0.45), 1);
      g.fillRect(wx + 1, y + 8, 14, 10);
      g.fillStyle(mix(tint, 0x000000, 0.15), 1);
      g.fillRect(wx + 3, y + 13, 10, 4);
    } else if (pick === 1) {
      // shelf with binders
      g.fillStyle(COLORS.wallTrim, 1);
      g.fillRect(wx - 2, y + 18, 22, 2);
      const books = [0x6d2e5b, 0x4f7a3a, 0xb7791f, 0x285f91, 0xa8352f];
      for (let b = 0; b < 5; b++) {
        g.fillStyle(books[(b + k) % books.length], 1);
        g.fillRect(wx + b * 4, y + 9 + (b % 2), 3, 9 - (b % 2));
      }
    } else {
      // clock
      g.fillStyle(COLORS.wallTrim, 1);
      g.fillCircle(wx + 8, y + 13, 6);
      g.fillStyle(0xfffcf6, 1);
      g.fillCircle(wx + 8, y + 13, 5);
      g.fillStyle(COLORS.outline, 1);
      g.fillRect(wx + 8, y + 9, 1, 4);
      g.fillRect(wx + 8, y + 13, 3, 1);
    }
  }
  g.fillStyle(COLORS.baseboard, 1);
  g.fillRect(x, y + h - 3, w, 3);
}

/** An open doorway cut through a wall face: frame posts and the floor showing through. */
export function drawDoorway(g: Phaser.GameObjects.Graphics, cx: number, y: number, h: number, floor: number): void {
  g.fillStyle(floor, 1);
  g.fillRect(cx - 12, y, 24, h);
  g.fillStyle(mix(floor, 0x000000, 0.12), 1);
  g.fillRect(cx - 12, y, 24, 3);
  g.fillStyle(COLORS.wallTrim, 1);
  g.fillRect(cx - 14, y, 2, h);
  g.fillRect(cx + 12, y, 2, h);
}

export function drawWaterCooler(g: Phaser.GameObjects.Graphics, x: number, y: number): void {
  blob(g, x, y + 7, 12, 12, 0xeae4da, 2);
  blob(g, x + 2, y - 1, 8, 8, 0x9fd3ef, 3);
  g.fillStyle(0xe6f6ff, 1);
  g.fillRect(x + 3, y, 2, 4);
  g.fillStyle(0xe8657a, 1);
  g.fillRect(x + 3, y + 10, 2, 2);
  g.fillStyle(0x4a9ad6, 1);
  g.fillRect(x + 7, y + 10, 2, 2);
}

/** Table tennis: green top with white lines, a net across the middle, stubby legs. */
export function drawPingPongTable(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number): void {
  g.fillStyle(COLORS.ink, 1);
  g.fillRect(x + 3, y + h, 4, 7);
  g.fillRect(x + w - 7, y + h, 4, 7);
  g.fillStyle(0x6b5a58, 1);
  g.fillRect(x + 4, y + h, 2, 6);
  g.fillRect(x + w - 6, y + h, 2, 6);
  blob(g, x, y, w, h + 3, 0x1f5c45, 2); // side face
  g.fillStyle(0x2f8a63, 1);
  g.fillRoundedRect(x, y, w, h, 2);
  g.fillStyle(0xffffff, 1);
  g.fillRect(x + 1, y + 1, w - 2, 1);
  g.fillRect(x + 1, y + h - 2, w - 2, 1);
  g.fillRect(x + 1, y + 1, 1, h - 2);
  g.fillRect(x + w - 2, y + 1, 1, h - 2);
  g.fillRect(x + 2, y + h / 2, w - 4, 1); // centre line
  g.fillStyle(0x4fb084, 1);
  g.fillRect(x + 3, y + 3, 10, 1); // shine
  g.fillStyle(COLORS.ink, 1); // net and posts
  g.fillRect(x + w / 2 - 1, y - 3, 2, h + 6);
  g.fillStyle(0xf6efe2, 1);
  g.fillRect(x + w / 2, y - 2, 1, h + 4);
}
