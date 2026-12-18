// Fruit chibis in 3D: a rounded fruit body that is also the face (eyes, shine, blush, a small
// mouth), floating white gloves, stubby legs and sneakers in the agent's shirt colour, plus the
// accessory from its appearance (glasses, headset, tie, hard hat). Same fruit and colours as the
// 2D pixel chibis, built from a lathe profile so each fruit keeps its own silhouette.
// A Chibi also animates itself: walking along waypoints, sitting and typing, dozing, blinking.

import * as THREE from "three";
import { fruitOf, type Fruit } from "../office/chibi";
import type { Appearance } from "../types";
import { cyl, mat, put, rbox, sphere } from "./kit";

const H = 0.92; // body height
const LEG = 0.24; // body starts this far above the floor
const WALK_SPEED = 3.2; // world units per second

interface FruitLook {
  base: string;
  r: (t: number) => number; // body radius at height t (0 bottom, 1 top)
  top: "stem-leaf" | "fig" | "crown" | "pineapple" | "nub";
  sx?: number; // widen the body sideways
  dots?: string; // seeds or flecks on the skin
}

const R = 0.44;
const ellipse = (rad = R) => (t: number) => rad * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2));

const FRUITS: Record<Fruit, FruitLook> = {
  fig: {
    base: "#7a3b7e",
    // A teardrop: a narrow neck at the top, full and round at the bottom.
    r: (t) => {
      const v = 1 - 2 * t;
      return R * Math.sqrt(Math.max(0, 1 - v * v)) * (0.3 + 0.7 * Math.min(1, (v + 1) / 1.5) ** 1.3) * 1.14;
    },
    top: "fig",
  },
  apple: { base: "#d93a3e", r: ellipse(), top: "stem-leaf" },
  orange: { base: "#f28a1e", r: ellipse(), top: "stem-leaf", dots: "#d9731a" },
  pear: {
    base: "#b5cf4a",
    r: (t) => H * 1.08 * Math.max(Math.sqrt(Math.max(0, 0.25 ** 2 - (t - 0.74) ** 2)), Math.sqrt(Math.max(0, 0.4 ** 2 - (t - 0.4) ** 2))),
    top: "stem-leaf",
  },
  lemon: { base: "#f6d43a", r: ellipse(0.42), top: "nub", sx: 1.15 },
  strawberry: {
    base: "#e2373f",
    // Round shoulders, tapering to a point at the bottom.
    r: (t) => {
      const v = 1 - 2 * t;
      if (v < -0.35) return R * 1.02 * Math.sqrt(Math.max(0, 1 - ((v + 0.35) / 0.65) ** 2));
      return R * 1.02 * Math.max(0.02, 1 - 0.78 * ((v + 0.35) / 1.35) ** 1.6);
    },
    top: "crown",
    dots: "#ffe27a",
  },
  peach: { base: "#f9a27c", r: ellipse(), top: "stem-leaf" },
  pineapple: { base: "#e7b031", r: ellipse(0.4), top: "pineapple", dots: "#b67f1f" },
  plum: { base: "#6b3fa0", r: ellipse(0.42), top: "stem-leaf", dots: "#9c80c8" },
  kiwi: { base: "#8a6b3c", r: ellipse(0.43), top: "nub", dots: "#6e5229" },
};

const EYE = "#2b2230";
const BLUSH = "#f2939b";
const MOUTH = "#8c3a3a";
const GLOVE = "#fbf6ee";
const LEAF = "#5fae4f";
const STEM = "#7a5232";

const bodyGeos = new Map<string, THREE.LatheGeometry>();

function bodyGeometry(key: string, r: (t: number) => number): THREE.LatheGeometry {
  let g = bodyGeos.get(key);
  if (!g) {
    const pts: THREE.Vector2[] = [];
    const n = 18;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      pts.push(new THREE.Vector2(Math.max(0.001, r(t)), t * H));
    }
    g = new THREE.LatheGeometry(pts, 20);
    bodyGeos.set(key, g);
  }
  return g;
}

