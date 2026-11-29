import { openStatusCapsule } from "#e2e/helpers/status-capsule";
import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { DEFAULT_WORKSPACE, clearAppData, waitForWorkspaceApp } from "#e2e/helpers/desktop-app";
import {
  E2E_REPLY_TOKEN,
  buildReadonlyToolPrompt,
  ensureReadonlyToolFixtureFile,
} from "#e2e/helpers/conversation-session";
import { sel } from "#e2e/helpers/selectors";
import {
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const TEST_TIMEOUT_MS = 120000;
const COMMIT_MESSAGE = "test(git): verify commit dialog keyboard flow";
const TARGET_BRANCH = "e2e-target";
const TID_GIT_ACTION_TRIGGER = "git-action-trigger";
const TID_GIT_COMMIT_ACTION_COMMAND = "git-commit-action-command";
const TID_GIT_COMMIT_ACTION_ITEM = "git-commit-action-item";
const TID_GIT_COMMIT_DIALOG = "git-commit-dialog";
const TID_GIT_COMMIT_GENERATE_BUTTON = "git-commit-generate-button";
const TID_GIT_COMMIT_INCLUDE_UNSTAGED = "git-commit-include-unstaged";
const TID_GIT_COMMIT_MESSAGE_INPUT = "git-commit-message-input";
const GIT_FIXTURE_FILE = join(".pixcode-e2e", "git-commit-dialog", "tracked-file.md");
const GIT_FIXTURE_STAGED_FILE = join(".pixcode-e2e", "git-commit-dialog", "staged-file.md");
const execGit = promisify(execFile);

function testId(base: string, suffix: string): string {
  return `${base}-${suffix}`;
}

describe("Git submission pop-up window UI manual-review E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("GCD-UI-01: After opening the submission pop-up window, you can focus on the input, switch the unstaged range, use the arrow keys to switch Command actions and expand the branch list", async function () {
    this.timeout(TEST_TIMEOUT_MS);

    await enlargeWindowIfSupported();
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
    await prepareGitRepositoryFixture();
    await createActiveTaskForSummaryPanel();
    await expandSummaryPanelIfCollapsed();
    await openCommitDialog();
    await waitForCommitDialogReady();

    await assertDialogOverlayVisible();
    // Rounded corner specification migration: The submission pop-up window was partially overwritten as xl, and the calculation style was read to prevent overwriting the shared 2xl default value.
    const radius = await browser.execute((id) => {
      const dialog = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
      if (!dialog) throw new Error("Git commit dialog does not exist");
      return getComputedStyle(dialog).borderTopLeftRadius;
    }, TID_GIT_COMMIT_DIALOG);
    expect(radius).toBe("16px");
    await assertMessageInputFocused();
    await assertGenerateButtonIsIconOnly();
    await setCommitMessage(COMMIT_MESSAGE);
    await toggleIncludeUnstaged();

    await assertSelectedAction("commit");
    await pressArrowInMessageInput("ArrowDown");
    await assertSelectedAction("commitAndPush");
    await assertSelectedActionShowsShortcutOnly("commitAndPush");
    await pressArrowInMessageInput("ArrowUp");
    await assertSelectedAction("commit");

    await focusActionCommand();
    await browser.keys("ArrowDown");
    await assertSelectedAction("commitAndPush");

    await openBranchSwitcherFromDialog();
    await waitForBranchOption(TARGET_BRANCH);
  });
});

async function enlargeWindowIfSupported() {
  try {
    await browser.setWindowSize(1440, 900);
  } catch {
    // Electron Chromedriver does not always support window/rect; width only affects summary panel auto-expand strategy.
  }
}

async function prepareGitRepositoryFixture(): Promise<void> {
  const fixturePath = join(DEFAULT_WORKSPACE, GIT_FIXTURE_FILE);
  await mkdir(dirname(fixturePath), { recursive: true });
  await execGit("git", ["init", "-q"], { cwd: DEFAULT_WORKSPACE });
  await execGit("git", ["config", "user.email", "pixcode-e2e@example.invalid"], {
    cwd: DEFAULT_WORKSPACE,
  });
  await execGit("git", ["config", "user.name", "PixCode E2E"], {
    cwd: DEFAULT_WORKSPACE,
  });
  await writeFile(fixturePath, "baseline\n", "utf8");
  await execGit("git", ["add", GIT_FIXTURE_FILE], { cwd: DEFAULT_WORKSPACE });
  await execGit("git", ["commit", "-qm", "test: git dialog baseline"], {
    cwd: DEFAULT_WORKSPACE,
  });
  await execGit("git", ["branch", "-f", TARGET_BRANCH], {
    cwd: DEFAULT_WORKSPACE,
  });
  // This use case turns off "Contain unstaged changes". Therefore the fixture must provide both a staged and an unstaged
  // Changes; before, there were only unstaged changes. After closing, the submit action correctly changed to disabled, but it was misjudged as a UI regression.
  await writeFile(
    join(DEFAULT_WORKSPACE, GIT_FIXTURE_STAGED_FILE),
    "staged working tree change\n",
    "utf8",
  );
  await execGit("git", ["add", GIT_FIXTURE_STAGED_FILE], {
    cwd: DEFAULT_WORKSPACE,
  });
  await writeFile(fixturePath, "baseline\nworking tree change\n", "utf8");
}

