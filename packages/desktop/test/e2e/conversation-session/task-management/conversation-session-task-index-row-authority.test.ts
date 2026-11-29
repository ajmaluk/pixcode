import { TID_TASK_ITEM, testId } from "@pixcode/shared/test-ids";
import { DEFAULT_WORKSPACE, clearAppData, waitForWorkspaceApp } from "#e2e/helpers/desktop-app";
import {
  TASK_INDEX_ROW_AUTHORITY_MISSING_SUMMARY_ID,
  TASK_INDEX_ROW_AUTHORITY_MISSING_SUMMARY_TITLE,
  TASK_INDEX_ROW_AUTHORITY_TASK_IDS,
  TASK_INDEX_ROW_AUTHORITY_TOTAL,
} from "#e2e/helpers/task-list-row-authority-fixture";
import { ensureProjectExpanded, projectSectionSelector } from "#e2e/helpers/project-sidebar";

const CASE_TIMEOUT_MS = 120_000;

describe("TSL23: tasks-index is the Project persistent task row authority", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("Cold start sessions-index only displays 25 persistent tasks in pages when there is only one summary", async function () {
    this.timeout(CASE_TIMEOUT_MS);

    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 45_000);
    await ensureProjectExpanded(DEFAULT_WORKSPACE);
    await waitForAuthorityTaskCount(5, "Project first screen did not show the 5 tasks-index tasks");

    let visibleCount = await readAuthorityTaskIds().then((ids) => ids.length);
    while (visibleCount < TASK_INDEX_ROW_AUTHORITY_TOTAL) {
      const clicked = await clickWorkspaceShowMore();
      expect(clicked).toBe(true);
      const previousCount = visibleCount;
      await browser.waitUntil(
        async () => {
          visibleCount = await readAuthorityTaskIds().then((ids) => ids.length);
          return visibleCount > previousCount;
        },
        {
          timeout: 15_000,
          timeoutMsg: `Task count did not grow after clicking Show more in Project: previous=${previousCount}`,
        },
      );
    }

    const visibleTaskIds = await readAuthorityTaskIds();
    expect(visibleTaskIds).toHaveLength(TASK_INDEX_ROW_AUTHORITY_TOTAL);
    expect(new Set(visibleTaskIds).size).toBe(TASK_INDEX_ROW_AUTHORITY_TOTAL);
    expect(new Set(visibleTaskIds)).toEqual(new Set(TASK_INDEX_ROW_AUTHORITY_TASK_IDS));

    const missingSummaryRow = await browser.execute(
      (taskItemTestId) => {
        const row = document.querySelector<HTMLElement>(`[data-testid="${taskItemTestId}"]`);
        return {
          exists: Boolean(row),
          hasLoadingIndicator: Boolean(row?.querySelector(".animate-spin")),
          text: row?.textContent?.trim() ?? "",
        };
      },
      testId(TID_TASK_ITEM, TASK_INDEX_ROW_AUTHORITY_MISSING_SUMMARY_ID),
    );
    expect(missingSummaryRow.exists).toBe(true);
    expect(missingSummaryRow.text).toContain(TASK_INDEX_ROW_AUTHORITY_MISSING_SUMMARY_TITLE);
    // Bug root cause: The historical running history in tasks-index is just a persistent meta; there is no sessions-index
    // It cannot be interpreted as a spinner that is still running during real-time summarization.
    expect(missingSummaryRow.hasLoadingIndicator).toBe(false);
  });
});

async function waitForAuthorityTaskCount(expected: number, timeoutMsg: string) {
  await browser.waitUntil(async () => (await readAuthorityTaskIds()).length >= expected, {
    timeout: 45_000,
    timeoutMsg,
  });
}

function readAuthorityTaskIds(): Promise<string[]> {
  return browser.execute(
    (taskIds, taskItemPrefix) => {
      const visibleTestIds = new Set(
        Array.from(
          document.querySelectorAll<HTMLElement>(`[data-testid^="${taskItemPrefix}-"]`),
        ).map((element) => element.dataset.testid ?? ""),
      );
      return taskIds.filter((taskId) => visibleTestIds.has(`${taskItemPrefix}-${taskId}`));
    },
    TASK_INDEX_ROW_AUTHORITY_TASK_IDS,
    TID_TASK_ITEM,
  );
}

async function clickWorkspaceShowMore(): Promise<boolean> {
  // Pagination buttons now render text directly and old span queries are never found; click along the paging entry of the real project.
  const button = $(`${projectSectionSelector(DEFAULT_WORKSPACE)} [data-task-list-show-more]`);
  await button.waitForClickable({ timeout: 15000 });
  await button.click();
  return true;
}
