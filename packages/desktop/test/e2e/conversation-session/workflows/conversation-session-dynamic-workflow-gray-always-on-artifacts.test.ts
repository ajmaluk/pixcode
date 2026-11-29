import type { ChainablePromiseElement } from "webdriverio";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { TID_CHAT_WORKFLOW_RUN_DIGEST } from "@pixcode/shared";
import { clearAppData, pinE2ELocale } from "#e2e/helpers/desktop-app";
import { resolveE2ERuntimePath } from "#e2e/helpers/e2e-runtime-paths";
import {
  approveV4Permission,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";
import {
  getLatestUpstreamToolResultByToolCallId,
  getUpstreamRequestEvidence,
} from "#e2e/helpers/conversation-session-network";

// Workflow products (docs/dynamic-workflow/authoring.md "Artifacts: what the user keeps",
// docs/dynamic-workflow/presentation.md "The run pane" Section 5,
// docs/dynamic-workflow/transcript-and-notifications.md "The completion card" "Artifact tiles"):
// Runs initiated by three models in the same session.
// - A: Two versions of markdown (stopped with the world.run gate file in the middle) + a CSV file, markdown marked primary;
// - B: table/metrics/chart/board four boards, each feeding several reports, no primary;
// - C: An empty kanban board, a half table, and then declaring a kanban board with an empty column, the engine rejects it and a run error occurs.
//
// The file name contains `gray-always-on`: configure the mock gateway to issue alwaysOn according to the file name, and the workflow tool will be in the tool set.
// case-local Playback only determines the selection of the main model; true Skill, compile, confirm window,run Engine, product storage, signage journal
// Follow the product link with the notification. When run crosses the gate is determined by the gate file written by the use case, not timing.
const RUN_DIGEST = `[data-testid^="${TID_CHAT_WORKFLOW_RUN_DIGEST}"]`;
const NOTIFICATION_ROW = `div[data-testid^="chat-workflow-notification-row-"]`;
const RUN_A = "E2E artifact delivery";
const RUN_B = "E2E artifact board";
const RUN_C = "E2E artifact error";
// It is word-for-word consistent with the two versions of the text published in the script in the replay.
const NOTES_V1 = "# E2E notes v1\n\nE2E_DWK_NOTES_V1 First draft.\n";
const NOTES_V2 = "# E2E notes v2\n\nE2E_DWK_NOTES_V2 Final draft.\n";
const SCORES_CSV = "name,score\nalpha,90\nbeta,85\n";
const SCORES_PATH = resolveE2ERuntimePath("dwk-scores.csv");
const GATE_A = resolveE2ERuntimePath("dwk-gate-a");

const runIds: Record<"a" | "b" | "c", string> = { a: "", b: "", c: "" };

describe("Dynamic Workflow · Products", () => {
  before(async () => {
    await prepareV4ConversationE2E();
    // Assert Chinese copy: fixed interface language, does not follow the host system language (default English in the container).
    await pinE2ELocale("zh-CN");
    // `artifact.file` reads the file in the workspace: the use case first puts it into the Agent's workspace (`.pixcode-e2e/` is in the workspace).
    await mkdir(dirname(SCORES_PATH), { recursive: true });
    await writeFile(SCORES_PATH, SCORES_CSV);
    await rm(GATE_A, { force: true });
  });
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("DWK-01 The product bar in front of the gate only has the first version of notes; after completion, the completion card will be led by the main product row, CSV will be used as the index row, and the product tab will be opened from the row and index to see the title, category and text.", async function () {
    this.timeout(300000);
    const runId = await launchRun(
      "a",
      "E2E_DWK_A_START use a workflow to organize notes and the score table, then deliver them to me.",
    );
    const pills = `${digestOf(runId)} [data-testid="workflow-digest-artifact"]`;

    // Zhaqian: The first version has been released, and the run stops at world.run. The product strip contains one pill, version 1, and the version number is not written in the tail slot.
    await browser.waitUntil(async () => (await $$(pills).length) === 1, {
      timeout: 60000,
      timeoutMsg: "the artifact bar of the pre-gate run card did not show the first note version",
    });
    expect(await $(digestOf(runId)).getAttribute("data-workflow-run-status")).toBe("running");
    const firstPill = await $(pills);
    expect(await firstPill.getAttribute("data-artifact-id")).toBe("dwk-notes");
    expect(await firstPill.getAttribute("data-artifact-version")).toBe("1");
    expect(await textOf(firstPill)).toContain("E2E notes");
    await expect(firstPill.$('[data-testid="workflow-run-artifact-version"]')).not.toBeExisting();

    await openGate(GATE_A);
    await browser.waitUntil(
      async () =>
        (await $(digestOf(runId)).getAttribute("data-workflow-run-status")) === "completed",
      { timeout: 120000, timeoutMsg: "the run did not reach the completed state after release" },
    );
    // List order: primary first, then in release order.
    await browser.waitUntil(
      async () => (await readAttr(pills, "data-artifact-id")).join(",") === "dwk-notes,dwk-scores",
      {
        timeout: 30000,
        timeoutMsg:
          "the artifact bar did not have exactly the notes and score table after completion",
      },
    );

    await waitForV4AssistantMessageContaining("E2E_DWK_A_DIGESTED", 120000);
    await waitForV4Pane(
      (pane) => !pane.canStop,
      "the completion notification turn did not finish",
      60000,
    );

    // The completion notification line ends with the product pill of this run.
    const notification = await waitForNotificationRow("工作流已完成", RUN_A);
    await browser.waitUntil(
      async () =>
        (await notification.$$('[data-testid="workflow-notification-artifact-chip"]').length) === 2,
      {
        timeout: 30000,
        timeoutMsg: "the completion notification row did not carry the two artifact pills",
      },
    );

    // Complete card: main product row (preview box + title + description + "type·size"), and the other one is the index row.
    const card = await completionCard(RUN_A);
    await card.waitForExist({ timeout: 60000 });
    const row = await card.$('button[data-testid="workflow-completion-row"]');
    await row.waitForExist({ timeout: 30000 });
    expect(await row.getAttribute("data-artifact-id")).toBe("dwk-notes");
    expect(await textOf(row.$('[data-testid="workflow-artifact-row-title"]'))).toBe("E2E notes");
    expect(await textOf(row.$('[data-testid="workflow-artifact-row-description"]'))).toBe(
      "E2E description for both note versions",
    );
    const rowDetail = await textOf(row.$('[data-testid="workflow-artifact-row-detail"]'));
    expect(rowDetail).toContain("文档");
    expect(rowDetail).toContain(`${Buffer.byteLength(NOTES_V2)} B`);
    // The preview box draws the beginning of the latest version (markdown abbreviation), not the glyphs.
    await browser.waitUntil(
      async () =>
        (
          await textOf(
            card.$(
              '[data-testid="workflow-artifact-row-frame"] [data-testid="workflow-artifact-preview-body"][data-preview-mode="markdown"]',
            ),
          )
        ).includes("E2E_DWK_NOTES_V2"),
      {
        timeout: 30000,
        timeoutMsg:
          "the preview of the primary artifact row in the completion card did not draw the second version body",
      },
    );
    const lines = await card.$$('[data-testid="workflow-completion-line"]');
    expect(lines).toHaveLength(1);
    expect(await lines[0]!.getAttribute("data-artifact-id")).toBe("dwk-scores");
    expect(await textOf(lines[0]!)).toContain("E2E score table");
    // The details are "CSV · 28 B": the emblem and size are in their own spans and read separately.
    expect(await textOf(lines[0]!.$('[data-testid="workflow-run-artifact-badge"]'))).toBe("CSV");
    expect(await textOf(lines[0]!.$('[data-testid="workflow-run-artifact-bytes"]'))).toBe(
      `${Buffer.byteLength(SCORES_CSV)} B`,
    );
    await expect(card.$('[data-testid="workflow-completion-more"]')).not.toBeExisting();

    // Open the product tab from the main product row: title, type "Document", author description, markdown text.
    await domClick(row);
    const notesPane = await artifactPane("dwk-notes");
    await notesPane.waitForDisplayed({ timeout: 30000 });
    expect(await textOf(notesPane.$('[data-testid="workflow-artifact-title"]'))).toBe("E2E notes");
    expect(await textOf(notesPane.$("header"))).toContain("文档");
    expect(await textOf(notesPane.$("header"))).toContain("E2E description for both note versions");
    await waitForText(
      notesPane.$('[data-artifact-body="markdown"]'),
      "E2E_DWK_NOTES_V2",
      "the artifact tab did not draw the note body",
    );

    // run side panel: product area count 2; main product row first, remaining single column index; open CSV from index row.
    const pane = await openRunPaneFromCard(RUN_A, runId);
    expect(await pane.getAttribute("data-workflow-run-status")).toBe("completed");
    expect(await textOf(pane.$('[data-testid="workflow-run-artifacts-count"]'))).toBe("2");
    const paneRow = await pane.$(
      'button[data-testid="workflow-run-artifact-card"][data-variant="row"]',
    );
    expect(await paneRow.getAttribute("data-artifact-id")).toBe("dwk-notes");
    const paneLines = await pane.$$(
      'button[data-testid="workflow-run-artifact-card"][data-variant="line"]',
    );
    expect(paneLines).toHaveLength(1);
    expect(await paneLines[0]!.getAttribute("data-artifact-id")).toBe("dwk-scores");
    await domClick(paneLines[0]!);
    const scoresPane = await artifactPane("dwk-scores");
    await scoresPane.waitForDisplayed({ timeout: 30000 });
    expect(await textOf(scoresPane.$('[data-testid="workflow-artifact-title"]'))).toBe(
      "E2E score table",
    );
    expect(await textOf(scoresPane.$("header"))).toContain("文件");
    // CSV code viewer, the text is drawn in the shadow DOM: read together with the shadow root.
    const scoresBody = scoresPane.$('[data-artifact-body="text"]');
    await scoresBody.waitForExist({ timeout: 30000 });
    await browser.waitUntil(async () => (await deepTextOf(scoresBody)).includes("alpha,90"), {
      timeout: 30000,
      timeoutMsg: "the artifact tab did not draw the CSV body",
    });
  });

  it("DWK-02 re-releases the same ID into the second version: write v2 in the tail slot; the version stepper of the product tab flips between the two versions, the text changes with the version, and the version you are copying is", async function () {
    this.timeout(180000);
    const runId = runIds.a;
    // v2 is written in the tail slots of the run card product bar and the completion card main product line.
    const notesPill = await $(
      `${digestOf(runId)} [data-testid="workflow-digest-artifact"][data-artifact-id="dwk-notes"]`,
    );
    expect(await notesPill.getAttribute("data-artifact-version")).toBe("2");
    expect(await textOf(notesPill.$('[data-testid="workflow-run-artifact-version"]'))).toBe("v2");
    const card = await completionCard(RUN_A);
    const row = await card.$('button[data-testid="workflow-completion-row"]');
    expect(await textOf(row.$('[data-testid="workflow-artifact-tile-version"]'))).toBe("v2");

    // Receive copy: Reading and writing the clipboard is affected by the window focus. Here, only the text assigned to the clipboard is asserted.
    await browser.execute(() => {
      const target = window as Window & { __dwkCopied?: string[] };
      target.__dwkCopied = [];
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (value: string) => {
            target.__dwkCopied!.push(value);
          },
        },
      });
    });
    const readCopied = () =>
      browser.execute(() => (window as Window & { __dwkCopied?: string[] }).__dwkCopied ?? []);

    await domClick(row);
    const notesPane = await artifactPane("dwk-notes");
    await notesPane.waitForDisplayed({ timeout: 30000 });
    const version = notesPane.$('[data-testid="workflow-artifact-version"]');
    const previous = notesPane.$('[data-testid="workflow-artifact-version-previous"]');
    const next = notesPane.$('[data-testid="workflow-artifact-version-next"]');
    const body = notesPane.$('[data-artifact-body="markdown"]');
    const copy = notesPane.$('[data-testid="workflow-artifact-copy"]');

    // When opened, it falls on the latest version.
    await waitForText(
      version,
      "第 2 版 / 共 2 版",
      "the version stepper did not stop at version 2",
    );
    expect(await next.isEnabled()).toBe(false);
    expect(await previous.isEnabled()).toBe(true);
    await waitForText(body, "E2E_DWK_NOTES_V2", "the second version body was not drawn");

    // Previous edition: Text of the 1st edition, copied to get the 1st edition.
    await domClick(previous);
    await waitForText(
      version,
      "第 1 版 / 共 2 版",
      "the previous version did not turn to version 1",
    );
    await waitForText(body, "E2E_DWK_NOTES_V1", "the first version body was not drawn");
    expect(await textOf(body)).not.toContain("E2E_DWK_NOTES_V2");
    expect(await previous.isEnabled()).toBe(false);
    await copy.waitForExist({ timeout: 10000 });
    await domClick(copy);
    await browser.waitUntil(async () => (await readCopied()).length === 1, {
      timeout: 10000,
      timeoutMsg: "copy did not put the body on the clipboard",
    });
    expect((await readCopied())[0]).toBe(NOTES_V1);
    // The button briefly says "Copied" (reverts after 1.5 seconds).
    await waitForText(copy, "已复制", "the button did not write Copied after copying", 1000);

    // Next version: Go back to version 2 and copy to get version 2.
    await domClick(next);
    await waitForText(
      version,
      "第 2 版 / 共 2 版",
      "the next version did not turn back to version 2",
    );
    await waitForText(
      body,
      "E2E_DWK_NOTES_V2",
      "the second version body was not drawn after turning back",
    );
    await domClick(copy);
    await browser.waitUntil(async () => (await readCopied()).length === 2, {
      timeout: 10000,
      timeoutMsg: "the second copy did not put the body on the clipboard",
    });
    expect((await readCopied())[1]).toBe(NOTES_V2);
  });

  it("DWK-03 four types of Kanban: when there is no primary, the completion card only has an index, the run side panel is a tile gallery, and each thumbnail draws the number of rows, tiles, points and columns by entry; the full-size tab draws a complete Kanban board", async function () {
    this.timeout(300000);
    const runId = await launchRun(
      "b",
      "E2E_DWK_B_START use a workflow to run a test round and draw the progress as a board.",
    );
    await browser.waitUntil(
      async () =>
        (await $(digestOf(runId)).getAttribute("data-workflow-run-status")) === "completed",
      { timeout: 120000, timeoutMsg: "the board run did not reach the completed state" },
    );
    // There are at most three product bars, and the rest are written as "+1".
    const pills = `${digestOf(runId)} [data-testid="workflow-digest-artifact"]`;
    await browser.waitUntil(
      async () =>
        (await readAttr(pills, "data-artifact-id")).join(",") === "dwk-table,dwk-metrics,dwk-chart",
      {
        timeout: 30000,
        timeoutMsg: "the artifact bar of the board run is not the first three in declaration order",
      },
    );
    expect(
      await textOf($(`${digestOf(runId)} [data-testid="workflow-digest-artifacts-more"]`)),
    ).toBe("+1");

    await waitForV4AssistantMessageContaining("E2E_DWK_B_DIGESTED", 120000);
    await waitForV4Pane(
      (pane) => !pane.canStop,
      "the notification turn of the board run did not finish",
      60000,
    );

    // Completion card: Without primary, there is no main product row, and the four items are all index rows; the details of the Kanban board are the number of items.
    const card = await completionCard(RUN_B);
    await card.waitForExist({ timeout: 60000 });
    await browser.waitUntil(
      async () => (await card.$$('[data-testid="workflow-completion-line"]').length) === 4,
      {
        timeout: 30000,
        timeoutMsg: "the completion card of the board run does not have four index rows",
      },
    );
    await expect(card.$('[data-testid="workflow-completion-row"]')).not.toBeExisting();
    expect(
      await readAttr(card.$$('[data-testid="workflow-completion-line"]'), "data-artifact-id"),
    ).toEqual(["dwk-table", "dwk-metrics", "dwk-chart", "dwk-board"]);
    expect(
      await textOf(
        card.$('[data-testid="workflow-completion-line"][data-artifact-id="dwk-table"]'),
      ),
    ).toContain("5 条");

    // run side panels: four tiles in the gallery, the abbreviation of which is the board itself.
    let pane = await openRunPaneFromCard(RUN_B, runId);
    expect(await textOf(pane.$('[data-testid="workflow-run-artifacts-count"]'))).toBe("4");
    await expect(pane.$('[data-testid="workflow-run-artifact-gallery"]')).toBeExisting();
    expect(
      await readAttr(
        pane.$$('button[data-testid="workflow-run-artifact-card"][data-variant="tile"]'),
        "data-artifact-id",
      ),
    ).toEqual(["dwk-table", "dwk-metrics", "dwk-chart", "dwk-board"]);

    // Table: Press key to cover the last four rows, abbreviate "4", and expose the first three rows.
    const tableFrame = tileFrame(pane, "dwk-table");
    await waitForText(
      tableFrame.$('[data-testid="artifact-table-count"]'),
      "4 条",
      "the table thumbnail did not write 4 entries",
    );
    expect(await tableFrame.$$('[data-testid="artifact-table-row"]').length).toBe(3);
    // Indicator: Get the latest value with this field for each block.
    const metricsFrame = tileFrame(pane, "dwk-metrics");
    await browser.waitUntil(
      async () => (await metricsFrame.$$('[data-testid="artifact-metric-tile"]').length) === 3,
      { timeout: 30000, timeoutMsg: "the metric thumbnail did not draw three tiles" },
    );
    expect(await readMetricValues(metricsFrame)).toEqual({
      passed: "8",
      failed: "1",
      rate: "88.9",
    });
    // Figure: The abbreviation is a sparkline plus the latest value of the first sequence.
    await waitForText(
      tileFrame(pane, "dwk-chart").$('[data-testid="artifact-chart-latest"]'),
      "95",
      "the chart thumbnail did not write the latest value 95",
    );
    // Kanban: The abbreviation is the count of each column, and the cards whose status is not in the column are put into "other" at the end.
    const boardFrame = tileFrame(pane, "dwk-board");
    await browser.waitUntil(
      async () => (await boardFrame.$$('[data-testid="artifact-board-column-count"]').length) === 4,
      { timeout: 30000, timeoutMsg: "the board thumbnail did not draw four column counts" },
    );
    const columnCounts: string[] = [];
    for (const chip of await boardFrame.$$('[data-testid="artifact-board-column-count"]')) {
      columnCounts.push((await textOf(chip)).replace(/\s+/gu, ""));
    }
    expect(columnCounts).toEqual(["To do0", "In progress1", "Done1", "其他1"]);

    // Full-size tab: four rows in the table, the alpha row is 110 reported last time.
    await domClick(tileButton(pane, "dwk-table"));
    let artifact = await artifactPane("dwk-table");
    await artifact.waitForDisplayed({ timeout: 30000 });
    await browser.waitUntil(
      async () => (await artifact.$$('[data-testid="artifact-table-row"]').length) === 4,
      { timeout: 30000, timeoutMsg: "the full-size table does not have four rows" },
    );
    const rows: string[] = [];
    for (const tableRow of await artifact.$$('[data-testid="artifact-table-row"]')) {
      rows.push(await textOf(tableRow));
    }
    expect(rows.find((text) => text.includes("alpha"))).toContain("110");
    expect(await textOf(artifact.$("header"))).toContain("表格");

    // Indicator full size: same three pieces, same value.
    pane = await openRunPaneFromCard(RUN_B, runId);
    await domClick(tileButton(pane, "dwk-metrics"));
    artifact = await artifactPane("dwk-metrics");
    await artifact.waitForDisplayed({ timeout: 30000 });
    await browser.waitUntil(
      async () => (await artifact.$$('[data-testid="artifact-metric-tile"]').length) === 3,
      { timeout: 30000, timeoutMsg: "the full-size metrics did not draw three tiles" },
    );
    expect(await readMetricValues(artifact)).toEqual({ passed: "8", failed: "1", rate: "88.9" });

    // Figure full size: two sequences in the legend, each with the latest value and unit.
    pane = await openRunPaneFromCard(RUN_B, runId);
    await domClick(tileButton(pane, "dwk-chart"));
    artifact = await artifactPane("dwk-chart");
    await artifact.waitForDisplayed({ timeout: 30000 });
    await browser.waitUntil(
      async () => (await artifact.$$('[data-testid="artifact-chart-legend-item"]').length) === 2,
      { timeout: 30000, timeoutMsg: "the full-size chart legend is not two series" },
    );
    const legend: string[] = [];
    for (const item of await artifact.$$('[data-testid="artifact-chart-legend-item"]')) {
      legend.push(await textOf(item));
    }
    expect(legend).toEqual([
      expect.stringMatching(/Duration[\s\S]*95 ms/u),
      expect.stringMatching(/Memory[\s\S]*32 MB/u),
    ]);

    // Full size of the board: four columns, three cards; task one is moved to "Complete", task three is in "Others".
    pane = await openRunPaneFromCard(RUN_B, runId);
    await domClick(tileButton(pane, "dwk-board"));
    artifact = await artifactPane("dwk-board");
    await artifact.waitForDisplayed({ timeout: 30000 });
    await browser.waitUntil(
      async () => (await artifact.$$('[data-testid="artifact-board-column"]').length) === 4,
      { timeout: 30000, timeoutMsg: "the full-size board does not have four columns" },
    );
    expect(await artifact.$$('[data-testid="artifact-board-card"]').length).toBe(3);
    expect(
      await textOf(artifact.$('[data-testid="artifact-board-column"][data-column-id="Done"]')),
    ).toContain("Task one");
    expect(
      await textOf(artifact.$('[data-testid="artifact-board-column"][data-column-id="To do"]')),
    ).not.toContain("Task one");
    const other = await textOf(
      artifact.$('[data-testid="artifact-board-column"][data-column-id="__other__"]'),
    );
    expect(other).toContain("其他");
    expect(other).toContain("Task three");
  });

  it('DWK-04 When the kanban definition is illegal, the entire run fails and the kanban is named incorrectly; the published products are still listed, and the kanban without entries says "no data yet" instead of crashing', async function () {
    this.timeout(300000);
    const runId = await launchRun("c", "E2E_DWK_C_START 用工作流汇报进度，画成看板。");
    await browser.waitUntil(
      async () => (await $(digestOf(runId)).getAttribute("data-workflow-run-status")) === "errored",
      { timeout: 120000, timeoutMsg: "the run with an invalid board definition did not error" },
    );

    // The error notification read by the model names that kanban and the reason for the illegality (ArtifactSpecInvalid message).
    await waitForV4AssistantMessageContaining("E2E_DWK_C_DIGESTED", 120000);
    await waitForV4Pane(
      (pane) => !pane.canStop,
      "the error notification turn did not finish",
      60000,
    );
    const [notified] = await getUpstreamRequestEvidence({
      lastUserMessageIncludes: ["<task-notification>", "E2E_DWK_BAD_BOARD"],
    });
    expect(notified?.fixtureId).toBe("dwk-c-notified");
    const notifiedBody = JSON.stringify(notified?.requestJson);
    expect(notifiedBody).toContain("<status>errored</status>");
    expect(notifiedBody).toContain("invalid spec");
    expect(notifiedBody).toContain("columns must be a non-empty array");

    // The notification line "Workflow Error" carries two products that have been released; the error run does not have a completion card.
    const notification = await waitForNotificationRow("工作流出错", RUN_C);
    await browser.waitUntil(
      async () =>
        (await notification.$$('[data-testid="workflow-notification-artifact-chip"]').length) === 2,
      {
        timeout: 30000,
        timeoutMsg: "the error notification row did not carry the two published artifacts",
      },
    );
    await expect(completionCard(RUN_C)).not.toBeExisting();

    // Run side panel: "Run error" writes the error; the product area is still rendered, with two tiles.
    await domClick($(`${digestOf(runId)} [data-testid="workflow-card-open-details"]`));
    const pane = await runPane(runId);
    await pane.waitForDisplayed({ timeout: 30000 });
    expect(await pane.getAttribute("data-workflow-run-status")).toBe("errored");
    await waitForText(
      pane.$('[data-testid="workflow-run-error"]'),
      "E2E_DWK_BAD_BOARD",
      "the error panel of the run side panel did not name the bad board",
    );
    expect(await textOf(pane.$('[data-testid="workflow-run-artifacts-count"]'))).toBe("2");
    expect(
      await readAttr(
        pane.$$('button[data-testid="workflow-run-artifact-card"][data-variant="tile"]'),
        "data-artifact-id",
      ),
    ).toEqual(["dwk-empty", "dwk-partial"]);
    // The abbreviation of the empty kanban board is "No data yet"; the abbreviation of the half table is the two lines that have been reported.
    await waitForText(
      tileFrame(pane, "dwk-empty").$('[data-testid="artifact-preset-empty"]'),
      "暂无数据",
      "the empty board thumbnail did not write no-data",
    );
    await browser.waitUntil(
      async () =>
        (await tileFrame(pane, "dwk-partial").$$('[data-testid="artifact-table-row"]').length) ===
        2,
      { timeout: 30000, timeoutMsg: "the half-table thumbnail does not have two rows" },
    );

    // Empty Kanban board full size: The title is as usual, the text is "No data yet", it is neither "Unable to render" nor tiles.
    await domClick(tileButton(pane, "dwk-empty"));
    const artifact = await artifactPane("dwk-empty");
    await artifact.waitForDisplayed({ timeout: 30000 });
    const presetBody = artifact.$('[data-artifact-body="preset"]');
    await waitForText(
      presetBody.$('[data-testid="artifact-preset-empty"]'),
      "暂无数据",
      "the full-size tab of the empty board did not write no-data",
    );
    expect(await textOf(presetBody)).toContain("E2E empty metrics");
    await expect(
      presetBody.$('[data-testid="workflow-run-artifact-preset-invalid"]'),
    ).not.toBeExisting();
    await expect(presetBody.$('[data-testid="artifact-metric-tile"]')).not.toBeExisting();
  });
});

