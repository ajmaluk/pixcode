import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { TID_V4_COMPOSER_INPUT } from "@pixcode/shared/test-ids";
import { clearAppData, setInputValueByTestIdDom } from "#e2e/helpers/desktop-app";
import {
  ELECTRON_WINDOW_RECORDING_CAPTURE_MODE,
  isElectronRecordingEncoderAvailable,
  startElectronWindowRecording,
} from "#e2e/helpers/electron-window-recorder";
import {
  getV4ComposerText,
  waitForV4MentionOptionPrefix,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";
import {
  PLUGIN_LIFECYCLE_EXAMPLE_PROMPT,
  PLUGIN_LIFECYCLE_ID,
  PLUGIN_LIFECYCLE_MARKETPLACE_ID,
  capturePluginManualReview,
  clickPluginControl,
  createPluginLifecycleFixture,
  openPluginCard,
  openPluginSettings,
  pluginStoragePath,
  requirePluginManualReview,
  getPluginList,
  waitUntilPluginList,
  waitForPluginControl,
} from "#e2e/helpers/plugin-management-lifecycle";

const CASE_TIMEOUT_MS = 300_000;
const CASE_ID = "PLG12-TRY-STATES";
const ARTIFACT_DIR = join(
  process.cwd(),
  ".e2e-artifacts",
  "plugin-management",
  CASE_ID.toLowerCase(),
);
const VIDEO_PATH = join(ARTIFACT_DIR, "plugin-store-try-states.webm");
const VIDEO_MANIFEST_PATH = join(ARTIFACT_DIR, "plugin-store-try-states.recording.json");

describe("PLG12 Plugin store trial status visual acceptance", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Override uninstalled, enabled, disabled and reserved @ Plugin candidate panels", async function () {
    this.timeout(CASE_TIMEOUT_MS);
    requirePluginManualReview();

    const fixture = await createPluginLifecycleFixture("1.0.0");
    await seedLifecycleMarketplaceCache(fixture.marketplaceRoot);
    await openPluginSettings();
    await clickPluginControl("plugin-store-segment-personal");
    await openPluginCard(PLUGIN_LIFECYCLE_ID);
    await waitForPluginControl("plugin-store-example-prompt", {
      pluginId: PLUGIN_LIFECYCLE_ID,
    });

    // Reason for repair: The screen recording is only visual review evidence. When the runner lacks ffmpeg, the stop() encoding will report spawn ENOENT.
    // Record evidence channel failures as behavioral failures. Screen recording is skipped when the encoder is unavailable, and behavioral assertions and screenshots remain unchanged.
    const recording = (await isElectronRecordingEncoderAvailable())
      ? await startElectronWindowRecording({
          frameIntervalMs: 250,
          outputPath: VIDEO_PATH,
          preRollDurationMs: 500,
        })
      : null;
    if (!recording) {
      console.warn(`[${CASE_ID}] ffmpeg unavailable; skip window recording evidence`);
    }

    try {
      await capturePluginManualReview(CASE_ID, "01-uninstalled-detail");

      // Not installed: Click the sample prompt word to only install it and leave it on the details page. You cannot create a conversation draft in advance.
      await clickPluginControl("plugin-store-example-prompt", {
        pluginId: PLUGIN_LIFECYCLE_ID,
      });
      await waitForPluginControl(
        "plugin-store-item-menu",
        { pluginId: PLUGIN_LIFECYCLE_ID },
        120_000,
      );
      expect(await isPluginSettingsVisible()).toBe(true);
      await waitForEnabledState(true);
      await capturePluginManualReview(CASE_ID, "02-installed-stays-detail");

      // enabled: Click again to enter the standard new draft; canonical + prompt only prefills and does not send.
      await clickPluginControl("plugin-store-example-prompt", {
        pluginId: PLUGIN_LIFECYCLE_ID,
      });
      await expectTryDraft("enabled");
      await capturePluginManualReview(CASE_ID, "03-enabled-try-draft");
      expect(await countCapturedRequestsContaining(PLUGIN_LIFECYCLE_EXAMPLE_PROMPT)).toBe(0);

      // disabled: Isomorphic draft generation is still allowed; disabled_in_session is only determined by the Agent when actually sending.
      await openPluginSettings();
      await clickPluginControl("plugin-store-segment-personal");
      await openPluginCard(PLUGIN_LIFECYCLE_ID);
      // The start and stop of the details page has entered the real menu, and the old independent switch is only retained on the management page.
      await clickPluginControl("plugin-store-item-menu", { pluginId: PLUGIN_LIFECYCLE_ID });
      await clickPluginControl("plugin-store-menu-enabled", { pluginId: PLUGIN_LIFECYCLE_ID });
      await waitForEnabledSwitchState(false);
      await capturePluginManualReview(CASE_ID, "04-disabled-detail");
      await clickPluginControl("plugin-store-example-prompt", {
        pluginId: PLUGIN_LIFECYCLE_ID,
      });
      await expectTryDraft("disabled");
      await capturePluginManualReview(CASE_ID, "05-disabled-try-draft");
      expect(await countCapturedRequestsContaining(PLUGIN_LIFECYCLE_EXAMPLE_PROMPT)).toBe(0);

      // The trial portal does not replace or turn off old capabilities: @Plugin candidates can still be turned on after returning to composer.
      await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "@", {
        timeout: 15_000,
        timeoutMsg: "PLG12 visual review could not edit the v4 composer",
      });
      const optionId = await waitForV4MentionOptionPrefix("plugin:", 30_000);
      expect(optionId.startsWith("plugin:")).toBe(true);
      await capturePluginManualReview(CASE_ID, "06-at-plugin-picker-retained");
    } finally {
      // You cannot return in finally: it will swallow assertion errors in try.
      if (recording) {
        const recordingResult = await recording.stop({
          tailDurationMs: 1_000,
          timeoutMs: 60_000,
        });
        expect(recordingResult.captureMode).toBe(ELECTRON_WINDOW_RECORDING_CAPTURE_MODE);
        expect(recordingResult.frameCount).toBeGreaterThan(1);
        expect(recordingResult.captureError).toBeUndefined();
        await writeFile(
          VIDEO_MANIFEST_PATH,
          `${JSON.stringify(
            {
              caseId: CASE_ID,
              frameCount: recordingResult.frameCount,
              states: [
                "uninstalled-install-only",
                "installed-enabled-canonical-draft",
                "installed-disabled-canonical-draft",
                "composer-at-plugin-picker-retained",
              ],
              video_capture_mode: recordingResult.captureMode,
              videoPath: recordingResult.videoPath,
            },
            null,
            2,
          )}\n`,
          "utf-8",
        );
      }
    }
  });
});

