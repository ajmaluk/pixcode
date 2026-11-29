// BIR-01: Built-in Provider Config automatically updates following the refresh interval of client/configs;
// For specifications, see docs/builtin-provider-maintenance/delivery.md "Effectiveness and Recovery Boundaries".
import {
  NodePersonalProviderConfigRepository,
  createPixCodeBuiltinEndpointKey,
} from "@pixcode/provider-node";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  TID_MODEL_PROVIDER_NAV_ITEM,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  clickTestIdByDom,
  getE2EAppDataPaths,
  seedSettings,
} from "#e2e/helpers/desktop-app";
import { restartIntoWorkspace, seedReplayProvider } from "#e2e/helpers/model-provider-restart";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";
import {
  startE2ENetworkCaptureProxy,
  type E2ENetworkCaptureArtifact,
  type E2ENetworkCaptureResponseMock,
} from "#e2e/helpers/network-capture-proxy";

const CONTROL_HOST = "builtin-control.e2e.invalid";
const CDN_HOST = "builtin-cdn.e2e.invalid";
// 60 second check timer + 60 second interval: When the tolerance takes effect, the next round must be completed within one interval.
const REFRESH_INTERVAL_SECONDS = 60;
const AUTO_REFRESH_TIMEOUT_MS = 130_000;