async function createActiveTaskForSummaryPanel() {
  await ensureReadonlyToolFixtureFile();
  await prepareV4ConversationE2E();
  const marker = `E2E_GIT_COMMIT_DIALOG_${Date.now()}`;
  await sendV4Prompt(buildReadonlyToolPrompt(marker));
  await waitForV4TimelineContaining(marker);
  await waitForV4TimelineContaining(E2E_REPLY_TOKEN, 90000);
  await waitForV4Pane(
    (snapshot) =>
      !snapshot.canStop && Boolean(snapshot.sessionId) && snapshot.sessionId !== "draft",
    "The real v4 session for the Git commit dialog E2E did not finish",
    90000,
  );

  // Reason for repair: Directly inserting a task that does not exist in CLI into Zustand will be cleared by v4 session subscription verification.
  // Cause activeTaskId to return to zero in a race condition. Tests must create active tasks via real createSession/sendText.
  await $('[data-status-capsule="git"]').waitForDisplayed({
    timeout: 30000,
    timeoutMsg: "The Git commit dialog E2E did not show the summary panel",
  });
}

interface SummaryPanelSnapshot {
  buttonCount?: number;
  exists: boolean;
  gitActionVisible?: boolean;
  state?: string | null;
  text?: string;
}

async function expandSummaryPanelIfCollapsed() {
  await openStatusCapsule("git");
}

async function openCommitDialog() {
  let latest: SummaryPanelSnapshot | null = null;

  try {
    await browser.waitUntil(
      async () => {
        const result = (await browser.execute(
          (panelTestId: string, triggerTestId: string) => {
            const panel = document.querySelector<HTMLElement>(panelTestId);
            const testIdTrigger = Array.from(
              document.querySelectorAll<HTMLElement>(`[data-testid="${triggerTestId}"]`),
            ).find((element) => {
              const disabled =
                (element instanceof HTMLButtonElement ||
                  element instanceof HTMLInputElement ||
                  element instanceof HTMLTextAreaElement) &&
                element.disabled;
              // macOS ChromeDriver may change the rendered content after switching the container query in the status panel.
              // button is reported as 0×0; test id and disabled are the interactive contracts here, DOM click
              // It is also the path to a generic helper for handling this WebDriver limitation across platforms.
              return !disabled;
            });
            // Git summary cards will spell out change statistics into visible copy (e.g. "Commit or push changes +3-0").
            // The test id priority is retained and is compatible with the old rendering tree that only exposes the copywriting entry.
            const trigger =
              testIdTrigger ??
              Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find((element) => {
                const text = element.innerText.trim();
                const label = element.getAttribute("aria-label")?.trim();
                return (
                  !element.disabled &&
                  [text, label].some(
                    (value) =>
                      // zh-CN locale copy: the entry-label matcher accepts the localized zh-CN text.
                      value?.startsWith("Commit or push") || value?.startsWith("提交或推送"),
                  )
                );
              });
            trigger?.click();
            return {
              buttonCount: panel?.querySelectorAll("button").length,
              exists: Boolean(trigger),
              gitActionVisible: Boolean(trigger),
              state: panel?.getAttribute("data-state"),
              text: panel?.textContent?.trim().slice(0, 200) ?? "",
            };
          },
          '[data-status-capsule-content="git"]',
          TID_GIT_ACTION_TRIGGER,
        )) as SummaryPanelSnapshot;
        latest = result;
        return result.gitActionVisible === true;
      },
      {
        timeout: 30000,
        timeoutMsg: "The Git Commit or push entry did not appear or is not clickable",
      },
    );
  } catch (error) {
    throw new Error(
      `The Git Commit or push entry did not appear or is not clickable: ${JSON.stringify(latest)}`,
      {
        cause: error,
      },
    );
  }
}

async function waitForCommitDialogReady() {
  await $(sel(TID_GIT_COMMIT_DIALOG)).waitForDisplayed({
    timeout: 30000,
    timeoutMsg: "Git commit dialog did not open",
  });
  await $(sel(TID_GIT_COMMIT_MESSAGE_INPUT)).waitForDisplayed({
    timeout: 30000,
    timeoutMsg: "Git commit message input did not appear",
  });
}

async function assertDialogOverlayVisible() {
  await browser.waitUntil(
    () => browser.execute(() => Boolean(document.querySelector('[data-slot="dialog-overlay"]'))),
    {
      timeout: 10000,
      timeoutMsg: "Git commit dialog did not show its overlay",
    },
  );
}

