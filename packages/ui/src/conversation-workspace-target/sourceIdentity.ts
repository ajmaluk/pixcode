import {
  parseRemoteWorkspaceIdentity,
  type SourceServerWorkspaceHistoryEntry,
} from "@pixcode/shared";
import type { WorkspaceTabState } from "@/store/tabStore.js";

interface WorkspaceSourceResolutionOptions {
  workspaceHistory?: readonly SourceServerWorkspaceHistoryEntry[];
}

export function getWorkspaceSourceServerId(
  tab: Pick<WorkspaceTabState, "workspaceIdentity" | "workspacePath" | "remoteTarget">,
  options: WorkspaceSourceResolutionOptions = {},
): string | null {
  // Direct URL Server is not part of the Source management domain; it cannot impersonate a Source device simply by sharing the same identity format.
  if (tab.remoteTarget?.kind === "server") return null;
  const parsed = tab.workspaceIdentity ? parseRemoteWorkspaceIdentity(tab.workspaceIdentity) : null;
  if (parsed?.kind === "server") return parsed.sourceServerId ?? null;

  const legacyWorkspaceIdentity = tab.workspaceIdentity?.trim();
  if (!legacyWorkspaceIdentity) return null;
  const matchingSourceServerIds = new Set(
    options.workspaceHistory
      ?.filter(
        (entry) =>
          entry.workspacePath === tab.workspacePath &&
          entry.legacyWorkspaceIdentity?.trim() === legacyWorkspaceIdentity &&
          Boolean(entry.sourceServerId?.trim()),
      )
      .map((entry) => entry.sourceServerId!.trim()) ?? [],
  );
  // Reason for fix: Fallback compatibility with old versions will retain route identity in lastWorkspaceSession.
  // Even if the device has been confirmed by Source Directory, the sidebar will draw the same tab as "Line to be identified" again.
  // Here only the accurate legacy alias that Directory has persisted is consumed, old data is not rewritten, and no guessing is done based on hostname/account;
  // If there is ambiguity in the generation history, it will continue to be identified to avoid assigning the workspace to the wrong device.
  return matchingSourceServerIds.size === 1
    ? (matchingSourceServerIds.values().next().value ?? null)
    : null;
}
