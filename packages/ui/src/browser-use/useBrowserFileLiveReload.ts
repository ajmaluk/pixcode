import { useEffect, useRef, useState } from "react";
import type { IFileService, IFileWatcherService } from "@pixcode/services";
import { browserPreviewSourceUrl, type FileWatchEvent } from "@pixcode/shared";
import { getContainingDirectoryPath } from "@/lib/path.js";
import { safeWebviewCall } from "@/embeddedBrowserHelpers.js";
import { logger } from "@/logger.js";

// The built-in browser file:// page refreshes automatically (docs/browser-use/2026-11-03-browser-element-screenshot-and-live-reload-spec.md).
// Only recognize local resources that have been actually loaded by the page: file:// URLs in the main HTML + performance resource list. Non-recursively listen to the directories where these resources are located,
// The changed path will only be refreshed if it belongs to the resource list; when the watcher merges multiple paths (not given to changedPath), it will be checked by mtime/size fingerprint.
// Reason for fix: Previously, the directory where the main HTML was recursively monitored would cause the page to be refreshed repeatedly if the build output elsewhere in a large directory such as the desktop was used.

/** Agent often writes several files in a row for one change; merge them into one refresh */
const LIVE_RELOAD_DEBOUNCE_MS = 300;
/** Changes in dependencies and repository directories have nothing to do with pages and are large in volume; they do not trigger refreshes */
const IGNORED_PATH_SEGMENT_RE = /[\\/](?:node_modules|\.git)(?:[\\/]|$)/;
/** The resource list and monitoring directory have upper limits: no matter how many page references there are, the number of handles and stat times is also bounded. */
const MAX_TRACKED_RESOURCES = 200;
const MAX_WATCHED_DIRECTORIES = 16;

/**
 * Read the resource URL in the page. file:// cannot be loaded into Resource Timing (the performance list is empty), so DOM references are scanned at the same time.
 * (link / script / img / source / video / audio / iframe / object) and same-origin style sheet (including @import and url(...));
 * The performance list is supplemented with fetch / XHR, etc. As a result, duplication is removed on the host side, leaving only file:// and a limited number.
 */
const READ_RESOURCE_URLS_EXPRESSION = `(() => {
  const urls = [location.href, ...performance.getEntriesByType("resource").map((entry) => entry.name)];
  for (const element of document.querySelectorAll("link[href], script[src], img, source, video, audio, iframe[src], embed[src], object[data]")) {
    for (const value of [element.href, element.src, element.currentSrc, element.data, element.poster]) {
      if (typeof value === "string" && value) urls.push(value);
    }
  }
  const visit = (sheet, depth) => {
    if (!sheet || depth > 4 || urls.length > 2000) return;
    const base = sheet.href || location.href;
    if (sheet.href) urls.push(sheet.href);
    let rules;
    try { rules = sheet.cssRules; } catch { return; }
    for (const rule of rules) {
      if (rule.styleSheet) visit(rule.styleSheet, depth + 1);
      for (const match of rule.cssText.matchAll(/url\\(\\s*["']?([^"')]+)["']?\\s*\\)/g)) {
        try { urls.push(new URL(match[1], base).href); } catch {}
      }
    }
  };
  for (const sheet of document.styleSheets) visit(sheet, 0);
  return urls;
})()`;
/** Read the resource list after load; when load is delayed (suspended sub-resource), press the loaded read button after 5 seconds. */
const COLLECT_RESOURCES_SCRIPT = `new Promise((resolve) => {
  const collect = () => resolve(${READ_RESOURCE_URLS_EXPRESSION});
  if (document.readyState === "complete") collect();
  else { window.addEventListener("load", collect, { once: true }); setTimeout(collect, 5000); }
})`;
const READ_RESOURCES_NOW_SCRIPT = READ_RESOURCE_URLS_EXPRESSION;

const READ_SCROLL_SCRIPT = "({ x: window.scrollX, y: window.scrollY })";

