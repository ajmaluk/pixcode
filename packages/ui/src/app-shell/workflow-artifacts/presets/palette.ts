/**
 * Preset chart sequence palette with **sub-encoding**.
 *
 * Color directly reuses the existing `--color-usage-chart-1..6` in the design system (DESIGN.md "Color Usage Rules":
 * Use semantic tokens, do not create disposable color values). This set of tokens is available in four sets of themes (light / dark / pixcode-light / pixcode-dark)
 * There are definitions in them, so the chart naturally follows the theme, and there is no need for any theme branches in the component.
 *
 * **Why does each sequence have a dotted line style**: These 6 color slots are not separable under color vision impairment (protan / deutan)
 * ——Feed them to the palette verification script of dataviz. The two pairs of purple ↔ blue and orange ↔ red are below the threshold of ΔE 8 under all-pairs.
 * The only legal way out for this situation given by the verification script is to "match secondary encoding": so here each sequence has a fixed color in addition to the color.
 * Linetypes, legends and direct labels are all present, and identity is never solely assumed by color (DESIGN.md "Use semantic status colors").
 * together with readable text, never by color alone"). The palette itself is a warehouse-level asset.
 */

/** Number of color slots = the maximum number of sequences that can be drawn in a picture; the excess y fields will not be drawn (it would be better to draw less than to recycle colors). */
export const ARTIFACT_CHART_MAX_SERIES = 6;

/** The color of the index sequence (CSS variable reference, theme switching takes effect immediately). */
export function artifactSeriesColorVar(index: number): string {
  return `var(--color-usage-chart-${(index % ARTIFACT_CHART_MAX_SERIES) + 1})`;
}

const SERIES_DASH: readonly (string | undefined)[] = [
  undefined,
  "6 3",
  "2 3",
  "9 3 2 3",
  "1 3",
  "12 4",
];

/** The line style of the index sequence; the first one is a solid line. */
export function artifactSeriesDash(index: number): string | undefined {
  return SERIES_DASH[index % SERIES_DASH.length];
}

const SERIES_SYMBOL = ["circle", "cross", "diamond", "square", "triangle", "star"] as const;

/** The point shape of a scatter plot; similar to the line shape, is the second identity clue besides color. */
export function artifactSeriesSymbol(index: number): (typeof SERIES_SYMBOL)[number] {
  return SERIES_SYMBOL[index % SERIES_SYMBOL.length]!;
}
