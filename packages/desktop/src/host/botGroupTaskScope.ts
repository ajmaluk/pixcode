import type { WindowHostAttachmentScope } from "@pixcode/shared";

/** Group control reuses an authenticated attachment and cannot claim another remote session by the RPC caller. */
export function bindBotGroupTaskScope<T extends object>(
  params: T,
  scope: WindowHostAttachmentScope,
): T {
  // Source settings does not have workspace/task permissions and cannot read non-existent routing fields according to the remote branch.
  if (scope.kind === "source-settings") {
    throw new Error("Source settings attachment does not provide bot task routing");
  }
  return scope.kind === "local"
    ? params
    : {
        ...params,
        workspacePath: scope.workspacePath,
        workspaceIdentity: scope.workspaceIdentity,
        remoteSessionId: scope.remoteSessionId,
      };
}
