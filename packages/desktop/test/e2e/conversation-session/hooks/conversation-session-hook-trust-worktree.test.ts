// Workspace Hook Trust: The audit entrance for managed worktree tasks (HK20, ZP-20261110-06) is officially E2E.
// Specifications: docs/git/worktree.md §7.3, WT-41; docs/specs/workspace-hook-trust.md D23.
//
// After the source warehouse trusts the uncommitted v2 entry script, worktree checks out the submitted v1, and this Hook is pending review in the worktree task.
// Before the repair, the settings page opened by "Go to Review" was found according to the source warehouse directory. The row showed that it was trusted and there was no "Trust" button;
// After the repair, according to the task cwd, it was found that the top of the list stated "and its worktree". After trusting the task, the pending review prompt disappeared.
// The fixture is installed by wdio.conf.ts before the agent is cold started (hook-trust-worktree-fixture).
// The worktree task only appears on the local machine. The mobile phone remote control does not read the worktree metadata. This use case only covers the desktop.
import { readFile, readdir, stat } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import {
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_V4_WORKSPACE_HOOK_PENDING_REVIEW,
  TID_V4_WORKSPACE_HOOK_PENDING_TRIGGER,
  TID_WORKTREE_TOGGLE,
  testId,
} from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  clickTestIdByDom,
  waitForWorkspaceApp,
} from "#e2e/helpers/desktop-app";
import { readHookTrustStore, waitForHookTrustStoreRecords } from "#e2e/helpers/hook-trust-fixture";
import { HOOK_TRUST_WORKTREE_ENTRY_LABEL } from "#e2e/helpers/hook-trust-worktree-fixture";
import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import { sel } from "#e2e/helpers/selectors";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";

const TEST_TIMEOUT_MS = 180_000;
// E2E's PIXCODE_DATA_BASE_DIR is the parent directory of DEFAULT_WORKSPACE; the managed root directory is derived from the same rules as Host.
const MANAGED_ROOT = join(dirname(DEFAULT_WORKSPACE), ".pixcode", "worktrees");
const HOOKS_SECTION_SELECTOR = '[data-testid="hooks-settings-section"]';
// The "New" button is rendered by SettingsResourceHeaderActions, positioned according to the data attribute, and does not depend on locale.
const NEW_HOOK_BUTTON_SELECTOR = '[data-settings-create-action="settings.hooks.add"]';
const CONFIG_RELATIVE_PATH = join(".pixcode", "config.json");
const WORKTREE_NOTICE_SELECTOR = '[data-testid="workspace-hook-worktree-notice"]';
const HOOK_ROW_SELECTOR = `//div[@data-testid="configured-hook-row"][contains(., "${HOOK_TRUST_WORKTREE_ENTRY_LABEL}")]`;
// The trust button is positioned through the ShieldCheck icon (lucide class) and does not rely on locale copywriting.
const TRUST_BUTTON_IN_ROW = './/button[.//*[contains(@class, "lucide-shield-check")]]';
const WORKTREE_NOTICE_TEXT: Record<string, string> = {
  // The Chinese branch below matches the zh-CN locale resource.
  "zh-CN": "及其 worktree",
  "en-US": "and its worktrees",
};

async function listManagedWorktrees(): Promise<string[]> {
  const buckets = await readdir(MANAGED_ROOT, { withFileTypes: true }).catch(() => []);
  return buckets
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(MANAGED_ROOT, entry.name, basename(DEFAULT_WORKSPACE)));
}

/** Wait for `git worktree add` to complete: the `.git` file in the worktree directory will not appear until the checkout is completed. */
async function waitForManagedWorktree(): Promise<string> {
  let created: string | undefined;
  await browser.waitUntil(
    async () => {
      for (const path of await listManagedWorktrees()) {
        if ((await stat(join(path, ".git")).catch(() => null))?.isFile()) {
          created = path;
          return true;
        }
      }
      return false;
    },
    {
      timeout: 60_000,
      interval: 250,
      timeoutMsg: "No new worktree appeared under the managed root",
    },
  );
  return created!;
}

