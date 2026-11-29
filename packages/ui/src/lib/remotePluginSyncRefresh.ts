import type { ICommandsService, ISkillsService, IPixCodeAgentService } from "@pixcode/services";
import { logger } from "@/logger.js";
import { invalidateDeferredDraftSessionForSkillChange } from "@/lib/pixcodeDraftSkillInvalidation.js";
import { refreshSharedSkillStoreForWorkspace } from "@/lib/skillStoreRefresh.js";
import { mergeSlashCommandsAfterCommandRefresh } from "@/settings/pluginSlashCommandRefresh.js";
import { useCommandsStore } from "@/store/commandsStore.js";
import { useMcpStore } from "@/store/mcpStore.js";
import { notifyPluginManagementChange } from "@/store/pluginManagementStoreLoading.js";
import { usePixCodeSessionStore } from "@/store/pixcodeSessionStore.js";

function toMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Re-pull the commands of the remote workspace and write them back to the commandsStore and input box `/` panel (shared after plug-ins and commands are pushed). */
export async function refreshSlashCommandsAfterRemoteSync(params: {
  commandsService: ICommandsService;
  reason: string;
  workspacePath: string;
  workspaceIdentity: string | null;
}): Promise<void> {
  const { commandsService, reason, workspacePath, workspaceIdentity } = params;
  const workspaceIdentityParam = workspaceIdentity ?? undefined;

  try {
    const result = await commandsService.list({
      workspacePath,
      ...(workspaceIdentityParam ? { workspaceIdentity: workspaceIdentityParam } : {}),
    });

    const commandsStore = useCommandsStore.getState();
    // What is refreshed here is the project (without authority); when the store points to the remote "user" with the same path, it belongs to another target and is not written back.
    if (
      commandsStore.workspacePath === workspacePath &&
      commandsStore.workspaceIdentity === workspaceIdentity &&
      commandsStore.authorityKey === null
    ) {
      useCommandsStore.setState({
        commands: result.commands,
        userCommands: result.userCommands,
        pluginCommands: result.pluginCommands,
        capability: result.capability,
        loadedWorkspacePath: workspacePath,
        loadedWorkspaceIdentity: workspaceIdentity,
        loadedAuthorityKey: null,
        loading: false,
        error: null,
      });
    }

    const pixcodeSessionStore = usePixCodeSessionStore.getState();
    const currentSlashCommands = pixcodeSessionStore.getWorkspaceState(
      workspacePath,
      workspaceIdentityParam,
    ).slashCommands;
    // The remote plug-in synchronization portal may not have opened the command settings page, and the commandsStore may not have been initialized yet.
    // The input box `/` panel reads pixcodeSessionStore.slashCommands, so it must be directly
    // Pull commands to the current remote workspace and write back slashCommands. You cannot just refresh the settings page store.
    pixcodeSessionStore.setSlashCommands(
      workspacePath,
      mergeSlashCommandsAfterCommandRefresh(currentSlashCommands, result.commands),
      workspaceIdentityParam,
    );
  } catch (error) {
    const commandsStore = useCommandsStore.getState();
    if (
      commandsStore.workspacePath === workspacePath &&
      commandsStore.workspaceIdentity === workspaceIdentity &&
      commandsStore.authorityKey === null
    ) {
      useCommandsStore.setState({
        loading: false,
        error: toMessage(error),
      });
    }
    logger.warn("[plugins] refresh slash commands after remote plugin sync failed", {
      reason,
      workspaceIdentity,
      workspacePath,
      error: toMessage(error),
    });
  }
}

/**
 * The MCP store is a global singleton that only tracks one current project: it is only reloaded when it is pointing to the workspace.
 * Reason for the bug: ensureLoadedForWorkspace is called for each open project of the device after the data is synchronized and pushed to the plug-in.
 * It will cut the store to the last refreshed item and change the MCP list of the item the user is currently looking at.
 * Fix: Do not switch the current project; the workspace that is not the current project will get the new configuration through normal loading when switching projects.
 *
 * Reason for the bug: After the store's directory service is bound to the target, the source-settings service passed here for push will change the current
 * The project is tied to it, and then the reading and writing of the project no longer uses the project's own services. Correction: Only reread the bound target, do not transfer the service.
 */
export async function reloadMcpStoreIfCurrentWorkspace(params: {
  workspacePath: string;
  workspaceIdentity?: string | null;
}): Promise<void> {
  const { currentProjectPath, currentWorkspaceIdentity } = useMcpStore.getState();
  const workspaceIdentity = params.workspaceIdentity?.trim() || undefined;
  if (
    params.workspacePath !== currentProjectPath ||
    workspaceIdentity !== currentWorkspaceIdentity
  ) {
    return;
  }
  await useMcpStore.getState().loadMcpFromUserDirectory();
}

export async function refreshWorkspacePluginCapabilitiesAfterRemoteSync(params: {
  commandsService: ICommandsService;
  reason: string;
  skillsService: ISkillsService;
  workspaceIdentity?: string | null;
  workspacePath?: string | null;
  pixcodeAgentService: IPixCodeAgentService;
}): Promise<void> {
  const workspacePath = params.workspacePath;
  if (!workspacePath) {
    return;
  }
  const workspaceIdentity = params.workspaceIdentity?.trim() || null;
  const workspaceIdentityParam = workspaceIdentity ?? undefined;
  await invalidateDeferredDraftSessionForSkillChange({
    workspacePath,
    workspaceIdentity: workspaceIdentityParam,
    reason: params.reason,
  });
  await refreshSharedSkillStoreForWorkspace({
    workspacePath,
    workspaceIdentity: workspaceIdentityParam,
    skillsService: params.skillsService,
  });
  await refreshSlashCommandsAfterRemoteSync({
    commandsService: params.commandsService,
    reason: params.reason,
    workspacePath,
    workspaceIdentity,
  });
  await reloadMcpStoreIfCurrentWorkspace({
    workspacePath,
    workspaceIdentity,
  });
  // The synchronization portal may not have global settings turned on; notify all mounted projections by real target.
  notifyPluginManagementChange({
    workspacePath,
    workspaceIdentity,
    authorityKey: null,
    scope: "user",
  });
}
