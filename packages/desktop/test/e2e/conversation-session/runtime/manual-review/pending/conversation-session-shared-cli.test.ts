import { basename, join } from "node:path";
import { readFile } from "node:fs/promises";
import { chromium, type Browser, type Page } from "playwright-core";
import {
  testId,
  TID_TASK_ITEM,
  TID_WORKSPACE_MORE_BUTTON,
  TID_CONFIRM_DIALOG_CONFIRM,
} from "@pixcode/shared/test-ids";
import { clearAppData, DEFAULT_WORKSPACE } from "#e2e/helpers/desktop-app";
import { openMobilePairingPage, seedMobileFixtureLogin } from "#e2e/helpers/mobile-pairing";
import { obtainUnreadPairingUrl } from "#e2e/helpers/web-remote-unread";
import { waitForUpstreamNetworkRequestStarted } from "#e2e/helpers/upstream-capture";
import {
  getV4ConversationState,
  prepareV4ConversationE2E,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4TimelineContaining,
  waitForV4ConversationState,
  getV4Messages,
  clickV4Stop,
  waitForV4PermissionDialog,
  approveV4Permission,
  hasV4PermissionDialog,
} from "#e2e/helpers/v4-conversation";
import {
  isMainRendererUrl,
  isResourceManagerUrl,
  listAgentProcessIdentities,
  openResourceManagerFromHelpMenu,
  switchToElectronRendererTarget,
  waitForResourceManagerReady,
} from "#e2e/helpers/resource-manager";

async function readAgents() {
  await openResourceManagerFromHelpMenu();
  await switchToElectronRendererTarget(isResourceManagerUrl);
  await waitForResourceManagerReady();
  const agents = await listAgentProcessIdentities();
  await switchToElectronRendererTarget(isMainRendererUrl);
  return agents;
}

async function currentDirectory() {
  return browser.execute(
    () =>
      (
        window as Window & {
          __pixcodeTabStoreE2E?: { getState(): { activeWorkspacePath?: string | null } };
        }
      ).__pixcodeTabStoreE2E?.getState().activeWorkspacePath,
  );
}

async function sendAndFinish(marker: string) {
  const before = (await getV4Messages("assistant")).at(-1)?.id;
  await sendV4Prompt(`${marker} reply briefly`);
  // After receiving new replies, the virtual list may remove old rows, so the visible number does not increase; the identity of the last reply is used to confirm the results of this round.
  await browser.waitUntil(
    async () => {
      const latest = (await getV4Messages("assistant")).at(-1);
      return Boolean(latest && latest.id !== before && latest.text.includes("shared-cli-ok"));
    },
    { timeout: 60_000, timeoutMsg: `${marker} did not reply independently` },
  );
  await waitForV4ConversationState((s) => s.state === "idle", `${marker} did not complete`);
}