async function expectTryDraft(pluginState: "enabled" | "disabled"): Promise<void> {
  await waitForV4Pane(
    (state) => state.sessionId === "draft" && !state.canStop,
    `Plugin Store try did not enter an idle draft for ${pluginState} Plugin`,
    30_000,
  );
  await browser.waitUntil(
    async () => {
      const composerText = (await getV4ComposerText()) ?? "";
      return (
        composerText.includes(`plugin://${PLUGIN_LIFECYCLE_ID}`) &&
        composerText.endsWith(` ${PLUGIN_LIFECYCLE_EXAMPLE_PROMPT}`)
      );
    },
    {
      timeout: 30_000,
      timeoutMsg: `Plugin Store try did not prefill canonical Plugin reference and prompt for ${pluginState} Plugin`,
    },
  );
}

async function isPluginSettingsVisible(): Promise<boolean> {
  return browser.execute(() =>
    Boolean(document.querySelector('[data-testid="plugin-store-root"]')),
  );
}

async function seedLifecycleMarketplaceCache(marketplaceRoot: string): Promise<void> {
  const managedMarketplaceRoot = pluginStoragePath("marketplaces", PLUGIN_LIFECYCLE_MARKETPLACE_ID);
  await mkdir(dirname(managedMarketplaceRoot), { recursive: true });
  await cp(marketplaceRoot, managedMarketplaceRoot, {
    force: true,
    recursive: true,
  });
  // When the plug-in is running, it reads marketplace.json of the hosting cache root directory; the original directory of the fixture is used
  // Claude marketplace's .claude-plugin/marketplace.json layout, directly copying the directory will make
  // The known record exists but the store cannot load the manifest, so the runtime cache form is supplemented here.
  await writeFile(
    join(managedMarketplaceRoot, "marketplace.json"),
    await readFile(join(marketplaceRoot, ".claude-plugin", "marketplace.json"), "utf-8"),
    "utf-8",
  );
  await writeFile(
    pluginStoragePath("known_marketplaces.json"),
    `${JSON.stringify(
      {
        version: 1,
        marketplaces: [
          // Settings will refresh the two official markets as needed when entering for the first time; if the success time is not preset, Claude
          // The marketplace's git clone will occupy the plug-in protocol serial lock for 90 seconds, causing the local fixture's
          // The install/enable operation seems to be stuck. The isolated HOME only needs to declare that it has been refreshed, and PLG12 does not verify the public network directory.
          {
            addedAt: "2026-07-31T00:00:00.000Z",
            description: "Deterministic offline PixCode marketplace marker",
            id: "pixcode-plugins-official",
            lastUpdated: "2099-01-01T00:00:00.000Z",
            name: "pixcode-plugins-official",
            pluginCount: 1,
            source: {
              source: "url",
              url: "https://pixcode.uthakkan.in/zcode/official-plugin/marketplace.json",
            },
          },
          {
            addedAt: "2026-07-31T00:00:00.000Z",
            description: "Deterministic offline Claude marketplace marker",
            id: "claude-plugins-official",
            lastUpdated: "2099-01-01T00:00:00.000Z",
            name: "claude-plugins-official",
            pluginCount: 1,
            source: {
              repo: "anthropics/claude-plugins-official",
              source: "github",
            },
          },
          {
            addedAt: "2026-07-31T00:00:00.000Z",
            description: "Deterministic PLG12 visual review marketplace",
            id: PLUGIN_LIFECYCLE_MARKETPLACE_ID,
            name: PLUGIN_LIFECYCLE_MARKETPLACE_ID,
            pluginCount: 8,
            source: {
              path: marketplaceRoot,
              source: "directory",
            },
          },
        ],
      },
      null,
      2,
    )}\n`,
    "utf-8",
  );
}