/** A person (the human approver), built like the fruits so they sit in the same world. */
export const HUMAN = { skin: "#e8b98a", hair: "#4a3a36", shirt: "#7d9cc4" };

export type Pose = "stand" | "sit" | "type" | "sleep" | "play";

export class Chibi {
  readonly root = new THREE.Group();
  /** Invisible, slightly larger shape that clicks hit. */
  readonly hit: THREE.Mesh;
  private rig = new THREE.Group(); // everything above the floor that bobs
  private torso = new THREE.Group(); // body and face, which breathes
  private eyes: THREE.Object3D[] = [];
  private gloveL: THREE.Mesh;
  private gloveR: THREE.Mesh;
  private legL = new THREE.Group();
  private legR = new THREE.Group();
  private path: THREE.Vector3[] = [];
  private arrive: (() => void) | null = null;
  private phase = Math.random() * 10;
  private blinkAt = performance.now() + 1000 + Math.random() * 4000;
  private swingT = 0;
  private yaw = 0;
  /** Direction to face when standing still (radians; 0 faces +z, toward the default camera). */
  restYaw = 0;
  pose: Pose = "stand";
  private dimmed = false;
  private faceR: number;

  constructor(look: Appearance | "human") {
    this.root.add(this.rig);
    this.rig.add(this.torso);
    let shoe: string;
    if (look === "human") {
      shoe = "#5a5f73";
      this.faceR = 0.3;
      put(this.torso, rbox(0.62, 0.5, 0.44, 0.2), mat(HUMAN.shirt), 0, LEG + 0.25, 0);
      put(this.torso, sphere(0.3, 18, 14), mat(HUMAN.skin), 0, LEG + 0.78, 0);
      put(this.torso, new THREE.SphereGeometry(0.315, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.45), mat(HUMAN.hair), 0, LEG + 0.8, -0.01);
      this.face(LEG + 0.78, (dy) => Math.sqrt(Math.max(0, 0.3 * 0.3 - dy * dy)), -0.02);
    } else {
      const fruit = fruitOf(look);
      const f = FRUITS[fruit];
      shoe = look.shirt || "#6a8caf";
      const body = put(this.torso, bodyGeometry(fruit, f.r), mat(f.base, { rough: 0.55 }), 0, LEG, 0, { sx: f.sx ?? 1, sz: 0.95 });
      body.castShadow = true;
      this.faceR = f.r(0.5);
      const surf = (dy: number) => f.r(Math.min(1, Math.max(0, (dy + H * 0.5) / H))) * (f.sx ?? 1);
      if (f.dots) this.dots(f, f.dots);
      this.top(f);
      this.face(LEG + H * 0.5, surf, 0.04);
      this.accessory(look, f);
    }
    const glove = mat(GLOVE, { rough: 0.6 });
    this.gloveL = put(this.rig, sphere(0.095, 12, 8), glove, -this.faceR - 0.08, LEG + 0.32, 0.05);
    this.gloveR = put(this.rig, sphere(0.095, 12, 8), glove, this.faceR + 0.08, LEG + 0.32, 0.05);
    for (const [leg, sx] of [
      [this.legL, -1],
      [this.legR, 1],
    ] as const) {
      leg.position.set(sx * 0.14, LEG + 0.04, 0);
      put(leg, cyl(0.05, 0.05, 0.2, 8), mat("#5a4644"), 0, -0.1, 0, { shadow: false });
      put(leg, rbox(0.17, 0.09, 0.25, 0.04), mat(shoe), 0, -0.23, 0.04, { shadow: false });
      put(leg, rbox(0.18, 0.03, 0.26, 0.012), mat("#f4ede2"), 0, -0.27, 0.04, { shadow: false });
      this.rig.add(leg);
    }
    this.hit = new THREE.Mesh(cyl(0.5, 0.5, 1.5, 8), new THREE.MeshBasicMaterial({ visible: false }));
    this.hit.position.y = 0.75;
    this.root.add(this.hit);
  }

