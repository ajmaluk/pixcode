import { openWorkspaceDraftFromSidebar } from "#e2e/helpers/workspace-agent-warmup";
import { chromium, type Browser, type Page } from "playwright-core";
import { join } from "node:path";
import { openMobilePairingPage, seedMobileFixtureLogin } from "#e2e/helpers/mobile-pairing";
import { obtainUnreadPairingUrl, showMobileTaskHome } from "#e2e/helpers/web-remote-unread";
/**
 * Official E2E - Workspace Hook Trust soft access control and item-by-item persistent trust (HK05–HK07, HK18–HK19).
 * Passed manual review and promoted from manual-review/pending by e2e:promote,
 * With the default spec discovery, enter the regular return access control; the fixture goes to case-local provider replay.
 *
 * Evidence stratification:
 * - UI/interaction: composer Hook icon floating layer, "Trust" button in the Settings hook row, lock Switch
 * - Runtime: `.hook-trust-e2e/executions.jsonl` execution evidence (zero execution without trust, no rerun,
 *   Natural event execution after trust)
 * - Persistence: `<E2E_HOME>/.pixcode/security/workspace-hook-trust-v1.json` Accurate placement
 *
 * The fixture is placed by wdio.conf.ts in the beforeSession stage (within resetE2EHome).
 * Workspace hooks are loaded when the first agent process is cold started; there is no repeated installation within the spec.
 */
