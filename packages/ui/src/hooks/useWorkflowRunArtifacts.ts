import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  WorkflowRunArtifact,
  WorkflowRunArtifactKind,
  WorkflowRunArtifactSummary,
  WorkflowRunArtifactVersion,
} from "@pixcode/shared/pixcode-protocol-v4";
import { orderArtifactsPrimaryFirst } from "@/app-shell/workflow-artifacts/artifactPresentation.js";
import { logger } from "@/logger.js";
import { useV4Conversation } from "@/v4/V4ConversationContext.js";

/**
 * ⚠ Terminology: The artifact of this module is
 * **The output that the script publishes to the user through `artifact.*` is not the same name as the "script top-level return value" inside the engine.
 */

/**
 * A merged view of a product: **Fresh metadata** for the live projection + **Full metadata** for the journal (version history and spec).
 *
 * Neither source can exist without the other, so this type is the union of them rather than an alternative:
 * - live projections (`workflowRuns[].artifacts`) deliberately only carry the latest version of metadata - it is a high-frequency status key,
 *   Bringing spec and all versions will make every frame resend and nothing will change;
 * - The journal query contains `versions` and `spec`, and the **preset dashboard cannot be drawn without spec**,
 *   So even if the run is in the live projection, the journal still needs to be checked.
 */
export interface WorkflowRunArtifactView {
  id: string;
  kind: WorkflowRunArtifactKind;
  title?: string;
  description?: string;
  contentType?: string;
  /** The number of bytes in the latest version (only available for content products). */
  bytes?: number;
  /** The original path relative to the workspace (only available for `file`) - "Show in workspace" click it to locate. */
  sourcePath?: string;
  /** Latest version number. */
  version: number;
  /** Version ascending order; when the journal query is absent (old CLI/read failure), the whole key is absent, and the version stepper is degraded to only the latest version. */
  versions?: readonly WorkflowRunArtifactVersion[];
  /** Preset Kanban spec; when querying absence in the journal, the card is also absent, so the Kanban card returns "Cannot read details". */
  spec?: unknown;
  /** The number of reports with this id tag - the **refresh signal** of the kanban count hook. */
  itemCount: number;
  /**Run's deliverables; count as brought from either source. */
  primary?: true;
}

interface WorkflowRunArtifactsViewState {
  artifacts: readonly WorkflowRunArtifactView[];
  /**
   * The **primary** source of metadata. `live` = run is still in the live projection (the journal is only used to supplement spec / versions at this time);
   * `journal` = cold recovery or obsolete by 8-run cap, entire list comes from journal.
   *
   * It is not a sign of "have you checked the journal" - it will be checked in both cases - but gives readers and testers an observable
   * Criterion: Is this list grown in real time following the run, or is it read back from the log afterwards.
   */
  source: "live" | "journal";
  loading: boolean;
  /** Sessions do not support product query (old CLI): content products can still be listed, but preset billboards cannot be drawn. */
  unavailable: boolean;
  error: string | null;
  /**
   * This list is **complete**: live projection is present (its upper bound is 32 = the engine's per-run cap, so never gets chopped), or
   * journal has already answered. Complete the card and it decides `+N` whether to write a number or an ellipsis - the notification load is reduced to 8 pieces, that's the **load**
   * The fact is not the fact of the list drawn here; when the capability is absent (old CLI), the list may indeed be incomplete and still be false.
   */
  complete: boolean;
}

/**
 * The absence of capabilities (the CLI does not have the `listArtifacts` set of host queries) and "this run has no artifacts" must be distinguished:
 * The former requires the preset card to say "cannot read details", while the latter requires the entire area to be absent. Criteria and `useWorkflowRunJournalSummaries`
 * The same reading - after the error crosses JSON-RPC, only message is reliable, so both reasonCode and capability name modes are accepted.
 */
function isWorkflowRunArtifactsCapabilityMissing(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("capabilityUnsupported") || message.includes("ArtifactRows");
}

