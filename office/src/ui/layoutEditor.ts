// Layout editor: a floating sheet over the office. Every change redraws the office at once, so
// the floor itself is the preview. The plan lives on this device; export/import shares it.

import { picker } from "./picker";
import { store } from "../store";
import { cleanPlan, getPlan, resetPlan, setPlan, type LayoutPlan } from "../office/plan";
import { clear, h, toast } from "./dom";

const BUILT_IN_BACK = [
  { id: "planning", label: "Planning", color: "#8a9bb0" },
  { id: "humans", label: "Approvals", color: "#c9a227" },
];
const BUILT_IN_FRONT = [
  { id: "meeting", label: "Meeting", color: "#6a8caf" },
  { id: "lobby", label: "Front Desk", color: "#6d2e5b" },
  { id: "lounge", label: "Lounge", color: "#b07a9c" },
];

interface AreaRow {
  id: string;
  label: string;
  color: string;
  custom: boolean;
}

export class LayoutEditor {
  private root: HTMLElement;
  private open = false;

  constructor(host: HTMLElement) {
    this.root = h("section", { class: "layout-editor", "aria-label": "Layout editor", hidden: true });
    host.append(this.root);
    store.on((c) => {
      if (this.open && (c.kind === "office" || c.kind === "layout")) this.render();
    });
  }

  toggle(): void {
    this.open = !this.open;
    this.root.hidden = !this.open;
    if (this.open) this.render();
  }

  private edit(change: (p: LayoutPlan) => void): void {
    const p = structuredClone(getPlan());
    change(p);
    setPlan(p);
  }

  /** Areas in the order the office shows them. */
  private areas(): { back: AreaRow[]; front: AreaRow[] } {
    const plan = getPlan();
    const office = store.office;
    const style = (id: string, label: string, color: string, custom = false): AreaRow => ({
      id,
      label: plan.rooms[id]?.label || label,
      color: plan.rooms[id]?.color || color,
      custom,
    });
    const back: AreaRow[] = BUILT_IN_BACK.map((a) => style(a.id, a.label, a.color));
    for (const d of office?.departments ?? []) back.push(style(d.id, d.label, d.color));
    for (const c of plan.custom) back.push(style(c.id, c.label, c.color, true));
    const sort = (rows: AreaRow[], order: string[]) =>
      rows.map((r, i) => ({ r, i, k: order.indexOf(r.id) < 0 ? order.length : order.indexOf(r.id) })).sort((a, b) => a.k - b.k || a.i - b.i).map((x) => x.r);
    const hasDesk = Boolean(office?.dispatcher);
    return {
      back: sort(back, plan.order),
      front: sort(BUILT_IN_FRONT.filter((a) => a.id !== "lobby" || hasDesk).map((a) => style(a.id, a.label, a.color)), plan.front),
    };
  }

