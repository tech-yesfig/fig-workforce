// Staff: hire by name, position and context; the model writes the job description. Send people on leave,
// bring them back, terminate them, give them plugins and budgets, and train them.

import { staffApi } from "../api";
import { avatarCanvas } from "../office/art";
import { store } from "../store";
import type { Appearance, Relationship, StaffDetail, StaffMember, StaffStatus, TrainingSession, Trigger } from "../types";
import { ago, attempt, h, money, toast } from "./dom";
import { icon } from "./icons";
import { markdown, sheet } from "./md";
import { pageHead, views, type PageView } from "./app";
import { applySearch, dot, searchBar } from "./search";
import { TrainingPanel } from "./training";

export const STATUS_LABEL: Record<StaffStatus, { label: string; tone: string }> = {
  hiring: { label: "Hiring", tone: "sky" },
  employed: { label: "Employed", tone: "leaf" },
  on_leave: { label: "On leave", tone: "honey" },
  terminated: { label: "Terminated", tone: "muted" },
};

export const BEHAVIOR: Record<string, { label: string; help: string }> = {
  copy: { label: "Gets a copy", help: "The receiver gets the finished output and acts on it as their instructions say." },
  handoff: { label: "Continues the work", help: "The receiver picks the work up where the first one stopped." },
  approve: { label: "Must approve first", help: "The output is final only after the receiver approves it. A rejection sends it back with notes." },
};

export function face(fruit: string, agentId?: string, scale = 2): HTMLCanvasElement {
  const live = agentId ? store.agents.get(agentId)?.appearance : undefined;
  const look: Appearance = live ?? { skin: "#e0ac69", hair: "#3b2a20", hair_style: "short", shirt: "#4a78c2", pants: "#2d3142", accessory: "none", fruit };
  return avatarCanvas(look, scale);
}

export function statusPill(s: StaffStatus): HTMLElement {
  const st = STATUS_LABEL[s] ?? { label: s, tone: "muted" };
  return h("span", { class: `pill tone-${st.tone}` }, st.label);
}

export function triggerText(t: Trigger): string {
  if (t.cron) return `${t.description} (schedule: ${t.cron})`;
  const bits = [t.kind?.join(", ")];
  if (t.where && Object.keys(t.where).length) bits.push(Object.entries(t.where).map(([k, v]) => `${k} matches ${v}`).join(", "));
  return `${t.description}${bits.filter(Boolean).length ? ` (${bits.filter(Boolean).join("; ")})` : ""}`;
}

export function lineSentence(r: Relationship, name: (id: string) => string): string {
  const a = name(r.from_agent);
  const b = name(r.to_agent);
  if (r.behavior === "approve") return `${b} ${r.verb} ${a}'s work: it is final only after ${b} approves.`;
  if (r.behavior === "handoff") return `${a} ${r.verb} ${b}: ${b} continues the work.`;
  return `${a} ${r.verb} ${b}: ${b} gets a copy of the output.`;
}

/** Why an agent's card has a red dot: hiring failed, or a training waits for the admin to confirm. */
function needsYou(id: string): string {
  const a = store.office?.alerts;
  if (a?.hiring_errors.includes(id)) return "Hiring failed: open to try again";
  if (a?.training_to_confirm.includes(id)) return "New instructions wait for your confirmation";
  return "";
}

export class StaffView implements PageView {
  private list: StaffMember[] | null = null;
  private showTerminated = false;
  private openId: string | null = null;
  private detail: StaffDetail | null = null;
  private training: TrainingPanel | null = null;
  private loading = false;
  private pluginPick: Set<number> | null = null;
  private history: TrainingSession[] | null = null;
  private q = "";
  private filter: "all" | "employed" | "on_leave" | "hiring" | "terminated" = "all";

  changed(kind: string): boolean {
    if (kind === "staff") void this.load();
    return false;
  }

  leave(): void {
    this.training?.stop();
  }

  private rerender(): void {
    views().render();
  }

