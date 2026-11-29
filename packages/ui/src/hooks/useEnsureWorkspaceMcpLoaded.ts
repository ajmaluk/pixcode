import { useEffect } from "react";
import { useServices } from "@/hooks/useServices.js";
import { useMcpStore } from "@/store/mcpStore.js";

export function useEnsureWorkspaceMcpLoaded(
  workspaceAbsPath: string,
  workspaceIdentity: string | undefined,
  rpcReady: boolean,
) {
  const services = useServices();

  // Repair instructions: Here, the mcpSyncService of the current tab has been set as the global directory service of the store, and the settings page Scope
  // When other devices are selected, writing still falls to the device where the current tab is located. The directory service now runs with the target
  // ensureLoadedForWorkspace binding, no more global services.
  useEffect(() => {
    if (!rpcReady) {
      // When the remote tab is restored, the App will first get the disconnection agent; if it is immediately
      // Reading the MCP directory only swallowed the disconnection error in the store and did not comply with the workspace.
      // RPC isolation boundaries. Wait for real services to be registered before executing, without caching or replaying across transports.
      return;
    }
    void useMcpStore
      .getState()
      .ensureLoadedForWorkspace(workspaceAbsPath, services.mcpSyncService, workspaceIdentity);
  }, [rpcReady, services.mcpSyncService, workspaceAbsPath, workspaceIdentity]);
}
