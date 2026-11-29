import { BrowserWindow, ipcMain, webContents, type Session, type WebContents } from "electron";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { constants } from "node:fs";
import { open, realpath, stat, type FileHandle } from "node:fs/promises";
import { basename, dirname, extname, isAbsolute, relative, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath, pathToFileURL } from "node:url";
import { BROWSER_LOCAL_PREVIEW_SCHEME, PlatformChannels } from "@pixcode/shared";
import type { BrowserLocalPreviewContract } from "@desktop/main/browser-local-preview/contract.js";

export const BROWSER_LOCAL_PREVIEW_PRIVILEGES = {
  scheme: BROWSER_LOCAL_PREVIEW_SCHEME,
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
};

function isContained(root: string, path: string): boolean {
  const child = relative(root, path);
  return (
    child !== "" && !isAbsolute(child) && child.split(sep).every((part) => !part.startsWith("."))
  );
}

// After the resource is read by the handle, it no longer goes through net.fetch (it reopens the file according to the path), so it comes with MIME mapping.
// Do not write charset: the encoding of HTML/script/style is still determined by page meta or browser default, consistent with the original file protocol.
const PREVIEW_MIME_BY_EXTENSION: Record<string, string> = {
  ".html": "text/html",
  ".htm": "text/html",
  ".xhtml": "application/xhtml+xml",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".map": "application/json",
  ".wasm": "application/wasm",
  ".xml": "application/xml",
  ".txt": "text/plain",
  ".csv": "text/csv",
  ".pdf": "application/pdf",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".apng": "image/apng",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".bmp": "image/bmp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".ogv": "video/ogg",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  // The following is completed according to the type returned by the extension on Electron 44 / macOS before repairing net.fetch(file://) to avoid changing to the handle after reading.
  // These files cannot be displayed or loaded due to fallback to octet-stream + nosniff (!3740 review SG-01).
  ".md": "text/markdown",
  ".markdown": "text/markdown",
  ".vtt": "text/vtt",
  ".yaml": "application/x-yaml",
  ".yml": "application/x-yaml",
  ".rtf": "text/rtf",
  ".zip": "application/zip",
  ".gltf": "model/gltf+json",
  ".glb": "model/gltf-binary",
  ".heic": "image/heic",
  ".tif": "image/tiff",
  ".tiff": "image/tiff",
  ".flac": "audio/flac",
  ".aac": "audio/aac",
  ".opus": "audio/ogg",
  ".oga": "audio/ogg",
  ".weba": "audio/webm",
  ".mov": "video/quicktime",
  ".m4v": "video/mp4",
  // Before the repair, these three categories were obtained by content sniffing as text/plain; given according to standard types, scripts and manifests can be loaded normally.
  ".log": "text/plain",
  ".cjs": "text/javascript",
  ".webmanifest": "application/manifest+json",
};

// O_NONBLOCK allows the open of special files such as FIFO to return immediately and then be rejected by fstat; otherwise the open will block the handler.
// Windows does not have this flag and does not have a FIFO that can be placed in ordinary directories, so it is not added.
const PREVIEW_OPEN_FLAGS =
  constants.O_RDONLY | (process.platform === "win32" ? 0 : constants.O_NONBLOCK);

/**
 * Open the preview resource and verify the file identity. Returns the bound handle on pass and only uses it for subsequent reads; closes the handle and returns null on rejection.
 *
 * Root cause (ZP-20261105-09): The realpath of the hard link within the subtree is still itself, but shares the same inode with the file outside the subtree.
 * Pure path prefix judgment will be allowed, so the page JS can read .ssh/.env and other files outside the subtree.
 * repair:
 * 1. Open the bound object first, and then do not open it again according to the path, so as to avoid the window of "the path is replaced after the check is passed";
 * 2. The real path must still be within the preview root, and its (dev, ino) must be consistent with the result of the handle fstat;
 * 3. The handle must be an ordinary file and have only one name (nlink === 1), and the file index can be obtained (ino !== 0).
 * Node's fstat/stat on Windows is populated by libuv through the NT interface with dev (volume serial number), ino (file index), nlink (NumberOfLinks),
 * Uses the same set of comparisons as POSIX, no need for platform branches.
 */
