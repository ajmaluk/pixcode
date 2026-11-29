import { useEffect, useMemo, useState } from "react";
import type { WorkspaceFileEntry } from "@pixcode/shared";
import { useWorkspaceServicesResolution } from "@/hooks/useWorkspaceServices.js";
import { buildFileMentionMarkdown } from "@/mentions/mentionMarkdown.js";
import { WORKSPACE_FILE_SEARCH_DISPLAY_CAP } from "@pixcode/shared/workspaceFileSearch";
import { getMentionGroupLimitForQuery } from "@/mentions/mentionSearch.js";
import type { MentionCategoryResult, MentionItem } from "@/mentions/mentionTypes.js";

export function isLocalWorkspaceForFileMentionIndex(workspaceIdentity?: string): boolean {
  return !workspaceIdentity?.trim();
}

type ProjectFileEntry = WorkspaceFileEntry & {
  rootPath?: string;
  rootName?: string;
  mentionPath?: string;
};

function mapWorkspaceFileToMentionItem(entry: ProjectFileEntry): MentionItem {
  const mentionPath = entry.mentionPath ?? entry.relativePath;
  return {
    id: `file:${entry.path}`,
    category: "files",
    label: entry.name,
    description: entry.relativePath,
    value: mentionPath,
    // Bugfix: The standard translation format of file mention needs to maintain `[filename](path)`,
    // Previously, the entire relativePath was mistakenly regarded as the link text, causing the echo and copy content to degenerate into "long path as title" after sending.
    // Here we revert to using only basename as the label, and the path is only placed in the link target, consistent with the input box node style.
    markdown: buildFileMentionMarkdown(mentionPath, entry.name, entry.type),
    keywords: [entry.relativePath, entry.path],
    data: {
      kind: entry.type,
      path: entry.path,
      relativePath: entry.relativePath,
      rootName: entry.rootName,
    },
  };
}

function normalizeRefreshQuery(query: string): string {
  return query.trim().toLowerCase();
}

/** When the previous result belongs to the same life cycle, the same query and has been returned successfully, it will continue to be displayed during refresh. */
function isRevalidation<TScope extends { lifecycle: object }>(
  previous: {
    scope: TScope;
    query: string;
    limit: number;
    loading: boolean;
    error: Error | null;
  } | null,
  scope: TScope,
  query: string,
  limit: number,
): previous is NonNullable<typeof previous> {
  return (
    previous !== null &&
    previous.scope !== scope &&
    previous.scope.lifecycle === scope.lifecycle &&
    previous.query === query &&
    previous.limit === limit &&
    !previous.loading &&
    previous.error === null
  );
}

