import { useCallback } from "react";
import type { PixCodeSavedWorkflowRun } from "@pixcode/shared";
import type {
  SavedWorkflowsOpenArtifactParams,
  SavedWorkflowsOpenRunParams,
} from "@/settings/saved-workflows/savedWorkflowContract.js";

/** The project to which a row of running records belongs (the project file is constant, and the global file is checked by `run.cwd`). */
export interface SavedWorkflowRunOpenTarget {
  workspacePath: string;
  workspaceIdentity?: string;
}

/**
 * Two "open" gates and argument structures on the hub's running history line.
 *
 * ⚠ Terminology: The artifact here is the output of the script published to the user via `artifact.*`, not the top-level return value of the script.
 *
 * Create a hook instead of writing it in two groups: The only difference between the project file and the global file is **how to calculate the target project**
 * (The former is constant, and the latter is checked by `run.cwd` to check the opened project), and the criteria of the two doors must be consistent - when they are written once each,
 * "The product does not require toolCallId" will naturally be written in one place as "the same as viewing the instance".
 *
 * ```
 *                       parentSessionId? toolCallId? Project can be opened?
 * "View Instance" Required Required Required
 * Product chip required — required
 * ```
 *
 * `toolCallId` only serves the static cause-and-effect diagram in the run details page (it is hung on the CreateWorkflow tool line
 * display). The product tab does not draw pictures, so the product can still be opened when the old row is missing `toolCallId`.
 */
export function useSavedWorkflowRunOpeners(options: {
  /** The project to which this row belongs; returning null means both entries are closed (the project corresponding to cwd in the global file is not open). */
  resolveTarget: (run: PixCodeSavedWorkflowRun) => SavedWorkflowRunOpenTarget | null;
  onOpenWorkflowRun?: (params: SavedWorkflowsOpenRunParams) => void;
  onOpenWorkflowArtifact?: (params: SavedWorkflowsOpenArtifactParams) => void;
}): {
  handleOpenRun: (run: PixCodeSavedWorkflowRun, workflowName: string) => void;
  handleOpenArtifact: (run: PixCodeSavedWorkflowRun, artifactId: string) => void;
} {
  const { onOpenWorkflowArtifact, onOpenWorkflowRun, resolveTarget } = options;

  const handleOpenRun = useCallback(
    (run: PixCodeSavedWorkflowRun, workflowName: string) => {
      if (!run.parentSessionId || !run.toolCallId) return;
      const target = resolveTarget(run);
      if (!target) return;
      onOpenWorkflowRun?.({
        sessionId: run.parentSessionId,
        runId: run.runId,
        toolCallId: run.toolCallId,
        workflowName,
        workspacePath: target.workspacePath,
        ...(target.workspaceIdentity ? { workspaceIdentity: target.workspaceIdentity } : {}),
      });
    },
    [onOpenWorkflowRun, resolveTarget],
  );

  const handleOpenArtifact = useCallback(
    (run: PixCodeSavedWorkflowRun, artifactId: string) => {
      if (!run.parentSessionId) return;
      const target = resolveTarget(run);
      if (!target) return;
      // chip payload on line (`PixCodeSavedWorkflowRun.artifacts`) with latest version of `contentType`:
      // In the end, it opens the html product directly into a browser tab. The entire `artifacts` of the old row are missing and one missing key is a degeneracy not an error.
      const artifact = run.artifacts?.find((candidate) => candidate.id === artifactId);
      onOpenWorkflowArtifact?.({
        sessionId: run.parentSessionId,
        runId: run.runId,
        artifactId,
        ...(artifact?.title === undefined ? {} : { title: artifact.title }),
        ...(artifact?.contentType === undefined ? {} : { contentType: artifact.contentType }),
        workspacePath: target.workspacePath,
        ...(target.workspaceIdentity ? { workspaceIdentity: target.workspaceIdentity } : {}),
      });
    },
    [onOpenWorkflowArtifact, resolveTarget],
  );

  return { handleOpenArtifact, handleOpenRun };
}