  private async load(): Promise<void> {
    const [list, detail, trainings] = await Promise.all([
      attempt(() => staffApi.list(this.showTerminated)),
      this.openId ? attempt(() => staffApi.get(this.openId!)) : Promise.resolve(undefined),
      this.openId ? attempt(() => staffApi.trainings(this.openId!)) : Promise.resolve(undefined),
    ]);
    if (list) this.list = list.staff;
    if (detail) this.detail = detail;
    if (trainings) this.history = trainings.history;
    this.rerender();
  }

  name(id: string): string {
    return this.list?.find((a) => a.id === id)?.name ?? store.agents.get(id)?.name ?? id;
  }

  open(id: string | null, train = false): void {
    this.training?.stop();
    this.training = null;
    this.openId = id;
    this.detail = null;
    this.pluginPick = null;
    this.history = null;
    if (id) void attempt(() => staffApi.trainings(id)).then((t) => t && this.openId === id && ((this.history = t.history), this.rerender()));
    if (id) void attempt(() => staffApi.get(id)).then((d) => {
      if (d && this.openId === id) {
        this.detail = d;
        if (train) this.startTraining();
        this.rerender();
      }
    });
    this.rerender();
  }

  render(root: HTMLElement): void {
    if (!this.list && !this.loading) {
      this.loading = true;
      void this.load().finally(() => (this.loading = false));
    }
    if (this.training) return this.training.render(root);
    if (this.openId) return this.renderDetail(root);
    this.renderList(root);
  }

  // ---------------------------------------------------------------- list

  private renderList(root: HTMLElement): void {
    root.append(
      pageHead(
        "Staff",
        "Hire agents for any position, train them, rename them, and send them on leave when they are not needed.",
        h("button", { class: "btn primary", "data-tip": "Give a name, a position and some context. The model writes the job description.", onclick: () => this.hireSheet() }, icon("plus", 18), "Hire"),
      ),
    );
    if (!this.list) return void root.append(h("p", { class: "empty" }, "Loading…"));
    const count = (st: string) => this.list!.filter((a) => a.status === st).length;
    const lists = h("div", { class: "lists" });
    root.append(
      searchBar({
        placeholder: "Search staff: name, position, job",
        query: this.q,
        onQuery: (q) => (this.q = q),
        scope: () => lists,
        filter: this.filter,
        onFilter: (v) => {
          this.filter = v as typeof this.filter;
          const wantTerminated = v === "terminated" || v === "all";
          if (wantTerminated !== this.showTerminated) {
            this.showTerminated = wantTerminated;
            void this.load();
          }
          this.rerender();
        },
        filters: [
          { value: "all", label: "All" },
          { value: "employed", label: "Employed", count: count("employed"), tip: "Working and taking new work" },
          { value: "on_leave", label: "On leave", count: count("on_leave"), tip: "Paused: no new work, triggers or schedules" },
          { value: "hiring", label: "Hiring", count: count("hiring"), tip: "Job description still being written" },
          { value: "terminated", label: "Terminated", tip: "Former staff, kept for history" },
        ],
      }),
      lists,
    );
    const shown = this.list.filter((a) => (this.filter === "all" ? true : a.status === this.filter));
    const permanent = shown.filter((a) => a.permanent);
    const team = shown.filter((a) => !a.permanent);
    if (permanent.length)
      lists.append(h("div", { "data-group": "permanent" }, h("h3", {}, "Permanent staff", h("span", { class: "count" }, "always on duty, trainable")), h("div", { class: "staff-grid" }, ...permanent.map((a) => this.card(a)))));
    const teamGroup = h("div", { "data-group": "team" }, h("h3", {}, "Team", h("span", { class: "count" }, String(team.length))));
    if (!team.length)
      teamGroup.append(
        this.filter === "all"
          ? h("div", { class: "empty card" }, h("p", {}, "Nobody on the team yet."), h("button", { class: "btn primary", onclick: () => this.hireSheet() }, "Hire your first agent"))
          : h("p", { class: "empty" }, "Nobody here."),
      );
    else teamGroup.append(h("div", { class: "staff-grid" }, ...team.map((a) => this.card(a))));
    lists.append(teamGroup);
    if (this.q) applySearch(lists, this.q);
  }