function buildRestoreScrollScript(x: number, y: number): string {
  // When dom-ready, sub-resources such as images may not have stretched the page height, and direct scrollTo will be cut to a smaller position; wait for load before scrolling.
  return `new Promise((resolve) => {
  const restore = () => { window.scrollTo(${x}, ${y}); resolve(true); };
  if (document.readyState === "complete") restore();
  else window.addEventListener("load", restore, { once: true });
})`;
}

/** file URL → native path; returns null if not a file URL or cannot be parsed. Windows drive letters and UNC paths remain acceptable to fs.watch. */
export function fileUrlToLocalPath(url: string): string | null {
  let parsed: URL;
  try {
    // Bugfix: The native HTML is changed to pixcode-html://. After the preview protocol is loaded (c3bb5e783a), the address bar status and page resource URL are both preview addresses.
    // Only file:// is recognized here, and even a single path cannot be obtained, and the entire file will be automatically refreshed and invalid. First replace the source file:// address (file:// is returned as is).
    parsed = new URL(browserPreviewSourceUrl(url));
  } catch {
    return null;
  }
  if (parsed.protocol !== "file:") return null;
  let pathname: string;
  try {
    pathname = decodeURIComponent(parsed.pathname);
  } catch {
    return null;
  }
  if (parsed.host) return `//${parsed.host}${pathname}`;
  // The pathname of file:///C:/dir/a.html is /C:/dir/a.html
  return /^\/[a-zA-Z]:\//.test(pathname) ? pathname.slice(1) : pathname || null;
}

export function shouldLiveReloadForChange(changedPath: string | undefined): boolean {
  return !changedPath || !IGNORED_PATH_SEGMENT_RE.test(changedPath);
}

/** The path key used for comparison: the separator is unified into /, regardless of case (the default volume of Windows / macOS is not distinguished; on Linux, it can be refreshed at most once) */
export function liveReloadPathKey(path: string): string {
  return path.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
}

export interface LiveReloadResources {
  /** path key → native path; main HTML always comes first */
  paths: Map<string, string>;
  /** Path key → `mtimeMs:size`, stat failure is "missing"; when the watcher cannot give the specific path, check accordingly */
  fingerprints: Map<string, string>;
}

/** Main HTML + resource URL reported by the page → deduplicated, limited list of native paths (just file://, ignore http(s) / data: etc.) */
export function collectLiveReloadResourcePaths(mainFilePath: string, urls: unknown): string[] {
  const result = new Map<string, string>([[liveReloadPathKey(mainFilePath), mainFilePath]]);
  if (Array.isArray(urls)) {
    for (const url of urls) {
      if (result.size >= MAX_TRACKED_RESOURCES) break;
      if (typeof url !== "string") continue;
      const path = fileUrlToLocalPath(url);
      if (path && shouldLiveReloadForChange(path)) result.set(liveReloadPathKey(path), path);
    }
  }
  return [...result.values()];
}

/** Directory where the resource is located (main HTML directory first), deduplication and limitation */
export function resolveLiveReloadWatchDirectories(paths: readonly string[]): string[] {
  const directories = new Map<string, string>();
  for (const path of paths) {
    if (directories.size >= MAX_WATCHED_DIRECTORIES) break;
    const directory = getContainingDirectoryPath(path);
    if (directory) directories.set(liveReloadPathKey(directory), directory);
  }
  return [...directories.values()];
}

/** FNV-1a: Give the content of the main HTML a short fingerprint */
function hashContent(content: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < content.length; index += 1) {
    hash ^= content.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16);
}

/**
 * Resource fingerprint: mtime + size. Main HTML plus content hash: When content of the same size is written externally and mtime is retained or restored,
 * Just looking at the metadata will treat it as unchanged and not refreshed (!3450 CR-02). When the main HTML cannot read text (non-UTF-8, etc.), it falls back to only looking at metadata.
 */
async function fingerprintPath(
  fileService: IFileService | undefined,
  path: string,
  withContent = false,
) {
  if (!fileService) return "unknown";
  try {
    const stat = await fileService.stat({ path });
    const meta = `${stat.mtimeMs ?? ""}:${stat.size ?? ""}`;
    if (!withContent) return meta;
    try {
      const { content } = await fileService.readDesignSourceFile({ path });
      return `${meta}:${hashContent(content)}`;
    } catch {
      return meta;
    }
  } catch {
    return "missing";
  }
}

