import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseRemoteWorkspaceIdentity } from "@pixcode/shared";

import * as v4 from "#e2e/helpers/v4-conversation";
import * as ssh from "#e2e/helpers/ssh-remote-p0";
import * as app from "#e2e/helpers/desktop-app";
import * as provider from "#e2e/helpers/custom-openai-provider";
import * as models from "#e2e/helpers/upstream-provider";
import * as network from "#e2e/helpers/conversation-session-network";
import * as recorder from "#e2e/helpers/electron-window-recorder";

const marker = "E2E_R3_SSH_READY";
const providerId = "e2e-r3-ssh-ready";
const providerName = "R3 SSH Ready";
const modelId = "e2e-r3-ssh-ready-model";
const artifactDir = resolve(process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-ssh-ready");
let tunnel: { baseURL: string; close(): Promise<void> } | undefined;

describe(`${marker}: Provider first connection and remote project conversation`, () => {
  after(async () => {
    await tunnel?.close();
    await browser.electron.restoreAllMocks();
    await app.clearAppData();
  });

  it("After the complete Personal fixture is synchronized with the first connection, it is launched and completed in the real SSH project", async function () {
    this.timeout(5 * 60_000);
    const config = ssh.readSSHRuntimeConfig(marker);
    await v4.prepareV4ConversationE2E({ skipProvider: true });
    const activeTunnel = await ssh.createSSHReplayTunnel(config, marker);
    tunnel = activeTunnel;
    // Root cause: The seed helper has changed the runtime Base URL, and the old environment variable override no longer takes effect; the remote end mistakenly connects to the local loopback port.
    // As with other SSH lifecycle cases, the remote address of the standalone reverse tunnel is written explicitly.
    await provider.seedCustomOpenAIChatCompletionsProvider({
      providerId,
      providerName,
      modelId,
      baseURL: activeTunnel.baseURL,
    });
    await provider.refreshSeededOpenAIProvidersThroughSettings([providerName]);
    await mkdir(artifactDir, { recursive: true });
    // Do not open Process Monitor and ensure that explicit recording remains bound to the main window.
    const recording =
      process.env.PIXCODE_E2E_FAILURE_ARTIFACTS === "1"
        ? undefined
        : await recorder.startElectronWindowRecording({
            outputPath: resolve(artifactDir, "main-flow.webm"),
          });
    try {
      const tab = await ssh.connectSSHWorkspace({
        config,
        caseMarker: marker,
        workspacePath: config.workspacePaths[0],
      });
      if (!tab.workspaceIdentity)
        throw new Error(`${marker}: Remote workspace identity is missing`);
      expect(parseRemoteWorkspaceIdentity(tab.workspaceIdentity)?.sourceServerId).toBeTruthy();
      expect(tab.secretPersistedInTab).toBe(false);
      // 0911 Correction (provider-refactor-m2 b10e5e5d80 merged into the new contract): the remote end does not fall
      // model-selection——Model Provider settings are bound to the local Environment and remote fact management
      // Provisioning is issued in one direction (sourceSettingsServiceCollection.ts comments indicate this).
      // The remote reconciliation object is changed to provider_config.json (PERSONAL_ of provider-node
      // PROVIDER_CONFIG_FILE,Provisioning issues arrival certificate); its content contains provider
      // Based on the materials, according to the principle of desensitization, only the existence is asserted, and the content is not read or compared.
      const remote = await ssh.runSSHCommand(
        config,
        'test -f "$HOME/.pixcode/v2/provider_config.json" && echo provisioned',
      );
      expect(remote.stdout).toContain("provisioned");
      // The local one also only has provider_config.json(round 41 forensics: local v2/ is consistent with the remote one,
      // The model-selection concept was completely removed by provider-refactor-m2) - Existence reconciliation,
      // Contents containing credentials will not be read based on the principle of desensitization.
      const localProviderConfig = await readFile(
        resolve(app.getE2EAppDataPaths().appDataDir, "provider_config.json"),
        "utf8",
      ).then(
        () => "present",
        () => "absent",
      );
      expect(localProviderConfig).toBe("present");
      await writeFile(
        resolve(artifactDir, "ready-facts.json"),
        JSON.stringify({ tab, localProviderConfig, remoteProviderConfig: "present" }, null, 2),
      );
      await models.selectUpstreamProviderModelById(modelId, {
        includePlainModelFallback: false,
        providerId,
        providerName,
      });
      await models.selectUpstreamThoughtLevelValue("disabled");
      const requestStart = await network.getUpstreamRequestRecordCount();
      const prompt = `${marker}_PROMPT`;
      const reply = `${marker}_REPLY`;
      await v4.sendV4PromptAndWaitAccepted(
        `${prompt}: reply with only ${reply}`,
        prompt,
        `${marker}: First send was not accepted`,
      );
      await network.waitForUpstreamRequest(
        { lastUserMessageIncludes: [prompt] },
        `${marker}: Remote request did not reach the replay service`,
        90_000,
        { afterIndex: requestStart - 1 },
      );
      await v4.waitForV4AssistantMessageContaining(reply, 90_000);
      await v4.waitForV4ConversationState(
        (snapshot) => snapshot.state === "idle" && snapshot.queueCount === 0,
        `${marker}: First send did not complete`,
        90_000,
      );
    } finally {
      await browser.saveScreenshot(resolve(artifactDir, "main-final.png"));
      await recording?.stop();
    }
  });
});
