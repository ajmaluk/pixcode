/**
 * The identity/isolation semantics are unified using workspaceIdentity, and the fallback path is used when the old local call does not have identity.
 * Does not contain remoteSessionId: it describes the connection instance and does not change the workspace identity.
 */
export function getWorkspaceKey(workspacePath: string, workspaceIdentity?: string | null): string {
  return workspaceIdentity?.trim() || workspacePath;
}
