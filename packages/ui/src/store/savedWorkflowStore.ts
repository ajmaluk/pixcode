// Saved workflow hub's read cache.
// Sharded by workspaceKey; disk is still the only authority (invariant 2) - the cache only serves re-renders within the same page,
// Always `bypass` refresh after changes (same lesson for skillStore: reusing in-flight Promise will get old scans).
import { create } from "zustand";
import {
  resolveWorkspaceKey,
  type PixCodeSavedWorkflowEntry,
  type PixCodeSavedWorkflowInvalidEntry,
  type PixCodeSavedWorkflowRun,
  type PixCodeWorkflowsListResult,
} from "@pixcode/shared";
import type { IPixCodeAgentService, PixCodeAgentSavedWorkflowTarget } from "@pixcode/services";
import { logger } from "@/logger.js";
import { useWorkflowRunSavedStore } from "@/store/workflowRunSavedStore.js";

/** The maximum number of runs on a page is used to calculate the "last run"; the active workflow of a project rarely exceeds this number. */
const SAVED_WORKFLOW_RUNS_PAGE = 50;

/**
 * Declaring the output requires: useSavedWorkflowGlobalGroup's return type refers to it, tsc -d requires it to be named;
 * knip cannot see this usage, so it is marked public.
 * @public
 */
export interface SavedWorkflowWorkspaceState {
  entries: PixCodeSavedWorkflowEntry[];
  invalid: PixCodeSavedWorkflowInvalidEntry[];
  runs: PixCodeSavedWorkflowRun[];
  /** The scanned directory (local absolute path), the global group watches accordingly; it is null when it is not loaded or the list is not returned. */
  dir: string | null;
  loading: boolean;
  loaded: boolean;
  error: string | null;
  /** JSON-RPC error codes for list calls (fill in if any); the global group uses -32602 to distinguish "old agent not supported" from other errors. */
  errorCode: number | null;
}

const EMPTY_SAVED_WORKFLOW_STATE: SavedWorkflowWorkspaceState = {
  entries: [],
  invalid: [],
  runs: [],
  dir: null,
  loading: false,
  loaded: false,
  error: null,
  errorCode: null,
};

interface SavedWorkflowStoreState {
  byWorkspaceKey: Record<string, SavedWorkflowWorkspaceState>;
  load: (
    target: PixCodeAgentSavedWorkflowTarget,
    agentService: IPixCodeAgentService,
    options?: { bypassCache?: boolean },
  ) => Promise<void>;
}

const inFlight = new Map<string, Promise<void>>();

/**
 * Read cache shard key: global file (`scope:"global"` without workspace)
 * Use the fixed key `"global"` - it is cross-project, self-selected by services, and should not be confused with any project's workspaceKey;
 * Project files are still fragmented by `resolveWorkspaceKey`.
 */
function savedWorkflowStoreKey(target: PixCodeAgentSavedWorkflowTarget): string {
  if (target.scope === "global" && !target.workspacePath) return "global";
  return resolveWorkspaceKey({
    workspacePath: target.workspacePath ?? "",
    ...(target.workspaceIdentity ? { workspaceIdentity: target.workspaceIdentity } : {}),
  });
}

/** Get the JSON-RPC code from the thrown error (ChannelClient retains error.code); if not retrieved, null will be returned. */
function extractErrorCode(error: unknown): number | null {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "number" ? code : null;
}

async function fetchWorkspace(
  target: PixCodeAgentSavedWorkflowTarget,
  agentService: IPixCodeAgentService,
): Promise<{ list: PixCodeWorkflowsListResult; runs: PixCodeSavedWorkflowRun[] }> {
  // The list is parallel to the running history; failure to run the history will not bring down the list (the hub can still read and manage the journal when it is absent).
  const [list, runs] = await Promise.all([
    agentService.listSavedWorkflows(target),
    agentService
      .listSavedWorkflowRuns({ ...target, limit: SAVED_WORKFLOW_RUNS_PAGE })
      .then((result) => result.runs)
      .catch((error: unknown) => {
        logger.warn("[savedWorkflowStore] Failed to pull running history, treated as no record", {
          error: error instanceof Error ? error.message : String(error),
        });
        return [] as PixCodeSavedWorkflowRun[];
      }),
  ]);
  return { list, runs };
}

export const useSavedWorkflowStore = create<SavedWorkflowStoreState>((set) => ({
  byWorkspaceKey: {},
  async load(target, agentService, options = {}) {
    const key = savedWorkflowStoreKey(target);
    if (!options.bypassCache) {
      const current = inFlight.get(key);
      if (current) return current;
    }
    set((state) => ({
      byWorkspaceKey: {
        ...state.byWorkspaceKey,
        [key]: { ...(state.byWorkspaceKey[key] ?? EMPTY_SAVED_WORKFLOW_STATE), loading: true },
      },
    }));
    const request = fetchWorkspace(target, agentService)
      .then(({ list, runs }) => {
        // The hub has just read the disk: invalidated the read cache of "Which workflow was this run saved as" on the completion card?
        // (docs/dynamic-workflow/transcript-and-notifications.md "Which workflow a run is saved as").
        // Deleting/moving/changing metadata in the hub all ends with a refresh, and this line allows those actions to also go to the cards in the dialogue.
        useWorkflowRunSavedStore.getState().invalidate();
        set((state) => ({
          byWorkspaceKey: {
            ...state.byWorkspaceKey,
            [key]: {
              entries: list.workflows,
              invalid: list.invalid,
              runs,
              dir: list.dir,
              loading: false,
              loaded: true,
              error: null,
              errorCode: null,
            },
          },
        }));
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        logger.warn("[savedWorkflowStore] Failed to pull saved workflow", { error: message });
        set((state) => ({
          byWorkspaceKey: {
            ...state.byWorkspaceKey,
            [key]: {
              ...(state.byWorkspaceKey[key] ?? EMPTY_SAVED_WORKFLOW_STATE),
              loading: false,
              loaded: true,
              error: message,
              errorCode: extractErrorCode(error),
            },
          },
        }));
      })
      .finally(() => {
        if (inFlight.get(key) === request) inFlight.delete(key);
      });
    inFlight.set(key, request);
    return request;
  },
}));

export function selectSavedWorkflowState(
  state: SavedWorkflowStoreState,
  target: PixCodeAgentSavedWorkflowTarget | null,
): SavedWorkflowWorkspaceState {
  if (!target) return EMPTY_SAVED_WORKFLOW_STATE;
  return state.byWorkspaceKey[savedWorkflowStoreKey(target)] ?? EMPTY_SAVED_WORKFLOW_STATE;
}

/** For testing: clear the in-flight deduplication table. */
export function resetSavedWorkflowStoreForTests(): void {
  inFlight.clear();
  useSavedWorkflowStore.setState({ byWorkspaceKey: {} });
}
