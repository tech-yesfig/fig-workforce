// Styles for the HTML laid over the 3D office: name tags, budget bars, status pills, speech
// bubbles, emotes, room signs and the turn buttons. Injected once, all under "o3-" class names,
// so the 3D office needs no change to the shared stylesheet.

const CSS = `
.o3-wrap { position: absolute; inset: 0; overflow: hidden; }
.o3-wrap canvas { display: block; width: 100%; height: 100%; }
.o3-overlay { position: absolute; inset: 0; pointer-events: none; overflow: hidden; font-family: Figtree, system-ui, sans-serif; --o3-scale: 1; }
.o3-above, .o3-below, .o3-sign, .o3-approvals { position: absolute; left: 0; top: 0; will-change: transform; }
.o3-above > * { transform-origin: 50% 100%; }
.o3-above { display: flex; flex-direction: column; align-items: center; }
.o3-above > * { position: absolute; bottom: 0; left: 0; translate: -50% 0; scale: var(--o3-scale); }
.o3-status {
  color: #fff; font-size: 11px; font-weight: 600; line-height: 1; padding: 4px 8px; border-radius: 999px;
  white-space: nowrap; box-shadow: 0 2px 0 rgb(0 0 0 / 0.15), 0 4px 10px rgb(40 30 20 / 0.18);
}
.o3-speech {
  bottom: 26px !important; max-width: 190px; width: max-content; color: #1b1f2a; background: #fff; font-size: 12px; line-height: 1.3;
  padding: 6px 9px; border-radius: 10px; border: 1.5px solid rgb(58 40 38 / 0.35); box-shadow: 0 4px 12px rgb(40 30 20 / 0.2);
}
.o3-speech[data-tone="attention"] { background: #ffd166; border-color: #3a2826; }
.o3-speech[data-tone="question"] { background: #cfe6ff; border-color: #3a2826; }
.o3-speech[data-tone="done"] { background: #c8f0c0; border-color: #3a2826; }
.o3-speech::after {
  content: ""; position: absolute; left: 50%; bottom: -7px; translate: -50% 0; width: 10px; height: 10px; rotate: 45deg;
  background: inherit; border-right: inherit; border-bottom: inherit; margin-bottom: 1px;
}
.o3-speech.pop { animation: o3-pop 260ms cubic-bezier(.34,1.56,.64,1); }
@keyframes o3-pop { from { scale: calc(var(--o3-scale) * 0.4); } to { scale: var(--o3-scale); } }
.o3-emote { bottom: 22px !important; left: 18px !important; font-weight: 800; }
.o3-emote.alert {
  width: 20px; height: 20px; border-radius: 50%; background: #ffd166; color: #3a2826; border: 2px solid #3a2826;
  display: grid; place-items: center; font-size: 13px; animation: o3-bob 840ms ease-in-out infinite;
}
.o3-emote.zzz { color: #6a4f8a; font-size: 14px; animation: o3-zzz 2.2s ease-out infinite; }
@keyframes o3-bob { 50% { translate: -50% -4px; } }
@keyframes o3-zzz { from { opacity: 1; translate: -50% 0; } to { opacity: 0; translate: 0 -18px; scale: 1.6; } }
.o3-sparkle { color: #f5b700; font-size: 14px; letter-spacing: 4px; animation: o3-burst 1s ease-out forwards; text-shadow: 0 0 6px #fff; }
@keyframes o3-burst { from { opacity: 1; translate: -50% 10px; } to { opacity: 0; translate: -50% -14px; scale: 1.5; } }
/* Position comes from the element's transform; size scaling goes on the children only, since a
   scale on the positioned element would scale its position too. */
.o3-below { display: flex; flex-direction: column; align-items: center; gap: 2px; translate: -50% 8px; }
.o3-below > * { scale: var(--o3-scale); transform-origin: 50% 0; }
.o3-tag {
  color: #fff; background: rgb(42 34 32 / 0.86); font-size: 11px; line-height: 1; padding: 3px 6px; border-radius: 6px; white-space: nowrap;
}
.o3-budget { width: 30px; height: 4px; border-radius: 2px; background: rgb(42 34 32 / 0.6); overflow: hidden; }
.o3-budget i { display: block; height: 100%; }
.o3-sign {
  translate: -50% -100%; color: #fbf3e6; font-size: 12px; font-weight: 600; padding: 3px 9px 6px; border-radius: 6px;
  /* The room's colour as a strip along the bottom of the plate, drawn as background so it follows the corners. */
  background: linear-gradient(var(--room) 0 0) bottom / 100% 3px no-repeat, #3a2c27;
  white-space: nowrap; box-shadow: 0 3px 8px rgb(40 30 20 / 0.25);
}
.o3-approvals {
  translate: -50% -100%; font-size: 12px; font-weight: 600; padding: 3px 9px; border-radius: 6px; white-space: nowrap;
  color: #1b1f2a; background: #b7e4c7; box-shadow: 0 3px 8px rgb(40 30 20 / 0.2);
}
.o3-approvals.waiting { background: #ffd166; }
.o3-controls { position: absolute; top: 12px; right: 12px; display: flex; gap: 6px; }
.o3-controls button {
  width: 34px; height: 34px; border-radius: 8px; border: 1px solid rgb(255 255 255 / 0.16); background: rgb(30 24 22 / 0.82);
  color: #f3e9da; font-size: 17px; line-height: 1; cursor: pointer;
}
.o3-controls button:hover { background: rgb(30 24 22 / 0.95); }
#office.o3-active .office-hint { color: #3a2c27; text-shadow: 0 1px 0 rgb(255 255 255 / 0.5); }
@media (prefers-reduced-motion: reduce) {
  .o3-emote, .o3-speech.pop, .o3-sparkle { animation: none; }
}
`;

let done = false;

export function injectStyles(): void {
  if (done) return;
  done = true;
  const style = document.createElement("style");
  style.dataset.office3d = "";
  style.textContent = CSS;
  document.head.append(style);
}