  private render(): void {
    clear(this.root);
    const { back, front } = this.areas();
    const plan = getPlan();

    const move = (list: AreaRow[], key: "order" | "front", i: number, by: number) => {
      const j = i + by;
      if (j < 0 || j >= list.length) return;
      const ids = list.map((a) => a.id);
      [ids[i], ids[j]] = [ids[j], ids[i]];
      this.edit((p) => (p[key] = ids));
    };

    const row = (a: AreaRow, list: AreaRow[], key: "order" | "front", i: number) => {
      const name = h("input", { value: a.label, maxlength: 40, "aria-label": `Name of ${a.label}` });
      name.addEventListener("change", () =>
        this.edit((p) => {
          if (a.custom) {
            const c = p.custom.find((x) => x.id === a.id);
            if (c) c.label = name.value.trim() || c.label;
          } else p.rooms[a.id] = { ...p.rooms[a.id], label: name.value.trim() || undefined };
        }),
      );
      const color = h("input", { type: "color", value: a.color, "aria-label": `Colour of ${a.label}` });
      color.addEventListener("change", () =>
        this.edit((p) => {
          if (a.custom) {
            const c = p.custom.find((x) => x.id === a.id);
            if (c) c.color = color.value;
          } else p.rooms[a.id] = { ...p.rooms[a.id], color: color.value };
        }),
      );
      return h(
        "li",
        { class: "area-row" },
        color,
        name,
        h("button", { class: "icon-btn", title: "Move earlier", "aria-label": `Move ${a.label} earlier`, disabled: i === 0, onclick: () => move(list, key, i, -1) }, "◀"),
        h("button", { class: "icon-btn", title: "Move later", "aria-label": `Move ${a.label} later`, disabled: i === list.length - 1, onclick: () => move(list, key, i, 1) }, "▶"),
        a.custom
          ? h(
              "button",
              {
                class: "icon-btn",
                title: "Remove area",
                "aria-label": `Remove ${a.label}`,
                onclick: () =>
                  this.edit((p) => {
                    p.custom = p.custom.filter((x) => x.id !== a.id);
                    for (const [agent, area] of Object.entries(p.seats)) if (area === a.id) delete p.seats[agent];
                  }),
              },
              "✕",
            )
          : null,
      );
    };

    const newName = h("input", { placeholder: "New area, e.g. Pilot squad", maxlength: 40, "aria-label": "New area name" });
    const addArea = (e: Event) => {
      e.preventDefault();
      const label = newName.value.trim();
      if (!label) return;
      const base = label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "area";
      const taken = new Set([...back, ...front].map((a) => a.id));
      let id = `x-${base}`;
      for (let n = 2; taken.has(id); n++) id = `x-${base}-${n}`;
      this.edit((p) => p.custom.push({ id, label, color: "#8a9bb0" }));
    };

    // Seats: which area each agent works in.
    const seatOptions = back.filter((a) => a.id !== "planning" && a.id !== "humans");
    const agents = [...store.agents.values()].filter((a) => a.id !== store.office?.dispatcher).sort((x, y) => x.name.localeCompare(y.name));
    const seats = agents.map((a) => {
      const dept = store.office?.departments.find((d) => d.id === a.department);
      const current = plan.seats[a.id] && seatOptions.some((o) => o.id === plan.seats[a.id]) ? plan.seats[a.id] : a.department;
      const select = picker({
        label: `Area for ${a.name}`,
        value: current,
        options: seatOptions.map((o) => ({ value: o.id, label: o.id === a.department ? `${o.label} (own team)` : o.label })),
        onChange: (v) =>
          this.edit((p) => {
            if (v === a.department) delete p.seats[a.id];
            else p.seats[a.id] = v;
          }),
      });
      return h("li", { class: "seat-row" }, h("span", {}, a.name, h("span", { class: "meta" }, ` · ${dept?.label ?? a.department}`)), select.el);
    });

    const file = h("input", { type: "file", accept: "application/json,.json", hidden: true });
    file.addEventListener("change", async () => {
      const f = file.files?.[0];
      if (!f) return;
      try {
        if (f.size > 200_000) throw new Error("That file is too big for a layout.");
        setPlan(cleanPlan(JSON.parse(await f.text())));
        toast("Layout imported");
      } catch (err) {
        toast(err instanceof Error ? err.message : "Could not read that file", "error");
      }
    });
    const exportPlan = () => {
      const blob = new Blob([JSON.stringify(getPlan(), null, 2)], { type: "application/json" });
      const a = h("a", { href: URL.createObjectURL(blob), download: "yesfig-office-layout.json" });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };

    this.root.append(
      h("header", {}, h("h2", {}, "Edit layout"), h("button", { class: "icon-btn", "aria-label": "Close layout editor", onclick: () => this.toggle() }, "✕")),
      h("p", { class: "meta" }, "Changes show in the office straight away and are saved on this device."),
      h("h3", {}, "Back rows"),
      h("ol", { class: "area-list" }, ...back.map((a, i) => row(a, back, "order", i))),
      h("form", { class: "add-area", onsubmit: addArea }, newName, h("button", { class: "btn", type: "submit" }, "Add area")),
      h("h3", {}, "Front row"),
      h("ol", { class: "area-list" }, ...front.map((a, i) => row(a, front, "front", i))),
      h("h3", {}, "Who sits where"),
      h("ul", { class: "seat-list" }, ...seats),
      h(
        "div",
        { class: "actions" },
        h("button", { class: "btn", onclick: exportPlan }, "Export"),
        h("button", { class: "btn", onclick: () => file.click() }, "Import"),
        h("button", { class: "btn quiet", onclick: () => (confirm("Go back to the automatic layout?") ? resetPlan() : undefined) }, "Reset"),
        file,
      ),
    );
  }
}
