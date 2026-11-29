import type { WorkflowCausalityGraphData } from "./types.js";

/**
 * The only rendering point of this matter is that "names are only formed at runtime".
 *
 * The analyzer gives shapes instead of names: `` agent(`researcher${i + 1}`) `` cannot be reduced to 8 specific names (then it requires
 * `map` is expanded, and `×N` exists precisely to refuse expansion), and all that can be obtained is the literals at both ends of the template. projection therefore
 * Only two affixes are moved, and the ellipsis is added here - the same reason as anonymous copywriting (see lane-name.ts header):
 * Projection is a pure function that is memoized. Copywriting and glyphs should be formed during rendering, and only data is stored in the projection.
 *
 * The ellipsis (rather than `*` or `${…}`) is deliberate: it still reads like a name and does not introduce new visual vocabulary.
 */
const ELLIPSIS = "…";

/** The name shape of a lane/card; the shape is taken from the agreement and is not a separate set here. */
export type NamePattern = NonNullable<WorkflowCausalityGraphData["lanes"][number]["namePattern"]>;

/**
 * `{head: "researcher"}` → `researcher…`, `{tail: "-worker"}` → `…-worker`, and with both ends → `a…b`.
 *
 * Return undefined when both affixes are absent instead of a single `…`: the parser will not emit this pattern, but the contract
 * Above `{}` can pass `.strict()`, but if you don't take care of it here, it will leave a meaningless ellipsis on the screen.
 */
export function formatNamePattern(pattern: NamePattern | undefined): string | undefined {
  if (pattern === undefined) return undefined;
  const head = pattern.head ?? "";
  const tail = pattern.tail ?? "";
  if (head === "" && tail === "") return undefined;
  return `${head}${ELLIPSIS}${tail}`;
}
