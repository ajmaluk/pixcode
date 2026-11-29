import { useMemo } from "react";
import type { PixCodeAgentWorkspaceTarget } from "@pixcode/services";
import type { AutomationWorkspaceOption } from "@/settings/automationWorkspaceOptions.js";
import type { SavedWorkflowProjectTarget } from "@/settings/saved-workflows/savedWorkflowContract.js";
import type { SavedWorkflowLaunchTarget } from "@/settings/saved-workflows/useSavedWorkflowLauncher.js";

interface SavedWorkflowProjectTargets {
  /** RPC target (including remoteSessionId), for store/service method calls. */
  target: PixCodeAgentWorkspaceTarget;
  /** Project coordinates sent to conversation/open instance: only workspacePath + identity (without remoteSessionId). */
  projectTarget: SavedWorkflowProjectTarget;
  /** Directly started connection coordinates: additionally with remoteSessionId, which determines the conversation connection endpoint and navigation target. */
  launchTarget: SavedWorkflowLaunchTarget;
}

/**
 * Three sets of coordinates used by a project team (all actions are marked with **this project**
 * target). The three only differ in whether they carry remoteSessionId; the reference remains stable when the dependency remains unchanged, for memo / effect to rely on.
 */
export function useSavedWorkflowProjectTargets(
  project: Pick<
    AutomationWorkspaceOption,
    "workspacePath" | "workspaceIdentity" | "projectId" | "hostId"
  >,
  remoteSessionId: string | null,
): SavedWorkflowProjectTargets {
  const target = useMemo<PixCodeAgentWorkspaceTarget>(
    () => ({
      projectId: project.projectId,
      hostId: project.hostId,
      workspacePath: project.workspacePath,
      ...(project.workspaceIdentity?.trim()
        ? { workspaceIdentity: project.workspaceIdentity }
        : {}),
      ...(remoteSessionId ? { remoteSessionId } : {}),
    }),
    [
      project.projectId,
      project.hostId,
      project.workspacePath,
      project.workspaceIdentity,
      remoteSessionId,
    ],
  );
  const projectTarget = useMemo<SavedWorkflowProjectTarget>(
    () => ({
      projectId: project.projectId,
      hostId: project.hostId,
      workspacePath: project.workspacePath,
      ...(project.workspaceIdentity ? { workspaceIdentity: project.workspaceIdentity } : {}),
    }),
    [project.projectId, project.hostId, project.workspacePath, project.workspaceIdentity],
  );
  const launchTarget = useMemo<SavedWorkflowLaunchTarget>(
    () => ({
      projectId: project.projectId,
      hostId: project.hostId,
      workspacePath: project.workspacePath,
      ...(project.workspaceIdentity ? { workspaceIdentity: project.workspaceIdentity } : {}),
      ...(remoteSessionId ? { remoteSessionId } : {}),
    }),
    [
      project.projectId,
      project.hostId,
      project.workspacePath,
      project.workspaceIdentity,
      remoteSessionId,
    ],
  );
  return { target, projectTarget, launchTarget };
}
