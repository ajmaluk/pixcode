import { useEffect } from "react";
import type { IPlatformService, WebRemoteControlWorkspaceTarget } from "@pixcode/shared";
import { isWorkspaceTab, type WindowTabState } from "@/store/tabStore.js";

export function buildWebRemoteControlWorkspaceTargets({
  tabs,
  reconnectingRemoteWorkspaceKeys = [],
  remoteWorkspaceErrorByWorkspaceKey = {},
}: {
  tabs: WindowTabState[];
  reconnectingRemoteWorkspaceKeys?: string[];
  remoteWorkspaceErrorByWorkspaceKey?: Record<string, string>;
}): WebRemoteControlWorkspaceTarget[] {
  const reconnectingWorkspaceKeySet = new Set(reconnectingRemoteWorkspaceKeys);

  return tabs.filter(isWorkspaceTab).map((tab) => {
    const isRemote = Boolean(tab.workspaceIdentity || tab.remoteTarget || tab.remoteSessionId);
    const workspaceKey = tab.workspaceIdentity?.trim() || tab.workspacePath;
    const lastConnectionError = remoteWorkspaceErrorByWorkspaceKey[workspaceKey]?.trim();
    return {
      workspacePath: tab.workspacePath,
      label: tab.label,
      kind: isRemote ? "remote" : "local",
      ...(isRemote
        ? {
            connectionState: reconnectingWorkspaceKeySet.has(workspaceKey)
              ? ("reconnecting" as const)
              : tab.remoteSessionId
                ? ("connected" as const)
                : ("disconnected" as const),
          }
        : {}),
      ...(tab.workspaceIdentity ? { workspaceIdentity: tab.workspaceIdentity } : {}),
      ...(tab.workspacePurpose ? { workspacePurpose: tab.workspacePurpose } : {}),
      ...(tab.remoteSessionId ? { remoteSessionId: tab.remoteSessionId } : {}),
      ...(isRemote && lastConnectionError ? { lastConnectionError } : {}),
    };
  });
}

export function buildConnectedRemoteWorkspaceSessionTargets({
  tabs,
}: {
  tabs: WindowTabState[];
}): WebRemoteControlWorkspaceTarget[] {
  return tabs
    .filter(isWorkspaceTab)
    .filter((tab) => tab.remoteSessionId && tab.workspaceIdentity)
    .map((tab) => ({
      workspacePath: tab.workspacePath,
      label: tab.label,
      kind: "remote" as const,
      connectionState: "connected" as const,
      workspaceIdentity: tab.workspaceIdentity!,
      remoteSessionId: tab.remoteSessionId!,
    }));
}

export function shouldPublishCompleteWorkspaceSnapshot(
  hasCompletedFullTabRestore: boolean,
): boolean {
  return hasCompletedFullTabRestore;
}

/** There is only one complete snapshot entry for workspace synchronization, and it does not depend on whether the remote control has a runtime. */
export function useWebRemoteControlWorkspaceSync({
  platform,
  tabs,
  isDesktop,
  featureEnabled,
  hasCompletedFullTabRestore,
  reconnectingRemoteWorkspaceKeys,
  remoteWorkspaceErrorByWorkspaceKey,
}: {
  platform: Pick<IPlatformService, "syncWebRemoteControlWorkspaces">;
  tabs: WindowTabState[];
  isDesktop: boolean;
  featureEnabled: boolean;
  hasCompletedFullTabRestore: boolean;
  reconnectingRemoteWorkspaceKeys?: string[];
  remoteWorkspaceErrorByWorkspaceKey?: Record<string, string>;
}): void {
  useEffect(() => {
    if (!isDesktop || !hasCompletedFullTabRestore) return;
    // The local + remote complete list must also be published when it is not running, otherwise only the remote partial list will be left after logging in, and the local recovery target will be lost.
    // When the feature is turned off, the binding entry for the connected remote end of the Bot will still be retained.
    const workspaces = featureEnabled
      ? buildWebRemoteControlWorkspaceTargets({
          tabs,
          reconnectingRemoteWorkspaceKeys,
          remoteWorkspaceErrorByWorkspaceKey,
        })
      : buildConnectedRemoteWorkspaceSessionTargets({ tabs });
    platform.syncWebRemoteControlWorkspaces?.(workspaces);
  }, [
    platform,
    tabs,
    isDesktop,
    featureEnabled,
    hasCompletedFullTabRestore,
    reconnectingRemoteWorkspaceKeys,
    remoteWorkspaceErrorByWorkspaceKey,
  ]);
}
