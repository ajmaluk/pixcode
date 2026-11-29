import { basename as posixBasename } from "node:path/posix";
import { basename as win32Basename } from "node:path/win32";
import {
  TID_COMPOSER_WORKSPACE_TRIGGER,
  TID_TASK_ITEM,
  TID_V4_COMPOSER_INPUT,
  TID_V4_SESSION_PANE,
  TID_VIRTUAL_PROJECT_CREATE_TASK,
  TID_VIRTUAL_PROJECT_FILES,
  TID_VIRTUAL_PROJECT_MENU,
  TID_VIRTUAL_PROJECT_ROW,
  TID_VIRTUAL_PROJECT_TOGGLE,
  TID_WORKSPACE_FILE_TREE_PANEL,
  testId,
  virtualProjectActionTestId,
} from "@pixcode/shared/test-ids";

/** Start real item drag and drop; caller continues to verify and cancel via Escape / releaseActions. */
export async function startProjectPointerDrag(selector: string) {
  await browser.releaseActions();
  const position = await browser.execute((query) => {
    const rect = document.querySelector(query)!.getBoundingClientRect();
    return {
      x: Math.round(rect.left + 14),
      y: Math.round(rect.top + rect.height / 2),
      top: rect.top,
    };
  }, selector);
  await browser.performActions([
    {
      type: "pointer",
      id: "project-drag",
      parameters: { pointerType: "mouse" },
      actions: [
        { type: "pointerMove", x: position.x, y: position.y, duration: 0 },
        { type: "pointerDown", button: 0 },
        { type: "pointerMove", x: position.x, y: position.y + 8, duration: 0 },
      ],
    },
  ]);
  // Events that cross the threshold are only responsible for activating the sensor; waiting for the owner's status before sending the second displacement to avoid zero displacement caused by event merging.
  await browser.waitUntil(async () => (await $(selector).getAttribute("aria-pressed")) === "true", {
    timeout: 5000,
    timeoutMsg: "Project drag was not activated",
  });
  await browser.performActions([
    {
      type: "pointer",
      id: "project-drag",
      parameters: { pointerType: "mouse" },
      actions: [{ type: "pointerMove", x: position.x, y: position.y + 24, duration: 0 }],
    },
  ]);
  return position;
}

/**
 * Project sidebar E2E positioning helper.
 *
 * 2026-09 After the reconstruction of the virtual project, the sidebar no longer renders the real directory node (old TID_WORKSPACE_ITEM).
 * The old workspace is migrated to "the same list root project" for the first time: project name = directory basename
 * (Same rules as packages/services/src/project-storage/migrate-projects.ts),
 * Project `<section>` with data-project-id / data-project-name. Here, the positioning is uniformly based on the project name.
 * The workspace basenames of E2E fixtures are unique to each other (PixCodeProject, PassiveWorkspace-01…).
 */
export function projectNameForWorkspace(workspacePath: string): string {
  return (
    (workspacePath.includes("\\") ? win32Basename(workspacePath) : posixBasename(workspacePath)) ||
    workspacePath
  );
}

export function projectSectionSelector(workspacePath: string): string {
  return `[data-project-id][data-project-name=${JSON.stringify(projectNameForWorkspace(workspacePath))}]`;
}

export function projectRowSelector(workspacePath: string): string {
  return `${projectSectionSelector(workspacePath)} [data-testid="${TID_VIRTUAL_PROJECT_ROW}"]`;
}

interface WaitOptions {
  timeout?: number;
  timeoutMsg?: string;
}

async function projectRowExists(workspacePath: string): Promise<boolean> {
  try {
    return await browser.execute(
      (selector) => Boolean(document.querySelector(selector)),
      projectRowSelector(workspacePath),
    );
  } catch {
    // During renderer reload, WebDriver will briefly lose execution context and be treated as not ready.
    return false;
  }
}

export async function waitForProjectRow(
  workspacePath: string,
  {
    timeout = 30_000,
    timeoutMsg = `Sidebar did not show the project: ${workspacePath}`,
  }: WaitOptions = {},
): Promise<void> {
  await browser.waitUntil(() => projectRowExists(workspacePath), {
    timeout,
    interval: 100,
    timeoutMsg,
  });
}

