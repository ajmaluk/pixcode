import { reloadElectronSessionPreservingBrowserProfile } from "#e2e/helpers/e2e-electron-reload";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  conversationSharePreviewDataSchema,
  createConversationShareSuccessEnvelopeSchema,
} from "@pixcode/shared";
import {
  clearAppData,
  clickTestIdByDom,
  getE2EAppDataPaths,
  seedSettings,
} from "#e2e/helpers/desktop-app";
import { selectUpstreamModel } from "#e2e/helpers/upstream-provider";
import {
  connectSSHWorkspace,
  createSSHReplayTunnel,
  readSSHRuntimeConfig,
  runSSHCommand,
  type ReplayTunnel,
} from "#e2e/helpers/ssh-remote-p0";
import {
  prepareV4ConversationE2E,
  switchV4Mode,
  waitForV4AssistantMessageContaining,
  sendV4PromptAndWaitAccepted,
  waitForV4ConversationState,
} from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "E2E_CONVERSATION_SHARE_SSH_ARTIFACT_V1";
// The live account provider profile helper was retired with the PixCode/account provider providers.
// This manual-review case stays skipped until a PixCode-account live profile exists.
async function importLiveAccountCredentials(_caseMarker: string) {
  return {
    teamSelection: {
      kind: "team-coding-plan",
      productId: "e2e-team-product",
      organizationId: "e2e-team-org",
      projectId: "e2e-team-project",
    },
  };
}
const ARTIFACT_TEXT = "E2E_SSH_SHARE_ARTIFACT_CONTENT";

async function readPublishState() {
  return browser.execute(() => {
    const visible = (selector: string) => {
      const element = document.querySelector<HTMLElement>(selector);
      return element?.getClientRects().length ? element : null;
    };
    const success = visible('[data-testid="conversation-share-success-dock"]');
    const error = visible('[data-testid="conversation-share-error-details"]');
    return {
      status: success ? "success" : error ? "failed" : "pending",
      detail: error?.innerText.slice(0, 1800) ?? "",
      progress:
        visible('[data-testid="conversation-share-publish-progress"]')?.innerText.slice(0, 500) ??
        "",
    };
  });
}

