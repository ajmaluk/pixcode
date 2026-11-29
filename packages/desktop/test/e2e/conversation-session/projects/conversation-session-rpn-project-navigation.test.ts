import { DatabaseSync } from "node:sqlite";
import { createRemoteProjectService } from "@pixcode/services/node";
import { requestRemoteProjectConnection } from "#e2e/helpers/remote-project-actions";
import { reloadElectronSessionPreservingBrowserProfile } from "#e2e/helpers/e2e-electron-reload";
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { appSettingsSchema } from "@pixcode/shared";
import {
  TID_PROJECT_SECTION,
  TID_CONVERSATION_SECTION,
  TID_SSH_DIALOG,
  TID_SSH_PASSWORD_INPUT,
  TID_SSH_ERROR,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  getE2EAppDataPaths,
  readSettings,
  seedSettings,
} from "#e2e/helpers/desktop-app";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";
import { waitForRendererAfterColdRestart } from "#e2e/helpers/ssh-remote-lifecycle";
import { openSSHRemoteDialog, readRemoteTabSnapshot } from "#e2e/helpers/ssh-remote-p0";
import { selectTaskOrganizeMode } from "#e2e/helpers/workspace-agent-warmup";

const CASE_MARKER = "E2E_RPN_PROJECT_NAVIGATION";
const SOURCE_A = "25db8db2-d27b-40de-a23e-697b3c127234";
const SOURCE_B = "f6a0d063-3c52-4ce2-abf1-cb456d87f542";
const PROJECT_PATH = "/srv/project";
const CHAT_PATH = "/home/e2e/.pixcode/workspace/default";
const IDENTITY_A = `remote:server:${SOURCE_A}:${PROJECT_PATH}`;
const IDENTITY_B = `remote:server:${SOURCE_B}:${PROJECT_PATH}`;
const CHAT_IDENTITY = `remote:server:${SOURCE_A}:${CHAT_PATH}`;

async function dialogButton(
  labels: readonly string[],
  partial = false,
): Promise<WebdriverIO.Element> {
  const dialog = $(`[data-testid="${TID_SSH_DIALOG}"]`);
  let matched: WebdriverIO.Element | undefined;
  // When the advanced area is expanded, the button is mounted first and the text is still cut by animation; while waiting for the text to be actually visible, this frame cannot be regarded as a lack of options.
  await browser.waitUntil(
    async () => {
      for (const button of await dialog.$$("button")) {
        const text = (await button.getText()).trim();
        if (
          (await button.isDisplayed()) &&
          labels.some((label) => (partial ? text.includes(label) : text === label))
        ) {
          matched = button;
          return true;
        }
      }
      return false;
    },
    {
      timeout: 10_000,
      timeoutMsg: `${CASE_MARKER}: could not find the wizard button ${labels.join(" / ")}`,
    },
  );
  return matched!;
}

async function completeInitialOnboarding() {
  const page = $('[data-testid="onboarding-page"]');
  await page.waitForDisplayed({ timeout: 30_000 });
  // After joining the first career boot, the isolation profile has not been recorded; the real save chain must be followed first, and the subsequent cold reload can verify the project recovery.
  await page.$("footer > div > button").click();
  // The Chinese selector labels below match the zh-CN locale resource.
  const codingMode = page.$('.//button[.//span[text()="编程模式" or text()="Coding mode"]]');
  await codingMode.waitForDisplayed();
  await codingMode.click();
  await page.$("footer > div > button").click();
  await browser.waitUntil(
    async () =>
      ["开始使用", "Get started"].includes(await page.$("footer > div > button").getText()),
    {
      timeout: 10_000,
      timeoutMsg: `${CASE_MARKER}: onboarding did not reach the preferences page`,
    },
  );
  // Selecting "Skip" on the preference page still persists the completion record, and turns off proactive recommendations and memories that are not related to navigation.
  await page.$("footer > button").click();
  await page.waitForDisplayed({ reverse: true, timeout: 10_000 });
}

