/**
 * Reading the journal on dwf_event by number** and bytes** (docs/execution-engine.md "Reading the journal"):
 * The event log page ({@link listEventPage}) and the kanban entry page (dwf-journal-artifacts.ts
 * `listArtifactItems`) share this query.
 *
 * Page rules: Fetch rows in ascending order according to sequence. If the number of rows reaches `limit`, or adding one more row, the number of bytes in the payload of this page will exceed
 * It ends when `maxBytes` is reached; the first line is always included (a line with a load exceeding `maxBytes` forms its own page, otherwise page turning will always be stuck).
 * `hasMore` can tell exactly here: whether the following line exists or not at the end.
 *
 * Why is it a query with a window instead of accumulating line by line in JS: the window only works on `octet_length(payload_json)`
 * On the other hand, SQLite only reads the length in the line header for `octet_length` and does not touch the payload itself (measured 1.5 GB report line
 * Sum 0.7 ms, `length()` takes 541 ms). So "which rows to enter the page" are determined without reading any load; the outer layer
 * The `case` is lazy, and only the line entering the page will actually read the payload - the line at the end (its existence is `hasMore`)
 * Along with it maybe 1 MiB of item without reading a single byte.
 */

import type { DatabaseSync } from "node:sqlite";
import type { StoredEvent } from "@pixcode/dynamic-workflow";
import { decodeEvent } from "./dwf-journal-codecs.js";

/** Pagination bag: cursor is strictly greater than, and both boundaries take effect at the same time. */
export interface DwfEventPageQuery {
  afterSequence?: number;
  limit: number;
  maxBytes: number;
}

/** A line into the page (original payload, decoded and returned to the caller). */
export interface DwfEventPageRow {
  payload_json: string;
  sequence: number;
  time_created: number;
  type: string;
}

/**
 * Add additional filters in addition to `run_id = ?` (such as Kanban's `type = 'report' and json_extract(...) = ?`).
 * `sql` begins with ` and `; parameters are bound in the order they appear.
 */
export interface DwfEventPageFilter {
  params: readonly (string | number)[];
  sql: string;
}

const NO_FILTER: DwfEventPageFilter = { params: [], sql: "" };

export function pageEventRows(
  db: DatabaseSync,
  runId: string,
  query: DwfEventPageQuery,
  filter: DwfEventPageFilter = NO_FILTER,
): { rows: DwfEventPageRow[]; hasMore: boolean } {
  // limit ≤ 0 is an empty page: page turning is always bounded, and there is no such writing as "-1 = full amount".
  if (query.limit <= 0) return { rows: [], hasMore: false };
  const after = query.afterSequence;
  const cursor = after === undefined ? "" : " and sequence > ?";
  const found = db
    .prepare(
      `
      with sized as (
        select sequence, octet_length(payload_json) as bytes
        from dwf_event
        where run_id = ?${filter.sql}${cursor}
        order by sequence
        limit ?
      ),
      ranked as (
        select sequence,
               row_number() over (order by sequence) as rn,
               sum(bytes) over (order by sequence rows unbounded preceding) as through
        from sized
      )
      select r.sequence, e.type, e.time_created,
             case when r.rn = 1 or (r.rn <= ? and r.through <= ?) then e.payload_json end
               as payload_json
      from ranked r
      join dwf_event e on e.run_id = ? and e.sequence = r.sequence
      order by r.sequence
      `,
    )
    .all(
      runId,
      ...filter.params,
      ...(after === undefined ? [] : [after]),
      // Take one more row: it does not page into, and its existence is hasMore.
      query.limit + 1,
      query.limit,
      Math.max(0, query.maxBytes),
      runId,
    ) as unknown as Array<Omit<DwfEventPageRow, "payload_json"> & { payload_json: string | null }>;
  // `through` is monotonic, so the line entering the page is exactly a prefix: the first line without load is the footer of the page.
  const end = found.findIndex((row) => row.payload_json === null);
  const inPage = end === -1 ? found : found.slice(0, end);
  return { rows: inPage as DwfEventPageRow[], hasMore: end !== -1 };
}

/**
 * One page of the event log (details page audit page, `workflowRunEvents`): all types and items are as they are, and the two boundaries are given by the gateway.
 * Lives outside the engine port (the host detects it based on its capabilities) for the same reason as `listArtifactItems`: the engine never looks through its own event log to find
 * One page is for people to read, and there is no reason for the memory journal to run with it.
 */
export function listEventPage(
  db: DatabaseSync,
  runId: string,
  query: DwfEventPageQuery,
): { events: StoredEvent[]; hasMore: boolean } {
  const { rows, hasMore } = pageEventRows(db, runId, query);
  return { events: rows.map(decodeEvent), hasMore };
}
