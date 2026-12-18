// A pick-one control in the office's own style, used instead of the browser's <select>.
// A button shows the choice; the list opens in the top layer (so dialogs never clip it), filters as you type
// when it is long, and works fully from the keyboard: arrows, Home/End, Enter, Escape and type-ahead.

import { h } from "./dom";

export interface PickOption {
  value: string;
  label: string;
  hint?: string;
  icon?: Node;
}

export interface Picker {
  el: HTMLElement;
  value: string;
  set(value: string): void;
  disabled: boolean;
}

let seq = 0;

export function picker(opts: { id?: string; label: string; options: PickOption[]; value?: string; onChange?: (v: string) => void; placeholder?: string }): Picker {
  const id = opts.id ?? `pick-${++seq}`;
  let value = opts.value ?? opts.options[0]?.value ?? "";
  let active = 0;
  let query = "";
  const btn = h("button", { type: "button", id, class: "picker-btn", "aria-haspopup": "listbox", "aria-expanded": "false", "aria-label": opts.label });
  const shown = h("span", { class: "picker-value" });
  const chevron = h("span", { class: "picker-chevron", "aria-hidden": "true" });
  btn.append(shown, chevron);
  const pop = h("div", { class: "picker-pop", popover: "auto" });
  const search = h("input", { type: "search", class: "picker-search", placeholder: "Type to filter", "aria-label": `Filter ${opts.label}`, autocomplete: "off" });
  const list = h("ul", { class: "picker-list", role: "listbox", id: `${id}-list`, "aria-label": opts.label, tabindex: "-1" });
  const long = opts.options.length > 7;
  if (long) pop.append(search);
  pop.append(list);
  const wrap = h("div", { class: "picker" }, btn, pop);

  const visible = () => opts.options.filter((o) => !query || `${o.label} ${o.hint ?? ""}`.toLowerCase().includes(query));
  const paintButton = () => {
    const o = opts.options.find((x) => x.value === value);
    shown.replaceChildren(...(o?.icon ? [o.icon.cloneNode(true)] : []), h("span", { class: o ? "" : "placeholder" }, o?.label ?? opts.placeholder ?? "Choose…"));
  };
  const paintList = () => {
    const items = visible();
    active = Math.max(0, Math.min(active, items.length - 1));
    list.replaceChildren(
      ...(items.length
        ? items.map((o, i) =>
            h(
              "li",
              { role: "option", id: `${id}-o${i}`, class: `picker-opt${i === active ? " active" : ""}`, "aria-selected": String(o.value === value), onclick: () => choose(o.value), onpointermove: () => i !== active && ((active = i), paintList()) },
              o.icon ? o.icon.cloneNode(true) : null,
              h("span", { class: "picker-opt-text" }, h("span", {}, o.label), o.hint ? h("span", { class: "hint" }, o.hint) : null),
              o.value === value ? h("span", { class: "picker-tick", "aria-hidden": "true" }, "✓") : null,
            ),
          )
        : [h("li", { class: "picker-empty" }, "Nothing matches")]),
    );
    list.setAttribute("aria-activedescendant", items.length ? `${id}-o${active}` : "");
    list.querySelector(".active")?.scrollIntoView({ block: "nearest" });
  };
  const place = () => {
    const r = btn.getBoundingClientRect();
    const below = window.innerHeight - r.bottom;
    pop.style.minWidth = `${r.width}px`;
    pop.style.left = `${Math.min(r.left, window.innerWidth - Math.max(r.width, 220) - 8)}px`;
    if (below < 260 && r.top > below) {
      pop.style.top = "";
      pop.style.bottom = `${window.innerHeight - r.top + 4}px`;
    } else {
      pop.style.bottom = "";
      pop.style.top = `${r.bottom + 4}px`;
    }
  };
  const open = () => {
    if (btn.disabled) return;
    query = "";
    search.value = "";
    active = Math.max(0, visible().findIndex((o) => o.value === value));
    paintList();
    place();
    pop.showPopover();
    (long ? search : list).focus();
  };
  const shut = (refocus = true) => {
    if (pop.matches(":popover-open")) pop.hidePopover();
    if (refocus) btn.focus();
  };
  const choose = (v: string) => {
    const changed = v !== value;
    value = v;
    paintButton();
    shut();
    if (changed) opts.onChange?.(v);
  };
  pop.addEventListener("toggle", (e) => btn.setAttribute("aria-expanded", String((e as ToggleEvent).newState === "open")));
  btn.addEventListener("click", () => (pop.matches(":popover-open") ? shut() : open()));
  btn.addEventListener("keydown", (e) => {
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
      e.preventDefault();
      open();
    }
  });
  search.addEventListener("input", () => {
    query = search.value.trim().toLowerCase();
    active = 0;
    paintList();
  });
  let typed = "";
  let typedAt = 0;
  const keys = (e: KeyboardEvent) => {
    const items = visible();
    if (e.key === "ArrowDown") active = Math.min(items.length - 1, active + 1);
    else if (e.key === "ArrowUp") active = Math.max(0, active - 1);
    else if (e.key === "Home") active = 0;
    else if (e.key === "End") active = items.length - 1;
    else if (e.key === "Enter") return void (e.preventDefault(), items[active] && choose(items[active].value));
    else if (e.key === "Escape") return void (e.preventDefault(), shut());
    else if (e.key === "Tab") return shut(false);
    else if (!long && e.key.length === 1) {
      typed = performance.now() - typedAt > 700 ? e.key.toLowerCase() : typed + e.key.toLowerCase();
      typedAt = performance.now();
      const i = items.findIndex((o) => o.label.toLowerCase().startsWith(typed));
      if (i >= 0) active = i;
    } else return;
    e.preventDefault();
    paintList();
  };
  list.addEventListener("keydown", keys);
  search.addEventListener("keydown", keys);
  window.addEventListener("resize", () => pop.matches(":popover-open") && place());
  paintButton();

  return {
    el: wrap,
    get value() {
      return value;
    },
    set(v: string) {
      value = v;
      paintButton();
    },
    get disabled() {
      return btn.disabled;
    },
    set disabled(d: boolean) {
      btn.disabled = d;
    },
  };
}
