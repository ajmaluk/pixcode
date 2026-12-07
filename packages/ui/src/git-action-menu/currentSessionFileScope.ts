import type { GitRepositorySummary, PixCodeTaskChangeSummary } from "@pixcode/shared";
import type { GitBranchCommitPreviewFile } from "@/git-branch-switcher/display.js";

function normalizeCommitScopePath(path: string): string {
  return path
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\.?\//, "")
    .replace(/\/+$/, "");
}

function normalizeBasePath(path: string): string {
  return path.trim().replace(/\\/g, "/").replace(/\/+$/, "");
}

function normalizeWorkspaceInRepoPath(path: string): string {
  const normalized = normalizeCommitScopePath(path);
  return normalized.length > 0 ? normalized : ".";
}

function stripBasePath(path: string, basePath: string): string | null {
  const normalizedPath = normalizeBasePath(path);
  const normalizedBasePath = normalizeBasePath(basePath);
  if (!normalizedPath || !normalizedBasePath) {
    return null;
  }

  if (normalizedPath === normalizedBasePath) {
    return "";
  }

  const prefix = `${normalizedBasePath}/`;
  if (normalizedPath.startsWith(prefix)) {
    return normalizedPath.slice(prefix.length);
  }

  const lowerPath = normalizedPath.toLowerCase();
  const lowerPrefix = prefix.toLowerCase();
  if (lowerPath.startsWith(lowerPrefix)) {
    return normalizedPath.slice(prefix.length);
  }

  return null;
}

function addScopePath(scope: Set<string>, path: string | null): void {
  if (path === null) {
    return;
  }

  const normalizedPath = normalizeCommitScopePath(path);
  if (normalizedPath) {
    scope.add(normalizedPath);
  }
}

function buildCurrentSessionFileScope(options: {
  summary: PixCodeTaskChangeSummary | null;
  gitSummary: GitRepositorySummary;
  workspacePath: string;
}): Set<string> | null {
  const filePaths = getCurrentSessionFilePaths(options.summary);
  if (!filePaths) {
    return null;
  }

  const scope = new Set<string>();
  const workspaceInRepoPath = normalizeWorkspaceInRepoPath(options.gitSummary.workspaceInRepoPath);

  for (const filePath of filePaths) {
    addScopePath(scope, filePath);
    addScopePath(scope, stripBasePath(filePath, options.gitSummary.repoRoot));
    addScopePath(scope, stripBasePath(filePath, options.workspacePath));

    const normalizedPath = normalizeCommitScopePath(filePath);
    if (workspaceInRepoPath !== "." && !normalizedPath.startsWith(`${workspaceInRepoPath}/`)) {
      addScopePath(scope, `${workspaceInRepoPath}/${normalizedPath}`);
    }
  }

  return scope.size > 0 ? scope : null;
}

function isPathInScope(
  paths: readonly (string | null | undefined)[],
  scope: Set<string> | null,
): boolean {
  if (!scope) {
    return true;
  }

  return paths.some(
    (path) => path !== null && path !== undefined && scope.has(normalizeCommitScopePath(path)),
  );
}

function isPreviewFileInScope(
  file: GitBranchCommitPreviewFile,
  scope: Set<string> | null,
): boolean {
  return isPathInScope([file.stagePath, file.repoRelativePath, file.workspaceRelativePath], scope);
}

export function getCurrentSessionFilePaths(
  summary: PixCodeTaskChangeSummary | null,
): string[] | undefined {
  const paths = Array.from(
    new Set(
      (summary?.files ?? []).map((file) => file.path.trim()).filter((path) => path.length > 0),
    ),
  );
  return paths.length > 0 ? paths : undefined;
}

export function filterCommitPreviewFilesByCurrentSession(options: {
  files: readonly GitBranchCommitPreviewFile[];
  summary: PixCodeTaskChangeSummary | null;
  gitSummary: GitRepositorySummary;
  workspacePath: string;
}): GitBranchCommitPreviewFile[] {
  const scope = buildCurrentSessionFileScope({
    summary: options.summary,
    gitSummary: options.gitSummary,
    workspacePath: options.workspacePath,
  });
  return options.files.filter((file) => isPreviewFileInScope(file, scope));
}

/** Keep only Git change rows that belong to the current task's persisted change summary. */
export function filterGitChangesByCurrentSession<T>(options: {
  changes: readonly T[];
  summary: PixCodeTaskChangeSummary | null;
  gitSummary: GitRepositorySummary;
  workspacePath: string;
  getPaths: (change: T) => readonly (string | null | undefined)[];
}): T[] {
  const scope = buildCurrentSessionFileScope({
    summary: options.summary,
    gitSummary: options.gitSummary,
    workspacePath: options.workspacePath,
  });
  return options.changes.filter((change) => isPathInScope(options.getPaths(change), scope));
}
