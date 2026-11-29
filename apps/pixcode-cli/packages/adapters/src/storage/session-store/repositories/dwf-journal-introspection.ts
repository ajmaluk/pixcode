/**
 * dwf-journal.ts reaches the upper limit of oxlint max-lines (400 lines), and the host side **run introspection reading**
 * One family (`DwfRunIntrospectionQueries` and its SQL) is split into this file; the public side is still exported from dwf-journal.ts,
 * `SqliteDwfJournalStore` only does delegation.
 *
 * Same split as dwf-journal-artifacts.ts: these queries only require a db handle, the same as run/actor/node/event
 * The writing-reading has no shared state, and each comes with a long argument of "why the data source is this table, and why the sorting is this".
 * The engine's `JournalStorePort` writing surface is not here - there are no writers here.
 */

import type { DatabaseSync } from "node:sqlite";
import type { NodeRecord, NodeRecordStatus, RunStatus, StoredEvent } from "@pixcode/dynamic-workflow";
import type { DwfArtifactItem, DwfArtifactItemsQuery } from "./dwf-journal-artifacts.js";
import type { DwfEventPageQuery } from "./dwf-journal-pages.js";
import {
  decodeEvent,
  decodeNode,
  decodeRunDetailRow,
  decodeRunListItem,
  decodeRunSessionListItem,
  type DwfEventRow,
  type DwfNodeRow,
  type DwfWorldNodeRow,
  type DwfRunDetailRow,
  type DwfRunListItem,
  type DwfRunMetadataRow,
  type DwfRunRow,
  type DwfRunSessionListItem,
  type DwfRunSessionRow,
  encodeRunStatusPredicate,
} from "./dwf-journal-codecs.js";

/** Query bag for {@link DwfRunIntrospectionQueries.listRuns}. */
export interface DwfListRunsQuery {
  /**
   * Project key. Literal equivalent matches `dwf_run.cwd` (the writing side is dropped as is, the reading side is checked as is).
   *
   * **Optional**: By default, no cwd predicate is added, and it is enumerated across all projects. The running history of a global workflow spans every time it has been initiated
   * Project (`scope: "global"` variant of `workflows/runs`); the project file variant still passes cwd and the behavior is verbatim.
   */
  cwd?: string;
  /**
   * Return the upper limit of rows, **required**. The clamping policy belongs to the caller (the tool face clamps to [1, 50]); the storage layer does not guess one for it
   * Default value - an unbounded enumeration query is the only shape here that shouldn't be there.
   *
   * But don't add your own ceiling here (like `Math.min(50, limit)`). The caller can legally pass "clamp_limit + 1":
   * run service takes one more item to determine `truncated` (the extra one will not enter the page). A 50 hard top will silence the detection line
   * eaten, so `truncated` is permanently absent when **exactly** limit = 50 - exactly what the user needs to know "there's more"
   * that page size, and no tests will find it on other limits.
   */
  limit: number;
  /** Optional subset of states. The default is no filtering; an empty array means "does not match any status" (returns to an empty page). */
  statuses?: readonly RunStatus[];
  /**
   * Optional run name (literal equivalent of `dwf_run.name`). The GUI center belongs to the running history according to "workflow name = run name", and the filter is pushed down to SQL instead of taking a page and filtering again - otherwise a high-frequency
   * The workflow will push other workflows off the page, and the "last run" on the card will be wrong.
   */
  name?: string;
}

/** Three-state count of dwf_node (all values ​​of `NodeRecordStatus`, three keys are always present). */
export interface DwfNodeStatusCounts {
  completed: number;
  failed: number;
  running: number;
}

/**
 * The start and end of a run's lifetime (a `run-started` to its last event), epoch milliseconds.
 *
 * One life is "the period when the engine is alive": there is no `run-settled` in the life when it crashes or stops, so the ending can only be done by "this life"
 * "The last recorded event" is defined as the moment when it last moved. Both moments originate from `dwf_event.time_created`
 * (the only clock for everything "how old" in the event log), so the differences don't span clocks.
 */
export interface DwfRunLifeSpan {
  startedAt: number;
  lastActivityAt: number;
}

/**
 * Run introspection query surface on the host side (`ListWorkflowRuns` / `GetWorkflowRun` two read-only tool access bases).
 *
 * Deliberately **not widening** the engine's `JournalStorePort`, with {@link SqliteDwfJournalStore.listNonTerminalRuns}
 * The same argument verbatim: the engine only reads and writes its own row by runId, never enumerates runs, and does no aggregate counting - add these to
 * Domain port is equivalent to requiring each journal implementation (including the memory implementation that comes with the engine) to be responsible for something that the engine does not do.
 *
 * The consumer determines tool availability based on capability detection (`typeof journal.listRuns === "function"`), so this interface is
 * The **only** signature source between the host and the adapter: if the signature is written in two places, it will drift, and the consequence of the drift is that the tool becomes silent
 * Downgraded to "This session does not have this ability."
 */