describe("Built-in automatically refreshes at server intervals", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("BIR-01/02: When the URL remains unchanged, only the first hop is requested; it will automatically take effect after changing the URL; force refresh and re-download.", async function () {
    this.timeout(360_000);
    const providerId = "e2e-builtin-cadence";
    const modelId = "E2E_BUILTIN_CADENCE_MODEL";
    const paths = getE2EAppDataPaths();
    const repository = new NodePersonalProviderConfigRepository({
      filePath: paths.configFile,
      pollingIntervalMs: false,
    });
    let proxy: Awaited<ReturnType<typeof startE2ENetworkCaptureProxy>> | undefined;
    try {
      await prepareV4ConversationE2E({ skipProvider: true });
      const root = join(paths.workspace, ".pixcode-e2e", "builtin-cadence");
      await mkdir(root, { recursive: true });
      const artifacts = join(
        process.env.PIXCODE_E2E_ARTIFACT_DIR || join(process.cwd(), ".e2e-artifacts"),
        "provider-builtin-refresh-cadence",
      );
      await mkdir(artifacts, { recursive: true });
      const networkArtifact = join(artifacts, "network.json");
      const release = JSON.parse(
        await readFile(join(process.cwd(), "../../config/provider/pixcode-builtin.json"), "utf8"),
      );
      const clientConfig = JSON.parse(
        await readFile(
          join(process.cwd(), "test/e2e/fixtures/coding-plan-client-configs.json"),
          "utf8",
        ),
      );
      clientConfig.data.configs.clientConfigRefreshIntervalSeconds = REFRESH_INTERVAL_SECONDS;
      clientConfig.data.configs.builtin_provider_config_json = `https://${CDN_HOST}/release-a.json`;
      const control: E2ENetworkCaptureResponseMock = {
        host: CONTROL_HOST,
        path: "/api/v1/client/configs",
        body: JSON.stringify(clientConfig),
      };
      const oldCdn: E2ENetworkCaptureResponseMock = {
        host: CDN_HOST,
        path: "/release-a.json",
        body: "",
      };
      const newCdn = { ...oldCdn, path: "/release-b.json" };
      proxy = await startE2ENetworkCaptureProxy({
        artifactPath: networkArtifact,
        caDir: join(root, "ca"),
        responseMocks: [control, oldCdn, newCdn],
      });
      const network = proxy;
      await restartIntoWorkspace({
        afterElectronProcessExit: async () => {
          await seedReplayProvider({
            id: providerId,
            name: "E2E Builtin Cadence",
            apiKey: "e2e-only",
            baseURL: "http://127.0.0.1:9/v1",
            models: [modelId],
          });
          const personal = await repository.read();
          const config = personal.models.getExact(providerId, modelId)!.toJSON();
          config.properties!.contextWindow = 500_000;
          release.revision += 1000;
          release.config.modelConfigRules.modelApiRules.push({
            modelMatch: modelId,
            apiTypeMatch: "openai-chat-completions",
            config,
          });
          oldCdn.body = JSON.stringify(release);
          config.properties!.contextWindow = 700_000;
          release.revision += 1;
          newCdn.body = JSON.stringify(release);
          // Test models must inherit Built-in, leaving no Personal rules to mask updates.
          await repository.update((current) => ({
            ...current,
            models: current.models.deleteExactForProvider(providerId),
          }));
          await seedSettings({
            pixcodeEndpointOrigin: `https://${CONTROL_HOST}`,
            httpProxy: network.proxyUrl,
            httpProxyNoProxy: "localhost,127.0.0.1,::1",
            httpProxyCaCertPath: network.caCertPath,
          });
        },
      });
      await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON);
      await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "modelProvider"));
      await clickTestIdByDom(testId(TID_MODEL_PROVIDER_NAV_ITEM, `custom:${providerId}`));
      const row = () => $(`[data-model-provider-model-id="${modelId}"]`);
      await browser.waitUntil(async () => (await row().getText()).includes("500K"), {
        timeout: 60_000,
        timeoutMsg: "The first built-in download after startup did not enter the settings registry",
      });

      const requests = async (host: string, path: string) => {
        const artifact = JSON.parse(
          await readFile(networkArtifact, "utf8"),
        ) as E2ENetworkCaptureArtifact;
        return artifact.records.filter(
          (record) => record.host.startsWith(host) && record.path.startsWith(path),
        );
      };
      // ClientConfigService also reads the same client/configs; Built-in only looks at its own control file to see whether it has completed a round of checks.
      const readControl = async () => {
        const providerRoot = join(paths.appDataDir, "runtime", "provider");
        const endpointKey = createPixCodeBuiltinEndpointKey(`https://${CONTROL_HOST}`);
        const files = (await readdir(providerRoot, { recursive: true })).filter(
          (file) => file.includes(endpointKey) && file.endsWith("pixcode-builtin-refresh.json"),
        );
        if (files.length !== 1) return null;
        return JSON.parse(await readFile(join(providerRoot, files[0]!), "utf8")) as {
          nextEligibleAt: number;
          releaseUrl?: string;
        };
      };
      const first = await readControl();
      expect(first?.releaseUrl).toBe(`https://${CDN_HOST}/release-a.json`);
      // During the startup phase, the Host and the hosting process may each complete the first materialization, and only the new downloads after the first round are compared.
      const releaseADownloadsAfterFirst = (await requests(CDN_HOST, "/release-a.json")).length;
      // The URL remains unchanged: the next round of checking only requests the first hop and does not download the CDN repeatedly.
      await browser.waitUntil(
        async () => ((await readControl())?.nextEligibleAt ?? 0) > first!.nextEligibleAt,
        {
          timeout: AUTO_REFRESH_TIMEOUT_MS,
          timeoutMsg: "The second built-in check at the server interval did not happen",
        },
      );
      const second = await readControl();
      // The success interval starts counting from this round; the interval between two rounds should be close to the 60 seconds issued by the server, not the original one hour.
      expect(second!.nextEligibleAt - first!.nextEligibleAt).toBeLessThan(
        (REFRESH_INTERVAL_SECONDS + 15) * 1000,
      );
      expect(await requests(CDN_HOST, "/release-a.json")).toHaveLength(releaseADownloadsAfterFirst);

      // Replace the URL with a new one: Do not click refresh and wait for the next interval to automatically take effect.
      clientConfig.data.configs.builtin_provider_config_json = `https://${CDN_HOST}/release-b.json`;
      control.body = JSON.stringify(clientConfig);
      const changedAt = Date.now();
      await browser.waitUntil(async () => (await row().getText()).includes("700K"), {
        timeout: AUTO_REFRESH_TIMEOUT_MS,
        timeoutMsg: "The new URL did not take effect automatically within one refresh interval",
      });
      const elapsedMs = Date.now() - changedAt;
      // The new URL only needs to be downloaded and cannot be downloaded repeatedly in each round; the first round of materialization of multiple processes is also allowed once each.
      expect((await requests(CDN_HOST, "/release-b.json")).length).toBeGreaterThanOrEqual(1);
      expect((await requests(CDN_HOST, "/release-b.json")).length).toBeLessThanOrEqual(
        releaseADownloadsAfterFirst,
      );

      // BIR-02: When the URL remains unchanged, clicking "Refresh" on the settings page will still download the CDN again, which facilitates troubleshooting and takes effect immediately.
      const releaseBBeforeForce = (await requests(CDN_HOST, "/release-b.json")).length;
      // zh-CN locale copy: the refresh aria-label matcher accepts the localized zh-CN text.
      const refresh = $('button[aria-label="刷新"],button[aria-label="Refresh"]');
      await refresh.waitForClickable({ timeout: 15_000 });
      await refresh.click();
      await browser.waitUntil(
        async () => (await requests(CDN_HOST, "/release-b.json")).length > releaseBBeforeForce,
        {
          timeout: 30_000,
          timeoutMsg: "Forced refresh did not re-download the CDN config for the same URL",
        },
      );
      const forcedDownloads = (await requests(CDN_HOST, "/release-b.json")).length;
      await writeFile(
        join(artifacts, "asserted-cadence.json"),
        JSON.stringify(
          {
            elapsedMs,
            controlRequests: (await requests(CONTROL_HOST, "/api/v1/client/configs")).map(
              (record) => record.startedAt,
            ),
            releaseA: (await requests(CDN_HOST, "/release-a.json")).length,
            releaseB: (await requests(CDN_HOST, "/release-b.json")).length,
            releaseBBeforeForce,
            releaseBAfterForce: forcedDownloads,
          },
          null,
          2,
        ),
      );
    } finally {
      repository.dispose();
      await proxy?.stop();
    }
  });
});