export async function fingerprintLiveReloadResources(
  fileService: IFileService | undefined,
  paths: readonly string[],
): Promise<LiveReloadResources> {
  // The first one is the main HTML
  const fingerprints = await Promise.all(
    paths.map((path, index) => fingerprintPath(fileService, path, index === 0)),
  );
  return {
    paths: new Map(paths.map((path) => [liveReloadPathKey(path), path])),
    fingerprints: new Map(
      paths.map((path, index) => [liveReloadPathKey(path), fingerprints[index]!]),
    ),
  };
}

/**
 * Did this directory change change the page resources? If changedPath is given, check the list directly; if not given (multiple paths for the same anti-shake window,
 * When the platform does not provide a file name or the directory is moved), the resources in the directory will be re-stat'd, only if the fingerprint is different from the fingerprint when loading.
 */
export async function isLiveReloadResourceChange(
  event: FileWatchEvent,
  resources: LiveReloadResources,
  fileService: IFileService | undefined,
): Promise<boolean> {
  if (event.changedPath) {
    return (
      shouldLiveReloadForChange(event.changedPath) &&
      resources.paths.has(liveReloadPathKey(event.changedPath))
    );
  }
  // When the stat cannot be obtained, it can only be refreshed conservatively.
  if (!fileService) return true;
  const directoryKey = liveReloadPathKey(event.dirPath);
  const candidates = [...resources.paths].filter(([, path]) => {
    const directory = getContainingDirectoryPath(path);
    return directory !== null && liveReloadPathKey(directory) === directoryKey;
  });
  const mainKey = [...resources.paths.keys()][0];
  const current = await Promise.all(
    candidates.map(([key, path]) => fingerprintPath(fileService, path, key === mainKey)),
  );
  return candidates.some(([key], index) => resources.fingerprints.get(key) !== current[index]);
}

export interface BrowserLiveReloadWebview {
  reload(): void;
  executeJavaScript(code: string, userGesture?: boolean): Promise<unknown>;
  addEventListener(type: "dom-ready", listener: () => void): void;
  removeEventListener(type: "dom-ready", listener: () => void): void;
}

function readScroll(value: unknown): { x: number; y: number } | null {
  if (typeof value !== "object" || value === null) return null;
  const { x, y } = value as { x?: unknown; y?: unknown };
  return typeof x === "number" && typeof y === "number" && Number.isFinite(x) && Number.isFinite(y)
    ? { x, y }
    : null;
}

/**
 * Only open tabs for human users (the page status of the Agent tab is controlled by the Agent, and automatic refresh will interrupt its operation).
 * Hidden tabs only record "changes" and refresh them when they become visible again. They do not reload repeatedly in the background.
 * When the webview is rebuilt (webviewGeneration changes), the webview reference changes accordingly, and the hanging scroll recovery is also invalidated.
 * Each time the page is dom-ready (including after automatic refresh), the resource list and fingerprint are re-read, and the monitoring directory is updated accordingly.
 */
