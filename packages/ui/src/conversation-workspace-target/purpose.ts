import type { WorkspacePurpose } from "@pixcode/shared";

/** Remote project-less chat only retains historical data and does not enter any UI navigation or recovery candidates. */
export function isRemoteConversationWorkspace(target: {
  workspacePurpose?: WorkspacePurpose;
  workspaceIdentity?: string;
  remoteSessionId?: string;
  remoteTarget?: unknown;
  kind?: string;
}): boolean {
  return (
    target.workspacePurpose === "conversation" &&
    Boolean(
      target.kind === "remote" ||
      target.remoteTarget ||
      target.remoteSessionId ||
      target.workspaceIdentity?.trim(),
    )
  );
}