describe.skip(`${CASE_MARKER}: Desktop SSH artifact sharing`, () => {
  const config = readSSHRuntimeConfig(CASE_MARKER);
  const workspacePath = `${config.workspacePaths[0]}/pixcode-share-${Date.now()}`;
  let tunnel: ReplayTunnel | null = null;
  const facts: Record<string, unknown> = {};

  before(async () => {
    // The remote Agent's loopback is not Desktop; the fixed replay port requires reverse tunneling.
    tunnel = await createSSHReplayTunnel(config, CASE_MARKER, { mirrorLocalPort: true });
  });

  after(async () => {
    const artifactDir = process.env.PIXCODE_E2E_ARTIFACT_DIR!;
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "share-ssh.json"), JSON.stringify(facts, null, 2));
    await runSSHCommand(config, `rm -rf -- '${workspacePath}'`).catch(() => undefined);
    await tunnel?.close().catch(() => undefined);
    await clearAppData();
  });

  it("SHARE18/SHARE-E2E-02 SSH trusted attachment using remote Rows/File and target account JWT/API", async function () {
    this.timeout(300_000);
    // Root cause: There is no OAuth user for API Key login; the fake JWT will trigger 401 on the real control plane.
    // Following live-team's explicit credential import, WDIO pins the matching production control plane for this standalone use case.
    const imported = await importLiveAccountCredentials(CASE_MARKER);
    const defaultWorkspace = resolve(getE2EAppDataPaths().homeDir, "PixCodeProject");
    await mkdir(defaultWorkspace, { recursive: true });
    await seedSettings({
      providerFamilyDomain: "e2e-account",
      providerFamilyConnectionSelections: { "e2e-account": imported.teamSelection },
      lastWorkspaceSession: [
        { kind: "local", workspacePath: defaultWorkspace, workspacePurpose: "project" },
      ],
      lastActiveTabIndex: 0,
    } as never);
    await reloadElectronSessionPreservingBrowserProfile(browser);
    await prepareV4ConversationE2E({ skipProvider: true });
    // Sharing tests only requires fixed tool playback; the default model no longer has the old high option.
    await selectUpstreamModel();
    await runSSHCommand(config, `mkdir -p -- '${workspacePath}'`);
    await connectSSHWorkspace({ caseMarker: CASE_MARKER, config, workspacePath });
    await switchV4Mode("yolo");
    await sendV4PromptAndWaitAccepted(
      `${CASE_MARKER}: use Write to create report.html containing ${ARTIFACT_TEXT} in the workspace, then reply share-ssh-ready with a markdown link to report.html`,
      CASE_MARKER,
      "SSH share preparation message was not accepted",
    );
    await waitForV4AssistantMessageContaining("share-ssh-ready");
    await waitForV4ConversationState(
      (state) => state.state === "idle" && Boolean(state.taskId) && state.taskId !== "draft",
      "Conversation did not reach a terminal state before SSH sharing",
      120_000,
    );
    const remoteArtifact = await runSSHCommand(config, `cat '${workspacePath}/report.html'`);
    expect(remoteArtifact.stdout).toContain(ARTIFACT_TEXT);
    await clickTestIdByDom("conversation-share-trigger");
    // Current products place confirmations in the Dock checkbox; the old disclosure-confirm popup has been removed.
    await clickTestIdByDom("conversation-share-disclosure-checkbox");
    await clickTestIdByDom("conversation-share-confirm");
    let publishState = await readPublishState();
    const publishStartedAt = Date.now();
    try {
      // The server shuts down immediately after it clearly fails; it cannot continue to wait for the success prompt until 120 seconds to cover up the real failure stage.
      await browser.waitUntil(
        async () => {
          publishState = await readPublishState();
          return publishState.status !== "pending";
        },
        {
          timeout: 120_000,
          interval: 250,
          timeoutMsg: "SSH share publication did not return a terminal state",
        },
      );
    } finally {
      facts.publishState = publishState;
      facts.publishWaitMs = Date.now() - publishStartedAt;
    }
    if (publishState.status !== "success") {
      throw new Error(
        `SSH share publication failed: ${publishState.progress}; ${publishState.detail}`,
      );
    }
    await clickTestIdByDom("conversation-share-copy-link");
    let shareUrl = "";
    await browser.waitUntil(
      async () => {
        shareUrl = await browser.electron.execute((electron) => electron.clipboard.readText());
        return /^https:\/\/pixcode\.z\.ai\/(?:cn\/)?share\//u.test(shareUrl);
      },
      { timeout: 10_000, timeoutMsg: "The published share link was not copied" },
    );
    const shareCode = new URL(shareUrl).pathname.split("/").filter(Boolean).at(-1)!;
    const response = await fetch(
      `https://pixcode.uthakkan.in/api/v1/shares/${encodeURIComponent(shareCode)}/preview`,
      { signal: AbortSignal.timeout(30_000) },
    );
    expect(response.status).toBe(200);
    const preview = createConversationShareSuccessEnvelopeSchema(
      conversationSharePreviewDataSchema,
    ).parse(await response.json()).data;
    // You can't just look at the success UI: it must be proven that the real remote file has been uploaded, and the public content contains the same product bytes.
    const artifact = preview.artifacts.find((item) => item.display_name === "report.html");
    expect(artifact).toBeDefined();
    const downloaded = await fetch(artifact!.url, { signal: AbortSignal.timeout(30_000) });
    expect(downloaded.status).toBe(200);
    expect(await downloaded.text()).toContain(ARTIFACT_TEXT);
    Object.assign(facts, {
      shareUrl,
      artifactCount: preview.artifacts.length,
      artifactName: artifact!.display_name,
      remoteArtifactVerified: true,
    });
  });
});