export interface DwfRunIntrospectionQueries {
  countNodesByStatus(runId: string): DwfNodeStatusCounts;
  getRunRow(runId: string): DwfRunDetailRow | undefined;
  listArtifactItems(
    runId: string,
    artifactId: string,
    query: DwfArtifactItemsQuery,
  ): { items: DwfArtifactItem[]; hasMore: boolean };
  /** One page of the event log: There are two boundaries between the number of entries and bytes (dwf-journal-pages.ts), `hasMore` is determined by the storage layer. */
  listEventPage(
    runId: string,
    query: DwfEventPageQuery,
  ): { events: StoredEvent[]; hasMore: boolean };
  listArtifactRows(runId: string): NodeRecord[];
  /** The number of label reports for each preset product (`group by artifact_id`, do not read lines). */
  countTaggedReports(runId: string): ReadonlyMap<string, number>;
  listRecentLogEvents(runId: string, limit: number): StoredEvent[];
  listRuns(query: DwfListRunsQuery): DwfRunListItem[];
  /**
   * The activity interval of each life of this run, in time sequence (complete the "time" grid of the card, see
   * `docs/dynamic-workflow/transcript-and-notifications.md`"How long it took"). One run can
   * There are many lives (one life per resume), and the wall clock of each life is only known by the event log.
   */
  listRunLifeSpans(runId: string): DwfRunLifeSpan[];
  /**
   * The world-read / world-run lines of this run are ordered in order (`order by id`), with journal timestamps
   * (line `workflowRunWorkspace` in docs/dynamic-workflow/transcript-and-notifications.md). **Not taken
   * `result_json`**: This reading page is a list (op / args / status / time), and the text is also (siteId, ordinal)
   * The reading surface - a page of 256 nodes and each 256 KB stdout is solved together, which is equivalent to reading the entire journal into the memory.
   */
  listWorldNodes(runId: string): DwfWorldNodeRow[];
}

/**
 * Enumerate runs by project (cwd), most recently updated first. Same argument as {@link SqliteDwfJournalStore.listNonTerminalRuns}: Engine
 * Run is never enumerated. This is a reading requirement of the host (`ListWorkflowRuns` tool), so it does not enter the domain port.
 *
 * cwd / statuses / sort / limit **Push down all SQL**: `dwf_run_cwd_idx` (0021) is exactly this shape;
 * If you take the whole amount in JS and then filter it, the index and limit will be wasted. cwd is a **literal** equivalent match - the write side falls as is
 * `context.workingDirectory` is checked as is on the reading side. Any unilateral path normalization will only create mismatches.
 *
 * The row is a narrow projection ({@link DwfRunListItem} without failure / result): the list surface does not display the product, but the product
 * Can be big.
 */
export function listRuns(db: DatabaseSync, query: DwfListRunsQuery): DwfRunListItem[] {
  // The semantics of an empty state set is "not matching any state" rather than "no filtering": treating it as the latter is equivalent to making an explicit
  // Passed-down filters are silently disabled. In the same way, limit ≤ 0 is an empty page (the `limit -1` of listEvents is the full idiom
  // Not applicable to this query - enum faces are always bounded).
  //
  // The floor is here, the ceiling is not there: the caller legally passes "Tool surface upper limit + 1" when truncating the probe line, adding one
  // `Math.min(50, …)` will make truncated permanently absent at exactly limit = 50. See {@link DwfListRunsQuery.limit}.
  if (query.statuses !== undefined && query.statuses.length === 0) return [];
  if (query.limit <= 0) return [];

  // By default, cwd does not add predicates: the history of the global workflow spans all projects it runs (global variants are not filtered by cwd).
  // If cwd is given, the literal equivalent value will be matched, and dwf_run_cwd_idx will be used, and the behavior will remain unchanged literally.
  const cwdFilter = query.cwd === undefined ? "" : " and cwd = ?";
  // Logical state → physical predicate (stopped / errored shared physical failed, relying on the code of failure_json in SQL
  // to distinguish; see encodeRunStatusPredicate of dwf-journal-codecs.ts).
  const statusPredicate =
    query.statuses === undefined ? undefined : encodeRunStatusPredicate(query.statuses);
  const statusFilter = statusPredicate === undefined ? "" : ` and ${statusPredicate.sql}`;
  const nameFilter = query.name === undefined ? "" : " and name = ?";
  const rows = db
    .prepare(
      `
      select
        id, parent_session_id, cwd, name, script_text, script_hash, tool_call_id,
        args_json, resumed_from, caps_max_concurrency,
        spent_tokens, status, failure_json, time_created, time_updated
      from dwf_run
      where 1 = 1${cwdFilter}${statusFilter}${nameFilter}
      order by time_updated desc
      limit ?
      `,
    )
    .all(
      ...(query.cwd === undefined ? [] : [query.cwd]),
      ...(statusPredicate?.params ?? []),
      ...(query.name === undefined ? [] : [query.name]),
      query.limit,
    ) as unknown as DwfRunMetadataRow[];
  return rows.map(decodeRunListItem);
}

