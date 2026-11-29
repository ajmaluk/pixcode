import { z } from "zod";

export const browserElementRectSchema = z
  .object({
    x: z.number(),
    y: z.number(),
    width: z.number(),
    height: z.number(),
  })
  .strict();
export type BrowserElementRect = z.infer<typeof browserElementRectSchema>;

/**
 * Snapshot entry for a single interactive element, providing role, name, and ref for targeting without dumping the full-page DOM.
 * ref is a stable DOM-order reference (e1, e2, ...) used by subsequent actions.
 */
export const browserSnapshotElementSchema = z
  .object({
    ref: z.string().min(1),
    tag: z.string(),
    role: z.string().optional(),
    /** accessibleName */
    name: z.string().optional(),
    text: z.string().optional(),
    value: z.string().optional(),
    disabled: z.boolean().optional(),
    checked: z.boolean().optional(),
    selector: z.string(),
    xpath: z.string(),
    rect: browserElementRectSchema,
    inViewport: z.boolean(),
    /** Parent interactive element ref (hierarchy hint; omitted for top-level / no interactive parent). */
    parentRef: z.string().optional(),
    /** Source frame path of the element (annotated on same-origin iframe traversal, e.g. "0>2"; omitted for main document). */
    framePath: z.string().optional(),
    /** Bounded stable attributes for building locators from DOM facts; excludes noisy fields like class/style/src. */
    attributes: z.record(z.string(), z.string()).optional(),
  })
  .strict();
export type BrowserSnapshotElement = z.infer<typeof browserSnapshotElementSchema>;

/**
 * Visible semantic DOM node. Only responsible for "understanding the page"; actionable handles remain separately maintained in elements/ref
 * so body text nodes do not exhaust the action ref budget. ref is present only when this semantic node also belongs to elements.
 */
export const browserSnapshotDomNodeSchema = z
  .object({
    tag: z.string(),
    depth: z.number().int().nonnegative(),
    inViewport: z.boolean(),
    ref: z.string().min(1).optional(),
    role: z.string().optional(),
    name: z.string().optional(),
    text: z.string().optional(),
    attributes: z.record(z.string(), z.string()).optional(),
  })
  .strict();
export type BrowserSnapshotDomNode = z.infer<typeof browserSnapshotDomNodeSchema>;

export const browserSnapshotSchema = z
  .object({
    url: z.string(),
    title: z.string(),
    /**
     * Bounded visible semantic DOM; optional for protocol compatibility with older backends/results.
     * Must be defined before elements: Zod reconstructs objects in schema order, so if a large page tool result is truncated,
     * the model sees page semantics first rather than action details like selector/xpath/rect.
     */
    dom: z.array(browserSnapshotDomNodeSchema).optional(),
    /** True when semantic DOM nodes exceed the internal budget. */
    domTruncated: z.boolean().optional(),
    elements: z.array(browserSnapshotElementSchema),
    /** Truncated when element count exceeds maxElements. */
    truncated: z.boolean(),
  })
  .strict();
export type BrowserSnapshot = z.infer<typeof browserSnapshotSchema>;