  /** Eyes with a shine, blush and a small mouth on the front of the body. */
  private face(cy: number, surf: (dy: number) => number, lift: number): void {
    const onSurface = (dy: number, a: number, out = 0) => {
      const r = surf(dy) + out;
      return new THREE.Vector3(Math.sin(a) * r, cy + dy, Math.cos(a) * r * 0.95);
    };
    for (const sx of [-1, 1]) {
      const eye = new THREE.Group();
      eye.position.copy(onSurface(lift + 0.02, sx * 0.34, -0.015));
      eye.rotation.y = sx * 0.34;
      put(eye, sphere(0.07, 12, 10), mat(EYE, { rough: 0.3 }), 0, 0, 0, { sy: 1.3, sz: 0.55, shadow: false });
      put(eye, sphere(0.024, 8, 6), mat("#ffffff", { rough: 0.2, emissive: "#ffffff", emissiveIntensity: 0.6 }), -0.02, 0.035, 0.035, { shadow: false });
      this.torso.add(eye);
      this.eyes.push(eye);
      const blush = onSurface(lift - 0.1, sx * 0.62, -0.02);
      put(this.torso, sphere(0.07, 10, 6), mat(BLUSH, { rough: 0.9 }), blush.x, blush.y, blush.z, { sx: 1.3, sy: 0.6, sz: 0.35, ry: sx * 0.62, shadow: false });
    }
    const m = onSurface(lift - 0.1, 0, -0.012);
    put(this.torso, sphere(0.035, 10, 6), mat(MOUTH), m.x, m.y, m.z, { sx: 1.5, sy: 0.75, sz: 0.5, shadow: false });
  }

  /** A few seeds or flecks scattered on the back and sides (the front is the face). */
  private dots(f: FruitLook, color: string): void {
    const m = mat(color);
    for (let i = 0; i < 14; i++) {
      const t = 0.15 + ((i * 0.37) % 0.7);
      const a = Math.PI * 0.55 + ((i * 2.3) % (Math.PI * 0.9));
      const r = f.r(t) * (f.sx ?? 1);
      put(this.torso, sphere(0.022, 6, 4), m, Math.sin(a) * r, LEG + t * H, Math.cos(a) * r * 0.95, { shadow: false });
    }
  }

