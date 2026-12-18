// The 2D pixel office. It only renders: all state comes from the store, so this file can be
// swapped for (or run next to) a 3D renderer that subscribes to the same store changes.

import Phaser from "phaser";
import { store, type Change, type NotifyTone } from "../store";
import type { Agent, TicketStatus } from "../types";
import {
  CHAR_H,
  CHAR_W,
  COLORS,
  HUMAN_LOOK,
  drawChairBack,
  drawBench,
  drawCarpet,
  drawCoffeeMachine,
  drawDoorway,
  drawPartitionFace,
  drawStone,
  drawTiles,
  drawWaterCooler,
  drawCounter,
  drawDesk,
  drawFloor,
  drawMeetingTable,
  drawPingPongTable,
  drawPlant,
  drawRug,
  drawSofa,
  drawWall,
  ensureCharacterTexture,
  ensureAnims,
  type Anim,
  hex,
  mix,
} from "./art";
import { TILE, WALL, computeLayout, route, type Layout, type Pt, type Seat } from "./layout";
import { getPlan } from "./plan";

const FONT = '"Pixelify Sans", "Figtree", sans-serif';
const WALK_SPEED = 70; // px per second
const MANY_AGENTS = 60; // above this, ambient wandering is switched off

const STATUS: Record<string, { label: string; color: number } | undefined> = {
  thinking: { label: "thinking…", color: 0x2b8fd6 },
  working: { label: "working", color: 0x2b8fd6 },
  tool: { label: "", color: 0x1f9d55 },
  waiting_approval: { label: "needs approval", color: 0xe08a00 },
  blocked: { label: "blocked", color: 0xd62e4c },
  error: { label: "error", color: 0xd62e4c },
};

const SCREEN: Record<string, number> = {
  idle: 0x1d2b53,
  thinking: 0x29adff,
  working: 0x29adff,
  tool: 0x00e436,
  waiting_approval: 0xffa300,
  blocked: 0xff004d,
  error: 0xff004d,
};

function label(scene: Phaser.Scene, x: number, y: number, text: string, size = 7, color = "#ffffff", bg?: string) {
  return scene.add
    .text(x, y, text, {
      fontFamily: FONT,
      fontSize: `${size}px`,
      color,
      backgroundColor: bg,
      padding: bg ? { x: 2, y: 1 } : undefined,
      resolution: 4,
    })
    .setOrigin(0.5, 0.5);
}

type Mode = "idle" | "type" | "sleep" | "play";
type Emote = "zzz" | "alert" | "sparkle";

class Character {
  container: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Sprite;
  tag: Phaser.GameObjects.Text;
  status: Phaser.GameObjects.Container;
  statusBg: Phaser.GameObjects.Graphics;
  statusText: Phaser.GameObjects.Text;
  speech: Phaser.GameObjects.Container | null = null;
  budget: Phaser.GameObjects.Graphics;
  speechTimer: Phaser.Time.TimerEvent | null = null;
  location: "desk" | "lounge" | "approval" | "away" = "desk";
  idleSince = Date.now();
  lastActivity = "idle";
  mode: Mode = "idle";
  faceLeft = false; // which way to face while playing table tennis
  private walking = false;
  private queue: Promise<void> = Promise.resolve();
  private anims: Record<Anim, string>;
  private emoteObj: Phaser.GameObjects.Container | null = null;
  private emoteKind: Emote | null = null;
  private emoteTimer: Phaser.Time.TimerEvent | null = null;

  constructor(private scene: OfficeScene, public agentId: string, name: string, texKey: string, public home: Pt) {
    this.anims = ensureAnims(scene, texKey);
    const shadow = scene.add.graphics();
    shadow.fillStyle(0x2a1a18, 0.22);
    shadow.fillEllipse(0, -1, 16, 5);
    this.sprite = scene.add.sprite(0, 0, texKey, "idle").setOrigin(0.5, 1);
    this.tag = label(scene, 0, 12, name, 7, "#ffffff", "rgba(42,34,32,0.86)");
    this.statusBg = scene.add.graphics();
    this.statusText = label(scene, 0, 0, "", 6);
    this.status = scene.add.container(0, -CHAR_H - 7, [this.statusBg, this.statusText]).setVisible(false);
    this.budget = scene.add.graphics().setPosition(0, 19);
    this.container = scene.add.container(home.x, home.y, [shadow, this.sprite, this.tag, this.budget, this.status]);
    this.container.setDepth(home.y);
    this.sprite.setInteractive(new Phaser.Geom.Rectangle(0, 0, CHAR_W, CHAR_H), Phaser.Geom.Rectangle.Contains);
    this.sprite.on("pointerdown", () => store.select(agentId));
    this.sprite.input!.cursor = "pointer";
    // Start each idle loop at a different point so the office does not blink in unison.
    this.sprite.play({ key: this.anims.idle, startFrame: Phaser.Math.Between(0, 3) });
  }

