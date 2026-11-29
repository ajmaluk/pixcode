import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, type Browser, type Page } from "playwright-core";
import { ServiceChannels, parseRemoteWorkspaceIdentity } from "@pixcode/shared";
import type { ProjectTree } from "@pixcode/services";
import {
  TID_CHAT_MODEL_SELECT_TRIGGER,
  TID_CHAT_MODEL_SELECT_GROUP,
  TID_CHAT_MODEL_SELECT_ITEM,
  TID_V4_MODEL_CONFIG,
  testId,
  TID_V4_COMPOSER_INPUT,
  TID_V4_COMPOSER_SEND,
} from "@pixcode/shared/test-ids";
import { waitForUpstreamRequest } from "#e2e/helpers/conversation-session-network";
import {
  seedCustomOpenAIChatCompletionsProvider,
  refreshSeededOpenAIProvidersThroughSettings,
} from "#e2e/helpers/custom-openai-provider";
import { clearAppData } from "#e2e/helpers/desktop-app";
import { reloadElectronSessionPreservingBrowserProfile } from "#e2e/helpers/e2e-electron-reload";
import { openMobilePairingPage } from "#e2e/helpers/mobile-pairing";
import { disconnectRemoteSource } from "#e2e/helpers/remote-project-actions";
import {
  callHandoffHost,
  installHandoffRpcProbe,
  restoreHandoffProbes,
} from "#e2e/helpers/remote-project-handoff-probe";
import {
  prepareSSHLifecycle,
  connectSSHWorkspaceAndSendFirstTurn,
  waitForRendererAfterColdRestart,
  SSH_LIFECYCLE_MODEL_ID,
  type SSHLifecycleProvider,
  type SSHLifecycleTask,
} from "#e2e/helpers/ssh-remote-lifecycle";
import { prepareSSHConnectionPage, waitForRemoteTab } from "#e2e/helpers/ssh-remote-p0";
import {
  getUpstreamProviderModelValues,
  selectUpstreamProviderModelById,
  selectUpstreamThoughtLevelValue,
} from "#e2e/helpers/upstream-provider";
import {
  sendV4PromptAndWaitAccepted,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
} from "#e2e/helpers/v4-conversation";
import { WEB_REMOTE_CONTROL_FIXTURE_CREDENTIALS } from "#e2e/helpers/web-remote-control-session-events-fixture";
import { obtainUnreadPairingUrl, showMobileTaskHome } from "#e2e/helpers/web-remote-unread";
import { startDraftFromProject } from "#e2e/helpers/project-sidebar";

const CASE = "E2E_REMOTE_DRAFT_PREWARM";
const REPLY = "REMOTE_DRAFT_PREWARM_REPLY";
type Address = { path: string; identity?: string };
type Ack = { type: string; status: string; reasonCode?: string };
type ProbeWindow = Window & {
  __pixcodeV4CommandAcksE2E?: Ack[];
  __pixcodeTabStoreE2E?: {
    getState(): { activeWorkspacePath: string; activeWorkspaceIdentity?: string };
  };
  __pixcodeSessionStoreE2E?: {
    getState(): {
      getWorkspaceState(
        path: string,
        identity?: string,
      ): { activeTaskId: string | null; draftProjectId?: string | null };
      startDraft(
        path: string,
        provider: undefined,
        identity: string,
        options: { projectId: null },
      ): void;
    };
  };
};

// Read the actual Composer, workspace owner and real command receipt at the same time without simulating createSession results.
function readDraft(address?: Address) {
  const w = window as ProbeWindow;
  const tab = w.__pixcodeTabStoreE2E!.getState();
  const path = address?.path ?? tab.activeWorkspacePath;
  const identity = address?.identity ?? tab.activeWorkspaceIdentity;
  const state = w.__pixcodeSessionStoreE2E!.getState().getWorkspaceState(path, identity);
  return {
    path,
    identity,
    activeTaskId: state.activeTaskId,
    projectId: state.draftProjectId ?? null,
    createAcks: (w.__pixcodeV4CommandAcksE2E ?? []).filter((a) => a.type === "createSession"),
  };
}
function clearAcks() {
  (window as ProbeWindow).__pixcodeV4CommandAcksE2E = [];
}