/**
 * The **shape signature** of the set of abstracts in the live projection: `id:kind:version` is put together one by one.
 *
 * The trigger condition for journal recheck uses this instead of a reference to the entire array: a new array will be created for each `report` in the projection.
 * (`itemCount` changes), but a change in the item count does not change the version or spec of any product - using a reference as a dependency will make a
 * The journal of each round of report is re-checked every round. On the contrary, this signature will be changed when new products appear and new versions are released with the same ID.
 * And those two things must be rechecked (spec for new products, versions for new versions).
 */
function summariesSignature(summaries: readonly WorkflowRunArtifactSummary[] | undefined): string {
  if (summaries === undefined) return "";
  return summaries.map((summary) => `${summary.id}:${summary.kind}:${summary.version}`).join("|");
}

function viewFromJournal(record: WorkflowRunArtifact): WorkflowRunArtifactView {
  return {
    id: record.id,
    kind: record.kind,
    ...(record.title === undefined ? {} : { title: record.title }),
    ...(record.description === undefined ? {} : { description: record.description }),
    ...(record.contentType === undefined ? {} : { contentType: record.contentType }),
    ...(record.sourcePath === undefined ? {} : { sourcePath: record.sourcePath }),
    ...(record.spec === undefined ? {} : { spec: record.spec }),
    // The element of journal does not contain bytes (bytes are linked to the version), so it is taken from the latest version.
    ...(() => {
      const latest = record.versions.at(-1);
      return latest?.bytes === undefined ? {} : { bytes: latest.bytes };
    })(),
    version: record.version,
    versions: record.versions,
    itemCount: record.itemCount,
    ...(record.primary === true ? { primary: true as const } : {}),
  };
}

function viewFromSummary(summary: WorkflowRunArtifactSummary): WorkflowRunArtifactView {
  return {
    id: summary.id,
    kind: summary.kind,
    ...(summary.title === undefined ? {} : { title: summary.title }),
    ...(summary.contentType === undefined ? {} : { contentType: summary.contentType }),
    ...(summary.bytes === undefined ? {} : { bytes: summary.bytes }),
    version: summary.version,
    itemCount: summary.itemCount ?? 0,
    ...(summary.primary === true ? { primary: true as const } : {}),
  };
}

/**
 * Combine two sources. **The order and identity are determined by the living projection** (it is the one that run is growing out), journal only supplements
 * Fields that are deliberately not included in the live projection; ids that are in the journal but not in the live projection are appended to the end - that is the projection upper bound 32
 * Products that still exist after rejecting new ones, throwing them away is equivalent to letting a fully run product disappear out of thin air.
 *
 * After that, the deliverables take the lead (the rest are still in the order of first release): live projection is upsert in release order, and the journal port has been
 * After lining up, the two roads merge into the same sequence here.
 */
function mergeArtifacts(
  live: readonly WorkflowRunArtifactSummary[] | undefined,
  journal: readonly WorkflowRunArtifact[] | undefined,
): readonly WorkflowRunArtifactView[] {
  return orderArtifactsPrimaryFirst(mergeArtifactSources(live, journal));
}

function mergeArtifactSources(
  live: readonly WorkflowRunArtifactSummary[] | undefined,
  journal: readonly WorkflowRunArtifact[] | undefined,
): readonly WorkflowRunArtifactView[] {
  if (live === undefined) {
    return journal === undefined ? [] : journal.map(viewFromJournal);
  }
  const byId = new Map((journal ?? []).map((record) => [record.id, record] as const));
  const merged = live.map((summary) => {
    const record = byId.get(summary.id);
    if (record === undefined) return viewFromSummary(summary);
    byId.delete(summary.id);
    // The version number of live projection is updated (journal query may be one release behind); spec / versions are only available in journal.
    // `itemCount` also activates the projection: it is a refresh signal, one beat behind will draw one less point.
    return {
      ...viewFromJournal(record),
      ...viewFromSummary(summary),
      ...(record.versions.length === 0 ? {} : { versions: record.versions }),
      ...(record.spec === undefined ? {} : { spec: record.spec }),
      ...(record.sourcePath === undefined ? {} : { sourcePath: record.sourcePath }),
      ...(record.description === undefined ? {} : { description: record.description }),
    } satisfies WorkflowRunArtifactView;
  });
  return [...merged, ...[...byId.values()].map(viewFromJournal)];
}

