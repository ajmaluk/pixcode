// O16: After a full restart of Electron/Host/CLI, the summary of file changes for completed rounds still needs to be cold materialized from persistent data.
// This case only covers local desktop-continuous + single Write; multiple files, reverted, remote/replayable
// Continue to be covered by O10-O14 and corresponding focused tests to avoid mixing different recovery semantics into one window-level evidence.
import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { clearAppData, DEFAULT_WORKSPACE } from "#e2e/helpers/desktop-app";
import {
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  switchV4Mode,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const CASE_ROOT = join(DEFAULT_WORKSPACE, "file-summary-cold-start-e2e");
const RELATIVE_PATH = "file-summary-cold-start-e2e/summary.txt";
const FILE_PATH = join(DEFAULT_WORKSPACE, RELATIVE_PATH);
const REQUEST_MARKER = "E2E_FILE_SUMMARY_COLD_START";
const FINAL_MARKER = "E2E_FILE_SUMMARY_COLD_START_OK";

interface FileSummarySnapshot {
  expanded: boolean;
  headerText: string;
  pathVisible: boolean;
}

describe("O16 cold start file change summary", () => {
  afterEach(async () => {
    await rm(CASE_ROOT, { force: true, recursive: true });
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("A full cold start after a single Write still shows the same summary and can expand the file", async function () {
    this.timeout(240000);
    await rm(CASE_ROOT, { force: true, recursive: true });
    await prepareV4ConversationE2E();
    await switchV4Mode("yolo");

    const prompt = `${REQUEST_MARKER}: create ${RELATIVE_PATH} with the requested fixture content.`;
    await sendV4Prompt(prompt);
    await waitForV4TimelineContaining(FINAL_MARKER, 90000);
    await waitForFileContent("cold-summary-line-1\ncold-summary-line-2\n");
    await waitForV4Pane(
      (snapshot) => !snapshot.canStop,
      "File summary cold-start case did not return to idle after completion",
      60000,
    );

    const liveSummary = await waitForFileSummary();
    // The Chinese alternative below matches the zh-CN locale resource.
    expect(liveSummary.headerText).toMatch(/1 (file changed|个文件已更改)/);
    expect(liveSummary.headerText).toContain("+2");
    expect(liveSummary.headerText).toContain("-0");

    const sessionId = (await getV4PaneSnapshot()).sessionId;
    if (!sessionId || sessionId === "draft") {
      throw new Error(`File summary case has no real sessionId: ${sessionId ?? "null"}`);
    }

    // Reason for repair: renderer reload may still reuse CLI memory events, and this bug cannot be reproduced; reloadSession
    // Electron, Host and CLI will be restarted at the same time, forcing the summary to be restored only from transcript + workspace checkpoint.
    await reloadAppAndRestoreV4Session(sessionId);
    await waitForV4TimelineContaining(FINAL_MARKER, 60000);

    const coldSummary = await waitForFileSummary();
    expect(coldSummary.headerText).toBe(liveSummary.headerText);
    expect(coldSummary.expanded).toBe(false);

    await expandFileSummary();
    const expandedSummary = await waitForFileSummary(true);
    expect(expandedSummary.pathVisible).toBe(true);
    expect(expandedSummary.headerText).toBe(liveSummary.headerText);
    expect((await getV4PaneSnapshot()).sessionId).toBe(sessionId);
  });
});

async function waitForFileContent(expected: string) {
  await browser.waitUntil(
    async () => (await readFile(FILE_PATH, "utf8").catch(() => "")) === expected,
    {
      timeout: 60000,
      timeoutMsg: `${FILE_PATH} did not settle to the expected content`,
    },
  );
}

async function waitForFileSummary(expectExpanded = false): Promise<FileSummarySnapshot> {
  let latest: FileSummarySnapshot | null = null;
  await browser.waitUntil(
    async () => {
      latest = await readFileSummary();
      return Boolean(
        latest && latest.expanded === expectExpanded && (!expectExpanded || latest.pathVisible),
      );
    },
    {
      timeout: 30000,
      timeoutMsg: expectExpanded
        ? `File summary did not show ${RELATIVE_PATH} after expanding`
        : "Could not find the file-change summary card for the completed turn",
    },
  );
  if (!latest) throw new Error("File-change summary snapshot is empty");
  return latest;
}

function readFileSummary(): Promise<FileSummarySnapshot | null> {
  return browser.execute((relativePath) => {
    const expandLabels = new Set(["Expand changed files", "展开已更改文件"]);
    const collapseLabels = new Set(["Collapse changed files", "收起已更改文件"]);
    const header = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find(
      (button) => {
        const label = button.getAttribute("aria-label") ?? "";
        return expandLabels.has(label) || collapseLabels.has(label);
      },
    );
    if (!header) return null;
    const card = header.parentElement?.parentElement;
    const label = header.getAttribute("aria-label") ?? "";
    return {
      expanded: collapseLabels.has(label),
      headerText: (header.innerText ?? "").replace(/\u00a0/g, " ").trim(),
      // FileDisplayInline will split the directory and file name into two text nodes, and continuous innerText cannot be used.
      // Match relative paths; the title of the detail row retains the full path, which just proves that the detail query has returned the target file.
      pathVisible: Boolean(
        card &&
        Array.from(card.querySelectorAll<HTMLElement>("[title]")).some((element) =>
          (element.getAttribute("title") ?? "").endsWith(relativePath),
        ),
      ),
    };
  }, RELATIVE_PATH);
}

async function expandFileSummary() {
  const clicked = await browser.execute(() => {
    const labels = new Set(["Expand changed files", "展开已更改文件"]);
    const header = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find(
      (button) => labels.has(button.getAttribute("aria-label") ?? ""),
    );
    header?.click();
    return Boolean(header);
  });
  expect(clicked).toBe(true);
}

async function reloadAppAndRestoreV4Session(sessionId: string) {
  await browser.reloadSession();
  await waitForRendererAfterReloadSession();
  // Electron service bridge may be restored later than renderer after reloadSession; production evidence here
  // Only rely on the renderer → Host → CLI link and directly wait for the task item to be clickable to avoid false bridge reconnection failures.
  await selectV4TaskById(sessionId);
  await waitForV4Pane(
    (snapshot) => snapshot.sessionId === sessionId,
    `Session ${sessionId} was not restored after the CLI cold restart`,
    60000,
  );
}

async function waitForRendererAfterReloadSession() {
  await browser.waitUntil(
    async () => {
      try {
        const puppeteer = await browser.getPuppeteer();
        const rendererTarget = puppeteer
          .targets()
          .filter((target) => isRendererUrl(target.url()))
          .at(-1);
        const targetId = rendererTarget
          ? ((rendererTarget as unknown as { _targetId?: string })._targetId ?? null)
          : null;
        if (!targetId) return false;
        await browser.switchToWindow(targetId);
        return true;
      } catch {
        // After reloadSession, the old CDP websocket will be disconnected briefly, waiting for the new renderer target.
        return false;
      }
    },
    {
      timeout: 30000,
      interval: 250,
      timeoutMsg: "No renderer target was found after the CLI cold restart",
    },
  );
}

function isRendererUrl(url: string) {
  try {
    return new URL(url).pathname.endsWith("/renderer/index.html");
  } catch {
    return false;
  }
}
