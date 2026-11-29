import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { TID_TASK_ITEM, testId } from "@pixcode/shared/test-ids";
import {
  clickV4Stop,
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

async function readQueryCounts() {
  const directory = await browser.electron.execute(() => process.env.PIXCODE_E2E_RUNTIME_LOG_DIR!);
  const logs = await Promise.all(
    (await readdir(directory))
      .filter((name) => name.endsWith(".log"))
      .map((name) => readFile(join(directory, name), "utf8")),
  );
  const text = logs.join("\n");
  const count = (method: string) => text.split(`[rpc:call] ${method} OK (`).length - 1;
  return { list: count("window-controller.listTaskList"), tree: count("project.readTree") };
}

describe("TSL40: Complete desktop continuous output without repeatedly reading the sidebar directory", () => {
  it("There is zero re-checking of the active window, Stop and the actual name change are still synchronized", async function () {
    this.timeout(120_000);
    await prepareV4ConversationE2E();
    await sendV4Prompt("E2E_SLOW_STREAM E2E_SIDEBAR_ACTIVITY_REFRESH");
    await waitForV4TimelineContaining("ACTIVITY_02", 45_000);
    const taskId = (await getV4PaneSnapshot()).sessionId;
    expect(taskId && taskId !== "draft").toBeTruthy();
    const selector = `[data-testid="${testId(TID_TASK_ITEM, taskId!)}"]`;
    await $(selector).waitForDisplayed();
    // Counting after actual output and persisted lines have been seen; test does not rely on optional automatic header sidecar.
    expect(await $(selector).getText()).toContain("E2E_SIDEBAR_ACTIVITY_REFRESH");
    const before = await readQueryCounts();
    expect(before.list).toBeGreaterThan(0);
    expect(before.tree).toBeGreaterThan(0);
    await waitForV4TimelineContaining("ACTIVITY_29", 30_000);
    const after = await readQueryCounts();
    await writeFile(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "sidebar-query-counts.json"),
      JSON.stringify({ before, after }),
    );
    expect(after).toEqual(before);
    await clickV4Stop();
    await waitForV4Pane((pane) => !pane.canStop, "Stop did not complete", 30_000);
    await browser.waitUntil(async () => !(await $(selector).$("svg.animate-spin").isExisting()));
    await $(selector).click({ button: "right" });
    const rename = $(
      // The Chinese selector label below matches the zh-CN locale resource.
      '//*[@role="menuitem" and (normalize-space(.)="重命名任务" or normalize-space(.)="Rename task")]',
    );
    await rename.waitForDisplayed();
    await rename.click();
    const input = $('[role="dialog"] input');
    await input.waitForDisplayed();
    await input.setValue("E2E_ACTIVITY_RENAMED");
    await input.addValue("\uE007");
    await browser.waitUntil(async () =>
      (await $(selector).getText()).includes("E2E_ACTIVITY_RENAMED"),
    );
    await browser.saveScreenshot(
      join(process.env.PIXCODE_E2E_ARTIFACT_DIR!, "sidebar-activity-renamed.png"),
    );
  });
});
