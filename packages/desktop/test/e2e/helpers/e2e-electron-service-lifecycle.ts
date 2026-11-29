export interface E2EElectronServiceBridgeLifecycle {
  initialize: () => Promise<void>;
  probe: () => Promise<void>;
  reset: () => void | Promise<void>;
}

const reloadBridgeByBrowser = new WeakMap<WebdriverIO.Browser, () => Promise<void>>();

export function registerE2EElectronServiceBridgeReload(
  browser: WebdriverIO.Browser,
  reload: () => Promise<void>,
) {
  reloadBridgeByBrowser.set(browser, reload);
}

export async function reloadE2EElectronServiceBridge(browser: WebdriverIO.Browser) {
  const reload = reloadBridgeByBrowser.get(browser);
  if (!reload) {
    throw new Error("Electron service reload callback is not registered");
  }
  await reload();
}

export async function initializeE2EElectronServiceBridge(
  lifecycle: E2EElectronServiceBridgeLifecycle,
) {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await lifecycle.initialize();
      await lifecycle.probe();
      return;
    } catch (error) {
      lastError = error;
      if (attempt === 0) {
        // Bug root cause: wdio-electron-service will swallow the first ContextId initialization exception and return
        // Unavailable API stub; only checking before resolved will cause the renderer preflight to continue to timeout.
        await lifecycle.reset();
      }
    }
  }

  throw new Error("Electron service bridge is still unavailable after two initializations", {
    cause: lastError,
  });
}
