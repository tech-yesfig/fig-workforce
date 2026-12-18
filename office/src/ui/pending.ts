// Instant feedback for every action. The database can be a long round trip away, so a click must show that
// something is happening before the server answers: the button that started a change turns "working" at
// once, and a thin bar runs along the top of the window while any request is out.

let trigger: { el: HTMLElement; at: number } | null = null;
let inflight = 0;
let bar: HTMLElement | null = null;
let barTimer: number | undefined;

function remember(e: Event): void {
  const el = (e.target as HTMLElement | null)?.closest?.("button, [role='button'], a.btn") as HTMLElement | null;
  if (el) trigger = { el, at: performance.now() };
  else if (e.type === "submit") {
    const form = e.target as HTMLFormElement;
    const btn = (e as SubmitEvent).submitter ?? form.querySelector("button[type='submit'], button:not([type])");
    if (btn instanceof HTMLElement) trigger = { el: btn, at: performance.now() };
  }
}

/** Start listening. Call once at boot. */
export function initPending(): void {
  document.addEventListener("click", remember, true);
  document.addEventListener("submit", remember, true);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      const form = (e.target as HTMLElement | null)?.closest?.("form, .composer-card, .stack");
      const btn = form?.querySelector(".btn.primary");
      if (btn instanceof HTMLElement) trigger = { el: btn, at: performance.now() };
    }
  }, true);
  bar = document.createElement("div");
  bar.className = "busybar";
  bar.setAttribute("aria-hidden", "true");
  document.body.append(bar);
}

function showBar(on: boolean, delay: number): void {
  window.clearTimeout(barTimer);
  if (!bar) return;
  if (on) barTimer = window.setTimeout(() => bar?.classList.add("on"), delay);
  else bar.classList.remove("on");
}

/**
 * Mark the start of a request. Changes (anything but GET) light up the button that was just pressed;
 * reads only show the top bar if they take a moment. Returns the function that ends it.
 */
export function beginRequest(method: string): () => void {
  inflight += 1;
  const change = method !== "GET";
  showBar(true, change ? 0 : 180);
  let btn: HTMLElement | null = null;
  if (change && trigger && performance.now() - trigger.at < 800 && trigger.el.isConnected) {
    btn = trigger.el;
    trigger = null;
    btn.classList.add("pending");
    btn.setAttribute("aria-busy", "true");
    if (btn instanceof HTMLButtonElement) btn.disabled = true;
  }
  return () => {
    inflight = Math.max(0, inflight - 1);
    if (!inflight) showBar(false, 0);
    if (btn) {
      btn.classList.remove("pending");
      btn.removeAttribute("aria-busy");
      if (btn instanceof HTMLButtonElement) btn.disabled = false;
    }
  };
}
