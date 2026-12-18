// One authored icon set: 24px grid, 1.75 stroke, round caps. Built with createElementNS (no innerHTML).

const PATHS: Record<string, string[]> = {
  inbox: ["M4 13l2.5-7h11L20 13", "M4 13v5h16v-5", "M4 13h4.5l1.2 2.5h4.6l1.2-2.5H20"],
  team: ["M9 11a3.2 3.2 0 1 0 0-6.4A3.2 3.2 0 0 0 9 11z", "M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5", "M16 5.2a3 3 0 0 1 0 5.6", "M17.5 14.3c1.7.6 2.7 2.2 3 4.7"],
  approve: ["M12 3l7 3v5.5c0 4.2-3 7.6-7 9.5-4-1.9-7-5.3-7-9.5V6z", "M8.8 12.2l2.2 2.2 4.4-4.6"],
  report: ["M7 3h7l4 4v14H7z", "M14 3v4h4", "M10 12h5", "M10 15.5h5", "M10 8.5h2"],
  pulse: ["M3 12h4l2.2-5.5L13 18l2.4-6H21"],
  plus: ["M12 5v14", "M5 12h14"],
  send: ["M4.5 12L20 4.5 15.5 20l-3.2-6.3z", "M12.3 13.7L20 4.5"],
  back: ["M15 5l-7 7 7 7"],
  expand: ["M14 4h6v6", "M20 4l-7 7", "M10 20H4v-6", "M4 20l7-7"],
  search: ["M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13z", "M15.5 15.5L20 20"],
  bell: ["M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z", "M10 20.5a2 2 0 0 0 4 0"],
  check: ["M5 12.5l4.5 4.5L19 7.5"],
  x: ["M6 6l12 12", "M18 6L6 18"],
  route: ["M5 6h8a3 3 0 0 1 0 6H11a3 3 0 0 0 0 6h8", "M16.5 15.5L19 18l-2.5 2.5"],
  pause: ["M9 6v12", "M15 6v12"],
  play: ["M8 5.5v13l10-6.5z"],
  chat: ["M5 5h14v10H10l-4 3.5V15H5z"],
  alert: ["M12 4l9 16H3z", "M12 10v4.5", "M12 17.3v.2"],
  clock: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M12 7.5V12l3 2"],
  map: ["M9 4.5L3.5 6.5v13L9 17.5l6 2 5.5-2v-13L15 6.5z", "M9 4.5v13", "M15 6.5v13"],
  fit: ["M4 9V4h5", "M20 9V4h-5", "M4 15v5h5", "M20 15v5h-5"],
  signal: ["M12 13.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z", "M8.3 15.7a5.2 5.2 0 0 1 0-7.4", "M15.7 8.3a5.2 5.2 0 0 1 0 7.4", "M5.5 18.5a9.2 9.2 0 0 1 0-13", "M18.5 5.5a9.2 9.2 0 0 1 0 13"],
  plug: ["M9 3v5", "M15 3v5", "M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0z", "M12 17v4"],
  gear: ["M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z", "M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"],
  user: ["M12 11.5a3.6 3.6 0 1 0 0-7.2 3.6 3.6 0 0 0 0 7.2z", "M5 20c.7-3.6 3.5-5.6 7-5.6s6.3 2 7 5.6"],
  key: ["M8.5 15.5a4 4 0 1 1 3.6-5.7", "M11.5 12.5L20 4", "M16.5 7.5l2.5 2.5", "M14 10l2 2"],
  mail: ["M4 6h16v12H4z", "M4.5 6.5l7.5 6.2 7.5-6.2"],
  copy: ["M9 9h10v11H9z", "M15 9V4H5v11h4"],
  trash: ["M5 7h14", "M9.5 7V4.5h5V7", "M7 7l.8 13h8.4L17 7", "M10.5 10.5v6", "M13.5 10.5v6"],
  out: ["M10 4H5v16h5", "M14 8l4 4-4 4", "M18 12H9.5"],
  eye: ["M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z", "M12 14.6a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2z"],
  mute: ["M5 9.5h3.2L13 5.5v13l-4.8-4H5z", "M16.5 9.5l4 5", "M20.5 9.5l-4 5"],
  game: ["M7.5 8h9a4.5 4.5 0 0 1 4.3 5.8l-.9 3a2 2 0 0 1-3.4.8L14.7 15H9.3l-1.8 2.6a2 2 0 0 1-3.4-.8l-.9-3A4.5 4.5 0 0 1 7.5 8z", "M8 10.5v3", "M6.5 12h3", "M15.8 11.2v.1", "M17.6 13v.1"],
  question: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M9.6 9.3a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .9-1 1.6v.4", "M12 16.6v.2"],
};

export type IconName = keyof typeof PATHS;

export function icon(name: IconName, size = 18, label?: string): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.75");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("class", "icon");
  if (label) {
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", label);
  } else svg.setAttribute("aria-hidden", "true");
  for (const d of PATHS[name]) {
    const p = document.createElementNS(ns, "path");
    p.setAttribute("d", d);
    svg.append(p);
  }
  return svg;
}

/** The YesFig mark: a fig with a leaf, drawn on a pixel grid. */
export function figMark(size = 28): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("shape-rendering", "crispEdges");
  svg.setAttribute("aria-hidden", "true");
  const px: [string, number, number, number, number][] = [
    ["#5f8a3a", 8, 1, 3, 1], ["#5f8a3a", 9, 2, 3, 1], ["#7aa84b", 10, 1, 2, 1],
    ["#4a2240", 7, 2, 2, 1],
    ["#6d2e5b", 6, 3, 4, 1], ["#6d2e5b", 5, 4, 6, 1], ["#6d2e5b", 4, 5, 8, 6], ["#6d2e5b", 5, 11, 6, 1], ["#6d2e5b", 6, 12, 4, 1],
    ["#8e4479", 5, 5, 2, 4], ["#8e4479", 6, 4, 1, 1], ["#b0679a", 5, 6, 1, 2],
    ["#4a2240", 11, 7, 1, 4], ["#4a2240", 10, 11, 1, 1], ["#4a2240", 7, 13, 2, 1],
  ];
  for (const [fill, x, y, w, h] of px) {
    const r = document.createElementNS(ns, "rect");
    r.setAttribute("x", String(x));
    r.setAttribute("y", String(y));
    r.setAttribute("width", String(w));
    r.setAttribute("height", String(h));
    r.setAttribute("fill", fill);
    svg.append(r);
  }
  return svg;
}
