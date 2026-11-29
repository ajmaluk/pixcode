// ============================================================
// Journal reading surface of user surface products (the access base shared by the three product methods of DynamicWorkflowRunPort)
// ============================================================
//
// ⚠ Terminology: The artifact here is the output of the script published to **users** through `artifact.*`, not internal to the engine
// `RunSettlement.artifact` (script top-level return value).

import type { DwfArtifactItem, DwfRunIntrospectionQueries } from "@pixcode/adapters/storage";
import type { DynamicWorkflowRunArtifactItem } from "@pixcode/contracts";
import type { JournalStorePort, NodeRecord } from "@pixcode/dynamic-workflow";
import { WORKFLOW_ARTIFACT_LIMITS } from "@pixcode/shared/pixcode-protocol-v4";

/**
 * Journal with product reading section. The **only source** of signatures is adapters' {@link DwfRunIntrospectionQueries}
 * (`import type`, zero dependencies at runtime) - the same argument as `DynamicWorkflowIntrospectableJournal`:
 * These two queries are not on the engine's {@link JournalStorePort} (the engine never enumerates products nor connects to the event table),
 * It can only be connected through ability detection.
 */
interface ArtifactReadableJournal
  extends JournalStorePort, Pick<DwfRunIntrospectionQueries, "listArtifactItems" | "listArtifactRows"> {}

/**
 * Whether the journal has a product reading page. **Deliberately a sibling of `supportsRunIntrospection`, rather than expanding it into six. **
 *
 * Those four (listRuns/getRunRow/countNodesByStatus/listRecentLogEvents) are an overall capability:
 * There needs to be one list and three more details. If one is missing, the whole thing should be downgraded. Product reading is the second ability that developed **later**.
 * The two are independent of each other - a journal with only the first four entries (the dist of the old adapter, a test double that only implements introspection) should
 * Continue to run `ListWorkflowRuns` / `GetWorkflowRun`, but do not provide the product. merge them into one probe,
 * This will cause the two tools that have already worked on this type of journal to disappear silently, and the symptoms are far from the cause.
 */
export function supportsArtifactReads(journal: JournalStorePort): journal is ArtifactReadableJournal {
  const candidate = journal as Partial<DwfRunIntrospectionQueries>;
  return (
    typeof candidate.listArtifactItems === "function" &&
    typeof candidate.listArtifactRows === "function"
  );
}

/**
 * Feed the `report` entries of a preset product, a page in ascending order of journal sequence.
 *
 * The boundaries between the number of bars and bytes are given by the caller (gateway), and the storage layer determines `hasMore` accurately without clamping.
 * (docs/execution-engine.md "Reading the journal"). Out of bounds cursor gets empty page instead of error: turn to
 * The tail is a normal page-turning ending, not an anomaly.
 */
export function listArtifactItemsFrom(
  journal: JournalStorePort,
  runId: string,
  artifactId: string,
  page: { afterSequence?: number; limit: number; maxBytes: number; fields?: readonly string[] },
): { items: DynamicWorkflowRunArtifactItem[]; hasMore: boolean } {
  if (!supportsArtifactReads(journal)) return { items: [], hasMore: false };
  const { items, hasMore } = journal.listArtifactItems(runId, artifactId, {
    ...(page.afterSequence === undefined ? {} : { afterSequence: page.afterSequence }),
    limit: page.limit,
    maxBytes: page.maxBytes,
    // Only take fields: The value bounds are protocol constants and are not determined by the storage layer itself.
    ...(page.fields === undefined
      ? {}
      : {
          fields: {
            paths: page.fields,
            maxValueBytes: WORKFLOW_ARTIFACT_LIMITS.maxFieldValueBytes,
          },
        }),
  });
  return { items: items.map(toArtifactItem), hasMore };
}

/**
 * One row for storage layer → One row for port. Fields correspond one to one, deliberately **not doing preview serialization**: the pure functions of Kanban must be based on fields
 * The path (`ChartSpec.x.field` is in the form of "timing.after") to get the number, but you can't get it out if you get a piece of pretty JSON text.
 * . A single item is bounded by `REPORT_CAPS.maxItemSerializedBytes` on the write side, and a page is bounded by `maxBytes`.
 */
function toArtifactItem(row: DwfArtifactItem): DynamicWorkflowRunArtifactItem {
  return {
    sequence: row.sequence,
    siteId: row.siteId,
    ordinal: row.ordinal,
    ...(row.fields === undefined ? { item: row.item } : { fields: row.fields }),
  };
}

/**
 * A line of artifact ids claimed by the artifact node.
 *
 * The `dwf_node.artifact_id` column is read first (the indexed column added by the newer migration); the `id` in the record is just a hint.
 * The two are written by the engine in the same putNode and are always equal, but the old row with a NULL column should not make the entire row unreadable.
 */
export function artifactRowId(row: NodeRecord): string | undefined {
  if (typeof row.artifactId === "string" && row.artifactId.length > 0) return row.artifactId;
  const record = row.result;
  if (record === null || typeof record !== "object" || Array.isArray(record)) return undefined;
  const id = (record as Record<string, unknown>).id;
  return typeof id === "string" && id.length > 0 ? id : undefined;
}
