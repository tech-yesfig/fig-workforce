// Which office to draw: the 2D pixel office (the default) or the 3D diorama prototype.
// Set WORKFORCE_OFFICE_RENDERER=3d in the project's .env (read when Vite starts; see
// vite.config.ts). One device can try the other one without touching .env: open the office with
// ?office=3d or ?office=2d in the address (remembered on that device), or ?office=default to forget.

declare const __OFFICE_RENDERER__: string;

const KEY = "workforce.officeRenderer";

export type OfficeRenderer = "2d" | "3d";

export function officeRenderer(): OfficeRenderer {
  const asked = new URLSearchParams(location.search).get("office");
  if (asked === "2d" || asked === "3d") localStorage.setItem(KEY, asked);
  if (asked === "default") localStorage.removeItem(KEY);
  const chosen = localStorage.getItem(KEY) ?? (typeof __OFFICE_RENDERER__ === "string" ? __OFFICE_RENDERER__ : "");
  return chosen.trim().toLowerCase() === "3d" ? "3d" : "2d";
}
