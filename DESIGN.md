---
name: YesFig Office
description: Warm paper and fig. A daylight studio around a pixel office, where people run an AI workforce at a glance.
colors:
  paper: "#f6f1e7"
  paper-2: "#efe7d8"
  card: "#fffcf6"
  field: "#ffffff"
  line: "#e0d5c2"
  line-2: "#cfc1a9"
  ink: "#2b2320"
  ink-2: "#5f544c"
  ink-3: "#74685e"
  fig: "#6d2e5b"
  fig-2: "#8e4479"
  fig-soft: "#f1e2ec"
  leaf: "#3f6f2e"
  leaf-soft: "#e3eedb"
  honey: "#8a5a12"
  honey-soft: "#fbecc9"
  brick: "#a8352f"
  brick-soft: "#f8dfdb"
  sky: "#285f91"
  sky-soft: "#dde9f4"
  walnut: "#2a2220"
  series-1: "#3a86c8"
  series-2: "#c98a1b"
  series-3: "#8e4479"
  series-4: "#4f8a3a"
typography:
  display:
    fontFamily: "Pixelify Sans, Figtree, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "0.01em"
  section:
    fontFamily: "Pixelify Sans, Figtree, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 600
    letterSpacing: "0.02em"
  body:
    fontFamily: "Figtree, system-ui, -apple-system, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
  small:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "13px"
  caption:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "12px"
  mono:
    fontFamily: "ui-monospace, Menlo, monospace"
    fontSize: "12px"
rounded:
  control: "8px"
  box: "10px"
  card: "14px"
  dialog: "16px"
  pill: "999px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "8": "32px"
components:
  button:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: "38px"
    padding: "0 14px"
  button-primary:
    backgroundColor: "{colors.fig}"
    textColor: "#ffffff"
    rounded: "{rounded.control}"
    height: "38px"
    padding: "0 14px"
  button-primary-hover:
    backgroundColor: "{colors.fig-2}"
  button-good:
    backgroundColor: "{colors.leaf}"
    textColor: "#ffffff"
    rounded: "{rounded.control}"
    height: "38px"
  button-danger:
    backgroundColor: "{colors.brick}"
    textColor: "#ffffff"
    rounded: "{rounded.control}"
    height: "38px"
  button-small:
    rounded: "{rounded.control}"
    height: "30px"
    padding: "0 10px"
  field:
    backgroundColor: "{colors.field}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: "38px"
    padding: "8px 11px"
  card:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.card}"
    padding: "18px 20px"
  dialog:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.dialog}"
    padding: "24px"
---

# Design System: YesFig Office

## Overview

An operations tool (Operate mode): people glance, decide and move on. The pixel office and the Pixelify display face carry the brand; everything around them is calm, warm paper with one fig accent. Precision and consistency outrank expression. Light only (`color-scheme: light`), used on desktops and iPads.

All values live as CSS custom properties in `office/src/style.css` (`:root`). Use the tokens; never a raw pixel or hex where a token exists.

## Colors

### Primary
- **Fig** (`--fig`) is the one accent: primary buttons, the active tab, focus rings, links. `--fig-2` is its hover.

### Neutral
- **Paper** (`--paper`, `--paper-2`) is the page; **Card** (`--card`) holds content; fields sit on pure white so they read as places to type.
- Text: `--ink` for content, `--ink-2` for secondary text and hints, `--ink-3` for meta and placeholders (5.4:1 on a field, the floor for any text).

### Status (reserved)
- Leaf = good, Honey = watch or waiting, Brick = bad or destructive, Sky = working or informational. Each has a `-soft` tint for chips and boxes. Status is always a word or icon too, never colour alone.

### Chart series
- `series-1..4` in that fixed order, validated for colour-blind separation on the card surface. Slot 2 is under 3:1 contrast, so every chart has a legend, hover values and a table view. A fifth series folds into "Other".

## Typography

Figtree for all interface text, Pixelify Sans only for page titles, section titles (`h3`) and the big dashboard numbers. The system monospace (`ui-monospace, Menlo`) only for code, tool input and one-time values to copy (`pre.code`, `.once-value`).

### Hierarchy
- Page title 28px Pixelify (23px under 560px wide).
- Section title 14px Pixelify, `--ink-2`.
- Body and controls 14px (`--text-md`).
- Small text, meta, table cells, chips 13px (`--text-sm`).
- Captions, counts, axis ticks 12px (`--text-xs`). Nothing smaller except keyboard hints and badges (11px).

## Layout

Spacing comes from the scale `--space-1..8` (4, 8, 12, 16, 20, 24, 32). Fields in a form stand 16px apart; a label sits 5px above its field; actions sit a further 8px below the last field. Pages are at most 1240px wide. Under 1180px (iPad landscape) the page nav shows icons only and the top bar keeps one line; under 980px the dashboard and detail grids stack; under 860px the side rail moves under the office.

## Elevation & Depth

Flat by default: cards carry a 1px line and a hair shadow. `--shadow` lifts things on hover (rows, staff cards). Filled buttons share `--shadow-filled` (1px offset, 2px blur); nothing glows. Dialogs, menus and pickers float with a soft, offset shadow.

## Shapes

Controls 8px (`--control-radius`), small boxes 10px (`--radius`), cards and panels 14px (`--radius-lg`), dialogs 16px, chips and pills fully round.

## Components

### Buttons
One class, `.btn`, 38px tall (`--control-h`), 14px semibold. Variants: default (card with a line), `.primary` (fig), `.good` (leaf, approve), `.danger` (brick, destructive confirm), `.danger-quiet` (brick text, fills when armed), `.ghost` and `.quiet` (secondary). `.small` is 30px (`--control-h-sm`) for buttons inside rows, cards and report blocks. `.icon-only` is a 38px square and always has an `aria-label`. In a form the primary action comes first, then Cancel.

### Inputs / Fields
Inputs, selects, the custom picker and the search field share one height (38px), radius (8px), white fill, `--line-2` border, `--ink-3` hover border and the fig focus ring (`--focus-ring`). Wrap each in `.field` with its `label` and optional `.hint`.

### Chips
`.pill` with a `tone-*` class for states in lists; `.rb-chip` with `lv-*` (good/watch/bad/unknown) or `pr-*` (priority) inside reports; `.fchip` for filter toggles, with `.on` for the chosen one and an `.fcount`.

### Cards / Containers
`.card` for page sections, `.row-btn` for clickable list rows, `dialog.sheet` (via `sheet()` in `ui/md.ts`) for every dialog: 24px padding, header, scrolling body, actions at the bottom.

### Report blocks
Reports are visual first (`ui/blocks.ts`, `api/src/workforce/reportfmt.py`): a status line, number tiles, decision cards with "Make it a request", "Open #n" or "Review approval", findings with priority filters, charts (bars, horizontal bars for named categories, lines, donuts, each with a table view) and tables with status chips, row actions and status filters. Long text folds under "Details"; long agent results show their first lines and fold the rest under "Show the full result".

## Do's and Don'ts

### Do:
- Use the tokens for every size, gap, radius and colour.
- Give each control hover, focus, disabled and pending states (`.pending` shows a spinner in place of the label).
- Put the decision first: a one-line outcome, then numbers, then the action.

### Don't:
- Don't add a glow, gradient text or a coloured bar down one side of a box.
- Don't size a button or field by hand; use `.small` or the control tokens.
- Don't reuse status colours for chart series, or chart colours for status.
- Don't show an agent's full essay by default; fold it.
