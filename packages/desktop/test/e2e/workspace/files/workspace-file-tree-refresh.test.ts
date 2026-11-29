import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  TID_PREVIEW_PANE,
  TID_WORKSPACE_FILE_TREE_PANEL,
  TID_WORKSPACE_FILE_TREE_REFRESH_BUTTON,
  TID_WORKSPACE_FILE_TREE_ROW,
  testId,
} from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  clickTestIdByDom,
  waitForDefaultWorkspaceReady,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";
import { openProjectFileTree } from "#e2e/helpers/project-sidebar";

const TREE_DIR = join(DEFAULT_WORKSPACE, "e2e-file-tree-refresh");
const OLD_FILE = join(TREE_DIR, "old-name.txt");
const RENAMED_FILE = join(TREE_DIR, "renamed-name.txt");
const WATCHED_FILE = join(TREE_DIR, "watcher-created.txt");

describe("Workspace file tree refresh E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
    await rm(TREE_DIR, { recursive: true, force: true });
  });

  it("Clicking refresh after renaming will update the loaded subdirectory, and the new files will appear in the file tree in real time.", async function () {
    this.timeout(150000);

    await rm(TREE_DIR, { recursive: true, force: true });
    await waitForDefaultWorkspaceReady();
    await assertTaskListScrollMask();
    await mkdir(TREE_DIR, { recursive: true });
    await writeFile(OLD_FILE, "old file", "utf-8");

    // The file tree has been moved to the right label; the left navigation remains available and no longer waits for the displacement animation of the decommissioned sidebar.
    await openWorkspaceFileTree();
    await expect($('[data-project-sidebar-panel="navigation"]')).toBeDisplayed();
    const activeFileTab = $('[data-side-pane-tab-id][data-state="active"]');
    await activeFileTab.moveTo();
    await activeFileTab.$("button[aria-label]").click();
    await $(`[data-testid="${TID_WORKSPACE_FILE_TREE_PANEL}"]`).waitForExist({ reverse: true });
    await expect($('[data-project-sidebar-panel="navigation"]')).toBeDisplayed();
    await openWorkspaceFileTree();
    await clickWorkspaceFileTreeRow(TREE_DIR);
    await waitForWorkspaceFileTreeRow(OLD_FILE);

    await clickWorkspaceFileTreeRow(TREE_DIR);
    await waitForWorkspaceFileTreeRowMissing(OLD_FILE);
    await rename(OLD_FILE, RENAMED_FILE);
    await clickTestIdByDom(TID_WORKSPACE_FILE_TREE_REFRESH_BUTTON, {
      timeoutMsg: "File tree refresh button is not clickable",
    });

    await clickWorkspaceFileTreeRow(TREE_DIR);
    await waitForWorkspaceFileTreeRow(RENAMED_FILE);
    await waitForWorkspaceFileTreeRowMissing(OLD_FILE);

    await clickWorkspaceFileTreeRow(RENAMED_FILE);
    await waitForTestIdByDom(TID_PREVIEW_PANE, {
      timeoutMsg: "The renamed file did not open in preview as expected",
    });

    await writeFile(WATCHED_FILE, "created by watcher", "utf-8");
    await waitForWorkspaceFileTreeRow(WATCHED_FILE, {
      timeout: 15000,
      timeoutMsg:
        "After adding a file to a loaded directory, the file tree did not refresh in real time through the watcher",
    });
  });
});

async function openWorkspaceFileTree() {
  // Reason for fix: workspace action is only mounted after hover/focus on the entire line.
  await openProjectFileTree(DEFAULT_WORKSPACE, {
    timeoutMsg: "Workspace file tree entry was not found",
  });
  await waitForTestIdByDom(TID_WORKSPACE_FILE_TREE_PANEL, {
    timeoutMsg: "File tree panel did not open",
  });
}

async function clickWorkspaceFileTreeRow(path: string) {
  await browser.waitUntil(
    async () =>
      browser.execute(
        (rowTestId) => {
          const row = Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).find(
            (element) => element.dataset.testid === rowTestId,
          );
          if (!row) {
            return false;
          }
          row.click();
          return true;
        },
        testId(TID_WORKSPACE_FILE_TREE_ROW, path),
      ),
    {
      timeout: 10000,
      timeoutMsg: `File tree has no clickable row: ${path}`,
    },
  );
}

async function waitForWorkspaceFileTreeRow(
  path: string,
  options: { timeout?: number; timeoutMsg?: string } = {},
) {
  const { timeout = 10000, timeoutMsg = `File tree did not show the target path: ${path}` } =
    options;
  await browser.waitUntil(
    async () =>
      browser.execute(
        (rowTestId) =>
          Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).some(
            (element) => element.dataset.testid === rowTestId,
          ),
        testId(TID_WORKSPACE_FILE_TREE_ROW, path),
      ),
    { timeout, timeoutMsg },
  );
}

async function waitForWorkspaceFileTreeRowMissing(path: string) {
  const rowTestId = testId(TID_WORKSPACE_FILE_TREE_ROW, path);
  await browser.waitUntil(
    async () =>
      browser.execute(
        (currentRowTestId) =>
          !Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).some(
            (element) => element.dataset.testid === currentRowTestId,
          ),
        rowTestId,
      ),
    {
      timeout: 10000,
      timeoutMsg: `File tree still shows the old renamed path: ${path}`,
    },
  );
}

async function assertTaskListScrollMask() {
  const selector = '[data-project-sidebar-panel="navigation"] [data-scroll-mask]';
  const previousStyle = await browser.execute((query) => {
    const viewport = document.querySelector<HTMLElement>(query);
    if (!viewport) throw new Error("The task list does not use the scroll fade container");
    const style = viewport.getAttribute("style");
    viewport.style.flex = "none";
    viewport.style.height = "40px";
    viewport.scrollTop = 0;
    viewport.dispatchEvent(new Event("scroll"));
    return style;
  }, selector);
  const assertMask = async (mask: string) => {
    await browser.waitUntil(
      () =>
        browser.execute(
          (query, expected) => {
            const viewport = document.querySelector<HTMLElement>(query);
            return (
              viewport?.dataset.scrollMask === expected &&
              (expected === "none"
                ? getComputedStyle(viewport).maskImage === "none"
                : getComputedStyle(viewport!).maskImage.includes("linear-gradient"))
            );
          },
          selector,
          mask,
        ),
      { timeout: 5000, timeoutMsg: `The task list mask did not change to ${mask}` },
    );
  };
  try {
    await assertMask("bottom");
    await browser.execute((query) => {
      const viewport = document.querySelector<HTMLElement>(query)!;
      viewport.scrollTop = (viewport.scrollHeight - viewport.clientHeight) / 2;
      viewport.dispatchEvent(new Event("scroll"));
    }, selector);
    await assertMask("both");
    await browser.execute((query) => {
      const viewport = document.querySelector<HTMLElement>(query)!;
      viewport.scrollTop = viewport.scrollHeight;
      viewport.dispatchEvent(new Event("scroll"));
    }, selector);
    await assertMask("top");
    await browser.execute((query) => {
      const viewport = document.querySelector<HTMLElement>(query)!;
      viewport.style.height = `${viewport.scrollHeight + 20}px`;
    }, selector);
    await assertMask("none");
  } finally {
    await browser.execute(
      (query, style) => {
        const viewport = document.querySelector<HTMLElement>(query)!;
        if (style === null) viewport.removeAttribute("style");
        else viewport.setAttribute("style", style);
        viewport.scrollTop = 0;
        viewport.dispatchEvent(new Event("scroll"));
      },
      selector,
      previousStyle,
    );
  }
}