type ElementLike = ChainablePromiseElement | WebdriverIO.Element;

function digestOf(runId: string) {
  return `${RUN_DIGEST}[data-workflow-run-id="${runId}"]`;
}

/** Find completion cards by workflow name (there are multiple cards in the session, but there is no run id on the card). */
function completionCard(name: string) {
  return $(
    `//*[@data-workflow-completion-card="true"][.//*[@data-testid="workflow-card-name" and normalize-space()="${name}"]]`,
  );
}

function runPane(runId: string) {
  return $(`div[data-workflow-run-id="${runId}"]:has([data-testid="workflow-run-artifacts"])`);
}

function artifactPane(artifactId: string) {
  return $(`[data-testid="workflow-artifact-pane"][data-workflow-artifact-id="${artifactId}"]`);
}

/** The tile preview box and the button are sibling nodes (the box may have its own controls, but the button cannot have embedded buttons). */
function tileFrame(pane: ElementLike, artifactId: string) {
  return pane.$(
    `div[data-variant="tile"]:has(> button[data-artifact-id="${artifactId}"]) [data-testid="workflow-artifact-tile-frame"]`,
  );
}

function tileButton(pane: ElementLike, artifactId: string) {
  return pane.$(
    `button[data-testid="workflow-run-artifact-card"][data-variant="tile"][data-artifact-id="${artifactId}"]`,
  );
}

