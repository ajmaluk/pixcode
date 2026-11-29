import { formatPixCodeAgentProcessName } from "@pixcode/shared";
import { startDraftFromProject, waitForProjectRow } from "./project-sidebar.js";
import {
  countAgentProcessRows,
  listAgentProcessIdentities,
  waitForAgentProcessCount,
  type AgentProcessIdentity,
} from "./resource-manager.js";

export function pickWorkspacePaths(workspacePaths: string[], indexes: readonly number[]): string[] {
  return indexes.map((index) => {
    const workspacePath = workspacePaths[index];
    if (!workspacePath) {
      throw new Error(`workspace fixture is missing index=${index}`);
    }
    return workspacePath;
  });
}

export async function waitForActiveWorkspacePath(
  expectedWorkspacePath: string,
  timeout = 30_000,
): Promise<void> {
  await browser.waitUntil(
    async () => {
      try {
        return await browser.execute((expectedPath) => {
          const tabStore = (
            window as Window & {
              __pixcodeTabStoreE2E?: {
                getState?: () => { activeWorkspacePath?: string | null };
              };
            }
          ).__pixcodeTabStoreE2E;
          return tabStore?.getState?.().activeWorkspacePath === expectedPath;
        }, expectedWorkspacePath);
      } catch {
        // During renderer reload, WebDriver will briefly lose the execution context and continue to wait for the new page to mount the store.
        return false;
      }
    },
    {
      timeout,
      interval: 100,
      timeoutMsg: `active workspace did not converge to ${expectedWorkspacePath}`,
    },
  );
}

export { waitForRestoredProjects } from "./project-sidebar.js";

/**
 * Open a new task draft for the specified workspace from the sidebar. After the virtual project is reconstructed, the workspace is no longer a clickable directory.
 * node, but the project row with the same name; the "New Task" button of the project row is the explicit draft navigation entrance (cwd = main directory),
 * No more relying on the old "tuck, then unfold" gesture.
 */
export async function openWorkspaceDraftFromSidebar(workspacePath: string): Promise<void> {
  await waitForProjectRow(workspacePath, {
    timeout: 15_000,
    timeoutMsg: `Sidebar has no project for the dormant workspace: ${workspacePath}`,
  });
  await startDraftFromProject(workspacePath);
  await waitForActiveWorkspacePath(workspacePath);
}

export async function assertStableAgentSelection(
  allWorkspacePaths: string[],
  expectedWorkspacePaths: string[],
): Promise<AgentProcessIdentity[]> {
  await waitForAgentProcessCount(expectedWorkspacePaths.length);
  // The observation window spans at least one refresh cycle of the Process Monitor to avoid hitting only the instantaneous value before starting the storm.
  await browser.pause(1_500);

  const identities = await listAgentProcessIdentities();
  expect(identities).toHaveLength(expectedWorkspacePaths.length);

  const expected = new Set(expectedWorkspacePaths);
  const placeholderPrefix = formatPixCodeAgentProcessName("placeholder");
  for (const workspacePath of allWorkspacePaths) {
    const formatted = formatPixCodeAgentProcessName("placeholder", workspacePath);
    const workspaceNameSuffix = formatted.slice(placeholderPrefix.length);
    const actual = await countAgentProcessRows({ workspaceNameSuffix });
    expect(actual).toBe(expected.has(workspacePath) ? 1 : 0);
  }

  return identities;
}

/** After the old organization mode entrance is retired, all project-type use cases will uniformly select the project view. */
export async function selectTaskOrganizeMode(_labels: string[]): Promise<void> {
  // After being disconnected and then reconnected, clicking the switch again during the menu closing animation caused the menu to be closed in reverse; it was already in the project view and there was no need to make repeated selections.
  if (await $('[data-testid="project-section"]').isDisplayed()) return;
  await $('[data-testid="sidebar-view-menu"]').click();
  const item = $('[role="menuitemradio"][data-testid="sidebar-view-projects"]');
  // Menu state properties belong to the component implementation; wait for real item options to be actionable to avoid relying on removed data-state.
  await item.waitForClickable();
  await item.click();
  await item.waitForExist({ reverse: true });
  await $('[data-testid="project-section"]').waitForDisplayed();
}