import {
  TID_CHAT_MODE_SELECT_TRIGGER,
  TID_V4_WORKSPACE_HOOK_PENDING_TRIGGER,
  TID_V4_WORKSPACE_HOOK_PENDING_UNREAD,
  TID_SETTINGS_BACK_BUTTON,
  TID_SETTINGS_PAGE,
  TID_SETTINGS_SECTION_NAV,
  TID_TASK_SETTINGS_BUTTON,
  TID_TASK_ITEM,
  TID_V4_WORKSPACE_HOOK_PENDING_POPOVER,
  TID_V4_WORKSPACE_HOOK_PENDING_DISMISS,
  TID_V4_WORKSPACE_HOOK_PENDING_REVIEW,
  testId,
} from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  clickTestIdByDom,
  waitForWorkspaceApp,
} from "#e2e/helpers/desktop-app";
import { sel } from "#e2e/helpers/selectors";
import {
  E2E_HOOK_TRUST_LABELS,
  E2E_HOOK_TRUST_SCRIPT_MISSING_LABEL,
  readHookTrustExecutions,
  readHookTrustStore,
  waitForHookTrustExecution,
  waitForHookTrustStoreRecords,
} from "#e2e/helpers/hook-trust-fixture";
import {
  getV4ConversationState,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";

const HOOKS_SECTION_SELECTOR = '[data-testid="hooks-settings-section"]';
const HOOK_ROW_SELECTOR = '//div[@data-testid="configured-hook-row"]';
// The trust button is positioned through the ShieldCheck icon (lucide class) and does not rely on locale copywriting.
const TRUST_BUTTON_IN_ROW = './/button[.//*[contains(@class, "lucide-shield-check")]]';

describe("Workspace Hook Trust (HK05–HK07, HK18–HK19)", () => {
  before(async function () {
    this.timeout(120000);
    await prepareV4ConversationE2E();
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("HK05: The untrusted Hook is skipped by the soft access control. The icon floating layer guides you into the settings. The industry only provides trust and lock switches.", async function () {
    this.timeout(180000);

    expect(await $(sel(TID_V4_WORKSPACE_HOOK_PENDING_TRIGGER)).isExisting()).toBe(false);
    await sendV4Prompt("E2E_HOOK_TRUST: reply with ok");
    await waitForIdle("Soft-gated turn did not return to idle");

    // Soft access does not block conversations, and untrusted Hooks have zero execution.
    const trigger = $(sel(TID_V4_WORKSPACE_HOOK_PENDING_TRIGGER));
    await trigger.waitForDisplayed({ timeout: 30000 });
    expect(await $(sel(TID_V4_WORKSPACE_HOOK_PENDING_UNREAD)).isDisplayed()).toBe(true);
    expect(await $(sel(TID_V4_WORKSPACE_HOOK_PENDING_POPOVER)).isExisting()).toBe(false);
    expect(await $('[data-testid="v4-workspace-hook-pending-banner"]').isExisting()).toBe(false);
    const adjacent = await browser.execute(
      (modeId, hookId) => {
        const mode = document.querySelector(`[data-testid="${modeId}"]`)!;
        const hook = document.querySelector(`[data-testid="${hookId}"]`)!;
        const a = mode.getBoundingClientRect();
        const b = hook.getBoundingClientRect();
        return b.left >= a.right && b.left - a.right <= 12 && Math.abs(a.top - b.top) <= 2;
      },
      TID_CHAT_MODE_SELECT_TRIGGER,
      TID_V4_WORKSPACE_HOOK_PENDING_TRIGGER,
    );
    expect(adjacent).toBe(true);
    await trigger.click();
    await $(sel(TID_V4_WORKSPACE_HOOK_PENDING_POPOVER)).waitForDisplayed();
    expect(await $(sel(TID_V4_WORKSPACE_HOOK_PENDING_UNREAD)).isExisting()).toBe(false);
    await browser.keys("Escape");
    await $(sel(TID_V4_WORKSPACE_HOOK_PENDING_POPOVER)).waitForDisplayed({ reverse: true });
    expect(await trigger.isFocused()).toBe(true);
    await browser.keys("Enter");
    await $(sel(TID_V4_WORKSPACE_HOOK_PENDING_POPOVER)).waitForDisplayed();
    expect(await readHookTrustExecutions()).toHaveLength(0);

    // Go to Settings → Hooks from the composer Hook icon overlay.
    await clickTestIdByDom(TID_V4_WORKSPACE_HOOK_PENDING_REVIEW, {
      timeout: 15000,
    });
    await $(sel(TID_SETTINGS_PAGE)).waitForDisplayed({ timeout: 15000 });
    await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "hooks"), {
      timeout: 15000,
    });
    await $(HOOKS_SECTION_SELECTOR).waitForDisplayed({ timeout: 15000 });

    // The three auditable workspace hook statements are all untrusted: only the "Trust" button + the locked switch,
    // There are no other audit actions (Allow once / Trust all / Keep blocked are not present).
    // The fourth line is the missing statement of the entry script of HK18, which is a separate assertion.
    await waitForHookTrustRowCount(4);
    for (const label of Object.values(E2E_HOOK_TRUST_LABELS)) {
      await assertUntrustedHookRow(label);
    }

    // Ignoring icons is renderer native behavior and does not result in Trust mutations.
    await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
      timeout: 15000,
    });
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
    expect(await $(sel(TID_V4_WORKSPACE_HOOK_PENDING_UNREAD)).isExisting()).toBe(false);
    await $(sel(TID_V4_WORKSPACE_HOOK_PENDING_TRIGGER)).click();
    await clickTestIdByDom(TID_V4_WORKSPACE_HOOK_PENDING_DISMISS, {
      timeout: 15000,
    });
    await $(sel(TID_V4_WORKSPACE_HOOK_PENDING_POPOVER)).waitForDisplayed({
      timeout: 15000,
      reverse: true,
    });
    expect(await $(sel(TID_V4_WORKSPACE_HOOK_PENDING_TRIGGER)).isExisting()).toBe(false);
    expect(await readHookTrustStore()).toBeNull();
  });

  it("HK06: The bank trusts a single statement and only places accurate and lasting orders for that statement. The rest of the bank remains auditable.", async function () {
    this.timeout(180000);

    await openHooksSettings();

    const trustButton = await findTrustButton(E2E_HOOK_TRUST_LABELS.sessionStartA);
    await trustButton.waitForDisplayed({ timeout: 15000 });
    await trustButton.click();

    const records = await waitForHookTrustStoreRecords(
      (items) => items.length === 1,
      "Trusting session-start-a did not persist exactly one store record",
    );
    expect(records[0]!.decision).toBe("trusted");
    expect(records[0]!.eventAtGrant).toBe("SessionStart");

    // The button for the trusted row disappears; the remaining two still show "Trust".
    await assertNoTrustButton(E2E_HOOK_TRUST_LABELS.sessionStartA);
    for (const label of [E2E_HOOK_TRUST_LABELS.sessionStartB, E2E_HOOK_TRUST_LABELS.promptSubmit]) {
      await (await findTrustButton(label)).waitForDisplayed({ timeout: 15000 });
    }

    await closeHooksSettings();
  });

  it("HK07: Trust does not re-run the skipped SessionStart, and only acts on future natural events.", async function () {
    this.timeout(240000);

    // The first paragraph (same as task): Trust UserPromptSubmit and then send a prompt.
    // Appear prompt-submit Record = Trust only applies to future natural events;
    // There is no SessionStart record in the whole process = the trusted session-start-a will not be rerun.
    await openHooksSettings();
    await clickTrustButton(E2E_HOOK_TRUST_LABELS.promptSubmit);
    await waitForHookTrustStoreRecords(
      (items) => items.length === 2,
      "Trusting prompt-submit did not persist a second store record",
    );
    await closeHooksSettings();

    await sendV4Prompt("E2E_HOOK_TRUST second prompt: reply with ok");
    await waitForHookTrustExecution(
      E2E_HOOK_TRUST_LABELS.promptSubmit,
      "Trusted UserPromptSubmit hook did not run on next natural prompt",
    );
    await waitForIdle("Second turn did not return to idle");

    const inTaskExecutions = await readHookTrustExecutions();
    expect(inTaskExecutions.filter((item) => item.event === "SessionStart")).toHaveLength(0);
    expect(inTaskExecutions.some((item) => item.label === E2E_HOOK_TRUST_LABELS.promptSubmit)).toBe(
      true,
    );

    // The second paragraph (new task): catalog HK07 literal semantics - the natural SessionStart of the new task
    // Press Trust to execute. This path is different from UserPromptSubmit: overwriting new session on cold start
    // The full link of configuration discovery, trust store reading and admission evaluation is not omitted as "semantic equivalence".
    // Global New will assign a virtual directory; Hooks, Skills, and Session Candidates must continue to use the fixture's owning project.
    await openWorkspaceDraftFromSidebar(DEFAULT_WORKSPACE);
    await sendV4Prompt("E2E_HOOK_TRUST new task: reply with ok");
    await waitForHookTrustExecution(
      E2E_HOOK_TRUST_LABELS.sessionStartA,
      "Trusted SessionStart hook did not run on the next natural session start",
    );
    await waitForIdle("New-task turn did not return to idle");

    await $(sel(TID_V4_WORKSPACE_HOOK_PENDING_UNREAD)).waitForDisplayed();
    const executions = await readHookTrustExecutions();
    // The trusted a is naturally executed in the new task SessionStart and only executed once;
    // Untrusted b is still skipped by soft gate.
    expect(
      executions.filter((item) => item.label === E2E_HOOK_TRUST_LABELS.sessionStartA),
    ).toHaveLength(1);
    expect(executions.some((item) => item.label === E2E_HOOK_TRUST_LABELS.sessionStartB)).toBe(
      false,
    );
    // Responsive acceptance is placed after the project navigation to prevent the narrow viewport from affecting subsequent sidebar operations.
    await $(sel(TID_V4_WORKSPACE_HOOK_PENDING_TRIGGER)).click();
    await verifyHookReminderLayouts();
    await browser.keys("Escape");
    await $(sel(TID_V4_WORKSPACE_HOOK_PENDING_POPOVER)).waitForDisplayed({ reverse: true });
  });

  // Last but not least: Narrow viewport acceptance will change the sidebar state and affect the project navigation of HK07.
  it("HK18: The declaration that the entry script does not exist does not provide trust, the switch is locked, and the reason is visible under each viewport and theme.", async function () {
    this.timeout(180000);

    // The settings page of a new task defaults to the user scope; the same as HK05, the workspace scope is entered through the Hook icon floating layer.
    await $(sel(TID_V4_WORKSPACE_HOOK_PENDING_TRIGGER)).click();
    await clickTestIdByDom(TID_V4_WORKSPACE_HOOK_PENDING_REVIEW, { timeout: 15000 });
    await $(sel(TID_SETTINGS_PAGE)).waitForDisplayed({ timeout: 15000 });
    await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "hooks"), { timeout: 15000 });
    await $(HOOKS_SECTION_SELECTOR).waitForDisplayed({ timeout: 15000 });
    const row = await $(hookRowSelector(E2E_HOOK_TRUST_SCRIPT_MISSING_LABEL));
    await row.waitForDisplayed({ timeout: 15000 });
    // There's nothing to review: just a locked-off Switch, no "Trust" button.
    expect(await row.$$("button")).toHaveLength(1);
    expect(await (await row.$(TRUST_BUTTON_IN_ROW)).isExisting()).toBe(false);
    const switchControl = await row.$('button[role="switch"]');
    expect(await switchControl.getAttribute("aria-checked")).toBe("false");
    expect(await switchControl.getAttribute("disabled")).not.toBeNull();
    await verifyScriptUnavailableRowLayouts();
    await closeHooksSettings();
    expect(
      (await readHookTrustExecutions()).some(
        (item) => item.label === E2E_HOOK_TRUST_SCRIPT_MISSING_LABEL,
      ),
    ).toBe(false);
    // HK06/HK07 Other lines are already trusted; Stop statements with missing entries must not appear in the store.
    expect((await readHookTrustStore())?.some((record) => record.eventAtGrant === "Stop")).toBe(
      false,
    );
  });

  // The mobile web remote control and the desktop share the same Host setting data: the missing lines of the entry script also only display the reason, the switch is locked, and there is no trust button.
  it("HK19: The mobile web remote control setting page displays the reason for the missing hook of the entry script, lock switch, and no trust button", async function () {
    this.timeout(180000);
    const artifactDir = process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts";
    const { taskId } = await getV4ConversationState();
    expect(taskId).toBeTruthy();
    // The narrow viewport acceptance of the pre-order use case will cause the sidebar to collapse; the pairing entrance is at the bottom of the sidebar and expanded first.
    if (await sidebarCollapsed()) {
      await browser.execute(() => {
        document
          .querySelector<HTMLButtonElement>(
            // The Chinese selector label below matches the zh-CN locale resource.
            'button[aria-label="切换侧边栏"], button[aria-label="Toggle sidebar"]',
          )
          ?.click();
      });
      await browser.waitUntil(async () => !(await sidebarCollapsed()), {
        timeout: 15000,
        timeoutMsg: "HK19 could not expand the sidebar before pairing",
      });
    }
    // The remote control fixture (web-remote-control-auth-gate-fixture registration spec) provides local relay and test login status.
    // Otherwise, the remote control pop-up window on the desktop will stop at the login access control and the pairing link will not be available.
    const endpoint = process.env.PIXCODE_WEB_REMOTE_CONTROL_URL;
    if (!endpoint) throw new Error("HK19 requires the web remote control fixture");
    const pairingUrl = await obtainUnreadPairingUrl(new URL(endpoint).origin);
    const executablePath =
      process.env.PIXCODE_E2E_MOBILE_BROWSER_EXECUTABLE || process.env.R3_MOBILE_CHROME;
    let chrome: Browser | undefined;
    let page: Page | undefined;
    try {
      chrome = await chromium.launch({
        ...(executablePath ? { executablePath } : { channel: "chrome" }),
        headless: true,
      });
      const context = await chrome.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        locale: "zh-CN",
      });
      await seedMobileFixtureLogin(context);
      page = await context.newPage();
      await openMobilePairingPage(page, pairingUrl, {
        artifactDir,
        caseMarker: "HK19",
        phase: "mobile",
        readySelector: '[data-testid="sidebar"], [data-mobile-page="chat"]',
      });
      await showMobileTaskHome(page);
      await page.getByTestId(testId(TID_TASK_ITEM, taskId!)).click();
      await page.getByTestId(TID_V4_WORKSPACE_HOOK_PENDING_TRIGGER).click();
      await page.getByTestId(TID_V4_WORKSPACE_HOOK_PENDING_REVIEW).click();
      await page.getByTestId(TID_SETTINGS_PAGE).waitFor({ state: "visible" });
      const hooksNav = page.getByTestId(testId(TID_SETTINGS_SECTION_NAV, "hooks"));
      if (await hooksNav.isVisible()) await hooksNav.click();
      const row = page
        .locator('[data-testid="configured-hook-row"]')
        .filter({ hasText: E2E_HOOK_TRUST_SCRIPT_MISSING_LABEL });
      await row.waitFor({ state: "visible" });
      await row.scrollIntoViewIfNeeded();
      expect(await row.innerText()).toContain(SCRIPT_UNAVAILABLE_TEXT["zh-CN"]!);
      expect(await row.locator("button").count()).toBe(1);
      expect(await row.locator(".lucide-shield-check").count()).toBe(0);
      const switchControl = row.locator('button[role="switch"]');
      expect(await switchControl.getAttribute("aria-checked")).toBe("false");
      expect(await switchControl.isDisabled()).toBe(true);
      const box = await row.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(390);
      for (const theme of ["pixcode-light", "pixcode-dark"]) {
        await page.evaluate((value) => {
          (
            window as typeof window & { __testActions: { setTheme(value: string): void } }
          ).__testActions.setTheme(value);
        }, theme);
        await page.screenshot({
          path: join(artifactDir, `hook-script-unavailable-mobile-${theme}.png`),
        });
      }
    } catch (error) {
      if (page && !page.isClosed()) {
        await page.screenshot({ path: join(artifactDir, "HK19-mobile-failure.png") });
      }
      throw error;
    } finally {
      await chrome?.close();
    }
  });
});