export async function waitForProjectRowGone(
  workspacePath: string,
  {
    timeout = 30_000,
    timeoutMsg = `Project is still in the sidebar after removal: ${workspacePath}`,
  }: WaitOptions = {},
): Promise<void> {
  await browser.waitUntil(async () => !(await projectRowExists(workspacePath)), {
    timeout,
    interval: 100,
    timeoutMsg,
  });
}

/** Wait for all project rows corresponding to a group of workspaces to appear in the sidebar (start recovery/first migration completed). */
export async function waitForRestoredProjects(
  workspacePaths: string[],
  timeout = 30_000,
): Promise<void> {
  await browser.waitUntil(
    async () => {
      for (const workspacePath of workspacePaths) {
        if (!(await projectRowExists(workspacePath))) return false;
      }
      return true;
    },
    {
      timeout,
      interval: 250,
      timeoutMsg: `${workspacePaths.length} restored workspaces did not all appear in the project sidebar`,
    },
  );
}

async function readProjectExpanded(workspacePath: string): Promise<boolean> {
  return browser.execute(
    (selector, toggleTestId) =>
      document
        .querySelector(selector)
        ?.querySelector(`[data-testid="${toggleTestId}"]`)
        ?.getAttribute("aria-expanded") === "true",
    projectSectionSelector(workspacePath),
    TID_VIRTUAL_PROJECT_TOGGLE,
  );
}

/** Ensure item row is expanded (task list visible); corresponds to old ensureWorkspaceItemExpanded. */
export async function ensureProjectExpanded(
  workspacePath: string,
  timeout = 30_000,
): Promise<void> {
  await waitForProjectRow(workspacePath, { timeout });
  if (!(await readProjectExpanded(workspacePath))) {
    await clickProjectAction(workspacePath, TID_VIRTUAL_PROJECT_TOGGLE, {
      timeout: 15_000,
      timeoutMsg: `Sidebar project cannot be expanded: ${workspacePath}`,
    });
  }
  // Bug root cause: DOM click success in a slow rendering environment only means that the event has been dispatched, React in the project tree
  // Expansion submission may still occur in subsequent frames; uniformly wait for the final state of aria to prevent each case from searching for tasks in advance.
  await browser.waitUntil(() => readProjectExpanded(workspacePath), {
    timeout: 15_000,
    timeoutMsg: `Sidebar project did not finish expanding: ${workspacePath}`,
  });
}

/**
 * Move the pointer out of the item row to close the item details hover card.
 *
 * Reason for fix: Starting from 738c1488f1, local projects also have directory details hover cards. Project line operation walks DOM click,
 * The WebDriver pointer remains on the project row and the card remains open covering the right dialog area (such as the Composer mode selector),
 * Subsequent waitForClickable always fails. Real users will move the mouse after clicking; here, move the pointer to the blank space in the upper left corner of the viewport.
 */
export async function leaveProjectRowHover(): Promise<void> {
  await browser.performActions([
    {
      type: "pointer",
      id: "project-hover-leave",
      parameters: { pointerType: "mouse" },
      actions: [{ type: "pointerMove", origin: "viewport", x: 1, y: 1, duration: 0 }],
    },
  ]);
  await browser.releaseActions();
}

/** Real hover project line; hover operation area (File Tree/New Task/More) press hover to mount transparency. */
export async function hoverProjectRow(workspacePath: string, timeout = 15_000): Promise<void> {
  const row = $(projectRowSelector(workspacePath));
  await row.waitForDisplayed({
    timeout,
    timeoutMsg: `Sidebar has no hoverable project row: ${workspacePath}`,
  });
  await row.moveTo();
}

/** DOM click on a data-testid in the project section (toggle / files / create-task / menu...). */
export async function clickProjectAction(
  workspacePath: string,
  actionTestId: string,
  {
    timeout = 15_000,
    timeoutMsg = `Project ${workspacePath} has no clickable ${actionTestId}`,
  }: WaitOptions = {},
): Promise<void> {
  await browser.waitUntil(
    () =>
      browser.execute(
        (selector, targetTestId) => {
          const target = document
            .querySelector(selector)
            ?.querySelector<HTMLButtonElement>(`[data-testid="${targetTestId}"]`);
          if (!target || target.disabled) return false;
          target.click();
          return true;
        },
        projectSectionSelector(workspacePath),
        actionTestId,
      ),
    { timeout, interval: 100, timeoutMsg },
  );
}