  private top(f: FruitLook): void {
    const y = LEG + H;
    const leaf = mat(LEAF, { flat: true });
    if (f.top === "stem-leaf" || f.top === "fig") {
      put(this.torso, cyl(0.025, 0.035, 0.16, 6), mat(f.top === "fig" ? "#5d2b60" : STEM), 0.02, y + 0.03, 0, { rz: -0.25 });
      put(this.torso, sphere(0.12, 8, 6), leaf, 0.13, y + 0.06, 0, { sx: 1, sy: 0.22, sz: 0.55, rz: 0.45 });
    } else if (f.top === "crown") {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        put(this.torso, sphere(0.1, 6, 4), leaf, Math.sin(a) * 0.13, y - 0.02, Math.cos(a) * 0.13, { sx: 0.6, sy: 0.2, sz: 1.2, ry: a, rx: 0.3 });
      }
      put(this.torso, cyl(0.02, 0.025, 0.1, 6), mat(STEM), 0, y + 0.04, 0);
    } else if (f.top === "pineapple") {
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const tilt = i % 2 ? 0.55 : 0.25;
        put(this.torso, cyl(0, 0.06, 0.38, 5), leaf, Math.sin(a) * 0.06, y + 0.15, Math.cos(a) * 0.06, { rx: Math.cos(a) * tilt, rz: -Math.sin(a) * tilt });
      }
    } else {
      put(this.torso, sphere(0.06, 8, 6), mat(f.base), 0, y - 0.01, 0, { sy: 0.8 });
    }
  }

  private accessory(a: Appearance, f: FruitLook): void {
    const cy = LEG + H * 0.5;
    const r = f.r(0.5) * (f.sx ?? 1);
    if (a.accessory === "glasses") {
      const m = mat("#3d3133", { rough: 0.4 });
      for (const sx of [-1, 1]) {
        put(this.torso, new THREE.TorusGeometry(0.095, 0.016, 6, 16), m, Math.sin(sx * 0.34) * (r + 0.01), cy + 0.06, Math.cos(0.34) * (r + 0.01) * 0.95, { ry: sx * 0.34, shadow: false });
      }
      put(this.torso, rbox(0.1, 0.02, 0.02, 0.008), m, 0, cy + 0.08, r * 0.97, { shadow: false });
    } else if (a.accessory === "tie") {
      put(this.torso, rbox(0.07, 0.05, 0.03, 0.01), mat("#c23b3b"), 0, LEG + H * 0.26, f.r(0.26) * 0.93, { shadow: false });
      put(this.torso, rbox(0.08, 0.2, 0.025, 0.01), mat("#c23b3b"), 0, LEG + H * 0.14, f.r(0.14) * 0.9, { shadow: false, rx: -0.3 });
    } else if (a.accessory === "headset") {
      const band = new THREE.TorusGeometry(r + 0.04, 0.03, 6, 20, Math.PI);
      put(this.torso, band, mat("#5b6680"), 0, cy + 0.05, 0, { shadow: false });
      for (const sx of [-1, 1]) put(this.torso, cyl(0.08, 0.08, 0.07, 12), mat("#8a94ad"), sx * (r + 0.03), cy + 0.05, 0, { rz: Math.PI / 2, shadow: false });
      put(this.torso, cyl(0.012, 0.012, 0.3, 6), mat("#5b6680"), -r * 0.6, cy - 0.08, r * 0.55, { rx: Math.PI / 2, ry: 0.8, shadow: false });
    } else if (a.accessory === "hardhat") {
      const hat = put(this.torso, new THREE.SphereGeometry(r * 0.78, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat("#f2c230", { rough: 0.5 }), 0, LEG + H * 0.83, 0);
      hat.castShadow = true;
      put(this.torso, cyl(r * 0.92, r * 0.92, 0.03, 18), mat("#f2c230", { rough: 0.5 }), 0, LEG + H * 0.83, 0.03);
    }
  }

  get position(): THREE.Vector3 {
    return this.root.position;
  }

  get walking(): boolean {
    return this.path.length > 0;
  }

  /** Walks through the waypoints in order; resolves on arrival (or when interrupted). */
  walk(points: THREE.Vector3[]): Promise<void> {
    this.arrive?.();
    this.path = points.map((p) => p.clone().setY(0));
    return new Promise((resolve) => {
      this.arrive = resolve;
      if (!this.path.length) this.finish();
    });
  }

  place(p: THREE.Vector3, yaw = this.restYaw): void {
    this.root.position.copy(p).setY(0);
    this.yaw = yaw;
    this.root.rotation.y = yaw;
  }

  /** One paddle swing (table tennis). */
  swing(): void {
    this.swingT = 0.2;
  }

  /** Faded look for a paused agent. */
  setDim(on: boolean): void {
    if (on === this.dimmed) return;
    this.dimmed = on;
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || m === this.hit) return;
      m.material = on ? faded(m.material as THREE.MeshStandardMaterial) : unfaded(m.material as THREE.MeshStandardMaterial);
    });
  }

  private finish(): void {
    const done = this.arrive;
    this.arrive = null;
    this.path = [];
    done?.();
  }

  update(dt: number, now: number): void {
    // Move along the path, turning smoothly toward where we are going.
    let targetYaw = this.restYaw;
    if (this.path.length) {
      const next = this.path[0];
      const pos = this.root.position;
      const dx = next.x - pos.x;
      const dz = next.z - pos.z;
      const dist = Math.hypot(dx, dz);
      const step = WALK_SPEED * dt;
      if (dist <= step) {
        pos.set(next.x, 0, next.z);
        this.path.shift();
        if (!this.path.length) this.finish();
      } else {
        pos.x += (dx / dist) * step;
        pos.z += (dz / dist) * step;
      }
      if (dist > 0.01) targetYaw = Math.atan2(dx, dz);
    }
    let diff = targetYaw - this.yaw;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    this.yaw += diff * Math.min(1, dt * 12);
    this.root.rotation.y = this.yaw;

    const moving = this.path.length > 0;
    const seated = !moving && (this.pose === "sit" || this.pose === "type" || this.pose === "sleep");
    this.phase += dt * (moving ? 11 : 2.2);
    const s = Math.sin(this.phase);

    // Body height: bounce while walking, sit on the chair, breathe while still.
    this.rig.position.y = moving ? Math.abs(s) * 0.07 : seated ? 0.2 : 0;
    this.rig.position.z = seated ? -0.08 : 0;
    const breathe = moving ? 1 : 1 + Math.sin(now * (this.pose === "sleep" ? 1.6 : 2.6)) * 0.018;
    this.torso.scale.set(1 / Math.sqrt(breathe), breathe, 1 / Math.sqrt(breathe));
    this.torso.rotation.z = moving ? s * 0.06 : this.pose === "sleep" ? 0.12 : 0;
    this.torso.rotation.x = this.pose === "sleep" && !moving ? 0.12 : 0;

    // Legs: swing while walking, stick out in front while seated.
    this.legL.rotation.x = moving ? s * 0.7 : seated ? -1.35 : 0;
    this.legR.rotation.x = moving ? -s * 0.7 : seated ? -1.35 : 0;

    // Gloves: swing, type, rest; a paddle swing for table tennis.
    const gx = this.faceR + 0.08;
    const gy = LEG + 0.32;
    if (moving) {
      this.gloveL.position.set(-gx, gy, 0.05 - s * 0.14);
      this.gloveR.position.set(gx, gy, 0.05 + s * 0.14);
    } else if (this.pose === "type") {
      const tap = now * 14;
      this.gloveL.position.set(-0.2, 0.55 + Math.max(0, Math.sin(tap)) * 0.05, this.faceR + 0.18);
      this.gloveR.position.set(0.2, 0.55 + Math.max(0, Math.sin(tap + 2)) * 0.05, this.faceR + 0.18);
    } else if (this.pose === "play") {
      this.swingT = Math.max(0, this.swingT - dt);
      const k = Math.sin((this.swingT / 0.2) * Math.PI);
      this.gloveL.position.set(-gx, gy, 0.05);
      this.gloveR.position.set(gx * 0.8, gy + 0.3, 0.25 + k * 0.25);
    } else {
      // Hands rest at the sides; seated, a little forward as if on the lap.
      this.gloveL.position.set(-gx + (seated ? 0.06 : 0), gy - (seated ? 0.06 : 0), 0.05 + (seated ? 0.2 : 0));
      this.gloveR.position.set(gx - (seated ? 0.06 : 0), gy - (seated ? 0.06 : 0), 0.05 + (seated ? 0.2 : 0));
    }

    // Eyes: closed while dozing, a quick blink now and then otherwise.
    const ms = performance.now();
    if (ms > this.blinkAt + 130) this.blinkAt = ms + 2200 + Math.random() * 4200;
    const closed = this.pose === "sleep" && !moving;
    const blinking = ms > this.blinkAt;
    for (const e of this.eyes) e.scale.y = closed ? 0.12 : blinking ? 0.15 : 1;
  }
}

// Faded copies of materials for paused agents, made once per material.
const fadedOf = new WeakMap<THREE.Material, THREE.MeshStandardMaterial>();
const plainOf = new WeakMap<THREE.Material, THREE.MeshStandardMaterial>();

function faded(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  let f = fadedOf.get(m);
  if (!f) {
    f = m.clone();
    f.transparent = true;
    f.opacity = 0.45;
    f.depthWrite = false;
    fadedOf.set(m, f);
    plainOf.set(f, m);
  }
  return f;
}

function unfaded(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  return plainOf.get(m) ?? m;
}
