/**
 * Glossary of options for journal reading (docs/execution-engine.md "Reading the journal").
 *
 * A run's table grows with everything it does: each time a row of nodes is called, the answer to ask is equal to the result of world read.
 * `result_json`, each report item is stored in two copies (node ​​row + `report` event payload). so no readers
 * You can "read the entire table into memory and then filter it": each time you read it, you must clearly state what you want. Filtering, counting, and grouping are all done at the storage layer.
 *
 * Options are **required** rather than with defaults: a full table read must write `"all"` at the call site, so it is used in code review and
 * It can be seen in grep, and it will not come back quietly by borrowing a default parameter.
 *
 * Independent module: types.ts is capped at the oxlint max-lines limit (400 lines).
 */

import type { NodeKind, RunEvent } from "./types.js";

/** Event type word (`dwf_event.type` column). */
export type RunEventType = RunEvent["type"];

/**
 * All node kind. `Record<NodeKind, true>` makes the new kind fail to compile here instead of being written by hand
 * The list slips out - {@link NON_REPORT_NODE_KINDS} from which such "except some" collections are derived.
 */
const NODE_KIND_SET: Record<NodeKind, true> = {
  ask: true,
  "world-read": true,
  "world-run": true,
  report: true,
  artifact: true,
};

export const NODE_KINDS: readonly NodeKind[] = Object.keys(NODE_KIND_SET) as NodeKind[];

/** All kinds except `report`: used by readers who read "what this run did" without touching the report entries. */
export const NON_REPORT_NODE_KINDS: readonly NodeKind[] = NODE_KINDS.filter(
  (kind) => kind !== "report",
);

/** Read the node list. Rows are sorted in ascending order by `id` (insertion order), `limit` is applied after filtering. */
export interface ListNodesOptions {
  /** Return only rows of these kinds (`kind in (…)`); `"all"` = no filtering. Empty array gets empty list. */
  kinds: readonly NodeKind[] | "all";
  /** false = `result_json` is not read, `result` is absent on the returned rows (remaining columns are as usual). */
  withResult: boolean;
  /** Maximum number of rows returned; no limit by default. */
  limit?: number;
  /**
   * The upper bound of the result bytes: fetching rows in row order, adding one more row will cause the sum of the serialized bytes of each fetched `result` to exceed it
   * Finishing; always bring the first line. Only meaningful when `withResult: true`. The final state snapshot uses it to store the "first 256 reports"
   * At the same time, it is limited to 8 MiB - the upper limit of the number of entries alone cannot control the bytes.
   */
  maxResultBytes?: number;
}

/** Single-line node reading. The default is to read the entire row: the enumeration is not the entire table read, and only readers who only compare hashes need to omit the results. */
export interface GetNodeOptions {
  /** false = `result_json` is not read, `result` is absent on the returned rows. */
  withResult: boolean;
}

/** Subagent list reading. Rows are sorted ascending by `id` (insertion order). */
export interface ListActorsOptions {
  /** Only return rows with this name (`name = ?`); no filtering by default. */
  name?: string;
  /** false = Do not read `persona_json`, return rows where `persona` is absent. */
  withPersona: boolean;
}

/**
 * Event list reading (cursor = journal sequence). Events are in ascending sequence order; `types` filters before cursor and
 * `limit` takes effect, so paging occurs on the filtered sequence.
 */
export interface ListEventsOptions {
  /** Only events of these types (`type in (…)`) are returned; `"all"` = no filtering. Empty array gets empty list. */
  types: readonly RunEventType[] | "all";
  /**
   * The `item` of the `report` event is read until. `{limit: N}`: This run is based on the sequence after the **Nth item**
   * Each `report` event is still returned, but without the `item` - the instance, `artifactId`, birth stage fields and time are all retained.
   * Stripping occurs at the storage layer (SQLite's `json_remove`), and the stripped items never enter the JS heap. `item` is absent only
   * Probably stripped: `report(undefined)` was rejected in the engine.
   *
   * The ranking is based on the sequence of all report events in this run, and has nothing to do with `types` / cursor / `limit` -
   * "Which report" is a fact of run and does not change with where the page starts.
   */
  reportItems: "all" | { limit: number };
  /** Only events whose sequence ** is strictly greater than ** this value are returned. cursor is "the last sequence read", not an offset. */
  afterSequence?: number;
  /** The maximum number of items returned on a single page; no limit by default. */
  limit?: number;
}

/** The entire event log and report item are not stripped: only for readers (and tests) who really want to replay all events byte by byte. */
export const ALL_EVENTS: ListEventsOptions = { types: "all", reportItems: "all" };
