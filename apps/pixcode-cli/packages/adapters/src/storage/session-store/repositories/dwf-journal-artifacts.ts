/**
 * Two host readings for user interface ** product **.
 *
 * ⚠ The artifact here is the deliverable (file/markdown/preset board) that the script **publishes to users**, not
 * `RunSettlement.artifact` (the top-level return value of the script). Both meanings coexist.
 *
 * Why lives outside `JournalStorePort`: verbatim same argument as `listRuns` - the engine only presses
 * `listNodes` follows its own ordinal chain, never asking "what products are there in this run" or "what entries have been received by a certain board"
 * Responsible. Adding them to the domain port is equivalent to requiring each journal implementation (including the memory implementation that comes with the engine) to implement one
 * What the engine doesn't do. Consumer detection by capability (`typeof journal.listArtifactRows === "function"`)
 * Determining read surface availability, the single source of truth for signatures is `DwfRunIntrospectionQueries`.
 *
 * Why it lives outside dwf-journal.ts: only one db handle is needed for both queries (with run/actor/node/event
 * (write-read no shared state), and each comes with a long argument of "why the data source is this table, and why the sorting is this".
 * The same division method as dwf-journal-codecs.ts.
 */

import type { DatabaseSync } from "node:sqlite";
import type { NodeRecord } from "@pixcode/dynamic-workflow";
import { decodeNode, type DwfNodeRow } from "./dwf-journal-codecs.js";
import { listArtifactFieldItems } from "./dwf-journal-fields.js";
import { pageEventRows } from "./dwf-journal-pages.js";

/**
 * Paging bag of {@link listArtifactItems} (cursor = journal sequence). See the rules of the two realms
 * dwf-journal-pages.ts: ends when the number of entries reaches `limit`, or when one more item exceeds `maxBytes`, the first one is always included.
 *
 * Both are **required**, and the storage layer is implemented accurately without adding its own ceiling: the default page size and the clamped return gateway, an unbounded
 * Fetching queries are the only form that shouldn't be there. `hasMore` is determined from here (whether there are any lines after the end), the caller does not have to
 * Then rely on "take one more" to guess.
 */
export interface DwfArtifactItemsQuery {
  /**
   * Only entries in sequence **strictly greater** than this value are returned. The cursor is "the last sequence read" rather than the offset.
   * Literally the same semantics as `listEvents` - the kanban hook uses the exact cursor it is already using.
   */
  afterSequence?: number;
  limit: number;
  maxBytes: number;
  /**
   * Just take these field paths (dwf-journal-fields.ts), each value is at most `maxValueBytes`; given it, the entry takes
   * `fields` without `item`, `maxBytes` is based on the retrieved field value. Default = entire item.
   */
  fields?: { paths: readonly string[]; maxValueBytes: number };
}

/**
 * A `report` entry fed to a certain preset product, located **according to journal sequence**.
 *
 * Why is the key sequence instead of (siteId, ordinal): The incremental cursor of the UI is the journal one
 * sequence (`afterSequence`, the same shape as the run event query), which is not available on dwf_node. The site coordinates are still returned with the trip——
 * The reveal animation requires a React key that is stable across retrievals, and both sequence and coordinates are satisfied.
 */
export interface DwfArtifactItem {
  /** The original value of the item being reported (arbitrary JSON; `REPORT_CAPS` is guaranteed to be bounded on the write side). Absent when fetching only fields. */
  item?: unknown;
  /** When only taking fields: path → value, dead paths are not included in the table. */
  fields?: Record<string, unknown>;
  ordinal: number;
  sequence: number;
  siteId: string;
}

/**
 * The **product row** (`kind = 'artifact'`) of this run is placed in the order of storage (`order by id`).
 *
 * One row = one version (re-release with the same id is a new row, history is retained), so the caller is grouped by `artifactId`,
 * Get the version from each row's `result` (`ArtifactVersionRecord`). The sorting is **insertion order** instead of
 * `order by artifact_id, ordinal`: The order of versions is the order of dropping into the library, and rows with the same id are naturally continuous.
 * It's just a coincidence - pinning the presentation order on it, a staggered release script would make the releases look out of order.
 *
 * Failed releases are also in the results (`status: "failed"` + `error`): the reader should be able to say "This release failed"
 * "Failure", filtering it out is equivalent to making a user-visible failure non-existent on every surface.
 */