function assertNoCreateErrors(facts: ReturnType<typeof readDraft>) {
  expect(facts.createAcks.filter((a) => a.status !== "accepted")).toEqual([]);
}

describe(`${CASE}: determine project ownership before prewarming a remote draft`, () => {
  let provider: SSHLifecycleProvider | undefined;
  let task: SSHLifecycleTask;
  let mobile: Browser | undefined;
  let page: Page | undefined;
  const evidence: Record<string, unknown> = {};
  const artifactDir = process.env.PIXCODE_E2E_ARTIFACT_DIR!;

  after(async () => {
    await writeFile(
      resolve(artifactDir, "draft-prewarm-evidence.json"),
      JSON.stringify(evidence, null, 2),
    );
    await page
      ?.screenshot({ path: resolve(artifactDir, "mobile-last.png") })
      .catch(() => undefined);
    await mobile?.close();
    await restoreHandoffProbes();
    await provider?.tunnel.close();
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("PD13–PD16: Cold recovery lacks ownership and is not created, project recovery can be launched, local and mobile paths are available", async function () {
    this.timeout(20 * 60_000);
    await prepareSSHConnectionPage(CASE);
    const prepared = await prepareSSHLifecycle(CASE);
    provider = prepared.provider;
    // Existing servers may be automatically upgraded first; the connection helper must wait for the connection status to close, and the upgrade progress cannot be mistaken for a final error.
    task = await connectSSHWorkspaceAndSendFirstTurn({
      caseMarker: CASE,
      config: prepared.config,
      provider,
      label: "A",
      workspacePath: prepared.config.workspacePaths[0],
    });
    const address = { path: task.workspacePath, identity: task.identity };
    const sourceId = parseRemoteWorkspaceIdentity(task.identity)!.sourceServerId!;
    // If there is already a project with the same name at the remote end, a suffix will be appended; the entry will be selected based on the identity of the current round, and the project name will not be guessed based on the directory name.
    await startDraftFromProject(task.workspacePath, { workspaceIdentity: task.identity });
    const projectId = (await browser.execute(readDraft, address)).projectId;
    expect(projectId).toBeTruthy();

    for (const removeScope of [false, true]) {
      await disconnectRemoteSource(sourceId, CASE, { workspaceIdentities: [task.identity] });
      if (removeScope) {
        const removed = await browser.execute((identity) => {
          const keys = Object.keys(localStorage).filter(
            (k) => k.startsWith("pixcode-composer-workspace-scope:v1:") && k.includes(identity),
          );
          keys.forEach((k) => localStorage.removeItem(k));
          return keys.length;
        }, task.identity);
        expect(removed).toBeGreaterThan(0);
      }
      // Keep the profile and completely restart Electron/Main/Host; only delete the navigation scope and do not change the project and session facts.
      await reloadElectronSessionPreservingBrowserProfile(browser);
      await waitForRendererAfterColdRestart(CASE);
      await waitForRemoteTab({
        caseMarker: CASE,
        expectedIdentity: task.identity,
        expectedPath: task.workspacePath,
        requireActive: false,
      });
      if (!removeScope) {
        await browser.waitUntil(
          async () =>
            (await browser.execute(readDraft, address)).createAcks.some(
              (a) => a.status === "accepted",
            ),
          {
            timeout: 60_000,
            timeoutMsg: "PD13: cold recovery with ownership did not finish prewarming",
          },
        );
        const facts = await browser.execute(readDraft, address);
        evidence.savedScope = facts;
        expect(facts.projectId).toBe(projectId);
        assertNoCreateErrors(facts);
      } else {
        const input = $(`[data-testid="${TID_V4_COMPOSER_INPUT}"]`);
        await input.waitForDisplayed();
        await input.click();
        await browser.keys(`${CASE}_UNASSIGNED`);
        await browser.keys("Enter");
        // The negative observation window covers the old implementation of 0/500/1000/2000ms and is automatically created four times; the positive recovery waits for the real ACK.
        await browser.pause(4_500);
        const facts = await browser.execute(readDraft, address);
        evidence.missingScope = facts;
        await browser.saveScreenshot(resolve(artifactDir, "desktop-missing-scope.png"));
        expect(facts.projectId).toBeNull();
        expect(facts.createAcks).toEqual([]);
        expect(await input.getText()).toContain(`${CASE}_UNASSIGNED`);
        expect(await $(`[data-testid="${TID_V4_COMPOSER_SEND}"]`).isEnabled()).toBe(false);
      }
    }

    await browser.execute(clearAcks);
    await startDraftFromProject(task.workspacePath, { workspaceIdentity: task.identity });
    await sendV4PromptAndWaitAccepted(
      `${CASE}_DESKTOP_RECOVERED`,
      `${CASE}_DESKTOP_RECOVERED`,
      "PD14: first send after selecting a project was not accepted",
    );
    await waitForV4AssistantMessageContaining(REPLY);
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: [`${CASE}_DESKTOP_RECOVERED`] },
      "Remote first send did not reach the Provider",
    );
    const recovered = await waitForV4ConversationState(
      (s) => Boolean(s.taskId && s.state === "idle"),
      "PD14: first send did not complete",
    );
    evidence.desktopRecovered = await browser.execute(readDraft, address);
    assertNoCreateErrors(evidence.desktopRecovered as ReturnType<typeof readDraft>);
    await installHandoffRpcProbe();
    const assertOwnership = async (taskId: string, expected: string | null, hostId?: string) => {
      const tree = await callHandoffHost<ProjectTree>(ServiceChannels.Project, "readTree", [
        { hostId },
      ]);
      const row = tree.tasks.find((t) => t.taskId === taskId);
      expect(row?.projectId).toBe(expected);
      evidence[`owner-${taskId}`] = { projectId: row?.projectId, hostId: row?.hostId };
    };
    const hostId = `remote:server:${sourceId}`;
    await assertOwnership(recovered.taskId!, projectId, hostId);
    // Renewals of the same formal session also pass the send barrier and cannot be accidentally blocked by a missing draftProjectId.
    await sendV4PromptAndWaitAccepted(
      `${CASE}_DESKTOP_FOLLOW`,
      `${CASE}_DESKTOP_FOLLOW`,
      "PD16: follow-up in the formal conversation was not accepted",
    );
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: [`${CASE}_DESKTOP_FOLLOW`] },
      "Formal-conversation follow-up did not reach the Provider",
    );
    await waitForV4ConversationState(
      (s) => s.taskId === recovered.taskId && s.state === "idle",
      "PD16: formal-conversation follow-up did not complete",
    );

    // The general "New" method inherits the current project; only the dedicated entrance to the task area creates a local uncategorized draft.
    await $('[data-testid="conversation-section"]').moveTo();
    await $('[data-testid="virtual-project-new-task"]').click();
    await browser.waitUntil(
      async () => {
        const facts = await browser.execute(readDraft, undefined);
        return !facts.identity && facts.projectId === null && facts.activeTaskId === null;
      },
      { timeout: 30_000, timeoutMsg: "PD16: did not enter the unassigned local draft" },
    );

    const pairingUrl = await obtainUnreadPairingUrl();
    mobile = await chromium.launch({
      ...(process.env.PIXCODE_E2E_MOBILE_BROWSER_EXECUTABLE
        ? { executablePath: process.env.PIXCODE_E2E_MOBILE_BROWSER_EXECUTABLE }
        : { channel: "chrome" }),
      headless: true,
    });
    const context = await mobile.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      locale: "zh-CN",
    });
    await context.addInitScript((credentials) => {
      for (const [key, value] of Object.entries(credentials)) localStorage.setItem(key, value);
    }, WEB_REMOTE_CONTROL_FIXTURE_CREDENTIALS);
    page = await context.newPage();
    const rowSelector = `[data-project-id=${JSON.stringify(projectId)}]`;
    await openMobilePairingPage(page, pairingUrl, {
      artifactDir,
      caseMarker: CASE,
      phase: "draft-prewarm",
      readySelector: rowSelector,
    });
    const openMobileProject = async () => {
      await showMobileTaskHome(page!);
      const row = page!.locator(rowSelector).first();
      await row.hover();
      await row.getByTestId("virtual-project-create-task").click();
      await page!.waitForFunction(
        ({ path, identity, projectId }) => {
          const state = (window as ProbeWindow).__pixcodeSessionStoreE2E
            ?.getState()
            .getWorkspaceState(path, identity);
          return state?.draftProjectId === projectId && !state.activeTaskId;
        },
        { ...address, projectId },
      );
    };
    const selectMobileModel = async () => {
      // Recents on the desktop and mobile phones are independent; the mobile phone must select an SSH-reachable playback provider through the real menu.
      const values = getUpstreamProviderModelValues(SSH_LIFECYCLE_MODEL_ID, {
        providerId: provider!.id,
        includePlainModelFallback: false,
      });
      const trigger = page!.getByTestId(TID_CHAT_MODEL_SELECT_TRIGGER).first();
      if (!values.includes((await trigger.getAttribute("data-model-current-value")) ?? "")) {
        await trigger.click();
        await page!.getByTestId("composer-provider-trigger").click();
        await page!
          .getByTestId(testId(TID_CHAT_MODEL_SELECT_GROUP, `registry-provider:${provider!.id}`))
          .click();
        const candidates = values
          .map(
            (value) => `[data-testid=${JSON.stringify(testId(TID_CHAT_MODEL_SELECT_ITEM, value))}]`,
          )
          .join(",");
        await page!.waitForFunction(
          ({ values, candidates }) =>
            values.includes(
              document
                .querySelector('[data-testid="chat-model-select-trigger"]')
                ?.getAttribute("data-model-current-value") ?? "",
            ) || Boolean(document.querySelector(candidates)),
          { values, candidates },
        );
        if (!values.includes((await trigger.getAttribute("data-model-current-value")) ?? ""))
          await page!.locator(candidates).first().click();
      }
      await page!.waitForFunction(
        (values) =>
          values.includes(
            document
              .querySelector('[data-testid="chat-model-select-trigger"]')
              ?.getAttribute("data-model-current-value") ?? "",
          ),
        values,
      );
      if ((await trigger.getAttribute("aria-expanded")) !== "true") await trigger.click();
      const toggle = page!.getByTestId("composer-thought-switch");
      const slider = page!.getByTestId("composer-thought-slider");
      if (await toggle.isVisible()) {
        expect(await toggle.getAttribute("data-off-value")).toBe("disabled");
        if ((await toggle.getAttribute("aria-checked")) !== "false") await toggle.click();
      } else if (await slider.isVisible()) {
        const levels = JSON.parse((await slider.getAttribute("data-levels")) ?? "[]") as string[];
        const index = levels.indexOf("disabled");
        expect(index).toBeGreaterThanOrEqual(0);
        await slider.press("Home");
        for (let i = 0; i < index; i++) await slider.press("ArrowRight");
      }
      await page!.keyboard.press("Escape");
      expect(await page!.getByTestId(TID_V4_MODEL_CONFIG).getAttribute("data-thought")).toBe(
        "disabled",
      );
    };
    const sendMobile = async (marker: string) => {
      await selectMobileModel();
      await page!.getByTestId(TID_V4_COMPOSER_INPUT).first().fill(marker);
      await page!.getByTestId(TID_V4_COMPOSER_SEND).first().click({ timeout: 60_000 });
      await page!.getByText(REPLY, { exact: false }).first().waitFor({ timeout: 90_000 });
      await waitForUpstreamRequest(
        { lastUserMessageIncludes: [marker] },
        "Mobile first send did not reach the Provider",
      );
      const facts = await page!.evaluate(readDraft, address);
      expect(facts.activeTaskId).toBeTruthy();
      assertNoCreateErrors(facts);
      await assertOwnership(facts.activeTaskId!, projectId, hostId);
      return facts;
    };
    await openMobileProject();
    evidence.mobileInitial = await sendMobile(`${CASE}_MOBILE_INITIAL`);
    await page.evaluate(clearAcks);
    // The project is delivered explicitly through normal navigation on the mobile phone; here only the missing attributes are used as controlled prerequisites, and subsequent recovery still uses the real UI.
    await page.evaluate(({ path, identity }) => {
      (window as ProbeWindow)
        .__pixcodeSessionStoreE2E!.getState()
        .startDraft(path, undefined, identity, { projectId: null });
    }, address);
    const input = page.getByTestId(TID_V4_COMPOSER_INPUT).first();
    await input.fill(`${CASE}_MOBILE_UNASSIGNED`);
    await input.press("Enter");
    await page.waitForTimeout(4_500);
    evidence.mobileMissing = await page.evaluate(readDraft, address);
    expect((evidence.mobileMissing as ReturnType<typeof readDraft>).projectId).toBeNull();
    expect((evidence.mobileMissing as ReturnType<typeof readDraft>).activeTaskId).toBeNull();
    expect((evidence.mobileMissing as ReturnType<typeof readDraft>).createAcks).toEqual([]);
    expect(await input.innerText()).toContain(`${CASE}_MOBILE_UNASSIGNED`);
    expect(await page.getByTestId(TID_V4_COMPOSER_SEND).first().isDisabled()).toBe(true);
    await page.screenshot({ path: resolve(artifactDir, "mobile-missing-scope.png") });
    await openMobileProject();
    evidence.mobileRecovered = await sendMobile(`${CASE}_MOBILE_RECOVERED`);

    // The loopback port of the remote Provider belongs to the SSH target; the local launcher uses the local replay entry of this round.
    const localProvider = await seedCustomOpenAIChatCompletionsProvider({
      modelId: SSH_LIFECYCLE_MODEL_ID,
      providerId: "e2e-prewarm-local",
      providerName: "Draft prewarm local",
    });
    await refreshSeededOpenAIProvidersThroughSettings([localProvider.name], {
      workspacePath: (await browser.execute(readDraft, undefined)).path,
    });
    await selectUpstreamProviderModelById(SSH_LIFECYCLE_MODEL_ID, {
      includePlainModelFallback: false,
      providerId: localProvider.id,
      providerName: localProvider.name,
    });
    await selectUpstreamThoughtLevelValue("disabled");
    await sendV4PromptAndWaitAccepted(
      `${CASE}_LOCAL_UNCLASSIFIED`,
      `${CASE}_LOCAL_UNCLASSIFIED`,
      "PD16: unassigned local first send was not accepted",
    );
    await waitForV4AssistantMessageContaining(REPLY);
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: [`${CASE}_LOCAL_UNCLASSIFIED`] },
      "Local first send did not reach the Provider",
    );
    const local = await waitForV4ConversationState(
      (s) => Boolean(s.taskId && s.state === "idle"),
      "PD16: unassigned local send did not complete",
    );
    evidence.local = await browser.execute(readDraft, undefined);
    expect((evidence.local as ReturnType<typeof readDraft>).identity).toBeFalsy();
    await assertOwnership(local.taskId!, null);
  });
});
