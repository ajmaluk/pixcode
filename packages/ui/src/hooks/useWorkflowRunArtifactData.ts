import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { WORKFLOW_ARTIFACT_LIMITS } from "@pixcode/shared/pixcode-protocol-v4";
import type { ArtifactItem } from "@/app-shell/workflow-artifacts/presets/index.js";
import { logger } from "@/logger.js";
import { useV4Conversation } from "@/v4/V4ConversationContext.js";

/**
 * The number of preset kanban boards.
 *
 * Invariant: **Kanban is the projection of journal**. What is read here is that `kind = "report"` and `artifact_id` match
 * journal row, pure function `applyArtifactItems` and then fold them into graphs/tables/tiles/kanban - any surface
 * (Side panel card, full size tab, cold recovery) Get the same image from the same batch of rows.
 *
 * ```
 * Projection artifacts[id].itemCount raised
 *        │ (refresh signal, may count one more - see description of 3a)
 *        ▼
 *  workflowRunArtifactData({ afterSequence: sequence of the last item received })
 *        │
 *        ▼ If hasMore is true, continue turning until it is empty.
 *   items[] append ──▶ applyArtifactItems ──▶ one more point to the polyline
 * ```
 */

/**
 * When `itemCount` rises again during a pull, the maximum number of rounds of pulls required before ending (see `pendingRef`).
 * Each round is an incremental read that "continues from the local end". Normally, it will be emptied in one round.
 */
const MAX_FOLLOW_UP_ROUNDS = 8;

interface WorkflowRunArtifactDataState {
  items: readonly ArtifactItem[];
  loading: boolean;
  /** The session does not support product retrieval (old CLI): the Kanban board cannot be drawn, which is different from "no data yet". */
  unavailable: boolean;
  error: string | null;
}

/**
 * The old CLI does not recognize `fields`: its strict schema rejects the entire request, and only zod is left after the error crosses JSON-RPC
 * message (`unrecognized_keys` and key name). Once it is recognized, it returns to retrieve the entire item and try again.
 */
function isFieldsParamUnsupported(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("unrecognized_keys") && message.includes("fields");
}

/**
 * Sessions for `fields` are known not to be recognized (the CLI for the remote workspace may be older than the desktop). Remembered at the module level: every block of the same session
 * Kanban, every time you take the number, you don’t have to hit the rejection again. Keyed by sessionId - one session corresponds to one CLI.
 */
const sessionsWithoutFieldReads = new Set<string>();

/** Stable keys for field path lists: the caller does not re-fetch each time it renders to a new array. */
const FIELD_KEY_SEPARATOR = "\u0000";

/** The criterion for capability absence is the same as `useWorkflowRunArtifacts`: only message is reliable after crossing JSON-RPC. */
function isWorkflowRunArtifactDataCapabilityMissing(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("capabilityUnsupported") || message.includes("ArtifactItems");
}

function emptyState(): WorkflowRunArtifactDataState {
  return { items: [], loading: false, unavailable: false, error: null };
}

