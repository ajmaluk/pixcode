// The "Save/Run Again" controller shared by the completion card and the run side panel (docs/dynamic-workflow/transcript-and-notifications.md
// "Saving the run, and running it again").
//
// One hook instead of two wirings: the same run must say the same sentence and execute the same command on the card and side board. it's responsible for
//   1. Which saved workflow corresponds to this run (derivation, cached in workflowRunSavedStore);
//   2. "Direct save" = `workflows/save` (acquire the script according to runId, no model round);
//   3. "Run again" = the central launcher (`useSavedWorkflowLauncher`), the actual parameter is the one that was run this time.
// "Let PixCode help me refine and save" is not here: it just hands a user message back to the host to send (stuck in the session, the side panel is in the parent
// session), each host has its own sending path.
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  resolveWorkspaceKey,
  type PixCodeSavedWorkflowEntry,
  type PixCodeSavedWorkflowScope,
} from "@pixcode/shared";
import { useWorkspaceServicesResolution } from "@/hooks/useWorkspaceServices.js";
import {
  selectWorkflowRunSavedState,
  useWorkflowRunSavedStore,
  workflowRunSavedKey,
} from "@/store/workflowRunSavedStore.js";
import { useSavedWorkflowLauncher } from "@/settings/saved-workflows/useSavedWorkflowLauncher.js";

import type {
  WorkflowRunSaveHost,
  WorkflowRunSaveController,
  WorkflowRunSaveSubmit,
  WorkflowRunSaveTarget,
} from "@/project-workflow/contract.js";
export type {
  WorkflowRunSaveHost,
  WorkflowRunSaveController,
  WorkflowRunSaveSubmit,
  WorkflowRunSaveTarget,
} from "@/project-workflow/contract.js";

export function useWorkflowRunSave(host: WorkflowRunSaveHost): WorkflowRunSaveController {
  const { candidates, runId, onNavigateToRun } = host;
  const resolution = useWorkspaceServicesResolution(
    host.workspacePath,
    host.remoteSessionId ?? null,
    host.workspaceIdentity,
  );
  const { rpcReady, services } = resolution;
  const agentService = services.pixcodeAgentService;
  const isRemote = resolution.isRemoteTarget;

  const target = useMemo<WorkflowRunSaveTarget>(
    () => ({
      workspacePath: host.workspacePath,
      ...(host.workspaceIdentity ? { workspaceIdentity: host.workspaceIdentity } : {}),
      ...(resolution.remoteSessionId ? { remoteSessionId: resolution.remoteSessionId } : {}),
    }),
    [host.workspacePath, host.workspaceIdentity, resolution.remoteSessionId],
  );
  const workspaceKey = useMemo(
    () =>
      resolveWorkspaceKey({
        workspacePath: host.workspacePath,
        ...(host.workspaceIdentity ? { workspaceIdentity: host.workspaceIdentity } : {}),
      }),
    [host.workspacePath, host.workspaceIdentity],
  );
  const key = useMemo(
    () => workflowRunSavedKey(workspaceKey, runId, candidates),
    [candidates, runId, workspaceKey],
  );

  const generation = useWorkflowRunSavedStore((state) => state.generation);
  const load = useWorkflowRunSavedStore((state) => state.load);
  const applySaved = useWorkflowRunSavedStore((state) => state.applySaved);
  const saved = useWorkflowRunSavedStore((state) => selectWorkflowRunSavedState(state, key));

  useEffect(() => {
    if (!rpcReady) return;
    // `generation` in dependencies: one invalidation will cause all cards present to be reviewed (saving, deleting, and central refresh will all be invalidated).
    void generation;
    void load(key, () =>
      agentService.findSavedWorkflowForRun({
        ...target,
        runId,
        ...(candidates === undefined || candidates.length === 0 ? {} : { candidates }),
      }),
    );
  }, [agentService, candidates, generation, key, load, rpcReady, runId, target]);

  const [saving, setSaving] = useState(false);
  const save = useCallback(
    async (input: WorkflowRunSaveSubmit) => {
      setSaving(true);
      try {
        const result = await agentService.saveSavedWorkflowFromRun({
          ...target,
          runId,
          name: input.name,
          meta: input.meta,
          scope: input.scope,
          ...(input.overwrite === undefined ? {} : { overwrite: input.overwrite }),
        });
        if (result.ok) {
          // The one you just wrote is immediately put up (the card is turned into "Saved/Run Again"), and the answers to other cards are discarded at the same time.
          applySaved(key, {
            name: result.name,
            description: input.meta.description,
            ...(input.meta.whenToUse === undefined ? {} : { whenToUse: input.meta.whenToUse }),
            ...(input.meta.args === undefined ? {} : { args: input.meta.args }),
            scope: result.scope,
            path: result.path,
          });
        }
        return result;
      } finally {
        setSaving(false);
      }
    },
    [agentService, applySaved, key, runId, target],
  );

  const checkNameTaken = useCallback(
    async (name: string, scope: PixCodeSavedWorkflowScope) => {
      try {
        const result = await agentService.getSavedWorkflow({ ...target, name, scope });
        return result.ok;
      } catch {
        // Detection failures should not prevent saving: the agent will still use `target_exists` to give the final answer.
        return false;
      }
    },
    [agentService, target],
  );

  const launcher = useSavedWorkflowLauncher({
    agentService,
    ...(onNavigateToRun === undefined ? {} : { onNavigate: onNavigateToRun }),
  });
  const launch = useCallback(
    async (
      entry: PixCodeSavedWorkflowEntry,
      args: Record<string, unknown>,
      launchTarget?: WorkflowRunSaveTarget,
    ) => {
      let destination = launchTarget ?? target;
      if (!launchTarget && host.sessionId) {
        if (!services.projectService) throw new Error("project.service-unavailable");
        const binding = await services.projectService.resolveSessionDirectories({
          ...target,
          taskId: host.sessionId,
        });
        destination = { ...target, projectId: binding.projectId };
      }
      const result = await launcher.launch(
        {
          workspacePath: destination.workspacePath,
          ...(destination.workspaceIdentity
            ? { workspaceIdentity: destination.workspaceIdentity }
            : {}),
          ...(destination.remoteSessionId ? { remoteSessionId: destination.remoteSessionId } : {}),
        },
        { name: entry.name, scope: entry.scope, args },
      );
      return result.ok ? { ok: true as const } : { ok: false as const, error: result.error };
    },
    [launcher, target, services.projectService, host.sessionId],
  );

  return {
    saved,
    entry: saved?.entry,
    runArgs: saved?.runArgs,
    directSaveUnsupported: saved?.status === "unsupported",
    scopeLocked: isRemote,
    saving,
    save,
    checkNameTaken,
    launching: launcher.pending,
    launchError: launcher.error,
    clearLaunchError: launcher.clearError,
    launch,
  };
}