  get pos(): Pt {
    return { x: this.container.x, y: this.container.y };
  }

  setStatus(text: string, color: number): void {
    if (!text) {
      this.status.setVisible(false);
      return;
    }
    this.statusText.setText(text);
    const w = Math.max(18, this.statusText.width + 6);
    this.statusBg.clear();
    this.statusBg.fillStyle(color, 0.95);
    this.statusBg.fillRoundedRect(-w / 2, -6, w, 12, 5);
    this.statusBg.fillTriangle(-3, 6, 3, 6, 0, 9);
    this.status.setVisible(true);
  }

  /** Health bar of today's budget: green, amber past 60%, red past 85%. */
  setBudget(spent: number, limit: number): void {
    const ratio = limit > 0 ? Math.min(1, spent / limit) : 0;
    const w = 22;
    const g = this.budget;
    g.clear();
    g.fillStyle(0x2a1a18, 0.85);
    g.fillRoundedRect(-w / 2 - 1, -1, w + 2, 4, 1);
    g.fillStyle(0x5a4a46, 1);
    g.fillRect(-w / 2, 0, w, 2);
    const fill = Math.round(w * ratio);
    if (fill > 0) {
      g.fillStyle(ratio < 0.6 ? 0x3fb950 : ratio < 0.85 ? 0xe0a800 : 0xe5484d, 1);
      g.fillRect(-w / 2, 0, fill, 2);
    }
  }

  /** What the character does when standing still: sit and type, idle (with blinks) or doze. */
  setMode(mode: Mode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    if (mode === "sleep") this.emote("zzz");
    else if (this.emoteKind === "zzz") this.emote(null);
    if (!this.walking) this.rest();
  }

  private rest(): void {
    const key = this.anims[this.mode];
    this.sprite.setFlipX(this.mode === "play" && this.faceLeft);
    if (this.sprite.anims.currentAnim?.key !== key || !this.sprite.anims.isPlaying) this.sprite.play(key);
  }

