import { pluginUiPages } from "@/plugin-ui/adapters/pluginUiPageRegistry.js";
import { logger } from "@/logger.js";
import type { CodeViewerSource } from "@/lib/codeViewer.js";
import { decodeFilePathUriEscapes, isAbsoluteFilePath, joinFilePath } from "@/lib/path.js";

/**
 * `.xlsx` files are opened to the routing table of the built-in viewing panel: extension → plugin surface.
 * This is a UI layer data-driven constant, ranked before the viewer (file.viewer) declared in the plug-in manifest; the two are
 * Merged in the file routing of hooks/useAppPanels.ts (docs/plugins/extension-host.md §16.5),
 * This module does not depend on extension-slots. The queue of documents to be opened is shared by the two sources of open_document delivery.
 * For product boundaries (entry scope, fallback semantics), see the entry routing chapter in docs/ui/office-file-preview.md.
 */
const OFFICE_VIEWER_SURFACE_ROUTES = [
  {
    extensions: [".xlsx"],
    pluginId: "spreadsheets@pixcode-plugins-official",
    surfaceId: "spreadsheets",
  },
] as const;

export type OfficeViewerSurfaceRoute = (typeof OFFICE_VIEWER_SURFACE_ROUTES)[number];

const OFFICE_VIEWER_ROUTE_BY_EXTENSION = new Map<string, OfficeViewerSurfaceRoute>(
  OFFICE_VIEWER_SURFACE_ROUTES.flatMap((route) =>
    route.extensions.map((extension) => [extension, route] as const),
  ),
);

export function matchOfficeViewerSurfaceRoute(path: string): OfficeViewerSurfaceRoute | null {
  const dot = path.lastIndexOf(".");
  if (dot < 0) return null;
  return OFFICE_VIEWER_ROUTE_BY_EXTENSION.get(path.slice(dot).toLowerCase()) ?? null;
}

/**
 * Strictly parse the file path as a workspace relative posix path; the path is not within the workspace (files outside the workspace,
 * Cross-workspace path, `..` out of bounds) returns null, never degenerates into a file name - open_document takes the current
 * The workspace is resolved as the root. File name degradation will cause report.xlsx outside the workspace to be silently opened with the same name in the workspace.
 * Another file (successful opening does not trigger a rollback, which is worse than reporting an error).
 * Path semantic alignment PreviewPane read chain: URI escape restoration + relative path join workspace.
 */
export function resolveOfficeViewerDocumentPath(params: {
  workspacePath: string;
  filePath: string;
}): string | null {
  const decoded = decodeFilePathUriEscapes(params.filePath.trim());
  if (!decoded || decoded.includes("\0")) return null;
  const absolute = isAbsoluteFilePath(decoded)
    ? decoded
    : joinFilePath(params.workspacePath, decoded);
  // The normalization rules are consistent with normalizeForRelativePath in workspace-file-tree/model.ts: backslashes are unified and trailing slashes are removed.
  const normalize = (path: string) => path.replace(/\\/g, "/").replace(/\/+$/, "");
  const workspace = normalize(params.workspacePath);
  const target = normalize(absolute);
  if (target === workspace) return null;
  if (!target.startsWith(`${workspace}/`)) return null;
  const relative = target.slice(workspace.length + 1);
  return relative.startsWith("../") || relative.includes("/../") ? null : relative;
}

/** The upper limit of waiting for the panel to be ready; the timeout indicates that the sandbox or plug-in server has not been started, and the old link of Preview Pane will be rolled back. */
const OFFICE_VIEWER_PANEL_READY_TIMEOUT_MS = 30_000;
/** A tool for loading workspace files in the office viewing panel; on the server side, press the workspace relative path to parse and verify out-of-bounds. */
const OFFICE_VIEWER_OPEN_DOCUMENT_TOOL = "open_document";

interface OfficeViewerPendingOpen {
  seq: number;
  relativePath: string;
  source: CodeViewerSource;
  onFallback: () => void;
}

