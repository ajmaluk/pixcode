import { getGenUiOutputDirectory } from "@pixcode/shared/node";
import type { AgentRuntimeInternal } from "../internal.js";

/**
 * The Gen UI output directory of the session; when forking, pass the sub-session id and take the sub-session's own directory.
 * When forking to another cwd (managed worktree), pass the workspace path of the sub-session: the workspace path of the worktree sub-session
 * It is its cwd. The directory is calculated according to [workspace, sessionId], which must be consistent with that calculated by the sub-session runtime.
 */
export function resolveGenUiOutputDirectory(
  runtime: AgentRuntimeInternal,
  sessionId: string = runtime.sessionId,
  workspacePath: string = runtime.config.workspacePath ?? runtime.workspaceRoot,
): string | undefined {
  if (runtime.config.presentationSurface !== "pixcode_desktop" || !runtime.config.genUiOutputRoot)
    return undefined;
  return getGenUiOutputDirectory(runtime.config.genUiOutputRoot, {
    workspacePath,
    workspaceIdentity: runtime.config.workspaceIdentity,
    sessionId,
  });
}

export async function ensureGenUiOutputDirectory(runtime: AgentRuntimeInternal): Promise<void> {
  const path = resolveGenUiOutputDirectory(runtime);
  if (!path) return;
  if (!runtime.fileSystemPort) throw new Error("Gen UI output requires FileSystemPort");
  // A writable directory is declared to the model only after successful creation; failure cannot fall silently to the Git workspace.
  await runtime.fileSystemPort.createDirectory({ path, trace: runtime.rootTraceContext });
}
