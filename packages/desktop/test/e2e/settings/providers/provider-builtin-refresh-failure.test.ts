import { createServer, request as forwardRequest } from "node:http";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  TID_MODEL_PROVIDER_CONNECTION_MODE_ITEM,
  TID_MODEL_PROVIDER_CONNECTION_MODE_TRIGGER,
  TID_MODEL_PROVIDER_NAV_ITEM,
  TID_SETTINGS_BACK_BUTTON,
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
import {
  readAccountProviderConnectionSelection,
  restartIntoWorkspace,
  seedAccountProviderConnectionSelection,
  seedAccountProviderStartPlanCredential,
} from "#e2e/helpers/model-provider-restart";
import { getV4ModelConfig, prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

import {
  selectRegistryProviderModelById,
  selectUpstreamThoughtLevelValue,
} from "#e2e/helpers/upstream-provider";

describe("Builtin package operation when download fails", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it.skip("BR117-F01: Valid local configuration preserved after HTTP download fails Team switch and Start model selection", async function () {
    this.timeout(180_000);
    const upstream = process.env.PIXCODE_E2E_CODING_PLAN_MOCK_URL;
    if (!upstream) throw new Error("Missing isolated account control plane");
    const paths = getE2EAppDataPaths();
    let controlRequests = 0;
    let downloadRequests = 0;
    const server = createServer((request, response) => {
      const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
      if (path === "/api/v1/client/configs") {
        controlRequests++;
        response.writeHead(200, { "content-type": "application/json" });
        response.end(
          JSON.stringify({
            code: 0,
            data: {
              configs: { builtin_provider_config_json: `http://127.0.0.1:${port}/builtin.json` },
            },
          }),
        );
        return;
      }
      if (path === "/builtin.json") {
        downloadRequests++;
        response.writeHead(500).end();
        return;
      }
      // Only the remote configuration response is replaced; rights, project identities, etc. still use the existing isolated account control plane.
      const forwarded = forwardRequest(
        new URL(request.url ?? "/", upstream),
        {
          method: request.method,
          headers: { ...request.headers, host: new URL(upstream).host },
        },
        (result) => {
          response.writeHead(result.statusCode ?? 502, result.headers);
          result.pipe(response);
        },
      );
      forwarded.on("error", () => response.writeHead(502).end());
      request.pipe(forwarded);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing control port");
    const port = address.port;
    try {
      await prepareV4ConversationE2E({ skipProvider: true });
      const scenario = await fetch(`${upstream}/__e2e/coding-plan/scenario`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ scenario: "both", providerResponsive: true }),
      });
      expect(scenario.ok).toBe(true);
      await restartIntoWorkspace({
        afterElectronProcessExit: async () => {
          await seedAccountProviderStartPlanCredential();
          await seedAccountProviderConnectionSelection({ kind: "individual-coding-plan" });
          await seedSettings({ pixcodeEndpointOrigin: `http://127.0.0.1:${port}` });
        },
      });
      await browser.waitUntil(() => controlRequests > 0, {
        timeout: 30_000,
        timeoutMsg: "The production downloader did not request the isolated control plane",
      });
      await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON);
      await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "modelProvider"));
      await clickTestIdByDom(testId(TID_MODEL_PROVIDER_NAV_ITEM, "preset:e2e-account-start-plan"));
      const logsBeforeSwitch = (await readRuntimeLogs(paths.appDataDir)).length;
      await clickTestIdByDom(TID_MODEL_PROVIDER_CONNECTION_MODE_TRIGGER);
      await clickTestIdByDom(
        testId(
          TID_MODEL_PROVIDER_CONNECTION_MODE_ITEM,
          "team:account-provider:product-team-a:org-team-a:proj-team-a",
        ),
      );
      // Wait for the actual refresh RPC to be successful to avoid just saving the intermediate state and missing subsequent rollback.
      await browser.waitUntil(
        async () => {
          const logs = (await readRuntimeLogs(paths.appDataDir)).slice(logsBeforeSwitch);
          return (
            // Functional matcher for Host log text, kept byte-identical (not locale copy).
            logs.includes("Builtin 远端更新失败，继续使用本地配置") &&
            logs.includes("provider-settings.refresh OK")
          );
        },
        {
          timeout: 20_000,
          timeoutMsg: "A remote update failure still caused the business refresh RPC to fail",
        },
      );
      const team = {
        kind: "team-coding-plan",
        productId: "product-team-a",
        organizationId: "org-team-a",
        projectId: "proj-team-a",
      };
      expect(await readAccountProviderConnectionSelection()).toEqual(team);
      await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON);
      // Team menu lines are differentiated by full connection identity and cannot look for the removed registry-provider:team line.
      await selectRegistryProviderModelById("GLM-5.3", {
        providerId: "e2e-account-team-coding-plan",
        providerGroupKey: JSON.stringify([
          "account-provider",
          "team-coding-plan",
          "product-team-a",
          "org-team-a",
          "proj-team-a",
        ]),
        includePlainModelFallback: false,
      });
      await selectUpstreamThoughtLevelValue("high");
      expect(await getV4ModelConfig()).toMatchObject({
        provider: "e2e-account-team-coding-plan",
        model: "GLM-5.3",
      });
      // GLM-5-Turbo is retired; Start Plan uses the current model GLM-5.3 returned by the shared balance.
      await selectRegistryProviderModelById("GLM-5.3", {
        providerId: "e2e-account-start-plan",
        includePlainModelFallback: false,
      });
      await selectUpstreamThoughtLevelValue("high");
      expect(await getV4ModelConfig()).toMatchObject({
        provider: "e2e-account-start-plan",
        model: "GLM-5.3",
      });
      expect(await readAccountProviderConnectionSelection()).toEqual(team);
      // The HTTP address should actually initiate the download; local configuration and account switching capabilities will still be retained after the service returns 500.
      expect(downloadRequests).toBeGreaterThan(0);
      const artifacts = join(
        process.env.PIXCODE_E2E_ARTIFACT_DIR || join(process.cwd(), ".e2e-artifacts"),
        "builtin-refresh-failure",
      );
      await mkdir(artifacts, { recursive: true });
      await browser.saveScreenshot(join(artifacts, "start-model-after-team-switch.png"));
      await writeFile(
        join(artifacts, "assertions.json"),
        JSON.stringify(
          { controlRequests, downloadRequests, team, selection: await getV4ModelConfig() },
          null,
          2,
        ),
      );
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

async function readRuntimeLogs(configDir: string): Promise<string> {
  const dir = process.env.PIXCODE_E2E_RUNTIME_LOG_DIR?.trim() || join(configDir, "logs");
  const files = await readdir(dir).catch(() => []);
  return (
    await Promise.all(
      files
        .filter((name) => name.endsWith(".log"))
        .map((name) => readFile(join(dir, name), "utf8")),
    )
  ).join("\n");
}
