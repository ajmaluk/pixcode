// Data shapes shared between the design runtime and the host (docs/browser-use/2026-11-03-browser-design-mode-spec.md).
// Page-side scripts, host hooks, and prompt assembly depend only on these types; no host or React dependencies.

/** Runtime version: reused if the same version is already installed in the page; disposed and reinstalled otherwise. */
export const DESIGN_RUNTIME_VERSION = "22";

/**
 * Host limits when parsing page data: a page can spoof anything, so overly long strings are truncated
 * and overly long arrays drop extra items; ultimately this only becomes visible, deletable user context.
 */
export const DESIGN_PAGE_LIMITS = {
  /** Element text, nearby text, HTML excerpt */
  longText: 6_000,
  url: 2_048,
  /** Selector, XPath, title, accessible name, attribute value, CSS variable value */
  shortText: 500,
  /** Tag name, role, style value, CSS variable name, variant name, attribute name */
  token: 120,
  attributes: 24,
  cssVariables: 24,
  variants: 24,
  /** Multi-selection count, source path depth */
  selection: 32,
  sourceDepth: 64,
  slideCount: 500,
  eventsPerMessage: 32,
} as const;

export interface PageElementRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PageElementStyleSummary {
  color?: string;
  backgroundColor?: string;
  fontFamily?: string;
  fontSize?: string;
  fontWeight?: string;
  display?: string;
}

/** Readable snapshot of a page element; shared by element selection and design mode (rect is in viewport CSS px). */
export interface PageElementSnapshot {
  pageUrl: string;
  pageTitle: string;
  tagName: string;
  role?: string;
  accessibleName?: string;
  selector?: string;
  xpath?: string;
  text?: string;
  nearbyText?: string;
  htmlExcerpt?: string;
  attributes?: Record<string, string>;
  rect?: PageElementRect;
  style?: PageElementStyleSummary;
  capturedAt: number;
}

/**
 * Editable current values (computed style) for the selected element, limited to properties designers commonly tweak.
 * text is null when the element has child elements, so text editing is not offered.
 */
export interface DesignEditableValues {
  text: string | null;
  color: string;
  /** Element's own background; "transparent" if transparent */
  background: string;
  /** First opaque background found walking up the tree; null if all transparent (contrast assumes white) */
  backgroundColor: string | null;
  fontSize: string;
  fontWeight: string;
  textAlign: string;
  borderRadius: string;
  /** Full 4-side shorthand "top right bottom left" */
  padding: string;
  /** computed opacity, 0–1 */
  opacity: string;
}

export type DesignEditableProperty = Exclude<keyof DesignEditableValues, "backgroundColor">;

/** Selected element category in designer terms, determining which toolbar controls are shown */
export type DesignElementKind = "button" | "heading" | "text" | "link" | "image" | "container";

/** One step down from `<html>`: element index among parent's element children (excluding runtime's own nodes), tag, and parent's total element children */
export interface DesignSourceStep {
  tag: string;
  index: number;
  siblings: number;
}

/** Used when writing back to source: a match requires every path level plus the final id / class to match (sourceEdit) */
export interface DesignSourcePath {
  steps: DesignSourceStep[];
  id: string | null;
  className: string | null;
}

export interface DesignSelectedElement {
  element: PageElementSnapshot;
  editable: DesignEditableValues;
  kind: DesignElementKind;
  source: DesignSourcePath;
  /** Width and height (CSS px, rounded), displayed read-only in the property panel */
  size: { width: number; height: number };
  /** Element's style attribute when read; used by the host to revert page preview if write-back fails */
  styleAttribute: string | null;
}

export type DesignInteractionMode = "off" | "select";

export interface DesignCssVariable {
  name: string;
  value: string;
}

/** Page signals used to decide whether design tools appear automatically (readable without installing the runtime) */
export interface DesignPageSignals {
  /** `<html data-pixcode-design>` marker */
  isDesignDocument: boolean;
  cssVariableNames: string[];
  variants: string[];
  slideCount: number;
}

export interface DesignPageInfo {
  pageUrl: string;
  pageTitle: string;
  /** `<html data-pixcode-design>` marker */
  isDesignDocument: boolean;
  variants: string[];
  activeVariant: string | null;
  slideCount: number;
  currentSlide: number;
  cssVariables: DesignCssVariable[];
  /** Stage-style page: only a few artboards sit on the page background, so design mode makes that backdrop transparent in preview (host removes outer viewport frame and white background accordingly) */
  stageBackdrop: boolean;
}

export type DesignRuntimeEvent =
  /** Selection set changed (click replace, Shift+click toggle, select parent, restore by selector after reload); the last item is the primary selection */
  | { type: "selection-changed"; selections: DesignSelectedElement[] }
  | { type: "slide-changed"; index: number; count: number }
  /** Esc pressed in page to exit selection mode. Pages can spoof these messages, so no event here can trigger write-back (!3450 CR-01) */
  | { type: "mode-changed"; mode: DesignInteractionMode }
  /** Stage-style page detection changed after resize (only affects host outer frame and backdrop color) */
  | { type: "stage-changed"; stageBackdrop: boolean };

export type DesignRuntimeCommand =
  | { type: "set-mode"; mode: DesignInteractionMode }
  /** Set selection by selectors (restore after reload, clear from host); missing elements are skipped, result matches selection-changed */
  | { type: "set-selection"; selectors: string[] }
  /** Directly set element's style attribute (used for preview and undo); null removes the attribute. Result indicates whether found */
  | { type: "set-element-style"; selector: string; style: string | null }
  /** Preview when editing values in panel: sets properties on element's current style. Result indicates whether found */
  | { type: "set-element-properties"; selector: string; styles: Record<string, string> }
  /** Preview / undo / redo when editing text in panel (textContent, 1:1 with source text) */
  | { type: "set-element-text"; selector: string; text: string }
  /** Select parent of current primary selection (up to body) */
  | { type: "select-parent" }
  /** Full replacement: previously set variables not in the map are removed; passing an empty map restores originals */
  | { type: "set-css-variables"; values: Record<string, string> }
  /** null means show all variants */
  | { type: "set-variant"; variant: string | null }
  | { type: "go-to-slide"; index: number }
  /** Hide all overlays and scroll element into view; returns current element rect, or null if not found */
  | { type: "locate-for-capture"; selector: string }
  | { type: "end-capture" }
  | { type: "read-info" }
  /** Random token for the current document: unique per document load (reload, back/forward navigation to same URL), used to check if the page changed during async ops */
  | { type: "read-document-token" }
  | { type: "dispose" };

export type DesignRuntimeReply<T = unknown> =
  | { ok: true; result: T }
  | { ok: false; reason: "missing" | "invalid" };

/** Panel control derived from CSS variables (number or color) */
export type DesignTweakControl =
  | {
      id: string;
      label: string;
      type: "number";
      value: number;
      step: number;
      unit?: string;
    }
  | { id: string; label: string; type: "color"; value: string };
