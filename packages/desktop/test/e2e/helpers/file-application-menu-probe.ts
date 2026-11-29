import {
  PlatformChannels,
  type FileApplicationInfo,
  type FileApplicationTarget,
} from "@pixcode/shared";

type Handler = (...args: unknown[]) => unknown;
declare global {
  var __apcFileApplications:
    | {
        calls: Array<{ applicationId: string; target: FileApplicationTarget }>;
        revealCalls: string[];
        locateCalls: Array<{ editorId: string; path: string; pathKind?: string }>;
        restore(): void;
      }
    | undefined;
}

/**
 * Only replaces the IPC of the target file in the isolated E2E main process; no real external applications are launched or installed.
 * "Open in file manager" during installation (OpenInFileManager opens the directory, OpenInEditor locates and selects the file)
 * All parameters are only recorded and Finder/Explorer is not actually launched.
 */
export async function installFileApplicationMenuProbe(
  targetPath: string,
  applications: FileApplicationInfo[],
) {
  await browser.electron.execute(
    (electron, channels, targetPath, applications) => {
      if (globalThis.__apcFileApplications)
        throw new Error("File application probe already installed");
      const handlers = (electron.ipcMain as unknown as { _invokeHandlers: Map<string, Handler> })
        ._invokeHandlers;
      const query = handlers.get(channels.GetFileApplications);
      const open = handlers.get(channels.OpenFileWithApplication);
      const reveal = handlers.get(channels.OpenInFileManager);
      const locate = handlers.get(channels.OpenInEditor);
      if (!query || !open || !reveal || !locate)
        throw new Error("File application IPC handlers unavailable");
      // Reason for repair: The path separator/drive letter case sent by the Windows rendering process may be different from the realpath. Strict === will cause the probe to
      // Missing matching, falling back to the real application enumeration, the menu content is inconsistent with the fixture; forward slashes are unified before comparison.
      // Ignore case on Windows only: POSIX file systems are case-sensitive, and the probe cannot swallow case errors for the product.
      const normalizePath = (path: string) => {
        const slashed = path.split("\\").join("/");
        return process.platform === "win32" ? slashed.toLowerCase() : slashed;
      };
      const samePath = (candidate: unknown) =>
        typeof candidate === "string" && normalizePath(candidate) === normalizePath(targetPath);
      const probe = {
        calls: [] as Array<{ applicationId: string; target: FileApplicationTarget }>,
        revealCalls: [] as string[],
        locateCalls: [] as Array<{ editorId: string; path: string; pathKind?: string }>,
        restore() {
          handlers.set(channels.GetFileApplications, query);
          handlers.set(channels.OpenFileWithApplication, open);
          handlers.set(channels.OpenInFileManager, reveal);
          handlers.set(channels.OpenInEditor, locate);
          delete globalThis.__apcFileApplications;
        },
      };
      handlers.set(channels.GetFileApplications, (event, target) =>
        samePath((target as FileApplicationTarget)?.path) ? applications : query(event, target),
      );
      handlers.set(channels.OpenFileWithApplication, (event, payload) => {
        const request = payload as { applicationId: string; target: FileApplicationTarget };
        if (!samePath(request?.target?.path)) return open(event, payload);
        probe.calls.push(request);
        return { success: true };
      });
      handlers.set(channels.OpenInFileManager, (_event, path) => {
        probe.revealCalls.push(path as string);
        return { success: true };
      });
      handlers.set(channels.OpenInEditor, (_event, payload) => {
        const request = payload as {
          editorId: string;
          path: string;
          options?: { pathKind?: string };
        };
        probe.locateCalls.push({
          editorId: request.editorId,
          path: request.path,
          pathKind: request.options?.pathKind,
        });
        return { success: true };
      });
      globalThis.__apcFileApplications = probe;
    },
    PlatformChannels,
    targetPath,
    applications,
  );
}

export async function readFileApplicationMenuProbe() {
  return browser.electron.execute(() => globalThis.__apcFileApplications?.calls ?? []);
}

export async function readFileManagerRevealProbe() {
  return browser.electron.execute(() => globalThis.__apcFileApplications?.revealCalls ?? []);
}

export async function readFileLocateProbe() {
  return browser.electron.execute(() => globalThis.__apcFileApplications?.locateCalls ?? []);
}

export async function restoreFileApplicationMenuProbe() {
  await browser.electron.execute(() => globalThis.__apcFileApplications?.restore());
}