/** Open the file tree panel of the project's main directory; corresponds to the old "hover workspace row → file tree button". */
export async function openProjectFileTree(
  workspacePath: string,
  { timeout = 15_000, timeoutMsg = "Project file tree entry was not found" }: WaitOptions = {},
): Promise<void> {
  await hoverProjectRow(workspacePath, timeout);
  await clickProjectAction(workspacePath, TID_VIRTUAL_PROJECT_FILES, { timeout, timeoutMsg });
  await leaveProjectRowHover();
  await browser.waitUntil(
    () =>
      browser.execute(
        (panelTestId) => Boolean(document.querySelector(`[data-testid="${panelTestId}"]`)),
        TID_WORKSPACE_FILE_TREE_PANEL,
      ),
    { timeout, timeoutMsg: "File tree panel did not open" },
  );
}

/** Initiate a new task draft from the project line (cwd = project main directory). */
export async function startDraftFromProject(
  workspacePath: string,
  options: { workspaceIdentity?: string } = {},
): Promise<void> {
  let workspaceIdentity = options.workspaceIdentity?.trim();
  let projectName = projectNameForWorkspace(workspacePath);
  if (!workspaceIdentity) {
    const project = $(projectSectionSelector(workspacePath));
    await project.waitForDisplayed({ timeout: 30_000 });
    workspaceIdentity =
      (await project.getAttribute("data-project-workspace-identity")) || undefined;
  }
  // The remote draft is stored according to the Source identity; when only transferring the directory, the identity is also read from the target project, and you cannot wait for a non-existent path key.
  const draftKey = workspaceIdentity || workspacePath;
  const previousDraftVersion = await browser.execute((key) => {
    const bridge = (
      window as unknown as {
        __pixcodeSessionStoreE2E?: {
          getState(): { workspaces: Record<string, { draftFocusVersion?: number }> };
        };
      }
    ).__pixcodeSessionStoreE2E;
    return bridge?.getState().workspaces[key]?.draftFocusVersion ?? 0;
  }, draftKey);
  if (workspaceIdentity) {
    // There can be projects with the same name and the same path across Sources; when explicit identity is used, it cannot fall to the first line of name matching.
    const project = $(`[data-project-workspace-identity=${JSON.stringify(workspaceIdentity)}]`);
    await project.waitForDisplayed({ timeout: 30_000 });
    // When reusing a remote server, the project name may be automatically appended with a name suffix; navigation is located by identity, and display assertions must read the real name.
    const actualProjectName = await project.getAttribute("data-project-name");
    if (!actualProjectName)
      throw new Error(`Remote project is missing a display name: ${workspaceIdentity}`);
    projectName = actualProjectName;
    await project.moveTo();
    await project.$(`[data-testid="${TID_VIRTUAL_PROJECT_CREATE_TASK}"]`).click();
  } else {
    await hoverProjectRow(workspacePath);
    await clickProjectAction(workspacePath, TID_VIRTUAL_PROJECT_CREATE_TASK, {
      timeoutMsg: `Project ${workspacePath} has no usable new-task entry`,
    });
  }
  await leaveProjectRowHover();
  // Merge adaptation: When switching projects, the exit animation will temporarily retain the old input box; only the navigation path will be sent to the old session.
  // Only the main pane is counted; side chat legally retains its own input box, and cannot require that there is only one input box left on the entire page.
  // Wait until the old input box in the main pane is removed, and then confirm the empty draft of the target item to prevent sending to the exit session.
  await browser.waitUntil(
    () =>
      browser.execute(
        (inputId, panePrefix, workspaceTriggerId, projectName, identity, key, previousVersion) => {
          const inputs = document.querySelectorAll(
            `[data-testid="${panePrefix}-workspace-main"] [data-testid="${inputId}"]`,
          );
          const pane = inputs[0]?.closest<HTMLElement>(`[data-testid^="${panePrefix}-"]`);
          const trigger = document.querySelector<HTMLElement>(
            `[data-testid="${workspaceTriggerId}"]`,
          );
          const activeIdentity = identity
            ? (
                window as Window & {
                  __pixcodeTabStoreE2E?: {
                    getState(): { activeWorkspaceIdentity?: string | null };
                  };
                }
              ).__pixcodeTabStoreE2E?.getState().activeWorkspaceIdentity
            : undefined;
          return (
            // Directory preparation is asynchronous; when the same project is already showing a draft, the old DOM cannot prove that this new creation has been submitted.
            ((
              window as unknown as {
                __pixcodeSessionStoreE2E?: {
                  getState(): { workspaces: Record<string, { draftFocusVersion?: number }> };
                };
              }
            ).__pixcodeSessionStoreE2E?.getState().workspaces[key]?.draftFocusVersion ?? 0) >
              previousVersion &&
            (!identity || activeIdentity === identity) &&
            inputs.length === 1 &&
            pane?.dataset.sessionId === "draft" &&
            trigger?.innerText.trim() === projectName
          );
        },
        TID_V4_COMPOSER_INPUT,
        TID_V4_SESSION_PANE,
        TID_COMPOSER_WORKSPACE_TRIGGER,
        projectName,
        workspaceIdentity,
        draftKey,
        previousDraftVersion,
      ),
    {
      timeout: 30_000,
      timeoutMsg: `The new-task input for project ${workspacePath} is not ready yet`,
    },
  );
}