export function useWorkflowRunArtifactData(options: {
  sessionId: string;
  runId: string;
  artifactId: string;
  /**
   * Refresh signal = `itemCount` of this id in the projection. Lifting is an incremental pull; it may count by one more
   * (Intentional choice of 3a records), so it is only used as "maybe more" and never as the number of entries - the real number of entries is
   * `items.length`.
   */
  itemCount?: number;
  enabled?: boolean;
  /**
   * The field paths (`artifactPresetFieldPaths`) that Kanban will read. If you give it, it will only let the CLI fetch these fields. One piece is 1 MiB.
   * The item will not be entered into the renderer in its entirety; the entire item will be taken by default.
   */
  fields?: readonly string[];
}): WorkflowRunArtifactDataState {
  const { workflowRunArtifactData } = useV4Conversation();
  const [state, setState] = useState<WorkflowRunArtifactDataState>(emptyState);
  const requestVersionRef = useRef(0);
  const inFlightRef = useRef(false);
  /** A new refresh signal came during a pull: a make-up pull is required before the end, otherwise the last point will never appear. */
  const pendingRef = useRef(false);
  /**
   * The `sequence` of the last item received - the cursor for incremental reading.
   *
   * Deliberately use ref instead of reading from the end of `state.items`: after `setState`, `state` will not be rendered until the next time
   * Just updated, and the supplementary pull occurs in the same async function. Reading state will get the end of the previous round and replace the same paragraph.
   * sequence is appended twice.
   */
  const cursorRef = useRef<number | undefined>(undefined);
  /**
   * The `itemCount` that was last used to continue pulling. `undefined` = The baseline has not been determined for this round (mounting/just cutting the product),
   * The fetching of that frame is re-fetched, and the incremental effect only records the baseline and exits - otherwise, every time a board is mounted, it will be in vain.
   * An incremental query must return empty.
   */
  const lastDrainedCountRef = useRef<number | undefined>(undefined);

  const { artifactId, runId, sessionId } = options;
  const fieldsKey = options.fields?.join(FIELD_KEY_SEPARATOR);
  const fields = useMemo(() => fieldsKey?.split(FIELD_KEY_SEPARATOR), [fieldsKey]);
  const enabled =
    options.enabled !== false && sessionId.length > 0 && runId.length > 0 && artifactId.length > 0;

  /**
   * Scroll all the way from cursor to empty. `replace` is a complete retrieval (cut product/cut run), and `append` is incremental append.
   *
   * Single flight door (`inFlightRef`): It is normal for `itemCount` to be raised during a pull (the script reports once per round),
   * Reentrancy causes the same sequence to be appended twice. The time that was blocked is not discarded, but recorded in `pendingRef`.
   * Make up for the current run before the end - otherwise the **last** report of a run will never be drawn.
   * (There will be no more `itemCount` changes after it to trigger the next pull).
   */
  const drain = useCallback(
    async (mode: "replace" | "append") => {
      if (!enabled) return;
      if (inFlightRef.current) {
        pendingRef.current = true;
        return;
      }
      inFlightRef.current = true;
      const requestVersion = ++requestVersionRef.current;
      setState((current) => ({ ...current, loading: true, error: null }));
      try {
        let round = 0;
        let currentMode = mode;
        for (;;) {
          pendingRef.current = false;
          const collected: ArtifactItem[] = [];
          let cursor = currentMode === "append" ? cursorRef.current : undefined;
          // Keep scrolling until the storage layer says there are no more storage layers. Before the repair, the maximum number of pages here (3,200 items) was 16: the upper limit of report is still
          // When the number was 256, it was an insurance against an endless loop. After the upper limit was raised to 65,536, it became a silent cut-off.
          // For a run with 5,000 tags, the Kanban board will always draw only the first 3,200 items, and the itemCount will not change after that.
          // to trigger the continuation pull. The anti-infinite loop is changed to "the cursor must advance" to ensure that the page stops before the cursor becomes larger.
          for (;;) {
            const request = {
              sessionId,
              runId,
              artifactId,
              ...(cursor === undefined ? {} : { afterSequence: cursor }),
              limit: WORKFLOW_ARTIFACT_LIMITS.defaultItemsPerPage,
            };
            const withFields = fields !== undefined && !sessionsWithoutFieldReads.has(sessionId);
            let result;
            try {
              result = await workflowRunArtifactData(withFields ? { ...request, fields } : request);
            } catch (caught) {
              if (!withFields || !isFieldsParamUnsupported(caught)) throw caught;
              sessionsWithoutFieldReads.add(sessionId);
              logger.info(
                "[workflow-artifacts] CLI does not support fetching only fields and returns to fetching the entire entry.",
                { sessionId },
              );
              result = await workflowRunArtifactData(request);
            }
            if (requestVersion !== requestVersionRef.current) return;
            collected.push(...result.items);
            const lastSequence = result.items.at(-1)?.sequence;
            const advanced =
              lastSequence !== undefined && (cursor === undefined || lastSequence > cursor);
            if (lastSequence !== undefined) cursor = lastSequence;
            if (!result.hasMore || !advanced) break;
          }
          if (requestVersion !== requestVersionRef.current) return;
          cursorRef.current = cursor;
          const settledMode = currentMode;
          setState((current) => ({
            items: settledMode === "replace" ? collected : [...current.items, ...collected],
            loading: false,
            unavailable: false,
            error: null,
          }));
          round += 1;
          if (!pendingRef.current || round >= MAX_FOLLOW_UP_ROUNDS) break;
          currentMode = "append";
        }
      } catch (caught) {
        if (requestVersion !== requestVersionRef.current) return;
        if (isWorkflowRunArtifactDataCapabilityMissing(caught)) {
          setState((current) => ({
            items: mode === "replace" ? [] : current.items,
            loading: false,
            unavailable: true,
            error: null,
          }));
          return;
        }
        const message = caught instanceof Error ? caught.message : String(caught);
        logger.warn("[workflow-artifacts] Failed to read kanban entries", {
          artifactId,
          error: message,
          runId,
          sessionId,
        });
        setState((current) => ({ ...current, loading: false, error: message }));
      } finally {
        inFlightRef.current = false;
        pendingRef.current = false;
      }
    },
    [artifactId, enabled, fields, runId, sessionId, workflowRunArtifactData],
  );

  // Cut product / cut run / from off to on: empty first and then retake the whole part. Points from other Kanban boards must not remain on this canvas.
  useEffect(() => {
    requestVersionRef.current += 1;
    cursorRef.current = undefined;
    lastDrainedCountRef.current = undefined;
    setState(emptyState());
    if (!enabled) return;
    void drain("replace");
  }, [drain, enabled]);

  // Increment: `itemCount` will continue to be pulled when raised.
  //
  // There is no such thing as "If there is no local one, it will not be pulled": one is declared at the top of the script, and will be reported every round thereafter.
  // The dashboard that feeds data is empty at the moment it is mounted. Blocking it with an empty criterion means that it will never be able to draw the first point.
  // When mounting, the repeated trigger is swallowed by the single flight door (the retrieval effect runs first and has already occupied the door).
  const itemCount = options.itemCount ?? 0;
  useEffect(() => {
    if (!enabled) return;
    // The first frame of this round: the entire retrieval is running, only the baseline is recorded here. The declaration order of effects ensures that the one that is retrieved runs first.
    if (lastDrainedCountRef.current === undefined) {
      lastDrainedCountRef.current = itemCount;
      return;
    }
    if (itemCount === lastDrainedCountRef.current) return;
    lastDrainedCountRef.current = itemCount;
    void drain("append");
  }, [drain, enabled, itemCount]);

  return useMemo(() => state, [state]);
}