  private card(a: StaffMember): HTMLElement {
    const live = store.agents.get(a.id);
    const busy = live && live.activity !== "idle" && a.status === "employed";
    const body =
      a.status === "hiring"
        ? a.jd_error
          ? h("p", { class: "staff-jd error-text" }, "Writing the job description failed. Open to try again.")
          : h("p", { class: "staff-jd writing" }, "Writing the job description…")
        : h("p", { class: "staff-jd" }, a.jd_short || a.position);
    return h(
      "button",
      { class: `staff-card st-${a.status}`, "data-search": `${a.name} ${a.position} ${a.jd_short} ${a.status.replace("_", " ")}`, onclick: () => this.open(a.id) },
      h("div", { class: "staff-top" }, face(a.fruit, a.id, 2), h("div", { class: "staff-who" }, h("strong", {}, needsYou(a.id) ? dot(needsYou(a.id)) : null, a.name), h("span", { class: "meta" }, a.position)), statusPill(a.status)),
      body,
      h(
        "div",
        { class: "staff-foot meta" },
        h("span", {}, `${a.plugins.length} plugin${a.plugins.length === 1 ? "" : "s"}`),
        h("span", {}, a.instructions_version ? `instructions v${a.instructions_version}` : "not trained yet"),
        busy ? h("span", { class: "busy" }, "working now") : null,
      ),
    );
  }

