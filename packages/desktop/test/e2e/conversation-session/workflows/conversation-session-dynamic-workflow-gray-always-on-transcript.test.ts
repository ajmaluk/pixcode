import { TID_CHAT_WORKFLOW_RUN_DIGEST } from "@pixcode/shared";
import { TID_LOGIN_USE_API_KEY_BUTTON, TID_TASK_ITEM, testId } from "@pixcode/shared/test-ids";
import { getLatestUpstreamToolResultByToolCallId } from "#e2e/helpers/conversation-session-network";
import { clearAppData, pinE2ELocale } from "#e2e/helpers/desktop-app";
import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import {
  approveV4Permission,
  getV4PaneSnapshot,
  loginWithApiKey,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
  waitForV4PermissionDialog,
} from "#e2e/helpers/v4-conversation";

// Script transcript（docs/dynamic-workflow/transcript-and-notifications.md「The script transcript」
// 「The epilogue fold」、docs/dynamic-workflow/authoring.md「Running commands: `world.run`」
// "Progress: `log` and `report`"):
// The first stage "check" runs four deterministic `node -e` commands - success with stdout, non-zero exit with stderr, 260 line length output
// (The text is cut at line 200), `output: { tail: 16 }`, leaving only the tail - one `log` before and after; in the second stage, a sub-agent reviews.
//
// The file name contains `gray-always-on`: configure the mock gateway to issue alwaysOn according to the file name, and the workflow tool will be in the tool set.
// case-local Playback only determines model calls; commands are determined by real run The engine executes and writes journal, the panel reads the two real journal Query.
// The reviewer's answer is to use controlled flow suspension: When run stops in the second stage, it asserts the running state of the panel and then releases it, without relying on delay to grab the timing.
const RUN_NAME = "E2E check commands";
const RUN_DIGEST = `[data-testid^="${TID_CHAT_WORKFLOW_RUN_DIGEST}"]`;
const HELD_AGENT_FIXTURE = "dwt-agent";
const OK_STDOUT = "E2E_DWT_OK_1\nE2E_DWT_OK_2\nE2E_DWT_OK_3\nE2E_DWT_OK_4\n";
// The card displays the command line by argv: arguments with spaces or quotes are quoted as a JSON string (formatCommandLine).
const COMMANDS = [
  `node -e "console.log('E2E_DWT_OK_1');console.log('E2E_DWT_OK_2');console.log('E2E_DWT_OK_3');console.log('E2E_DWT_OK_4')"`,
  `node -e "console.error('Error: E2E_DWT_BAD config missing');process.exit(3)"`,
  `node -e "for(let i=1;i<=260;i++)console.log('E2E_DWT_LONG_'+i)"`,
  `node -e "process.stdout.write('E2E_DWT_HEAD_'.repeat(20)+'E2E_DWT_TAIL_END')"`,
];

interface ScriptCard {
  key: string | null;
  status: string | null;
  open: boolean;
  firstLine: string;
  command: string;
  statusWord: string;
  statusFailed: boolean;
  statusTitle: string | null;
  result: string;
  peek: { text: string; error: boolean }[];
}

let sessionId = "";
let runId = "";
let cardsBeforeReload: ScriptCard[] = [];

function paneSelector() {
  return `[data-testid="workflow-workspace-pane"][data-workflow-run-id="${runId}"]`;
}

/** Read out the visible material of each card in the panel (use textContent: getText may be an empty string during the arrival animation). */
function readScriptCards(): Promise<ScriptCard[]> {
  return browser.execute((selector: string) => {
    const pane = document.querySelector<HTMLElement>(selector);
    if (!pane) return [];
    const text = (element: Element | null | undefined) =>
      (element?.textContent ?? "").replace(/\s+/g, " ").trim();
    return Array.from(
      pane.querySelectorAll<HTMLElement>('[data-testid="workflow-workspace-card"]'),
    ).map((card) => {
      const status = card.querySelector<HTMLElement>('[data-testid="workflow-workspace-status"]');
      const peek = card.querySelector<HTMLElement>('[data-testid="workflow-workspace-peek"]');
      return {
        key: card.dataset.cardKey ?? null,
        status: card.dataset.status ?? null,
        open: card.dataset.open === "true",
        // First row of middle column: verb + command line.
        firstLine: text(card.children[1]?.firstElementChild),
        command: card.querySelector("code")?.textContent ?? "",
        statusWord: text(status),
        statusFailed: status?.dataset.failed === "true",
        statusTitle: status?.getAttribute("title") ?? null,
        result: text(card.querySelector('[data-testid="workflow-workspace-result"]')),
        peek: Array.from(peek?.children ?? []).map((line) => ({
          text: line.textContent ?? "",
          error: line.classList.contains("text-destructive"),
        })),
      };
    });
  }, paneSelector());
}

