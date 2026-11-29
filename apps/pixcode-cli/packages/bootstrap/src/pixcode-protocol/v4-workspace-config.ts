// v4 workspace-config only hosts workspace presentation; model candidates and preferences are determined by the target Host
// Provided by ModelSelectionView, a second model directory cannot be created reversely from live Session settings.
import { getPixCodeAgentModeSelectOptions, normalizeAvailablePixCodeMode } from "@pixcode/shared";
import type { PixCodeSessionSettingsState, PixCodeSlashCommand } from "@pixcode/shared";
import type { WorkspaceConfigState } from "@pixcode/shared/pixcode-protocol-v4";
import { mapSessionSettings } from "./mapper.js";
import { listProtocolSlashCommands } from "./slash-commands.js";
import type { PixCodeProtocolAgentServerContext } from "./server-types.js";

/** Session settings only project non-model workspace mode and slash commands. */
export function toV4WorkspaceConfigState(
  settings: PixCodeSessionSettingsState,
  slashCommands: readonly PixCodeSlashCommand[],
): WorkspaceConfigState {
  return {
    configOptions: [
      {
        id: "mode",
        name: "Mode",
        category: "mode",
        type: "select",
        currentValue: normalizeAvailablePixCodeMode(settings.mode.current),
        options: getPixCodeAgentModeSelectOptions(),
      },
    ],
    slashCommands: slashCommands.map((command) => ({
      name: command.name,
      description: command.description,
      ...(command.inputHint !== undefined ? { inputHint: command.inputHint } : {}),
      ...(command.source !== undefined ? { source: command.source } : {}),
    })),
  };
}

/**
 * Seed when subscribing: only take the live session fast path (mapSessionSettings is read directly into the app).
 * Deliberately not building a temporary app—the host starts preheating and preemptively reads the workspace presentation when there is no active session.
 * Create a temporary app and hold the protocol channel on MCP close (see comments for desktop warmUpPixCodeAgent).
 * Returns null (empty directory seed) when there is no registered session; the model selection directory is determined by the Host's own process Registry View
 * Provided, this session protocol only releases task-level configuration after a live session occurs.
 */
export async function buildLiveWorkspaceConfigStateV4(
  context: PixCodeProtocolAgentServerContext,
  workspaceId: string,
): Promise<WorkspaceConfigState | null> {
  const record = Array.from(context.sessions.values()).find(
    (candidate) => candidate.workspace.workspaceKey === workspaceId,
  );
  if (!record) return null;
  const settings = await mapSessionSettings(record.app);
  const slashCommands = await listProtocolSlashCommands({
    // The gray gate is the workspace-level fact determined by the Host, and the directory is equipped with a read process cache.
    dynamicWorkflowEnabled: context.appRuntimePreferences.dynamicWorkflowEnabled,
    env: context.deps.env,
    logger: context.logger,
    pluginPreparation: context.deps?.pluginPreparation,
    pluginDiscovery: context.deps?.pluginDiscovery,
    workspaceIdentity: record.workspace.workspaceIdentity,
    remoteSessionId: record.workspace.remoteSessionId,
    workingDirectory: record.workspace.workspacePath,
  });
  return toV4WorkspaceConfigState(settings, slashCommands);
}
