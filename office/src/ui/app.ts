// The app's main views. "Office" is the pixel office with its side rail; the others are full pages
// for running the workforce: staff (hiring, leave, training), plugins, the org board and the dashboard.

import { store } from "../store";
import { clear, h } from "./dom";
import { icon, type IconName } from "./icons";
import { DashboardView } from "./dashboard";
import { OrgBoardView } from "./orgboard";
import { PluginsView } from "./plugins";
import { StaffView } from "./staff";

export type ViewName = "office" | "staff" | "plugins" | "org" | "dashboard";

const VIEWS: { id: ViewName; label: string; icon: IconName; tip: string }[] = [
  { id: "office", label: "Office", icon: "map", tip: "The live office: requests, the team, approvals and reports" },
  { id: "staff", label: "Staff", icon: "team", tip: "Hire, train, rename, send on leave or terminate agents" },
  { id: "plugins", label: "Plugins", icon: "plug", tip: "Connections to inboxes, accounts, sites, games and MCP servers, and who may use each" },
  { id: "org", label: "Org board", icon: "route", tip: "Who passes work to whom, and who must approve it" },
  { id: "dashboard", label: "Dashboard", icon: "pulse", tip: "The Reporter's numbers, briefing and what needs you" },
];

/** What each view's red dot counts: things a person should look at. */
function attention(v: ViewName): { n: number; label: string } {
  if (v === "staff") {
    const a = store.office?.alerts;
    const n = (a?.hiring_errors.length ?? 0) + (a?.training_to_confirm.length ?? 0);
    return { n, label: `${n} hire or training needs you` };
  }
  if (v === "plugins") {
    const n = [...store.connections.values()].filter((c) => c.status === "error").length;
    return { n, label: `${n} plugin${n === 1 ? " has" : "s have"} a problem` };
  }
  if (v === "dashboard") {
    const n = [...store.tickets.values()].filter((t) => ["needs_info", "review", "blocked"].includes(t.status)).length + store.waiting;
    return { n, label: `${n} item${n === 1 ? "" : "s"} need you` };
  }
  return { n: 0, label: "" };
}

export interface PageView {
  render(root: HTMLElement): void;
  /** Called on store changes while the page shows; return true to re-render. */
  changed?(kind: string): boolean;
  leave?(): void;
}

class App {
  current: ViewName = (location.hash.slice(1) as ViewName) || "office";
  private root = document.getElementById("view")!;
  private main = document.querySelector("main")!;
  private pages: Partial<Record<ViewName, PageView>> = {};
  private onNav: () => void = () => undefined;

  constructor() {
    if (!VIEWS.some((v) => v.id === this.current)) this.current = "office";
    window.addEventListener("hashchange", () => {
      const v = location.hash.slice(1) as ViewName;
      if (VIEWS.some((x) => x.id === v) && v !== this.current) this.go(v);
    });
    store.on((c) => {
      if (this.current === "office") return;
      const page = this.page(this.current);
      if (page.changed?.(c.kind) && !this.typing()) this.render();
    });
  }

  /** Re-render the top bar when the view changes. */
  setNavListener(fn: () => void): void {
    this.onNav = fn;
  }

  private typing(): boolean {
    const el = document.activeElement;
    return !!el && this.root.contains(el) && ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
  }

  page(v: ViewName): PageView {
    if (!this.pages[v]) {
      this.pages[v] = v === "staff" ? new StaffView() : v === "plugins" ? new PluginsView() : v === "org" ? new OrgBoardView() : new DashboardView();
    }
    return this.pages[v]!;
  }

  go(v: ViewName, then?: (page: PageView) => void): void {
    if (this.current !== "office" && this.current !== v) this.pages[this.current]?.leave?.();
    this.current = v;
    if (location.hash.slice(1) !== v) history.replaceState(null, "", v === "office" ? location.pathname : `#${v}`);
    if (v !== "office") then?.(this.page(v));
    this.render();
    this.onNav();
  }

  render(): void {
    const office = this.current === "office" || !store.hiring;
    this.main.hidden = !office;
    this.root.hidden = office;
    if (office) {
      window.dispatchEvent(new Event("resize")); // the office canvas measures itself again
      return;
    }
    const keep = this.root.scrollTop;
    clear(this.root);
    this.page(this.current).render(this.root);
    this.root.scrollTop = keep;
  }

  nav(): HTMLElement | null {
    if (!store.hiring) return null;
    const nav = h("nav", { class: "views", "aria-label": "Views" });
    for (const v of VIEWS) {
      nav.append(
        h(
          "button",
          { class: `view-tab ${v.id === this.current ? "on" : ""}`, "aria-label": v.label, "aria-current": v.id === this.current ? "page" : "false", "data-tip": v.tip, onclick: () => this.go(v.id) },
          icon(v.icon, 16),
          h("span", { class: "view-label" }, v.label),
          attention(v.id).n ? h("span", { class: "nav-dot", role: "status", "aria-label": attention(v.id).label }) : null,
        ),
      );
    }
    return nav;
  }
}

let app: App | null = null;
export function views(): App {
  app ??= new App();
  return app;
}

/** Small shared bits for the pages. */
export function pageHead(title: string, sub: string, ...actions: (Node | null)[]): HTMLElement {
  return h("div", { class: "page-head" }, h("div", {}, h("h1", {}, title), h("p", { class: "page-sub" }, sub)), h("div", { class: "page-actions" }, ...actions));
}
