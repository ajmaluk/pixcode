export interface E2EBrowserTargetInfo {
  id: string | null;
  type: string;
  url: string;
}

export interface E2EWebDriverPageHandleCandidate {
  handle: string;
  targetUrl: string;
}

export function collectE2EWebDriverPageHandleCandidates(
  handles: string[],
  targets: E2EBrowserTargetInfo[],
): E2EWebDriverPageHandleCandidate[] {
  const pageTargetsById = new Map(
    targets
      .filter(
        (target): target is E2EBrowserTargetInfo & { id: string } =>
          target.type === "page" && typeof target.id === "string" && target.id.length > 0,
      )
      .map((target) => [target.id, target] as const),
  );

  // Reason for fix: CDP targetId only appears in the handle table of ChromeDriver at the same time.
  // It can be used as a WebDriver window; directly pass the Puppeteer targetId to switchToWindow.
  // Will silently stay in the chrome-error app target when the long batch target table is out of sync.
  return handles.flatMap((handle) => {
    const target = pageTargetsById.get(handle);
    return target ? [{ handle, targetUrl: target.url }] : [];
  });
}