/** Use the completion card's ⤢ to open (or switch back) the run side panel. */
async function openRunPaneFromCard(name: string, runId: string) {
  await domClick(completionCard(name).$('[data-testid="workflow-card-open-details"]'));
  const pane = await runPane(runId);
  await pane.waitForDisplayed({ timeout: 30000 });
  return pane;
}

/** DOM click: In the scroll container and entry animation of cards and side panels, coordinate clicks will be blocked. */
async function domClick(target: ElementLike) {
  const element = (await target) as WebdriverIO.Element;
  await element.waitForExist({ timeout: 30000 });
  await browser.execute((node) => (node as unknown as HTMLElement).click(), element);
}

/** Read the DOM text itself: getText may read an empty string during the fold/enter animation. */
async function textOf(target: ElementLike): Promise<string> {
  const element = (await target) as WebdriverIO.Element;
  return String((await element.getProperty("textContent")) ?? "").trim();
}

/** Read together with the text of each layer's shadow root (the code viewer draws the text in the shadow DOM). */
async function deepTextOf(target: ElementLike): Promise<string> {
  const element = (await target) as WebdriverIO.Element;
  return browser.execute((node) => {
    const fragments: string[] = [(node as unknown as HTMLElement).textContent ?? ""];
    const visit = (root: ParentNode) => {
      for (const child of Array.from(root.querySelectorAll<HTMLElement>("*"))) {
        if (!child.shadowRoot) continue;
        fragments.push(child.shadowRoot.textContent ?? "");
        visit(child.shadowRoot);
      }
    };
    visit(node as unknown as HTMLElement);
    return fragments.join("\n");
  }, element);
}

