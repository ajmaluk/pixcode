interface WorkspaceShellWindowChromeOptions {
  isMacDesktop?: boolean;
  isWindowsDesktop?: boolean;
  isLinuxDesktop?: boolean;
  macOSMajorVersion?: number | null;
  isWindowsMaximized: boolean;
  supportsNativeRoundedCorners: boolean | null;
}

type WorkspaceShellPlatformRadiusOptions = Pick<
  WorkspaceShellWindowChromeOptions,
  "isMacDesktop" | "isWindowsDesktop" | "isLinuxDesktop" | "macOSMajorVersion"
>;

export function resolveWorkspaceShellPanelRadiusPx({
  isMacDesktop,
  isWindowsDesktop,
  macOSMajorVersion,
}: WorkspaceShellPlatformRadiusOptions): number {
  if (isWindowsDesktop) return 6;
  // Ignoring the macOS version will make Sequoia's inner 12px rounded corners inconsistent with the native window's small rounded corners.
  // Keep 4px as outer space, use 6px for old systems and unknown versions, and use 12px only to clearly identify Tahoe 26+.
  if (isMacDesktop) return (macOSMajorVersion ?? 0) >= 26 ? 12 : 6;
  return 12;
}

export function resolveWorkspaceShellResizeHandleInsetPx(
  options: WorkspaceShellPlatformRadiusOptions,
): number {
  return resolveWorkspaceShellPanelRadiusPx(options) + (options.isWindowsDesktop ? 6 : 4);
}

export function resolveWorkspaceShellWindowChromeClass({
  isMacDesktop,
  isWindowsDesktop,
  isLinuxDesktop,
  macOSMajorVersion,
  supportsNativeRoundedCorners,
}: WorkspaceShellWindowChromeOptions): string {
  // Linux uses xl consistently with the settings page; the panel has a separate blank space and does not bear the outer edge of the system window.
  if (isLinuxDesktop) return "rounded-xl border border-border";
  if (!isWindowsDesktop) {
    const radius = resolveWorkspaceShellPanelRadiusPx({ isMacDesktop, macOSMajorVersion });
    return radius === 6 ? "rounded-md border border-border" : "rounded-xl border border-border";
  }

  if (supportsNativeRoundedCorners === null) {
    // "Unknown" cannot be interpreted directly as Windows 10 when the bridge is unavailable or the first query has not yet completed.
    // Maintain the pre-change style to prevent Win11 from permanently degenerating into a right-angle appearance on the failed path.
    return "rounded-md border border-border";
  }

  if (!supportsNativeRoundedCorners) {
    // Only drawing the right rounded corners uniformly according to the Windows platform will cause problems in Windows 10 which does not support native rounded corners.
    // Forge a layer of window appearance. Only the right outer corner is straightened, and the three original weak borders of the panel cannot be deleted.
    return "rounded-l-md border border-border";
  }

  // The old maximization rules treat the panel as the outer edge of the system window, eliminating rounded corners and three borders.
  // The existing independent platform of the panel is left blank, and the complete rounded corners and borders must be maintained when maximized.
  // Writing pixel rounded corners directly will bypass the design token; the Windows panel reuses rounded-md (default 6px).
  return "rounded-md border border-border";
}
