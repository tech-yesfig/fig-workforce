// Tooltips: put data-tip="what this does" on any element. One bubble is shared by the whole app, shown on
// hover after a short delay and at once on keyboard focus, placed in the top layer so dialogs never clip it.

let bubble: HTMLElement | null = null;
let owner: HTMLElement | null = null;
let timer: number | undefined;

function place(el: HTMLElement): void {
  if (!bubble) return;
  const r = el.getBoundingClientRect();
  const b = bubble.getBoundingClientRect();
  const above = r.top - b.height - 8;
  const top = above > 8 ? above : r.bottom + 8;
  const left = Math.max(8, Math.min(window.innerWidth - b.width - 8, r.left + r.width / 2 - b.width / 2));
  bubble.style.top = `${top}px`;
  bubble.style.left = `${left}px`;
}

function show(el: HTMLElement, delay: number): void {
  const text = el.dataset.tip;
  if (!text || !bubble) return;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    if (!bubble || !el.isConnected) return;
    owner = el;
    bubble.textContent = text;
    if (!bubble.matches(":popover-open")) bubble.showPopover();
    place(el);
    el.setAttribute("aria-describedby", "app-tip");
  }, delay);
}

function hide(): void {
  window.clearTimeout(timer);
  if (bubble?.matches(":popover-open")) bubble.hidePopover();
  owner?.removeAttribute("aria-describedby");
  owner = null;
}

export function initTooltips(): void {
  bubble = document.createElement("div");
  bubble.id = "app-tip";
  bubble.className = "tip";
  bubble.setAttribute("role", "tooltip");
  bubble.setAttribute("popover", "manual");
  document.body.append(bubble);
  const target = (e: Event) => (e.target as HTMLElement | null)?.closest?.("[data-tip]") as HTMLElement | null;
  document.addEventListener("pointerover", (e) => {
    const el = target(e);
    if (el && el !== owner) show(el, 450);
    else if (!el) hide();
  });
  document.addEventListener("focusin", (e) => {
    const el = target(e);
    if (el && (el as HTMLElement).matches(":focus-visible")) show(el, 0);
  });
  document.addEventListener("focusout", hide);
  document.addEventListener("pointerdown", hide, true);
  document.addEventListener("keydown", (e) => e.key === "Escape" && hide());
  window.addEventListener("scroll", hide, true);
}
