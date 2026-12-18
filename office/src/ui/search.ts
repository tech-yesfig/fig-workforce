// Search and filter for lists. Rows carry data-search="words to match"; typing hides rows in place (no
// re-render, so the box keeps focus), hides groups left empty, and says so when nothing matches.

import { h } from "./dom";
import { icon } from "./icons";

export interface Filter {
  value: string;
  label: string;
  count?: number;
  tip?: string;
}

/** Hide rows inside `scope` that do not match every word of `q`. */
export function applySearch(scope: HTMLElement, q: string): void {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  let shown = 0;
  for (const row of scope.querySelectorAll<HTMLElement>("[data-search]")) {
    const hay = (row.dataset.search ?? "").toLowerCase();
    const ok = words.every((w) => hay.includes(w));
    row.hidden = !ok;
    if (ok) shown++;
  }
  for (const group of scope.querySelectorAll<HTMLElement>("[data-group]")) {
    group.hidden = words.length > 0 && !group.querySelector("[data-search]:not([hidden])");
  }
  scope.querySelector(".search-empty")?.remove();
  if (words.length && !shown) scope.append(h("p", { class: "search-empty empty" }, `Nothing matches “${q.trim()}”.`));
}

/**
 * A search box with optional filter chips. `scope` returns the element whose rows it filters.
 * Filters re-render through onFilter; the text search does not.
 */
export function searchBar(o: {
  placeholder: string;
  query: string;
  onQuery: (q: string) => void;
  scope: () => HTMLElement | null;
  filters?: Filter[];
  filter?: string;
  onFilter?: (v: string) => void;
  label?: string;
}): HTMLElement {
  const input = h("input", { type: "search", class: "search-input", placeholder: o.placeholder, value: o.query, "aria-label": o.label ?? o.placeholder, autocomplete: "off" });
  input.addEventListener("input", () => {
    o.onQuery(input.value);
    const s = o.scope();
    if (s) applySearch(s, input.value);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && input.value) {
      e.stopPropagation();
      input.value = "";
      input.dispatchEvent(new Event("input"));
    }
  });
  const bar = h("div", { class: "search-bar" }, h("label", { class: "search-field" }, icon("search", 16), input));
  if (o.filters?.length)
    bar.append(
      h(
        "div",
        { class: "filter-chips", role: "group", "aria-label": "Filter" },
        ...o.filters.map((f) =>
          h(
            "button",
            { type: "button", class: `fchip${f.value === o.filter ? " on" : ""}`, "aria-pressed": String(f.value === o.filter), ...(f.tip ? { "data-tip": f.tip } : {}), onclick: () => o.onFilter?.(f.value) },
            f.label,
            f.count !== undefined ? h("span", { class: "fcount" }, String(f.count)) : null,
          ),
        ),
      ),
    );
  return bar;
}

/** A small red dot that marks something needing attention. */
export function dot(label: string): HTMLElement {
  return h("span", { class: "dot", role: "status", "aria-label": label, title: label });
}