async function sendAndWaitIdle(prompt: string): Promise<void> {
  await sendV4Prompt(prompt);
  await waitForV4Pane(
    (snapshot) =>
      snapshot.sessionId !== null && snapshot.sessionId !== "draft" && !snapshot.canStop,
    `${prompt} did not return to idle`,
    90_000,
  );
}

/** Click "Go to Review" from the composer Hook icon floating layer to enter Settings → Hooks. */
async function reviewFromPendingIndicator(): Promise<void> {
  await $(sel(TID_V4_WORKSPACE_HOOK_PENDING_TRIGGER)).waitForDisplayed({
    timeout: 30_000,
    timeoutMsg: "Task did not show the pending-review Hook icon",
  });
  await $(sel(TID_V4_WORKSPACE_HOOK_PENDING_TRIGGER)).click();
  await clickTestIdByDom(TID_V4_WORKSPACE_HOOK_PENDING_REVIEW, { timeout: 15_000 });
  await $(sel(TID_SETTINGS_PAGE)).waitForDisplayed({ timeout: 15_000 });
  // The navigation intention of "Go to Review" has opened the hook partition; clicking the sidebar again is a normal entrance and will discard the worktree context (SG-01).
  await $(HOOKS_SECTION_SELECTOR).waitForDisplayed({ timeout: 15_000 });
}

const SCOPE_TRIGGER_SELECTOR = '[data-plugin-scope-trigger="true"]';
const USER_SCOPE_OPTION_SELECTOR = '[role="menuitemradio"]:has(.lucide-circle-user-round)';

/**
 * CR second round: Manually switch to "User" in the review mode, and the project cannot be pulled back by the review binding of the same "Go to Review".
 * Radix DropdownMenu only responds to pointerdown, element.click() cannot open the menu.
 */
async function switchScopeToUserAndAssertStays(): Promise<void> {
  const projectKey = await $(SCOPE_TRIGGER_SELECTOR).getAttribute("data-plugin-scope-key");
  await browser.execute((selector) => {
    const init = { bubbles: true, cancelable: true, button: 0, pointerType: "mouse" } as const;
    const trigger = document.querySelector<HTMLElement>(selector)!;
    trigger.dispatchEvent(new PointerEvent("pointerdown", init));
    trigger.dispatchEvent(new PointerEvent("pointerup", init));
  }, SCOPE_TRIGGER_SELECTOR);
  await $(USER_SCOPE_OPTION_SELECTOR).waitForDisplayed({ timeout: 15_000 });
  await $(USER_SCOPE_OPTION_SELECTOR).click();
  await browser.waitUntil(
    async () =>
      (await $(SCOPE_TRIGGER_SELECTOR).getAttribute("data-plugin-scope-key")) !== projectKey,
    { timeout: 15_000, timeoutMsg: 'Scope menu did not switch to "User"' },
  );
  const userKey = await $(SCOPE_TRIGGER_SELECTOR).getAttribute("data-plugin-scope-key");
  // The pullback occurs on the next frame after the effect reruns; keep observing for a while to confirm that the range has not been changed back.
  const pulledBack = await browser
    .waitUntil(
      async () =>
        (await $(SCOPE_TRIGGER_SELECTOR).getAttribute("data-plugin-scope-key")) !== userKey,
      { timeout: 3_000, interval: 100 },
    )
    .then(
      () => true,
      () => false,
    );
  expect(pulledBack).toBe(false);
  expect(await $(WORKTREE_NOTICE_SELECTOR).isExisting()).toBe(false);
}

async function trustHookRow(): Promise<void> {
  const row = $(HOOK_ROW_SELECTOR);
  await row.waitForDisplayed({
    timeout: 15_000,
    timeoutMsg: "Settings page did not list the worktree Hook",
  });
  const trustButton = await row.$(TRUST_BUTTON_IN_ROW);
  await trustButton.waitForDisplayed({
    timeout: 15_000,
    timeoutMsg: 'Pending-review Hook row has no "Trust" button',
  });
  await trustButton.click();
  await trustButton.waitForExist({ reverse: true, timeout: 15_000 });
}

