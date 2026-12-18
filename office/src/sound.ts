// Little chimes when an agent needs a person or finishes a job. Made with WebAudio oscillators,
// so there are no sound files to ship or license. Off switch is kept on this device.

import { store, type NotifyTone } from "./store";

const KEY = "workforce.sound";
let ctx: AudioContext | null = null;

export function soundOn(): boolean {
  return localStorage.getItem(KEY) !== "off";
}

export function setSound(on: boolean): void {
  localStorage.setItem(KEY, on ? "on" : "off");
  if (on) unlock();
}

/** Browsers only allow audio after the person has clicked or typed on the page. */
function unlock(): void {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
}

// Notes (Hz) and a gap between them, per kind of moment.
const TUNES: Record<NotifyTone, { notes: number[]; gap: number; wave: OscillatorType }> = {
  attention: { notes: [880, 660, 880], gap: 0.13, wave: "square" }, // needs approval or is stuck
  question: { notes: [660, 880], gap: 0.12, wave: "triangle" }, // asked something
  done: { notes: [523, 659, 784, 1047], gap: 0.08, wave: "triangle" }, // finished a ticket
};

export function chime(tone: NotifyTone): void {
  if (!soundOn() || !ctx || ctx.state !== "running") return;
  const t0 = ctx.currentTime + 0.01;
  const tune = TUNES[tone];
  tune.notes.forEach((f, i) => {
    const osc = ctx!.createOscillator();
    const gain = ctx!.createGain();
    osc.type = tune.wave;
    osc.frequency.value = f;
    const start = t0 + i * tune.gap;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(tune.wave === "square" ? 0.035 : 0.07, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + tune.gap * 1.6);
    osc.connect(gain).connect(ctx!.destination);
    osc.start(start);
    osc.stop(start + tune.gap * 1.7);
  });
}

let lastChime = 0;

export function initSound(): void {
  for (const ev of ["pointerdown", "keydown"]) window.addEventListener(ev, () => soundOn() && unlock(), { once: false, passive: true });
  store.on((c) => {
    if (c.kind !== "notify" && c.kind !== "alert") return;
    // A burst of events (e.g. a page reload of history) should not play a dozen chimes at once.
    const now = Date.now();
    if (now - lastChime < 700) return;
    lastChime = now;
    chime(c.kind === "notify" ? c.tone : c.resolved ? "done" : "attention");
  });
}
