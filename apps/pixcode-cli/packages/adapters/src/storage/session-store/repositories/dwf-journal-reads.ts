/**
 * `JournalStorePort` reading SQL (docs/execution-engine.md "Reading the journal"): kinds/types
 * Filtering, `withResult` / `withPersona` column clipping, `countNodes`, `reportItems` stripping, all pushed down to SQLite.
 *
 * Reason for removal: dwf-journal.ts reaches the upper limit of oxlint max-lines (400 lines); each of these reads carries the question "Why is this so?"
 * The argument for "getting numbers" is that there is no shared state with the write path, only one db handle.
 *
 * Column pruning uses `null as <column>` instead of omitting the column: the decoder (dwf-journal-codecs.ts) decodes NULL as an absent
 * key, so "not read" and "read NULL" are the same shape on the row, and the decoder does not need to know which columns were selected for this read.
 */

import type { DatabaseSync } from "node:sqlite";
import type {
  ActorRecord,
  GetNodeOptions,
  ListActorsOptions,
  ListEventsOptions,
  ListNodesOptions,
  NodeKind,
  NodeRecord,
  StoredEvent,
} from "@pixcode/dynamic-workflow";
import {
  decodeActor,
  decodeEvent,
  decodeNode,
  type DwfActorRow,
  type DwfEventRow,
  type DwfNodeRow,
} from "./dwf-journal-codecs.js";

/** SQLite's "unlimited" writing method: the default and explicit limit share the same statement shape. */
const UNBOUNDED = -1;

const NODE_COLUMNS_BEFORE_RESULT =
  "id, run_id, site_id, ordinal, kind, actor_site_id, actor_ordinal, actor_seq, input_hash, " +
  "input_json, status";
const NODE_COLUMNS_AFTER_RESULT =
  "error_json, stats_json, message_boundary, artifact_id, time_created, time_updated";

function nodeColumns(withResult: boolean): string {
  const result = withResult ? "result_json" : "null as result_json";
  return `${NODE_COLUMNS_BEFORE_RESULT}, ${result}, ${NODE_COLUMNS_AFTER_RESULT}`;
}

function placeholders(count: number): string {
  return Array.from({ length: count }, () => "?").join(", ");
}

function limitParam(limit: number | undefined): number {
  return limit === undefined ? UNBOUNDED : Math.max(0, limit);
}

export function getNodeRow(
  db: DatabaseSync,
  runId: string,
  siteId: string,
  ordinal: number,
  opts: GetNodeOptions | undefined,
): NodeRecord | undefined {
  const row = db
    .prepare(
      `select ${nodeColumns(opts?.withResult ?? true)} from dwf_node
       where run_id = ? and site_id = ? and ordinal = ?`,
    )
    .get(runId, siteId, ordinal) as DwfNodeRow | undefined;
  return row ? decodeNode(row) : undefined;
}

export function listNodeRows(
  db: DatabaseSync,
  runId: string,
  opts: ListNodesOptions,
): NodeRecord[] {
  const kinds = opts.kinds;
  if (kinds !== "all" && kinds.length === 0) return [];
  const kindFilter = kinds === "all" ? "" : ` and kind in (${placeholders(kinds.length)})`;
  const kindParams = kinds === "all" ? [] : kinds;
  if (opts.maxResultBytes !== undefined) {
    return listNodeRowsWithinBytes(db, runId, opts, kindFilter, kindParams, opts.maxResultBytes);
  }
  const rows = db
    .prepare(
      `select ${nodeColumns(opts.withResult)} from dwf_node
       where run_id = ?${kindFilter}
       order by id limit ?`,
    )
    .all(runId, ...kindParams, limitParam(opts.limit)) as unknown as DwfNodeRow[];
  return rows.map(decodeNode);
}

/**
 * How to read `maxResultBytes`: First open a window on `octet_length(result_json)` to calculate the prefix sum, and determine which lines to enter the page.
 * Then just take the whole rows for these few rows. `octet_length` reads the length from the beginning of the line without touching the result itself, so there are no paged lines (including one
 * 1 MiB report) without reading a single byte - the same query as event paging (dwf-journal-pages.ts).
 */
function listNodeRowsWithinBytes(
  db: DatabaseSync,
  runId: string,
  opts: ListNodesOptions,
  kindFilter: string,
  kindParams: readonly string[],
  maxResultBytes: number,
): NodeRecord[] {
  const columns = nodeColumns(opts.withResult)
    .split(", ")
    .map((column) => (column.startsWith("null as ") ? column : `n.${column}`))
    .join(", ");
  const rows = db
    .prepare(
      `with sized as (
         select id, coalesce(octet_length(result_json), 0) as bytes from dwf_node
         where run_id = ?${kindFilter}
         order by id limit ?
       ),
       ranked as (
         select id,
                row_number() over (order by id) as rn,
                sum(bytes) over (order by id rows unbounded preceding) as through
         from sized
       )
       select ${columns} from ranked r join dwf_node n on n.id = r.id
       where r.rn = 1 or r.through <= ?
       order by r.id`,
    )
    .all(
      runId,
      ...kindParams,
      limitParam(opts.limit),
      Math.max(0, maxResultBytes),
    ) as unknown as DwfNodeRow[];
  return rows.map(decodeNode);
}