async function openPreviewFile(
  root: string,
  path: string,
  warn: (message: string) => void,
): Promise<{ handle: FileHandle; size: number } | null> {
  const handle = await open(path, PREVIEW_OPEN_FLAGS);
  let accepted = false;
  try {
    const named = await realpath(path);
    if (!isContained(root, named)) return null;
    const namedStat = await stat(named, { bigint: true });
    // fstat is placed after the identity comparison, so that nlink's final judgment is as close as possible to the reading action.
    const opened = await handle.stat({ bigint: true });
    if (opened.dev !== namedStat.dev || opened.ino !== namedStat.ino) {
      warn(`[browser-local-preview] opened file identity changed: ${path}`);
      return null;
    }
    if (!opened.isFile()) return null;
    if (opened.nlink !== 1n) {
      warn(`[browser-local-preview] rejected multi-link file (nlink=${opened.nlink}): ${path}`);
      return null;
    }
    if (opened.ino === 0n) {
      warn(`[browser-local-preview] file identity unavailable: ${path}`);
      return null;
    }
    accepted = true;
    return { handle, size: Number(opened.size) };
  } finally {
    if (!accepted) await handle.close();
  }
}

export function createBrowserLocalPreview(
  warn: (message: string) => void = () => {},
): BrowserLocalPreviewContract {
  // A complete exit clears the browser tab; sharing the in-process signing key supports refresh and guest recovery without the need for a second copy of persistent state.
  const key = randomBytes(32);
  const sign = (rootUrl: string) => createHmac("sha256", key).update(rootUrl).digest("hex");
  return {
    async resolveNavigation(input) {
      const source = new URL(input);
      if (source.protocol !== "file:") return input;
      if (source.host || !/\.html?$/i.test(source.pathname))
        throw new Error("Only local HTML can be previewed");
      const path = fileURLToPath(source);
      const root = await realpath(dirname(path));
      const file = await realpath(path);
      if (
        dirname(root) === root ||
        basename(root).startsWith(".") ||
        !isContained(root, file) ||
        !(await stat(file)).isFile()
      ) {
        throw new Error("HTML is outside the preview directory");
      }
      const rootUrl = pathToFileURL(root + sep).href;
      // Windows junction may also point local paths to UNC; network share authorization will still need to be denied after resolution.
      if (new URL(rootUrl).host) throw new Error("Network files cannot be previewed");
      const url = new URL(
        `${BROWSER_LOCAL_PREVIEW_SCHEME}://${sign(rootUrl)}/${encodeURIComponent(rootUrl)}/${encodeURIComponent(basename(path))}`,
      );
      url.search = source.search;
      url.hash = source.hash;
      return url.href;
    },
    async respond(request) {
      try {
        if (request.method !== "GET" && request.method !== "HEAD")
          return new Response(null, { status: 405 });
        const url = new URL(request.url);
        const [, encodedRoot, ...encodedSegments] = url.pathname.split("/");
        const rootUrl = decodeURIComponent(encodedRoot ?? "");
        if (
          url.protocol !== `${BROWSER_LOCAL_PREVIEW_SCHEME}:` ||
          url.port ||
          url.username ||
          url.password ||
          !/^[a-f0-9]{64}$/.test(url.hostname) ||
          !timingSafeEqual(Buffer.from(url.hostname, "hex"), Buffer.from(sign(rootUrl), "hex"))
        ) {
          return new Response(null, { status: 403 });
        }
        const root = fileURLToPath(rootUrl);
        const canonicalRoot = await realpath(root);
        if (resolve(root) !== canonicalRoot) return new Response(null, { status: 403 });
        const segments = encodedSegments.map(decodeURIComponent);
        if (
          !segments.length ||
          segments.some(
            (part) => !part || part.startsWith(".") || part.includes("\0") || /[\\/:]/.test(part),
          )
        ) {
          return new Response(null, { status: 403 });
        }
        // The original cross-file permissions of the file page are not restricted by the sandbox; the preview only hands over resources that pass handle identity verification to the loader.
        const path = resolve(canonicalRoot, ...segments);
        const opened = await openPreviewFile(canonicalRoot, path, warn);
        if (!opened) return new Response(null, { status: 403 });
        const { handle, size } = opened;
        const headers = new Headers({
          "Content-Type":
            PREVIEW_MIME_BY_EXTENSION[extname(path).toLowerCase()] ?? "application/octet-stream",
          "Content-Length": String(size),
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        });
        if (request.method === "HEAD" || size === 0) {
          await handle.close();
          return new Response(request.method === "HEAD" ? null : new Uint8Array(0), {
            status: 200,
            headers,
          });
        }
        // Only verified handles are read; they are automatically closed by FileHandle when the stream ends or is canceled.
        // Only the length when fstat is read: Content-Length is taken from the same fstat, and when the file is rewritten by the dev server during reading,
        // Reading EOF will cause the actual number of bytes to be inconsistent with the declaration, and Chromium will evaluate it as ERR_CONTENT_LENGTH_MISMATCH (review !3740).
        // Empty files have been returned above because end: -1 is not a legal range.
        return new Response(
          Readable.toWeb(handle.createReadStream({ start: 0, end: size - 1 })) as ReadableStream,
          { status: 200, headers },
        );
      } catch {
        return new Response(null, { status: 404 });
      }
    },
  };
}