/** Open the item line more menu and select the action (edit/pin/delete/remove-entry). */
export async function openProjectMenuAction(
  workspacePath: string,
  actionId: string,
  { timeout = 30_000 }: WaitOptions = {},
): Promise<void> {
  await hoverProjectRow(workspacePath, timeout);
  // Bug root cause: Radix DropdownMenu trigger relies on pointerdown gesture, element.click() only dispatches
  // The portal menu will not open when clicked; complete the pointer chain here.
  await browser.waitUntil(
    () =>
      browser.execute(
        (selector, menuTestId) => {
          const trigger = document
            .querySelector(selector)
            ?.querySelector<HTMLButtonElement>(`[data-testid="${menuTestId}"]`);
          if (!trigger || trigger.disabled) return false;
          trigger.dispatchEvent(
            new PointerEvent("pointerdown", {
              bubbles: true,
              cancelable: true,
              button: 0,
              pointerId: 1,
              pointerType: "mouse",
            }),
          );
          trigger.dispatchEvent(
            new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }),
          );
          trigger.click();
          return true;
        },
        projectSectionSelector(workspacePath),
        TID_VIRTUAL_PROJECT_MENU,
      ),
    { timeout, timeoutMsg: `Project ${workspacePath} did not show the More menu entry` },
  );
  const itemTestId = virtualProjectActionTestId(actionId);
  await browser.waitUntil(
    () =>
      browser.execute((targetTestId) => {
        const item = document.querySelector<HTMLElement>(`[data-testid="${targetTestId}"]`);
        if (!item || item.getAttribute("aria-disabled") === "true") return false;
        item.click();
        return true;
      }, itemTestId),
    { timeout: 15_000, timeoutMsg: `Project ${workspacePath} menu has no ${actionId} action` },
  );
}

export interface ProjectTaskRowState {
  active: boolean;
  error: boolean;
  exists: boolean;
  inProject: boolean;
  running: boolean;
}

/** Read whether the task line exists in the target project section and its display status. */
export async function readProjectTaskRowState(
  taskId: string,
  workspacePath: string,
  workspaceIdentity?: string,
): Promise<ProjectTaskRowState> {
  return browser.execute(
    (taskTestId, sectionSelector) => {
      const taskRow = Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).find(
        (element) => element.dataset.testid === taskTestId,
      );
      const section = document.querySelector(sectionSelector);
      return {
        active: taskRow?.classList.contains("bg-selected") ?? false,
        error: Boolean(taskRow?.querySelector('[data-error-indicator="true"]')),
        exists: Boolean(taskRow),
        inProject: Boolean(taskRow && section?.contains(taskRow)),
        running: Boolean(taskRow?.querySelector(".animate-spin")),
      };
    },
    testId(TID_TASK_ITEM, taskId),
    // The remote project display name can contain device information, and directory basename cannot be used to infer ownership; priority is given to matching stable identities.
    workspaceIdentity
      ? `[data-project-id][data-project-workspace-identity=${JSON.stringify(workspaceIdentity)}]`
      : projectSectionSelector(workspacePath),
  );
}