/** Wait until all four cards are drawn, and retrieve all the folded cards through peek (peek only retrieves the text when the card rolls into the viewport; there is no peek for the expanded card). */
async function waitForSettledCards(timeoutMsg: string): Promise<ScriptCard[]> {
  let cards: ScriptCard[] = [];
  await browser.waitUntil(
    async () => {
      cards = await readScriptCards();
      return (
        cards.length === 4 &&
        cards.every((card) => card.status === "completed" && (card.open || card.peek.length > 0))
      );
    },
    { timeout: 60000, timeoutMsg: `${timeoutMsg}; last read ${JSON.stringify(cards)}` },
  );
  return cards;
}

/** The result row of a click card switches to expand: the center of the card may fall on peek, but the click in peek does not collapse (document "Cards"). */
async function toggleCard(index: number) {
  const card = (await $(paneSelector()).$$('[data-testid="workflow-workspace-card"]'))[index]!;
  await card.$('[data-testid="workflow-workspace-result"]').click();
  return card;
}

/** Expanded card: Wait for the text to be retrieved (footer appears), read the text, stderr section, footer and truncation instructions. */
async function readCardBody(index: number) {
  let body: {
    text: string;
    stdout: string;
    stderr: string | null;
    footer: string;
    note: string | null;
  } | null = null;
  await browser.waitUntil(
    async () => {
      body = await browser.execute(
        (selector: string, position: number) => {
          const card = document.querySelectorAll(
            `${selector} [data-testid="workflow-workspace-card"]`,
          )[position];
          const root = card?.querySelector('[data-testid="workflow-workspace-card-body"]');
          const footer = root?.querySelector('[data-testid="workflow-workspace-card-footer"]');
          if (!root || !footer) return null;
          // The stdout of the text is the first <pre> outside the stderr section after the command line.
          const stdout = Array.from(root.querySelectorAll("pre")).find(
            (pre) =>
              !pre.closest('[data-testid="workflow-workspace-stderr"]') &&
              pre.previousElementSibling?.textContent !== "$",
          );
          const stderr = root.querySelector('[data-testid="workflow-workspace-stderr"] pre');
          return {
            text: root.textContent ?? "",
            stdout: stdout?.textContent ?? "",
            stderr: stderr?.textContent ?? null,
            footer: (footer.textContent ?? "").replace(/\s+/g, " ").trim(),
            note: footer.querySelector("p")?.textContent ?? null,
          };
        },
        paneSelector(),
        index,
      );
      return body !== null;
    },
    { timeout: 30000, timeoutMsg: `the body of card ${index + 1} could not be fetched` },
  );
  return body!;
}

/** Open the script transcript from the "Inspect" site of the run card (the pill's accessible name is "Open script step at {phase}"). */
async function openScriptTranscript() {
  const pill = await $(`${RUN_DIGEST}[data-workflow-run-id="${runId}"]`).$(
    'button[data-testid="workflow-agent-pill"][aria-label="打开 Check 处的脚本步骤"]',
  );
  await pill.waitForClickable({ timeout: 60000 });
  await pill.click();
  await $(paneSelector()).waitForDisplayed({ timeout: 30000 });
}

/** Renderer reloading: Host and CLI do not change, only a new renderer is replaced (the cache of the text is cleared accordingly). */
async function reloadRenderer() {
  await browser.refresh();
  const login = $(`[data-testid="${TID_LOGIN_USE_API_KEY_BUTTON}"]`);
  const task = $(`[data-testid="${testId(TID_TASK_ITEM, sessionId)}"]`);
  await browser.waitUntil(async () => (await login.isDisplayed()) || (await task.isExisting()), {
    timeout: 60000,
    timeoutMsg: "after the renderer reload there was neither a sign-in page nor a task item",
  });
  if (await login.isDisplayed()) await loginWithApiKey();
  // Language pinning is only in memory; new renderers need to be re-pinned.
  await pinE2ELocale("zh-CN");
  if ((await getV4PaneSnapshot()).sessionId !== sessionId) {
    await selectV4TaskById(sessionId, 60000);
  }
  await waitForV4Pane(
    (snapshot) => snapshot.sessionId === sessionId,
    `did not reopen session ${sessionId}`,
    60000,
  );
}