export function listArtifactRows(db: DatabaseSync, runId: string): NodeRecord[] {
  const rows = db
    .prepare("select * from dwf_node where run_id = ? and kind = 'artifact' order by id")
    .all(runId) as unknown as DwfNodeRow[];
  return rows.map(decodeNode);
}

/**
 * How many tags each preset product has been labeled report (data volume of the dashboard, `itemCount`). `group by` push down SQLite,
 * `dwf_node_artifact_idx (run_id, artifact_id)` is exactly the shape - not a single line is read. Previously, the host had put the entire
 * The node table (together with each report item) is read into the memory and then counted in JS. A run that reported 65,536 items will check the list every time.
 * Decode all items (docs/execution-engine.md "Reading the journal").
 */
export function countTaggedReports(db: DatabaseSync, runId: string): ReadonlyMap<string, number> {
  const rows = db
    .prepare(
      `
      select artifact_id, count(*) as total from dwf_node
      where run_id = ? and kind = 'report' and artifact_id is not null
      group by artifact_id
      `,
    )
    .all(runId) as unknown as { artifact_id: string; total: number | bigint }[];
  return new Map(rows.map((row) => [row.artifact_id, Number(row.total)]));
}

/**
 * Feed the `report` entries of a certain preset product and page them in ascending order according to the journal sequence (the access side of the Kanban board).
 *
 * The data source is **dwf_event instead of dwf_node**, although both tables record the same batch of tag reports. The reason is the cursor:
 * The UI uses the `sequence` set of event logs to incrementally pull, but there is no sequence on dwf_node, only one
 * The composite coordinates of (siteId, ordinal) - forging a total order on it is equivalent to creating a second set of cursor semantics for the same batch of data.
 * So the filter is pushed down to `json_extract(payload_json, '$.artifactId') = ?`, `dwf_event_artifact_idx`
 * (expression index of 0029) is exactly this shape.
 *
 * `type = 'report'` also enters the condition: the `type` column is redundant for push-down (there is also a copy in the payload). Without it,
 * A different kind of event with exactly `artifactId` (today there is only `artifact-published`, which is nested
 * `artifact.id` instead of the top-level `artifactId` will be mixed into the Kanban data stream.
 *
 * Untagged reports are naturally excluded: there is no `artifactId` key in their payload, `json_extract`
 * gives NULL, and SQL's `= ?` does not match NULL.
 */
export function listArtifactItems(
  db: DatabaseSync,
  runId: string,
  artifactId: string,
  query: DwfArtifactItemsQuery,
): { items: DwfArtifactItem[]; hasMore: boolean } {
  if (query.fields !== undefined) {
    return listArtifactFieldItems(db, runId, artifactId, {
      ...(query.afterSequence === undefined ? {} : { afterSequence: query.afterSequence }),
      fields: query.fields.paths,
      limit: query.limit,
      maxBytes: query.maxBytes,
      maxValueBytes: query.fields.maxValueBytes,
    });
  }
  const { rows, hasMore } = pageEventRows(db, runId, query, {
    sql: " and type = 'report' and json_extract(payload_json, '$.artifactId') = ?",
    params: [artifactId],
  });
  const items = rows.map((row) => {
    // The payload is the `RunEvent` that is stringified by appendEvent as is, so the narrow shape here is the same as
    // `{ type: "report"; instance: InstanceRef; item: unknown; artifactId?: string }` has the same origin.
    const payload = JSON.parse(row.payload_json) as {
      instance: { ordinal: number; siteId: string };
      item: unknown;
    };
    return {
      sequence: row.sequence,
      siteId: payload.instance.siteId,
      ordinal: payload.instance.ordinal,
      item: payload.item,
    };
  });
  return { items, hasMore };
}