/**
 * A product list for a workflow run.
 *
 * ```
 * Live projection workflowRuns[].artifacts ─┐
 *   (fresh, no spec, upper bound 32) ├─▶ merge ─▶ artifacts[]
 * journal workflowRunArtifacts ───┘
 *   (Complete, including versions + spec)
 * ```
 *
 * The journal query is issued in both cases: when live projection is present, it is used to supplement spec / versions (the Kanban board does not have spec
 * can't be drawn), it's the only source in the absence of living projections (cold recovery / eliminated by the 8-run cap). The trigger for rechecking is summary
 * **Shape signature** changes, not array reference - see `summariesSignature`.
 */
export function useWorkflowRunArtifacts(options: {
  sessionId: string;
  runId: string;
  /**
   * A summary of the products of this run in the live projection. `undefined` = run is not in the live projection (at this time `source` is journal);
   * Empty array = run present and zero products. The semantics of the two are different, and the caller should not collapse the former into the latter.
   */
  live?: readonly WorkflowRunArtifactSummary[];
  enabled?: boolean;
}): WorkflowRunArtifactsViewState {
  const { workflowRunArtifacts } = useV4Conversation();
  const [journal, setJournal] = useState<readonly WorkflowRunArtifact[] | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Request version number: Late responses after switching runs/switching sessions must be discarded and must not pollute the list of new runs.
  const requestVersionRef = useRef(0);

  const enabled =
    options.enabled !== false && options.sessionId.length > 0 && options.runId.length > 0;
  const signature = summariesSignature(options.live);
  const { sessionId, runId } = options;

  const fetchArtifacts = useCallback(async () => {
    const requestVersion = ++requestVersionRef.current;
    setLoading(true);
    setError(null);
    try {
      const result = await workflowRunArtifacts({ sessionId, runId });
      if (requestVersion !== requestVersionRef.current) return;
      setJournal(result.artifacts);
      setUnavailable(false);
      setLoading(false);
    } catch (caught) {
      if (requestVersion !== requestVersionRef.current) return;
      setLoading(false);
      if (isWorkflowRunArtifactsCapabilityMissing(caught)) {
        // The absence of the ability is not a mistake: the content product cards are still drawn from the live projection, only the Kanban board cannot be drawn.
        setJournal(undefined);
        setUnavailable(true);
        return;
      }
      const message = caught instanceof Error ? caught.message : String(caught);
      logger.warn("[workflow-artifacts] Failed to read product list", {
        error: message,
        runId,
        sessionId,
      });
      setError(message);
    }
  }, [runId, sessionId, workflowRunArtifacts]);

  useEffect(() => {
    // Switch run/switch session: Discard the old run list first and check again. Old product left on the screen is much more dangerous than blank.
    requestVersionRef.current += 1;
    setJournal(undefined);
    setUnavailable(false);
    setError(null);
    if (!enabled) {
      setLoading(false);
      return;
    }
    void fetchArtifacts();
    // The signature is a deliberate dependency: every time a new product appears or a new version with the same ID is released, it must be rechecked, but if `itemCount` changes, it will not be rechecked.
  }, [enabled, fetchArtifacts, signature]);

  return useMemo(
    () => ({
      artifacts: mergeArtifacts(options.live, journal),
      source: options.live === undefined ? "journal" : "live",
      loading,
      unavailable,
      error,
      complete: options.live !== undefined || journal !== undefined,
    }),
    [error, journal, loading, options.live, unavailable],
  );
}
