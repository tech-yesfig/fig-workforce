import Phaser from "phaser";
import { api, ApiError, setGate } from "./api";
import { OfficeScene } from "./office/OfficeScene";
import { officeRenderer } from "./office3d/setting";
import { store } from "./store";
import { h } from "./ui/dom";
import { LayoutEditor } from "./ui/layoutEditor";
import { showPasswordChange, showSignIn } from "./ui/login";
import { Panels } from "./ui/panels";
import { views } from "./ui/app";
import { initPending } from "./ui/pending";
import { initTooltips } from "./ui/tooltip";
import { initSound, setSound, soundOn } from "./sound";
import "./style.css";

// The office view: the 2D pixel office by default, or the 3D diorama prototype when the
// WORKFORCE_OFFICE_RENDERER setting says "3d" (see office3d/setting.ts). The 3D code and the
// three.js library load only when chosen.
let resetOfficeCamera = () => {};
if (officeRenderer() === "3d") {
  void import("./office3d/Office3D").then(({ Office3D }) => {
    const office3d = new Office3D(document.getElementById("office-canvas")!);
    resetOfficeCamera = () => office3d.resetCamera();
    if (import.meta.env.DEV) Object.assign(window, { __office: { office3d, store } });
  });
} else {
  const scene = new OfficeScene();
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: "office-canvas",
    pixelArt: true,
    roundPixels: true,
    backgroundColor: "#2a2220",
    scale: { mode: Phaser.Scale.RESIZE, width: "100%", height: "100%" },
    scene: [scene],
  });
  resetOfficeCamera = () => scene.resetCamera();
  // Debug handle for local development only (stripped from production builds).
  if (import.meta.env.DEV) Object.assign(window, { __office: { game, scene, store } });
}

initPending();
initTooltips();
const panels = new Panels(document.getElementById("panel")!, document.getElementById("topbar")!);
views().setNavListener(() => panels.renderTopbar());
// "Open #12" inside a report (on any page, in any overlay): go to the office and open that request.
window.addEventListener("wf:open-ticket", (e) => {
  document.querySelectorAll("dialog[open]").forEach((d) => (d as HTMLDialogElement).close());
  if (views().current !== "office") views().go("office");
  panels.openTicket(Number((e as CustomEvent).detail));
});
// "Review approval" inside a report: go to the office and open the approvals tab.
window.addEventListener("wf:open-approvals", () => {
  document.querySelectorAll("dialog[open]").forEach((d) => (d as HTMLDialogElement).close());
  if (views().current !== "office") views().go("office");
  window.dispatchEvent(new CustomEvent("workforce:approvals"));
});
document.getElementById("fit")!.addEventListener("click", () => resetOfficeCamera());

const editor = new LayoutEditor(document.getElementById("office")!);
document.getElementById("edit-layout")!.addEventListener("click", () => editor.toggle());

initSound();
const soundBtn = document.getElementById("sound")!;
const showSound = () => {
  soundBtn.textContent = soundOn() ? "Sound on" : "Sound off";
  soundBtn.setAttribute("aria-pressed", String(soundOn()));
};
soundBtn.addEventListener("click", () => {
  setSound(!soundOn());
  showSound();
});
showSound();

// Any call may find the session gone (signed out elsewhere, expired) or still on a temporary password.
setGate((why) => (why === "signin" ? showSignIn() : showPasswordChange()));

let ticking = false;

async function boot(): Promise<void> {
  try {
    // The office draws its signs with the pixel face: load it before the first frame.
    await Promise.all([document.fonts.load('8px "Pixelify Sans"'), document.fonts.load("14px Figtree")]).catch(() => undefined);
    await api.me(); // one question first: signed in? If not, the sign-in screen takes over and nothing else is asked.
    await store.loadAll();
    store.connect();
    views().render(); // a saved #staff, #plugins, #org or #dashboard opens that page
    panels.renderTopbar();
    if (!ticking) setInterval(() => void store.refreshAgents().catch(() => undefined), 30_000);
    ticking = true;
  } catch (err) {
    if (err instanceof ApiError && (err.status === 401 || (err.status === 403 && err.message === "password_change_required"))) return; // the gate is showing
    const msg = err instanceof Error ? err.message : String(err);
    document.getElementById("panel")!.append(h("p", { class: "error-box" }, `Cannot reach the workforce API: ${msg}. Start it with "uv run workforce serve" in api/. Retrying…`));
    setTimeout(boot, 3000);
  }
}

void boot();

// Installable app (web, Mac, iPhone, iPad): cache the app shell only; API data always comes live.
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => void navigator.serviceWorker.register("/sw.js").catch(() => undefined));
}
