import type {
  CaptureBrowserGuestPageRequest,
  CaptureBrowserGuestPageResult,
} from "@pixcode/shared";
import type { WebElementRect } from "@/lib/webElementContext.js";

// Select elements with screenshots (docs/browser-use/2026-11-03-browser-element-screenshot-and-live-reload-spec.md).
// <webview>.capturePage() on the renderer side will cause the renderer to crash natively, so just like exporting PNG, it is handed over to main to get the frame.
// Main then crops according to the CSS rect and measured "frame/CSS viewport" ratio. DPR, Windows decimal scaling and free size are all converted in main.

/**
 * Wait two frames before reading the viewport: the selector script has removed the highlight layer before resolve, but the removed picture will not be framed until the next composition.
 * If not, a blue highlight box will appear in the screenshot.
 */
const READ_VIEWPORT_AFTER_PAINT_SCRIPT = `new Promise((resolve) => {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    resolve({ width: window.innerWidth, height: window.innerHeight });
  }));
})`;

export interface BrowserElementScreenshotWebview {
  getWebContentsId(): number;
  executeJavaScript(code: string, userGesture?: boolean): Promise<unknown>;
}

function readViewport(value: unknown): { width: number; height: number } | null {
  if (typeof value !== "object" || value === null) return null;
  const { width, height } = value as { width?: unknown; height?: unknown };
  return typeof width === "number" && typeof height === "number" && width > 0 && height > 0
    ? { width, height }
    : null;
}

export async function captureBrowserElementScreenshot({
  captureGuestPage,
  rect,
  webview,
}: {
  captureGuestPage: (
    request: CaptureBrowserGuestPageRequest,
  ) => Promise<CaptureBrowserGuestPageResult>;
  rect: WebElementRect;
  webview: BrowserElementScreenshotWebview;
}): Promise<ArrayBuffer | null> {
  const webContentsId = webview.getWebContentsId();
  if (!(webContentsId > 0)) return null;
  const viewport = readViewport(await webview.executeJavaScript(READ_VIEWPORT_AFTER_PAINT_SCRIPT));
  if (!viewport) return null;
  const result = await captureGuestPage({
    webContentsId,
    clip: {
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      viewportWidth: viewport.width,
      viewportHeight: viewport.height,
    },
  });
  if (!result.success || !result.data) throw new Error(result.error ?? "capture_failed");
  return result.data;
}