async function waitForText(
  target: ElementLike,
  expected: string,
  timeoutMsg: string,
  timeout = 30000,
) {
  let seen = "";
  await browser
    .waitUntil(
      async () => {
        const element = (await target) as WebdriverIO.Element;
        if (!(await element.isExisting())) {
          seen = "<missing>";
          return false;
        }
        seen = await textOf(element);
        return seen.includes(expected);
      },
      { timeout, interval: 100, timeoutMsg },
    )
    .catch((error: unknown) => {
      // Bring the last text you read into the failure message: distinguish between "didn't draw it" and "drew something else".
      throw new Error(`${timeoutMsg}; last read: ${seen.slice(0, 600)}`, { cause: error });
    });
}

async function readAttr(selector: string | ReturnType<typeof $$>, name: string): Promise<string[]> {
  const elements = typeof selector === "string" ? await $$(selector) : await selector;
  const values: string[] = [];
  for (const element of elements) values.push((await element.getAttribute(name)) ?? "");
  return values;
}

async function readMetricValues(scope: ElementLike) {
  const values: Record<string, string> = {};
  for (const tile of await (await scope).$$('[data-testid="artifact-metric-tile"]')) {
    values[(await tile.getAttribute("data-metric-field")) ?? ""] = await textOf(
      tile.$('[data-testid="artifact-metric-value"]'),
    );
  }
  return values;
}

