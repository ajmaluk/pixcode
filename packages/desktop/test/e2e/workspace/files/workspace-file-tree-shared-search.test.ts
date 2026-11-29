import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  TID_PREVIEW_PANE,
  TID_WORKSPACE_FILE_TREE_PANEL,
  TID_WORKSPACE_FILE_TREE_ROW,
  testId,
} from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  waitForDefaultWorkspaceReady,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";
import { openProjectFileTree } from "#e2e/helpers/project-sidebar";
import { reloadElectronSessionPreservingBrowserProfile } from "#e2e/helpers/e2e-electron-reload";

const CASE_ROOT = join(DEFAULT_WORKSPACE, "E2E_FILE_TREE_SHARED_SEARCH");
const JAVA_DIRECTORY = join(CASE_ROOT, "src", "main", "java", "com", "example", "user");
const JAVA_FILE = join(JAVA_DIRECTORY, "UserProfileService.java");

describe("Workspace file tree share search E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
    await rm(CASE_ROOT, { recursive: true, force: true });
  });

  it("Unexpanded deep Java files can be hit and opened for preview via the file tree search on the left", async function () {
    this.timeout(150000);

    await rm(CASE_ROOT, { recursive: true, force: true });
    await mkdir(JAVA_DIRECTORY, { recursive: true });
    await writeFile(
      JAVA_FILE,
      "package com.example.user;\npublic final class UserProfileService {}\n",
      "utf-8",
    );

    await waitForDefaultWorkspaceReady();
    await openWorkspaceFileTree();
    await typeWorkspaceFileTreeSearch("UserProfileService");
    await waitForWorkspaceFileTreeRow(JAVA_FILE);
    await clickWorkspaceFileTreeRow(JAVA_FILE);
    await waitForTestIdByDom(TID_PREVIEW_PANE, {
      timeoutMsg: "Clicking a file tree search result did not open PreviewPane",
    });
    await toggleFileNavigation(true);
    await browser.waitUntil(
      async () =>
        browser.execute(
          (treeId, previewId) => {
            const trees = Array.from(
              document.querySelectorAll<HTMLElement>(`[data-testid="${treeId}"]`),
            );
            return trees.some((tree) => {
              const pane = tree.closest("[data-file-manager-pane]");
              const preview = pane?.querySelector<HTMLElement>(`[data-testid="${previewId}"]`);
              if (!preview) return false;
              const treeBounds = tree.getBoundingClientRect();
              const previewBounds = preview.getBoundingClientRect();
              return (
                treeBounds.width > 0 &&
                previewBounds.width > 0 &&
                treeBounds.right <= previewBounds.left
              );
            });
          },
          TID_WORKSPACE_FILE_TREE_PANEL,
          TID_PREVIEW_PANE,
        ),
      {
        timeout: 10000,
        timeoutMsg: "The file tree should be shown to the left of the file preview",
      },
    );
  });

  it("After clicking on the deep directory in the search results, you will return to the tree state and expand the positioning level by level.", async function () {
    this.timeout(150000);

    await rm(CASE_ROOT, { recursive: true, force: true });
    await mkdir(JAVA_DIRECTORY, { recursive: true });
    await writeFile(
      JAVA_FILE,
      "package com.example.user;\npublic final class UserProfileService {}\n",
      "utf-8",
    );

    await waitForDefaultWorkspaceReady();
    await openWorkspaceFileTree();
    await typeWorkspaceFileTreeSearch("com/example/user");
    await waitForWorkspaceFileTreeRow(JAVA_DIRECTORY);
    await clickWorkspaceFileTreeRow(JAVA_DIRECTORY);
    await waitForWorkspaceFileTreeSearchValue("");
    await waitForWorkspaceFileTreeRow(JAVA_DIRECTORY);
    await waitForWorkspaceFileTreeRow(JAVA_FILE);
  });

  it("After explicitly collapsing the directory, other files and app restarts will inherit the same workspace preference.", async function () {
    this.timeout(240000);

    const secondFile = join(CASE_ROOT, "src", "main", "java", "NavigationPreference.java");
    await mkdir(JAVA_DIRECTORY, { recursive: true });
    await writeFile(JAVA_FILE, "public final class UserProfileService {}\n", "utf-8");
    await writeFile(secondFile, "public final class NavigationPreference {}\n", "utf-8");

    // The search index has been established in the previous use case; read the newly created file in this example after restarting to avoid relying on the index refresh timing.
    await reloadElectronSessionPreservingBrowserProfile(browser);

    await waitForDefaultWorkspaceReady();
    await openFileFromCommandCenter("UserProfileService.java");
    await toggleFileNavigation(false);
    await openFileFromCommandCenter("NavigationPreference.java");
    await waitForFileNavigationExpanded(false);

    // A blank new label cannot inherit the collapsed state, otherwise there will be no entry for selecting files.
    await $("[data-side-pane-add-tab-trigger]").click();
    const filesLauncher = $('[data-side-pane-open-tab-item="files"]');
    await filesLauncher.waitForDisplayed({ timeout: 10000 });
    await filesLauncher.click();
    await waitForFileNavigationExpanded(true);
    const highlight = await browser.execute(() => {
      const pane = Array.from(
        document.querySelectorAll<HTMLElement>("[data-file-manager-pane]"),
      ).find((element) => element.getClientRects().length > 0);
      const separator = pane?.querySelector<HTMLElement>('[role="separator"]');
      if (!separator) return null;
      const style = getComputedStyle(separator, "::after");
      return { top: style.top, bottom: style.bottom, radius: style.borderRadius };
    });
    expect(highlight).toEqual({ top: "0px", bottom: "0px", radius: "0px" });
    await mkdir(".e2e-artifacts", { recursive: true });
    await browser.saveScreenshot(".e2e-artifacts/file-manager-navigation.png");
    await openFileFromCommandCenter("NavigationPreference.java");
    await waitForFileNavigationExpanded(false);

    await reloadElectronSessionPreservingBrowserProfile(browser);
    await waitForDefaultWorkspaceReady(30000);
    await openFileFromCommandCenter("UserProfileService.java");
    await waitForFileNavigationExpanded(false);
  });
});

