// The 3D office: a warm, low-poly isometric diorama of the same floor plan the 2D pixel office
// draws. It only renders. All state comes from the store (src/store.ts) through the same change
// events the 2D scene listens to, and clicking an agent selects it the same way.
// Labels (names, status, speech, room signs) are plain HTML laid over the canvas, so text stays
// crisp at any zoom.

import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { computeLayout, route, type Layout, type Pt } from "../office/layout";
import { getPlan } from "../office/plan";
import { store, type Change, type NotifyTone } from "../store";
import type { TicketStatus } from "../types";
import { buildDiorama, type Diorama, type Side } from "./building";
import { CameraRig } from "./camera";
import { Chibi } from "./chibi3d";
import { SCREEN_H, SCREEN_W, sphere } from "./kit";
import { injectStyles } from "./overlay";

const MANY_AGENTS = 60; // above this, ambient wandering is switched off
const NAME_ZOOM = 30; // show every name tag once a world unit is at least this many pixels wide

const STATUS: Record<string, { label: string; color: string } | undefined> = {
  thinking: { label: "thinking…", color: "#2b8fd6" },
  working: { label: "working", color: "#2b8fd6" },
  tool: { label: "", color: "#1f9d55" },
  waiting_approval: { label: "needs approval", color: "#e08a00" },
  blocked: { label: "blocked", color: "#d62e4c" },
  error: { label: "error", color: "#d62e4c" },
};

const SCREEN: Record<string, string> = {
  idle: "#3a4a7a",
  thinking: "#4ab8ff",
  working: "#4ab8ff",
  tool: "#3fe07a",
  waiting_approval: "#ffb02e",
  blocked: "#ff4d6d",
  error: "#ff4d6d",
};

type Mode = "idle" | "type" | "sleep" | "play";
type Spot = "desk" | "sofa" | "pong" | "queue" | "away";

/** One agent in the 3D office: its chibi, where it is, and its HTML labels. */
class Agent3D {
  location: "desk" | "lounge" | "approval" | "away" = "desk";
  spot: Spot = "desk";
  mode: Mode = "idle";
  idleSince = Date.now();
  lastActivity = "idle";
  pongSide = 0;
  private queue: Promise<void> = Promise.resolve();
  readonly above: HTMLDivElement;
  readonly below: HTMLDivElement;
  private statusEl: HTMLDivElement;
  private speechEl: HTMLDivElement;
  private emoteEl: HTMLDivElement;
  private budgetFill: HTMLElement;
  private speechTimer = 0;
  private emoteKind: "zzz" | "alert" | null = null;

  constructor(
    readonly id: string,
    name: string,
    readonly chibi: Chibi,
    public home: THREE.Vector3,
    overlay: HTMLElement,
  ) {
    this.above = div("o3-above");
    this.speechEl = div("o3-speech");
    this.statusEl = div("o3-status");
    this.emoteEl = div("o3-emote");
    this.speechEl.hidden = this.emoteEl.hidden = this.statusEl.hidden = true;
    this.above.append(this.speechEl, this.emoteEl, this.statusEl);
    this.below = div("o3-below");
    const tag = div("o3-tag");
    tag.textContent = name;
    const bar = div("o3-budget");
    this.budgetFill = document.createElement("i");
    bar.append(this.budgetFill);
    this.below.append(tag, bar);
    overlay.append(this.above, this.below);
  }

  setStatus(text: string, color: string): void {
    this.statusEl.hidden = !text;
    this.statusEl.textContent = text;
    this.statusEl.style.background = color;
  }

  setBudget(spent: number, limit: number): void {
    const ratio = limit > 0 ? Math.min(1, spent / limit) : 0;
    this.budgetFill.style.width = `${Math.round(ratio * 100)}%`;
    this.budgetFill.style.background = ratio < 0.6 ? "#3fb950" : ratio < 0.85 ? "#e0a800" : "#e5484d";
  }

  say(text: string, ms = 5000, tone?: NotifyTone): void {
    window.clearTimeout(this.speechTimer);
    this.speechEl.textContent = text.length > 90 ? `${text.slice(0, 87)}…` : text;
    this.speechEl.dataset.tone = tone ?? "";
    this.speechEl.classList.remove("pop");
    void this.speechEl.offsetWidth; // restart the pop animation
    if (tone) this.speechEl.classList.add("pop");
    this.speechEl.hidden = false;
    this.speechTimer = window.setTimeout(() => (this.speechEl.hidden = true), ms);
  }

