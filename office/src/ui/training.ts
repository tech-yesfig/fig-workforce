// Training: teach an agent by chat, voice, written text and files, in any order. The agent then writes
// new instructions; nothing changes until the admin confirms the summary.

import { staffApi } from "../api";
import type { StaffDetail, TrainingInput, TrainingSession } from "../types";
import { ago, attempt, h, toast } from "./dom";
import { icon } from "./icons";
import { markdown, sheet } from "./md";
import { views } from "./app";
import { triggerText } from "./staff";

type Mode = "chat" | "voice" | "text" | "files";
const MAX_FILES = 30;

function size(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export class TrainingPanel {
  private session: TrainingSession | null = null;
  private loading = false;
  private mode: Mode = "chat";
  private drafts = { chat: "", text: "" };
  private busy = "";
  /** A chat line shown at once while the server saves it and the agent answers. */
  private sending: string | null = null;
  private poll: number | undefined;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private recorded: Blob | null = null;
  private recStart = 0;
  private recTimer: number | undefined;
  private uploads: { name: string; state: string }[] = [];

  constructor(private agent: StaffDetail, private close: () => void) {}

  stop(): void {
    window.clearInterval(this.poll);
    window.clearInterval(this.recTimer);
    this.recorder?.stream.getTracks().forEach((t) => t.stop());
    this.recorder = null;
  }

  private rerender(): void {
    views().render();
  }

  private async load(): Promise<void> {
    const s = this.session ? await attempt(() => staffApi.training(this.session!.id)) : await attempt(() => staffApi.startTraining(this.agent.id));
    if (s) this.session = s;
    this.watch();
    this.rerender();
  }

  /** While the agent writes, look again every few seconds. */
  private watch(): void {
    window.clearInterval(this.poll);
    if (this.session?.status === "synthesizing") this.poll = window.setInterval(() => void this.load(), 2500);
  }

  render(root: HTMLElement): void {
    if (!this.session && !this.loading) {
      this.loading = true;
      void this.load().finally(() => (this.loading = false));
    }
    const a = this.agent;
    root.append(
      h("button", { class: "btn ghost back", onclick: () => this.close() }, icon("back", 16), `Back to ${a.name}`),
      h(
        "div",
        { class: "page-head" },
        h("div", {}, h("h1", {}, `Train ${a.name}`), h("p", { class: "page-sub" }, "Teach by chat, voice, writing or files, in any order. Then update the instructions and confirm the summary.")),
      ),
    );
    const t = this.session;
    if (!t) return void root.append(h("p", { class: "empty" }, "Opening a training…"));
    const inputs = t.inputs ?? [];
    const editable = t.status === "open" || t.status === "proposed";

    const grid = h("div", { class: "train-grid" });
    root.append(grid);
    const left = h("div", { class: "stack-lg" });
    const right = h("div", { class: "stack-lg" });
    grid.append(left, right);

    // timeline
    const tl = h("section", { class: "card timeline" }, h("h3", { class: "card-title" }, "This training", h("span", { class: "count" }, `${inputs.filter((i) => i.kind !== "chat_agent").length} item(s)`)));
    if (!inputs.length) tl.append(h("p", { class: "hint" }, `Start anywhere: tell ${a.name} what to do differently, paste a procedure, record a voice note, or attach documents.`));
    for (const i of inputs) tl.append(this.item(i, editable));
    if (this.sending)
      tl.append(
        h("div", { class: "bubble me sending" }, h("div", { class: "bubble-meta" }, "You · sending"), h("p", { class: "prose" }, this.sending)),
        h("div", { class: "bubble them typing", role: "status" }, h("div", { class: "bubble-meta" }, a.name), h("span", { class: "dots", "aria-label": `${a.name} is answering` }, h("i", {}), h("i", {}), h("i", {}))),
      );
    left.append(tl);
    if (editable) left.append(this.composer(inputs));

    // proposal
    right.append(this.proposalCard(t, inputs));
  }

  private item(i: TrainingInput, editable: boolean): HTMLElement {
    const remove =
      editable && i.kind !== "chat_agent"
        ? h("button", { class: "btn ghost icon-only", "aria-label": "Remove", title: "Remove", onclick: () => void attempt(() => staffApi.removeInput(this.session!.id, i.id)).then(() => this.load()) }, icon("trash", 15))
        : null;
    if (i.kind === "chat_admin" || i.kind === "chat_agent") {
      const mine = i.kind === "chat_admin";
      return h("div", { class: `bubble ${mine ? "me" : "them"}` }, h("div", { class: "bubble-meta" }, mine ? "You" : this.agent.name, " · ", ago(i.created_at), remove), markdown(i.text, "md"));
    }
    const label = i.kind === "voice" ? "Voice message" : i.kind === "text" ? "Written" : i.filename;
    const tone = i.status === "ok" ? "" : i.status === "error" ? "tone-brick" : "tone-honey";
    return h(
      "div",
      { class: `t-item k-${i.kind}` },
      h(
        "div",
        { class: "t-head" },
        icon(i.kind === "file" ? "report" : i.kind === "voice" ? "chat" : "copy", 16),
        h("strong", {}, label),
        i.bytes ? h("span", { class: "meta" }, size(i.bytes)) : null,
        i.status !== "ok" ? h("span", { class: `pill ${tone}` }, i.status === "stored" ? "kept, not read" : i.status) : null,
        h("span", { class: "meta grow" }, ago(i.created_at)),
        remove,
      ),
      i.note ? h("p", { class: "hint" }, i.note) : null,
      i.text ? h("p", { class: "prose t-text" }, i.text.length > 900 ? `${i.text.slice(0, 900)}…` : i.text) : null,
      i.text && i.chars > 900 ? h("button", { class: "btn ghost", onclick: () => sheet(label, h("p", { class: "prose" }, i.text), { wide: true }) }, `Read all ${i.chars.toLocaleString()} characters`) : null,
    );
  }

  private composer(inputs: TrainingInput[]): HTMLElement {
    const card = h("section", { class: "card composer-card" });
    const seg = h("div", { class: "segmented", role: "tablist", "aria-label": "How to teach" });
    for (const [m, label] of [["chat", "Chat"], ["voice", "Voice"], ["text", "Text"], ["files", "Files"]] as const)
      seg.append(h("button", { class: this.mode === m ? "on" : "", role: "tab", "aria-selected": String(this.mode === m), onclick: () => ((this.mode = m), this.rerender()) }, label));
    card.append(h("div", { class: "composer-top" }, h("h3", { class: "card-title" }, "Teach"), seg));
    const sid = this.session!.id;

    if (this.mode === "chat") {
      const ta = h("textarea", { id: "train-chat", rows: "3", placeholder: `Talk to ${this.agent.name}: what should they do, check, avoid or produce?` });
      ta.value = this.drafts.chat;
      ta.addEventListener("input", () => (this.drafts.chat = ta.value));
      const send = async () => {
        const text = ta.value.trim();
        if (!text || this.busy) return;
        this.busy = "chat";
        this.sending = text;
        this.drafts.chat = "";
        this.rerender();
        const r = await attempt(() => staffApi.trainChat(sid, text));
        this.busy = "";
        if (!r) this.drafts.chat = text; // give the words back to try again
        await this.load();
        this.sending = null;
        this.rerender();
        (document.getElementById("train-chat") as HTMLTextAreaElement | null)?.focus();
      };
      ta.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void send();
      });
      card.append(
        ta,
        h("div", { class: "composer-foot" }, h("p", { class: "hint" }, `${this.agent.name} answers to check they understood. ⌘/Ctrl + Enter sends.`), h("button", { class: "btn primary", disabled: this.busy === "chat", onclick: () => void send() }, this.busy === "chat" ? "Waiting for the answer…" : "Send")),
      );
    } else if (this.mode === "text") {
      const ta = h("textarea", { id: "train-text", rows: "10", placeholder: "Paste or write anything: procedures, checklists, examples of good output, rules, where things come from and where they go." });
      ta.value = this.drafts.text;
      ta.addEventListener("input", () => (this.drafts.text = ta.value));
      card.append(
        ta,
        h(
          "div",
          { class: "composer-foot" },
          h("p", { class: "hint" }, "Long text is fine."),
          h("button", {
            class: "btn primary",
            onclick: () => {
              const text = ta.value.trim();
              if (!text) return;
              void attempt(() => staffApi.trainText(sid, text), "Added").then((r) => {
                if (r) this.drafts.text = "";
                return this.load();
              });
            },
          }, "Add to training"),
        ),
      );
    } else if (this.mode === "voice") {
      card.append(this.voice(sid));
    } else {
      const used = inputs.filter((i) => i.kind === "file").length;
      const pick = h("input", { type: "file", multiple: true, id: "train-files", class: "visually-hidden" });
      const drop = h(
        "label",
        { class: "dropzone", for: "train-files" },
        icon("plus", 20),
        h("strong", {}, "Choose files or drop them here"),
        h("span", { class: "hint" }, `${used} of ${MAX_FILES} used. Any size. Text, Markdown, CSV, JSON, HTML, Word, Excel and PowerPoint are read; audio is transcribed; PDFs need a server add-on; images are kept.`),
      );
      const take = (files: FileList | File[]) => void this.upload([...files].slice(0, MAX_FILES - used));
      pick.addEventListener("change", () => pick.files && take(pick.files));
      drop.addEventListener("dragover", (e) => (e.preventDefault(), drop.classList.add("over")));
      drop.addEventListener("dragleave", () => drop.classList.remove("over"));
      drop.addEventListener("drop", (e) => {
        e.preventDefault();
        drop.classList.remove("over");
        if (e.dataTransfer?.files.length) take(e.dataTransfer.files);
      });
      card.append(pick, drop);
      if (this.uploads.length) card.append(h("ul", { class: "plain-list uploads" }, ...this.uploads.map((u) => h("li", {}, `${u.name}: ${u.state}`))));
    }
    return card;
  }

  private async upload(files: File[]): Promise<void> {
    if (!files.length) return toast(`A training takes at most ${MAX_FILES} files`, "error");
    this.uploads = files.map((f) => ({ name: f.name, state: "waiting" }));
    for (const [n, f] of files.entries()) {
      this.uploads[n].state = "uploading";
      this.rerender();
      const r = await attempt(() => staffApi.trainFile(this.session!.id, f));
      this.uploads[n].state = r ? (r.status === "ok" ? "read" : r.status === "stored" ? "kept" : r.note || r.status) : "failed";
    }
    this.uploads = [];
    await this.load();
  }

  private voice(sid: number): HTMLElement {
    const box = h("div", { class: "voice" });
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      box.append(h("p", { class: "hint" }, "This browser cannot record audio. Attach a recording under Files instead."));
      return box;
    }
    if (this.recorder) {
      const secs = Math.floor((Date.now() - this.recStart) / 1000);
      box.append(
        h("div", { class: "rec" }, h("span", { class: "rec-dot", "aria-hidden": "true" }), h("strong", {}, "Recording"), h("span", { class: "num", id: "rec-time" }, `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`)),
        h("button", { class: "btn primary", onclick: () => this.recorder?.stop() }, "Stop"),
      );
      return box;
    }
    if (this.recorded) {
      const url = URL.createObjectURL(this.recorded);
      box.append(
        h("audio", { controls: true, src: url }),
        h(
          "div",
          { class: "actions" },
          h("button", {
            class: "btn primary",
            disabled: this.busy === "voice",
            onclick: async () => {
              this.busy = "voice";
              this.rerender();
              const r = await attempt(() => staffApi.trainVoice(sid, this.recorded!));
              this.busy = "";
              if (r) this.recorded = null;
              if (r && r.status !== "ok") toast(r.note || "The voice message was kept but not transcribed", "error");
              await this.load();
            },
          }, this.busy === "voice" ? "Sending and transcribing…" : "Add voice message"),
          h("button", { class: "btn quiet", onclick: () => ((this.recorded = null), this.rerender()) }, "Record again"),
        ),
      );
      return box;
    }
    box.append(
      h("p", { class: "hint" }, `Explain it out loud. The recording is transcribed and added to the training.`),
      h("button", {
        class: "btn primary",
        onclick: async () => {
          try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            const rec = new MediaRecorder(stream);
            this.chunks = [];
            rec.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
            rec.onstop = () => {
              stream.getTracks().forEach((t) => t.stop());
              window.clearInterval(this.recTimer);
              this.recorded = new Blob(this.chunks, { type: rec.mimeType || "audio/webm" });
              this.recorder = null;
              this.rerender();
            };
            rec.start();
            this.recorder = rec;
            this.recStart = Date.now();
            this.recTimer = window.setInterval(() => {
              const el = document.getElementById("rec-time");
              const secs = Math.floor((Date.now() - this.recStart) / 1000);
              if (el) el.textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
            }, 500);
            this.rerender();
          } catch {
            toast("The microphone is not available. Allow it in the browser, or attach a recording under Files.", "error");
          }
        },
      }, icon("chat", 16), "Start recording"),
    );
    return box;
  }

  private proposalCard(t: TrainingSession, inputs: TrainingInput[]): HTMLElement {
    const card = h("section", { class: "card proposal" }, h("h3", { class: "card-title" }, "New instructions"));
    const material = inputs.some((i) => i.kind !== "chat_agent" && i.text.trim());
    const update = h(
      "button",
      { class: "btn primary", disabled: !material || t.status === "synthesizing", onclick: () => void attempt(() => staffApi.synthesize(t.id)).then((s) => s && ((this.session = { ...s }), this.watch(), this.rerender())) },
      t.status === "proposed" ? "Write them again" : "Update instructions",
    );
    if (t.status === "synthesizing") {
      card.append(h("p", { class: "writing" }, `${this.agent.name} is writing new instructions from this training…`));
      return card;
    }
    if (t.error) card.append(h("p", { class: "error-text" }, `That did not work: ${t.error}`));
    const p = t.proposal ?? {};
    if (t.status !== "proposed" || !p.instructions) {
      card.append(
        h("p", { class: "hint" }, p.stale ? "You added more after the last proposal. Update the instructions again to include it." : `When you have taught enough, ${this.agent.name} turns everything into specific instructions: inputs and where they come from, the steps, outputs and their format, and when to start by themselves.`),
        h("div", { class: "actions" }, update),
      );
      return card;
    }
    card.append(
      h("p", { class: "hint" }, "Read the summary. Nothing changes until you confirm it."),
      h("h4", {}, "What changes"),
      markdown(p.summary ?? "", "md summary"),
      h("h4", {}, "Starts by itself when"),
      p.triggers?.length ? h("ul", { class: "plain-list" }, ...p.triggers.map((x) => h("li", {}, triggerText(x)))) : h("p", { class: "hint" }, "Only when given work."),
    );
    if (p.questions?.length)
      card.append(h("h4", {}, "Still unclear"), h("ul", { class: "plain-list" }, ...p.questions.map((q) => h("li", {}, q))), h("p", { class: "hint" }, "Answer in Chat or Text and write them again, or confirm as is."));
    if (p.notes?.length) card.append(h("div", { class: "notice honey" }, ...p.notes.map((n) => h("p", {}, n))));
    card.append(
      h("button", { class: "btn ghost", onclick: () => sheet(`${this.agent.name}: proposed instructions`, markdown(p.instructions ?? ""), { wide: true }) }, icon("eye", 16), "Read the full instructions"),
      h(
        "div",
        { class: "actions" },
        h("button", {
          class: "btn good",
          onclick: () =>
            void attempt(() => staffApi.confirm(t.id), `${this.agent.name}'s instructions are updated`).then((v) => {
              if (v) this.close();
            }),
        }, icon("check", 16), "Confirm and apply"),
        update,
        h("button", { class: "btn quiet", onclick: () => void attempt(() => staffApi.discard(t.id), "Training discarded").then((r) => r && this.close()) }, "Discard training"),
      ),
    );
    return card;
  }
}