async function sidebarCollapsed(): Promise<boolean> {
  return browser.execute(
    () =>
      (document.querySelector('[data-testid="sidebar"]')?.getBoundingClientRect().width ?? 0) < 100,
  );
}

const SCRIPT_UNAVAILABLE_TEXT: Record<string, string> = {
  // The Chinese branch below matches the zh-CN locale resource.
  "zh-CN": "入口脚本不存在或无法读取",
  "en-US": "Script missing or unreadable",
};

/** HK18 visual acceptance: 1200/390 × light and dark themes × Chinese and English, the reason label is visible and does not overflow the line. */
async function verifyScriptUnavailableRowLayouts(): Promise<void> {
  await withLayoutMatrix(async ({ width, theme, locale }) => {
    const row = $(hookRowSelector(E2E_HOOK_TRUST_SCRIPT_MISSING_LABEL));
    await row.scrollIntoView({ block: "center" });
    await expect(row).toHaveText(expect.stringContaining(SCRIPT_UNAVAILABLE_TEXT[locale]!));
    const fits = await browser.execute((label: string) => {
      const element = Array.from(
        document.querySelectorAll<HTMLElement>('[data-testid="configured-hook-row"]'),
      ).find((candidate) => candidate.innerText.includes(label))!;
      const rowRect = element.getBoundingClientRect();
      return Array.from(element.querySelectorAll("*")).every((child) => {
        const rect = child.getBoundingClientRect();
        return (
          rect.width === 0 || (rect.left >= rowRect.left - 1 && rect.right <= rowRect.right + 1)
        );
      });
    }, E2E_HOOK_TRUST_SCRIPT_MISSING_LABEL);
    expect(fits).toBe(true);
    await browser.saveScreenshot(
      `.e2e-artifacts/hook-script-unavailable-${width}-${theme}-${locale}.png`,
    );
  });
}

