type AppBadgeSetter = (count: number) => void;

export function parseWindowUnreadCount(payload: unknown): number | null {
  if (typeof payload !== "number" || !Number.isInteger(payload) || payload < 0) {
    return null;
  }

  return payload;
}

// The unread values ​​reported by each window have been unified into the "global authoritative tree count" (the blue dots in the sidebar have the same origin), and are not the window's private values:
// When there are multiple windows, all windows report the same number. Take max instead of sum to avoid doubling the index when multiple main windows are opened in the future.
export function maxWindowUnreadCounts(windowUnreadCountMap: ReadonlyMap<number, number>): number {
  let maxUnreadCount = 0;

  for (const unreadCount of windowUnreadCountMap.values()) {
    maxUnreadCount = Math.max(maxUnreadCount, unreadCount);
  }

  return maxUnreadCount;
}

// App-level badge: macOS Dock / Linux LauncherEntry. spec see docs/desktop/windows-taskbar-unread-badge.md
export function supportsAppUnreadBadge(platform: NodeJS.Platform): boolean {
  return platform === "darwin" || platform === "linux";
}

// Windows' app.setBadgeCount is no-op, and the taskbar badge must use window-level overlay (setOverlayIcon).
export function supportsWindowOverlayBadge(platform: NodeJS.Platform): boolean {
  return platform === "win32";
}

// The taskbar overlay is drawn by the main process and only recognizes string text; 0 returns null to remove the subscript.
export function resolveBadgeOverlayLabel(totalUnreadCount: number): string | null {
  if (!Number.isInteger(totalUnreadCount) || totalUnreadCount <= 0) {
    return null;
  }

  return totalUnreadCount > 9 ? "9+" : String(totalUnreadCount);
}

export function syncUnreadBadgeForPlatform(options: {
  platform: NodeJS.Platform;
  totalUnreadCount: number;
  setBadgeCount: AppBadgeSetter;
  applyOverlay: (label: string | null) => void;
}): void {
  if (supportsAppUnreadBadge(options.platform)) {
    options.setBadgeCount(options.totalUnreadCount);
    return;
  }

  if (supportsWindowOverlayBadge(options.platform)) {
    options.applyOverlay(resolveBadgeOverlayLabel(options.totalUnreadCount));
  }
}

// ---- Windows taskbar overlay badge image (pure pixel rendering, does not rely on electrons, easy for single testing)----
// Historical note: Overlay once drew its own digital bubbles (5×7 dot matrix font). In 2026-10, it was changed to pure red dots and then digital rendering.
// There is no consumer anymore, and the font and anchor parameters are deleted together; counting only goes into the accessibility description.

const BADGE_CIRCLE_COLOR = { red: 229, green: 57, blue: 53 } as const;

export interface AntialiasedDotOptions {
  size: number;
  centerX: number;
  centerY: number;
  radius: number;
  supersample?: number;
}

/** 4× supersampled pure red premultiplied BGRA dots; used by taskbar overlay. */
export function renderAntialiasedStatusDotPixels(options: AntialiasedDotOptions): Uint8Array {
  const supersample = options.supersample ?? 4;
  const pixels = new Uint8Array(options.size * options.size * 4);
  const samplesPerPixel = supersample * supersample;

  for (let y = 0; y < options.size; y += 1) {
    for (let x = 0; x < options.size; x += 1) {
      let coveredSamples = 0;
      for (let sy = 0; sy < supersample; sy += 1) {
        for (let sx = 0; sx < supersample; sx += 1) {
          const sampleX = x + (sx + 0.5) / supersample;
          const sampleY = y + (sy + 0.5) / supersample;
          const dx = sampleX - options.centerX;
          const dy = sampleY - options.centerY;
          if (dx * dx + dy * dy <= options.radius * options.radius) coveredSamples += 1;
        }
      }

      if (coveredSamples === 0) continue;
      const coverage = coveredSamples / samplesPerPixel;
      const offset = (y * options.size + x) * 4;
      // Premultiplied alpha: Anti-aliased edges remain the same red color and do not blend with the basemap into white or dirty edges.
      pixels[offset] = Math.round(BADGE_CIRCLE_COLOR.blue * coverage);
      pixels[offset + 1] = Math.round(BADGE_CIRCLE_COLOR.green * coverage);
      pixels[offset + 2] = Math.round(BADGE_CIRCLE_COLOR.red * coverage);
      pixels[offset + 3] = Math.round(coverage * 255);
    }
  }

  return pixels;
}

/**
 * Windows taskbar overlay fixed display 16×16. Directly giving the hard-edged 32px circle to Shell for scaling will produce
 * Blur/Notch; here supersampled at the target size, producing solid red, anti-aliased, premultiplied BGRA dots.
 * scale=1 produces a native 16px representation, scale=2 produces a 32px high DPI representation.
 */
export type TaskbarOverlayLayout = "windows-10" | "windows-11";

export function renderTaskbarStatusDotPixels(
  scale: 1 | 2 = 1,
  layout: TaskbarOverlayLayout = "windows-11",
): Uint8Array {
  // The two generations of Windows Shell have different placement points for the taskbar of the 16×16 overlay:
  // Win10 needs to be anchored in the lower right corner of the canvas; Win11 has placed the entire overlay on the corner of the icon, which needs to be centered in the canvas.
  // Otherwise, a secondary offset is formed. A fixed circle center cannot match two generations of taskbars at the same time.
  const center = layout === "windows-10" ? 11.25 : 8;
  return renderAntialiasedStatusDotPixels({
    size: 16 * scale,
    centerX: center * scale,
    centerY: center * scale,
    radius: 3.5 * scale,
  });
}

// Only the "window with taskbar button" capability is required to facilitate the injection of fake windows in single tests;
// The skipTaskbar window (CUA indicator, etc.) setting overlay has no side effects and does not need to be excluded one by one.
export type TaskbarOverlayWindow = {
  isDestroyed(): boolean;
  setOverlayIcon(overlay: unknown, description: string): void;
};

export function applyTaskbarOverlayToWindows(options: {
  label: string | null;
  windows: Iterable<TaskbarOverlayWindow>;
  badgeImageForLabel: (label: string) => unknown;
}): void {
  const image = options.label ? options.badgeImageForLabel(options.label) : null;
  const description = options.label ? `${options.label} unread tasks` : "";

  for (const win of options.windows) {
    if (win.isDestroyed()) {
      continue;
    }

    win.setOverlayIcon(image, description);
  }
}

// The badge only changes when the task is completed/viewed, and the update frequency is event level; the badge image is cached by label to avoid repeated rendering.
// The electron side (BrowserWindow.getAllWindows/nativeImage.createFromBitmap) is injected by desktopWindowLifecycle.
export function createWindowsTaskbarOverlayApplier(deps: {
  getAllWindows: () => Iterable<TaskbarOverlayWindow>;
  createBadgeImage: (label: string) => unknown;
}): (label: string | null) => void {
  const badgeImageCache = new Map<string, unknown>();

  return (label) => {
    applyTaskbarOverlayToWindows({
      label,
      windows: deps.getAllWindows(),
      badgeImageForLabel: (cachedLabel) => {
        const cachedImage = badgeImageCache.get(cachedLabel);
        if (cachedImage) {
          return cachedImage;
        }

        const image = deps.createBadgeImage(cachedLabel);
        badgeImageCache.set(cachedLabel, image);
        return image;
      },
    });
  };
}
