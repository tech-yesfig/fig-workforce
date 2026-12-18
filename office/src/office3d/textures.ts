// Floor and lawn textures, painted on a canvas in code. No downloaded images, so nothing to
// license and nothing extra to load. Every texture tiles; floors map one texture repeat to a
// fixed number of world units (see TEX_UNITS), so boards and tiles keep the same size everywhere.

import * as THREE from "three";

/** World units (tiles) covered by one repeat of each texture. */
export const TEX_UNITS = { planks: 4, checker: 2, carpet: 4, stone: 2, grass: 6 } as const;

const cache = new Map<string, THREE.CanvasTexture>();

/** A small repeatable random number generator, so the same floor looks the same on every load. */
export function seeded(seed: number): () => number {
  let s = seed % 2147483647 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Lighter (amount > 0) or darker (amount < 0) version of a colour, as a CSS string. */
export function shade(hex: string, amount: number): string {
  const [r, g, b] = rgb(hex);
  const f = (c: number) => Math.round(amount >= 0 ? c + (255 - c) * amount : c * (1 + amount));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

/** Mixes two hex colours; t = 0 gives a, t = 1 gives b. */
export function mixHex(a: string, b: string, t: number): string {
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  const m = (x: number, y: number) => Math.round(x + (y - x) * t);
  return `#${((1 << 24) | (m(r1, r2) << 16) | (m(g1, g2) << 8) | m(b1, b2)).toString(16).slice(1)}`;
}

function make(key: string, size: number, draw: (g: CanvasRenderingContext2D, size: number) => void): THREE.CanvasTexture {
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  draw(canvas.getContext("2d")!, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  cache.set(key, tex);
  return tex;
}

/** Wooden boards running left to right, with staggered seams and a little grain. */
export function plankTexture(base: string): THREE.CanvasTexture {
  return make(`planks:${base}`, 512, (g, S) => {
    const rnd = seeded(7);
    const rows = 8; // boards per repeat: half a tile wide each
    const bh = S / rows;
    for (let r = 0; r < rows; r++) {
      let x = -rnd() * S * 0.5;
      while (x < S) {
        const len = S * (0.35 + rnd() * 0.4);
        g.fillStyle = shade(base, (rnd() - 0.5) * 0.12);
        // Draw twice across the seam so the texture wraps cleanly left to right.
        for (const off of [0, S]) g.fillRect(x - off, r * bh, len, bh);
        // Grain: a few faint long strokes along the board.
        g.strokeStyle = shade(base, -0.1);
        g.globalAlpha = 0.25;
        g.lineWidth = 1;
        for (let k = 0; k < 3; k++) {
          const gy = r * bh + 4 + rnd() * (bh - 8);
          g.beginPath();
          g.moveTo(x + 6, gy);
          g.bezierCurveTo(x + len * 0.3, gy + 2, x + len * 0.6, gy - 2, x + len - 6, gy);
          g.stroke();
        }
        g.globalAlpha = 1;
        // Seam at the board end.
        g.fillStyle = shade(base, -0.32);
        for (const off of [0, S]) g.fillRect(x + len - 1 - off, r * bh, 2, bh);
        x += len;
      }
      // Gap between rows of boards, with a soft highlight on the near edge.
      g.fillStyle = shade(base, -0.35);
      g.fillRect(0, r * bh, S, 2);
      g.fillStyle = shade(base, 0.12);
      g.fillRect(0, r * bh + 2, S, 1);
    }
  });
}

/** Two-colour checker tiles with thin grout lines; one tile per world unit. */
export function checkerTexture(a: string, b: string): THREE.CanvasTexture {
  return make(`checker:${a}:${b}`, 256, (g, S) => {
    const n = 2;
    const t = S / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        g.fillStyle = (i + j) % 2 ? b : a;
        g.fillRect(i * t, j * t, t, t);
        g.fillStyle = "rgba(255,255,255,0.18)";
        g.fillRect(i * t + 3, j * t + 3, t - 6, 3);
      }
    g.fillStyle = "rgba(90,70,60,0.35)";
    for (let i = 0; i <= n; i++) {
      g.fillRect(i * t - 1, 0, 2, S);
      g.fillRect(0, i * t - 1, S, 2);
    }
  });
}

/** Soft carpet: the base colour with fine speckle. */
export function carpetTexture(base: string): THREE.CanvasTexture {
  return make(`carpet:${base}`, 256, (g, S) => {
    g.fillStyle = base;
    g.fillRect(0, 0, S, S);
    const rnd = seeded(11);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = shade(base, (rnd() - 0.5) * 0.16);
      g.fillRect(rnd() * S, rnd() * S, 2, 2);
    }
  });
}

/** Large pale stone tiles for corridors and paths. */
export function stoneTexture(base: string): THREE.CanvasTexture {
  return make(`stone:${base}`, 256, (g, S) => {
    const rnd = seeded(5);
    const n = 2;
    const t = S / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        g.fillStyle = shade(base, (rnd() - 0.5) * 0.08);
        g.fillRect(i * t, j * t, t, t);
        for (let k = 0; k < 40; k++) {
          g.fillStyle = shade(base, (rnd() - 0.5) * 0.12);
          g.fillRect(i * t + rnd() * t, j * t + rnd() * t, 3, 3);
        }
      }
    g.fillStyle = shade(base, -0.22);
    for (let i = 0; i <= n; i++) {
      g.fillRect(i * t - 1.5, 0, 3, S);
      g.fillRect(0, i * t - 1.5, S, 3);
    }
  });
}

/** Lawn: green with lighter and darker blades scattered over it. */
export function grassTexture(): THREE.CanvasTexture {
  return make("grass", 512, (g, S) => {
    g.fillStyle = "#8cc47a";
    g.fillRect(0, 0, S, S);
    const rnd = seeded(3);
    for (let i = 0; i < 5000; i++) {
      const x = rnd() * S;
      const y = rnd() * S;
      g.strokeStyle = rnd() < 0.5 ? "#7bb56b" : "#9fd18a";
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (rnd() - 0.5) * 3, y - 3 - rnd() * 4);
      g.stroke();
    }
  });
}