/**
 * Complete line of a single run + journal timestamp. The `RunRecord` returned by `getRun` does not contain time (the engine does not care),
 * The details must be reported as createdAt / updatedAt, and **must read the journal directly** - the memory snapshot will be given after the entry evaporates.
 * False starting time.
 */
export function getRunRow(db: DatabaseSync, runId: string): DwfRunDetailRow | undefined {
  const row = db.prepare("select * from dwf_run where id = ?").get(runId) as DwfRunRow | undefined;
  return row ? decodeRunDetailRow(row) : undefined;
}

/**
 * The nodes of this run are counted by status aggregation. Counting is done in SQL: the details page only needs three numbers, and the entire dwf_node row
 * Reading it out and counting is an expensive version of the same answer (and the number of nodes is not guaranteed beyond an upper bound).
 *
 * The three keys are always present (the missing node is 0): the downstream needs to add them directly to calculate nodesObserved. The missing key will be "no node yet"
 * becomes NaN. The vocabulary is the three values ​​of `NodeRecordStatus` - `queued` only exists in the event phase and does not fall into the queue.
 */
export function countNodesByStatus(db: DatabaseSync, runId: string): DwfNodeStatusCounts {
  const rows = db
    .prepare("select status, count(*) as total from dwf_node where run_id = ? group by status")
    .all(runId) as unknown as { status: NodeRecordStatus; total: number }[];
  const counts: DwfNodeStatusCounts = { running: 0, completed: 0, failed: 0 };
  for (const row of rows) counts[row.status] = Number(row.total);
  return counts;
}

/**
 * The last N `log` events of this run are returned in time sequence (sequence ascending order).
 *
 * The approach is `order by sequence desc limit ?` and then reversing in JS: a long run's dwf_event table is large, so
 * For a table, reading the entire journal into memory just for the tail entries is exactly the reason why paging exists and should be eliminated. Type filtering is the same
 * Pushdown - The `type` column is redundant for this purpose (there is also a copy in payload_json).
 */
export function listRecentLogEvents(db: DatabaseSync, runId: string, limit: number): StoredEvent[] {
  if (limit <= 0) return [];
  const rows = db
    .prepare(
      "select * from dwf_event where run_id = ? and type = 'log' order by sequence desc limit ?",
    )
    .all(runId, limit) as unknown as DwfEventRow[];
  return rows.reverse().map(decodeEvent);
}

/**
 * The activity interval of each life of this run (the time of `run-started` → the time of the last event of that life), in time sequence.
 *
 * For the number caliber, see `docs/dynamic-workflow/transcript-and-notifications.md` "How long it took": Complete the card
 * The duration is the sum of the **activity** durations of the lineage, and each life of a run is counted as a period - the gap between lives.
 * (The process is dead and has not been resumed yet) Nothing is running and cannot be counted.
 *
 * A SQL is completed, and a payload cannot be solved: `lead()` matches the starting point of each life and the starting point of the next life into an interval,
 * The time when the correlated subquery takes the largest sequence in the interval. Both predicates fall within `unique(run_id, sequence)`
 * Above; the `type` column is redundant for this type of filtering (there is also a copy in payload_json). A run of 18k events therefore
 * Read only a few lines instead of loading the 2.8 MB payload into memory - the latter is the reason why `listEvents` is deliberately not used in this reading surface.
 *
 * The subquery always has a solution (the interval contains at least `run-started` itself), so normal rows will not return null; it is still narrowed defensively——
 * This is a read across storage boundaries, and a null will silently become NaN milliseconds.
 */
