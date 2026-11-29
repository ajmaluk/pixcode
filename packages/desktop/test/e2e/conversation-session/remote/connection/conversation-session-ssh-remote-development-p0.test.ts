import { posix } from "node:path";
import {
  TID_GIT_PANE,
  TID_PREVIEW_PANE,
  TID_TERMINAL,
  TID_TERMINAL_TOGGLE,
  TID_WORKSPACE_FILE_TREE_PANEL,
  TID_WORKSPACE_FILE_TREE_REFRESH_BUTTON,
  TID_WORKSPACE_FILE_TREE_ROW,
  testId,
} from "@pixcode/shared/test-ids";
import { clearAppData, clickTestIdByDom, waitForTestIdByDom } from "#e2e/helpers/desktop-app";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";
import {
  connectSSHWorkspace,
  readHostProcesses,
  readSSHRuntimeConfig,
  runSSHCommand,
  type SSHRuntimeConfig,
} from "#e2e/helpers/ssh-remote-p0";
import { openProjectFileTree } from "#e2e/helpers/project-sidebar";

const CASE_MARKER = "SSH_P0_DEVELOPMENT";
const FILE_MARKER = "SSH_P0_REMOTE_FILE_MARKER";
const TERMINAL_MARKER = "SSH_P0_REMOTE_TERMINAL_MARKER";
const DIFF_MARKER = "SSH_P0_REMOTE_GIT_DIFF_MARKER";

