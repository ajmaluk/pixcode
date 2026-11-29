import type {
  PixCodeSavedWorkflowEntry,
  PixCodeSavedWorkflowMeta,
  PixCodeSavedWorkflowScope,
  PixCodeWorkflowsForRunCandidate,
  PixCodeWorkflowsSaveResult,
} from "@pixcode/shared";
import type { WorkflowRunSavedState } from "@/store/workflowRunSavedStore.js";
import type {
  SavedWorkflowLaunchError,
  SavedWorkflowLaunchTarget,
} from "@/settings/saved-workflows/useSavedWorkflowLauncher.js";

export interface WorkflowRunSaveTarget {
  projectId?: string | null;
  hostId?: string;
  workspacePath: string;
  workspaceIdentity?: string;
  remoteSessionId?: string;
}

export interface WorkflowRunSaveHost extends WorkflowRunSaveTarget {
  sessionId?: string;
  runId: string;
  /** Candidates transcribed from the conversation (`buildWorkflowSaveCandidatesByRunId`). */
  candidates?: readonly PixCodeWorkflowsForRunCandidate[];
  /** Switch to a new session after successful startup; if it is absent, the host will not be able to navigate (mobile phone remote control home page, static rendering). */
  onNavigateToRun?: (target: SavedWorkflowLaunchTarget, sessionId: string) => void;
}

export interface WorkflowRunSaveSubmit {
  name: string;
  scope: PixCodeSavedWorkflowScope;
  meta: PixCodeSavedWorkflowMeta;
  overwrite?: boolean;
}

export interface WorkflowRunSaveController {
  /** The saved workflow (derivation) of this run. `undefined` = Not checked yet. */
  saved: WorkflowRunSavedState | undefined;
  /** The copy that has been saved; absent means none. */
  entry: PixCodeSavedWorkflowEntry | undefined;
  /** The actual parameters run by this run will be used to pre-fill the actual parameter window of "run again". */
  runArgs: Record<string, unknown> | undefined;
  /** The old agent does not have `workflows/save`: only the PixCode path is left in the elastic layer. */
  directSaveUnsupported: boolean;
  /** Remote projects do not give global files: `~` On the agent machine, the hub never reads it. */
  scopeLocked: boolean;
  saving: boolean;
  save: (input: WorkflowRunSaveSubmit) => Promise<PixCodeWorkflowsSaveResult>;
  /** Whether the name has been occupied (pre-detection when inputting the bullet layer); if it cannot be checked, it will be processed as "not occupied", and the final decision will be made by the agent. */
  checkNameTaken: (name: string, scope: PixCodeSavedWorkflowScope) => Promise<boolean>;
  launching: boolean;
  launchError: SavedWorkflowLaunchError | null;
  clearLaunchError: () => void;
  /** "Run again": Press entry to start; the actual parameters default to the ones run this time. */
  launch: (
    entry: PixCodeSavedWorkflowEntry,
    args: Record<string, unknown>,
    target?: WorkflowRunSaveTarget,
  ) => Promise<{ ok: true } | { ok: false; error: SavedWorkflowLaunchError }>;
}