async function verifyHookReminderLayouts(): Promise<void> {
  await withLayoutMatrix(async ({ width, theme, locale }) => {
    const popover = $(sel(TID_V4_WORKSPACE_HOOK_PENDING_POPOVER));
    await expect(popover).toHaveText(
      expect.stringContaining(
        locale === "zh-CN" ? "工作区 Hook 待审核" : "workspace hook(s) pending review",
      ),
    );
    await browser.waitUntil(() =>
      browser.execute((id) => {
        const rect = document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect();
        return (
          rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight
        );
      }, TID_V4_WORKSPACE_HOOK_PENDING_POPOVER),
    );
    await browser.saveScreenshot(`.e2e-artifacts/hook-reminder-${width}-${theme}-${locale}.png`);
  });
}

/** 1200/390 viewport × PixCode light and dark theme × Chinese and English callbacks one by one; restore the viewport, theme and language after the end. */
async function withLayoutMatrix(
  check: (layout: { width: number; theme: string; locale: string }) => Promise<void>,
): Promise<void> {
  const original = await browser.execute(() => {
    const actions = (
      window as typeof window & {
        __testActions: { getTheme(): string; getLocale(): string };
      }
    ).__testActions;
    return { theme: actions.getTheme(), locale: actions.getLocale() };
  });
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
          await browser.execute(
            ({ theme, locale }) => {
              const actions = (
                window as typeof window & {
                  __testActions: { setTheme(value: string): void; setLocale(value: string): void };
                }
              ).__testActions;
              actions.setTheme(theme);
              actions.setLocale(locale);
            },
            { theme, locale },
          );
          await check({ width, theme, locale });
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
    await browser.execute(({ theme, locale }) => {
      const actions = (
        window as typeof window & {
          __testActions: { setTheme(value: string): void; setLocale(value: string): void };
        }
      ).__testActions;
      actions.setTheme(theme);
      actions.setLocale(locale);
    }, original);
  }
}