async function openFileFromCommandCenter(fileName: string) {
  await $('[data-testid="sidebar-search-open"]').click();
  const input = $('[role="dialog"] [cmdk-input]');
  await input.waitForDisplayed({ timeout: 10000 });
  await input.setValue(fileName);
  await browser.waitUntil(
    async () =>
      browser.execute((targetFileName) => {
        const item = Array.from(
          document.querySelectorAll<HTMLElement>('[role="dialog"] [cmdk-item]'),
        ).find((candidate) => candidate.textContent?.includes(targetFileName));
        item?.click();
        return Boolean(item);
      }, fileName),
    {
      timeout: 15000,
      timeoutMsg: `Command center did not find the file: ${fileName}`,
    },
  );
  await waitForTestIdByDom(TID_PREVIEW_PANE, {
    timeoutMsg: `Opening the file from command center did not show PreviewPane: ${fileName}`,
  });
}

async function readFileNavigationExpanded(): Promise<boolean | null> {
  return browser.execute(() => {
    const button = Array.from(
      document.querySelectorAll<HTMLButtonElement>(
        "[data-file-manager-pane] button[aria-expanded]",
      ),
    ).find((candidate) => candidate.getClientRects().length > 0);
    if (!button) return null;
    return button.getAttribute("aria-expanded") === "true";
  });
}

async function waitForFileNavigationExpanded(expected: boolean) {
  await browser.waitUntil(async () => (await readFileNavigationExpanded()) === expected, {
    timeout: 10000,
    timeoutMsg: `File navigation visibility did not change to: ${String(expected)}`,
  });
}

