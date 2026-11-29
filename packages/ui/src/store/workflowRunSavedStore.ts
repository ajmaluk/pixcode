// Read cache of "Which saved workflow does this run correspond to" (docs/dynamic-workflow/transcript-and-notifications.md
// "Which workflow a run is saved as").
//
// The decision resides in the agent (`workflows/forRun`): the two facts - the run's journal record and the definition on disk - are there,
// There is nothing written on the card. This is just a cache: the completion card is hung in the virtual list, and it is re-hanged once after scrolling. It cannot be re-hanged every time.
// Send an RPC. The same rule as the central read cache (savedWorkflowStore): the disk is still the only authority, and all changes will be invalidated.
import { create } from "zustand";
import type {
  PixCodeSavedWorkflowEntry,
  PixCodeWorkflowsForRunCandidate,
  PixCodeWorkflowsForRunResult,
} from "@pixcode/shared";
import { logger } from "@/logger.js";

/**
 * `unsupported` is a **capability** not a bug: the old agent does not have this method at all (JSON-RPC-32601),
 * Accordingly, the card only leaves the path "Let PixCode help me refine and save". All other failures will be handled as `error` - not being able to find out does not mean that it was not saved.
 * Therefore, the card does not draw a chip or "Run Again" at this time, but "Save" can still be clicked.
 */
export type WorkflowRunSavedStatus = "loading" | "ready" | "unsupported" | "error";

export interface WorkflowRunSavedState {
  status: WorkflowRunSavedStatus;
  /** Definition of hit; absence means that there is no corresponding saved workflow for this run. */
  entry?: PixCodeSavedWorkflowEntry;
  match?: PixCodeWorkflowsForRunResult["match"];
  /** The actual parameters used in this run will be used to pre-fill the actual parameter window in "Run again". */
  runArgs?: Record<string, unknown>;
}

/** JSON-RPC "Method does not exist": The ability detection of the old agent relies on it (the hub uses -32602 to distinguish the old scope, the same precedent). */
const METHOD_NOT_FOUND = -32601;

interface WorkflowRunSavedStoreState {
  /** Invalidate generation (invalidate increment): hook it and put it into the dependency, and invalidate it once so that all cards present can be rechecked. */
  generation: number;
  byKey: Record<string, WorkflowRunSavedState>;
  load: (key: string, loader: () => Promise<PixCodeWorkflowsForRunResult>) => Promise<void>;
  /**
   * The one you just wrote: This card will be turned over immediately (retaining the actual parameters that have been found), and the rest will be invalid and re-checked - the same name will be covered
   * It may also change the answer of other runs (the rule hit by name).
   */
  applySaved: (key: string, entry: PixCodeSavedWorkflowEntry) => void;
  /** Invalid after saving/delete/hub refresh: recheck next rendering. */
  invalidate: () => void;
  reset: () => void;
}

const inFlight = new Map<string, Promise<void>>();

function extractErrorCode(error: unknown): number | null {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "number" ? code : null;
}

export const useWorkflowRunSavedStore = create<WorkflowRunSavedStoreState>((set, get) => ({
  generation: 0,
  byKey: {},
  async load(key, loader) {
    const current = inFlight.get(key);
    if (current) return current;
    // Don’t ask anymore if you have already concluded: every projection update of the row window will rebuild the candidate list (new array, same content), the effect of the card is therefore
    // Frequent reruns - Not to stop here, every beat of the streaming output will issue an RPC to each completion card on the screen.
    // Conclusions are only invalidated by invalidate (save, delete, hub refresh); candidates changing is another key.
    if (get().byKey[key] !== undefined) return;
    set((state) => ({
      byKey: { ...state.byKey, [key]: { ...state.byKey[key], status: "loading" } },
    }));
    // The code that issued the moment: when the invalidation occurred in flight, the answer that came back was to invalidate the fact of the previous**, throw it away,
    // Let the next rendering be rechecked according to the new generation (otherwise the copy just deleted by the hub will be written back to the card with a late answer).
    const issuedAt = get().generation;
    const request = loader()
      .then((result) => {
        if (get().generation !== issuedAt) return;
        set((state) => ({
          byKey: {
            ...state.byKey,
            [key]: {
              status: "ready",
              ...(result.entry === undefined ? {} : { entry: result.entry }),
              ...(result.match === undefined ? {} : { match: result.match }),
              ...(result.runArgs === undefined ? {} : { runArgs: result.runArgs }),
            },
          },
        }));
      })
      .catch((error: unknown) => {
        if (get().generation !== issuedAt) return;
        const unsupported = extractErrorCode(error) === METHOD_NOT_FOUND;
        if (!unsupported) {
          logger.warn("[workflowRunSavedStore] Failed to query the saved workflow of this run", {
            error: error instanceof Error ? error.message : String(error),
          });
        }
        set((state) => ({
          byKey: { ...state.byKey, [key]: { status: unsupported ? "unsupported" : "error" } },
        }));
      })
      .finally(() => {
        if (inFlight.get(key) === request) inFlight.delete(key);
      });
    inFlight.set(key, request);
    return request;
  },
  applySaved(key, entry) {
    inFlight.clear();
    // Invalidating first and then discarding this one will cause it to be discarded (invalidate clears the entire table), and the card will flash back to "save" before being rechecked;
    // So two things are done in one set: the algebra is incremented and other cards are rechecked, and this card is left with the answer and will not be rechecked again.
    set((state) => ({
      generation: state.generation + 1,
      byKey: { [key]: { ...state.byKey[key], status: "ready", entry } },
    }));
  },
  invalidate() {
    inFlight.clear();
    // Clear the entire table instead of just one key: one save may also affect other runs with the same name (the rule hit by name),
    // The magnitude of this table is "the number of completed cards on the screen", and the cost of rechecking is far less than a card that says the wrong thing.
    set((state) => ({ generation: state.generation + 1, byKey: {} }));
  },
  reset() {
    inFlight.clear();
    useWorkflowRunSavedStore.setState({ generation: 0, byKey: {} });
  },
}));

/** Cache key: workspace + run + candidate signature. If the candidate has changed (it was just saved once in the dialogue), it is another problem and must be rechecked. */
export function workflowRunSavedKey(
  workspaceKey: string,
  runId: string,
  candidates: readonly PixCodeWorkflowsForRunCandidate[] | undefined,
): string {
  const signature = (candidates ?? [])
    .map((candidate) => `${candidate.scope ?? ""}:${candidate.name}`)
    .join(",");
  return `${workspaceKey}\u0000${runId}\u0000${signature}`;
}

export function selectWorkflowRunSavedState(
  state: WorkflowRunSavedStoreState,
  key: string | null,
): WorkflowRunSavedState | undefined {
  return key === null ? undefined : state.byKey[key];
}

/**For testing purposes. */
export function resetWorkflowRunSavedStoreForTests(): void {
  useWorkflowRunSavedStore.getState().reset();
}
