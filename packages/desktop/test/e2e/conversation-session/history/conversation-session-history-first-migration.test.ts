import { readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { TID_V4_COMPOSER_INPUT, TID_V4_COMPOSER_SEND } from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  setInputValueByTestIdDom,
  waitForWorkspaceApp,
} from "#e2e/helpers/desktop-app";
import {
  selectV4TaskById,
  waitForV4TimelineContaining,
  waitForV4AssistantMessageContaining,
} from "#e2e/helpers/v4-conversation";
import {
  HISTORY_FIRST_SESSION,
  HISTORY_FIRST_TEXT,
} from "#e2e/helpers/session-history-first-fixture";

const root = join(DEFAULT_WORKSPACE, ".pixcode", "history-first-e2e");

describe("HF04: Old title migration and historical first frame boundary", () => {
  after(async () => {
    await writeFile(join(root, "release"), "release").catch(() => undefined);
    await clearAppData();
  });

  it("The title handover that arrives first does not block the history, and is only restored once after release and the migration is completed.", async function () {
    this.timeout(120_000);
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30_000);
    // First observe the migration startup hook, and then open the task to ensure that it is not an ordinary historical scenario where the subscription arrives first.
    await browser.waitUntil(
      async () => (await readFile(join(root, "entered"), "utf8").catch(() => "")) === "entered",
      { timeout: 30_000, timeoutMsg: "Legacy title handoff did not start cold restore" },
    );
    const cli = new DatabaseSync(join(homedir(), ".pixcode", "cli", "db", "db.sqlite"), {
      readOnly: true,
    });
    const host = new DatabaseSync(join(homedir(), ".pixcode", "v2", "tasks-index.sqlite"), {
      readOnly: true,
    });
    try {
      expect(
        cli.prepare("SELECT title FROM session WHERE id = ?").get(HISTORY_FIRST_SESSION)?.title,
      ).toBe("E2E_BEFORE_TITLE_HANDOFF");
      expect(
        Number(
          host
            .prepare("SELECT handoff_pending FROM tasks WHERE task_id = ?")
            .get(HISTORY_FIRST_SESSION)?.handoff_pending,
        ) & 2,
      ).toBe(2);
      await selectV4TaskById(HISTORY_FIRST_SESSION);
      await waitForV4TimelineContaining(HISTORY_FIRST_TEXT, 30_000);
      await setInputValueByTestIdDom(
        TID_V4_COMPOSER_INPUT,
        "E2E_HISTORY_FIRST_MIGRATION retained draft",
      );
      expect(await $(`[data-testid="${TID_V4_COMPOSER_SEND}"]`).isEnabled()).toBe(false);
      await writeFile(join(root, "release"), "release");
      await browser.waitUntil(
        async () => await $(`[data-testid="${TID_V4_COMPOSER_SEND}"]`).isEnabled(),
        { timeout: 30_000, timeoutMsg: "Migration scenario initialization did not complete" },
      );
      await browser.waitUntil(
        () =>
          cli.prepare("SELECT title FROM session WHERE id = ?").get(HISTORY_FIRST_SESSION)
            ?.title === "E2E_HISTORY_FIRST" &&
          (Number(
            host
              .prepare("SELECT handoff_pending FROM tasks WHERE task_id = ?")
              .get(HISTORY_FIRST_SESSION)?.handoff_pending,
          ) &
            2) ===
            0,
        { timeout: 30_000, timeoutMsg: "Title or legacy intent flags did not finish handoff" },
      );
      expect(await $(`[data-testid="${TID_V4_COMPOSER_INPUT}"]`).getText()).toContain(
        "retained draft",
      );
      expect((await readFile(join(root, "attempts"), "utf8")).trim().split("\n")).toHaveLength(1);
      await $(`[data-testid="${TID_V4_COMPOSER_SEND}"]`).click();
      await waitForV4AssistantMessageContaining("HISTORY_FIRST_MIGRATION_OK", 30_000);
    } finally {
      cli.close();
      host.close();
    }
  });
});
