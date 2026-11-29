import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { TID_CHAT_TOOL_CALL_BLOCK, testId } from "@pixcode/shared/test-ids";
import { reloadElectronSessionSafely } from "#e2e/helpers/e2e-electron-reload";
import {
  getLatestUpstreamToolResultByToolCallId,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import { clearAppData, pinE2ELocale } from "#e2e/helpers/desktop-app";
import { resolveE2ERuntimePath } from "#e2e/helpers/e2e-runtime-paths";
import { isOutsideClosedHistory, openClosedHistoryFolds } from "#e2e/helpers/v4-history-folds";
import {
  approveV4Permission,
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";

// The two tool cards for querying workflow instances (docs/dynamic-workflow/launch.md "Run introspection tools"
// "`ListWorkflowRuns`", "`GetWorkflowRun`", "Their cards"):
// - Live run: the status card shows the summary sentence, phase track, roster, health row and pending questions; the list card shows one line.
// - Another session reads the same run: it does not mark "this session", warns "may have been interrupted", and says pending questions are invisible.
// - After a revision: the list card shows the replacement relation and truncation, and the completed run card shows its result first.
// - Full restart: the old card is unchanged and a new query reads the same content from the journal.
//
// case-local replay only decides model calls; skill loading, compilation, approval, the run engine, escalation parking,
// revision replacement, the journal read surface and the tool cards all go through the product path. The run stays
// running because a subagent is parked on `escalate`; no timer is needed.
const RUN_DIGEST = '[data-workflow-run-digest="true"]';
const RUN_NAME = "E2E workflow lookup";
const QUESTION = "E2E_DWL_QUESTION should item two be kept?";

/**
 * The replay's read-only `{{latestWorkflowRunId}}` request expects a `<run-id>` inside a `<workflow-hole>` block, but
 * this case's run does not leave a hole. The model can legitimately take the run id from the user's words, so the test
 * writes the id read from the card into the prompt; this matches the replay read rule without adding a hole or changing
 * the shared replay helper.
 */
function runIdHint(runId: string) {
  return `<workflow-hole><run-id>${runId}</run-id></workflow-hole>`;
}

function gatePath() {
  return resolveE2ERuntimePath("dwl-gate");
}

/** Write the gate file: `world.run("node", …)` in the script exits when it sees it, and the second subagent starts. */
async function openGate() {
  const path = gatePath();
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, "open\n");
}

function blockSelector(toolId: string) {
  return `[data-testid="${testId(TID_CHAT_TOOL_CALL_BLOCK, toolId)}"]`;
}

async function blockText(toolId: string) {
  return String(await $(blockSelector(toolId)).getProperty("textContent"));
}

/**
 * The tool card may be folded into "processed" or unmounted by virtualization: expand every fold, then scroll up one
 * screen at a time (returning to the bottom after reaching the top) until the card is mounted. Scroll events start as
 * wheel events because ConversationTimeline only honors user-intent scrolling (see scrollV4TimelineToTop).
 */
async function revealCard(toolId: string) {
  const selector = blockSelector(toolId);
  await browser.waitUntil(
    async () => {
      if (await isOutsideClosedHistory(selector)) return true;
      await openClosedHistoryFolds();
      await browser.execute(() => {
        const timeline = document.querySelector<HTMLElement>('[data-testid="v4-timeline"]');
        if (!timeline) return;
        timeline.dispatchEvent(
          new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -600 }),
        );
        timeline.scrollTop =
          timeline.scrollTop <= 0 ? timeline.scrollHeight : timeline.scrollTop - 500;
        timeline.dispatchEvent(new Event("scroll"));
      });
      return false;
    },
    { timeout: 60_000, interval: 300, timeoutMsg: `tool card did not appear: ${toolId}` },
  );
  await $(selector).scrollIntoView({ block: "center" });
}