/** Write gate file: `world.run("node", …)` in the script will exit when it sees it, and run will cross the gate. */
async function openGate(path: string) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, "open\n");
}

/** Find the row of notifications based on the kind word and run name (there are multiple notifications in the same session). */
async function waitForNotificationRow(kindLabel: string, runName: string) {
  let found: WebdriverIO.Element | undefined;
  await browser.waitUntil(
    async () => {
      for (const row of await $$(NOTIFICATION_ROW)) {
        const text = await textOf(row);
        if (text.includes(kindLabel) && text.includes(runName)) {
          found = row;
          return true;
        }
      }
      return false;
    },
    { timeout: 60000, timeoutMsg: `no notification row appeared for "${kindLabel} · ${runName}"` },
  );
  return found!;
}

/** Issue startup instructions, approve, and wait for the startup cycle to end; read the run id from the tool results of CreateWorkflow. */
async function launchRun(key: "a" | "b" | "c", prompt: string) {
  await sendV4Prompt(prompt);
  await approveV4Permission();
  const toolCallId = `toolu_dwk_${key}_create`;
  await browser.waitUntil(
    async () => (await getLatestUpstreamToolResultByToolCallId(toolCallId))?.isError === false,
    { timeout: 60000, timeoutMsg: `CreateWorkflow (${key}) did not execute successfully` },
  );
  const toolResult = await getLatestUpstreamToolResultByToolCallId(toolCallId);
  const launched = /started in the background with ID: (\S+?)\./u.exec(toolResult?.content ?? "");
  expect(launched).not.toBeNull();
  const runId = launched![1]!;
  runIds[key] = runId;
  await waitForV4AssistantMessageContaining(`E2E_DWK_${key.toUpperCase()}_STARTED`, 60000);
  await $(digestOf(runId)).waitForExist({ timeout: 60000 });
  return runId;
}
