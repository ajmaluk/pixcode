/**
 * Kanban only takes the reading of fields (docs/execution-engine.md "Reading the journal"): the field path named by spec,
 * SQLite takes out the value from the item of each tag report, and the renderer only receives these values, not the entire item.
 *
 * The path rules are the same as `readWorkflowArtifactField` (packages/shared, contract on the protocol) verbatim: cut into segments by `.`;
 * The current value is the array period by `Number(part)` When the target is selected, press the button to get the object, and "no" will not work.SQLite of JSON path
 * At each step you have to say "Is this a subscript or a key" (`[n]` Only hits arrays,`."key"` only hits objects), while JS The rules are coming
 * You only know when you see the value at runtime - so an integer-like segment is expanded into two writing methods, and the entire path gets 2^k candidates (k = integer-like
 * number of segments), use `coalesce` to get the first hit. The container at each step is either an array or an object, so at most one candidate hits,
 * The order of `coalesce` does not matter. `->` returns JSON text: JSON's null is the text `null` (in), and the null is SQL
 * NULL (not present) separates the two.
 *
 * Value bounds: Serialize values ​​exceeding `maxValueBytes` back into a truncated string - the string takes the first 1,000 characters of the text,
 * Object/array takes the first 1,000 characters of the JSON text and adds "..." to them. Truncation is done in SQLite, a 1 MiB value will not
 * Entire section into JavaScript.
 */

import type { DatabaseSync } from "node:sqlite";

/** Integer-like segments with paths exceeding this number are not taken (2^6 = 64 candidates is far more than any kanban spec needs). */
const MAX_INDEX_LIKE_SEGMENTS = 6;
/**Number of characters retained after truncation: 4-byte characters also fit into 4 KiB. */
const CLIPPED_CHARS = 1000;
/** Estimate of overhead (sequence, site coordinates) per row excluding field values, factored into page bytes. */
const ROW_OVERHEAD_BYTES = 64;

/** All SQLite JSON path candidates for a field path; empty when the expansion limit is exceeded (this field is always "none"). */
export function fieldPathCandidates(path: string): string[] {
  const segments = path.split(".");
  const indexLike = segments.filter((segment) => arrayIndexOf(segment) !== undefined).length;
  if (indexLike > MAX_INDEX_LIKE_SEGMENTS) return [];
  let candidates = ["$.item"];
  for (const segment of segments) {
    // JSON.stringify gives quoted, escaped keys: SQLite's path tags recognize a set of escapes.
    const asKey = `.${JSON.stringify(segment)}`;
    const index = arrayIndexOf(segment);
    candidates = candidates.flatMap((prefix) =>
      index === undefined ? [prefix + asKey] : [prefix + asKey, `${prefix}[${index}]`],
    );
  }
  return candidates;
}

/** `readWorkflowArtifactField` Subscript criteria on arrays:`Number(part)` is a non-negative integer. */
function arrayIndexOf(segment: string): number | undefined {
  const index = Number(segment);
  return Number.isInteger(index) && index >= 0 ? index : undefined;
}

/**
 * A SQL expression (value + truncation) for a field, and its parameters to be bound in order of appearance. The value is only counted once: put it in one
 * In a correlated subquery, the outer `case` refers to its result column.
 */
function fieldExpression(path: string, maxValueBytes: number): { sql: string; params: string[] } {
  const candidates = fieldPathCandidates(path);
  if (candidates.length === 0) return { sql: "null", params: [] };
  const value = `coalesce(${candidates.map(() => "e.payload_json -> ?").join(", ")}, null)`;
  const sql = `(select case
      when v is null then null
      when octet_length(v) <= ${maxValueBytes} then v
      when json_type(v) = 'text' then json_quote(substr(v ->> '$', 1, ${CLIPPED_CHARS}) || '…')
      else json_quote(substr(v, 1, ${CLIPPED_CHARS}) || '…')
    end from (select ${value} as v))`;
  return { sql, params: candidates };
}

/** Get only one page of the field (the semantics of cursors, double bounds and `hasMore` are the same as dwf-journal-pages.ts). */
export interface DwfArtifactFieldPageQuery {
  afterSequence?: number;
  fields: readonly string[];
  limit: number;
  maxBytes: number;
  maxValueBytes: number;
}

/** An entry that only takes fields. */
export interface DwfArtifactFieldItem {
  fields: Record<string, unknown>;
  ordinal: number;
  sequence: number;
  siteId: string;
}

/**
 * One page only takes the kanban entry of the field. The same window as the paging of the entire item (dwf-journal-pages.ts): first take the
 * `limit + 1` row, open a window on the bytes of the field value in each row to find the prefix sum, the page is `rn = 1 or (rn <= limit and
 * through <= maxBytes)` The prefix is ​​followed by the line that `hasMore`. The window here acts on the truncated field value
 * (Each is at most `maxValueBytes`), so there is no entire item in the temporary table.
 */
export function listArtifactFieldItems(
  db: DatabaseSync,
  runId: string,
  artifactId: string,
  query: DwfArtifactFieldPageQuery,
): { items: DwfArtifactFieldItem[]; hasMore: boolean } {
  if (query.limit <= 0) return { items: [], hasMore: false };
  const fields = query.fields.map((path) => fieldExpression(path, query.maxValueBytes));
  const columns = fields.map((field, index) => `${field.sql} as f${index}`).join(",\n");
  const bytes = fields.map((_field, index) => `coalesce(octet_length(f${index}), 0)`).join(" + ");
  const after = query.afterSequence;
  const cursor = after === undefined ? "" : " and e.sequence > ?";
  const rows = db
    .prepare(
      `
      with page as (
        select e.sequence,
               json_extract(e.payload_json, '$.instance.siteId') as site_id,
               json_extract(e.payload_json, '$.instance.ordinal') as ordinal${columns ? `,\n${columns}` : ""}
        from dwf_event e
        where e.run_id = ?
          and e.type = 'report'
          and json_extract(e.payload_json, '$.artifactId') = ?${cursor}
        order by e.sequence
        limit ?
      ),
      ranked as (
        select *,
               row_number() over (order by sequence) as rn,
               sum(${ROW_OVERHEAD_BYTES}${bytes ? ` + ${bytes}` : ""})
                 over (order by sequence rows unbounded preceding) as through
        from page
      )
      select * from ranked order by sequence
      `,
    )
    .all(
      ...fields.flatMap((field) => field.params),
      runId,
      artifactId,
      ...(after === undefined ? [] : [after]),
      query.limit + 1,
    ) as unknown as Array<Record<string, string | number | null>>;
  const maxBytes = Math.max(0, query.maxBytes);
  const end = rows.findIndex(
    (row) =>
      row.rn !== 1 && ((row.rn as number) > query.limit || (row.through as number) > maxBytes),
  );
  const inPage = end === -1 ? rows : rows.slice(0, end);
  const items = inPage.map((row) => {
    const values: Record<string, unknown> = {};
    query.fields.forEach((path, index) => {
      const text = row[`f${index}`];
      if (typeof text === "string") values[path] = JSON.parse(text);
    });
    return {
      sequence: row.sequence as number,
      siteId: String(row.site_id),
      ordinal: Number(row.ordinal),
      fields: values,
    };
  });
  return { items, hasMore: end !== -1 };
}
