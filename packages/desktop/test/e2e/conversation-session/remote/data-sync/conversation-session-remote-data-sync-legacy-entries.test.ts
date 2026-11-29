import {
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  testId,
} from "@pixcode/shared/test-ids";
import { clearAppData, clickTestIdByDom, waitForTestIdByDom } from "#e2e/helpers/desktop-app";
import { openProjectMenuAction } from "#e2e/helpers/project-sidebar";
import {
  connectSSHWorkspace,
  prepareSSHConnectionPage,
  readSSHRuntimeConfig,
} from "#e2e/helpers/ssh-remote-p0";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";

// DSYNC-14: The old synchronization portal uniformly opens the data synchronization pop-up window (docs/remote/data-sync.md "old portal").
// The remote project menu in the sidebar and the synchronization button on the skills/MCP/plug-in settings page all open the same pop-up window, locating the current device and the selected category.
// Header more menu entries are covered by WPL-011 (same remote device push marketplace plug-in).
const CASE_MARKER = "E2E_DSYNC_14_LEGACY_ENTRIES";

type DataSyncCategory = "skills" | "mcp" | "plugins";

interface DialogFacts {
  open: boolean;
  activeTab: string | null;
  device: string;
}

async function readDialogFacts(): Promise<DialogFacts> {
  return await browser.execute(() => {
    const dialog = document.querySelector('[data-testid="remote-sync-dialog"]');
    const active = document.querySelector('[data-testid^="remote-sync-tab-"][aria-current="page"]');
    return {
      open: Boolean(dialog),
      activeTab: active?.getAttribute("data-testid")?.replace("remote-sync-tab-", "") ?? null,
      device:
        document.querySelector('[data-testid="remote-sync-dialog-device"]')?.textContent?.trim() ??
        "",
    };
  });
}

/** Assert that the data synchronization pop-up window is opened, navigate to the selected category and current SSH device, and then close it. */
async function expectDataSyncDialogAndClose(
  entry: string,
  category: DataSyncCategory,
  host: string,
): Promise<void> {
  let facts: DialogFacts = { open: false, activeTab: null, device: "" };
  await browser
    .waitUntil(
      async () => {
        facts = await readDialogFacts();
        return facts.open && facts.activeTab === category && facts.device.includes(host);
      },
      { timeout: 30_000, interval: 300 },
    )
    .catch((error: unknown) => {
      throw new Error(
        `${CASE_MARKER}: ${entry} did not open the ${category} category of the data sync dialog; facts: ${JSON.stringify(facts)}`,
        { cause: error },
      );
    });
  expect(facts.device).toContain("SSH");
  // There is no "Close" button at the bottom of the category page. Use the close button in the upper right corner of the pop-up window.
  await $('[data-testid="remote-sync-dialog"] [data-slot="dialog-close"]').click();
  await browser.waitUntil(async () => !(await readDialogFacts()).open, {
    timeout: 15_000,
    timeoutMsg: `${CASE_MARKER}: ${entry} opened a data sync dialog that did not close`,
  });
}

/** The three partitions of the settings page share the plug-in container and forceMount; only click the currently visible synchronization button. */
async function clickVisibleEnabledTestId(id: string, timeoutMsg: string): Promise<void> {
  await browser.waitUntil(
    () =>
      browser.execute((target) => {
        const button = Array.from(
          document.querySelectorAll<HTMLButtonElement>(`[data-testid="${target}"]`),
        ).find((element) => element.getClientRects().length > 0);
        if (!button || button.disabled) return false;
        button.click();
        return true;
      }, id),
    { timeout: 60_000, interval: 500, timeoutMsg: `${CASE_MARKER}: ${timeoutMsg}` },
  );
}

describe(`${CASE_MARKER}: legacy sync entries open the data sync dialog`, () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("DSYNC-14-01 The sidebar project menu, skills/MCP/plug-in settings page entrance all open the data synchronization pop-up window and locate the device and category", async function () {
    this.timeout(20 * 60_000);
    const config = readSSHRuntimeConfig(CASE_MARKER);
    const workspacePath = config.workspacePaths[0];

    await prepareSSHConnectionPage(CASE_MARKER);
    await prepareV4ConversationE2E({ skipProvider: true });

    // The directory step of the connection wizard (the page where "One-click synchronization" is located) only appears after the non-device management connection is completed; existing projects, settings, and input box entries
    // The connection is completed through device management or project editor, and E2E cannot be reached through the normal process. The original UI single test has been retired.
    // The Connect Wizard Directory step is still a coverage gap and does not count towards this use case.
    await connectSSHWorkspace({ caseMarker: CASE_MARKER, config, workspacePath });

    // ① Sidebar remote project menu → Sync plug-in.
    await openProjectMenuAction(workspacePath, "sync-plugins-0");
    await expectDataSyncDialogAndClose("sidebar project menu", "plugins", config.host);

    // ② Settings page: The synchronization buttons in the three partitions of skills, MCP, and plug-ins are located in the corresponding categories.
    await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, { timeout: 30_000 });
    await waitForTestIdByDom(TID_SETTINGS_PAGE, { timeout: 30_000 });
    for (const [section, category] of [
      ["skill", "skills"],
      ["mcp", "mcp"],
      ["plugin", "plugins"],
    ] as const) {
      await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, section), {
        timeout: 30_000,
        timeoutMsg: `${CASE_MARKER}: Settings page has no ${section} section`,
      });
      await clickVisibleEnabledTestId(
        `data-sync-entry-${category}`,
        `${section} settings page has no enabled sync button`,
      );
      await expectDataSyncDialogAndClose(
        `${section} settings-page sync button`,
        category,
        config.host,
      );
    }
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, { timeout: 15_000 });
  });
});