async function closeSettings(): Promise<void> {
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, { timeout: 15_000 });
  await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30_000);
}

/** Description is visible and does not overflow under 1200/390 viewport × PixCode light and dark theme × Chinese and English; restored after ending. */
async function verifyWorktreeNoticeLayouts(): Promise<void> {
  const original = await browser.execute(() => {
    const actions = (
      window as typeof window & { __testActions: { getTheme(): string; getLocale(): string } }
    ).__testActions;
    return { theme: actions.getTheme(), locale: actions.getLocale() };
  });
  const apply = (value: { theme: string; locale: string }) =>
    browser.execute(({ theme, locale }) => {
      const actions = (
        window as typeof window & {
          __testActions: { setTheme(value: string): void; setLocale(value: string): void };
        }
      ).__testActions;
      actions.setTheme(theme);
      actions.setLocale(locale);
    }, value);
  try {
    for (const width of [1200, 390]) {
      await browser.electron.execute(async (electron, width) => {
        const target = electron.BrowserWindow.getAllWindows().find(
          (w) => w.isVisible() && !w.isDestroyed(),
        )!;
        if (!target.webContents.debugger.isAttached()) target.webContents.debugger.attach("1.3");
        await target.webContents.debugger.sendCommand("Emulation.setDeviceMetricsOverride", {
          width,
          height: 844,
          deviceScaleFactor: 1,
          mobile: false,
        });
      }, width);
      for (const theme of ["pixcode-light", "pixcode-dark"]) {
        for (const locale of ["zh-CN", "en-US"]) {
          await apply({ theme, locale });
          const notice = $(WORKTREE_NOTICE_SELECTOR);
          await notice.scrollIntoView({ block: "center" });
          await expect(notice).toHaveText(expect.stringContaining(WORKTREE_NOTICE_TEXT[locale]!));
          const fits = await browser.execute((selector: string) => {
            const rect = document.querySelector(selector)!.getBoundingClientRect();
            return rect.left >= 0 && rect.right <= innerWidth;
          }, WORKTREE_NOTICE_SELECTOR);
          expect(fits).toBe(true);
          await browser.saveScreenshot(
            `.e2e-artifacts/hook-trust-worktree-notice-${width}-${theme}-${locale}.png`,
          );
        }
      }
    }
  } finally {
    await browser.electron.execute(async (electron) => {
      const target = electron.BrowserWindow.getAllWindows().find(
        (w) => w.isVisible() && !w.isDestroyed(),
      )!;
      await target.webContents.debugger.sendCommand("Emulation.clearDeviceMetricsOverride");
    });
    await apply(original);
  }
}