  /** A small mark above the head: zzz while dozing, ! while waiting, sparkles when a job is done. */
  emote(kind: Emote | null): void {
    if (kind === "sparkle") return this.sparkle();
    if (kind === this.emoteKind) return;
    this.emoteObj?.destroy();
    this.emoteTimer?.remove();
    this.emoteObj = null;
    this.emoteTimer = null;
    this.emoteKind = kind;
    if (!kind) return;
    const top = -CHAR_H + 2;
    if (kind === "alert") {
      const g = this.scene.add.graphics();
      g.fillStyle(0x3a2826, 1);
      g.fillCircle(0, 0, 6);
      g.fillStyle(0xffd166, 1);
      g.fillCircle(0, 0, 5);
      const t = label(this.scene, 0, 0, "!", 9, "#3a2826");
      this.emoteObj = this.scene.add.container(11, top, [g, t]);
      this.container.add(this.emoteObj);
      this.scene.tweens.add({ targets: this.emoteObj, y: top - 3, duration: 420, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
    } else {
      this.emoteObj = this.scene.add.container(8, top);
      this.container.add(this.emoteObj);
      const puff = () => {
        if (!this.emoteObj) return;
        const z = label(this.scene, 0, 0, "z", 7, "#6a4f8a");
        this.emoteObj.add(z);
        this.scene.tweens.add({ targets: z, x: 7, y: -12, scale: 1.5, alpha: 0, duration: 2200, onComplete: () => z.destroy() });
      };
      puff();
      this.emoteTimer = this.scene.time.addEvent({ delay: 800, loop: true, callback: puff });
    }
  }

  private sparkle(): void {
    const colors = [0xffd166, 0xffffff, 0xf2939b, 0x9ad5ff];
    for (let i = 0; i < 7; i++) {
      const s = this.scene.add.graphics();
      s.fillStyle(colors[i % colors.length], 1);
      s.fillRect(-1, 0, 3, 1);
      s.fillRect(0, -1, 1, 3);
      s.setPosition(0, -CHAR_H / 2);
      this.container.add(s);
      const angle = (i / 7) * Math.PI * 2 - Math.PI / 2;
      this.scene.tweens.add({
        targets: s,
        x: Math.cos(angle) * 16,
        y: -CHAR_H / 2 + Math.sin(angle) * 14 - 4,
        alpha: 0,
        duration: 900,
        ease: "Cubic.easeOut",
        onComplete: () => s.destroy(),
      });
    }
  }

  say(text: string, ms = 5000, tone?: NotifyTone): void {
    this.speech?.destroy();
    this.speechTimer?.remove();
    const short = text.length > 90 ? `${text.slice(0, 87)}…` : text;
    const t = this.scene.add
      .text(0, 0, short, { fontFamily: FONT, fontSize: "6px", color: "#1b1f2a", wordWrap: { width: 110 }, resolution: 4 })
      .setOrigin(0.5, 1);
    const g = this.scene.add.graphics();
    const w = t.width + 8;
    const h = t.height + 6;
    const fill = tone === "attention" ? 0xffd166 : tone === "question" ? 0xcfe6ff : tone === "done" ? 0xc8f0c0 : 0xffffff;
    g.fillStyle(fill, 0.97);
    g.fillRoundedRect(-w / 2, -h - 2, w, h, 5);
    g.fillTriangle(-4, -2, 4, -2, 0, 3);
    g.lineStyle(1, 0x3a2826, tone ? 0.9 : 0.55);
    g.strokeRoundedRect(-w / 2, -h - 2, w, h, 5);
    t.setPosition(0, -5);
    this.speech = this.scene.add.container(0, -CHAR_H - (this.status.visible ? 16 : 4), [g, t]);
    this.container.add(this.speech);
    if (tone) {
      // Pop in so it catches the eye.
      this.speech.setScale(0.4);
      this.scene.tweens.add({ targets: this.speech, scale: 1, duration: 260, ease: "Back.easeOut" });
    }
    this.speechTimer = this.scene.time.delayedCall(ms, () => {
      this.speech?.destroy();
      this.speech = null;
    });
  }

  /** Run movements one after another so overlapping events never fight over the sprite. */
  enqueue(job: () => Promise<void>): void {
    this.queue = this.queue.then(job).catch(() => undefined);
  }

  walk(points: Pt[]): Promise<void> {
    this.walking = true;
    return points
      .reduce<Promise<void>>(
        (p, pt) =>
          p.then(
            () =>
              new Promise<void>((resolve) => {
                const { x, y } = this.container;
                const dx = pt.x - x;
                const dy = pt.y - y;
                const dist = Math.hypot(dx, dy);
                if (dist < 1) return resolve();
                // Face the way we walk: side view (mirrored for left), or front/back.
                const anim = Math.abs(dx) > Math.abs(dy) ? this.anims["walk-side"] : dy > 0 ? this.anims["walk-down"] : this.anims["walk-up"];
                this.sprite.setFlipX(Math.abs(dx) > Math.abs(dy) && dx < 0);
                this.sprite.play(anim, true);
                this.scene.tweens.add({
                  targets: this.container,
                  x: pt.x,
                  y: pt.y,
                  duration: (dist / WALK_SPEED) * 1000,
                  onUpdate: () => this.container.setDepth(this.container.y),
                  onComplete: () => resolve(),
                });
              }),
          ),
        Promise.resolve(),
      )
      .then(() => {
        this.walking = false;
        this.sprite.setFlipX(false);
        this.rest();
      });
  }

  goTo(target: Pt): Promise<void> {
    return this.walk(this.scene.routeTo(this.pos, target));
  }

  wait(ms: number): Promise<void> {
    return new Promise((r) => this.scene.time.delayedCall(ms, r));
  }

  destroy(): void {
    this.speechTimer?.remove();
    this.emoteTimer?.remove();
    this.container.destroy();
  }
}

export class OfficeScene extends Phaser.Scene {
  private layout: Layout | null = null;
  private world: Phaser.GameObjects.GameObject[] = [];
  private chars = new Map<string, Character>();
  private screens = new Map<string, Phaser.GameObjects.Rectangle>();
  private board: Phaser.GameObjects.Container | null = null;
  private approvalSign: Phaser.GameObjects.Text | null = null;
  private ring: Phaser.GameObjects.Graphics | null = null;
  private userMovedCamera = false;
  private unsubscribe: (() => void) | null = null;
  private loungeTaken = new Set<number>();
  private pong: (string | null)[] = [null, null]; // table tennis players: left, right
  private pongReady = new Set<string>();
  private rally: { objects: Phaser.GameObjects.GameObject[]; tween: Phaser.Tweens.Tween } | null = null;
  private queueTaken = new Map<string, number>();
  private floorVersion = 0;
  private oldFloors: string[] = [];

  constructor() {
    super("office");
  }

  create(): void {
    this.cameras.main.setBackgroundColor(COLORS.void);
    this.unsubscribe = store.on((c) => this.onChange(c));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.unsubscribe?.());
    this.setupCameraControls();
    this.scale.on(Phaser.Scale.Events.RESIZE, () => {
      if (!this.userMovedCamera) this.fitCamera();
    });
    this.time.addEvent({ delay: 5000, loop: true, callback: () => this.ambient() });
    if (store.office) this.build();
  }

  /** Walking path through doorways and corridors. */
  routeTo(from: Pt, to: Pt): Pt[] {
    if (!this.layout) return [to];
    return route(this.layout, from, to);
  }

  // ---------------------------------------------------------------- store changes

  private onChange(c: Change): void {
    switch (c.kind) {
      case "office":
        this.build();
        break;
      case "agent":
        this.updateAgent(c.id);
        break;
      case "said":
        this.chars.get(c.agentId)?.say(c.text);
        break;
      case "notify":
        this.chars.get(c.agentId)?.say(c.text, c.tone === "done" ? 4500 : 8000, c.tone);
        break;
      case "layout":
        this.build();
        break;
      case "delegation":
        this.animateDelegation(c.from, c.to, c.ticketId);
        break;
      case "tickets":
        this.drawBoard();
        break;
      case "approvals":
        this.updateApprovalSign();
        break;
      case "selected":
        this.updateRing();
        break;
    }
  }

  // ---------------------------------------------------------------- building the floor

  private build(): void {
    const office = store.office;
    if (!office) return;
    for (const o of this.world) o.destroy();
    for (const c of this.chars.values()) c.destroy();
    this.world = [];
    this.chars.clear();
    this.screens.clear();
    this.loungeTaken.clear();
    this.stopRally();
    this.pong = [null, null];
    this.pongReady.clear();
    this.queueTaken.clear();
    this.layout = computeLayout(office, this.cameras.main.width / Math.max(1, this.cameras.main.height), getPlan());
    const L = this.layout;

    const floor = this.add.graphics();
    const furniture = this.add.graphics().setDepth(-500);
    this.world.push(furniture);
    const B = L.building;
    const W = WALL * TILE;

    // Building shell and corridor stone under everything.
    floor.fillStyle(0x3a2c27, 1);
    floor.fillRect(B.x - 6, B.y - 6, B.w + 12, B.h + 12);
    drawStone(floor, B.x, B.y, B.w, B.h, TILE);

    const floorColor = (kind: string, tint: number) =>
      kind === "lobby" ? 0xf6efe2 : kind === "meeting" ? 0x7f93ad : kind === "lounge" ? 0x9a6a88 : mix(0xc79a6b, tint, 0.12);
    for (const room of L.rooms) {
      const tint = hex(room.color);
      const fx = room.x, fy = room.y + W, fw = room.w, fh = room.h - W;
      if (room.kind === "lobby") drawTiles(floor, fx, fy, fw, fh, TILE);
      else if (room.kind === "meeting") drawCarpet(floor, fx, fy, fw, fh, 0x7f93ad);
      else if (room.kind === "lounge") drawCarpet(floor, fx, fy, fw, fh, 0x9a6a88);
      else drawFloor(floor, fx, fy, fw, fh, tint, TILE);
      // The back row faces outside (windows); inner rows get partition walls with decor.
      if (room.row === 0) drawWall(floor, room.x, room.y, room.w, W, tint);
      else {
        drawPartitionFace(floor, room.x, room.y, room.w, W, tint, room.x + room.y);
        drawDoorway(floor, room.door, room.y, W, floorColor(room.kind, tint));
      }
      // Low wall between this area and the corridor in front of it, with a doorway.
      if (room.row < L.rows - 1) {
        floor.fillStyle(0x6b4f3a, 1);
        floor.fillRect(room.x, room.y + room.h - 3, room.door - 12 - room.x, 3);
        floor.fillRect(room.door + 12, room.y + room.h - 3, room.x + room.w - room.door - 12, 3);
      }
      // Shared partition with the next area in the row.
      if (room.x + room.w < B.x + B.w - 1) {
        floor.fillStyle(0x6b4f3a, 1);
        floor.fillRect(room.x + room.w - 2, room.y, 4, room.h);
        floor.fillStyle(0x8c6a4f, 1);
        floor.fillRect(room.x + room.w - 2, room.y, 4, W);
      }
      // Sign plate on the wall.
      const sign = label(this, room.x + room.w / 2 + (room.row === 0 ? 0 : 34), room.y + 13, room.label, 8, "#fbf3e6");
      const sw = sign.width + 12;
      floor.fillStyle(0x3a2c27, 1);
      floor.fillRoundedRect(sign.x - sw / 2, room.y + 6, sw, 14, 2);
      floor.fillStyle(tint, 1);
      floor.fillRect(sign.x - sw / 2, room.y + 18, sw, 2);
      sign.setDepth(-900);
      this.world.push(sign);

      const top = room.y + W;
      if (room.kind === "lobby") {
        const seat = [...L.seats.values()].find((x) => x.roomId === room.id);
        if (seat) drawCounter(furniture, seat.slotX - 4, seat.y - 10, 72);
        drawBench(furniture, room.x + 12, room.y + room.h - 26, 40);
        drawBench(furniture, room.x + room.w - 52, room.y + room.h - 26, 40);
        drawPlant(furniture, room.x + 4, top + 2);
        drawPlant(furniture, room.x + room.w - 16, top + 2);
        drawRug(furniture, room.door - 22, room.y + room.h - 20, 44, 14);
      }
      if (room.kind === "dept") {
        drawPlant(furniture, room.x + 4, top + 2);
        drawPlant(furniture, room.x + room.w - 16, room.y + room.h - 22);
      }
      if (room.kind === "lounge") {
        drawRug(furniture, room.x + 14, top + 10, room.w - 28, room.h - W - 26);
        drawSofa(furniture, room.x + room.w / 2 - 35, top + 4, 70);
        drawCoffeeMachine(furniture, room.x + room.w - 28, top + 2);
        drawPlant(furniture, room.x + 4, room.y + room.h - 22);
        const t = L.pingPong.table;
        drawPingPongTable(furniture, t.x, t.y, t.w, t.h);
      }
      if (room.kind === "meeting") {
        drawMeetingTable(furniture, room.x + room.w / 2 - 70, top + 40, 140, 22);
        drawPlant(furniture, room.x + 4, top + 2);
      }
      if (room.kind === "humans") {
        drawDesk(furniture, L.humanDesk.x - 26, L.humanDesk.y + 2, 52);
        drawChairBack(furniture, L.humanDesk.x, L.humanDesk.y);
        const key = ensureCharacterTexture(this, "human-approver", HUMAN_LOOK);
        const human = this.add.sprite(L.humanDesk.x, L.humanDesk.y, key, "idle").setOrigin(0.5, 1).setDepth(L.humanDesk.y);
        const tag = label(this, L.humanDesk.x, L.humanDesk.y + 30, "Human approver", 7, "#ffffff", "rgba(42,34,32,0.86)");
        tag.setDepth(10_000);
        this.approvalSign = label(this, room.x + room.w / 2, top + 6, "", 7, "#1b1f2a", "#ffd166");
        this.approvalSign.setDepth(10_000);
        this.world.push(human, tag, this.approvalSign);
        furniture.fillStyle(0xeeeeee, 1);
        furniture.fillRect(L.humanDesk.x + 12, L.humanDesk.y - 2, 10, 5);
      }
    }

    // Corridor dressing: plants at the ends, a water cooler in the middle.
    L.corridors.forEach((c, k) => {
      drawPlant(furniture, c.x + 4, c.y + 8);
      drawPlant(furniture, c.x + c.w - 16, c.y + 8);
      if (k % 2 === 0) drawWaterCooler(furniture, c.x + c.w / 2 + 40, c.y + 14);
    });

    // Front entrance: glass doors in the outer wall, a mat outside.
    const e = L.entrance;
    floor.fillStyle(0xbfe0f0, 1);
    floor.fillRect(e.x - 16, e.y - 1, 32, 8);
    floor.fillStyle(0x8c6a4f, 1);
    floor.fillRect(e.x - 1, e.y - 1, 2, 8);
    floor.fillStyle(0x6d2e5b, 1);
    floor.fillRect(e.x - 18, e.y + 8, 36, 5);

    // The floor never changes after building: bake it into one texture so it costs one draw call.
    const key = `office-floor-${++this.floorVersion}`;
    floor.generateTexture(key, L.width, L.height);
    floor.destroy();
    const baked = this.add.image(0, 0, key).setOrigin(0, 0).setDepth(-1000);
    this.world.push(baked);
    for (const t of this.oldFloors.splice(0)) this.textures.remove(t);
    this.oldFloors.push(key);

    for (const agent of office.agents) {
      const seat = L.seats.get(agent.id);
      if (!seat) continue;
      drawChairBack(furniture, seat.x, seat.y);
      const desk = this.add.graphics().setDepth(seat.y + 8);
      if (seat.roomId !== "lobby") drawDesk(desk, seat.slotX + 10, seat.y - 6); // the front desk has a counter
      // Monitor (back of the screen faces us; its glow shows the agent's state).
      desk.fillStyle(COLORS.ink, 1);
      desk.fillRoundedRect(seat.slotX + 12, seat.y - 19, 18, 14, 3);
      desk.fillRoundedRect(seat.slotX + 17, seat.y - 7, 8, 4, 1);
      desk.fillStyle(0x6b5a58, 1);
      desk.fillRoundedRect(seat.slotX + 13, seat.y - 18, 16, 12, 2);
      desk.fillStyle(0x857371, 1);
      desk.fillRect(seat.slotX + 15, seat.y - 16, 1, 7); // back-of-screen sheen
      desk.fillStyle(0x6b5a58, 1);
      desk.fillRect(seat.slotX + 18, seat.y - 6, 6, 2);
      desk.fillStyle(0xf6efe2, 1); // a mug and a sticky note
      desk.fillRoundedRect(seat.slotX + 49, seat.y - 9, 4, 4, 1);
      desk.fillStyle(0xffd166, 1);
      desk.fillRect(seat.slotX + 32, seat.y - 5, 4, 3);
      const screen = this.add.rectangle(seat.slotX + 21, seat.y - 19, 14, 2, SCREEN.idle).setDepth(seat.y + 9);
      this.screens.set(agent.id, screen);
      this.world.push(desk, screen);
      const key = ensureCharacterTexture(this, `agent-${agent.id}`, agent.appearance);
      const ch = new Character(this, agent.id, agent.name, key, { x: seat.x, y: seat.y });
      ch.tag.setY(24); // name tag sits in front of the desk
      ch.budget.setY(31);
      ch.tag.setDepth(1);
      this.chars.set(agent.id, ch);
      this.updateAgent(agent.id);
    }

    this.ring = this.add.graphics();
    this.world.push(this.ring);
    this.tweens.add({ targets: this.ring, alpha: { from: 1, to: 0.35 }, duration: 700, yoyo: true, repeat: -1 });
    this.drawBoard();
    this.updateApprovalSign();
    this.updateRing();
    this.fitCamera();
  }

  private drawBoard(): void {
    if (!this.layout) return;
    this.board?.destroy();
    const b = this.layout.board;
    const g = this.add.graphics();
    g.fillStyle(COLORS.boardFrame, 1);
    g.fillRoundedRect(b.x - 2, b.y - 2, b.w + 4, b.h + 4, 3);
    g.fillStyle(COLORS.board, 1);
    g.fillRect(b.x, b.y, b.w, b.h);
    const columns: { title: string; statuses: TicketStatus[] }[] = [
      { title: "NEW", statuses: ["triage", "needs_info"] },
      { title: "TODO", statuses: ["todo"] },
      { title: "DOING", statuses: ["doing", "awaiting_approval"] },
      { title: "REVIEW", statuses: ["review"] },
      { title: "BLOCKED", statuses: ["blocked"] },
      { title: "DONE", statuses: ["done"] },
    ];
    const colW = b.w / columns.length;
    const parts: Phaser.GameObjects.GameObject[] = [g];
    const tickets = [...store.tickets.values()];
    const noteColor: Record<string, number> = { urgent: 0xff6b6b, high: 0xffa94d, normal: 0xffe066, low: 0xd8f5a2 };
    columns.forEach((col, i) => {
      const x0 = b.x + i * colW;
      if (i > 0) {
        g.lineStyle(1, 0xc9c2b0, 1);
        g.lineBetween(x0, b.y + 2, x0, b.y + b.h - 2);
      }
      const items = tickets.filter((t) => col.statuses.includes(t.status));
      parts.push(label(this, x0 + colW / 2, b.y + 6, `${col.title} ${items.length}`, 6, "#3b3b3b"));
      const per = Math.max(1, Math.floor((colW - 4) / 11));
      const maxRows = Math.floor((b.h - 16) / 9);
      const shown = items.slice(0, per * maxRows);
      shown.forEach((t, k) => {
        const nx = x0 + 3 + (k % per) * 11;
        const ny = b.y + 13 + Math.floor(k / per) * 9;
        g.fillStyle(col.title === "BLOCKED" ? 0xff8787 : (noteColor[t.priority] ?? 0xffe066), 1);
        g.fillRect(nx, ny, 9, 7);
        g.fillStyle(0x000000, 0.12);
        g.fillRect(nx, ny + 6, 9, 1);
      });
      if (items.length > shown.length) parts.push(label(this, x0 + colW / 2, b.y + b.h - 5, `+${items.length - shown.length}`, 6, "#3b3b3b"));
    });
    this.board = this.add.container(0, 0, parts).setDepth(-400);
  }

  private updateApprovalSign(): void {
    const n = store.pendingApprovals.length;
    this.approvalSign?.setText(n ? `${n} waiting for you` : "No approvals waiting");
    this.approvalSign?.setBackgroundColor(n ? "#ffd166" : "#b7e4c7");
  }

  private updateRing(): void {
    if (!this.ring) return;
    this.ring.clear();
    const ch = store.selected ? this.chars.get(store.selected) : undefined;
    if (!ch) return;
    this.ring.lineStyle(2, 0xffd166, 1);
    this.ring.strokeEllipse(0, 0, 22, 8);
    this.ring.setPosition(ch.home.x, ch.home.y);
    this.ring.setDepth(ch.home.y - 1);
  }

  // ---------------------------------------------------------------- agent state -> animation

  private updateAgent(id: string): void {
    const agent = store.agents.get(id);
    const ch = this.chars.get(id);
    if (!agent || !ch) return;
    const st = STATUS[agent.activity];
    if (!agent.enabled) ch.setStatus("paused", 0x6c757d);
    else if (st) ch.setStatus(st.label || this.shortTool(agent.activity_detail), st.color);
    else ch.setStatus("", 0);
    ch.sprite.setAlpha(agent.enabled ? 1 : 0.45);
    ch.setBudget(agent.spent_24h_usd, agent.limits.daily_budget_usd);
    const busy = (a: string) => a === "thinking" || a === "working" || a === "tool";
    if (busy(agent.activity)) ch.setMode("type");
    else if (!((ch.mode === "sleep" || ch.mode === "play") && agent.activity === "idle")) ch.setMode("idle");
    ch.emote(agent.activity === "waiting_approval" ? "alert" : ch.mode === "sleep" ? "zzz" : null);
    if (busy(ch.lastActivity) && agent.activity === "idle") ch.emote("sparkle"); // job finished
    ch.lastActivity = agent.activity;
    const screen = this.screens.get(id);
    if (screen) {
      screen.setFillStyle(SCREEN[agent.activity] ?? SCREEN.idle);
      this.tweens.killTweensOf(screen);
      screen.setAlpha(1);
      if (agent.activity === "thinking") this.tweens.add({ targets: screen, alpha: 0.3, duration: 500, yoyo: true, repeat: -1 });
    }
    if (agent.activity !== "idle") ch.idleSince = Date.now();
    this.moveForActivity(agent, ch);
  }

  private shortTool(name: string): string {
    return name.replace(/_/g, " ").slice(0, 18);
  }

  private moveForActivity(agent: Agent, ch: Character): void {
    if (!this.layout) return;
    if (agent.activity === "waiting_approval" && ch.location !== "approval") {
      const spot = this.claimQueueSpot(agent.id);
      ch.location = "approval";
      ch.enqueue(() => ch.goTo(spot));
    } else if (agent.activity !== "waiting_approval" && ch.location === "approval") {
      this.queueTaken.delete(agent.id);
      ch.location = "desk";
      ch.enqueue(() => ch.goTo(ch.home));
    } else if (agent.activity !== "idle" && ch.location === "lounge") {
      this.releaseLounge(agent.id);
      ch.location = "desk";
      ch.enqueue(() => ch.goTo(ch.home));
    }
  }

  private claimQueueSpot(agentId: string): Pt {
    const spots = this.layout!.approvalQueue;
    const used = new Set(this.queueTaken.values());
    let i = spots.findIndex((_, k) => !used.has(k));
    if (i < 0) i = this.queueTaken.size % spots.length;
    this.queueTaken.set(agentId, i);
    return spots[i];
  }

  private loungeOf = new Map<string, number>();

  private releaseLounge(agentId: string): void {
    const i = this.loungeOf.get(agentId);
    if (i !== undefined) this.loungeTaken.delete(i);
    this.loungeOf.delete(agentId);
    const slot = this.pong.indexOf(agentId);
    if (slot >= 0) {
      this.pong[slot] = null;
      this.pongReady.delete(agentId);
      this.stopRally();
      const ch = this.chars.get(agentId);
      if (ch?.mode === "play") ch.setMode("idle");
    }
  }

  private animateDelegation(from: string, to: string, ticketId: number): void {
    const ch = this.chars.get(from);
    if (!ch || !this.layout) return;
    let target: Pt;
    let text: string;
    if (to.startsWith("human:")) {
      target = { x: this.layout.humanDesk.x - 20, y: this.layout.humanDesk.y + 34 };
      text = `Ticket #${ticketId} for a ${to.slice(6).replace(/_/g, " ")}`;
    } else {
      const seat: Seat | undefined = this.layout.seats.get(to);
      if (!seat) return;
      target = { x: seat.slotX + 8, y: seat.y + 14 };
      text = `Ticket #${ticketId} for you, ${store.name(to)}`;
    }
    ch.enqueue(async () => {
      ch.location = "away";
      await ch.goTo(target);
      ch.say(text, 2200);
      await ch.wait(1800);
      await ch.goTo(ch.home);
      ch.location = "desk";
    });
  }

  /** Both players at the table: a ball goes back and forth, bouncing once on the far side. */
  private startRally(): void {
    if (this.rally || !this.layout) return;
    const [l, r] = this.pong;
    if (!l || !r || !this.pongReady.has(l) || !this.pongReady.has(r)) return;
    const P = this.layout.pingPong;
    const depth = P.left.y + 2;
    const paddle = (x: number, color: number) => {
      const g = this.add.graphics().setPosition(x, P.left.y - 11).setDepth(depth);
      g.fillStyle(0x8a5f3c, 1);
      g.fillRect(-1, 2, 2, 4); // handle
      g.fillStyle(COLORS.ink, 1);
      g.fillCircle(0, 0, 4);
      g.fillStyle(color, 1);
      g.fillCircle(0, 0, 3);
      return g;
    };
    const left = paddle(P.left.x + 10, 0xd9455f);
    const right = paddle(P.right.x - 10, 0x2f6fb5);
    const ball = this.add.graphics().setDepth(depth + 1);
    ball.fillStyle(COLORS.ink, 1);
    ball.fillCircle(0, 0, 2);
    ball.fillStyle(0xffffff, 1);
    ball.fillCircle(0, 0, 1.4);
    const x0 = P.left.x + 12;
    const x1 = P.right.x - 12;
    const yb = P.table.y + P.table.h / 2;
    const swing = (g: Phaser.GameObjects.Graphics, dir: number) =>
      this.tweens.add({ targets: g, angle: 40 * dir, duration: 90, yoyo: true, ease: "Quad.easeOut" });
    const st = { p: 0 };
    const tween = this.tweens.add({
      targets: st,
      p: 1,
      duration: Phaser.Math.Between(620, 760),
      yoyo: true,
      repeat: -1,
      onUpdate: () => {
        const p = st.p;
        // Arc from the paddle down to the table on the far half, then up to the other paddle.
        const y = p < 0.7 ? yb - (6 * (1 - p / 0.7) + 10 * Math.sin((Math.PI * p) / 0.7)) : yb - 6 * Math.sin((Math.PI * (p - 0.7)) / 0.6);
        ball.setPosition(x0 + (x1 - x0) * p, y);
      },
      onYoyo: () => swing(right, -1),
      onRepeat: () => swing(left, 1),
    });
    this.rally = { objects: [left, right, ball], tween };
  }

  private stopRally(): void {
    if (!this.rally) return;
    this.rally.tween.remove();
    for (const o of this.rally.objects) {
      this.tweens.killTweensOf(o);
      o.destroy();
    }
    this.rally = null;
  }

  /** Decoration: agents idle for a while take a coffee break. Off for very large offices. */
  private ambient(): void {
    if (!this.layout || this.chars.size > MANY_AGENTS) return;
    const now = Date.now();
    for (const [id, ch] of this.chars) {
      const a = store.agents.get(id);
      if (!a || !a.enabled) continue;
      if (a.activity === "idle" && ch.location === "desk" && now - ch.idleSince > 40_000 && Math.random() < 0.15) {
        // Table tennis first (two players), otherwise a seat by the sofa.
        const slot = this.pong.indexOf(null);
        if (slot >= 0) {
          this.pong[slot] = id;
          ch.location = "lounge";
          ch.setMode("idle");
          const spot = slot === 0 ? this.layout.pingPong.left : this.layout.pingPong.right;
          ch.enqueue(async () => {
            await ch.goTo(spot);
            if (this.pong[slot] !== id) return;
            ch.faceLeft = slot === 1;
            ch.setMode("play");
            this.pongReady.add(id);
            this.startRally();
          });
          continue;
        }
        const free = this.layout.loungeSpots.findIndex((_, i) => !this.loungeTaken.has(i));
        if (free < 0) continue;
        this.loungeTaken.add(free);
        this.loungeOf.set(id, free);
        ch.location = "lounge";
        ch.setMode("idle");
        ch.enqueue(() => ch.goTo(this.layout!.loungeSpots[free]));
      } else if (a.activity === "idle" && ch.location === "desk" && ch.mode === "idle" && now - ch.idleSince > 60_000 && Math.random() < 0.08) {
        ch.setMode("sleep"); // a little doze at the desk
      } else if (ch.location === "lounge" && now - ch.idleSince > 120_000 && Math.random() < 0.1) {
        this.releaseLounge(id);
        ch.location = "desk";
        ch.idleSince = now;
        ch.enqueue(() => ch.goTo(ch.home));
      }
    }
  }

  // ---------------------------------------------------------------- camera

  private fitCamera(): void {
    if (!this.layout) return;
    const cam = this.cameras.main;
    const zoom = Math.max(0.5, Math.min(4, Math.min(cam.width / this.layout.width, cam.height / this.layout.height) * 0.97));
    cam.setZoom(zoom);
    cam.centerOn(this.layout.width / 2, this.layout.height / 2);
  }

  private setupCameraControls(): void {
    const cam = this.cameras.main;
    this.input.on("pointermove", (p: Phaser.Input.Pointer) => {
      if (!p.isDown) return;
      cam.scrollX -= (p.x - p.prevPosition.x) / cam.zoom;
      cam.scrollY -= (p.y - p.prevPosition.y) / cam.zoom;
      this.userMovedCamera = true;
    });
    this.input.on("wheel", (p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => {
      const before = cam.getWorldPoint(p.x, p.y);
      cam.setZoom(Phaser.Math.Clamp(cam.zoom * (dy > 0 ? 0.9 : 1.1), 0.5, 6));
      const after = cam.getWorldPoint(p.x, p.y);
      cam.scrollX += before.x - after.x;
      cam.scrollY += before.y - after.y;
      this.userMovedCamera = true;
    });
  }

  resetCamera(): void {
    this.userMovedCamera = false;
    this.fitCamera();
  }
}