async function waitForIdle(timeoutMsg: string): Promise<void> {
  await waitForV4Pane(
    (snapshot) =>
      snapshot.sessionId !== null && snapshot.sessionId !== "draft" && !snapshot.canStop,
    timeoutMsg,
    60000,
  );
}

async function openHooksSettings(): Promise<void> {
  await clickTestIdByDom(TID_TASK_SETTINGS_BUTTON, {
    timeout: 15000,
    timeoutMsg: "Hook trust E2E could not open Settings",
  });
  await $(sel(TID_SETTINGS_PAGE)).waitForDisplayed({ timeout: 15000 });
  await clickTestIdByDom(testId(TID_SETTINGS_SECTION_NAV, "hooks"), {
    timeout: 15000,
  });
  await $(HOOKS_SECTION_SELECTOR).waitForDisplayed({ timeout: 15000 });
}

async function closeHooksSettings(): Promise<void> {
  await clickTestIdByDom(TID_SETTINGS_BACK_BUTTON, {
    timeout: 15000,
    timeoutMsg: "Hook trust E2E could not leave Settings",
  });
  await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
}

async function waitForHookTrustRowCount(count: number): Promise<void> {
  await browser.waitUntil(
    () =>
      browser.execute(
        (expected: number) =>
          Array.from(
            document.querySelectorAll<HTMLElement>('[data-testid="configured-hook-row"]'),
          ).filter((row) => row.innerText.includes("hook-trust-")).length === expected,
        count,
      ),
    {
      timeout: 15000,
      timeoutMsg: `Hooks settings did not render ${count} workspace hook rows`,
    },
  );
}

