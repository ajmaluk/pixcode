import { isAbsolute, relative, resolve } from "node:path";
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

/**
 * The Visualize skill writes an HTML fragment under the session's Gen UI output directory and
 * must return a literal ::visualize reference. Smaller models sometimes finish with prose only;
 * this helper validates the artifact path so the turn can attach the reference itself without
 * ever mounting arbitrary workspace HTML.
 */
export function resolveVisualizationArtifactPath(
  outputRoot: string,
  filePath: unknown,
): string | undefined {
  if (typeof filePath !== "string" || !isAbsolute(filePath)) return undefined;
  const rootPath = resolve(outputRoot);
  const absolutePath = resolve(filePath);
  const relativePath = relative(rootPath, absolutePath);
  if (
    relativePath === "" ||
    relativePath.startsWith("..") ||
    isAbsolute(relativePath) ||
    !/\.html?$/iu.test(absolutePath)
  ) {
    return undefined;
  }
  return absolutePath;
}

export function ensureVisualizationReference(response: string, artifactPath: string): string {
  if (response.includes("::visualize")) return response;
  const reference = `::visualize${JSON.stringify({ path: artifactPath })}`;
  const trimmed = response.trimEnd();
  return trimmed.length > 0 ? `${trimmed}\n\n${reference}` : reference;
}