describe("Workspace Hook Trust: Managed worktree audit entrance (HK20)", () => {
  before(async function () {
    this.timeout(120_000);
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30_000);
    await prepareV4ConversationE2E();
  });

  // Do not delete the worktree separately: the application on Windows still occupies the session cwd, and the deletion reports EBUSY; the managed root directory is in
  // .e2e-home, the next round of resetE2EHome will rebuild the entire system.
  after(async () => {
    await clearAppData();
  });

  it("HK20-a: The source warehouse task trusts the uncommitted v2 entry script, and the settings page does not display the worktree description.", async function () {
    this.timeout(TEST_TIMEOUT_MS);
    await startDraftFromProject(DEFAULT_WORKSPACE);
    await sendAndWaitIdle("E2E_HOOK_TRUST_WORKTREE source: reply with ok");
    await reviewFromPendingIndicator();
    expect(await $(WORKTREE_NOTICE_SELECTOR).isExisting()).toBe(false);
    await trustHookRow();
    await waitForHookTrustStoreRecords(
      (records) => records.length === 1,
      "Source-repository trust did not persist a record",
    );
    await closeSettings();
  });

  it('HK20-b: On the worktree task, click "Go to Review". On the settings page, click worktree to find v1 to be reviewed. The prompt disappears after trusting it.', async function () {
    this.timeout(TEST_TIMEOUT_MS);
    await startDraftFromProject(DEFAULT_WORKSPACE);
    const toggle = $(`[data-testid="${TID_WORKTREE_TOGGLE}"]`);
    await toggle.waitForDisplayed({
      timeout: 30_000,
      timeoutMsg: "worktree checkbox did not appear",
    });
    await browser.waitUntil(async () => (await toggle.getAttribute("disabled")) === null, {
      timeout: 30_000,
      timeoutMsg: "worktree checkbox stayed disabled",
    });
    await toggle.click();
    await browser.waitUntil(async () => (await toggle.getAttribute("data-state")) === "checked", {
      timeout: 10_000,
      timeoutMsg: "worktree checkbox was not checked",
    });
    await sendAndWaitIdle("E2E_HOOK_TRUST_WORKTREE worktree: reply with ok");
    const worktree = await waitForManagedWorktree();
    // CR-01: Audit mode only allows trust, and neither checkout's configuration files can be overwritten.
    const readConfigs = () =>
      Promise.all(
        [DEFAULT_WORKSPACE, worktree].map((root) =>
          readFile(join(root, CONFIG_RELATIVE_PATH), "utf8"),
        ),
      );
    const configsBefore = await readConfigs();

    // Before repair: Set the page to read v2 of the source repository (trusted). There is no "Trust" button in this line.
    await reviewFromPendingIndicator();
    const notice = $(WORKTREE_NOTICE_SELECTOR);
    await notice.waitForDisplayed({
      timeout: 15_000,
      timeoutMsg: "Settings page did not show the worktree notice",
    });
    expect(await notice.getText()).toContain(DEFAULT_WORKSPACE);
    // The appearance of the trust line indicates that the audit binding for this "go to audit" has been established, and the manual switch will not be pulled back after verification.
    await $(HOOK_ROW_SELECTOR).$(TRUST_BUTTON_IN_ROW).waitForDisplayed({ timeout: 15_000 });
    await switchScopeToUserAndAssertStays();
    await closeSettings();
    await reviewFromPendingIndicator();
    await $(WORKTREE_NOTICE_SELECTOR).waitForDisplayed({ timeout: 15_000 });
    await verifyWorktreeNoticeLayouts();
    expect(await $(NEW_HOOK_BUTTON_SELECTOR).isExisting()).toBe(false);
    await trustHookRow();

    // The new record shares the same Trust identity (D23) as the source repository record, and digest is v1 in the worktree.
    const records = await waitForHookTrustStoreRecords(
      (items) => items.length === 2,
      "Worktree trust did not persist a second record",
    );
    expect(new Set(records.map((record) => record.workspaceIdentity)).size).toBe(1);
    expect(new Set(records.map((record) => record.hookDeclarationDigest)).size).toBe(2);

    expect(await readConfigs()).toEqual(configsBefore);

    // SG-01: Switching the sidebar to other partitions and then returning to the "hook" is a normal entrance and no longer has a worktree audit context.
    await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "general"), { timeout: 15_000 });
    await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "hooks"), { timeout: 15_000 });
    await $(HOOKS_SECTION_SELECTOR).waitForDisplayed({ timeout: 15_000 });
    await $(NEW_HOOK_BUTTON_SELECTOR).waitForExist({
      timeout: 15_000,
      timeoutMsg: "Entering hooks from the normal entry is still in worktree review mode",
    });

    await closeSettings();
    await $(sel(TID_V4_WORKSPACE_HOOK_PENDING_TRIGGER)).waitForExist({
      reverse: true,
      timeout: 30_000,
      timeoutMsg: "The pending-review notice on the worktree task did not disappear after trusting",
    });
    expect(await readHookTrustStore()).toHaveLength(2);
  });
});