/** Expand the tool card (no-op if already expanded) and wait until `bodySelector` has text inside it. */
async function openCard(toolId: string, bodySelector: string) {
  await revealCard(toolId);
  const selector = blockSelector(toolId);
  const body = $(`${selector} ${bodySelector}`);
  // Right after a fold opens the layout is still moving, so coordinate clicks can miss; virtualization can also re-mount
  // and collapse it. Click through the DOM and re-check every round. Folds collapse in place at the end of a turn (see
  // helpers/v4-history-folds.ts), so reopen collapsed folds each round before expanding the card.
  await browser.waitUntil(
    async () => {
      await openClosedHistoryFolds();
      if (
        (await body.isExisting()) &&
        String(await body.getProperty("textContent")).trim() !== ""
      ) {
        return true;
      }
      await browser.execute((toggleSelector) => {
        document.querySelector<HTMLElement>(toggleSelector)?.click();
      }, `${selector} [aria-expanded="false"]`);
      return false;
    },
    {
      timeout: 15_000,
      interval: 300,
      timeoutMsg: `tool card expanded but has no content: ${toolId}`,
    },
  );
}

interface StatusCard {
  header: string;
  summaryLine: string;
  summary: string;
  phases: string[];
  subagents: string[];
  health: string;
  questionsUnknown: boolean;
  body: string;
}

/** Read a status card. innerText can be empty during the fold animation, so always read textContent; cells in a row are separated by spaces. */
async function readStatusCard(toolId: string): Promise<StatusCard> {
  await openCard(toolId, '[data-testid="workflow-status-body"]');
  return browser.execute((selector) => {
    const root = document.querySelector<HTMLElement>(selector)!;
    const text = (element: Element | null | undefined) =>
      (element?.textContent ?? "").replace(/\s+/g, " ").trim();
    // A roster row is nested (row + task row) while a phase-track row is flat; read cells from leaf elements in both cases.
    const cells = (row: Element) =>
      Array.from(row.querySelectorAll("span, p"))
        .filter((element) => element.children.length === 0)
        .map((element) => text(element))
        .join(" ");
    const rows = (testid: string) =>
      Array.from(root.querySelector(`[data-testid="${testid}"]`)?.children ?? []).map(cells);
    return {
      header: text(root.querySelector('[data-testid="workflow-run-summary-line"]')?.parentElement),
      summaryLine: text(root.querySelector('[data-testid="workflow-run-summary-line"]')),
      summary: text(root.querySelector('[data-testid="workflow-run-summary"]')),
      phases: rows("workflow-run-phases"),
      subagents: rows("workflow-run-subagents"),
      health: text(root.querySelector('[data-testid="workflow-run-health"]')),
      questionsUnknown:
        root.querySelector('[data-testid="workflow-run-questions-unknown"]') !== null,
      body: text(root.querySelector('[data-testid="workflow-status-body"]')),
    };
  }, blockSelector(toolId));
}

interface ListCard {
  count: string;
  rows: { id: string | null; status: string | null; cells: string[]; title: string | null }[];
  text: string;
}

async function readListCard(toolId: string): Promise<ListCard> {
  await openCard(toolId, "[data-workflow-run-list]");
  return browser.execute((selector) => {
    const root = document.querySelector<HTMLElement>(selector)!;
    const text = (element: Element | null | undefined) =>
      (element?.textContent ?? "").replace(/\s+/g, " ").trim();
    return {
      count: text(root),
      rows: Array.from(root.querySelectorAll<HTMLElement>("[data-workflow-run-row]")).map(
        (row) => ({
          id: row.getAttribute("data-workflow-run-row"),
          status: row.getAttribute("data-workflow-run-row-status"),
          cells: Array.from(row.children).map((cell) => text(cell)),
          title: row.querySelector("[title]")?.getAttribute("title") ?? null,
        }),
      ),
      text: text(root),
    };
  }, blockSelector(toolId));
}