  /** A mark above the head: zzz while dozing, ! while waiting, a burst of sparkles when done. */
  emote(kind: "zzz" | "alert" | "sparkle" | null): void {
    if (kind === "sparkle") {
      const s = div("o3-sparkle");
      s.textContent = "✦ ✧ ✦";
      this.above.append(s);
      window.setTimeout(() => s.remove(), 1000);
      return;
    }
    if (kind === this.emoteKind) return;
    this.emoteKind = kind;
    this.emoteEl.className = `o3-emote ${kind ?? ""}`;
    this.emoteEl.textContent = kind === "alert" ? "!" : kind === "zzz" ? "z" : "";
    this.emoteEl.hidden = !kind;
  }

  setMode(mode: Mode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    if (mode === "sleep") this.emote("zzz");
    else if (this.emoteKind === "zzz") this.emote(null);
  }

  /** Movements run one after another so overlapping events never fight over the chibi. */
  enqueue(job: () => Promise<void>): void {
    this.queue = this.queue.then(job).catch(() => undefined);
  }

  destroy(): void {
    window.clearTimeout(this.speechTimer);
    this.above.remove();
    this.below.remove();
  }
}

function div(cls: string): HTMLDivElement {
  const d = document.createElement("div");
  d.className = cls;
  return d;
}

const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

export class Office3D {
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private gtao: GTAOPass;
  private scene = new THREE.Scene();
  private rig: CameraRig;
  private sun: THREE.DirectionalLight;
  private overlay: HTMLDivElement;
  private wrap: HTMLDivElement;
  private layout: Layout | null = null;
  private dio: Diorama | null = null;
  private agents = new Map<string, Agent3D>();
  private approver: Chibi | null = null;
  private screens: THREE.InstancedMesh | null = null;
  private screenIndex = new Map<string, number>();
  private ring: THREE.Mesh;
  private signs: HTMLDivElement[] = [];
  private approvalSign: HTMLDivElement | null = null;
  private unsubscribe: () => void;
  private resizeObs: ResizeObserver;
  private frame = 0;
  private last = performance.now();
  private sinceRender = 0;
  private ambientTimer: number;
  private hovered: string | null = null;
  private loungeTaken = new Map<number, string>();
  private pong: (string | null)[] = [null, null];
  private pongReady = new Set<string>();
  private ball: THREE.Mesh;
  private rallyT = -1;
  private queueTaken = new Map<string, number>();
  private tmp = new THREE.Vector3();
  private color = new THREE.Color();

