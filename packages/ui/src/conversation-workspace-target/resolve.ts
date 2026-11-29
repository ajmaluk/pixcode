import { resolveWorkspaceKey } from "@pixcode/shared";
import type {
  ConversationWorkspaceTab,
  ConversationWorkspaceTarget,
  ConversationWorkspaceTargetParams,
} from "@/conversation-workspace-target/contract.js";

/** Resolve local "work outside project" targets, remote projects do not provide this operation. */
export async function resolveConversationWorkspaceTarget(
  params: ConversationWorkspaceTargetParams,
): Promise<ConversationWorkspaceTarget> {
  const activeWorkspaceKey = resolveWorkspaceKey({
    workspacePath: params.activeWorkspacePath ?? "",
    workspaceIdentity: params.activeWorkspaceIdentity ?? undefined,
  });
  // When the local identity is empty, you cannot wildcard the remote tab with the same path, otherwise the remote protection will be accidentally triggered; match the complete workspaceKey.
  const activeTab = params
    .getTabs()
    .find(
      (tab): tab is ConversationWorkspaceTab =>
        tab.kind === "workspace" && resolveWorkspaceKey(tab) === activeWorkspaceKey,
    );
  // The remote project is not allowed to unbind the project; the entrance is hidden, stale callbacks are blocked here, and the execution device cannot be switched silently.
  if (
    activeTab &&
    (activeTab.remoteTarget || activeTab.remoteSessionId || activeTab.workspaceIdentity)
  ) {
    throw new Error("Remote projects require a project workspace");
  }
  if (activeTab?.workspacePurpose === "conversation")
    return { workspacePath: activeTab.workspacePath };
  return { workspacePath: await params.resolveLocalConversationWorkspacePath() };
}