export async function waitForTaskRowInProject(
  taskId: string,
  workspacePath: string,
  {
    timeout = 30_000,
    timeoutMsg = `task ${taskId} did not appear under project ${workspacePath}`,
  }: WaitOptions = {},
): Promise<void> {
  await waitForProjectRow(workspacePath, { timeout });
  await browser.waitUntil(
    async () => {
      // When the remote project is offline, toggle is disabled and the task list is not rendered; only best-effort expansion is done here.
      // The appearance of the task line itself serves as the criterion for the host to come back online and the task to return to its location.
      if (!(await readProjectExpanded(workspacePath))) {
        await browser.execute(
          (selector, toggleTestId) => {
            const toggle = document
              .querySelector(selector)
              ?.querySelector<HTMLButtonElement>(`[data-testid="${toggleTestId}"]`);
            if (toggle && !toggle.disabled) toggle.click();
          },
          projectSectionSelector(workspacePath),
          TID_VIRTUAL_PROJECT_TOGGLE,
        );
      }
      const state = await readProjectTaskRowState(taskId, workspacePath);
      return state.exists && state.inProject && !state.error;
    },
    { timeout, interval: 250, timeoutMsg },
  );
}

/** The remote identity comes from the project line, there is no longer a Host wrapping layer. */
export async function readRemoteHostIdForProject(workspacePath: string): Promise<string | null> {
  return browser.execute(
    (selector) => document.querySelector(selector)?.getAttribute("data-project-host") ?? null,
    projectSectionSelector(workspacePath),
  );
}

/** Device connection operations are located in the item line menu and are still handed over to the same Host connection port. */
export async function clickRemoteHostConnect(
  workspacePath: string,
  options: WaitOptions = {},
): Promise<void> {
  await openProjectMenuAction(workspacePath, "connect", options);
}

/** Only replace the user selection of the system pop-up window and retain the real multi-directory link of renderer → preload → main. */
export async function selectNativeProjectDirectories(paths: string[]) {
  const picker = await browser.electron.mock("dialog", "showOpenDialog");
  try {
    await picker.mockResolvedValueOnce({ canceled: paths.length === 0, filePaths: paths });
    await $('[data-testid="virtual-project-browse"]').click();
    await expect(picker).toHaveBeenCalledWith({
      properties: ["openDirectory", "createDirectory", "multiSelections"],
    });
    await $('[data-testid="virtual-project-save"]').waitForEnabled();
    expect(await $('[data-testid="virtual-project-directory-browser"]').isExisting()).toBe(false);
    for (const path of paths) {
      await $(
        `[data-testid="virtual-project-root-name"][title=${JSON.stringify(path)}]`,
      ).waitForDisplayed();
    }
  } finally {
    await picker.mockRestore();
  }
}

/** The remote directory is browsed by the host and does not use the local system file selector. */
export async function selectRemoteProjectDirectory(path: string) {
  if (!(await $('[data-testid="virtual-project-directory-browser"]').isDisplayed()))
    await $('[data-testid="virtual-project-browse"]').click();
  const picker = $('[data-testid="virtual-project-directory-browser"]');
  const input = picker.$('input[type="text"]');
  await input.waitForDisplayed();
  await browser.waitUntil(async () => Boolean(await input.getValue()));
  await browser.execute((value) => {
    const element = document.querySelector<HTMLInputElement>(
      '[data-testid="virtual-project-directory-browser"] input[type="text"]',
    )!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  }, path);
  await input.click();
  await browser.keys("Enter");
  const select = picker.$(
    // zh-CN locale copy: the button selector accepts the localized zh-CN label.
    './/button[normalize-space(.)="选择文件夹" or normalize-space(.)="Choose folder"]',
  );
  await select.waitForEnabled();
  await select.click();
  await picker.waitForExist({ reverse: true });
  await $(
    `[data-testid="virtual-project-root-name"][title=${JSON.stringify(path)}]`,
  ).waitForDisplayed();
}