  constructor(private host: HTMLElement) {
    injectStyles();
    host.closest("#office")?.classList.add("o3-active");
    this.wrap = div("o3-wrap");
    host.append(this.wrap);
    const coarse = matchMedia("(pointer: coarse)").matches;
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, coarse ? 1.5 : 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.wrap.append(this.renderer.domElement);
    this.overlay = div("o3-overlay");
    this.wrap.append(this.overlay);
    this.wrap.append(this.controls());

    this.scene.background = new THREE.Color("#dfe9cf");
    this.scene.add(new THREE.HemisphereLight("#fff6e8", "#a9c493", 1.55));
    this.sun = new THREE.DirectionalLight("#ffe6c2", 2.3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(coarse ? 2048 : 4096, coarse ? 2048 : 4096);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.025;
    this.scene.add(this.sun, this.sun.target);

    this.rig = new CameraRig(this.renderer.domElement);
    this.rig.onTap = (x, y) => {
      const id = this.pick(x, y);
      if (id) store.select(id);
    };
    this.rig.onHover = (x, y) => {
      const id = this.pick(x, y);
      if (id !== this.hovered) {
        this.hovered = id;
        this.renderer.domElement.style.cursor = id ? "pointer" : "";
      }
    };

    // Ambient occlusion on top of the lit scene, then tone mapping and sRGB output.
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.rig.camera));
    this.gtao = new GTAOPass(this.scene, this.rig.camera, 1, 1);
    this.gtao.blendIntensity = 0.85;
    this.gtao.updateGtaoMaterial({ radius: 0.55, distanceExponent: 1.4, thickness: 1, scale: 1, samples: coarse ? 8 : 16 });
    this.gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: coarse ? 8 : 16 });
    this.composer.addPass(this.gtao);
    this.composer.addPass(new OutputPass());

    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.64, 36), new THREE.MeshBasicMaterial({ color: "#ffd166", transparent: true, depthWrite: false }));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.visible = false;
    this.scene.add(this.ring);
    this.ball = new THREE.Mesh(sphere(0.06, 10, 8), new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.4 }));
    this.ball.castShadow = true;
    this.ball.visible = false;
    this.scene.add(this.ball);

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(host);
    this.resize();
    this.unsubscribe = store.on((c) => this.onChange(c));
    this.ambientTimer = window.setInterval(() => this.ambient(), 5000);
    if (store.office) this.build();
    this.frame = requestAnimationFrame(() => this.tick());
  }

  /** Frames the whole building again (the "Fit office" button). */
  resetCamera(): void {
    this.rig.userMoved = false;
    if (this.dio) this.rig.fit(this.fitBox());
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    window.clearInterval(this.ambientTimer);
    this.unsubscribe();
    this.resizeObs.disconnect();
    this.rig.dispose();
    this.clear();
    this.composer.dispose();
    this.renderer.dispose();
    this.wrap.remove();
    this.host.closest("#office")?.classList.remove("o3-active");
  }

  private controls(): HTMLElement {
    const box = div("o3-controls");
    const btn = (label: string, title: string, fn: () => void) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.title = title;
      b.setAttribute("aria-label", title);
      b.addEventListener("click", fn);
      box.append(b);
    };
    btn("⟲", "Turn the view left (Q)", () => this.rig.rotate(-1));
    btn("⟳", "Turn the view right (E)", () => this.rig.rotate(1));
    return box;
  }

  private resize(): void {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    this.rig.resize(w, h);
    if (!this.rig.userMoved && this.dio) this.rig.fit(this.fitBox());
    this.sinceRender = Infinity;
  }

  private fitBox(): THREE.Box3 {
    return this.dio!.bounds.clone().expandByScalar(0.6);
  }

  // ---------------------------------------------------------------- store changes

  private onChange(c: Change): void {
    switch (c.kind) {
      case "office":
      case "layout":
        this.build();
        break;
      case "agent":
        this.updateAgent(c.id);
        break;
      case "said":
        this.agents.get(c.agentId)?.say(c.text);
        break;
      case "notify":
        this.agents.get(c.agentId)?.say(c.text, c.tone === "done" ? 4500 : 8000, c.tone);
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
    }
  }

  // ---------------------------------------------------------------- building

  private clear(): void {
    for (const a of this.agents.values()) {
      this.scene.remove(a.chibi.root);
      a.destroy();
    }
    this.agents.clear();
    if (this.approver) this.scene.remove(this.approver.root);
    this.approver = null;
    if (this.dio) {
      this.scene.remove(this.dio.root);
      this.dio.dispose();
    }
    this.dio = null;
    if (this.screens) {
      this.scene.remove(this.screens);
      this.screens.dispose();
    }
    this.screens = null;
    this.screenIndex.clear();
    for (const s of this.signs) s.remove();
    this.signs = [];
    this.approvalSign?.remove();
    this.approvalSign = null;
    this.loungeTaken.clear();
    this.pong = [null, null];
    this.pongReady.clear();
    this.queueTaken.clear();
    this.rallyT = -1;
    this.ball.visible = false;
  }

  private build(): void {
    const office = store.office;
    if (!office) return;
    this.clear();
    const aspect = this.host.clientWidth / Math.max(1, this.host.clientHeight) || 1.6;
    this.layout = computeLayout(office, aspect, getPlan());
    const L = this.layout;
    const dio = buildDiorama(L);
    this.dio = dio;
    this.scene.add(dio.root);

    // Sun and its shadow box sized to the building and the garden around it.
    const c = dio.bounds.getCenter(new THREE.Vector3());
    const size = dio.bounds.getSize(new THREE.Vector3());
    const half = Math.max(size.x, size.z) / 2 + 9;
    this.sun.position.set(c.x - 14, 26, c.z + 9);
    this.sun.target.position.copy(c);
    const sc = this.sun.shadow.camera;
    Object.assign(sc, { left: -half, right: half, top: half, bottom: -half, near: 1, far: 90 });
    sc.updateProjectionMatrix();

    // Every monitor face in one instanced mesh, tinted by its agent's activity.
    if (dio.screens.length) {
      const geo = new THREE.PlaneGeometry(SCREEN_W, SCREEN_H);
      const m = new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false });
      this.screens = new THREE.InstancedMesh(geo, m, dio.screens.length);
      dio.screens.forEach((s, i) => {
        this.screens!.setMatrixAt(i, s.matrix);
        this.screens!.setColorAt(i, this.color.set(SCREEN.idle));
        this.screenIndex.set(s.agentId, i);
      });
      this.scene.add(this.screens);
    }

    for (const s of dio.signs) {
      const el = div("o3-sign");
      el.textContent = s.room.label;
      el.style.setProperty("--room", s.room.color);
      this.overlay.append(el);
      this.signs.push(el);
    }
    if (dio.approvalSignPos) {
      this.approvalSign = div("o3-approvals");
      this.overlay.append(this.approvalSign);
    }

    const human = new Chibi("human");
    human.place(dio.at(L.humanDesk));
    human.pose = "sit";
    this.scene.add(human.root);
    this.approver = human;

    for (const agent of office.agents) {
      const seat = L.seats.get(agent.id);
      if (!seat) continue;
      const chibi = new Chibi(agent.appearance);
      const home = dio.at(seat);
      chibi.place(home, 0);
      chibi.pose = "sit";
      this.scene.add(chibi.root);
      this.agents.set(agent.id, new Agent3D(agent.id, agent.name, chibi, home, this.overlay));
      this.updateAgent(agent.id);
    }
    this.drawBoard();
    this.updateApprovalSign();
    if (!this.rig.userMoved) this.rig.fit(this.fitBox());
    this.sinceRender = Infinity;
  }

  private drawBoard(): void {
    const b = this.dio?.board;
    if (!b) return;
    const { canvas } = b;
    const g = canvas.getContext("2d")!;
    const W = canvas.width;
    const H = canvas.height;
    g.fillStyle = "#fbfaf6";
    g.fillRect(0, 0, W, H);
    const columns: { title: string; statuses: TicketStatus[] }[] = [
      { title: "NEW", statuses: ["triage", "needs_info"] },
      { title: "TODO", statuses: ["todo"] },
      { title: "DOING", statuses: ["doing", "awaiting_approval"] },
      { title: "REVIEW", statuses: ["review"] },
      { title: "BLOCKED", statuses: ["blocked"] },
      { title: "DONE", statuses: ["done"] },
    ];
    const colW = W / columns.length;
    const tickets = [...store.tickets.values()];
    const noteColor: Record<string, string> = { urgent: "#ff8a8a", high: "#ffb870", normal: "#ffe27a", low: "#d8f5a2" };
    g.textAlign = "center";
    g.textBaseline = "middle";
    const note = Math.round(W / 34);
    columns.forEach((col, i) => {
      const x0 = i * colW;
      if (i > 0) {
        g.fillStyle = "#d9d2c3";
        g.fillRect(x0 - 1, 10, 2, H - 20);
      }
      const items = tickets.filter((t) => col.statuses.includes(t.status));
      g.fillStyle = "#4a3a36";
      g.font = `600 ${Math.round(H / 11)}px Figtree, sans-serif`;
      g.fillText(`${col.title} ${items.length}`, x0 + colW / 2, H / 12);
      const per = Math.max(1, Math.floor((colW - 12) / (note + 6)));
      const maxRows = Math.floor((H - H / 5) / (note + 6));
      const shown = items.slice(0, per * maxRows);
      shown.forEach((t, k) => {
        const nx = x0 + 8 + (k % per) * (note + 6);
        const ny = H / 6 + Math.floor(k / per) * (note + 6);
        g.fillStyle = "rgba(0,0,0,0.12)";
        g.fillRect(nx + 2, ny + 3, note, note);
        g.fillStyle = col.title === "BLOCKED" ? "#ff8787" : (noteColor[t.priority] ?? "#ffe27a");
        g.fillRect(nx, ny, note, note);
      });
      if (items.length > shown.length) {
        g.fillStyle = "#4a3a36";
        g.fillText(`+${items.length - shown.length}`, x0 + colW / 2, H - H / 14);
      }
    });
    b.texture.needsUpdate = true;
    this.sinceRender = Infinity;
  }

  private updateApprovalSign(): void {
    if (!this.approvalSign) return;
    const n = store.pendingApprovals.length;
    this.approvalSign.textContent = n ? `${n} waiting for you` : "No approvals waiting";
    this.approvalSign.classList.toggle("waiting", n > 0);
  }

  // ---------------------------------------------------------------- agent state -> animation

  private updateAgent(id: string): void {
    const agent = store.agents.get(id);
    const a = this.agents.get(id);
    if (!agent || !a) return;
    const st = STATUS[agent.activity];
    if (!agent.enabled) a.setStatus("paused", "#6c757d");
    else if (st) a.setStatus(st.label || agent.activity_detail.replace(/_/g, " ").slice(0, 18), st.color);
    else a.setStatus("", "");
    a.chibi.setDim(!agent.enabled);
    a.setBudget(agent.spent_24h_usd, agent.limits.daily_budget_usd);
    const busy = (s: string) => s === "thinking" || s === "working" || s === "tool";
    if (busy(agent.activity)) a.setMode("type");
    else if (!((a.mode === "sleep" || a.mode === "play") && agent.activity === "idle")) a.setMode("idle");
    a.emote(agent.activity === "waiting_approval" ? "alert" : a.mode === "sleep" ? "zzz" : null);
    if (busy(a.lastActivity) && agent.activity === "idle") a.emote("sparkle");
    a.lastActivity = agent.activity;
    const i = this.screenIndex.get(id);
    if (i !== undefined && this.screens) {
      this.screens.setColorAt(i, this.color.set(SCREEN[agent.activity] ?? SCREEN.idle));
      this.screens.instanceColor!.needsUpdate = true;
    }
    if (agent.activity !== "idle") a.idleSince = Date.now();
    this.moveForActivity(a, agent.activity);
    this.sinceRender = Infinity;
  }

  /** Walks the agent to a 2D layout point along corridors and through doorways. */
  private goTo(a: Agent3D, to: Pt): Promise<void> {
    if (!this.layout || !this.dio) return Promise.resolve();
    const dio = this.dio;
    a.spot = "away";
    const pts = route(this.layout, dio.px(a.chibi.position), to).map((p) => dio.at(p));
    return a.chibi.walk(pts);
  }

  private goHome(a: Agent3D): Promise<void> {
    return this.goTo(a, this.dio!.px(a.home)).then(() => {
      a.spot = "desk";
      a.chibi.restYaw = 0;
    });
  }

  private moveForActivity(a: Agent3D, activity: string): void {
    if (!this.layout) return;
    if (activity === "waiting_approval" && a.location !== "approval") {
      this.releaseLounge(a.id);
      const spot = this.claimQueueSpot(a.id);
      a.location = "approval";
      a.enqueue(async () => {
        await this.goTo(a, spot);
        a.spot = "queue";
        a.chibi.restYaw = Math.PI; // face the approver
      });
    } else if (activity !== "waiting_approval" && a.location === "approval") {
      this.queueTaken.delete(a.id);
      a.location = "desk";
      a.enqueue(() => this.goHome(a));
    } else if (activity !== "idle" && a.location === "lounge") {
      this.releaseLounge(a.id);
      a.location = "desk";
      a.enqueue(() => this.goHome(a));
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

  private releaseLounge(agentId: string): void {
    for (const [k, id] of this.loungeTaken) if (id === agentId) this.loungeTaken.delete(k);
    const slot = this.pong.indexOf(agentId);
    if (slot >= 0) {
      this.pong[slot] = null;
      this.pongReady.delete(agentId);
      this.rallyT = -1;
      this.ball.visible = false;
      const a = this.agents.get(agentId);
      if (a?.mode === "play") a.setMode("idle");
    }
  }

  private animateDelegation(from: string, to: string, ticketId: number): void {
    const a = this.agents.get(from);
    const L = this.layout;
    if (!a || !L) return;
    let target: Pt;
    let text: string;
    if (to.startsWith("human:")) {
      target = { x: L.humanDesk.x - 20, y: L.humanDesk.y + 34 };
      text = `Ticket #${ticketId} for a ${to.slice(6).replace(/_/g, " ")}`;
    } else {
      const seat = L.seats.get(to);
      if (!seat) return;
      target = { x: seat.slotX + 8, y: seat.y + 6 };
      text = `Ticket #${ticketId} for you, ${store.name(to)}`;
    }
    a.enqueue(async () => {
      a.location = "away";
      await this.goTo(a, target);
      a.say(text, 2200);
      await wait(1800);
      await this.goHome(a);
      a.location = "desk";
    });
  }

  /** Decoration: agents idle for a while take a break. Off for very large offices. */
  private ambient(): void {
    const L = this.layout;
    if (!L || this.agents.size > MANY_AGENTS) return;
    const now = Date.now();
    for (const [id, a] of this.agents) {
      const ag = store.agents.get(id);
      if (!ag || !ag.enabled) continue;
      if (ag.activity === "idle" && a.location === "desk" && now - a.idleSince > 40_000 && Math.random() < 0.15) {
        // Table tennis first (two players), otherwise a seat on the sofa.
        const slot = this.pong.indexOf(null);
        if (slot >= 0) {
          this.pong[slot] = id;
          a.location = "lounge";
          a.setMode("idle");
          const spot = slot === 0 ? L.pingPong.left : L.pingPong.right;
          a.enqueue(async () => {
            await this.goTo(a, spot);
            if (this.pong[slot] !== id) return;
            a.spot = "pong";
            a.pongSide = slot;
            a.chibi.restYaw = slot === 0 ? Math.PI / 2 : -Math.PI / 2;
            a.setMode("play");
            this.pongReady.add(id);
          });
          continue;
        }
        const free = L.loungeSpots.findIndex((_, i) => !this.loungeTaken.has(i));
        if (free < 0) continue;
        this.loungeTaken.set(free, id);
        a.location = "lounge";
        a.setMode("idle");
        a.enqueue(async () => {
          await this.goTo(a, L.loungeSpots[free]);
          a.spot = "sofa";
          a.chibi.restYaw = 0;
        });
      } else if (ag.activity === "idle" && a.location === "desk" && a.mode === "idle" && now - a.idleSince > 60_000 && Math.random() < 0.08) {
        a.setMode("sleep"); // a little doze at the desk
      } else if (a.location === "lounge" && now - a.idleSince > 120_000 && Math.random() < 0.1) {
        this.releaseLounge(id);
        a.location = "desk";
        a.idleSince = now;
        a.enqueue(() => this.goHome(a));
      }
    }
  }

  // ---------------------------------------------------------------- picking

  private pick(clientX: number, clientY: number): string | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.rig.camera);
    const hits = ray.intersectObjects([...this.agents.values()].map((a) => a.chibi.hit), false);
    if (!hits.length) return null;
    for (const a of this.agents.values()) if (a.chibi.hit === hits[0].object) return a.id;
    return null;
  }

  // ---------------------------------------------------------------- every frame

  private tick(): void {
    this.frame = requestAnimationFrame(() => this.tick());
    const nowMs = performance.now();
    const dt = Math.min(0.1, (nowMs - this.last) / 1000);
    this.last = nowMs;
    if (!this.dio || this.host.offsetParent === null) return; // hidden behind another page
    const now = nowMs / 1000;
    this.rig.update(dt);
    this.cutaway();

    let moving = this.rig.busy;
    for (const a of this.agents.values()) {
      a.chibi.pose =
        a.spot === "desk" ? (a.mode === "type" ? "type" : a.mode === "sleep" ? "sleep" : "sit") : a.spot === "sofa" ? "sit" : a.spot === "pong" ? "play" : "stand";
      a.chibi.update(dt, now);
      if (a.chibi.walking) moving = true;
    }
    this.approver?.update(dt, now);
    this.rally(dt);
    if (this.rallyT >= 0) moving = true;
    this.pulseScreens(now);
    this.updateRing(now);

    // Full frame rate while anything moves; a calm office redraws at about 30 fps.
    this.sinceRender += dt;
    if (!moving && this.sinceRender < 1 / 31) return;
    this.sinceRender = 0;
    this.composer.render(dt);
    this.placeLabels();
  }

  /** Outer walls between the camera and the rooms are cut down so you can see in. */
  private cutaway(): void {
    const az = this.rig.azimuth;
    const dir = { x: Math.sin(az), z: Math.cos(az) };
    const facing: Record<Side, number> = { n: -dir.z, s: dir.z, e: dir.x, w: -dir.x };
    for (const s of this.dio!.sides) {
      const cut = facing[s.side] > 0.05;
      s.full.visible = !cut;
      s.stub.visible = cut;
    }
  }

  private pulseScreens(now: number): void {
    if (!this.screens) return;
    let changed = false;
    for (const [id, i] of this.screenIndex) {
      if (store.agents.get(id)?.activity !== "thinking") continue;
      const k = 0.55 + 0.45 * Math.abs(Math.sin(now * 3));
      this.screens.setColorAt(i, this.color.set(SCREEN.thinking).multiplyScalar(k));
      changed = true;
    }
    if (changed) this.screens.instanceColor!.needsUpdate = true;
  }

  private updateRing(now: number): void {
    const a = store.selected ? this.agents.get(store.selected) : undefined;
    this.ring.visible = !!a;
    if (!a) return;
    this.ring.position.set(a.chibi.position.x, 0.02, a.chibi.position.z);
    (this.ring.material as THREE.MeshBasicMaterial).opacity = 0.6 + 0.4 * Math.sin(now * 4.5);
  }

  /** Both players at the table: the ball goes back and forth, bouncing once on the far side. */
  private rally(dt: number): void {
    const [l, r] = this.pong;
    const ready = l && r && this.pongReady.has(l) && this.pongReady.has(r);
    if (!ready || !this.layout || !this.dio) {
      this.rallyT = -1;
      this.ball.visible = false;
      return;
    }
    const P = this.layout.pingPong;
    const left = this.dio.at(P.left);
    const right = this.dio.at(P.right);
    const prev = this.rallyT;
    this.rallyT = (Math.max(0, this.rallyT) + dt / 0.7) % 2;
    if (prev >= 0 && Math.floor(prev) !== Math.floor(this.rallyT)) this.agents.get(this.rallyT < 1 ? l : r)?.chibi.swing();
    const forward = this.rallyT < 1;
    const p = forward ? this.rallyT : 2 - this.rallyT;
    const x0 = left.x + 0.6;
    const x1 = right.x - 0.6;
    const pf = forward ? p : 1 - p; // progress from the hitter, so the bounce lands on the far half
    const hop = pf < 0.7 ? 0.25 * (1 - pf / 0.7) + 0.35 * Math.sin((Math.PI * pf) / 0.7) : 0.3 * Math.sin((Math.PI * (pf - 0.7)) / 0.6);
    this.ball.visible = true;
    this.ball.position.set(x0 + (x1 - x0) * p, 0.76 + Math.max(0, hop), left.z - 0.1);
  }

  private placeLabels(): void {
    const cam = this.rig.camera;
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    const ppu = 1 / this.rig.unitsPerPixel;
    const project = (v: THREE.Vector3) => {
      this.tmp.copy(v).project(cam);
      return { x: (this.tmp.x * 0.5 + 0.5) * w, y: (-this.tmp.y * 0.5 + 0.5) * h, off: Math.abs(this.tmp.x) > 1.2 || Math.abs(this.tmp.y) > 1.2 };
    };
    const showNames = ppu >= NAME_ZOOM;
    const scale = Math.max(0.75, Math.min(1.25, ppu / 40));
    this.overlay.style.setProperty("--o3-scale", scale.toFixed(3));
    for (const a of this.agents.values()) {
      const pos = a.chibi.position;
      const head = project(this.tmp.set(pos.x, 1.55, pos.z).clone());
      a.above.hidden = head.off;
      if (!head.off) a.above.style.transform = `translate(${head.x}px, ${head.y}px)`;
      const feet = project(this.tmp.set(pos.x, 0, pos.z).clone());
      const named = showNames || a.id === store.selected || a.id === this.hovered;
      a.below.hidden = feet.off || !named;
      if (!a.below.hidden) a.below.style.transform = `translate(${feet.x}px, ${feet.y}px)`;
    }
    this.dio!.signs.forEach((s, i) => {
      const p = project(s.pos);
      const el = this.signs[i];
      el.hidden = p.off || ppu < 12;
      if (!el.hidden) el.style.transform = `translate(${p.x}px, ${p.y}px)`;
    });
    if (this.approvalSign && this.dio!.approvalSignPos) {
      const p = project(this.dio!.approvalSignPos);
      this.approvalSign.hidden = p.off;
      this.approvalSign.style.transform = `translate(${p.x}px, ${p.y}px)`;
    }
  }
}