async function assertMessageInputFocused() {
  await browser.waitUntil(
    () =>
      browser.execute(
        (inputTestId: string) =>
          document.activeElement?.getAttribute("data-testid") === inputTestId,
        TID_GIT_COMMIT_MESSAGE_INPUT,
      ),
    {
      timeout: 10000,
      timeoutMsg: "The commit message input was not focused automatically after the dialog opened",
    },
  );
}

async function assertGenerateButtonIsIconOnly() {
  const snapshot = (await browser.execute((buttonTestId: string) => {
    const button = document.querySelector<HTMLElement>(`[data-testid="${buttonTestId}"]`);
    return {
      exists: Boolean(button),
      hasIcon: Boolean(button?.querySelector("svg")),
      text: button?.textContent?.trim() ?? "",
    };
  }, TID_GIT_COMMIT_GENERATE_BUTTON)) as {
    exists: boolean;
    hasIcon: boolean;
    text: string;
  };

  expect(snapshot).toEqual({ exists: true, hasIcon: true, text: "" });
}

async function setCommitMessage(message: string) {
  const input = $(sel(TID_GIT_COMMIT_MESSAGE_INPUT));
  await input.setValue(message);
  expect(await input.getValue()).toBe(message);
}

async function toggleIncludeUnstaged() {
  const checkbox = $(sel(TID_GIT_COMMIT_INCLUDE_UNSTAGED));
  await checkbox.waitForDisplayed({
    timeout: 10000,
    timeoutMsg: "The include unstaged changes checkbox did not appear",
  });
  expect(await checkbox.getAttribute("aria-checked")).toBe("true");
  await checkbox.click();
  await browser.waitUntil(async () => (await checkbox.getAttribute("aria-checked")) === "false", {
    timeout: 10000,
    timeoutMsg: "The include unstaged changes checkbox did not switch to false after clicking",
  });
}

async function pressArrowInMessageInput(key: "ArrowDown" | "ArrowUp") {
  const input = $(sel(TID_GIT_COMMIT_MESSAGE_INPUT));
  await input.click();
  await browser.keys(key);
}

async function focusActionCommand() {
  await browser.execute((commandTestId: string) => {
    const command = document.querySelector<HTMLElement>(`[data-testid="${commandTestId}"]`);
    command?.focus();
  }, TID_GIT_COMMIT_ACTION_COMMAND);
}

async function assertSelectedAction(actionId: string) {
  await browser.waitUntil(async () => (await getSelectedActionId()) === actionId, {
    timeout: 10000,
    timeoutMsg: `The selected action in the commit dialog is not ${actionId}`,
  });
}

async function getSelectedActionId() {
  return browser.execute((actionItemBaseTestId: string) => {
    const prefix = `${actionItemBaseTestId}-`;
    const selected = Array.from(
      document.querySelectorAll<HTMLElement>(`[data-testid^="${prefix}"][data-selected="true"]`),
    )[0];
    return selected?.dataset.testid?.slice(prefix.length) ?? null;
  }, TID_GIT_COMMIT_ACTION_ITEM);
}

async function assertSelectedActionShowsShortcutOnly(actionId: string) {
  const actionTestId = testId(TID_GIT_COMMIT_ACTION_ITEM, actionId);
  const snapshot = (await browser.execute((currentActionTestId: string) => {
    const action = document.querySelector<HTMLElement>(`[data-testid="${currentActionTestId}"]`);
    return {
      checked: action?.getAttribute("data-checked") ?? null,
      hasShortcut: Boolean(action?.querySelector('[data-slot="command-shortcut"]')),
    };
  }, actionTestId)) as { checked: string | null; hasShortcut: boolean };

  expect(snapshot).toEqual({ checked: null, hasShortcut: true });
}

async function openBranchSwitcherFromDialog() {
  await browser.waitUntil(
    async () =>
      browser.execute((dialogTestId: string) => {
        const dialog = document.querySelector(`[data-testid="${dialogTestId}"]`);
        const trigger = dialog
          ?.querySelector('[data-branch-switcher-primary-icon="true"]')
          ?.closest("button");
        trigger?.click();
        return Boolean(trigger);
      }, TID_GIT_COMMIT_DIALOG),
    {
      timeout: 10000,
      timeoutMsg: "The branch switcher entry at the top of the commit dialog did not appear",
    },
  );
}

async function waitForBranchOption(branchName: string) {
  await browser.waitUntil(
    () =>
      browser.execute(() =>
        Array.from(document.querySelectorAll<HTMLElement>('[data-slot="command-item"]')).some(
          (item) => item.textContent?.includes("e2e-target"),
        ),
      ),
    {
      timeout: 15000,
      timeoutMsg: `The branch dropdown did not list the switchable branch ${branchName}`,
    },
  );
}