export function useFileMentionProvider(
  workspacePath: string,
  workspaceIdentity: string | undefined,
  query: string,
  enabled: boolean,
  emptyText: string,
  title: string,
  defaultPreviewLimit?: number,
  context?: { sessionId?: string | null; projectId?: string | null },
): MentionCategoryResult {
  const { services } = useWorkspaceServicesResolution(workspacePath, undefined, workspaceIdentity);
  const { fileService, projectService } = services;
  const sessionId = context?.sessionId;
  const projectId = context?.projectId;
  const [projectRevision, setProjectRevision] = useState(0);
  useEffect(() => {
    const subscription = services.broadcastService.onMessage((event) => {
      if (event.channel === "state:projects") setProjectRevision((value) => value + 1);
    });
    return () => subscription.dispose();
  }, [services]);
  const limit =
    getMentionGroupLimitForQuery(query, defaultPreviewLimit) ?? WORKSPACE_FILE_SEARCH_DISPLAY_CAP;
  // The connection instance also belongs to the scope: remote reconnection with the same path cannot accept the query results of the old Host.
  const lifecycle = useMemo(
    () => ({}),
    [fileService, projectService, workspacePath, workspaceIdentity, enabled, sessionId, projectId],
  );
  // Project changes only enable one re-query (revalidate) within the same life cycle and do not switch scopes.
  const scope = useMemo(
    () => ({
      lifecycle,
      error: null as Error | null,
      lastMissQuery: null as string | null,
    }),
    [lifecycle, projectRevision],
  );
  const [result, setResult] = useState<{
    scope: typeof scope;
    query: string;
    limit: number;
    entries: ProjectFileEntry[];
    loading: boolean;
    error: Error | null;
  } | null>(null);

  useEffect(() => {
    // The error state waits for the panel/workspace/connection life cycle to be reset to avoid query changes triggering a failed retry loop.
    if (!enabled || scope.error) return;
    let active = true;
    // Bug root cause (ZCT-2122356778527907840): state:projects will arrive frequently due to background task status changes.
    // In the past, the results were cleared into loading placeholders every time. The list height collapsed, and the position where the user scrolled to the middle was lost.
    // Correction: The refresh of the same life cycle and the same query retains the previous result, and the new result is replaced as a whole when it comes back.
    setResult((previous) =>
      isRevalidation(previous, scope, query, limit)
        ? previous
        : { scope, query, limit, entries: [], loading: true, error: null },
    );
    const readRoots = async () => {
      if ((sessionId || projectId) && !projectService)
        throw new Error("project.service-unavailable");
      if (sessionId)
        return (
          await projectService!.resolveSessionDirectories({
            taskId: sessionId,
            workspacePath,
            workspaceIdentity,
          })
        ).additionalDirectories;
      if (projectId) {
        const project = (await projectService!.readProjects()).find(
          (project) => project.id === projectId,
        );
        if (!project) throw new Error("project.not-found");
        return project.roots.map((root) => root.rootPath);
      }
      return [];
    };
    const read = async (refresh = false): Promise<ProjectFileEntry[]> => {
      const roots = [...new Set([workspacePath, ...(await readRoots())])];
      if (!active) return [];
      const results = await Promise.all(
        roots.map(async (rootPath) =>
          (
            await fileService.searchWorkspaceFiles({
              rootPath,
              workspaceIdentity,
              query,
              limit,
              ...(refresh ? { refresh: true } : {}),
            })
          ).map((entry) => ({
            ...entry,
            rootPath,
            rootName: rootPath.split(/[\\/]/).filter(Boolean).at(-1) ?? rootPath,
            mentionPath: rootPath === workspacePath ? entry.relativePath : entry.path,
          })),
        ),
      );
      const unique = new Map<string, ProjectFileEntry>();
      for (const entry of results.flat())
        if (!unique.has(entry.path)) unique.set(entry.path, entry);
      return [...unique.values()].slice(0, limit);
    };
    const search = async () => {
      try {
        let entries = await read();
        if (!active) return;
        const normalizedQuery = normalizeRefreshQuery(query);
        if (entries.length === 0 && normalizedQuery && scope.lastMissQuery !== normalizedQuery) {
          scope.lastMissQuery = normalizedQuery;
          // No-hit catch-up scans must bypass the Host TTL, otherwise new external files will never be visible during the cache lifetime.
          entries = await read(true);
          if (!active) return;
        }
        setResult({ scope, query, limit, entries, loading: false, error: null });
      } catch (error) {
        if (!active) return;
        scope.error = error instanceof Error ? error : new Error(String(error));
        setResult({ scope, query, limit, entries: [], loading: false, error: scope.error });
      }
    };
    void search();
    // Query, workspace, connection, or panel lifecycle changes invalidate issued asynchronous responses.
    return () => {
      active = false;
    };
  }, [
    enabled,
    fileService,
    projectService,
    workspacePath,
    workspaceIdentity,
    sessionId,
    projectId,
    query,
    limit,
    scope,
  ]);

  const current =
    enabled &&
    ((result?.scope === scope && result.query === query && result.limit === limit) ||
      isRevalidation(result, scope, query, limit));
  const items = useMemo(
    () => (current ? result.entries.map(mapWorkspaceFileToMentionItem) : []),
    [current, result],
  );
  return {
    items,
    loading: enabled && !scope.error && (!current || result.loading),
    error: enabled ? scope.error : null,
    emptyText,
    title,
  };
}
