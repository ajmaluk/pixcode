import { readFile, readdir, writeFile, rename } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export interface HostFaultControl {
  tracePaths?: string[];
  files?: Array<{
    id: string;
    path: string;
    operation: "readFile" | "readdir" | "writeFile";
    action: "hold" | "fail";
    once?: boolean;
    rejectAfterRelease?: boolean;
  }>;
  released?: string[];
}
export async function setHostFaults(control: HostFaultControl) {
  const path = join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "host-fault-control.json");
  await writeFile(path + ".tmp", JSON.stringify(control));
  await rename(path + ".tmp", path);
}
export async function readHostBoundary() {
  const root = process.env.PIXCODE_E2E_ARTIFACT_DIR!;
  return (
    await Promise.all(
      (
        await readdir(root)
      )
        .filter((p) => /^host-boundary-\d+\.jsonl$/u.test(p))
        .map(async (p) =>
          (await readFile(join(root, p), "utf8"))
            .trim()
            .split("\n")
            .filter(Boolean)
            .map(
              (line) =>
                JSON.parse(line) as {
                  pid: number;
                  kind: string;
                  id?: string;
                  offset?: number;
                  paths?: string[];
                  operation?: string;
                  stack?: string;
                  readCounts?: Record<string, number>;
                },
            ),
        ),
    )
  ).flat();
}
export async function waitForHostBoundary(kind: string, id?: string) {
  await browser.waitUntil(
    async () => (await readHostBoundary()).some((r) => r.kind === kind && (!id || r.id === id)),
    { timeout: 15000, timeoutMsg: `Missing Host boundary event ${kind}/${id ?? ""}` },
  );
}
/** The test side controls the Electron window to discover and preload the file/IPC fault boundary, and calls the product with the activate path. */
export async function openSubagentHostWindow() {
  return openFaultInjectedHostWindow(
    fileURLToPath(new URL("./subagent-host-faults.cjs", import.meta.url)),
  );
}

/** env only injects the Host of the new window, such as PIXCODE_E2E_FS_FAULTS, and does not affect existing windows. */
export async function openFaultInjectedHostWindow(
  preloadPath: string,
  env: Record<string, string> = {},
) {
  await setHostFaults({});
  const handles = await browser.getWindowHandles();
  const windowId = await browser.electron.execute(
    async (electron, preload, root, extraEnv) => {
      const originalWindows = electron.BrowserWindow.getAllWindows;
      const originalFork = electron.utilityProcess.fork;
      let didFork!: () => void;
      const forked = new Promise<void>((resolve) => {
        didFork = resolve;
      });
      const created = new Promise<number>((resolve) =>
        electron.app.once("browser-window-created", (_event, window) => {
          electron.BrowserWindow.getAllWindows = originalWindows;
          resolve(window.id);
        }),
      );
      electron.utilityProcess.fork = (path, args, options) => {
        electron.utilityProcess.fork = originalFork;
        const child = originalFork(preload, [path, ...(args ?? [])], {
          ...options,
          env: { ...options?.env, ...extraEnv, PIXCODE_E2E_HOST_FAULT_ROOT: root },
        });
        didFork();
        return child;
      };
      electron.BrowserWindow.getAllWindows = () => [];
      try {
        electron.app.emit("activate");
        const [id] = await Promise.all([created, forked]);
        return id;
      } finally {
        electron.BrowserWindow.getAllWindows = originalWindows;
        electron.utilityProcess.fork = originalFork;
      }
    },
    preloadPath,
    process.env.PIXCODE_E2E_ARTIFACT_DIR!,
    env,
  );
  let handle = "";
  await browser.waitUntil(
    async () => {
      handle = (await browser.getWindowHandles()).find((h) => !handles.includes(h)) ?? "";
      return Boolean(handle);
    },
    { timeout: 30000 },
  );
  await browser.switchToWindow(handle);
  await waitForHostBoundary("ready");
  return { windowId, handle };
}