const pendingByTabId = new Map<string, OfficeViewerPendingOpen>();
const pendingListenersByTabId = new Map<string, Set<() => void>>();
let pendingSeq = 0;
/** The latest queued sequence number of each tab; when open_document returns, all updated requests are discarded (no rollback on success, no rollback on failure). */
const latestSeqByTabId = new Map<string, number>();

function notifyPendingListeners(tabId: string): void {
  for (const listener of pendingListenersByTabId.get(tabId) ?? []) listener();
}

/**
 * Record "the file to be loaded after the panel tab is opened". Panel side in page running time
 * subscribeOfficeViewerPendingOpen consumption; if it is not consumed after timeout, the old link will be rolled back.
 */
export function queueOfficeViewerPendingOpen(params: {
  tabId: string;
  relativePath: string;
  source: CodeViewerSource;
  onFallback: () => void;
}): void {
  const seq = ++pendingSeq;
  pendingByTabId.set(params.tabId, {
    seq,
    relativePath: params.relativePath,
    source: params.source,
    onFallback: params.onFallback,
  });
  latestSeqByTabId.set(params.tabId, seq);
  // After timeout, if the seq does not match (has been consumed or overwritten), it will naturally idle without additional cancellation.
  setTimeout(() => {
    const pending = pendingByTabId.get(params.tabId);
    if (!pending || pending.seq !== seq) return;
    pendingByTabId.delete(params.tabId);
    logger.warn("[office-viewer] Panel ready timeout, fallback to Preview Pane preview", {
      path: pending.relativePath,
    });
    pending.onFallback();
  }, OFFICE_VIEWER_PANEL_READY_TIMEOUT_MS);
  notifyPendingListeners(params.tabId);
}

/** The panel side subscribes to the pending files of this tab; the current value is delivered immediately when subscribing. */
export function subscribeOfficeViewerPendingOpen(tabId: string, listener: () => void): () => void {
  const listeners = pendingListenersByTabId.get(tabId) ?? new Set();
  listeners.add(listener);
  pendingListenersByTabId.set(tabId, listeners);
  listener();
  return () => {
    listeners.delete(listener);
    if (!listeners.size) pendingListenersByTabId.delete(tabId);
  };
}

/**
 * Called after the panel page is running: `open_document` is driven by the file to be opened, and the successful result is passed through the panel
 * Notification channel rollback (the panel is loaded according to the existing snapshot logic, with zero changes to office-runtime).
 * When the page is not ready, keep the items to be opened and wait for the next trigger; return whether the call has been initiated.
 */
export function deliverOfficeViewerDocumentIfReady(tabId: string, pageKey: string): boolean {
  const pending = pendingByTabId.get(tabId);
  if (!pending) return false;
  const page = pluginUiPages.get(pageKey);
  // notifyToolResult will be silently discarded before attached, and must wait for phase=running.
  if (!page || page.snapshot().phase !== "running") return false;
  // Atomic removal: repeated triggering (phase jitter, resubscription) will not be opened twice.
  pendingByTabId.delete(tabId);
  const { seq, relativePath, onFallback, source } = pending;
  void (async () => {
    try {
      const result = await page.callPanelTool(OFFICE_VIEWER_OPEN_DOCUMENT_TOOL, {
        path: relativePath,
      });
      if (latestSeqByTabId.get(tabId) !== seq) return;
      if (result.isError) {
        logger.warn("[office-viewer] open_document failed, fell back to Preview Pane preview", {
          path: relativePath,
          source,
        });
        onFallback();
        return;
      }
      page.notifyPanelToolResult(result);
    } catch (error) {
      if (latestSeqByTabId.get(tabId) !== seq) return;
      logger.warn(
        "[office-viewer] open_document call exception, fall back to Preview Pane preview",
        {
          path: relativePath,
          message: error instanceof Error ? error.message : String(error),
        },
      );
      onFallback();
    }
  })();
  return true;
}
