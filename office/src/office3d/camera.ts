// Near-isometric orthographic camera over the diorama: drag (or one finger) pans, wheel or pinch
// zooms toward the pointer, and the view turns in 90° steps (buttons, or Q / E on the keyboard).
// A short tap is passed on, so the office can pick the agent under it.

import * as THREE from "three";

const ELEVATION = THREE.MathUtils.degToRad(36); // close to true isometric (35.26°)
const DIST = 80;
const VIEW_H = 24; // world units visible top to bottom at zoom 1
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 8;

export class CameraRig {
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
  readonly target = new THREE.Vector3();
  /** True once the person has panned or zoomed, so resizes stop refitting the view. */
  userMoved = false;
  /** Called for a short tap or click (not a drag), with client coordinates. */
  onTap: (x: number, y: number) => void = () => undefined;
  onHover: (x: number, y: number) => void = () => undefined;
  private az = Math.PI / 4;
  private azGoal = Math.PI / 4;
  private width = 1;
  private height = 1;
  private pointers = new Map<number, { x: number; y: number }>();
  private down: { x: number; y: number; t: number; moved: boolean } | null = null;
  private pinch: { dist: number; mx: number; my: number } | null = null;
  private ray = new THREE.Raycaster();
  private ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private cleanup: (() => void)[] = [];
  private lastMove = 0;

