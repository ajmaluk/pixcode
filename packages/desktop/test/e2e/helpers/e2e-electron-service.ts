import ElectronWorkerService, { launcher as ElectronLauncherService } from "wdio-electron-service";

import {
  initializeE2EElectronServiceBridge,
  registerE2EElectronServiceBridgeReload,
} from "./e2e-electron-service-lifecycle.js";

export const launcher: typeof ElectronLauncherService = ElectronLauncherService;

export default class ReloadAwareE2EElectronService extends ElectronWorkerService {
  private capabilities: WebdriverIO.Capabilities | null = null;
  private specs: string[] = [];
  private instance: WebdriverIO.Browser | WebdriverIO.MultiRemoteBrowser | null = null;

  override async before(
    capabilities: WebdriverIO.Capabilities,
    specs: string[],
    instance: WebdriverIO.Browser | WebdriverIO.MultiRemoteBrowser,
  ) {
    this.capabilities = capabilities;
    this.specs = specs;
    this.instance = instance;
    await this.initializeAndProbe(capabilities, specs, instance);
    if (!instance.isMultiremote) {
      // Bug root cause: reloadSession will not re-execute service.before; change the current service instance
      // onReload is registered with the browser, ensuring that the reload helper can explicitly rebuild the CDP bridge and complete the probe.
      registerE2EElectronServiceBridgeReload(instance as WebdriverIO.Browser, () =>
        this.onReload(),
      );
    }
  }

  async onReload() {
    if (!this.capabilities || !this.instance) {
      throw new Error("Electron service reload is missing the initial session context");
    }

    // Bug root cause: WebdriverIO reloadSession only rebuilds the protocol session and does not rerun service.before;
    // The old CDP bridge is still bound to the exited Electron main process and must be actively rebuilt in onReload.
    await super.after();
    await this.initializeAndProbe(this.capabilities, this.specs, this.instance);
  }

  private async initializeAndProbe(
    capabilities: WebdriverIO.Capabilities,
    specs: string[],
    instance: WebdriverIO.Browser | WebdriverIO.MultiRemoteBrowser,
  ) {
    await initializeE2EElectronServiceBridge({
      initialize: async () => {
        await super.before(capabilities, specs, instance);
      },
      probe: async () => {
        if (instance.isMultiremote) {
          throw new Error(
            "Desktop E2E readiness probe does not support a multiremote root browser",
          );
        }
        const result = await (instance as WebdriverIO.Browser).electron.execute((electron) => ({
          appName: electron.app.getName(),
          pid: process.pid,
        }));
        if (!result || typeof result.pid !== "number" || result.pid <= 0) {
          throw new Error(
            `Electron service readiness probe returned an invalid result: ${JSON.stringify(result)}`,
          );
        }
      },
      reset: async () => {
        await super.after();
      },
    });
  }
}