describe(`${CASE_MARKER}: SSH remote development basics P0`, () => {
  let config: SSHRuntimeConfig | null = null;
  let fixturePath = "";

  after(async () => {
    if (config && isCaseFixturePath(fixturePath, config.workspacePaths[0])) {
      await runSSHCommand(config, `rm -rf -- '${fixturePath}'`).catch(() => undefined);
    }
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("SSH-P0-DEV-01/02/03 File tree, Terminal and Git all use remote workspace", async function () {
    this.timeout(20 * 60_000);
    config = readSSHRuntimeConfig(CASE_MARKER);
    // Bugfix: The remote E2E fixture must also be located in the dedicated isolation root directory and cannot write to the system temporary directory.
    fixturePath = posix.join(config.workspacePaths[0], ".pixcode-e2e", `ssh-p0-dev-${Date.now()}`);
    if (!isCaseFixturePath(fixturePath, config.workspacePaths[0])) {
      throw new Error(`${CASE_MARKER}: Invalid remote fixture path`);
    }

    const setup = await runSSHCommand(
      config,
      [
        "set -eu",
        `mkdir -p '${fixturePath}'`,
        `cd '${fixturePath}'`,
        `printf '%s\\n' '${FILE_MARKER}' > README.txt`,
        "git init -q",
        "git config user.email 'pixcode-e2e@example.invalid'",
        "git config user.name 'PixCode E2E'",
        "git add README.txt",
        "git commit -qm 'test fixture baseline'",
      ].join(" && "),
    );
    expect(setup.code).toBe(0);
    expect(setup.stderr).toBe("");

    await prepareV4ConversationE2E({ skipProvider: true });
    const initialHosts = await readHostProcesses();
    const tab = await connectSSHWorkspace({
      caseMarker: CASE_MARKER,
      config,
      workspacePath: fixturePath,
    });
    expect(tab.secretPersistedInTab).toBe(false);

    await assertRemoteFileTreeAndPreview(fixturePath);
    await assertRemoteTerminal(fixturePath);
    await assertRemoteGitStatus();
    expect(await readHostProcesses()).toEqual(initialHosts);

    const remote = await runSSHCommand(
      config,
      `cd '${fixturePath}' && printf '%s\\n' "$(pwd)" && cat README.txt && cat terminal-created.txt`,
    );
    expect(remote.code).toBe(0);
    expect(remote.stdout).toContain(fixturePath);
    expect(remote.stdout).toContain(FILE_MARKER);
    expect(remote.stdout).toContain(DIFF_MARKER);
    expect(remote.stdout).toContain(TERMINAL_MARKER);
  });
});

async function assertRemoteFileTreeAndPreview(workspacePath: string): Promise<void> {
  await openProjectFileTree(workspacePath, {
    timeoutMsg: `${CASE_MARKER}: Could not find the remote file tree entry`,
  });
  await waitForTestIdByDom(TID_WORKSPACE_FILE_TREE_PANEL, {
    timeoutMsg: `${CASE_MARKER}: Remote file tree did not open`,
  });

  const readmePath = `${workspacePath}/README.txt`;
  await clickWorkspaceFileTreeRow(readmePath);
  await waitForTestIdByDom(TID_PREVIEW_PANE, {
    timeoutMsg: `${CASE_MARKER}: Remote README did not open in the preview`,
  });
  await browser.waitUntil(
    () =>
      browser.execute(
        (previewTestId, marker) => {
          const preview = document.querySelector<HTMLElement>(`[data-testid="${previewTestId}"]`);
          if (!preview) return false;
          const fragments = [preview.innerText, preview.textContent ?? ""];
          const visit = (root: ParentNode) => {
            for (const element of Array.from(root.querySelectorAll<HTMLElement>("*"))) {
              if (!element.shadowRoot) continue;
              fragments.push(element.shadowRoot.textContent ?? "");
              visit(element.shadowRoot);
            }
          };
          visit(preview);
          return fragments.join("\n").includes(marker);
        },
        TID_PREVIEW_PANE,
        FILE_MARKER,
      ),
    {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: File preview did not show the remote marker`,
    },
  );
}

async function assertRemoteTerminal(workspacePath: string): Promise<void> {
  await clickTestIdByDom(TID_TERMINAL_TOGGLE, {
    timeoutMsg: `${CASE_MARKER}: Terminal entry is not clickable`,
  });
  await waitForTestIdByDom(TID_TERMINAL, {
    timeout: 30_000,
    timeoutMsg: `${CASE_MARKER}: Terminal did not open`,
  });
  await browser.waitUntil(
    () =>
      browser.execute(() =>
        Boolean(
          document.querySelector<HTMLTextAreaElement>(
            '[data-testid="terminal"] .xterm-helper-textarea',
          ),
        ),
      ),
    {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: xterm input was not ready`,
    },
  );
  // On a slow machine the textarea appears before terminal.create completes; the first keystrokes issued at this time have no PTY reception.
  // Wait for the real shell prompt without a fixed delay, and keep subsequent commands, output, and file assertions unchanged.
  await browser.waitUntil(
    () =>
      browser.execute((terminalTestId) => {
        const text =
          document.querySelector<HTMLElement>(`[data-testid="${terminalTestId}"] .xterm-rows`)
            ?.textContent ?? "";
        return /[$#]\s*$/.test(text);
      }, TID_TERMINAL),
    { timeout: 45_000, timeoutMsg: `${CASE_MARKER}: Remote shell prompt was not ready` },
  );

  const command = [
    `printf '%s\\n' '${DIFF_MARKER}' >> README.txt`,
    `printf '%s\\n' '${TERMINAL_MARKER}' > terminal-created.txt`,
    `printf '%s\\n' '${TERMINAL_MARKER}'`,
    "pwd",
    "uname -s",
  ].join(" && ");
  await browser.execute((terminalTestId) => {
    document
      .querySelector<HTMLTextAreaElement>(
        `[data-testid="${terminalTestId}"] .xterm-helper-textarea`,
      )
      ?.focus();
  }, TID_TERMINAL);
  await browser.keys([command, "Enter"]);

  await browser.waitUntil(
    () =>
      browser.execute(
        (terminalTestId, marker, expectedPath) => {
          const text =
            document.querySelector<HTMLElement>(`[data-testid="${terminalTestId}"] .xterm-rows`)
              ?.textContent ?? "";
          return text.includes(marker) && text.includes(expectedPath) && text.includes("Linux");
        },
        TID_TERMINAL,
        TERMINAL_MARKER,
        workspacePath,
      ),
    {
      timeout: 60_000,
      interval: 250,
      timeoutMsg: `${CASE_MARKER}: Terminal did not show the remote cwd/system marker`,
    },
  );

  await clickTestIdByDom(TID_WORKSPACE_FILE_TREE_REFRESH_BUTTON, {
    timeoutMsg: `${CASE_MARKER}: File tree refresh button is not clickable`,
  });
  await waitForWorkspaceFileTreeRow(`${workspacePath}/terminal-created.txt`);
}

async function assertRemoteGitStatus(): Promise<void> {
  let addTriggerClicked = false;
  for (const trigger of await $$("[data-side-pane-add-tab-trigger]")) {
    if (await trigger.isDisplayed()) {
      await trigger.click();
      addTriggerClicked = true;
      break;
    }
  }
  expect(addTriggerClicked).toBe(true);

  // The new tab page has replaced the old drop-down menu; entering from the real review card, you can no longer find retired menuitems.
  const reviewItem = $('[data-side-pane-open-tab-item="review"]');
  await reviewItem.waitForClickable({ timeout: 30_000 });
  await reviewItem.click();
  await waitForTestIdByDom(TID_GIT_PANE, {
    timeout: 30_000,
    timeoutMsg: `${CASE_MARKER}: Git pane did not open`,
  });
  await browser.waitUntil(
    () =>
      browser.execute((gitPaneTestId) => {
        const pane = document.querySelector<HTMLElement>(`[data-testid="${gitPaneTestId}"]`);
        return (
          pane?.innerText.includes("README.txt") && pane.innerText.includes("terminal-created.txt")
        );
      }, TID_GIT_PANE),
    {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: Git pane did not show remote unstaged files`,
    },
  );
}

async function clickWorkspaceFileTreeRow(path: string): Promise<void> {
  const rowTestId = testId(TID_WORKSPACE_FILE_TREE_ROW, path);
  await browser.waitUntil(
    () =>
      browser.execute((currentTestId) => {
        const row = Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).find(
          (candidate) => candidate.dataset.testid === currentTestId,
        );
        row?.click();
        return Boolean(row);
      }, rowTestId),
    {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: File tree has no target row ${path}`,
    },
  );
}

async function waitForWorkspaceFileTreeRow(path: string): Promise<void> {
  await browser.waitUntil(
    () =>
      browser.execute(
        (currentTestId) =>
          Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).some(
            (candidate) => candidate.dataset.testid === currentTestId,
          ),
        testId(TID_WORKSPACE_FILE_TREE_ROW, path),
      ),
    {
      timeout: 30_000,
      timeoutMsg: `${CASE_MARKER}: File tree did not show the new remote file ${path}`,
    },
  );
}

function isCaseFixturePath(value: string, workspaceRoot: string): boolean {
  return (
    posix.dirname(value) === posix.join(workspaceRoot, ".pixcode-e2e") &&
    /^ssh-p0-dev-\d+$/u.test(posix.basename(value))
  );
}