export function useBrowserFileLiveReload({
  currentUrl,
  enabled,
  fileService,
  fileWatcherService,
  isOwnWrite,
  isVisible,
  webview,
}: {
  currentUrl: string;
  enabled: boolean;
  /** Is this change in the main HTML written by the design tool itself (the page is already as it is after writing), or is it not refreshed? */
  isOwnWrite?: (path: string) => Promise<boolean>;
  fileService: IFileService | undefined;
  fileWatcherService: IFileWatcherService | undefined;
  isVisible: boolean;
  webview: BrowserLiveReloadWebview | null;
}): void {
  const filePath = enabled ? fileUrlToLocalPath(currentUrl) : null;
  const pendingRef = useRef(false);
  const reloadRef = useRef<() => void>(() => {});
  const isVisibleRef = useRef(isVisible);
  isVisibleRef.current = isVisible;
  const fileServiceRef = useRef(fileService);
  fileServiceRef.current = fileService;
  const isOwnWriteRef = useRef(isOwnWrite);
  isOwnWriteRef.current = isOwnWrite;
  const resourcesRef = useRef<LiveReloadResources | null>(null);
  /** Read only the current resource path of the page, not stat; used to identify the page load before fetching/lazy loading resources */
  const readResourcePathsRef = useRef<() => Promise<string[]>>(async () => []);
  const [watchDirectories, setWatchDirectories] = useState<readonly string[]>([]);

  useEffect(() => {
    if (!webview) {
      reloadRef.current = () => {};
      return;
    }
    let disposed = false;
    let restoreListener: (() => void) | null = null;
    const clearRestoreListener = () => {
      if (restoreListener) webview.removeEventListener("dom-ready", restoreListener);
      restoreListener = null;
    };
    reloadRef.current = () => {
      pendingRef.current = false;
      void webview
        .executeJavaScript(READ_SCROLL_SCRIPT)
        .catch(() => null)
        .then((value) => {
          if (disposed) return;
          const scroll = readScroll(value);
          clearRestoreListener();
          if (scroll && (scroll.x !== 0 || scroll.y !== 0)) {
            const listener = () => {
              clearRestoreListener();
              void webview
                .executeJavaScript(buildRestoreScrollScript(scroll.x, scroll.y))
                .catch(() => {});
            };
            restoreListener = listener;
            webview.addEventListener("dom-ready", listener);
          }
          safeWebviewCall(() => webview.reload(), undefined);
        });
    };
    return () => {
      disposed = true;
      clearRestoreListener();
      reloadRef.current = () => {};
    };
  }, [webview]);

  useEffect(() => {
    if (!webview || !filePath) {
      resourcesRef.current = null;
      readResourcePathsRef.current = async () => [];
      setWatchDirectories([]);
      return;
    }
    let disposed = false;
    let generation = 0;
    const apply = async (urls: unknown) => {
      const current = ++generation;
      const paths = collectLiveReloadResourcePaths(filePath, urls);
      const resources = await fingerprintLiveReloadResources(fileServiceRef.current, paths);
      if (disposed || current !== generation) return;
      resourcesRef.current = resources;
      const directories = resolveLiveReloadWatchDirectories(paths);
      setWatchDirectories((previous) =>
        previous.length === directories.length &&
        previous.every((directory, index) => directory === directories[index])
          ? previous
          : directories,
      );
    };
    const collect = () =>
      webview
        .executeJavaScript(COLLECT_RESOURCES_SCRIPT)
        .catch(() => null)
        .then((urls) => (disposed ? undefined : apply(urls)));
    // The page only recognizes the main HTML before reporting resources.
    void apply(null);
    void collect();
    const handleDomReady = () => void collect();
    webview.addEventListener("dom-ready", handleDomReady);
    readResourcePathsRef.current = () =>
      webview
        .executeJavaScript(READ_RESOURCES_NOW_SCRIPT)
        .catch(() => null)
        .then((urls) => collectLiveReloadResourcePaths(filePath, urls));
    return () => {
      disposed = true;
      webview.removeEventListener("dom-ready", handleDomReady);
      readResourcePathsRef.current = async () => [];
    };
  }, [filePath, webview]);

  useEffect(() => {
    if (watchDirectories.length === 0 || !fileWatcherService) return;
    let cancelled = false;
    const watcherIds: string[] = [];
    const subscriptions: { dispose(): void }[] = [];
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleReload = () => {
      pendingRef.current = true;
      if (!isVisibleRef.current) return;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        if (!cancelled && isVisibleRef.current && pendingRef.current) reloadRef.current();
      }, LIVE_RELOAD_DEBOUNCE_MS);
    };
    const handleChange = async (event: FileWatchEvent) => {
      const resources = resourcesRef.current;
      if (!resources) return;
      if (await isLiveReloadResourceChange(event, resources, fileServiceRef.current)) {
        if (cancelled) return;
        const mainFilePath = [...resources.paths.values()][0];
        const mainKey = mainFilePath === undefined ? null : liveReloadPathKey(mainFilePath);
        // Bugfix (!3450 CR-01): Merge events without changedPath (same anti-shake window changed multiple files, tmp + rename) were previously regarded as
        // "The main HTML has changed", and the main HTML happens to be the one I wrote, so I swallowed the CSS/JS that was changed together without refreshing it.
        // Now recalculate the fingerprints of all resources, and skip the refresh only if "only the main HTML has changed, and it was written by this tab itself".
        const refreshed = await fingerprintLiveReloadResources(fileServiceRef.current, [
          ...resources.paths.values(),
        ]);
        if (cancelled) return;
        const changedKeys = event.changedPath
          ? [liveReloadPathKey(event.changedPath)]
          : [...refreshed.fingerprints].flatMap(([key, fingerprint]) =>
              resources.fingerprints.get(key) === fingerprint ? [] : [key],
            );
        const onlyMainChanged =
          mainKey !== null && changedKeys.length > 0 && changedKeys.every((key) => key === mainKey);
        // Duplicate notification for the same write: The fingerprint of the main HTML (including content hash) is the same as the last time I wrote it down. The content has not changed. It does not refresh and does not ask whether it is self-written.
        // (Self-written records will be consumed the last time, and repeated requests will be regarded as external changes)
        const mainFingerprint = mainKey === null ? undefined : refreshed.fingerprints.get(mainKey);
        if (
          onlyMainChanged &&
          mainKey !== null &&
          mainFingerprint !== undefined &&
          mainFingerprint !== "unknown" &&
          mainFingerprint !== "missing" &&
          mainFingerprint === resources.fingerprints.get(mainKey)
        ) {
          return;
        }
        if (mainFilePath && onlyMainChanged && (await isOwnWriteRef.current?.(mainFilePath))) {
          // Changes written back by the design tool: The page is already like this, without refreshing (the selection and scroll position are not lost).
          // Only replace the fingerprint of the main HTML with the written one (!3450 SG-01): other resources may have been modified at this time, and the event has not yet arrived.
          // Replacing them all together will cause that change to be treated as "unchanged" in subsequent comparisons.
          const fingerprint = refreshed.fingerprints.get(mainKey);
          if (!cancelled && resourcesRef.current === resources && fingerprint !== undefined) {
            const fingerprints = new Map(resources.fingerprints);
            fingerprints.set(mainKey, fingerprint);
            resourcesRef.current = { ...resources, fingerprints };
          }
          return;
        }
        if (!cancelled) scheduleReload();
        return;
      }
      // Files outside the list appear in the resource directory: they may be resources requested after the page is loaded. Read the current list before making a judgment.
      const changedPath = event.changedPath;
      if (!changedPath || cancelled || !shouldLiveReloadForChange(changedPath)) return;
      const changedKey = liveReloadPathKey(changedPath);
      const paths = await readResourcePathsRef.current();
      if (!cancelled && paths.some((path) => liveReloadPathKey(path) === changedKey)) {
        scheduleReload();
      }
    };

    for (const directory of watchDirectories) {
      void fileWatcherService
        .watch({ path: directory, recursive: false })
        .then(({ id }) => {
          if (cancelled) {
            void fileWatcherService.unwatch({ id });
            return;
          }
          watcherIds.push(id);
          subscriptions.push(
            fileWatcherService.onDynamicChange(id)((event) => void handleChange(event)),
          );
        })
        .catch((error: unknown) => {
          if (cancelled) return;
          // Automatic refresh is just a convenience feature; the page will still be available when monitoring fails, and users can still refresh manually.
          logger.warn(
            "[browser-use] Failed to monitor the local page resource directory, and the automatic refresh of the directory is not available.",
            {
              error: error instanceof Error ? error.message : String(error),
            },
          );
        });
    }

    return () => {
      cancelled = true;
      if (debounceTimer) clearTimeout(debounceTimer);
      for (const subscription of subscriptions) subscription.dispose();
      for (const id of watcherIds) void fileWatcherService.unwatch({ id }).catch(() => {});
    };
    // setWatchDirectories retains the old array when the content remains unchanged, dom-ready rereading will not rebuild the watcher
  }, [watchDirectories, fileWatcherService]);

  useEffect(() => {
    pendingRef.current = false;
  }, [filePath]);

  useEffect(() => {
    if (isVisible && pendingRef.current) reloadRef.current();
  }, [isVisible]);
}