  private hireSheet(): void {
    const name = h("input", { id: "hire-name", maxlength: "80", placeholder: "e.g. Nova", autocomplete: "off" });
    const position = h("input", { id: "hire-position", maxlength: "120", placeholder: "e.g. Customer support triage", autocomplete: "off" });
    const context = h("textarea", { id: "hire-context", rows: "8", maxlength: "20000", placeholder: "What the job is about: what they handle, for whom, what good work looks like, anything specific to YesFig." });
    const err = h("p", { class: "form-error", role: "alert" });
    const go = h("button", { class: "btn primary", type: "submit" }, "Hire");
    const form = h(
      "form",
      { class: "stack" },
      h("div", { class: "field" }, h("label", { for: "hire-name" }, "Name"), name),
      h("div", { class: "field" }, h("label", { for: "hire-position" }, "Position"), position, h("p", { class: "hint" }, "Any position. Type it the way you would on a job ad.")),
      h("div", { class: "field" }, h("label", { for: "hire-context" }, "Context"), context, h("p", { class: "hint" }, "Anything that describes the position. The model turns it into a full job description.")),
      err,
      h("div", { class: "actions" }, go, h("button", { class: "btn quiet", type: "button", onclick: () => d.close() }, "Cancel")),
    );
    const d = sheet("Hire an agent", form, { wide: true });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      err.textContent = "";
      go.disabled = true;
      try {
        const a = await staffApi.hire({ name: name.value.trim(), position: position.value.trim(), context: context.value.trim() });
        d.close();
        toast(`${a.name} is being hired. The job description is on its way.`);
        await this.load();
        this.open(a.id);
      } catch (x) {
        err.textContent = x instanceof Error ? x.message : String(x);
        go.disabled = false;
      }
    });
    name.focus();
  }

  private renameSheet(d: StaffDetail): void {
    const name = h("input", { id: "rn-name", maxlength: "80", value: d.name, autocomplete: "off" });
    const position = h("input", { id: "rn-position", maxlength: "120", value: d.position, autocomplete: "off" });
    const err = h("p", { class: "form-error", role: "alert" });
    const form = h(
      "form",
      { class: "stack" },
      h("div", { class: "field" }, h("label", { for: "rn-name" }, "Name"), name),
      d.permanent ? h("p", { class: "hint" }, `The ${d.role === "officer" ? "Officer" : "Reporter"}'s job stays the same; only the name changes.`) : h("div", { class: "field" }, h("label", { for: "rn-position" }, "Position"), position),
      err,
      h("div", { class: "actions" }, h("button", { class: "btn primary", type: "submit" }, "Save"), h("button", { class: "btn quiet", type: "button", onclick: () => dlg.close() }, "Cancel")),
    );
    const dlg = sheet(`Rename ${d.name}`, form);
    name.select();
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const before = { name: d.name, position: d.position };
      const body: { name: string; position?: string } = { name: name.value.trim() };
      if (!d.permanent) body.position = position.value.trim();
      // Show the new name at once; put the old one back if the server says no.
      Object.assign(d, body);
      dlg.close();
      this.rerender();
      try {
        await staffApi.patch(d.id, body);
        toast("Renamed");
        void this.load();
      } catch (x) {
        Object.assign(d, before);
        this.rerender();
        toast(x instanceof Error ? x.message : String(x), "error");
      }
    });
  }

  private historyCard(d: StaffDetail): HTMLElement {
    const card = h("section", { class: "card" }, h("h3", { class: "card-title" }, "Training history", h("span", { class: "count" }, this.history ? String(this.history.length) : "")));
    if (!this.history) return card.appendChild(h("p", { class: "hint" }, "Loading…")).parentElement!;
    if (!this.history.length) return card.appendChild(h("p", { class: "hint" }, `No finished trainings yet. Every training ${d.name} gets is kept here, read-only.`)).parentElement!;
    const label: Record<string, string> = { confirmed: "Applied", discarded: "Discarded", open: "In progress", synthesizing: "Writing", proposed: "Waiting for you" };
    card.append(
      h(
        "ul",
        { class: "versions" },
        ...this.history.map((t) =>
          h(
            "li",
            {},
            h("div", { class: "v-head" }, h("strong", {}, new Date(t.created_at ?? Date.now()).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })), h("span", { class: `pill ${t.status === "confirmed" ? "tone-leaf" : "tone-muted"}` }, label[t.status] ?? t.status), h("span", { class: "meta grow" }, `by ${t.created_by.replace("human:", "")}`)),
            t.proposal?.summary ? markdown(t.proposal.summary, "md small clamp-md") : null,
            h("div", { class: "v-actions" }, h("button", { class: "btn ghost", "data-tip": "Everything said and sent in this training, and what came of it", onclick: () => void this.transcript(t.id, d) }, icon("eye", 15), "Read transcript")),
          ),
        ),
      ),
    );
    return card;
  }

  private async transcript(sid: number, d: StaffDetail): Promise<void> {
    const body = h("div", { class: "stack" }, h("p", { class: "empty" }, "Loading…"));
    const dlg = sheet("Training transcript", body, { wide: true });
    dlg.classList.add("large-view");
    const t = await attempt(() => staffApi.training(sid));
    if (!t) return dlg.close();
    const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");
    const items = (t.inputs ?? []).map((i) => {
      if (i.kind === "chat_admin" || i.kind === "chat_agent") {
        const mine = i.kind === "chat_admin";
        return h("div", { class: `bubble ${mine ? "me" : "them"}` }, h("div", { class: "bubble-meta" }, mine ? i.author.replace("human:", "") || "Admin" : d.name, " · ", when(i.created_at)), markdown(i.text));
      }
      const label = i.kind === "voice" ? "Voice message" : i.kind === "text" ? "Written" : i.filename;
      return h("div", { class: "t-item" }, h("div", { class: "t-head" }, h("strong", {}, label), h("span", { class: "meta grow" }, when(i.created_at))), i.note ? h("p", { class: "hint" }, i.note) : null, i.text ? markdown(i.text, "md small") : null);
    });
    const p = t.proposal ?? {};
    body.replaceChildren(
      h("p", { class: "meta" }, `Started ${when(t.created_at)} by ${t.created_by.replace("human:", "")}${t.decided_at ? ` · ${t.status === "confirmed" ? "applied" : "closed"} ${when(t.decided_at)}` : ""}`),
      h("div", { class: "timeline" }, ...(items.length ? items : [h("p", { class: "hint" }, "Nothing was added in this training.")])),
      ...(p.summary ? [h("section", { class: "card" }, h("h3", { class: "card-title" }, t.status === "confirmed" ? "What changed (applied)" : "What it proposed"), markdown(p.summary, "md"))] : []),
    );
  }

  // ---------------------------------------------------------------- one agent

  private startTraining(): void {
    const d = this.detail;
    if (!d) return;
    this.training = new TrainingPanel(d, () => {
      this.training?.stop();
      this.training = null;
      void this.load();
    });
  }

  private renderDetail(root: HTMLElement): void {
    root.append(h("button", { class: "btn ghost back", onclick: () => this.open(null) }, icon("back", 16), "All staff"));
    const d = this.detail;
    if (!d) return void root.append(h("p", { class: "empty" }, "Loading…"));
    const working = d.status === "employed" || d.status === "on_leave";
    root.append(
      h(
        "div",
        { class: "agent-hero" },
        face(d.fruit, d.id, 3),
        h(
          "div",
          { class: "agent-hero-text" },
          h("div", { class: "name-row" }, h("h1", {}, d.name), d.status !== "terminated" ? h("button", { class: "btn ghost small", "data-tip": d.permanent ? "Change the name" : "Change the name or position", onclick: () => this.renameSheet(d) }, "Rename") : null),
          h("p", { class: "page-sub" }, d.position), h("div", { class: "chips" }, statusPill(d.status), d.permanent ? h("span", { class: "pill tone-fig" }, "Permanent") : null)),
        h(
          "div",
          { class: "page-actions" },
          working ? h("button", { class: "btn primary", "data-tip": "Teach by chat, voice, writing or files. You confirm the new instructions before they apply.", onclick: () => (this.startTraining(), this.rerender()) }, "Train") : null,
          working
            ? h("button", { class: "btn", "data-tip": `Ask ${d.name} a question in the office`, onclick: () => (store.select(d.id), views().go("office")) }, icon("chat", 16), "Chat")
            : null,
          !d.permanent && d.status === "employed" ? h("button", { class: "btn", "data-tip": "Pause: no new work, triggers or schedules. Open work waits.", onclick: () => void this.setStatus("on_leave") }, icon("pause", 16), "Send on leave") : null,
          !d.permanent && d.status === "on_leave" ? h("button", { class: "btn good", "data-tip": "Start taking work again", onclick: () => void this.setStatus("employed") }, icon("play", 16), "Return to work") : null,
          !d.permanent && d.status !== "terminated" ? h("button", { class: "btn danger-quiet", "data-tip": "Remove from the team for good. Open work goes back to the Officer.", onclick: () => this.terminateSheet() }, "Terminate") : null,
        ),
      ),
    );
    if (d.status === "on_leave") root.append(h("p", { class: "notice honey" }, `${d.name} is on leave: no new work, no triggers, no schedules. Open work waits.`));
    if (d.status === "terminated") root.append(h("p", { class: "notice" }, `${d.name} was terminated ${ago(d.terminated_at)}. This record is kept for history.`));

    const grid = h("div", { class: "detail-grid" });
    root.append(grid);
    const left = h("div", { class: "stack-lg" });
    const right = h("div", { class: "stack-lg" });
    grid.append(left, right);

    // job description
    const jd = h("section", { class: "card" }, h("h3", { class: "card-title" }, "Job description"));
    if (d.status === "hiring") {
      if (d.jd_error)
        jd.append(
          h("p", { class: "error-text" }, `The model could not write it: ${d.jd_error}`),
          h("button", { class: "btn", onclick: () => void attempt(() => staffApi.retryJd(d.id), "Trying again…").then(() => this.load()) }, "Try again"),
        );
      else jd.append(h("p", { class: "writing" }, "The model is writing the job description from the position and context. This takes a moment."));
    } else {
      jd.append(h("p", { class: "lead" }, d.jd_short), h("button", { class: "btn", onclick: () => sheet(`${d.name}: job description`, markdown(d.jd_long), { wide: true }) }, icon("report", 16), "Read the full job description"));
    }
    if (d.context) jd.append(h("details", { class: "context" }, h("summary", {}, "Hiring context"), h("p", { class: "prose" }, d.context)));
    left.append(jd);

    // instructions and triggers
    const ins = h("section", { class: "card" }, h("h3", { class: "card-title" }, "How they work now", h("span", { class: "count" }, d.instructions_version ? `version ${d.instructions_version}` : "not trained")));
    if (d.instructions) {
      const md = markdown(d.instructions, "md clamp");
      ins.append(md, h("button", { class: "btn ghost", onclick: () => sheet(`${d.name}: instructions v${d.instructions_version}`, markdown(d.instructions), { wide: true }) }, "Show all instructions"));
    } else ins.append(h("p", { class: "hint" }, "No instructions yet: they work from the job description. Train them to add specifics: inputs, outputs, formats, triggers."));
    ins.append(h("h4", {}, "Starts by itself when"));
    ins.append(d.triggers.length ? h("ul", { class: "plain-list" }, ...d.triggers.map((t) => h("li", {}, triggerText(t)))) : h("p", { class: "hint" }, "Only when the Officer gives them work."));
    if (d.versions.length) {
      ins.append(h("h4", {}, "History"));
      const list = h("ul", { class: "versions" });
      for (const v of d.versions) {
        const current = v.version === d.instructions_version;
        list.append(
          h(
            "li",
            {},
            h("div", { class: "v-head" }, h("strong", {}, `v${v.version}`), current ? h("span", { class: "pill tone-leaf" }, "current") : null, h("span", { class: "meta" }, `${v.created_by} · ${ago(v.created_at)}`)),
            v.summary ? markdown(v.summary, "md small") : null,
            h(
              "div",
              { class: "v-actions" },
              h("button", { class: "btn ghost", onclick: () => void attempt(() => staffApi.version(d.id, v.version)).then((x) => x && sheet(`${d.name}: instructions v${v.version}`, markdown(x.instructions ?? ""), { wide: true })) }, "View"),
              !current && working ? h("button", { class: "btn ghost", onclick: () => void attempt(() => staffApi.restore(d.id, v.version), `Restored v${v.version} as a new version`).then(() => this.load()) }, "Restore") : null,
            ),
          ),
        );
      }
      ins.append(list);
    }
    left.append(ins);
    left.append(this.historyCard(d));

    // plugins
    const pick = (this.pluginPick ??= new Set(d.plugin_choices.filter((p) => p.granted).map((p) => p.id)));
    const plugs = h("section", { class: "card" }, h("h3", { class: "card-title" }, "Plugins", h("span", { class: "count" }, `${pick.size} of ${d.plugin_choices.length}`)));
    if (d.role === "officer") plugs.append(h("p", { class: "hint" }, "The Officer routes work and never uses plugins itself."));
    else if (!d.plugin_choices.length) plugs.append(h("p", { class: "hint" }, "No plugins connected yet."));
    else {
      const box = h("div", { class: "plugin-picks" });
      for (const p of d.plugin_choices) {
        const cb = h("input", { type: "checkbox", id: `pp-${p.id}`, disabled: d.status === "terminated" });
        cb.checked = pick.has(p.id);
        cb.addEventListener("change", () => (cb.checked ? pick.add(p.id) : pick.delete(p.id)));
        box.append(h("span", { class: "check" }, cb, h("label", { for: `pp-${p.id}` }, p.name), h("span", { class: "hint" }, `${p.type}${p.status !== "ok" ? ` · ${p.status}` : ""}`)));
      }
      plugs.append(
        h("p", { class: "hint" }, "Everything a plugin reaches, this agent may read. Changes outside the office always wait for a person."),
        box,
        h(
          "div",
          { class: "actions" },
          h("button", { class: "btn primary", disabled: d.status === "terminated", onclick: () => void attempt(() => staffApi.setPlugins(d.id, [...pick]), "Plugin access saved").then(() => ((this.pluginPick = null), this.load())) }, "Save access"),
          h("button", { class: "btn ghost", onclick: () => views().go("plugins") }, "Manage plugins"),
        ),
      );
    }
    right.append(plugs);

    // org board
    const org = h("section", { class: "card" }, h("h3", { class: "card-title" }, "Org board"));
    org.append(
      d.relationships.length
        ? h("ul", { class: "plain-list" }, ...d.relationships.map((r) => h("li", {}, lineSentence(r, (id) => this.name(id)), " ", h("span", { class: "pill tone-muted" }, BEHAVIOR[r.behavior]?.label ?? r.behavior))))
        : h("p", { class: "hint" }, d.permanent ? "Sees all work already." : "No lines yet. Their output goes back to whoever asked."),
      h("button", { class: "btn ghost", onclick: () => views().go("org") }, "Open the org board"),
    );
    right.append(org);

    // details and budgets
    if (d.status !== "terminated") right.append(this.detailsCard(d));
  }

  private detailsCard(d: StaffDetail): HTMLElement {
    const name = h("input", { id: "ed-name", value: d.name, maxlength: "80" });
    const position = h("input", { id: "ed-position", value: d.position, maxlength: "120", disabled: d.permanent });
    const num = (id: string, v: number, step: string) => h("input", { id, type: "number", min: "0", step, value: String(v), inputmode: "decimal" });
    const daily = num("ed-daily", d.limits.daily_budget_usd, "0.1");
    const run = num("ed-run", d.limits.max_cost_per_run_usd, "0.05");
    const turns = num("ed-turns", d.limits.max_turns_per_run, "1");
    return h(
      "section",
      { class: "card" },
      h("h3", { class: "card-title" }, "Details and budget"),
      h(
        "div",
        { class: "form-grid" },
        h("div", { class: "field" }, h("label", { for: "ed-name" }, "Name"), name),
        h("div", { class: "field" }, h("label", { for: "ed-position" }, "Position"), position),
        h("div", { class: "field" }, h("label", { for: "ed-daily" }, "Daily budget (USD)"), daily),
        h("div", { class: "field" }, h("label", { for: "ed-run" }, "Most per task (USD)"), run),
        h("div", { class: "field" }, h("label", { for: "ed-turns" }, "Most steps per task"), turns),
      ),
      h("p", { class: "hint" }, `Spent in the last 24 hours: ${money(store.agents.get(d.id)?.spent_24h_usd ?? 0)}. A task stops when it reaches a limit.`),
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          {
            class: "btn primary",
            onclick: () =>
              void attempt(
                () =>
                  staffApi.patch(d.id, {
                    name: name.value,
                    ...(d.permanent ? {} : { position: position.value }),
                    limits: { daily_budget_usd: Number(daily.value), max_cost_per_run_usd: Number(run.value), max_turns_per_run: Number(turns.value) },
                  }),
                "Saved",
              ).then(() => this.load()),
          },
          "Save",
        ),
      ),
    );
  }

  private async setStatus(status: "on_leave" | "employed"): Promise<void> {
    const d = this.detail;
    if (!d) return;
    const r = await attempt(() => staffApi.status(d.id, status), status === "on_leave" ? `${d.name} is on leave` : `${d.name} is back at work`);
    if (r) await this.load();
  }

  private terminateSheet(): void {
    const d = this.detail;
    if (!d) return;
    const input = h("input", { id: "term-name", autocomplete: "off", placeholder: d.name });
    const err = h("p", { class: "form-error", role: "alert" });
    const go = h("button", { class: "btn danger", type: "submit" }, `Terminate ${d.name}`);
    const form = h(
      "form",
      { class: "stack" },
      h(
        "ul",
        { class: "plain-list" },
        h("li", {}, "Their open work goes back to the Officer to reassign."),
        h("li", {}, "Their plugin access and org board lines are removed."),
        h("li", {}, "This cannot be undone. Their record and history stay for reference."),
      ),
      h("div", { class: "field" }, h("label", { for: "term-name" }, `Type ${d.name} to confirm`), input),
      err,
      h("div", { class: "actions" }, go, h("button", { class: "btn quiet", type: "button", onclick: () => s.close() }, "Cancel")),
    );
    const s = sheet(`Terminate ${d.name}?`, form);
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      go.disabled = true;
      try {
        await staffApi.status(d.id, "terminated", input.value.trim());
        s.close();
        toast(`${d.name} was terminated`);
        await this.load();
      } catch (x) {
        err.textContent = x instanceof Error ? x.message : String(x);
        go.disabled = false;
      }
    });
    input.focus();
  }
}
