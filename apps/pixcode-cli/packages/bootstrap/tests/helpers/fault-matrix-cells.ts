/**
 * Fast/full version of the fault matrix (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Verification").
 *
 * By default, only fast files are run (at least one cell per line, default package and CI); `PIXCODE_FAULT_MATRIX=full` is expanded into a spec matrix table
 * All grids (`pnpm test:fault-matrix`). The two files share the same set of test files and the same table, but the list lengths are different.
 */

import type { WireFormat } from "./fake-provider-server.js";
import type { ScriptShape } from "./fault-matrix-scripts.js";

const FAULT_MATRIX_FULL: boolean = process.env.PIXCODE_FAULT_MATRIX === "full";

/** Coordinates of a grid: shape + wire format (default Anthropic, spec's main format). */
export interface CellCoordinate {
  shape: ScriptShape;
  apiFormat?: WireFormat;
}

/** The grid of fast gear + the grid of full gear; full gear = the union of the two. */
export function cells(quick: CellCoordinate[], fullOnly: CellCoordinate[] = []): CellCoordinate[] {
  return FAULT_MATRIX_FULL ? [...quick, ...fullOnly] : quick;
}

/** `it.each` is titled with: `W4/anthropic-messages`. */
export function cellName(cell: CellCoordinate): string {
  return `${cell.shape}/${cell.apiFormat ?? "anthropic-messages"}`;
}

/** Timeout for each grid of `it`: sandbox process + retry curve; 8 s of spec is the target, here it is buffered to avoid CI jitter. */
export const CELL_TIMEOUT_MS = 30_000;

/** Wait this long after settlement to review "zero requests" (spec invariant 5). */
export const POST_SETTLE_GRACE_MS = 200;
