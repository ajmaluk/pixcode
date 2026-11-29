import {
  startDraftFromProject,
  selectNativeProjectDirectories,
} from "#e2e/helpers/project-sidebar";
import { selectUpstreamModel } from "#e2e/helpers/upstream-provider";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  TID_SIDE_PANE_TOGGLE,
  TID_SIDE_PANE_FULL_VIEW_TOGGLE,
  TID_SIDE_PANE_FULL_VIEW_HOST,
} from "@pixcode/shared/test-ids";
import { clearAppData, getE2EAppDataPaths } from "#e2e/helpers/desktop-app";
import {
  getV4PaneSnapshot,
  waitForV4Pane,
  approveV4Permission,
  denyV4PermissionWithFeedback,
  waitForV4PermissionDialog,
  getV4ConfigProjection,
  setV4ComposerText,
  getV4ComposerText,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
} from "#e2e/helpers/v4-conversation";
import {
  PLUGIN_LIFECYCLE_ID,
  addLifecycleMarketplaceThroughUi,
  capturePluginManualReview,
  clickPluginControl,
  createPluginLifecycleFixture,
  getPluginList,
  getPluginOverview,
  installPluginThroughUi,
  openManageView,
  openPluginSettings,
  requirePluginManualReview,
  removeLifecyclePluginPayload,
  setPluginEnabledThroughUi,
  uninstallPluginThroughUi,
  waitForPluginControl,
} from "#e2e/helpers/plugin-management-lifecycle";
import {
  isElectronRecordingEncoderAvailable,
  startElectronWindowRecording,
} from "#e2e/helpers/electron-window-recorder";

const ARTIFACT_DIR = join(process.cwd(), ".e2e-artifacts", "plugin-management", "plm-ui-001");
// Stop after taking screenshots of each review step so that the stable state can be clearly seen in the video; at the same time, the time points are recorded for generating subtitles.
const STEP_HOLD_MS = 1500;
type DraftUiWindow = Window & {
  __pixcodeSessionStoreE2E?: {
    getState(): {
      getWorkspaceState(workspacePath: string): {
        pluginUiOpenRequest: unknown;
      };
    };
  };
};
declare global {
  interface Window {
    __draftPluginUiCreateGate?: { count: number; restore(): void };
  }
}

