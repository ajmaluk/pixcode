import { getWorkspaceSourceServerId } from "@/conversation-workspace-target/sourceIdentity.js";

/** The old synchronization portals (Connection Wizard, Header, Sidebar Project Menu, Settings Page) are only displayed on these three Source remote ends. */
const DATA_SYNC_ENTRY_TARGET_KINDS: ReadonlySet<string> = new Set(["ssh", "wsl", "docker"]);

export function isDataSyncEntryRemoteTarget(target: { kind: string } | null | undefined): boolean {
  return Boolean(target && DATA_SYNC_ENTRY_TARGET_KINDS.has(target.kind));
}

/**
 * The old entrance parses the device for data synchronization pop-up windows from the tab's workspace identity.
 * The remote tab in the old format (non-server identity) cannot resolve the sourceServerId, returns null, and the entry is not displayed.
 */
export function resolveDataSyncEntrySourceServerId(tab: {
  workspacePath: string;
  workspaceIdentity?: string | null;
  remoteTarget?: { kind: string } | null;
}): string | null {
  if (!isDataSyncEntryRemoteTarget(tab.remoteTarget)) return null;
  return getWorkspaceSourceServerId({
    workspacePath: tab.workspacePath,
    workspaceIdentity: tab.workspaceIdentity?.trim() || undefined,
  });
}