export function listRunLifeSpans(db: DatabaseSync, runId: string): DwfRunLifeSpan[] {
  const rows = db
    .prepare(
      `
      with lives as (
        select sequence, time_created,
               lead(sequence) over (order by sequence) as next_sequence
        from dwf_event
        where run_id = ? and type = 'run-started'
      )
      select
        l.time_created as started_at,
        (
          select e.time_created
          from dwf_event e
          where e.run_id = ?
            and e.sequence >= l.sequence
            and (l.next_sequence is null or e.sequence < l.next_sequence)
          order by e.sequence desc
          limit 1
        ) as last_activity_at
      from lives l
      order by l.sequence
      `,
    )
    .all(runId, runId) as unknown as { started_at: number; last_activity_at: number | null }[];
  return rows.map((row) => ({
    startedAt: Number(row.started_at),
    lastActivityAt:
      typeof row.last_activity_at === "number"
        ? Number(row.last_activity_at)
        : Number(row.started_at),
  }));
}

/**
 * Runs under a certain parent session name (most recently updated first, up to limit). The enumeration side of the service host
 * (`DynamicWorkflowRunPort.listRunsForSession` → Discovery query after UI restart): `workflowRuns` projection does not survive across processes, tool card join
 * Availability with the Resume button can only be restored from this table.
 *
 * Same family as {@link SqliteDwfJournalStore.listNonTerminalRuns}: hosts narrow queries and deliberately does not enter the engine's JournalStorePort.
 * No index: The number of rows in dwf_run is in the order of "number of workflows per session" (single digits to double digits), and full scanning is acceptable;
 * If the magnitude changes in the future, the index shape should be (parent_session_id, time_updated).
 *
 * Row is narrow projection ({@link DwfRunSessionListItem}): **Not select `result_json`** - that column is scripted
 * The top-level return value is truly unbounded, and the list surface never displays the product. `failure_json` must be taken instead: the session enumeration page must be reported
 * failureCode, and the predicate of `resumable` is "failed and code is Interrupted", omitting it will make every
 * Interrupted runs are silently counted as unrecoverable. The timestamp is returned along with the string (`RunRecord` is intentionally not accompanied by a time).
 */
export function listRunsByParentSession(
  db: DatabaseSync,
  parentSessionId: string,
  limit: number,
): DwfRunSessionListItem[] {
  const rows = db
    .prepare(
      `
      select
        id, parent_session_id, cwd, name, script_text, script_hash, tool_call_id,
        args_json, resumed_from, caps_max_concurrency,
        spent_tokens, status, failure_json, time_created, time_updated
      from dwf_run
      where parent_session_id = ?
      order by time_updated desc, id desc
      limit ?
      `,
    )
    .all(parentSessionId, Math.max(0, limit)) as unknown as DwfRunSessionRow[];
  return rows.map(decodeRunSessionListItem);
}

export function listWorldNodes(db: DatabaseSync, runId: string): DwfWorldNodeRow[] {
  const rows = db
    .prepare(
      `
      select
        run_id, site_id, ordinal, kind, actor_site_id, actor_ordinal, actor_seq, input_hash,
        status, error_json, stats_json, message_boundary, artifact_id, input_json,
        length(cast(result_json as blob)) as result_bytes,
        case when json_type(result_json) = 'array' then json_array_length(result_json) end
          as result_count,
        case when json_type(result_json) = 'object' then json_extract(result_json, '$.exitCode') end
          as exit_code,
        case when json_type(result_json) = 'object'
          then length(cast(json_extract(result_json, '$.stdout') as blob)) end as stdout_bytes,
        case when json_type(result_json) = 'object'
          then length(cast(json_extract(result_json, '$.stderr') as blob)) end as stderr_bytes,
        time_created, time_updated
      from dwf_node
      where run_id = ? and kind in ('world-read', 'world-run')
      order by id
      `,
    )
    .all(runId) as unknown as (Omit<DwfNodeRow, "id" | "result_json"> & {
    result_bytes: number | null;
    result_count: number | null;
    exit_code: number | null;
    stdout_bytes: number | null;
    stderr_bytes: number | null;
  })[];
  return rows.map((row) => {
    const record = decodeNode({ ...row, id: 0, result_json: null });
    return {
      ...record,
      timeCreated: row.time_created,
      timeUpdated: row.time_updated,
      ...(row.result_bytes === null ? {} : { resultBytes: row.result_bytes }),
      ...(row.result_count === null ? {} : { resultCount: row.result_count }),
      ...(typeof row.exit_code === "number" ? { exitCode: row.exit_code } : {}),
      ...(row.stdout_bytes === null ? {} : { stdoutBytes: row.stdout_bytes }),
      ...(row.stderr_bytes === null ? {} : { stderrBytes: row.stderr_bytes }),
    };
  });
}