describe("No project workspace sharing CLI", () => {
  let webBrowser: Browser | undefined;
  let mobile: Page | undefined;
  after(async () => {
    if (mobile && process.env.PIXCODE_E2E_ARTIFACT_DIR)
      await mobile
        .screenshot({ path: join(process.env.PIXCODE_E2E_ARTIFACT_DIR, "STCLI-mobile.png") })
        .catch(() => undefined);
    await webBrowser?.close();
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("STCLI01–07 Sharing, draft release, single task restart, move and process exit recovery maintain identity isolation", async function () {
    this.timeout(360_000);
    await prepareV4ConversationE2E();
    await startNewV4Draft();
    await sendV4Prompt("E2E_SHARED_CLI_A reply briefly");
    await waitForV4TimelineContaining("shared-cli-ok", 60_000);
    await waitForV4ConversationState((s) => s.state === "idle", "A did not complete");
    const taskA = (await getV4ConversationState()).taskId;
    const cwdA = await currentDirectory();
    const agentsA = await readAgents();
    const shared = agentsA.find((agent) => agent.name.endsWith("-pixcode"));
    expect(shared).toBeDefined();
    expect(agentsA.some((agent) => agent.name.endsWith("-pixcodeproject"))).toBe(true);

    await startNewV4Draft();
    await sendV4Prompt("E2E_SHARED_CLI_B reply briefly");
    await waitForV4TimelineContaining("shared-cli-ok", 60_000);
    await waitForV4ConversationState((s) => s.state === "idle", "B did not complete");
    const taskB = (await getV4ConversationState()).taskId;
    const cwdB = await currentDirectory();
    expect(cwdB).toBeTruthy();
    expect(cwdB).not.toBe(cwdA);
    expect(taskA).toBeTruthy();
    expect(taskB).toBeTruthy();
    expect(taskB).not.toBe(taskA);
    expect(await readAgents()).toEqual(agentsA);

    // The same tool call ID is approved separately in two sessions, and the files must be located in respective directories.
    await $(`[data-testid="${testId(TID_TASK_ITEM, taskA!)}"]`).click();
    await sendV4Prompt("E2E_SHARED_CLI_TOOL_A");
    await waitForV4PermissionDialog();
    await $(`[data-testid="${testId(TID_TASK_ITEM, taskB!)}"]`).click();
    expect(await hasV4PermissionDialog()).toBe(false);
    await sendV4Prompt("E2E_SHARED_CLI_TOOL_B");
    await waitForV4PermissionDialog();
    await approveV4Permission();
    await waitForV4ConversationState((s) => s.state === "idle", "B tool did not complete");
    expect(await readFile(join(cwdB!, "shared-cli-proof.txt"), "utf8")).toBe(cwdB);
    await $(`[data-testid="${testId(TID_TASK_ITEM, taskA!)}"]`).click();
    await waitForV4PermissionDialog();
    await approveV4Permission();
    await waitForV4ConversationState((s) => s.state === "idle", "A tool did not complete");
    expect(await readFile(join(cwdA!, "shared-cli-proof.txt"), "utf8")).toBe(cwdA);

    await startNewV4Draft();
    await $(`[data-testid="${testId(TID_TASK_ITEM, taskB!)}"]`).click();
    await sendAndFinish("E2E_SHARED_CLI_B_CONTINUE");
    expect((await getV4ConversationState()).taskId).toBe(taskB);
    expect(await readAgents()).toEqual(agentsA);

    // Use the upstream request has started as a barrier; during A's streaming execution, B can still complete its own sending.
    await $(`[data-testid="${testId(TID_TASK_ITEM, taskA!)}"]`).click();
    await sendV4Prompt("E2E_SHARED_CLI_RUNNING");
    await waitForUpstreamNetworkRequestStarted("E2E_SHARED_CLI_RUNNING");
    await $(`[data-testid="${testId(TID_TASK_ITEM, taskB!)}"]`).click();
    await sendAndFinish("E2E_SHARED_CLI_B_PARALLEL");
    await $(`[data-testid="${testId(TID_TASK_ITEM, taskA!)}"]`).click();
    await waitForV4ConversationState(
      (s) => s.state === "streaming",
      "A ended unexpectedly before B completed",
    );
    await clickV4Stop();
    await waitForV4ConversationState((s) => s.state === "idle", "Stopping A did not complete");

    await $(`[data-testid="${testId(TID_TASK_ITEM, taskA!)}"]`).click();
    const paneA = `[data-session-id="${taskA}"]`;
    const generation = Number(await $(paneA).getAttribute("data-session-generation"));
    await $(`[data-testid="${TID_WORKSPACE_MORE_BUTTON}"]`).click();
    await $('[data-testid="task-restart"]').click();
    await browser.waitUntil(
      async () =>
        (await $(paneA).getAttribute("data-session-lifecycle")) === "ready" &&
        Number(await $(paneA).getAttribute("data-session-generation")) > generation,
      { timeout: 60_000 },
    );
    expect(await readAgents()).toEqual(agentsA);
    await sendAndFinish("E2E_SHARED_CLI_A_RESTARTED");

    const pairingUrl = await obtainUnreadPairingUrl(
      new URL(process.env.PIXCODE_WEB_REMOTE_CONTROL_URL!).origin,
    );
    webBrowser = await chromium.launch({
      executablePath: process.env.PIXCODE_E2E_MOBILE_BROWSER_EXECUTABLE,
      headless: true,
      args: ["--no-sandbox"],
    });
    const context = await webBrowser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      locale: "zh-CN",
    });
    await seedMobileFixtureLogin(context);
    mobile = await context.newPage();
    await openMobilePairingPage(mobile, pairingUrl, {
      artifactDir: process.env.PIXCODE_E2E_ARTIFACT_DIR!,
      caseMarker: "STCLI07",
      phase: "shared",
      readySelector: `[data-testid="${testId(TID_TASK_ITEM, taskB!)}"]`,
    });
    await mobile.getByTestId(testId(TID_TASK_ITEM, taskB!)).first().tap();
    await mobile.locator(`[data-session-id="${taskB}"]`).waitFor();
    await mobile.getByText("E2E_SHARED_CLI_B_CONTINUE reply briefly", { exact: true }).waitFor();
    expect(
      await mobile.getByText("E2E_SHARED_CLI_A_RESTARTED reply briefly", { exact: true }).count(),
    ).toBe(0);
    await mobile.reload();
    await mobile.getByText("E2E_SHARED_CLI_B_CONTINUE reply briefly", { exact: true }).waitFor();
    expect(await readAgents()).toEqual(agentsA);

    // The move only changes the project ownership, existing running instances and cwd remain stable.
    const project = $(`[data-project-name="${basename(DEFAULT_WORKSPACE)}"]`);
    await $(`[data-testid="${testId(TID_TASK_ITEM, taskA!)}"]`).dragAndDrop(
      project.$('[data-testid="virtual-project-toggle"]'),
      { duration: 700 },
    );
    const confirm = $(`[data-testid="${TID_CONFIRM_DIALOG_CONFIRM}"]`);
    await confirm.waitForDisplayed();
    await confirm.click();
    await project.$(`[data-testid="${testId(TID_TASK_ITEM, taskA!)}"]`).waitForDisplayed();
    expect(await currentDirectory()).toBe(cwdA);
    await sendAndFinish("E2E_SHARED_CLI_A_MOVED");
    expect(await readAgents()).toEqual(agentsA);
    const aUsers = (await getV4Messages("user")).length;

    // Only the shared PIDs observed by this use case are terminated; a true exit is used to verify that all subscriptions are invalidated and the next reassignment occurs.
    process.kill(shared!.pid, "SIGKILL");
    await $(`[data-testid="${testId(TID_TASK_ITEM, taskB!)}"]`).click();
    await waitForV4TimelineContaining("E2E_SHARED_CLI_B_CONTINUE", 60_000);
    await sendAndFinish("E2E_SHARED_CLI_B_RECOVERED");
    const afterB = await readAgents();
    expect(afterB.some((agent) => agent.pid === shared!.pid)).toBe(false);
    const nextShared = afterB.find((agent) => agent.name.endsWith("-pixcode"));
    expect(nextShared).toBeDefined();
    await $(`[data-testid="${testId(TID_TASK_ITEM, taskA!)}"]`).click();
    await waitForV4TimelineContaining("E2E_SHARED_CLI_A_MOVED", 60_000);
    expect((await getV4Messages("user")).length).toBe(aUsers);
    await sendAndFinish("E2E_SHARED_CLI_A_RECOVERED");
    expect(await currentDirectory()).toBe(cwdA);
    const afterA = await readAgents();
    expect(afterA.some((agent) => agent.pid === nextShared!.pid)).toBe(true);
    // Explorer display names truncate long directories; real cwd independently verified by page identity and host logs.
    expect(
      afterA.some((agent) => agent.pid !== nextShared!.pid && agent.name.includes("-draft-")),
    ).toBe(true);
    expect(afterA.length).toBeGreaterThan(agentsA.length);
    // Cleaning and upgrading only restore the subscription. The mobile phone cannot replay the original input, nor can it subscribe to the A of the moved item.
    await mobile.reload();
    await mobile.getByText("E2E_SHARED_CLI_B_RECOVERED reply briefly", { exact: true }).waitFor();
    expect(
      await mobile.getByText("E2E_SHARED_CLI_B_RECOVERED reply briefly", { exact: true }).count(),
    ).toBe(1);
    expect(
      await mobile.getByText("E2E_SHARED_CLI_A_RECOVERED reply briefly", { exact: true }).count(),
    ).toBe(0);
  });
});
