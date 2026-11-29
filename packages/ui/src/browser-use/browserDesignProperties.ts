import { parseCssColor, toHexColor, type DesignEditableProperty } from "@pixcode/design-runtime";

// The style items and page identity that can be changed in the properties panel. Pure function, state is in useBrowserDesignMode.

export type DesignStyleProperty = Exclude<DesignEditableProperty, "text">;

/** Panel item → CSS name written into the style attribute */
export const DESIGN_STYLE_CSS_NAMES: Record<DesignStyleProperty, string> = {
  color: "color",
  background: "background-color",
  fontSize: "font-size",
  fontWeight: "font-weight",
  textAlign: "text-align",
  borderRadius: "border-radius",
  padding: "padding",
  opacity: "opacity",
};

/** The key of the same page (ignoring the hash): whether the selection is restored after refreshing and whether the undo stack is invalidated will be calculated according to it. */
export function toDesignPageKey(url: string): string {
  return url.split("#")[0] ?? url;
}

/** Color is divided into hexadecimal (excluding alpha) and opacity percentage; cannot be parsed and is black 100% */
export function splitColor(value: string): { hex: string; alpha: number } {
  const rgba = /^rgba?\(([^)]+)\)$/iu.exec(value.trim());
  let alpha = 1;
  if (rgba?.[1]) {
    const parts = rgba[1].split(/[\s,/]+/u).filter(Boolean);
    const raw = parts[3];
    if (raw !== undefined) alpha = raw.endsWith("%") ? Number.parseFloat(raw) / 100 : Number(raw);
  } else {
    const hex8 = /^#([0-9a-f]{8})$/iu.exec(value.trim());
    if (hex8?.[1]) alpha = Number.parseInt(hex8[1].slice(6), 16) / 255;
  }
  if (value.trim() === "transparent") alpha = 0;
  const color = parseCssColor(value.trim() === "transparent" ? "#000000" : value);
  return {
    hex: toHexColor(color ?? { red: 0, green: 0, blue: 0 }),
    alpha: Math.round(Math.max(0, Math.min(1, Number.isFinite(alpha) ? alpha : 1)) * 100),
  };
}

/** hex + opacity → color written into style: 100% with #RRGGBB, otherwise rgba() */
export function joinColor(hex: string, alpha: number): string {
  if (alpha >= 100) return hex.toUpperCase();
  const color = parseCssColor(hex) ?? { red: 0, green: 0, blue: 0 };
  return `rgba(${color.red}, ${color.green}, ${color.blue}, ${Math.max(0, alpha) / 100})`;
}
