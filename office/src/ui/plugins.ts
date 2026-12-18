// Plugins: every connection the office has (email, accounts, sites, games, MCP servers, the web reader),
// separate from any position. Each one is given to the agents who need it.

import { staffApi } from "../api";
import { store } from "../store";
import type { Connection } from "../types";
import { attempt, h } from "./dom";
import { icon } from "./icons";
import { sheet } from "./md";
import { pageHead, views, type PageView } from "./app";
import { SetupView } from "./setup";
import { applySearch, dot, searchBar } from "./search";

interface McpTool {
  name: string;
  description?: string;
  read_only?: boolean;
}

export class PluginsView implements PageView {
  private q = "";
  private filter: "all" | "problems" | "mcp" | "unused" = "all";
  private setup = new SetupView(() => views().render(), (id) => (views().go("office"), void id));

  constructor() {
    this.setup.embedded = true;
  }

  changed(kind: string): boolean {
    return kind === "connections" || kind === "staff" || kind === "office";
  }

  private who(c: Connection): string[] {
    if ((c.agents ?? []).includes("*")) return ["Everyone"];
    return (c.agents ?? []).map((id) => store.agents.get(id)?.name ?? id);
  }

  private accessSheet(c: Connection): void {
    const pick = new Set((c.agents ?? []).includes("*") ? [...store.agents.keys()] : c.agents ?? []);
    const box = h("div", { class: "plugin-picks" });
    for (const a of store.agents.values()) {
      if (a.permanent || a.role === "officer") continue; // the Officer and Reporter never use plugins
      const cb = h("input", { type: "checkbox", id: `acc-${a.id}` });
      cb.checked = pick.has(a.id);
      cb.addEventListener("change", () => (cb.checked ? pick.add(a.id) : pick.delete(a.id)));
      box.append(h("span", { class: "check" }, cb, h("label", { for: `acc-${a.id}` }, a.name), h("span", { class: "hint" }, a.position ?? a.title)));
    }
    const d = sheet(`Who can use “${c.name}”`, h("div", { class: "stack" }, h("p", { class: "hint" }, "Everything this plugin reaches, these agents may read. Changes outside the office always wait for a person."), box), {
      actions: [
        h("button", { class: "btn primary", onclick: () => void attempt(() => staffApi.setAccess(c.id, [...pick]), "Access saved").then((r) => r && (store.connections.set(c.id, r), d.close(), views().render())) }, "Save"),
        h("button", { class: "btn quiet", onclick: () => d.close() }, "Cancel"),
      ],
    });
  }

  render(root: HTMLElement): void {
    root.append(
      pageHead(
        "Plugins",
        "Connections to inboxes, accounts, websites, games and MCP servers. They belong to the office, not to a position: give each agent the ones it needs.",
        h("button", { class: "btn", "data-tip": "Add any Model Context Protocol server reached over HTTP. Agents you allow get its tools; tools that change things ask a person first.", onclick: () => this.setup.startType("mcp") }, icon("plug", 17), "Connect an MCP server"),
        h("button", { class: "btn primary", "data-tip": "Choose from email, code, websites, games, analytics and more", onclick: () => (this.setup.startAdding(), views().render()) }, icon("plus", 18), "Add a plugin"),
      ),
    );
    if (!this.setup.listing) {
      // Adding or editing: the form takes the page; saving or "back" returns to the cards.
      const wrap = h("div", { class: "card setup-embed" });
      wrap.append(this.setup.view());
      root.append(wrap);
      return;
    }
    const conns = [...store.connections.values()].sort((a, b) => Number(b.status === "error") - Number(a.status === "error") || a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
    const problems = conns.filter((c) => c.status === "error").length;
    const mcp = conns.filter((c) => c.type === "mcp").length;
    const unused = conns.filter((c) => !(c.agents ?? []).length).length;
    const shown = conns.filter((c) => this.filter === "all" || (this.filter === "problems" ? c.status === "error" : this.filter === "mcp" ? c.type === "mcp" : !(c.agents ?? []).length));
    const grid = h("div", { class: "plugin-grid" });
    for (const c of shown) {
      const tools = (c.snapshot?.tools as McpTool[] | undefined) ?? [];
      const who = this.who(c);
      const st = c.status === "ok" ? ["Working", "tone-leaf"] : c.status === "error" ? ["Problem", "tone-brick"] : c.status === "new" ? ["Not checked yet", "tone-muted"] : [c.status, "tone-muted"];
      grid.append(
        h(
          "section",
          { class: "card plugin-card", "data-search": `${c.name} ${c.type_label} ${c.type} ${who.join(" ")} ${tools.map((t) => t.name).join(" ")}` },
          h("div", { class: "plugin-top" }, h("strong", {}, c.status === "error" ? dot("This plugin has a problem") : null, c.name), h("span", { class: `pill ${st[1]}`, ...(c.status_detail ? { "data-tip": c.status_detail } : {}) }, st[0])),
          h("span", { class: "meta" }, c.type_label),
          c.status === "error" && c.status_detail ? h("p", { class: "hint error-text clamp2" }, c.status_detail) : null,
          c.type === "mcp" && tools.length
            ? h(
                "details",
                { class: "mcp-tools" },
                h("summary", {}, `${tools.length} tool${tools.length === 1 ? "" : "s"} from this server`),
                h(
                  "ul",
                  { class: "plain-list" },
                  ...tools.map((t) => h("li", {}, h("code", {}, t.name), " ", h("span", { class: `pill ${t.read_only ? "tone-leaf" : "tone-honey"}`, "data-tip": t.read_only ? "Runs on its own" : "Waits for a person to approve each call" }, t.read_only ? "read-only" : "asks first"), t.description ? h("span", { class: "hint block" }, t.description.slice(0, 160)) : null)),
                ),
              )
            : null,
          h("div", { class: "plugin-who" }, h("span", { class: "meta" }, "Used by"), ...(who.length ? who.map((n) => h("span", { class: "chip" }, n)) : [h("span", { class: "hint" }, "nobody yet")])),
          h(
            "div",
            { class: "actions tight" },
            h("button", { class: "btn", "data-tip": "Choose which agents may use everything this plugin reaches", onclick: () => this.accessSheet(c) }, "Change access"),
            h("button", { class: "btn ghost", "data-tip": "Address, credential, how often to check, test it, or remove it", onclick: () => this.setup.editConnection(c.id, c.type) }, icon("gear", 15), "Settings"),
          ),
        ),
      );
    }
    const lists = h("div", { class: "lists" });
    root.append(
      searchBar({
        placeholder: "Search plugins: name, type, agent, tool",
        query: this.q,
        onQuery: (q) => (this.q = q),
        scope: () => lists,
        filter: this.filter,
        onFilter: (v) => ((this.filter = v as typeof this.filter), views().render()),
        filters: [
          { value: "all", label: "All", count: conns.length },
          { value: "problems", label: "Problems", count: problems, tip: "Plugins whose last check failed" },
          { value: "mcp", label: "MCP servers", count: mcp },
          { value: "unused", label: "Not given to anyone", count: unused },
        ],
      }),
      lists,
    );
    if (!conns.length) lists.append(h("div", { class: "empty card" }, h("p", {}, "Nothing is connected yet."), h("p", { class: "hint" }, "Add your website, a game, an inbox, or an MCP server.")));
    else if (!shown.length) lists.append(h("p", { class: "empty" }, "Nothing here."));
    else lists.append(grid);
    if (this.q) applySearch(lists, this.q);
  }
}
