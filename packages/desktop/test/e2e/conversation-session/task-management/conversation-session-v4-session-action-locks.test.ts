// O22/PV4-14 (fork part): The session lock for fork and file revocation is only issued by availability.
// (docs/v4-refactor/02-projection.md "Session locks and row-level qualifications").
// Evidence layer L3: real write checkpoint + controlled stream running + controlled manual compact, desktop and
// Mobile `/remote` reads the same session. Row-level actions are not followed by lock rollover, command rejection, Hook review and cancellation timing.
// apps/pixcode-cli/packages/bootstrap/tests/product-projection-session-locks.test.ts Proof.
import { appendFile, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright-core";
import {
  testId,
  TID_TASK_ITEM,
  TID_V4_COMPOSER_INPUT,
  TID_V4_COMPOSER_SEND,
  TID_V4_FILE_REWIND_CONFIRM_LOCKED,
  TID_V4_FILE_SUMMARY_UNDO_LOCKED,
} from "@pixcode/shared/test-ids";
import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import { waitForCompactMarkerStatus } from "#e2e/helpers/conversation-session-compact";
import { clearAppData } from "#e2e/helpers/desktop-app";
import { resolveE2ERuntimePath } from "#e2e/helpers/e2e-runtime-paths";
import { openMobilePairingPage, seedMobileFixtureLogin } from "#e2e/helpers/mobile-pairing";
import { obtainUnreadPairingUrl } from "#e2e/helpers/web-remote-unread";
import {
  clickV4Stop,
  getV4ConversationState,
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  sendV4Prompt,
  switchV4Mode,
  waitForV4ConversationState,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const CASE_NAME = "conversation-session-v4-session-action-locks";
const RUNTIME_ROOT = resolveE2ERuntimePath(CASE_NAME);
const FILE_PATH = resolveE2ERuntimePath(CASE_NAME, "locks.txt");
const FILE_CONTENT = "session-locks-line-1\nsession-locks-line-2\n";
const WRITE_MARKER = "E2E_SESSION_LOCKS_WRITE";
const RUNNING_MARKER = "E2E_SESSION_LOCKS_RUNNING";
const RUNNING_FIXTURE_ID = "session-locks-running-controlled";
const MOBILE_MARKER = "E2E_SESSION_LOCKS_MOBILE";
const MOBILE_FIXTURE_ID = "session-locks-mobile-controlled";
// Fixed prompt when the lock is disabled (docs/ui/task-file-change-summary.md), with both Chinese and English interface languages.
const LOCKED_HINTS = [
  // The Chinese UI copy and labels below match the zh-CN locale resource.
  "会话正在运行或有待处理的请求，完成后可撤销",
  "The session is running or has a pending request. You can undo after it finishes.",
];
const COMPACT_FIXTURE_ID = "session-locks-compact-controlled";
const SURFACE_TIMEOUT_MS = 30_000;
const SURFACE_POLL_MS = 200;

type UndoState = "missing" | "enabled" | "disabled";

interface LockSurface {
  forkButtons: number;
  undo: UndoState;
}

interface ExpectedSurface {
  fork: "present" | "absent";
  undo: Exclude<UndoState, "missing">;
}

describe("O22 fork and file revocation session lock", () => {
  let mobileBrowser: Browser | undefined;
  let mobile: Page | undefined;

  afterEach(async () => {
    // When it fails, the controlled flow is still hanging, and round 2 or compact is still running; stop will abort the upstream request and release the controlled flow,
    // Avoid leaving the running state for cleanup in after.
    await stopActiveWorkIfNeeded();
    await rm(RUNTIME_ROOT, { force: true, recursive: true });
  });

  after(async () => {
    if (mobile && process.env.PIXCODE_E2E_ARTIFACT_DIR)
      await mobile
        .screenshot({ path: join(process.env.PIXCODE_E2E_ARTIFACT_DIR, "SAL-mobile.png") })
        .catch(() => undefined);
    await mobileBrowser?.close();
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("During running and compacting, the undo and fork entries only follow the session lock, and the desktop is consistent with the mobile phone.", async function () {
    this.timeout(300_000);
    await rm(RUNTIME_ROOT, { force: true, recursive: true });
    await prepareV4ConversationE2E();
    await switchV4Mode("yolo");

    await sendV4Prompt(`${WRITE_MARKER}: create the fixture file.`);
    await waitForV4TimelineContaining(`${WRITE_MARKER}_DONE`, 90_000);
    await waitForFileContent(FILE_CONTENT);
    await waitForIdle("First-round Write did not complete");
    const taskId = (await getV4ConversationState()).taskId;
    if (!taskId) throw new Error("No taskId after the first round completed");
    await expectBothSurfaces(
      { fork: "present", undo: "enabled" },
      "after the first round completed",
    );

    ({ browser: mobileBrowser, page: mobile } = await openMobileSession(taskId));
    await expectBothSurfaces(
      { fork: "present", undo: "enabled" },
      "after mobile opened the same session",
    );

    // running: File undo is locked, historical round forks are not affected (PV4-08 allows running forks to earlier stable rounds).
    await sendV4Prompt(`${RUNNING_MARKER}: keep streaming until released.`);
    await waitForV4TimelineContaining(`${RUNNING_MARKER}_PARTIAL`, 30_000);
    await expectBothSurfaces(
      { fork: "present", undo: "disabled" },
      "while the second round is running",
    );
    await expectLockedHintOnHover(SUMMARY_UNDO_SELECTOR, "summary card undo button while running");
    await releaseControlledReplay(RUNNING_FIXTURE_ID);
    await waitForV4TimelineContaining(`${RUNNING_MARKER}_DONE`, 30_000);
    await waitForIdle("Second round did not complete after release");
    await expectBothSurfaces(
      { fork: "present", undo: "enabled" },
      "after the second round completed",
    );

    // compact: fork and file undo are locked at the same time, and both are restored after completion.
    await sendV4Prompt("/compact");
    const started = await waitForCompactMarkerStatus("started", "manual");
    await expectBothSurfaces(
      { fork: "absent", undo: "disabled" },
      "while manual compact is running",
    );
    await releaseControlledReplay(COMPACT_FIXTURE_ID);
    await waitForCompactMarkerStatus("completed", "manual", started.inputId);
    await waitForIdle("Manual compact did not complete after release");
    await expectBothSurfaces(
      { fork: "present", undo: "enabled" },
      "after manual compact completed",
    );

    // After unlocking, the command side is also allowed: preview lists safe files, and the "Undo File" button is available.
    await openDesktopUndoPreview();
    await waitForDesktopSafePreview();
    await waitForConfirmEnabled(true, "dialog undo-files button after unlocking");

    // Lock only after the pop-up window is opened: The desktop is blocked by the modal pop-up window, and a round is initiated by the mobile phone. The button must be disabled synchronously and prompt the reason,
    // Cannot remain clickable without issuing a command; becomes available again after the round ends.
    await sendMobilePrompt(`${MOBILE_MARKER}: keep streaming until released.`);
    await waitForConfirmEnabled(false, "dialog undo-files button after mobile starts a round");
    await expectLockedHintOnHover(
      DIALOG_CONFIRM_SELECTOR,
      "dialog undo-files button after locking",
    );
    await releaseControlledReplay(MOBILE_FIXTURE_ID);
    await waitForIdle("The round started by mobile did not complete after release");
    await waitForConfirmEnabled(true, "dialog undo-files button after the mobile round ended");
    await closeDesktopUndoPreview();
    expect(await readFile(FILE_PATH, "utf8")).toBe(FILE_CONTENT);
  });

  async function sendMobilePrompt(prompt: string) {
    if (!mobile) throw new Error("Mobile page did not open");
    const composer = mobile.locator(`[data-testid="${TID_V4_COMPOSER_INPUT}"]`).first();
    await composer.click();
    await mobile.keyboard.type(prompt);
    await mobile.locator(`[data-testid="${TID_V4_COMPOSER_SEND}"]`).first().click();
    await mobile.getByText(`${MOBILE_MARKER}_PARTIAL`).first().waitFor({ timeout: 30_000 });
  }

  async function expectBothSurfaces(expected: ExpectedSurface, label: string) {
    const desktop = await waitForSurface(
      () => browser.execute(readLockSurfaceInPage),
      expected,
      `Desktop: ${label}`,
    );
    const page = mobile;
    const phone = page
      ? await waitForSurface(
          () => page.evaluate(readLockSurfaceInPage),
          expected,
          `Mobile: ${label}`,
        )
      : null;
    await recordSurfaces({ label, expected, desktop, phone });
  }
});

/** In-browser execution: read-only DOM, does not rely on closures, desktop WebDriver and mobile Playwright are shared. */
function readLockSurfaceInPage(): LockSurface {
  const headerLabels = [
    "Expand changed files",
    "展开已更改文件",
    "Collapse changed files",
    "收起已更改文件",
  ];
  const undoLabels = ["Undo", "撤销"];
  const header = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find((button) =>
    headerLabels.includes(button.getAttribute("aria-label") ?? ""),
  );
  const undo = Array.from(
    header?.parentElement?.querySelectorAll<HTMLButtonElement>("button[title]") ?? [],
  ).find((button) => undoLabels.includes(button.getAttribute("title") ?? ""));
  return {
    forkButtons: document.querySelectorAll('[data-testid^="v4-fork-"]').length,
    undo: !undo ? "missing" : undo.disabled ? "disabled" : "enabled",
  };
}

function surfaceMatches(surface: LockSurface, expected: ExpectedSurface): boolean {
  const forkMatches =
    expected.fork === "present" ? surface.forkButtons > 0 : surface.forkButtons === 0;
  return forkMatches && surface.undo === expected.undo;
}

async function waitForSurface(
  read: () => Promise<LockSurface>,
  expected: ExpectedSurface,
  label: string,
): Promise<LockSurface> {
  let latest: LockSurface | null = null;
  const deadline = Date.now() + SURFACE_TIMEOUT_MS;
  while (Date.now() < deadline) {
    latest = await read();
    if (surfaceMatches(latest, expected)) return latest;
    await new Promise((resolve) => setTimeout(resolve, SURFACE_POLL_MS));
  }
  throw new Error(
    `${label}: expected ${JSON.stringify(expected)}, actual ${JSON.stringify(latest)}`,
  );
}

async function recordSurfaces(entry: {
  label: string;
  expected: ExpectedSurface;
  desktop: LockSurface;
  phone: LockSurface | null;
}) {
  const artifactDir = process.env.PIXCODE_E2E_ARTIFACT_DIR;
  if (!artifactDir) return;
  await appendFile(join(artifactDir, "SAL-surfaces.jsonl"), `${JSON.stringify(entry)}\n`);
}

// The disabled button has pointer-events-none, and the hover falls on the outer disabled prompt span.
const SUMMARY_UNDO_SELECTOR = `[data-testid="${TID_V4_FILE_SUMMARY_UNDO_LOCKED}"]`;
const DIALOG_CONFIRM_SELECTOR = `[data-testid="${TID_V4_FILE_REWIND_CONFIRM_LOCKED}"]`;
const CONFIRM_LABELS = ["撤销文件", "Undo files"];

async function expectLockedHintOnHover(selector: string, label: string) {
  const trigger = await $(selector);
  await trigger.waitForExist({
    timeout: SURFACE_TIMEOUT_MS,
    timeoutMsg: `${label}: no disabled hint entry`,
  });
  await trigger.moveTo();
  await browser.waitUntil(
    () =>
      browser.execute(
        (hints) =>
          Array.from(document.querySelectorAll<HTMLElement>('[data-slot="tooltip-content"]')).some(
            (tip) => hints.some((hint) => (tip.innerText ?? "").includes(hint)),
          ),
        LOCKED_HINTS,
      ),
    { timeout: SURFACE_TIMEOUT_MS, timeoutMsg: `${label}: lock reason did not appear on hover` },
  );
}

/** Read whether the "Undo File" button in the pop-up window is available; null if the button cannot be found. */
function readConfirmEnabledInPage(confirmLabels: string[]): boolean | null {
  const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
  const confirm = Array.from(dialog?.querySelectorAll<HTMLButtonElement>("button") ?? []).find(
    (button) => confirmLabels.includes(button.innerText.trim()),
  );
  return confirm ? !confirm.disabled : null;
}

async function waitForConfirmEnabled(enabled: boolean, label: string) {
  let latest: boolean | null = null;
  await browser.waitUntil(
    async () => {
      latest = await browser.execute(readConfirmEnabledInPage, CONFIRM_LABELS);
      return latest === enabled;
    },
    {
      timeout: SURFACE_TIMEOUT_MS,
      timeoutMsg: `${label}: expected ${enabled ? "enabled" : "disabled"}, actual ${String(latest)}`,
    },
  );
}

async function stopActiveWorkIfNeeded() {
  if (!(await getV4PaneSnapshot()).canStop) return;
  await clickV4Stop();
  await waitForV4Pane(
    (snapshot) => !snapshot.canStop,
    "Still running after the cleanup stop",
    30_000,
  );
}

async function waitForIdle(timeoutMsg: string) {
  await waitForV4ConversationState((snapshot) => snapshot.state === "idle", timeoutMsg, 60_000);
}

async function waitForFileContent(expected: string) {
  await browser.waitUntil(
    async () => (await readFile(FILE_PATH, "utf8").catch(() => "")) === expected,
    { timeout: 60_000, timeoutMsg: `${FILE_PATH} did not settle to the expected content` },
  );
}

async function openMobileSession(taskId: string): Promise<{ browser: Browser; page: Page }> {
  const pairingUrl = await obtainUnreadPairingUrl(
    new URL(process.env.PIXCODE_WEB_REMOTE_CONTROL_URL!).origin,
  );
  const executablePath = process.env.PIXCODE_E2E_MOBILE_BROWSER_EXECUTABLE;
  const chrome = await chromium.launch({
    ...(executablePath ? { executablePath } : { channel: "chrome" }),
    headless: true,
    args: ["--no-sandbox"],
  });
  const context = await chrome.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: "zh-CN",
  });
  await seedMobileFixtureLogin(context);
  const page = await context.newPage();
  const taskItem = `[data-testid="${testId(TID_TASK_ITEM, taskId)}"]`;
  await openMobilePairingPage(page, pairingUrl, {
    artifactDir: process.env.PIXCODE_E2E_ARTIFACT_DIR!,
    caseMarker: "SAL",
    phase: "session-locks",
    readySelector: taskItem,
  });
  await page.locator(taskItem).first().tap();
  await page.locator(`[data-session-id="${taskId}"]`).waitFor();
  await page.getByText(`${WRITE_MARKER}_DONE`).first().waitFor();
  return { browser: chrome, page };
}

async function openDesktopUndoPreview() {
  const clicked = await browser.execute(() => {
    const headerLabels = [
      "Expand changed files",
      "展开已更改文件",
      "Collapse changed files",
      "收起已更改文件",
    ];
    const header = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find(
      (button) => headerLabels.includes(button.getAttribute("aria-label") ?? ""),
    );
    const undo = Array.from(
      header?.parentElement?.querySelectorAll<HTMLButtonElement>("button[title]") ?? [],
    ).find((button) => ["Undo", "撤销"].includes(button.getAttribute("title") ?? ""));
    if (!undo || undo.disabled) return false;
    undo.click();
    return true;
  });
  expect(clicked).toBe(true);
}

async function waitForDesktopSafePreview() {
  await browser.waitUntil(
    () =>
      browser.execute(() => {
        const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
        const text = dialog?.innerText ?? "";
        return /可安全撤销 1|Safe to undo 1/u.test(text);
      }),
    {
      timeout: SURFACE_TIMEOUT_MS,
      timeoutMsg: "After unlocking, the file undo preview did not list 1 safe file",
    },
  );
}

async function closeDesktopUndoPreview() {
  // The undo pop-up window of the file summary only has a button "Undo File", which can be closed with Escape and does not trigger apply.
  await browser.keys("Escape");
  await browser.waitUntil(() => browser.execute(() => !document.querySelector('[role="dialog"]')), {
    timeout: SURFACE_TIMEOUT_MS,
    timeoutMsg: "The file undo preview did not close after Escape",
  });
}