// Only the navigation contract is verified, no prompt is sent, and the real remote end is not connected; the local closed port is used to isolate the manual failed entry.
describe(`${CASE_MARKER}: project tiles and the remote no-project entry are disabled`, () => {
  afterEach(async () => {
    const artifactDir = resolve(
      process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/rpn-project-navigation",
    );
    await mkdir(artifactDir, { recursive: true });
    await browser.saveScreenshot(resolve(artifactDir, "rpn-final.png"));
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("RPN-01/02/04/09/10/14 keeps offline projects visible and distinct without restoring remote conversations", async function () {
    this.timeout(180_000);
    await completeInitialOnboarding();
    await prepareV4ConversationE2E({ skipProvider: true });
    const before = await readSettings();
    const sources = [SOURCE_A, SOURCE_B];
    const names = ["alpha-device", "beta-device"];
    const profiles = sources.map((sourceServerId, index) => ({
      profileId: ["294224b4-a6ad-4424-97ad-37f58c833e0f", "2abca774-d38f-44ca-95bf-cc659ab1183b"][
        index
      ]!,
      sourceServerId,
      displayName: names[index]!,
      transport: "ssh" as const,
      lifecycleState: "active" as const,
      createdAt: 1,
      target: {
        kind: "ssh" as const,
        host: "127.0.0.1",
        port: index + 1,
        username: "e2e",
        assetInstallMode: "remote-download" as const,
      },
    }));
    const entries = profiles.map((profile, index) => ({
      kind: "remote" as const,
      workspacePath: PROJECT_PATH,
      workspaceIdentity: index === 0 ? IDENTITY_A : IDENTITY_B,
      workspacePurpose: "project" as const,
      target: profile.target,
      lastOpenedAt: 1,
      lastConnectionStatus: "failed" as const,
    }));
    await reloadElectronSessionPreservingBrowserProfile(browser, {
      // The tab persistence of the old Host will overwrite the direct seed; it will be written after exiting the barrier to ensure that the new process reads the complete project list.
      afterElectronProcessExit: async () => {
        await seedSettings(
          appSettingsSchema.parse({
            ...before,
            remoteStartupAutoReconnectEnabled: false,
            sourceServerDirectoryMigrationVersion: 1,
            sourceServers: sources.map((sourceServerId, index) => ({
              sourceServerId,
              displayName: names[index]!,
              installState: "installed" as const,
              preferredProfileId: profiles[index]!.profileId,
              declaredWorkspaces: [],
            })),
            connectionProfiles: profiles,
            sourceServerWorkspaceHistory: entries.map((entry, index) => ({
              workspacePath: entry.workspacePath,
              workspaceIdentity: entry.workspaceIdentity,
              sourceServerId: sources[index]!,
              profileId: profiles[index]!.profileId,
              lastOpenedAt: 1,
            })),
            remoteConversationWorkspaceBySourceServerId: {
              [SOURCE_A]: { workspacePath: CHAT_PATH, lastResolvedAt: 1 },
            },
            lastWorkspaceSession: [
              ...(before.lastWorkspaceSession ?? []).filter((entry) => entry.kind === "local"),
              ...entries,
              {
                ...entries[0]!,
                workspaceIdentity: CHAT_IDENTITY,
                workspacePath: CHAT_PATH,
                workspacePurpose: "conversation",
              },
            ],
          }),
        );
        // Project entry authority has been moved to SQLite; just writing the old tab/history will not create a membership.
        // node:sqlite only provides synchronous connections. At this time, the old App has exited and does not write the library concurrently with the Host.
        const db = new DatabaseSync(join(getE2EAppDataPaths().appDataDir, "tasks-index.sqlite"));
        try {
          const projects = createRemoteProjectService({ database: async () => db });
          for (const [index, profile] of profiles.entries()) {
            const host = await projects.saveHost({
              id: `remote:server:${profile.sourceServerId}`,
              target: profile.target,
            });
            await projects.addEntry({
              hostId: host.id,
              expectedMembershipId: host.membershipId,
              project: {
                projectId: `rpn-project-${index}`,
                name: "project",
                roots: [{ rootPath: PROJECT_PATH, isPrimary: true, position: 0 }],
              },
            });
          }
        } finally {
          db.close();
        }
      },
    });
    await waitForRendererAfterColdRestart(CASE_MARKER);
    await selectTaskOrganizeMode(["项目", "Project"]);
    await browser.waitUntil(
      async () => (await $$("[data-project-workspace-identity]").length) === 2,
      {
        timeout: 30_000,
        timeoutMsg: `${CASE_MARKER}: an offline project should appear directly as two independent project rows`,
      },
    );
    expect(await $$("[data-source-group-key]")).toHaveLength(0);
    expect(await $$(`[data-testid="${TID_PROJECT_SECTION}"]`)).toHaveLength(1);
    expect(await $$(`[data-testid="${TID_CONVERSATION_SECTION}"]`)).toHaveLength(1);
    expect((await readRemoteTabSnapshot(CHAT_IDENTITY)).workspacePath).toBeNull();
    // Group is retired; switching the current timeline/project view should not implicitly connect or lose offline membership.
    // The Radix menu relies on pointerdown; DOM click does not open the menu, so it cannot be used to falsely report that the timeline entry has disappeared.
    // While the menu selected by the last view is still exiting, the trigger click will be swallowed; wait for the menu to be unloaded first.
    await $('[role="menu"]').waitForExist({ reverse: true, timeout: 10_000 });
    await $('[data-testid="sidebar-view-menu"]').click();
    await $('[data-testid="sidebar-view-timeline"]').waitForDisplayed();
    await $('[data-testid="sidebar-view-timeline"]').click();
    // Wait for the timeline menu to exit before opening the next selection to avoid closing the animation and swallowing up the subsequent trigger click.
    await $('[role="menu"]').waitForExist({ reverse: true, timeout: 10_000 });
    expect((await readRemoteTabSnapshot(IDENTITY_A)).remoteSessionId).toBeNull();
    expect((await readRemoteTabSnapshot(IDENTITY_B)).remoteSessionId).toBeNull();
    await selectTaskOrganizeMode(["项目", "Project"]);
    expect(await $$("[data-project-workspace-identity]")).toHaveLength(2);
    for (const identity of [IDENTITY_A, IDENTITY_B]) {
      const row = $(`[data-project-workspace-identity="${identity}"]`);
      expect(await row.getAttribute("data-connection-state")).toBe("offline");
      // The full name of the device has been moved to the hover details, and the inline label no longer has a title; the device is identifiable based on the visible text.
      expect(await row.$('[data-testid="project-device"]').getText()).toBe(
        identity === IDENTITY_A ? "alpha-device" : "beta-device",
      );
      await row.moveTo();
      await row.$('[data-testid="virtual-project-menu"]').click();
      await $('[data-testid="virtual-project-connect"]').waitForDisplayed();
      // RPN-17: Offline remote projects can also enter device settings from the menu.
      await $('[data-testid="virtual-project-device-settings"]').waitForDisplayed();
      expect(await row.$('[data-testid="virtual-project-create-task"]').isExisting()).toBe(false);
      // Identity details will be stacked on the menu after hovering for 300ms; Escape closes by layer, close the details first and then close the menu.
      await browser.waitUntil(
        async () => {
          await browser.keys("Escape");
          return !(await $('[role="menu"]').isDisplayed());
        },
        {
          timeout: 5_000,
          interval: 300,
          timeoutMsg: `${CASE_MARKER}: Escape did not close the project menu`,
        },
      );
    }
    expect((await readRemoteTabSnapshot(IDENTITY_A)).remoteSessionId).toBeNull();
    expect((await readRemoteTabSnapshot(IDENTITY_B)).remoteSessionId).toBeNull();
    // The basis for data retention is canonical historical mapping, and whether the UI open-set is retained is not mistaken for task file deletion.
    expect(
      (await readSettings()).remoteConversationWorkspaceBySourceServerId?.[SOURCE_A]?.workspacePath,
    ).toBe(CHAT_PATH);
    const artifactDir = resolve(
      process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/rpn-project-navigation",
    );
    await mkdir(artifactDir, { recursive: true });
    await browser.saveScreenshot(resolve(artifactDir, "rpn-project-sidebar.png"));
    // The project title only expands history; the connection must be initiated from the project menu and then verified for existing failed handoffs and credential isolation.
    await requestRemoteProjectConnection(IDENTITY_A, CASE_MARKER);
    await $(`[data-testid="${TID_SSH_DIALOG}"]`).waitForDisplayed({ timeout: 20_000 });
    expect((await readRemoteTabSnapshot(CHAT_IDENTITY)).workspacePath).toBeNull();

    // RPN-06/08: Real forms must isolate device credentials and retain existing line download methods; do not initiate network connections.
    await $(`[data-testid="${TID_SSH_ERROR}"]`).waitForDisplayed({ timeout: 10_000 });
    await (await dialogButton(["返回配置", "Back to configuration"])).click();
    const password = $(`[data-testid="${TID_SSH_PASSWORD_INPUT}"]`);
    await password.waitForDisplayed();
    await password.setValue("E2E_RPN_SECRET_FOR_DEVICE_A");
    await (await dialogButton(["关闭", "Close"])).click();
    await $(`[data-testid="${TID_SSH_DIALOG}"]`).waitForDisplayed({ reverse: true });
    await requestRemoteProjectConnection(IDENTITY_B, CASE_MARKER);
    await $(`[data-testid="${TID_SSH_ERROR}"]`).waitForDisplayed({ timeout: 10_000 });
    await (await dialogButton(["返回配置", "Back to configuration"])).click();
    await password.waitForDisplayed();
    expect(await password.getValue()).toBe("");
    await (await dialogButton(["高级选项", "Advanced options"])).click();
    expect(
      await (
        await dialogButton(["远端服务器下载", "Download on remote server"])
      ).getAttribute("aria-pressed"),
    ).toBe("true");

    // The current three screens have canceled the old two return/next steps; close and clear the old intentions, and then create a new SSH directly from the project entrance.
    await (await dialogButton(["关闭", "Close"])).click();
    await $(`[data-testid="${TID_SSH_DIALOG}"]`).waitForExist({ reverse: true });
    await openSSHRemoteDialog(CASE_MARKER);
    await password.waitForDisplayed();
    expect(await password.getValue()).toBe("");
    await (await dialogButton(["高级选项", "Advanced options"])).click();
    expect(
      await (
        await dialogButton(["本地下载后上传", "Download locally, then upload"])
      ).getAttribute("aria-pressed"),
    ).toBe("true");
    await browser.saveScreenshot(resolve(artifactDir, "rpn-connection-intent-isolation.png"));
    await (await dialogButton(["关闭", "Close"])).click();
    await $(`[data-testid="${TID_SSH_DIALOG}"]`).waitForExist({ reverse: true });
    // Enter the SSH wizard from "Create Project" and return to this pop-up window after closing; cancel first to avoid masking the sidebar clicks.
    await browser.keys("Escape");
    await $('[data-slot="dialog-overlay"]').waitForExist({ reverse: true });

    // RPN-17: The project menu "Remote Device Settings" is only responsible for navigation: it only expands, focuses and highlights the device row to which the project belongs, and does not initiate a connection.
    const rowB = $(`[data-project-workspace-identity="${IDENTITY_B}"]`);
    await rowB.moveTo();
    await rowB.$('[data-testid="virtual-project-menu"]').click();
    const deviceSettings = $('[data-testid="virtual-project-device-settings"]');
    await deviceSettings.waitForDisplayed();
    await deviceSettings.click();
    await $(`[data-source-server-card="${SOURCE_B}"]`).waitForDisplayed({ timeout: 15_000 });
    await browser.waitUntil(
      () =>
        browser.execute((id) => {
          const card = document.querySelector(`[data-source-server-card="${id}"]`);
          const toggle = card?.querySelector("[data-source-server-toggle]");
          return (
            document.activeElement === toggle &&
            toggle?.getAttribute("aria-expanded") === "true" &&
            card?.hasAttribute("data-highlighted") === true
          );
        }, SOURCE_B),
      {
        timeout: 10_000,
        timeoutMsg: `${CASE_MARKER}: settings page did not locate the device row that owns the project`,
      },
    );
    // Expand only the target device and keep other devices collapsed.
    expect(
      await browser.execute(
        () =>
          [...document.querySelectorAll('[data-source-server-toggle][aria-expanded="true"]')]
            .length,
      ),
    ).toBe(1);
    expect((await readRemoteTabSnapshot(IDENTITY_B)).remoteSessionId).toBeNull();
    await browser.saveScreenshot(resolve(artifactDir, "rpn-project-device-settings.png"));
  });
});