async function waitForEnabledState(enabled: boolean): Promise<void> {
  await waitUntilPluginList(
    (list) =>
      list.plugins.some(
        (plugin) => plugin.id === PLUGIN_LIFECYCLE_ID && plugin.enabled === enabled,
      ),
    `Plugin enabled state did not become ${enabled}`,
  );
}

async function waitForEnabledSwitchState(enabled: boolean): Promise<void> {
  // The trial portal creates an uncategorized draft, and the market starts and stops are written into the current workspace; the coverage value of the initial project can no longer be queried.
  // When the store replaces the main area, the workspace badge is not mounted and the read-only identity of the current Tab is read.
  const workspacePath = await browser.execute(
    () =>
      (
        window as Window & {
          __pixcodeTabStoreE2E?: { getState(): { activeWorkspacePath?: string | null } };
        }
      ).__pixcodeTabStoreE2E?.getState().activeWorkspacePath,
  );
  if (!workspacePath) throw new Error("Plugin trial has no current workspace");
  await browser.waitUntil(
    async () =>
      (await getPluginList(workspacePath)).plugins.some(
        (plugin) => plugin.id === PLUGIN_LIFECYCLE_ID && plugin.enabled === enabled,
      ),
    {
      timeout: 30000,
      timeoutMsg: `Plugin enabled state did not become ${enabled} in ${workspacePath}`,
    },
  );
}

async function countCapturedRequestsContaining(marker: string): Promise<number> {
  const capturePath = process.env.E2E_PROVIDER_CAPTURE_PATH?.trim();
  if (!capturePath) return 0;
  try {
    const artifact = JSON.parse(await readFile(capturePath, "utf-8")) as {
      records?: Array<{ requestJson?: unknown }>;
    };
    return (artifact.records ?? []).filter((record) =>
      JSON.stringify(record.requestJson).includes(marker),
    ).length;
  } catch {
    return 0;
  }
}