describe("PLM-UI-001 UI plug-in market and project configuration", () => {
  after(async () => {
    await browser.execute(() => window.__draftPluginUiCreateGate?.restore());
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Open the interface in the real MCP sandbox, close it without uninstalling, and suspend the project without affecting the global situation and other projects.", async function () {
    // Reason for repair: This use case goes through 17 review steps serially (staying at STEP_HOLD_MS after taking a screenshot of each step). Cold start and
    // The installation/uninstallation itself is close to 240s. According to the actual measurement, it is truncated by mocha timeout after step 12 instead of being stuck; it is relaxed to 480s.
    this.timeout(480000);
    requirePluginManualReview();
    const fixture = await createPluginLifecycleFixture("1.0.0", true);
    await mkdir(ARTIFACT_DIR, { recursive: true });
    // Reason for repair: Screen recording is only for manual review of evidence; stop() encoding reports when Windows runner does not have ffmpeg
    // spawn ffmpeg ENOENT, record evidence channel failure as behavioral failure. The screen will not be recorded when the encoder is unavailable.
    const recording = (await isElectronRecordingEncoderAvailable())
      ? await startElectronWindowRecording({
          frameIntervalMs: 200,
          outputPath: join(ARTIFACT_DIR, "plm-ui-001.webm"),
        })
      : null;
    const recordingStartedAt = Date.now();
    const chapters: Array<{ label: string; atMs: number }> = [];
    const step = async (label: string) => {
      await capturePluginManualReview("PLM-UI-001", label);
      chapters.push({ label, atMs: Date.now() - recordingStartedAt });
      await browser.pause(STEP_HOLD_MS);
    };
    try {
      await openPluginSettings();
      await waitForPluginControl("plugin-store-list");
      await browser.$('[data-testid="plugin-store-card"]').waitForDisplayed({ timeout: 60000 });
      // The screenshots are numbered according to PRD chapters to facilitate item-by-item comparison (PRD: Plug-in Market & Side Pane interactive adjustment).
      await step("01-market-header-public");
      await addLifecycleMarketplaceThroughUi(fixture);
      await clickPluginControl("plugin-store-segment-community");
      await step("02-market-community");
      await clickPluginControl("plugin-store-segment-personal");
      await waitForPluginControl("plugin-store-ui-section");
      await step("03-market-personal-ui-section");
      // Missing source packages must remain a retryable error and cannot appear to be installed or open in the UI.
      await removeLifecyclePluginPayload(fixture);
      try {
        await clickPluginControl("plugin-store-install", { pluginId: PLUGIN_LIFECYCLE_ID });
        await waitForPluginControl("plugin-store-error");
        expect(
          (await getPluginList()).plugins.some((plugin) => plugin.id === PLUGIN_LIFECYCLE_ID),
        ).toBe(false);
        await step("04-install-failure-before-retry");
      } finally {
        await createPluginLifecycleFixture("1.0.0", true);
      }
      await installPluginThroughUi(PLUGIN_LIFECYCLE_ID);
      await step("05-installed-ui-card");
      await startDraftFromProject(getE2EAppDataPaths().workspace);
      await prepareV4ConversationE2E();
      await startDraftFromProject(getE2EAppDataPaths().workspace);
      await selectUpstreamModel();
      expect((await getV4PaneSnapshot()).sessionId).toBe("draft");
      let sessionId: string | undefined;
      // The main navigation market enters the root draft, and the market on the right uses the belonging pane.
      const openSidePaneMarket = async (stepLabel?: string) => {
        if (sessionId) await selectV4TaskById(sessionId);
        const addTab = browser.$("[data-side-pane-add-tab-trigger]");
        if (await addTab.isDisplayed().catch(() => false)) {
          await addTab.click();
          await browser.$('[data-state="active"] [data-testid="side-pane-plugin-market"]').click();
        } else {
          // Hidden panes will be retained in multiple workspaces; only click the currently visible button to avoid misjudgment of layout overflow after switching the old pane.
          await clickPluginControl(TID_SIDE_PANE_TOGGLE);
          await waitForPluginControl("side-pane-ui-recommendations");
          // The content of the startup page must completely fall within the window: the right edge of "View all plug-ins" cannot be cropped by the panel.
          await browser.waitUntil(
            async () =>
              browser.execute(() => {
                const button = Array.from(
                  document.querySelectorAll<HTMLElement>('[data-testid="side-pane-plugin-market"]'),
                ).find((element) => element.checkVisibility());
                const rect = button?.getBoundingClientRect();
                return Boolean(rect && rect.width > 0 && rect.right <= window.innerWidth);
              }),
            { timeout: 10000, timeoutMsg: "Side Pane start page content overflows the window" },
          );
          if (stepLabel) await step(stepLabel);
          await clickPluginControl("side-pane-plugin-market");
        }
        await waitForPluginControl("plugin-store-root");
        await clickPluginControl("plugin-store-segment-personal");
        await waitForPluginControl("plugin-store-open-ui", { pluginId: PLUGIN_LIFECYCLE_ID });
      };
      const selectMainWorkspaceScope = async () => {
        await browser.$('[data-testid="plugin-settings-scope-trigger"]').click();
        // The project has been moved to the device submenu; expand the local project first and still select it as the original workspace.
        const projects = browser.$(
          '[data-scope-projects-trigger="true"][data-scope-device="local"]',
        );
        await projects.waitForDisplayed();
        await projects.click();
        await browser.$('[data-testid^="plugin-settings-scope-option"]').waitForDisplayed();
        await browser.execute((workspacePath) => {
          const option = Array.from(
            document.querySelectorAll<HTMLElement>('[data-testid^="plugin-settings-scope-option"]'),
          ).find((item) => item.dataset.pluginScopeKey === workspacePath);
          if (!option) throw new Error("Project management is missing the original workspace");
          option.click();
        }, getE2EAppDataPaths().workspace);
        await browser.waitUntil(
          async () =>
            (await browser.$('[data-testid="plugin-settings-scope-trigger"]').getText()).includes(
              "PixCodeProject",
            ),
          { timeout: 10000 },
        );
      };
      const openCardDetail = async () => {
        await clickPluginControl("plugin-store-card", { pluginId: PLUGIN_LIFECYCLE_ID });
        await waitForPluginControl("plugin-store-detail");
      };
      const waitForSandboxReady = () =>
        browser.waitUntil(
          async () =>
            (await browser.electron.execute(async (electron) => {
              const guests = electron.webContents
                .getAllWebContents()
                .filter((guest) => guest.getURL().startsWith("pixcode-sandbox://"));
              for (const guest of guests) {
                for (const frame of guest.mainFrame.frames) {
                  const ready = await frame
                    .executeJavaScript('document.getElementById("market-ui-ready")?.textContent')
                    .catch(() => null);
                  if (ready === "PLUGIN_MARKET_UI_READY") return true;
                }
              }
              return false;
            })) === true,
          { timeout: 60000, timeoutMsg: "Real plugin sandbox did not finish the handshake" },
        );

      // Do not send the first round of messages, open the plug-in directly from the main navigation, and retain the original input.
      await setV4ComposerText("unsent draft text");
      await openPluginSettings();
      await clickPluginControl("plugin-store-segment-personal");
      await waitForPluginControl("plugin-store-open-ui", { pluginId: PLUGIN_LIFECYCLE_ID });
      await clickPluginControl("plugin-store-open-ui", { pluginId: PLUGIN_LIFECYCLE_ID });
      await waitForSandboxReady();
      await waitForV4Pane(
        (snapshot) => snapshot.sessionId === "draft",
        "Market did not return to the root draft",
      );
      const guestId = await browser.electron.execute(async (electron) => {
        for (const guest of electron.webContents.getAllWebContents()) {
          if (!guest.getURL().startsWith("pixcode-sandbox://")) continue;
          for (const frame of guest.mainFrame.frames) {
            const ready = await frame
              .executeJavaScript('document.getElementById("market-ui-ready")?.textContent')
              .catch(() => null);
            if (ready !== "PLUGIN_MARKET_UI_READY") continue;
            await frame.executeJavaScript(
              'void window.pixcode.callTool("version_marker", {}).then(result => { window.__draftToolResult = result; }, error => { window.__draftToolResult = {error:String(error)}; })',
            );
            await frame.executeJavaScript('window.__draftUiMarker = "unsaved"');
            return guest.id;
          }
        }
        throw new Error("Missing plugin guest");
      });
      expect(await approveV4Permission()).toBe(true);
      const evaluateGuest = (script: string) =>
        browser.electron.execute(
          async (electron, id, code) => {
            const guest = electron.webContents.fromId(id);
            const frame = guest?.mainFrame.frames.find((item) =>
              item.url.startsWith("pixcode-sandbox://plugin-"),
            );
            if (!frame) throw new Error("Original plugin frame was released");
            return frame.executeJavaScript(code);
          },
          guestId,
          script,
        );
      await browser.waitUntil(
        async () =>
          String(await evaluateGuest("JSON.stringify(window.__draftToolResult)")).includes("1.0.0"),
        { timeout: 15000, timeoutMsg: "No tool result was received after approval" },
      );
      await evaluateGuest(
        'void window.pixcode.callTool("version_marker", {}).then(result => { window.__draftDeniedResult = result; }, error => { window.__draftDeniedResult = {error:String(error)}; })',
      );
      await denyV4PermissionWithFeedback("deny draft test");
      await browser.waitUntil(
        async () =>
          Boolean(
            await evaluateGuest(
              "window.__draftDeniedResult?.error || window.__draftDeniedResult?.isError",
            ),
          ),
        { timeout: 15000, timeoutMsg: "Denial was not delivered back to the original plugin" },
      );
      // Real drafts have no session parent; full access cannot create formal tasks ahead of time to bypass foreign keys.
      const draftTabId = await browser
        .$('[data-side-pane-tab-id^="plugin-ui:"]')
        .getAttribute("data-side-pane-tab-id");
      if (!draftTabId) throw new Error("Missing draft plugin tab identity");
      const draftSessionId = decodeURIComponent(draftTabId.split(":")[2]!);
      const readDraftRows = () => {
        const db = new DatabaseSync(
          join(getE2EAppDataPaths().storageRoot, "cli", "db", "db.sqlite"),
          { readOnly: true },
        );
        try {
          return {
            sessions: db
              .prepare("select count(*) as n from session where id = ?")
              .get(draftSessionId)!.n,
            entries: db
              .prepare("select count(*) as n from session_entry where session_id = ?")
              .get(draftSessionId)!.n,
          };
        } finally {
          db.close();
        }
      };
      await evaluateGuest(
        'void window.pixcode.callTool("version_marker", {}).then(result => { window.__draftFullAccessResult = result; }, error => { window.__draftFullAccessResult = {error:String(error)}; })',
      );
      await waitForV4PermissionDialog();
      // New approvals are switched to guarded by default; first explicitly select full access, then verify the risk confirmation and the draft is not released.
      await browser.$('[data-testid="permission-target-picker"]').click();
      await browser.$('[data-testid="permission-target-yolo"]').click();
      const fullAccess = browser.$('[data-testid="permission-allow-switch"]');
      await fullAccess.click();
      const confirmation = browser.$('[data-testid="yolo-confirmation-dialog"]');
      await confirmation.waitForDisplayed({ timeout: 15000 });
      const confirmGrant = browser.$('[data-testid="yolo-confirmation-confirm"]');
      expect(await confirmGrant.isEnabled()).toBe(false);
      expect((await getV4ConfigProjection()).mode).not.toBe("yolo");
      await browser.$('[data-testid="yolo-confirmation-risk"]').click();
      await confirmGrant.waitForClickable();
      await confirmGrant.click();
      await confirmation.waitForDisplayed({ reverse: true });
      await browser.waitUntil(
        async () =>
          String(await evaluateGuest("JSON.stringify(window.__draftFullAccessResult)")).includes(
            "1.0.0",
          ),
        { timeout: 15000, timeoutMsg: "Draft full-access approval failed" },
      );
      await browser.waitUntil(async () => (await getV4ConfigProjection()).mode === "yolo", {
        timeout: 10000,
        timeoutMsg: "Draft composer did not sync full access",
      });
      expect(readDraftRows()).toEqual({ sessions: 0, entries: 0 });
      await evaluateGuest(
        'void window.pixcode.callTool("version_marker", {}).then(result => { window.__draftAfterGrantResult = result; })',
      );
      await browser.waitUntil(
        async () =>
          String(await evaluateGuest("JSON.stringify(window.__draftAfterGrantResult)")).includes(
            "1.0.0",
          ),
        {
          timeout: 15000,
          timeoutMsg: "A second call after authorization was still blocked by approval",
        },
      );
      await step("06a-draft-full-access-without-task");
      await evaluateGuest(
        'window.pixcode.updateModelContext({content:[{type:"text",text:"draft-plugin-context"}]})',
      );
      expect((await getV4PaneSnapshot()).sessionId).toBe("draft");
      expect((await getV4PaneSnapshot()).rowCount).toBe(0);
      expect(await getV4ComposerText()).toBe("unsent draft text");
      await step("06-main-nav-opens-draft-ui");
      // The market on the right side of the draft reuses the same page; closing the visible tab does not release the guest.
      await browser.$('[data-side-pane-tab-id^="plugin-ui:"] button').click();
      await openSidePaneMarket();
      await clickPluginControl("plugin-store-open-ui", { pluginId: PLUGIN_LIFECYCLE_ID });
      await browser.$('[data-side-pane-tab-id^="plugin-ui:"]').waitForDisplayed();
      expect(await evaluateGuest("window.__draftUiMarker")).toBe("unsaved");
      await browser.execute(() =>
        document
          .querySelector<HTMLButtonElement>('[data-side-pane-tab-id="plugin-market"] button')
          ?.click(),
      );
      // Full view only changes the layout and cannot rebuild draft plugins or lose unsent input.
      for (const mode of ["floating", "normal"]) {
        await browser.$(`[data-testid="${TID_SIDE_PANE_FULL_VIEW_TOGGLE}"]`).click();
        await browser.waitUntil(
          async () =>
            (await browser
              .$(`[data-testid="${TID_SIDE_PANE_FULL_VIEW_HOST}"]`)
              .getAttribute("data-side-pane-full-view-host")) === mode,
          { timeout: 5_000, timeoutMsg: `Full view did not switch to ${mode}` },
        );
        expect(await evaluateGuest("window.__draftUiMarker")).toBe("unsaved");
      }
      expect(await getV4ComposerText()).toBe("unsent draft text");
      expect((await getV4PaneSnapshot()).rowCount).toBe(0);
      await step("06b-full-view-preserves-draft-ui");
      // Really switch workspaces, uninstall the original pane and then return.
      const draftOther = join(getE2EAppDataPaths().homeDir, "fixtures", "draft-other");
      await mkdir(draftOther, { recursive: true });
      await browser.$('[data-testid="project-section"]').moveTo();
      await browser.$('[data-testid="virtual-project-add"]').click();
      await browser.$('[data-testid="virtual-project-name"]').waitForDisplayed();
      await browser.$('[data-testid="virtual-project-name"]').setValue("draft-other");
      await selectNativeProjectDirectories([draftOther]);
      await browser.$('[data-testid="virtual-project-save"]').click();
      await browser.$('[data-testid="project-folder-trust-confirm"]').waitForDisplayed();
      await browser.$('[data-testid="project-folder-trust-confirm"]').click();
      await startDraftFromProject(draftOther);
      await startDraftFromProject(getE2EAppDataPaths().workspace);
      await waitForV4Pane(
        (snapshot) => snapshot.sessionId === "draft",
        "Did not return to the original workspace draft",
      );
      expect(await evaluateGuest("window.__draftUiMarker")).toBe("unsaved");
      expect(await getV4ComposerText()).toBe("unsent draft text");
      await browser.$('[data-testid="plugin-ui-model-context-chip"]').waitForDisplayed();
      // Leaving and returning to a draft should not create a new guest; initial promotion continues to use the original page.
      await openPluginSettings();
      await clickPluginControl("plugin-store-segment-personal");
      await clickPluginControl("plugin-store-open-ui", { pluginId: PLUGIN_LIFECYCLE_ID });
      await waitForSandboxReady();
      await waitForV4Pane(
        (snapshot) => snapshot.sessionId === "draft",
        "Market did not return to the root draft",
      );
      expect(await getV4ComposerText()).toBe("unsent draft text");
      await sendV4Prompt("E2E_PLUGIN_MARKET_SESSION_READY");
      await waitForV4AssistantMessageContaining("plugin-market-session-ready");
      sessionId = (await getV4PaneSnapshot()).sessionId ?? "draft";
      if (!sessionId || sessionId === "draft")
        throw new Error("Draft was not promoted to a regular session");
      expect(sessionId).toBe(draftSessionId);
      expect((await getV4ConfigProjection()).mode).toBe("yolo");
      expect(readDraftRows().sessions).toBe(1);
      await evaluateGuest(
        'void window.pixcode.callTool("version_marker", {}).then(result => { window.__promotedToolResult = result; })',
      );
      await browser.waitUntil(
        async () =>
          String(await evaluateGuest("JSON.stringify(window.__promotedToolResult)")).includes(
            "1.0.0",
          ),
        {
          timeout: 15000,
          timeoutMsg:
            "Permissions regressed after the first input or the original plugin stopped working",
        },
      );
      expect(
        await browser.electron.execute(async (electron, id) => {
          const guest = electron.webContents.fromId(id);
          if (!guest) return false;
          for (const frame of guest.mainFrame.frames) {
            if (
              await frame
                .executeJavaScript('window.__draftUiMarker === "unsaved"')
                .catch(() => false)
            )
              return true;
          }
          return false;
        }, guestId),
      ).toBe(true);
      await step("07-draft-promoted-with-same-guest");

      // Pause the real warm-up RPC, and then use real navigation to leave; old requests cannot be dropped into the next draft of the same project.
      for (const [boundary, navigateAway] of [
        ["task", () => selectV4TaskById(sessionId!)],
        ["workspace", () => startDraftFromProject(draftOther)],
      ] as const) {
        await selectV4TaskById(sessionId);
        await browser.execute(() => {
          const original = MessagePort.prototype.postMessage;
          const held: Array<() => void> = [];
          const gate = {
            count: 0,
            restore() {
              MessagePort.prototype.postMessage = original;
              held.splice(0).forEach((send) => send());
              delete window.__draftPluginUiCreateGate;
            },
          };
          MessagePort.prototype.postMessage = function (
            this: MessagePort,
            ...args: [unknown, (Transferable[] | StructuredSerializeOptions)?]
          ) {
            const forward = () => Reflect.apply(original, this, args);
            const data = args[0];
            const bytes =
              data instanceof ArrayBuffer
                ? new Uint8Array(data)
                : ArrayBuffer.isView(data)
                  ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
                  : null;
            const wire = bytes ? new TextDecoder().decode(bytes) : "";
            if (
              wire.includes("sendConversationCommandV4") &&
              wire.includes('"type":"createSession"')
            ) {
              gate.count++;
              held.push(forward);
            } else forward();
          };
          window.__draftPluginUiCreateGate = gate;
        });
        try {
          await openPluginSettings();
          await clickPluginControl("plugin-store-segment-personal");
          await clickPluginControl("plugin-store-open-ui", { pluginId: PLUGIN_LIFECYCLE_ID });
          await browser.waitUntil(
            () => browser.execute(() => Boolean(window.__draftPluginUiCreateGate?.count)),
            { timeout: 15000, timeoutMsg: "Draft prewarm was not blocked" },
          );
          expect(
            await browser.execute(
              (workspacePath) =>
                Boolean(
                  (window as DraftUiWindow)
                    .__pixcodeSessionStoreE2E!.getState()
                    .getWorkspaceState(workspacePath).pluginUiOpenRequest,
                ),
              getE2EAppDataPaths().workspace,
            ),
          ).toBe(true);
          await navigateAway();
          expect(
            await browser.execute(
              (workspacePath) =>
                (window as DraftUiWindow)
                  .__pixcodeSessionStoreE2E!.getState()
                  .getWorkspaceState(workspacePath).pluginUiOpenRequest,
              getE2EAppDataPaths().workspace,
            ),
          ).toBeNull();
        } finally {
          await browser.execute(() => window.__draftPluginUiCreateGate?.restore());
        }
        await startDraftFromProject(getE2EAppDataPaths().workspace);
        await waitForV4Pane(
          (snapshot) => snapshot.sessionId === "draft",
          "Did not return to a new draft",
        );
        // The startup page recommendation area is controlled by a valid plug-in session; the old draftRuntime does not represent V4 warm-up readiness.
        if (
          !(await browser
            .$("[data-side-pane-add-tab-trigger]")
            .isDisplayed()
            .catch(() => false))
        )
          await clickPluginControl(TID_SIDE_PANE_TOGGLE);
        await waitForPluginControl("side-pane-ui-recommendations");
        expect(
          await browser
            .$('[data-side-pane-tab-id^="plugin-ui:"]')
            .isDisplayed()
            .catch(() => false),
        ).toBe(false);
        expect(await evaluateGuest("window.__draftUiMarker")).toBe("unsaved");
        await step(`07b-stale-open-cancelled-on-${boundary}`);
      }

      // Market on the right side of the session: The card has an additional "Open", which opens the UI on the right tab of the current session.
      await openSidePaneMarket("08-side-pane-launcher");
      await step("09-side-pane-market-open-button");
      await clickPluginControl("plugin-store-open-ui", { pluginId: PLUGIN_LIFECYCLE_ID });
      await browser.$('[data-side-pane-tab-id^="plugin-ui:"]').waitForDisplayed({ timeout: 30000 });
      await waitForSandboxReady();
      await step("10-ui-opened-in-session");
      await browser.execute(() => {
        const tab = document.querySelector<HTMLElement>('[data-side-pane-tab-id^="plugin-ui:"]');
        const close = tab?.querySelector<HTMLButtonElement>("button");
        if (!close) throw new Error("UI panel is missing the close button");
        close.click();
      });
      expect(
        (await getPluginOverview()).installedPlugins.some(
          (plugin) => plugin.id === PLUGIN_LIFECYCLE_ID,
        ),
      ).toBe(true);
      await browser.$('[data-side-pane-tab-id="plugin-market"]').click();
      await openManageView();
      expect(await browser.$$('[role="tab"][id$="-trigger-mcps"]')).toHaveLength(0);
      // Asynchronous loading of the management list: wait for "Open" to appear in the plug-in row to avoid cutting off "Loading".
      await browser
        .$(
          `[data-testid="plugin-settings-plugin-row"][data-plugin-id="${PLUGIN_LIFECYCLE_ID}"] [data-testid="plugin-store-open-ui"]`,
        )
        .waitForDisplayed({ timeout: 15000 });
      await step("11-side-pane-manage-open-button");
      await clickPluginControl("plugin-store-manage-back");
      await browser.$('[data-side-pane-tab-id="plugin-market"] button').click();

      // Pause within the project: The market reads and writes the User layer. When the project overlay is disabled, still press User to display "Open"; when it cannot be opened, it will prompt and guide you to the plug-in management, and the project overlay will not be rewritten.
      await openPluginSettings();
      await openManageView();
      await selectMainWorkspaceScope();
      await waitForPluginControl("plugin-settings-plugin-row", { pluginId: PLUGIN_LIFECYCLE_ID });
      await setPluginEnabledThroughUi(PLUGIN_LIFECYCLE_ID, false, "manage");
      const { workspace, homeDir } = getE2EAppDataPaths();
      const other = join(homeDir, "fixtures", "other-project");
      await mkdir(other, { recursive: true });
      expect(
        (await getPluginList(workspace, undefined, "user")).plugins.find(
          (plugin) => plugin.id === PLUGIN_LIFECYCLE_ID,
        )?.enabled,
      ).toBe(true);
      expect(
        (await getPluginList(other)).plugins.find((plugin) => plugin.id === PLUGIN_LIFECYCLE_ID)
          ?.enabled,
      ).toBe(true);
      await browser.$('[data-testid="plugin-store-manage-back"]').scrollIntoView();
      await step("12-project-override");
      await clickPluginControl("plugin-store-manage-back");
      await clickPluginControl("plugin-store-segment-personal");
      await openCardDetail();
      expect(
        (await getPluginList()).plugins.find((plugin) => plugin.id === PLUGIN_LIFECYCLE_ID)
          ?.enabled,
      ).toBe(false);
      await waitForPluginControl("plugin-store-open-ui", { pluginId: PLUGIN_LIFECYCLE_ID });
      await step("13-paused-main-nav-detail");
      await openSidePaneMarket();
      await step("14-side-pane-project-disabled-open-button");
      await clickPluginControl("plugin-store-open-ui", { pluginId: PLUGIN_LIFECYCLE_ID });
      const manageAction = browser.$(
        // zh-CN locale copy: toast and market label matchers accept the localized zh-CN text.
        '//*[@id="pixcode-toast-host"]//button[normalize-space(.)="插件管理" or normalize-space(.)="Manage plugins"]',
      );
      await manageAction.waitForDisplayed({ timeout: 15000 });
      expect(await browser.$("#pixcode-toast-host").getText()).toMatch(
        /当前项目已禁用|disabled in this project/,
      );
      expect(
        (await getPluginList()).plugins.find((plugin) => plugin.id === PLUGIN_LIFECYCLE_ID)
          ?.enabled,
      ).toBe(false);
      expect(
        (await getPluginList(workspace, undefined, "user")).plugins.find(
          (plugin) => plugin.id === PLUGIN_LIFECYCLE_ID,
        )?.enabled,
      ).toBe(true);
      expect(await browser.$$('[data-side-pane-tab-id^="plugin-ui:"]')).toHaveLength(0);
      await step("15-project-disabled-guidance");
      await manageAction.click();
      await waitForPluginControl("plugin-settings-plugin-row", { pluginId: PLUGIN_LIFECYCLE_ID });
      await browser.waitUntil(
        async () =>
          (await browser.$('[data-testid="plugin-settings-scope-trigger"]').getText()).includes(
            "PixCodeProject",
          ),
        {
          timeout: 10000,
          timeoutMsg: "Plugin management opened from the guide did not locate the current project",
        },
      );
      await step("15b-guided-to-project-manage");

      const findLifecycle = (list: Awaited<ReturnType<typeof getPluginList>>) =>
        list.plugins.find((plugin) => plugin.id === PLUGIN_LIFECYCLE_ID);
      // When there is project coverage, the market switch does not change the effective view. You can only press the User view to confirm the completion of writing.
      const setUserEnabledThroughSidePaneMarket = async (enabled: boolean) => {
        await clickPluginControl("plugin-store-manage-back");
        await clickPluginControl("plugin-store-segment-personal");
        await clickPluginControl("plugin-store-enabled-switch", { pluginId: PLUGIN_LIFECYCLE_ID });
        await browser.waitUntil(
          async () =>
            findLifecycle(await getPluginList(workspace, undefined, "user"))?.enabled === enabled,
          { timeout: 30000, timeoutMsg: `Market toggle did not write User as ${enabled}` },
        );
      };
      const visibleOpenUiLabel = () =>
        browser.execute((pluginId) => {
          const button = Array.from(
            document.querySelectorAll<HTMLElement>(
              `[data-testid="plugin-store-open-ui"][data-plugin-id="${pluginId}"]`,
            ),
          ).find((element) => element.checkVisibility());
          return button?.textContent?.trim() ?? "";
        }, PLUGIN_LIFECYCLE_ID);

      // User off × Project off: "Enable" is on the same layer as the switch. Write User first. The panel is still covered by the project, and then prompt and guide.
      await setUserEnabledThroughSidePaneMarket(false);
      expect(await visibleOpenUiLabel()).toMatch(/启用|Enable/);
      await clickPluginControl("plugin-store-open-ui", { pluginId: PLUGIN_LIFECYCLE_ID });
      await manageAction.waitForDisplayed({ timeout: 15000 });
      expect(findLifecycle(await getPluginList(workspace, undefined, "user"))?.enabled).toBe(true);
      expect(findLifecycle(await getPluginList())).toMatchObject({
        enabled: false,
        enabledSource: "workspace",
      });
      expect(await browser.$$('[data-side-pane-tab-id^="plugin-ui:"]')).toHaveLength(0);
      await step("15c-enable-writes-user-then-guides");

      // Return: Press the User button to display "Enabled". The effective status was used to determine whether to write User. When the project is overwritten to enable, writing is skipped.
      // User off × Project on: Clicking must write User, project overlay remains enabled, and the panel opens.
      // Not waiting for the sandbox handshake: the page in step 10 remains in the background. When step 12 is disabled, it is revoked and stops in the error state. Reopening the same panel will not automatically rebuild it.
      // This is an existing issue, see also docs/issues/plugin-ui-page-lifecycle/01-disabled-page-stays-error-after-reenable.md.
      await manageAction.click();
      await waitForPluginControl("plugin-settings-plugin-row", { pluginId: PLUGIN_LIFECYCLE_ID });
      await setPluginEnabledThroughUi(PLUGIN_LIFECYCLE_ID, true, "manage");
      await setUserEnabledThroughSidePaneMarket(false);
      expect(await visibleOpenUiLabel()).toMatch(/启用|Enable/);
      await clickPluginControl("plugin-store-open-ui", { pluginId: PLUGIN_LIFECYCLE_ID });
      await browser.$('[data-side-pane-tab-id^="plugin-ui:"]').waitForDisplayed({ timeout: 30000 });
      expect(findLifecycle(await getPluginList(workspace, undefined, "user"))?.enabled).toBe(true);
      expect(findLifecycle(await getPluginList())).toMatchObject({
        enabled: true,
        enabledSource: "workspace",
      });
      await step("15d-enable-user-with-project-enabled-opens-ui");
      await browser.execute(() => {
        const tab = document.querySelector<HTMLElement>('[data-side-pane-tab-id^="plugin-ui:"]');
        const close = tab?.querySelector<HTMLButtonElement>("button");
        if (!close) throw new Error("UI panel is missing the close button");
        close.click();
      });
      await browser.$('[data-side-pane-tab-id="plugin-market"]').click();
      await browser.waitUntil(async () => /打开|Open/.test(await visibleOpenUiLabel()), {
        timeout: 10000,
        timeoutMsg: "Market button did not change to Open after writing User",
      });
      // Turn off the market label on the right: the session view remains mounted in the main navigation background. If two markets exist at the same time, you can press testid to get the hidden one.
      // The close button of the inactive tag is obscured and clicked through the DOM.
      await browser.execute(() => {
        const close = document.querySelector<HTMLButtonElement>(
          '[data-side-pane-tab-id="plugin-market"] button',
        );
        if (!close) throw new Error("Right-side market tab is missing the close button");
        close.click();
      });
      await browser
        .$('[data-side-pane-tab-id="plugin-market"]')
        .waitForExist({ reverse: true, timeout: 10000 });

      // The row of the management page also enters the details in the entire row, and then resumes inheritance and uninstallation from the details.
      await openPluginSettings();
      await openManageView();
      await selectMainWorkspaceScope();
      expect(await browser.$$('[data-testid="plugin-settings-ui-details"]')).toHaveLength(0);
      await waitForPluginControl("plugin-store-open-ui", { pluginId: PLUGIN_LIFECYCLE_ID });
      // The list will reload after switching scopes, wait until the plug-in line appears before clicking again.
      await waitForPluginControl("plugin-settings-plugin-row", { pluginId: PLUGIN_LIFECYCLE_ID });
      await browser.execute((pluginId) => {
        const row = document.querySelector(
          `[data-testid="plugin-settings-plugin-row"][data-plugin-id="${pluginId}"] [data-testid="plugin-store-card"]`,
        );
        if (!(row instanceof HTMLElement))
          throw new Error("Management page is missing the plugin row");
        row.click();
      }, PLUGIN_LIFECYCLE_ID);
      await waitForPluginControl("plugin-store-detail");
      await clickPluginControl("plugin-store-reset-config");
      await browser.waitUntil(
        async () => {
          const plugin = (await getPluginList()).plugins.find(
            (item) => item.id === PLUGIN_LIFECYCLE_ID,
          );
          return plugin?.enabled === true && plugin.enabledSource === "user";
        },
        { timeout: 30000, timeoutMsg: "Project config did not return to inheriting global" },
      );
      await clickPluginControl("plugin-store-item-menu", { pluginId: PLUGIN_LIFECYCLE_ID });
      await step("16-more-menu");
      await browser.keys(["Escape"]);
      // Uninstall the helper after the menu is closed. Otherwise, clicking the helper will switch the menu that is still closed back to the closed state.
      await browser
        .$('[data-testid="plugin-store-menu-uninstall"]')
        .waitForDisplayed({ reverse: true, timeout: 10000 });
      await uninstallPluginThroughUi(PLUGIN_LIFECYCLE_ID, false);
      await uninstallPluginThroughUi(PLUGIN_LIFECYCLE_ID, true);
    } finally {
      if (recording) {
        const result = await recording.stop({ tailDurationMs: 500 });
        await writeFile(
          join(ARTIFACT_DIR, "plm-ui-001.chapters.json"),
          JSON.stringify(
            { videoPath: result.videoPath, frameCount: result.frameCount, chapters },
            null,
            2,
          ),
        );
      }
    }
  });
});