/**
 * CodeViewer renders the JSON result inside a shadow DOM where textContent cannot reach it, and highlighting is async:
 * read the full text through the shadow root, wait for the result, and confirm it precedes the phase track.
 */
async function expectResultBeforePhases(toolId: string) {
  let deep = "";
  await browser.waitUntil(
    async () => {
      deep = await browser.execute(
        (selector) => {
          const read = (node: Node): string => {
            if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
            const root = (node as Element).shadowRoot;
            const own = Array.from(node.childNodes).map(read).join("");
            return root ? Array.from(root.childNodes).map(read).join("") + own : own;
          };
          const body = document.querySelector(selector);
          return body ? read(body) : "";
        },
        `${blockSelector(toolId)} [data-testid="workflow-status-body"]`,
      );
      return deep.includes('"amended": true');
    },
    { timeout: 30_000, timeoutMsg: `status card did not render the JSON result: ${toolId}` },
  );
  expect(deep.indexOf('"amended": true')).toBeLessThan(deep.indexOf("1.Prepare"));
  expect(deep.indexOf("1.Prepare")).toBeGreaterThan(-1);
}

async function modelText(toolCallId: string): Promise<string> {
  let content = "";
  await browser.waitUntil(
    async () => {
      const result = await getLatestUpstreamToolResultByToolCallId(toolCallId);
      if (result?.isError !== false) return false;
      content = String(result.content);
      return true;
    },
    { timeout: 60_000, timeoutMsg: `tool did not succeed: ${toolCallId}` },
  );
  return content;
}

async function finishTurn(marker: string) {
  await waitForV4AssistantMessageContaining(marker, 120_000);
  await waitForV4Pane((pane) => !pane.canStop, `${marker} turn did not finish`, 60_000);
}

/** Full restart: Electron, Host and CLI all get new processes, so the session can only be materialized from persisted data. */
async function relaunchApp(sessionId: string) {
  await reloadElectronSessionSafely(browser);
  await pinE2ELocale("zh-CN");
  if ((await getV4PaneSnapshot()).sessionId !== sessionId) {
    await selectV4TaskById(sessionId, 60_000);
  }
  await waitForV4Pane(
    (snapshot) => snapshot.sessionId === sessionId,
    `session ${sessionId} was not reopened`,
    60_000,
  );
}