  constructor(private dom: HTMLElement) {
    const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement | Window, type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      el.addEventListener(type, fn as EventListener, opts);
      this.cleanup.push(() => el.removeEventListener(type, fn as EventListener, opts));
    };
    dom.style.touchAction = "none";
    on(dom, "pointerdown", (e) => this.pointerDown(e));
    on(dom, "pointermove", (e) => this.pointerMove(e));
    on(dom, "pointerup", (e) => this.pointerUp(e));
    on(dom, "pointercancel", (e) => this.pointerUp(e, true));
    on(dom, "wheel", (e) => this.wheel(e), { passive: false });
    on(window, "keydown", (e) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (!this.dom.isConnected || this.dom.offsetParent === null || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "q" || e.key === "Q") this.rotate(-1);
      if (e.key === "e" || e.key === "E") this.rotate(1);
    });
    this.place();
  }

  /** Current turn of the view (radians); the camera sits toward (sin, cos) of this from the target. */
  get azimuth(): number {
    return this.az;
  }

  /** Whether the view is moving (turning, or panned in the last moment). */
  get busy(): boolean {
    return Math.abs(this.azGoal - this.az) > 1e-3 || performance.now() - this.lastMove < 300;
  }

  /** World units per screen pixel. */
  get unitsPerPixel(): number {
    return VIEW_H / this.camera.zoom / this.height;
  }

  resize(w: number, h: number): void {
    this.width = Math.max(1, w);
    this.height = Math.max(1, h);
    const half = VIEW_H / 2;
    const aspect = this.width / this.height;
    Object.assign(this.camera, { left: -half * aspect, right: half * aspect, top: half, bottom: -half });
    this.camera.updateProjectionMatrix();
  }

  /** Turns the view a quarter round. */
  rotate(dir: 1 | -1): void {
    this.azGoal += (dir * Math.PI) / 2;
    this.lastMove = performance.now();
  }

  /** Eases the turn; call every frame. */
  update(dt: number): void {
    if (Math.abs(this.azGoal - this.az) > 1e-4) {
      this.az += (this.azGoal - this.az) * Math.min(1, dt * 9);
      this.place();
    }
  }

  /** Frames the box (usually the building) in the view. */
  fit(box: THREE.Box3, margin = 0.94): void {
    box.getCenter(this.target).setY(0);
    this.camera.zoom = 1;
    this.place();
    this.camera.updateMatrixWorld();
    const inv = this.camera.matrixWorldInverse;
    let w = 0;
    let h = 0;
    const p = new THREE.Vector3();
    for (const x of [box.min.x, box.max.x])
      for (const y of [box.min.y, box.max.y])
        for (const z of [box.min.z, box.max.z]) {
          p.set(x, y, z).applyMatrix4(inv);
          w = Math.max(w, Math.abs(p.x));
          h = Math.max(h, Math.abs(p.y));
        }
    const aspect = this.width / this.height;
    const zoom = Math.min((VIEW_H * aspect) / 2 / w, VIEW_H / 2 / h) * margin;
    this.camera.zoom = THREE.MathUtils.clamp(zoom, MIN_ZOOM, MAX_ZOOM);
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    for (const c of this.cleanup) c();
  }

  private place(): void {
    const c = Math.cos(ELEVATION);
    this.camera.position.set(this.target.x + Math.sin(this.az) * c * DIST, this.target.y + Math.sin(ELEVATION) * DIST, this.target.z + Math.cos(this.az) * c * DIST);
    this.camera.lookAt(this.target);
  }

  /** Point on the floor under a screen position, or null when looking past it. */
  groundAt(clientX: number, clientY: number): THREE.Vector3 | null {
    const r = this.dom.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.camera.updateMatrixWorld();
    this.ray.setFromCamera(ndc, this.camera);
    return this.ray.ray.intersectPlane(this.ground, new THREE.Vector3());
  }

  private pan(dx: number, dy: number): void {
    const upp = this.unitsPerPixel;
    const right = new THREE.Vector3(Math.cos(this.az), 0, -Math.sin(this.az));
    const fwd = new THREE.Vector3(-Math.sin(this.az), 0, -Math.cos(this.az));
    this.target.addScaledVector(right, -dx * upp).addScaledVector(fwd, (dy * upp) / Math.sin(ELEVATION));
    this.place();
    this.userMoved = true;
    this.lastMove = performance.now();
  }

  private zoomAt(factor: number, clientX: number, clientY: number): void {
    const before = this.groundAt(clientX, clientY);
    this.camera.zoom = THREE.MathUtils.clamp(this.camera.zoom * factor, MIN_ZOOM, MAX_ZOOM);
    this.camera.updateProjectionMatrix();
    const after = this.groundAt(clientX, clientY);
    if (before && after) {
      this.target.add(before.sub(after));
      this.place();
    }
    this.userMoved = true;
    this.lastMove = performance.now();
  }

  private wheel(e: WheelEvent): void {
    e.preventDefault();
    // Trackpad pinches arrive as ctrl+wheel with small steps; mouse wheels in larger ones.
    const k = e.ctrlKey ? 0.01 : 0.0015;
    this.zoomAt(Math.exp(-e.deltaY * k), e.clientX, e.clientY);
  }

  private pointerDown(e: PointerEvent): void {
    this.dom.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 1) this.down = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
      if (this.down) this.down.moved = true;
    }
  }

  private pointerMove(e: PointerEvent): void {
    const prev = this.pointers.get(e.pointerId);
    if (!prev) {
      if (e.pointerType === "mouse") this.onHover(e.clientX, e.clientY);
      return;
    }
    const cur = { x: e.clientX, y: e.clientY };
    this.pointers.set(e.pointerId, cur);
    if (this.pointers.size === 2 && this.pinch) {
      const [a, b] = [...this.pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      this.pan(mx - this.pinch.mx, my - this.pinch.my);
      if (this.pinch.dist > 0) this.zoomAt(dist / this.pinch.dist, mx, my);
      this.pinch = { dist, mx, my };
      return;
    }
    if (this.pointers.size !== 1 || !this.down) return;
    if (!this.down.moved && Math.hypot(cur.x - this.down.x, cur.y - this.down.y) < 6) return;
    if (!this.down.moved) {
      this.down.moved = true;
      this.pan(cur.x - this.down.x, cur.y - this.down.y);
    } else this.pan(cur.x - prev.x, cur.y - prev.y);
  }

  private pointerUp(e: PointerEvent, cancelled = false): void {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinch = null;
    if (this.pointers.size === 0) {
      const d = this.down;
      this.down = null;
      if (!cancelled && d && !d.moved && performance.now() - d.t < 600) this.onTap(e.clientX, e.clientY);
    }
  }
}