async function toggleFileNavigation(expanded: boolean) {
  const changed = await browser.execute((nextExpanded) => {
    const button = Array.from(
      document.querySelectorAll<HTMLButtonElement>(
        "[data-file-manager-pane] button[aria-expanded]",
      ),
    ).find((candidate) => candidate.getClientRects().length > 0);
    if (!button) return false;
    if ((button.getAttribute("aria-expanded") === "true") !== nextExpanded) {
      button.click();
    }
    return true;
  }, expanded);
  expect(changed).toBe(true);
  await waitForFileNavigationExpanded(expanded);
}

async function openWorkspaceFileTree() {
  const alreadyOpen = await browser.execute(
    (panelTestId) => Boolean(document.querySelector(`[data-testid="${panelTestId}"]`)),
    TID_WORKSPACE_FILE_TREE_PANEL,
  );
  // Reason for fix: The second case of the same spec will reuse the opened file tree; at this time, the workspace line may
  // If it is squeezed out of the viewport by the panel, if you continue to moveTo, out-of-bounds will be reported, and there is no need to click the entrance repeatedly.
  if (alreadyOpen) return;
  // Reason for fix: workspace action is only mounted after hover/focus on the entire line.
  await openProjectFileTree(DEFAULT_WORKSPACE, {
    timeoutMsg: "Workspace file tree entry was not found",
  });
  await waitForTestIdByDom(TID_WORKSPACE_FILE_TREE_PANEL, {
    timeoutMsg: "File tree panel did not open",
  });
}

async function typeWorkspaceFileTreeSearch(query: string) {
  await browser.waitUntil(
    async () =>
      browser.execute(
        (panelTestId, nextQuery) => {
          const panel = document.querySelector<HTMLElement>(`[data-testid="${panelTestId}"]`);
          const input = panel?.querySelector<HTMLInputElement>("input");
          if (!input) {
            return false;
          }
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
          setter?.call(input, nextQuery);
          input.dispatchEvent(new Event("input", { bubbles: true }));
          return true;
        },
        TID_WORKSPACE_FILE_TREE_PANEL,
        query,
      ),
    {
      timeout: 10000,
      timeoutMsg: "File tree search box is not editable",
    },
  );
}

async function waitForWorkspaceFileTreeSearchValue(expectedValue: string) {
  await browser.waitUntil(
    async () =>
      browser.execute(
        (panelTestId, currentExpectedValue) => {
          const panel = document.querySelector<HTMLElement>(`[data-testid="${panelTestId}"]`);
          const input = panel?.querySelector<HTMLInputElement>("input");
          return input?.value === currentExpectedValue;
        },
        TID_WORKSPACE_FILE_TREE_PANEL,
        expectedValue,
      ),
    {
      timeout: 10000,
      timeoutMsg: `File tree search box did not change to: ${expectedValue}`,
    },
  );
}

async function clickWorkspaceFileTreeRow(path: string) {
  const rowTestId = testId(TID_WORKSPACE_FILE_TREE_ROW, path);
  await browser.waitUntil(
    async () =>
      browser.execute((currentRowTestId) => {
        const row = Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).find(
          (element) => element.dataset.testid === currentRowTestId,
        );
        row?.click();
        return Boolean(row);
      }, rowTestId),
    {
      timeout: 10000,
      timeoutMsg: `File tree has no clickable row: ${path}`,
    },
  );
}

async function waitForWorkspaceFileTreeRow(path: string) {
  const rowTestId = testId(TID_WORKSPACE_FILE_TREE_ROW, path);
  await browser.waitUntil(
    async () =>
      browser.execute(
        (currentRowTestId) =>
          Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).some(
            (element) => element.dataset.testid === currentRowTestId,
          ),
        rowTestId,
      ),
    {
      timeout: 15000,
      timeoutMsg: `File tree search did not show the target path: ${path}`,
    },
  );
}
