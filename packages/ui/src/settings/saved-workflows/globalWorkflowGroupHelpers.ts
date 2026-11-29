// Pure logic for global workflow groups. Split files with components to hold max-lines 400,
// It is also convenient for single testing of these judgments without React.
import { resolveWorkspaceKey, type PixCodeSavedWorkflowRun } from "@pixcode/shared";
import type { PixCodeAgentSavedWorkflowTarget } from "@pixcode/services";
import type { AutomationWorkspaceOption } from "@/settings/automationWorkspaceOptions.js";
import type { SavedWorkflowProjectTarget } from "@/settings/saved-workflows/savedWorkflowContract.js";
import type { SavedWorkflowRunProject } from "@/settings/saved-workflows/SavedWorkflowRunHistoryPanel.js";

/** RPC carrier constants of global files: without workspace, services layer selects local runtime. */
export const GLOBAL_SAVED_WORKFLOW_TARGET: PixCodeAgentSavedWorkflowTarget = { scope: "global" };

/** Take the last segment of the path (spanning `/` and `\\`) and label the running line of the unopened project. */
function basenameOfPath(path: string): string {
  return (
    path
      .replace(/[\\/]+$/u, "")
      .split(/[\\/]/u)
      .filter(Boolean)
      .pop() ?? path
  );
}

/** The placement point of "Revise"/"Create through dialogue": the active local project, if it is not in the candidate, then the first local project; if there is neither, it will be null. */
export function resolveGlobalActionTarget(
  localProjects: readonly AutomationWorkspaceOption[],
  activeProjectKey: string | null,
): SavedWorkflowProjectTarget | null {
  const active = localProjects.find((project) => resolveWorkspaceKey(project) === activeProjectKey);
  const target = active ?? localProjects[0];
  if (!target) return null;
  return {
    projectId: target.projectId,
    hostId: target.hostId,
    workspacePath: target.workspacePath,
    ...(target.workspaceIdentity ? { workspaceIdentity: target.workspaceIdentity } : {}),
  };
}

/** Which open local project the run line's cwd hits (compares verbatim with absolute paths). */
export function findProjectByCwd(
  localProjects: readonly AutomationWorkspaceOption[],
  cwd: string | undefined,
): AutomationWorkspaceOption | null {
  if (!cwd) return null;
  return localProjects.find((project) => project.workspacePath === cwd) ?? null;
}

/**
 * The project column of each row of the running history of the details page (the global file spans cwd): cwd hits the opened project → the project label and can "View Instance";
 * Otherwise, `basename(cwd)` will be used as the base name, the full path will be used to hang the title, and "View Instance" will not be available; old rows without cwd will not draw item columns.
 */
export function buildGlobalRunProjectResolver(
  localProjects: readonly AutomationWorkspaceOption[],
): (run: PixCodeSavedWorkflowRun) => SavedWorkflowRunProject | null {
  return (run) => {
    if (!run.cwd) return null;
    const project = findProjectByCwd(localProjects, run.cwd);
    if (project) {
      return { label: project.label, title: run.cwd, canOpen: true };
    }
    return { label: basenameOfPath(run.cwd), title: run.cwd, canOpen: false };
  };
}
