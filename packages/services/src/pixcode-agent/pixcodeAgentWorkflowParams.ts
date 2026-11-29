import type {
  PixCodeSavedWorkflowMeta,
  PixCodeSavedWorkflowScope,
  PixCodeWorkflowsForRunCandidate,
} from "@pixcode/shared";
import type { PixCodeAgentWorkspaceTarget } from "./pixcodeAgentPluginParams.js";

// GUI hub for saved workflows: five workspace-level, session-less methods.
// The same path as the Skill catalog (workspace agent client), without going through the independent plug-in management process - the file is in
// In the workspace, when using the remote workspace, scan the remote directory in the remote agent process.
//
// Global workflow: `scope: "global"` when the file falls on the agent machine
// `~/.pixcode/workflows/`. The caller can omit the workspace - in this case the services layer chooses the **carrier runtime**
// (Active local runtime → management plane workspace), the protocol processor does not read the workspace path for global files.
// Actions within the project group still have their own workspace (both a running target and a carrier), so a union is used below:
// Either bring workspace (scope is optional, default is project), or only `scope: "global"` (workspace is optional).
export type PixCodeAgentSavedWorkflowTarget =
  | (PixCodeAgentWorkspaceTarget & { scope?: PixCodeSavedWorkflowScope })
  | ({ scope: "global" } & Partial<PixCodeAgentWorkspaceTarget>);

export type PixCodeAgentListSavedWorkflowsParams = PixCodeAgentSavedWorkflowTarget;

export type PixCodeAgentGetSavedWorkflowParams = PixCodeAgentSavedWorkflowTarget & {
  name: string;
};

export type PixCodeAgentUpdateSavedWorkflowMetaParams = PixCodeAgentSavedWorkflowTarget & {
  name: string;
  meta: PixCodeSavedWorkflowMeta;
};

export type PixCodeAgentDeleteSavedWorkflowParams = PixCodeAgentSavedWorkflowTarget & {
  name: string;
};

export type PixCodeAgentListSavedWorkflowRunsParams = PixCodeAgentSavedWorkflowTarget & {
  /** As long as run is under this workflow name; the default is all (under this scope). */
  name?: string;
  /** [1, 50]; Server-side clamping. */
  limit: number;
};

// workflows/move: Move the global file back to the project file,
// **This is the only way**. `workspace`
// Required, it is both the carrier and the target project selected by "Move to Project..."; the same machine and user will not overwrite the existing target.
export type PixCodeAgentMoveSavedWorkflowParams = PixCodeAgentWorkspaceTarget & {
  name: string;
};

// Complete the "direct save" and "saved" determination of the card (docs/dynamic-workflow/transcript-and-notifications.md
// "Saving the run, and running it again"). Both of them **must bring workspace**, and global files are no exception: they need to be saved
// The script is in the journal of that agent, and the carrier cannot use services to select a local runtime.
export type PixCodeAgentSaveSavedWorkflowFromRunParams = PixCodeAgentWorkspaceTarget & {
  /** The run to be saved; the script takes the copy it actually executed. */
  runId: string;
  name: string;
  meta: PixCodeSavedWorkflowMeta;
  /** Default `project`. */
  scope?: PixCodeSavedWorkflowScope;
  /** Only pass true if the override warning has been shown to the user. */
  overwrite?: boolean;
};

export type PixCodeAgentFindSavedWorkflowForRunParams = PixCodeAgentWorkspaceTarget & {
  runId: string;
  /** Candidates transcribed from the conversation (the model has saved and claimed this run); up to 8, which will be parsed again by the agent. */
  candidates?: readonly PixCodeWorkflowsForRunCandidate[];
};