describe("Dynamic workflow - tool cards for querying instances", () => {
  let sessionA = "";
  let runA = "";
  let runB = "";
  let qid = "";
  let getALive: StatusCard | undefined;
  let getAStopped: StatusCard | undefined;
  let getB: StatusCard | undefined;
  let listLive: ListCard | undefined;
  let listFinal: ListCard | undefined;
  let listLimited: ListCard | undefined;

  before(async () => {
    await rm(gatePath(), { force: true });
    await prepareV4ConversationE2E();
    // The assertions below use Chinese copy: the UI language is pinned and does not follow the host system language (English by default in the container).
    await pinE2ELocale("zh-CN");
  });
  after(async () => {
    await rm(gatePath(), { force: true });
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it('DWL-01 live run: the status card reads out the summary sentence, phase track, roster, health row and pending questions; the list card has one line and marks "this session"', async function () {
    this.timeout(360_000);
    await sendV4Prompt("E2E_DWL_START use a workflow to organize and check the items.");
    await approveV4Permission();
    await modelText("toolu_dwl_create");
    await finishTurn("E2E_DWL_STARTED");
    const digest = $(`${RUN_DIGEST}[data-workflow-run-status="running"]`);
    await digest.waitForExist({ timeout: 60_000 });
    runA = (await digest.getAttribute("data-workflow-run-id")) ?? "";
    expect(runA).not.toBe("");
    const paneSession = (await getV4PaneSnapshot()).sessionId;
    if (!paneSession || paneSession === "draft") throw new Error("no real sessionId");
    sessionA = paneSession;

    // Open the gate: the second subagent starts and parks; after the turn woken by the escalation notification finishes, the main agent is idle while the run is still running.
    await openGate();
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: ["<workflow-escalation>"] },
      "the escalation notification did not wake the main agent",
      120_000,
    );
    await finishTurn("E2E_DWL_SEEN");

    await sendV4Prompt(`E2E_DWL_LOOK ${runIdHint(runA)} see where this workflow is now.`);
    const model = await modelText("toolu_dwl_look_get");
    const listModel = await modelText("toolu_dwl_look_list");
    await finishTurn("E2E_DWL_LOOK_DONE");

    getALive = await readStatusCard("toolu_dwl_look_get");
    // The summary sentence is assembled by the tool from structured fields, not by the model; the folded row and the expanded body share the same lead sentence.
    expect(getALive.summary).toMatch(
      /^Running for .+, in phase 2 of 3 \(Verify\)\. \d+ of \d+ dispatched steps settled, 1 running \(1 parked\)\. 1 question awaiting your answer\. Last progress .+ ago\.$/u,
    );
    expect(getALive.summaryLine).toBe(getALive.summary);
    expect(
      String(await $(blockSelector("toolu_dwl_look_get")).getProperty("textContent")),
    ).toContain("工作流状态");
    expect(getALive.header).toContain(RUN_NAME);

    // Phase track: declaration order, past / current / not reached; `ahead` has neither rounds nor steps.
    expect(getALive.phases).toHaveLength(3);
    expect(getALive.phases[0]).toContain("1. Prepare 已完成 1 轮");
    expect(getALive.phases[1]).toContain("2. Verify 进行中 1 轮");
    expect(getALive.phases[1]).toContain("1 步运行中");
    expect(getALive.phases[1]).toContain("已进行");
    expect(getALive.phases[2]).toBe("3. Wrap up 待开始");

    // Roster: who, address, phase, stage, plus what this phase should say; a finished responder in a live run is "idle", a parked one says which question it waits for.
    expect(getALive.subagents).toHaveLength(2);
    expect(getALive.subagents[0]).toMatch(/^Organizer \S+@\d+ 空闲 阶段 Prepare 1 步/u);
    expect(getALive.subagents[1]).toMatch(
      /^Verifier \S+@\d+ 停驻 阶段 Verify 等待问题 dwfq-\S+ 的答复/u,
    );
    expect(getALive.subagents[1]).toContain("任务：E2E_DWL_CHECK");
    qid = /dwfq-[^\s]+/u.exec(getALive.subagents[1] ?? "")?.[0] ?? "";
    expect(qid).not.toBe("");

    // Health row and footer: a live run reports last progress, not stalled, and node count; this session owns the run and can see pending questions.
    expect(getALive.health).toContain("最近进展");
    expect(getALive.health).toContain("未停滞");
    expect(getALive.questionsUnknown).toBe(false);
    expect(getALive.body).toMatch(/运行中·?\s*·?\s*\d+\/\d+ 步/u);
    expect(getALive.body).toContain("1 个节点运行中");
    // A non-completed run renders the log tail on the card.
    expect(getALive.body).toContain("E2E_DWL_LOG Items listed");

    // The same facts reach the model: pending questions come before health, roster and logs, and name the answering tool.
    expect(model).toContain(`<run_id>${runA}</run_id>`);
    expect(model).toContain("<owned_by_this_session>true</owned_by_this_session>");
    expect(model).toContain(qid);
    expect(model).toContain(QUESTION);
    expect(model).toContain("ResolveWorkflowQuestion");
    expect(model.indexOf("<pending_questions>")).toBeGreaterThan(-1);
    expect(model.indexOf("<pending_questions>")).toBeLessThan(model.indexOf("<health>"));
    expect(model.indexOf("<health>")).toBeLessThan(model.indexOf("<subagents>"));
    expect(model).toContain("<amendable>");

    // List card: one line, running, label is the run name, marked "this session", no warning.
    listLive = await readListCard("toolu_dwl_look_list");
    expect(listLive.rows.map((row) => [row.id, row.status])).toEqual([[runA, "running"]]);
    expect(listLive.text).toContain("运行中");
    expect(listLive.text).toContain(RUN_NAME);
    expect(listLive.text).toContain("本会话");
    expect(listLive.text).not.toContain("可能已中断");
    expect(
      String(await $(blockSelector("toolu_dwl_look_list")).getProperty("textContent")),
    ).toContain("1 个实例");
    expect(listModel).toMatch(new RegExp(`id="${runA}"[^\\n]*status="running"`, "u"));
    expect(listModel).toContain('owned_by_this_session="true"');
    expect(listModel).toContain('label_source="name"');
  });

  it('DWL-02 another session reads the same live run: no "this session" mark, warns "may have been interrupted", states pending questions are invisible, and no subagent is marked parked', async function () {
    this.timeout(240_000);
    // Return the preparation assistant to a new draft in the fixture project: the list can only find this run under the same cwd.
    await prepareV4ConversationE2E();
    await sendV4Prompt(
      `E2E_DWL_PEEK ${runIdHint(runA)} look at the other workflows in this project.`,
    );
    const listModel = await modelText("toolu_dwl_peek_list");
    const model = await modelText("toolu_dwl_peek_get");
    await finishTurn("E2E_DWL_PEEK_DONE");

    const list = await readListCard("toolu_dwl_peek_list");
    expect(list.rows.map((row) => [row.id, row.status])).toEqual([[runA, "running"]]);
    expect(list.text).toContain("可能已中断");
    expect(list.text).not.toContain("本会话");
    expect(listModel).toContain('owned_by_this_session="false"');
    expect(listModel).toContain('possibly_interrupted="true"');

    const card = await readStatusCard("toolu_dwl_peek_get");
    expect(card.questionsUnknown).toBe(true);
    expect(card.body).toContain("本会话看不到这个实例的待答问题");
    expect(card.body).toContain("本会话无法证实这个实例仍在运行");
    expect(card.summary).toContain("Pending questions are unknown from this session.");
    expect(card.summary).toContain("Owned by another session.");
    expect(card.summary).not.toContain("awaiting your answer");
    // Without the pending-question list, no subagent may be reported as parked.
    expect(card.subagents.join("\n")).not.toContain("停驻");
    expect(model).toContain("<owned_by_this_session>false</owned_by_this_session>");
    expect(model).toContain("<pending_questions>");
    expect(model).not.toContain(qid);

    await selectV4TaskById(sessionA, 60_000);
    await waitForV4Pane(
      (pane) => pane.sessionId === sessionA,
      "did not return to the original session",
      60_000,
    );
  });

  it("DWL-03 after a revision: the model surface reads lineage and truncation; status cards for the replaced run and the completed new run", async function () {
    this.timeout(300_000);
    await sendV4Prompt(
      "E2E_DWL_AMEND no need to check; change it to wrap up right after organizing.",
    );
    await modelText("toolu_dwl_amend");
    const summary = $('[data-testid="workflow-tool-summary"][data-tool-call-id="toolu_dwl_amend"]');
    await browser.waitUntil(
      async () => {
        // The replayed turn is short: it may already be over when polled, and the revision row is then folded out of the DOM.
        await openClosedHistoryFolds();
        runB = (await summary.isExisting())
          ? ((await summary.getAttribute("data-workflow-run-id")) ?? "")
          : "";
        return runB !== "";
      },
      { timeout: 60_000, timeoutMsg: "the revision row was not linked to the new run" },
    );
    expect(runB).not.toBe(runA);
    await finishTurn("E2E_DWL_DONE");

    await sendV4Prompt("E2E_DWL_LIST list the workflow instances in this project.");
    const listModel = await modelText("toolu_dwl_list_final");
    const limitedModel = await modelText("toolu_dwl_list_limited");
    const stoppedModel = await modelText("toolu_dwl_get_a_stopped");
    await finishTurn("E2E_DWL_LIST_DONE");

    // Lineage exists only on the model surface: newest first, and both ends name each other.
    expect(listModel.indexOf(`id="${runB}"`)).toBeLessThan(listModel.indexOf(`id="${runA}"`));
    expect(listModel).toMatch(
      new RegExp(
        `id="${runA}" status="stopped" stop_reason="superseded"[^\\n]*superseded[-_]by="${runB}"`,
        "u",
      ),
    );
    expect(listModel).toMatch(
      new RegExp(`id="${runB}" status="completed"[^\\n]*resumed[-_]from="${runA}"`, "u"),
    );
    // limit returns one row; fetching one extra row proves truncation.
    expect(limitedModel).toContain('count="1" truncated="true"');
    expect(limitedModel).toContain(`id="${runB}"`);
    expect(limitedModel).not.toContain(`id="${runA}"`);

    // Replaced run: the process did not exit and restore would be refused; all three surfaces must say the same thing, and a half-finished phase is not written as done.
    expect(stoppedModel).toContain("1 was still running when the run was superseded");
    expect(stoppedModel).not.toContain("owning process exited");
    expect(stoppedModel).not.toContain("the exited process");
    expect(stoppedModel).toMatch(/2\. \S+\s+unfinished/u);
    expect(stoppedModel).toMatch(/in phase 2 of 3/u);
    // Replaced run: the card shows the reason word, the model surface points at the successor, and restore is no longer mentioned.
    getAStopped = await readStatusCard("toolu_dwl_get_a_stopped");
    expect(getAStopped.summary).toMatch(/^Stopped \(superseded\)/u);
    expect(getAStopped.body).toContain("已被替代");
    expect(getAStopped.questionsUnknown).toBe(false);
    expect(stoppedModel).toContain("<superseded>");
    expect(stoppedModel).toContain(`<superseded_by>${runB}</superseded_by>`);
    expect(stoppedModel).not.toContain("<resumable>");

    await sendV4Prompt(`E2E_DWL_GET_B ${runIdHint(runB)} how is the new instance doing?`);
    await modelText("toolu_dwl_get_b");
    await finishTurn("E2E_DWL_GET_B_DONE");
    getB = await readStatusCard("toolu_dwl_get_b");
    expect(getB.summary).toMatch(
      /^Completed in .+, across 2 phases\. 1 step settled, .+ tokens\.$/u,
    );
    // On a completed card the result precedes the phase track (the JSON result uses a code block).
    await expectResultBeforePhases("toolu_dwl_get_b");
    expect(getB.phases).toHaveLength(2);
    expect(getB.phases[0]).toContain("1. Prepare 已完成");
    expect(getB.phases[1]).toContain("2. Wrap up 已完成");
    expect(getB.subagents).toHaveLength(1);
    expect(getB.subagents[0]).toMatch(/^Organizer \S+@\d+ 已完成 阶段 Prepare 1 步/u);
    // That step is a cache imported from the old run: the health row can say so, and a terminal state no longer reports "not stalled".
    expect(getB.health).toContain("1 步命中缓存");
    expect(getB.health).not.toContain("未停滞");
    expect(getB.questionsUnknown).toBe(false);
  });

  // launch.md "Their cards": the list card has one count and one row per run, with no exception for runs that have lineage.
  it('DWL-04 list card after a revision: count, completed new run first, old run stopped and replaced, all marked "this session", truncation explained', async function () {
    this.timeout(120_000);
    await revealCard("toolu_dwl_list_final");
    expect(await blockText("toolu_dwl_list_final")).toContain("2 个实例");
    listFinal = await readListCard("toolu_dwl_list_final");
    expectFinalRows(listFinal);
    expect(listFinal.text).not.toContain("只显示最近的实例");

    await revealCard("toolu_dwl_list_limited");
    expect(await blockText("toolu_dwl_list_limited")).toContain("1 个实例");
    listLimited = await readListCard("toolu_dwl_list_limited");
    expect(listLimited.rows.map((row) => row.id)).toEqual([runB]);
    expect(await blockText("toolu_dwl_list_limited")).toContain("只显示最近的实例");
  });

  it("DWL-05 full restart: the old status card is unchanged and a new query reads the same content from the journal", async function () {
    this.timeout(360_000);
    await relaunchApp(sessionA);

    // The old card renders the snapshot from that time: age is computed against the snapshot instant, so a restart does not drift the reading.
    expect(await readStatusCard("toolu_dwl_get_b")).toEqual(getB);
    expect(await readStatusCard("toolu_dwl_get_a_stopped")).toEqual(getAStopped);
    expect(await readListCard("toolu_dwl_look_list")).toEqual(listLive);
    expect(await readStatusCard("toolu_dwl_look_get")).toEqual(getALive);

    await sendV4Prompt(`E2E_DWL_AFTER ${runIdHint(runB)} look again after the restart.`);
    await modelText("toolu_dwl_after_get");
    const listModel = await modelText("toolu_dwl_after_list");
    await finishTurn("E2E_DWL_AFTER_DONE");

    // The new process has no in-memory state for these runs and reads everything from the journal: summary, phases and roster match the pre-restart values.
    const fresh = await readStatusCard("toolu_dwl_after_get");
    expect(fresh.summary).toBe(getB?.summary);
    expect(fresh.phases).toEqual(getB?.phases);
    expect(fresh.subagents).toEqual(getB?.subagents);
    expect(fresh.health).toContain("1 步命中缓存");
    await expectResultBeforePhases("toolu_dwl_after_get");

    // The parent session is still this session, so it remains \"this session\" after restart; both are terminal, with no \"may have been interrupted\".
    expect(listModel.match(/owned_by_this_session="true"/gu)).toHaveLength(2);
    expect(listModel).not.toContain("possibly_interrupted");
  });

  it("DWL-06 list card after a full restart: the old card is unchanged and the new query reads the same rows", async function () {
    this.timeout(120_000);
    await revealCard("toolu_dwl_after_list");
    expect(await blockText("toolu_dwl_after_list")).toContain("2 个实例");
    const freshList = await readListCard("toolu_dwl_after_list");
    expectFinalRows(freshList);
    expect(freshList.text).not.toContain("可能已中断");
    // Time and tokens both come from the journal and match cell by cell; when DWL-04 is red there is no baseline, so only the checks above are compared.
    if (listFinal) {
      expect(freshList.rows).toEqual(listFinal.rows);
      expect(await readListCard("toolu_dwl_list_final")).toEqual(listFinal);
      expect(await readListCard("toolu_dwl_list_limited")).toEqual(listLimited);
    }
  });

  /** Revised list: newest update first; the new run is completed, the old run is stopped with reason \"replaced\"; both belong to this session. */
  function expectFinalRows(card: ListCard) {
    expect(card.rows.map((row) => [row.id, row.status])).toEqual([
      [runB, "completed"],
      [runA, "stopped"],
    ]);
    expect(card.rows[0]?.cells.join(" ")).toContain("已完成");
    expect(card.rows[1]?.cells.join(" ")).toContain("已停止");
    expect(card.rows[1]?.cells.join(" ")).toContain("已被替代");
    for (const row of card.rows) {
      expect(row.cells.join(" ")).toContain(RUN_NAME);
      expect(row.cells.join(" ")).toContain("本会话");
      // A row also carries time and tokens: two cells beyond status, label and \"this session\".
      expect(row.cells.length).toBeGreaterThanOrEqual(5);
      expect(row.title).toBe(row.id);
    }
  }
});