export function countNodeRows(db: DatabaseSync, runId: string, kind: NodeKind): number {
  const row = db
    .prepare("select count(*) as total from dwf_node where run_id = ? and kind = ?")
    .get(runId, kind) as { total: number | bigint } | undefined;
  return Number(row?.total ?? 0);
}

/**
 * The kind is the sum of the number of bytes in each row of `result_json`. `octet_length` allows SQLite to read only the length recorded in the line header: actual measurement
 * The 1.5 GB result sums to 0.7 ms, while `length()` takes character-by-character, 541 ms. resume resumes the reported run-level bytes
 * Counting depends on it, and not a single item can be read.
 */
export function sumResultBytes(db: DatabaseSync, runId: string, kind: NodeKind): number {
  const row = db
    .prepare(
      "select coalesce(sum(octet_length(result_json)), 0) as total from dwf_node where run_id = ? and kind = ?",
    )
    .get(runId, kind) as { total: number | bigint } | undefined;
  return Number(row?.total ?? 0);
}

export function listActorRows(
  db: DatabaseSync,
  runId: string,
  opts: ListActorsOptions,
): ActorRecord[] {
  const persona = opts.withPersona ? "persona_json" : "null as persona_json";
  const nameFilter = opts.name === undefined ? "" : " and name = ?";
  const rows = db
    .prepare(
      `select id, run_id, site_id, ordinal, name, ${persona}, resolved_model, session_id,
              time_created, time_updated
       from dwf_actor where run_id = ?${nameFilter} order by id`,
    )
    .all(runId, ...(opts.name === undefined ? [] : [opts.name])) as unknown as DwfActorRow[];
  return rows.map(decodeActor);
}

/**
 * event read. `types` / cursor / `limit` is pushed down to WHERE and LIMIT; `reportItems: {limit: N}` is taken first and run
 * The sequence of the Nth report event is used as a demarcation (one path has a unique index of `(run_id, sequence)` and can read at most N lines
 * query), the main query then hands over the delimited report payload to `json_remove(payload_json, '$.item')`.
 *
 * Why are there two queries instead of one `row_number()` window: The window function must first materialize the rows of the subquery (together with the payload)
 * Enter the temporary table and then number it. A run with 65,536 reports will copy the payload of about 2 GiB into the temp store - which is what this reading section requires.
 * Avoid paying per byte. The delimited sequence keeps the main query flowing, and `CASE` is lazy. Unstripped rows will not be
 * parse.
 */
export function listEventRows(
  db: DatabaseSync,
  runId: string,
  opts: ListEventsOptions,
): StoredEvent[] {
  const types = opts.types;
  if (types !== "all" && types.length === 0) return [];
  const cutoff = reportCutoff(db, runId, opts);
  const payload =
    cutoff === undefined
      ? "payload_json"
      : "case when type = 'report' and sequence > ? then json_remove(payload_json, '$.item') " +
        "else payload_json end as payload_json";
  const typeFilter = types === "all" ? "" : ` and type in (${placeholders(types.length)})`;
  const after = opts.afterSequence;
  const cursorFilter = after === undefined ? "" : " and sequence > ?";
  const rows = db
    .prepare(
      `select sequence, type, time_created, ${payload} from dwf_event
       where run_id = ?${typeFilter}${cursorFilter}
       order by sequence limit ?`,
    )
    .all(
      ...(cutoff === undefined ? [] : [cutoff]),
      runId,
      ...(types === "all" ? [] : types),
      ...(after === undefined ? [] : [after]),
      limitParam(opts.limit),
    ) as unknown as DwfEventRow[];
  return rows.map(decodeEvent);
}

/**
 * Report item's delimiting sequence: sequence is greater than its report event strips off the item. `undefined` = not peeled
 * (`reportItems: "all"`, or there are less than N report events in this run). When N = 0, the boundary is -1: no one is left.
 *
 * Ranking is based on **full run** and has nothing to do with types / cursor / limit (port contract).
 */
function reportCutoff(
  db: DatabaseSync,
  runId: string,
  opts: ListEventsOptions,
): number | undefined {
  if (opts.reportItems === "all") return undefined;
  // When this read does not contain report events at all, the demarcation cannot take effect, so that query is omitted.
  if (opts.types !== "all" && !opts.types.includes("report")) return undefined;
  const keep = Math.max(0, opts.reportItems.limit);
  if (keep === 0) return -1;
  const row = db
    .prepare(
      `select sequence from dwf_event where run_id = ? and type = 'report'
       order by sequence limit 1 offset ?`,
    )
    .get(runId, keep - 1) as { sequence: number } | undefined;
  return row?.sequence;
}
