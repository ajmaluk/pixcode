import type {
  CaptureBrowserGuestPageRequest,
  CaptureBrowserGuestPageResult,
  SaveFileRequest,
  SaveFileResult,
} from "@pixcode/shared";
import { isDefaultBrowserOpenableUrl } from "@/embeddedBrowserHelpers.js";

// Built-in browser "Export PNG/PDF" for human users (docs/browser-use/2026-10-16-browser-device-presets-and-export-spec.md).
// PDF is directly called <webview>.printToPDF by the renderer; PNG must get the frame through main (the capturePage on the renderer side will let
// The renderer natively crashes, which is the same pitfall that Agent screenshots avoid). Both are saved via the existing saveFile and do not change guest metrics.

export type BrowserPageExportKind = "pdf" | "png";

export type BrowserPageExportResult =
  | { status: "saved"; path: string }
  | { status: "canceled" }
  | { status: "failed"; error: string };

export interface BrowserPageExportWebview {
  /** guest webContents id; valid after dom-ready, main takes frames accordingly */
  getWebContentsId(): number;
  printToPDF(options: {
    printBackground?: boolean;
    preferCSSPageSize?: boolean;
  }): Promise<Uint8Array>;
  getTitle(): string;
}

const MAX_FILE_STEM_LENGTH = 120;
// Characters not allowed in Windows and macOS file names, plus control characters (including newlines and tabs).
const UNSAFE_FILE_NAME_CHARS = /[\\/:*?"<>|\p{Cc}]+/gu;

/** Use the page title to suggest file names: remove unallowed characters, collapse whitespace, truncate; return to page if empty. */
export function browserExportFileName(title: string, kind: BrowserPageExportKind): string {
  const stem = title
    .replace(UNSAFE_FILE_NAME_CHARS, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_FILE_STEM_LENGTH)
    .trim();
  return `${stem || "page"}.${kind}`;
}

/** The same conditions are available as "Open in default browser": only Web URLs and file URLs are allowed. */
export function canExportBrowserPage(url: string): boolean {
  return Boolean(url) && isDefaultBrowserOpenableUrl(url);
}

function toOwnedArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  // Uint8Array may be a view of a larger buffer; copy out the independent ArrayBuffer and then use IPC structured clone.
  return Uint8Array.from(bytes).buffer;
}

async function readExportBytes({
  captureGuestPage,
  kind,
  webview,
}: {
  captureGuestPage: (
    request: CaptureBrowserGuestPageRequest,
  ) => Promise<CaptureBrowserGuestPageResult>;
  kind: BrowserPageExportKind;
  webview: BrowserPageExportWebview;
}): Promise<ArrayBuffer> {
  if (kind === "pdf") {
    return toOwnedArrayBuffer(
      await webview.printToPDF({ printBackground: true, preferCSSPageSize: true }),
    );
  }
  const webContentsId = webview.getWebContentsId();
  if (!(webContentsId > 0)) throw new Error("guest_not_ready");
  const captured = await captureGuestPage({ webContentsId });
  if (!captured.success || !captured.data) throw new Error(captured.error ?? "capture_failed");
  return captured.data;
}

export async function exportBrowserPage({
  captureGuestPage,
  kind,
  saveFile,
  webview,
}: {
  captureGuestPage: (
    request: CaptureBrowserGuestPageRequest,
  ) => Promise<CaptureBrowserGuestPageResult>;
  kind: BrowserPageExportKind;
  saveFile: (request: SaveFileRequest) => Promise<SaveFileResult>;
  webview: BrowserPageExportWebview;
}): Promise<BrowserPageExportResult> {
  try {
    const data = await readExportBytes({ captureGuestPage, kind, webview });
    const saved = await saveFile({
      data,
      suggestedName: browserExportFileName(webview.getTitle(), kind),
    });
    if (saved.canceled) return { status: "canceled" };
    if (!saved.success || !saved.path)
      return { status: "failed", error: saved.error ?? "save_failed" };
    return { status: "saved", path: saved.path };
  } catch (error) {
    return { status: "failed", error: error instanceof Error ? error.message : String(error) };
  }
}
