import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

describe("CR desktop crashes and restarts", () => {
  before(async () => {
    await prepareV4ConversationE2E({ skipProvider: true });
  });

  it("CR01/02/05: The real renderer crash can be canceled and the error page can be restarted directly", async () => {
    const url = await browser.getUrl();
    await browser.electron.execute((electron, url) => {
      const win = electron.BrowserWindow.getAllWindows().find(
        (item) => item.webContents.getURL() === url,
      )!;
      const state = {
        dialogs: [] as Electron.MessageBoxOptions[],
        order: [] as string[],
        originalDialog: electron.dialog.showMessageBox,
        originalRelaunch: electron.app.relaunch,
        originalExit: electron.app.exit,
        originalQuit: electron.app.quit,
      };
      Object.assign(globalThis, { __crashRestartTest: state });
      electron.app.relaunch = () => {
        state.order.push("relaunch");
      };
      electron.app.exit = () => {
        state.order.push("exit");
      };
      electron.app.quit = () => {
        state.order.push("quit");
      };
      electron.dialog.showMessageBox = (async (...args: unknown[]) => {
        state.dialogs.push(args.at(-1) as Electron.MessageBoxOptions);
        // Repeated incidents of the same incident cannot overlap recovery pop-ups.
        win.webContents.emit("render-process-gone", {}, { reason: "crashed", exitCode: 1 });
        // Native dialog border selects "Later"; the page does crash and then reloads only to restore the WebDriver channel.
        setTimeout(() => win.webContents.reload(), 200);
        return { response: 1, checkboxChecked: false };
      }) as typeof electron.dialog.showMessageBox;
      win.webContents.emit("render-process-gone", {}, { reason: "clean-exit", exitCode: 0 });
      win.webContents.emit("render-process-gone", {}, { reason: "killed", exitCode: 0 });
    }, url);
    try {
      expect(await readEvidence()).toEqual({ dialogs: [], order: [] });
      await browser.electron.execute(async (electron) => {
        const auxiliary = new electron.BrowserWindow({ show: false });
        await auxiliary.loadURL("data:text/html,<h1>E2E_AUXILIARY_CRASH</h1>");
        await new Promise<void>((resolve) => {
          auxiliary.webContents.once("render-process-gone", () => resolve());
          auxiliary.webContents.forcefullyCrashRenderer();
        });
        auxiliary.destroy();
      });
      expect(await readEvidence()).toEqual({ dialogs: [], order: [] });
      await browser.electron.execute(async (electron, url) => {
        const win = electron.BrowserWindow.getAllWindows().find(
          (item) => item.webContents.getURL() === url,
        )!;
        // The Main debugging channel does not depend on the renderer; it waits for the real reload after the test dialog box is completed and canceled.
        // Otherwise, if you just observe the pop-up window and then execute the DOM command, it will be rejected by WebDriver while the page still crashes.
        await new Promise<void>((resolve) => {
          win.webContents.once("did-finish-load", () => resolve());
          win.webContents.forcefullyCrashRenderer();
        });
      }, url);
      await browser.waitUntil(
        async () => {
          try {
            return (await readEvidence()).dialogs.length === 1;
          } catch {
            return false;
          }
        },
        { timeout: 30_000 },
      );
      const cancelled = await readEvidence();
      expect(cancelled.dialogs[0]!.buttons).toHaveLength(2);
      expect(cancelled.order).toEqual([]);

      await browser.waitUntil(() =>
        inRenderer(
          url,
          () =>
            document.body.classList.contains("pixcode-startup-ready") &&
            !document.getElementById("loading"),
        ),
      );

      // Set the fault status at the root boundary of the real entrance; independent browser acceptance also covers the real sub-component and throws an error.
      await inRenderer(url, () => {
        localStorage.setItem("pixcode-locale-preference", "en-US");
        const root = document.getElementById("root")!;
        const key = Object.keys(root).find((name) => name.startsWith("__reactContainer$"))!;
        type Fiber = {
          stateNode?: {
            current?: Fiber;
            props?: { onRestart?: unknown };
            setState?: (value: unknown) => void;
          };
          child?: Fiber;
          sibling?: Fiber;
        };
        const container = (root as unknown as Record<string, Fiber>)[key]!;
        const queue = [container.stateNode?.current ?? container];
        while (queue.length) {
          const node = queue.pop()!;
          if (node.stateNode?.props?.onRestart && node.stateNode.setState) {
            node.stateNode.setState({ error: new Error("E2E_CRASH_RESTART"), componentStack: "" });
            return;
          }
          if (node.child) queue.push(node.child);
          if (node.sibling) queue.push(node.sibling);
        }
        throw new Error("The Desktop root boundary did not inject restart capability");
      });
      await browser.waitUntil(() =>
        inRenderer(url, () => {
          const button = document.querySelector<HTMLElement>('[data-testid="app-error-restart"]');
          if (!button) return false;
          const rect = button.getBoundingClientRect();
          const target = document.elementFromPoint(
            rect.x + rect.width / 2,
            rect.y + rect.height / 2,
          );
          return rect.width > 0 && (target === button || button.contains(target));
        }),
      );
      const clickRestart = () =>
        inRenderer(url, () => {
          document.querySelector<HTMLElement>('[data-testid="app-error-restart"]')!.click();
        });
      await clickRestart();
      await browser.waitUntil(async () => (await readEvidence()).order.length === 2);
      expect((await readEvidence()).order).toEqual(["relaunch", "exit"]);
      await clickRestart();
      expect((await readEvidence()).order).toEqual(["relaunch", "exit"]);
      const artifacts = process.env.PIXCODE_E2E_ARTIFACT_DIR!;
      await mkdir(artifacts, { recursive: true });
      await inRenderer(
        url,
        () =>
          new Promise<void>((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
          }),
      );
      const screenshot = await browser.electron.execute(async (electron, url) => {
        const win = electron.BrowserWindow.getAllWindows().find(
          (item) => item.webContents.getURL() === url,
        )!;
        return (await win.webContents.capturePage()).toPNG().toString("base64");
      }, url);
      await writeFile(join(artifacts, "crash-error-page.png"), Buffer.from(screenshot, "base64"));
      await writeFile(
        join(artifacts, "crash-restart.json"),
        JSON.stringify(await readEvidence(), null, 2),
      );
    } finally {
      await browser.electron.execute((electron) => {
        const state = (
          globalThis as typeof globalThis & {
            __crashRestartTest: {
              originalDialog: typeof electron.dialog.showMessageBox;
              originalRelaunch: typeof electron.app.relaunch;
              originalExit: typeof electron.app.exit;
              originalQuit: typeof electron.app.quit;
            };
          }
        ).__crashRestartTest;
        electron.dialog.showMessageBox = state.originalDialog;
        electron.app.relaunch = state.originalRelaunch;
        electron.app.exit = state.originalExit;
        electron.app.quit = state.originalQuit;
      });
    }
  });
});

async function readEvidence() {
  return browser.electron.execute(() => {
    const state = (
      globalThis as typeof globalThis & {
        __crashRestartTest: {
          dialogs: Electron.MessageBoxOptions[];
          order: string[];
        };
      }
    ).__crashRestartTest;
    return { dialogs: state.dialogs, order: state.order };
  });
}

// ChromeDriver will remember a crashed target and reject DOM commands even if the renderer has been reloaded.
// Subsequent operations enter the real renderer through the Main debugging channel and continue to verify the React button, preload and IPC.
async function inRenderer<T>(url: string, run: () => T): Promise<T> {
  return browser.electron.execute(
    (electron, url, script) => {
      const win = electron.BrowserWindow.getAllWindows().find(
        (item) => item.webContents.getURL() === url,
      )!;
      return win.webContents.executeJavaScript(`(${script})()`);
    },
    url,
    run.toString(),
  ) as Promise<T>;
}
