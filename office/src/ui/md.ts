// A safe markdown renderer for agent-written text (reports, results, comments, instructions, briefings),
// plus the shared modal sheet.

import { BLOCKS, renderBlock } from "./blocks";
import { h } from "./dom";

const SAFE_URL = /^(https?:\/\/|mailto:)/i;

function inline(text: string): (Node | string)[] {
  const out: (Node | string)[] = [];
  const re = /(\[([^\]]+)\]\(([^)\s]+)\)|\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|`[^`]+`|\*[^*\s][^*]*\*|(?<![\w])_[^_]+_(?![\w])|https?:\/\/[^\s)]+)/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index! > last) out.push(text.slice(last, m.index));
    const t = m[0];
    if (m[2] !== undefined) {
      const url = m[3];
      out.push(SAFE_URL.test(url) ? h("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, ...inline(m[2])) : `${m[2]} (${url})`);
    } else if (/^https?:/.test(t)) out.push(h("a", { href: t, target: "_blank", rel: "noopener noreferrer" }, t));
    else if (t.startsWith("**") || t.startsWith("__")) out.push(h("strong", {}, ...inline(t.slice(2, -2))));
    else if (t.startsWith("~~")) out.push(h("s", {}, t.slice(2, -2)));
    else if (t.startsWith("`")) out.push(h("code", {}, t.slice(1, -1)));
    else out.push(h("em", {}, t.slice(1, -1)));
    last = m.index! + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const cells = (row: string) => row.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());

/**
 * Markdown for agent-written text: headings, paragraphs, nested lists, task boxes, quotes, code blocks, tables,
 * rules, bold/italic/strike/code and links (http, https and mailto only, opened in a new tab). Built with
 * textContent, never innerHTML, so nothing an agent writes can run as markup.
 */
export function markdown(src: string, cls = "md"): HTMLElement {
  const root = h("div", { class: cls });
  const lines = (src || "").replace(/\r/g, "").split("\n");
  let para: string[] = [];
  let lists: { el: HTMLElement; indent: number; ordered: boolean }[] = [];
  const flush = () => {
    if (para.length) out.append(h("p", {}, ...inline(para.join(" "))));
    para = [];
  };
  const endLists = () => (lists = []);
  // Everything under a "Details" (or "Evidence", "Appendix") heading is folded away: the reader sees the
  // decision-ready part first and opens the rest only if needed.
  let out: HTMLElement = root;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(/\s+$/, "");
    const fence = /^\s*(```|~~~)\s*([\w+-]*)/.exec(line);
    if (fence) {
      flush();
      endLists();
      const body: string[] = [];
      while (++i < lines.length && !lines[i].trim().startsWith(fence[1])) body.push(lines[i]);
      const block = BLOCKS.has(fence[2]) ? renderBlock(fence[2], body.join("\n")) : null;
      out.append(block ?? h("pre", { class: "md-code" }, h("code", {}, body.join("\n"))));
      continue;
    }
    const head = /^(#{1,6})\s+(.*?)\s*#*$/.exec(line);
    if (head) {
      flush();
      endLists();
      if (head[1].length <= 2 && /^(details|evidence|appendix|full details|raw data)$/i.test(head[2].trim())) {
        const fold = h("details", { class: "md-fold" }, h("summary", {}, head[2].trim()));
        root.append(fold);
        out = fold;
        continue;
      }
      if (head[1].length <= 2 && out !== root) out = root; // a new top section ends the fold
      const tag = (["h3", "h4", "h5", "h6", "h6", "h6"] as const)[head[1].length - 1];
      out.append(h(tag, {}, ...inline(head[2])));
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      flush();
      endLists();
      out.append(h("hr", {}));
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      flush();
      endLists();
      const headRow = cells(line);
      i += 1;
      const rows: string[][] = [];
      while (i + 1 < lines.length && /^\s*\|.*\|\s*$/.test(lines[i + 1])) rows.push(cells(lines[++i]));
      out.append(
        h("div", { class: "md-table" },
          h("table", {},
            h("thead", {}, h("tr", {}, ...headRow.map((c) => h("th", {}, ...inline(c))))),
            h("tbody", {}, ...rows.map((r) => h("tr", {}, ...headRow.map((_, k) => h("td", {}, ...inline(r[k] ?? "")))))))),
      );
      continue;
    }
    const quote = /^\s*>\s?(.*)$/.exec(line);
    if (quote) {
      flush();
      endLists();
      const body = [quote[1]];
      while (i + 1 < lines.length && /^\s*>/.test(lines[i + 1])) body.push(lines[++i].replace(/^\s*>\s?/, ""));
      out.append(h("blockquote", {}, markdown(body.join("\n"), "md-quote")));
      continue;
    }
    const bullet = /^(\s*)([-*+•]|\d+[.)])\s+(.*)$/.exec(line);
    if (bullet) {
      flush();
      const indent = bullet[1].replace(/\t/g, "  ").length;
      const ordered = /\d/.test(bullet[2]);
      while (lists.length && lists[lists.length - 1].indent > indent) lists.pop();
      let top = lists[lists.length - 1];
      if (!top || top.indent < indent || top.ordered !== ordered) {
        const el = h(ordered ? "ol" : "ul", {});
        const parentLi = top && top.indent < indent ? top.el.lastElementChild : null;
        (parentLi ?? out).append(el);
        if (top && top.indent === indent) lists.pop();
        top = { el, indent, ordered };
        lists.push(top);
      }
      const task = /^\[([ xX])\]\s+(.*)$/.exec(bullet[3]);
      top.el.append(task
        ? h("li", { class: "task" }, h("span", { class: `box${task[1].trim() ? " done" : ""}`, "aria-label": task[1].trim() ? "done" : "to do" }), ...inline(task[2]))
        : h("li", {}, ...inline(bullet[3])));
      continue;
    }
    if (!line.trim()) {
      flush();
      endLists();
      continue;
    }
    if (lists.length && /^\s{2,}\S/.test(line)) {
      lists[lists.length - 1].el.lastElementChild?.append(" ", ...inline(line.trim())); // a wrapped list item
      continue;
    }
    endLists();
    para.push(line.trim());
  }
  flush();
  return root;
}

/**
 * Markdown for a long agent result, digest first: the opening lines show, the rest folds under
 * "Show the full result" so a person reads the outcome without scrolling through an essay.
 */
export function digest(src: string, cls = "md", keep = 2, longer = 480): HTMLElement {
  const root = markdown(src, cls);
  const kids = [...root.children];
  if ((root.textContent ?? "").length <= longer || kids.length <= keep || root.querySelector(":scope > .md-fold, :scope > .rb-summary")) return root;
  const fold = h("details", { class: "md-fold" }, h("summary", {}, "Show the full result"));
  fold.append(...kids.slice(keep));
  root.append(fold);
  return root;
}

/** A modal sheet. Returns the dialog; it removes itself when closed. */
export function sheet(title: string, body: Node, opts: { wide?: boolean; actions?: Node[] } = {}): HTMLDialogElement {
  const d = h("dialog", { class: `sheet${opts.wide ? " wide" : ""}`, "aria-label": title });
  d.append(
    h("div", { class: "sheet-head" }, h("h2", {}, title), h("button", { class: "btn ghost icon-only", "aria-label": "Close", onclick: () => d.close() }, "✕")),
    h("div", { class: "sheet-body" }, body),
    ...(opts.actions?.length ? [h("div", { class: "actions" }, ...opts.actions)] : []),
  );
  d.addEventListener("close", () => d.remove());
  document.body.append(d);
  d.showModal();
  return d;
}
