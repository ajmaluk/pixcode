import { useCallback, useEffect, useMemo } from "react";
import type { ICommandsService } from "@pixcode/services";
import { useCommandsStore } from "@/store/commandsStore.js";
import type {
  CommandAgentSource,
  CommandConfig,
  CommandCreateParams,
  CommandDeleteParams,
  CommandSetEnabledParams,
  CommandUpdateParams,
} from "@pixcode/shared";

interface UseCommandsOptions {
  // service was implicitly taken from useServices(), and workspacePath was passed in by the caller according to Scope target.
  // Then B's path will be sent to A's remote host. Changed to required, the caller will parse and inject according to target.
  commandsService: ICommandsService;
  workspacePath?: string;
  workspaceIdentity?: string;
  /** The authority of the remote "user"; two devices in the same home are only distinguished by it. */
  cacheAuthorityKey?: string;
  enabled?: boolean;
}

export function useCommands(options: UseCommandsOptions) {
  const {
    commandsService,
    workspacePath,
    workspaceIdentity,
    cacheAuthorityKey,
    enabled = true,
  } = options;

  const commands = useCommandsStore((state) => state.commands);
  const userCommands = useCommandsStore((state) => state.userCommands);
  const pluginCommands = useCommandsStore((state) => state.pluginCommands);
  const capability = useCommandsStore((state) => state.capability);
  const loading = useCommandsStore((state) => state.loading);
  const error = useCommandsStore((state) => state.error);
  const operatingCommandId = useCommandsStore((state) => state.operatingCommandId);
  const loadedWorkspacePath = useCommandsStore((state) => state.loadedWorkspacePath);
  const loadedWorkspaceIdentity = useCommandsStore((state) => state.loadedWorkspaceIdentity);
  const loadedAuthorityKey = useCommandsStore((state) => state.loadedAuthorityKey);
  // commandsStore is a singleton, and Scope can switch targets on the same page. When the projection is not yet aligned with the current target
  // The command of the previous host cannot be handed over to the caller for rendering - the filePath of those lines belongs to another host. Once it is
  // delete/toggle will be executed on the host of the current target with the old path. Two remote "users" in the same home
  // If the paths are the same and there is no identity, the authority must be compared again.
  const projectionMatchesTarget =
    (loadedAuthorityKey ?? "") === (cacheAuthorityKey?.trim() || "") &&
    (loadedWorkspaceIdentity?.trim() || loadedWorkspacePath || "") ===
      (workspaceIdentity?.trim() || workspacePath || "");
  const initialize = useCommandsStore((state) => state.initialize);
  const refreshStore = useCommandsStore((state) => state.refresh);
  const createStore = useCommandsStore((state) => state.createCommand);
  const updateStore = useCommandsStore((state) => state.updateCommand);
  const deleteStore = useCommandsStore((state) => state.deleteCommand);
  const toggleStore = useCommandsStore((state) => state.toggleCommand);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    void initialize(workspacePath, commandsService, workspaceIdentity, cacheAuthorityKey);
  }, [enabled, workspacePath, workspaceIdentity, cacheAuthorityKey, commandsService, initialize]);

  const refresh = useCallback(() => refreshStore(commandsService), [commandsService, refreshStore]);

  const createCommand = useCallback(
    (
      config: CommandConfig,
      agentSource?: CommandAgentSource,
      params?: Omit<CommandCreateParams, "config" | "agentSource">,
    ) => createStore({ agentSource, config, ...params }, commandsService),
    [commandsService, createStore],
  );

  const updateCommand = useCallback(
    (params: CommandUpdateParams) => updateStore(params, commandsService),
    [commandsService, updateStore],
  );

  const deleteCommand = useCallback(
    (params: CommandDeleteParams) => deleteStore(params, commandsService),
    [commandsService, deleteStore],
  );

  const toggleCommand = useCallback(
    (params: CommandSetEnabledParams) => toggleStore(params, commandsService),
    [commandsService, toggleStore],
  );

  return useMemo(
    () => ({
      commands,
      userCommands,
      pluginCommands,
      capability,
      loading,
      error,
      operatingCommandId,
      projectionMatchesTarget,
      refresh,
      createCommand,
      updateCommand,
      deleteCommand,
      toggleCommand,
    }),
    [
      commands,
      userCommands,
      pluginCommands,
      capability,
      loading,
      error,
      operatingCommandId,
      projectionMatchesTarget,
      refresh,
      createCommand,
      updateCommand,
      deleteCommand,
      toggleCommand,
    ],
  );
}