function hookRowSelector(label: string): string {
  return `${HOOK_ROW_SELECTOR}[contains(., "${label}")]`;
}

async function findTrustButton(label: string) {
  const row = await $(hookRowSelector(label));
  await row.waitForDisplayed({ timeout: 15000 });
  return await row.$(TRUST_BUTTON_IN_ROW);
}

async function clickTrustButton(label: string): Promise<void> {
  await (await findTrustButton(label)).click();
}

async function assertNoTrustButton(label: string): Promise<void> {
  const row = await $(hookRowSelector(label));
  await row.waitForDisplayed({ timeout: 15000 });
  await (
    await row.$(TRUST_BUTTON_IN_ROW)
  ).waitForExist({
    timeout: 15000,
    reverse: true,
  });
}

async function assertUntrustedHookRow(label: string): Promise<void> {
  const row = await $(hookRowSelector(label));
  await row.waitForDisplayed({ timeout: 15000 });

  const buttons = await row.$$("button");
  // The only in-line actions are the "Trust" button and the Switch button; there are no additional review actions or badge entries.
  expect(buttons).toHaveLength(2);

  const trustButton = await row.$(TRUST_BUTTON_IN_ROW);
  await trustButton.waitForDisplayed({ timeout: 15000 });
  expect(await trustButton.isEnabled()).toBe(true);

  // Untrusted row Switch is forced to close and locked.
  const switchControl = await row.$('button[role="switch"]');
  await switchControl.waitForDisplayed({ timeout: 15000 });
  expect(await switchControl.getAttribute("aria-checked")).toBe("false");
  expect(await switchControl.getAttribute("disabled")).not.toBeNull();
}