describe("Dynamic workflow · script transcript", () => {
  before(async () => {
    await prepareV4ConversationE2E();
    // Assert Chinese copy: fixed interface language, does not follow the host system language (default English in the container).
    await pinE2ELocale("zh-CN");
  });
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it('DWT-01 Open the tab from the script pill in the "Check" station: write the run name and running in the header, four command cards in one chapter in order of execution, log is not stuck; the success card peeks the last three lines, expands with $ command line and Copy; the exit code of the failure card is marked red, stderr is separated into segments', async function () {
    this.timeout(300000);
    await sendV4Prompt(
      "E2E_DWT_START run a few check commands with a workflow, then let a subagent review them.",
    );
    await waitForV4PermissionDialog();
    await approveV4Permission();
    await browser.waitUntil(
      async () =>
        (await getLatestUpstreamToolResultByToolCallId("toolu_dwt_create"))?.isError === false,
      { timeout: 60000, timeoutMsg: "CreateWorkflow did not execute successfully" },
    );
    const toolResult = await getLatestUpstreamToolResultByToolCallId("toolu_dwt_create");
    const launched = /started in the background with ID: (\S+?)\./.exec(toolResult?.content ?? "");
    expect(launched).not.toBeNull();
    runId = launched![1]!;
    await waitForV4AssistantMessageContaining("E2E_DWT_STARTED", 60000);
    sessionId = (await getV4PaneSnapshot()).sessionId ?? "";
    expect(sessionId).not.toBe("draft");

    // run stops at the second stage: the reviewer's answer is suspended and the four commands have been run.
    const digest = await $(`${RUN_DIGEST}[data-workflow-run-id="${runId}"]`);
    await digest.waitForDisplayed({ timeout: 120000 });
    await browser.waitUntil(
      async () =>
        (await digest.$$('[data-testid="workflow-agent-pill"][data-agent-status="running"]')
          .length) === 1,
      { timeout: 120000, timeoutMsg: "the reviewer did not enter the running state" },
    );

    await openScriptTranscript();
    const pane = $(paneSelector());
    await expect(pane.$('[data-testid="workflow-workspace-title"]')).toHaveText(RUN_NAME);
    await expect(pane.$('[data-testid="workflow-workspace-run-status"]')).toHaveText("运行中");

    const cards = await waitForSettledCards(
      "the panel did not draw the four finished command cards",
    );
    // One card corresponds to one world.run, according to the admission order; `log` has no site and does not enter the journal, so it cannot be a card.
    expect(cards.map((card) => card.command)).toEqual(COMMANDS);
    for (const card of cards) {
      expect(card.firstLine.startsWith("已执行")).toBe(true);
      expect(card.firstLine).not.toContain("E2E_DWT_LOG");
    }
    // Chapter: Continuous cards of the same stage are divided into one chapter. The chapter header is the stage name and "4 steps"; the second line of the header counts the stages, the number of steps and the duration.
    const chapters = await pane.$$('[data-testid="workflow-workspace-chapter"]');
    expect(chapters).toHaveLength(1);
    const chapterText = await chapters[0]!.getText();
    expect(chapterText).toContain("Check");
    expect(chapterText).toContain("4 步");
    const summary = await pane.$('[data-testid="workflow-workspace-summary"]').getText();
    expect(summary).toContain("1 个阶段");
    expect(summary).toContain("4 步");

    // Success card: exit code 0 green; when closed, peek is the last three non-blank lines of stdout.
    const [ok, bad] = cards;
    expect(ok!.statusWord).toBe("退出码 0");
    expect(ok!.statusFailed).toBe(false);
    expect(ok!.peek.map((line) => line.text)).toEqual([
      "E2E_DWT_OK_2",
      "E2E_DWT_OK_3",
      "E2E_DWT_OK_4",
    ]);
    // Failure card: non-zero exit is a value, the status word "Exit code 3" is marked red, hover to the command line; when stdout is empty, peek takes stderr,
    // Lines like errors are marked red. The number of bytes in the resulting line is 0 B of stdout.
    expect(bad!.statusWord).toBe("退出码 3");
    expect(bad!.statusFailed).toBe(true);
    expect(bad!.statusTitle).toBe(COMMANDS[1]);
    expect(bad!.result).toContain("0 B");
    expect(bad!.peek).toEqual([{ text: "Error: E2E_DWT_BAD config missing", error: true }]);

    // Expand the success card: `$ command line`, stdout, footer "exit code 0" and Copy; there is no stderr section or truncation hint.
    await toggleCard(0);
    const okBody = await readCardBody(0);
    expect(okBody.text).toContain(`$${COMMANDS[0]}`);
    expect(okBody.stdout).toBe(OK_STDOUT);
    expect(okBody.stderr).toBeNull();
    expect(okBody.footer).toContain("退出码 0");
    expect(okBody.note).toBeNull();
    // After expansion, peek gives way to the text.
    expect((await readScriptCards())[0]!.peek).toEqual([]);
    // Copy copies stdout; clicking in the text does not collapse the card.
    await browser.electron.execute((electron) => electron.clipboard.clear());
    const copy = (await pane.$$('[data-testid="workflow-workspace-card"]'))[0]!.$(
      '[data-testid="workflow-workspace-copy"]',
    );
    await copy.click();
    // "Copied" only stops for 1.5 s: wait for it first, then check the clipboard.
    await expect(copy).toHaveText(expect.stringContaining("已复制"));
    // Reason for failure: Windows system clipboard saves plain text LF as CRLF, and reads it back as `\r\n`; the application writes
    // Still stdout original text. After normalizing by LF and then comparing, the assertion is still "the original text of stdout is copied".
    let clipboardText = "";
    await browser
      .waitUntil(
        async () => {
          clipboardText = await browser.electron.execute((electron) =>
            electron.clipboard.readText(),
          );
          return clipboardText.replaceAll("\r\n", "\n") === OK_STDOUT;
        },
        { timeout: 10000, timeoutMsg: "Copy did not write stdout to the clipboard" },
      )
      .catch((error: unknown) => {
        throw new Error(
          `Copy did not write stdout to the clipboard: ${JSON.stringify(clipboardText)}`,
          {
            cause: error,
          },
        );
      });
    expect((await readScriptCards())[0]!.open).toBe(true);

    // Expand failure card: do not write "no output" when there is no stdout, stderr is in a separate paragraph; footer "exit code 3".
    await toggleCard(1);
    const badBody = await readCardBody(1);
    expect(badBody.text).toContain(`$${COMMANDS[1]}`);
    expect(badBody.stderr).toBe("Error: E2E_DWT_BAD config missing\n");
    expect(badBody.text).not.toContain("没有输出");
    expect(badBody.footer).toContain("退出码 3");
  });

  it("DWT-02 long output: peek is the last three lines, expand and draw only the first 200 lines and write truncation instructions; the card in tail mode writes the reserved 16 B, and the text only has the tail", async function () {
    this.timeout(120000);
    if (!runId) throw new Error("DWT-01 did not leave a run");
    const cards = await readScriptCards();
    const [, , long, tail] = cards;

    // Line 260 stdout: peek takes the last three non-empty lines; the result line writes the number of bytes of stdout (4312 B).
    expect(long!.statusWord).toBe("退出码 0");
    expect(long!.peek.map((line) => line.text)).toEqual([
      "E2E_DWT_LONG_258",
      "E2E_DWT_LONG_259",
      "E2E_DWT_LONG_260",
    ]);
    expect(long!.result).toContain("4.2 KB");
    await toggleCard(2);
    const longBody = await readCardBody(2);
    const shown = longBody.stdout.split("\n");
    expect(shown).toHaveLength(200);
    expect(shown[0]).toBe("E2E_DWT_LONG_1");
    expect(shown[199]).toBe("E2E_DWT_LONG_200");
    expect(longBody.stdout).not.toContain("E2E_DWT_LONG_201");
    expect(longBody.note).toMatch(
      /^只显示前 200 行（共 [\d.]+ (B|KB)）；完整结果仍在 journal 里。$/,
    );

    // `output: { tail: 16 }`: The process prints 276 bytes, the journal only saves the last 16 bytes, and 16 B is written on the card.
    expect(tail!.statusWord).toBe("退出码 0");
    expect(tail!.result).toContain("16 B");
    expect(tail!.peek.map((line) => line.text)).toEqual(["E2E_DWT_TAIL_END"]);
    await toggleCard(3);
    const tailBody = await readCardBody(3);
    expect(tailBody.stdout).toBe("E2E_DWT_TAIL_END");
    expect(tailBody.note).toBeNull();
    expect(tailBody.footer).toContain("16 B");
  });

  it("After the DWT-03 run ends, the header changes to completed; the engine endnotes outside the ask text in the sub-agent transcript are folded into the default closed disclosure; the renderer is reloaded and the tab is reopened to draw the same card and text from the journal.", async function () {
    this.timeout(300000);
    if (!runId || !sessionId) throw new Error("DWT-01 did not leave a session and run");
    await releaseControlledReplay(HELD_AGENT_FIXTURE);
    const digest = $(`${RUN_DIGEST}[data-workflow-run-id="${runId}"]`);
    await browser.waitUntil(
      async () => (await digest.getAttribute("data-workflow-run-status")) === "completed",
      { timeout: 120000, timeoutMsg: "the run did not reach the completed state" },
    );
    // The panel subscribes to the parent session projection: the status word of run changes accordingly.
    await expect($(paneSelector()).$('[data-testid="workflow-workspace-run-status"]')).toHaveText(
      "已完成",
    );
    await waitForV4AssistantMessageContaining("E2E_DWT_DONE", 120000);
    // Put away the expanded cards in the first two examples and peek back: the expanded state memory after reloading is empty, compared to the same stacked card.
    for (const [index, card] of (await readScriptCards()).entries()) {
      if (card.open) await toggleCard(index);
    }
    cardsBeforeReload = await waitForSettledCards(
      "the four cards in the panel did not stop at finished after completion",
    );
    expect(cardsBeforeReload.every((card) => !card.open && card.peek.length > 0)).toBe(true);

    // Subagent transcript: The text of the bubble is the instruction written in the script (with the exit code of world.run), and the quality endnote is folded in
    // "Additional Notes on the Workflow Engine" is collapsed by default; after expansion, remove the leading `---` and display it in equal width.
    let opened = false;
    for (const pill of await digest.$$(
      '[data-testid="workflow-agent-pill"][data-agent-open="true"]',
    )) {
      if ((await pill.getText()).includes("Reviewer")) {
        await pill.click();
        opened = true;
        break;
      }
    }
    expect(opened).toBe(true);
    const readBubble = () =>
      browser.execute(() => {
        const bubble = Array.from(
          document.querySelectorAll<HTMLElement>(
            '[data-session-id^="sess_dwf-"] [data-v4-user-input-bubble="true"]',
          ),
        ).find((element) => (element.textContent ?? "").includes("E2E_DWT_TASK"));
        if (!bubble) return null;
        const fold = bubble.querySelector<HTMLElement>('[data-v4-user-input-epilogue="true"]');
        const toggle = fold?.querySelector<HTMLButtonElement>("button");
        const body = fold?.querySelector<HTMLElement>('[data-v4-user-input-epilogue-body="true"]');
        return {
          text: bubble.textContent ?? "",
          label: toggle?.textContent ?? null,
          expanded: toggle?.getAttribute("aria-expanded") ?? null,
          body: body?.textContent ?? null,
        };
      });
    let bubble: Awaited<ReturnType<typeof readBubble>> = null;
    await browser.waitUntil(
      async () => {
        bubble = await readBubble();
        return bubble !== null && bubble.label !== null;
      },
      {
        timeout: 60000,
        timeoutMsg: `the subagent transcript did not draw the ask bubble with the footnote disclosure; last read ${JSON.stringify(bubble)}`,
      },
    );
    expect(bubble!.text).toContain(
      "E2E_DWT_TASK Based on the exit codes 0 and 3 of the two checks, give a one-sentence conclusion.",
    );
    expect(bubble!.label).toBe("工作流引擎附加说明");
    expect(bubble!.expanded).toBe("false");
    expect(bubble!.body).toBeNull();
    expect(bubble!.text).not.toContain("Standard for this result");
    await browser.execute(() => {
      const bubble = Array.from(
        document.querySelectorAll<HTMLElement>(
          '[data-session-id^="sess_dwf-"] [data-v4-user-input-bubble="true"]',
        ),
      ).find((element) => (element.textContent ?? "").includes("E2E_DWT_TASK"));
      bubble
        ?.querySelector<HTMLButtonElement>('[data-v4-user-input-epilogue="true"] button')
        ?.click();
    });
    await browser.waitUntil(async () => (await readBubble())?.body != null, {
      timeout: 10000,
      timeoutMsg: "the footnote body did not appear after opening the disclosure",
    });
    const epilogue = (await readBubble())!.body!;
    expect(epilogue.startsWith("Standard for this result:")).toBe(true);
    expect(epilogue).toContain("call `escalate`");

    // Cold reading: reload the renderer to clear the text cache and expanded state memory; reopen the tab, and reread the list and text from the journal.
    await reloadRenderer();
    await openScriptTranscript();
    const cardsAfterReload = await waitForSettledCards(
      "the panel did not draw the four finished command cards after reload",
    );
    expect(cardsAfterReload).toEqual(cardsBeforeReload);
    await toggleCard(1);
    const badBody = await readCardBody(1);
    expect(badBody.stderr).toBe("Error: E2E_DWT_BAD config missing\n");
    expect(badBody.footer).toContain("退出码 3");
  });
});