export function installBrowserLocalPreview(
  browserSession: Session,
  warn?: (message: string) => void,
): void {
  // Only works on the built-in browser partition; the original file is sealed first, and the unrestricted loader must not be returned even if the initialization fails.
  browserSession.protocol.handle("file", () => Response.error());
  const preview = createBrowserLocalPreview(warn);
  browserSession.protocol.handle(BROWSER_LOCAL_PREVIEW_SCHEME, (request) =>
    preview.respond(request),
  );
  const generations = new WeakMap<WebContents, number>();
  ipcMain.handle(PlatformChannels.BrowserViewLoadUrl, async (event, payload: unknown) => {
    if (
      !payload ||
      typeof payload !== "object" ||
      !("webContentsId" in payload) ||
      !("url" in payload) ||
      typeof payload.webContentsId !== "number" ||
      !Number.isSafeInteger(payload.webContentsId) ||
      typeof payload.url !== "string"
    ) {
      throw new TypeError("Invalid browser navigation");
    }
    const win = BrowserWindow.fromWebContents(event.sender);
    const guest = webContents.fromId(payload.webContentsId);
    if (
      !win ||
      win.webContents !== event.sender ||
      event.senderFrame !== event.sender.mainFrame ||
      !guest ||
      guest.hostWebContents !== event.sender ||
      guest.session !== browserSession
    ) {
      throw new Error("Browser navigation owner mismatch");
    }
    const protocol = new URL(payload.url).protocol;
    if (
      !["about:", "data:", "file:", "http:", "https:", `${BROWSER_LOCAL_PREVIEW_SCHEME}:`].includes(
        protocol,
      )
    )
      throw new Error("Unsupported browser URL");
    const generation = (generations.get(guest) ?? 0) + 1;
    generations.set(guest, generation);
    const isCurrent = () => !guest.isDestroyed() && generations.get(guest) === generation;
    try {
      const url = await preview.resolveNavigation(payload.url);
      // File IO may complete later than the next navigation, and old results must not take the user back to old pages.
      if (isCurrent()) await guest.loadURL(url);
    } catch (error) {
      // File errors that are replaced by the new navigation cannot be written back to the UI to prevent the new page from being overwritten by the old error despite being successful.
      if (isCurrent()) throw error;
    }
  });
}
