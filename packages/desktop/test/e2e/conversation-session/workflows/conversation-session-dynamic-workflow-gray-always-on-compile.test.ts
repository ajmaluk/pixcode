import { join } from "node:path";
import { clearAppData, pinE2ELocale } from "#e2e/helpers/desktop-app";
import { readDynamicWorkflowGrayMockStatus } from "#e2e/helpers/dynamic-workflow-gray";
import {
  hasV4PermissionDialog,
  prepareV4ConversationE2E,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
  waitForV4PermissionDialogInComposerDock,
} from "#e2e/helpers/v4-conversation";
import {
  getLatestUpstreamToolResultByToolCallId,
  type UpstreamToolResultSnapshot,
} from "#e2e/helpers/conversation-session-network";
import { isOutsideClosedHistory, openClosedHistoryFolds } from "#e2e/helpers/v4-history-folds";

// Scripts, skill gates and draft files that cannot be edited (docs/dynamic-workflow/launch.md "Failures that never reach the
// window" "Script files"; docs/dynamic-workflow/authoring.md "The skill gate"; appearance
// docs/dynamic-workflow/presentation.md "Compiler feedback").
//
// The file name contains `gray-always-on`: configure the mock gateway to issue alwaysOn according to the file name, and the workflow tool will be in the tool set.
// case-local playback only fixes the model's Skill / Write / Edit / CreateWorkflow selection and closing text; real Skill
// Loading, skill gate, compilation, draft placement, draft confirmation-free, confirmation window and response all go through the product link. The confirmation window will always refuse to close.
// Can't afford to run. Each it opens a new session: whether the skill is loaded is determined based on the session history.
const WORKFLOW_BLOCK = '[data-workflow-permission-block="true"]';
const RUN_DIGEST = '[data-workflow-run-digest="true"]';
// Reason for fix: The draft path handed to the model by CLI is the native relative path of the platform, which is `.pixcode\workflow-drafts\…` on Windows;
// The old constants are fixed with `/`, and the diagnostic line prefix and NOTE cannot match at all on Windows. Here the expected value is spelled out by platform separator.
const INLINE_DRAFT = join(".pixcode", "workflow-drafts", "E2E_DWE_INLINE.dwf.ts");
const PATH_DRAFT = join(".pixcode", "workflow-drafts", "e2e-dwe-path.dwf.ts");
const FEEDBACK_LEDE = "类型检查未通过，脚本未运行；反馈已交回模型，由它修改后重新提交。";

const triggerOf = (toolCallId: string) => `[data-testid="tool-summary-trigger-${toolCallId}"]`;

interface DraftRowState {
  text: string;
  ordinal: string | null;
  status: string | null;
  lamp: string | null;
}

interface FeedbackCardState {
  title: string;
  count: string;
  lede: string;
  lines: string[];
  hasScript: boolean;
}

/** Wait for the confirmation window to enter the composer dock, and what is shown is this call (identified by the workflow name). */
async function waitForWorkflowWindow(name: string) {
  await waitForV4PermissionDialogInComposerDock(120000);
  await browser.waitUntil(
    async () =>
      browser.execute(
        (selector: string, expected: string) =>
          document.querySelector<HTMLElement>(selector)?.innerText.includes(expected) ?? false,
        WORKFLOW_BLOCK,
        name,
      ),
    { timeout: 30000, timeoutMsg: `the confirmation window did not draw workflow ${name}` },
  );
}

/** Reject the confirmation window: When it is not selected, the first click will only select it, and the next click will answer, so click until the window is closed. */
async function rejectWorkflowWindow() {
  const clickReject = () =>
    browser.execute(() => {
      const option = document.querySelector<HTMLButtonElement>(
        '[data-v4-composer-dock="true"] [role="listbox"] button[role="option"][data-permission-option-kind="rejectOnce"]',
      );
      option?.click();
      return Boolean(option);
    });
  expect(await clickReject()).toBe(true);
  await browser.waitUntil(
    async () => {
      if (!(await hasV4PermissionDialog())) return true;
      await clickReject();
      return false;
    },
    { timeout: 15000, timeoutMsg: "the confirmation window did not close after choosing deny" },
  );
}

async function waitForToolResult(toolCallId: string): Promise<UpstreamToolResultSnapshot> {
  let result: UpstreamToolResultSnapshot | null = null;
  await browser.waitUntil(
    async () => {
      result = await getLatestUpstreamToolResultByToolCallId(toolCallId);
      return result !== null;
    },
    {
      timeout: 60000,
      timeoutMsg: `the tool result of ${toolCallId} did not return to the model request`,
    },
  );
  return result as unknown as UpstreamToolResultSnapshot;
}

async function waitForTurnIdle(timeoutMsg: string) {
  await waitForV4Pane((pane) => !pane.canStop, timeoutMsg, 60000);
}

// "No pop-up confirmation window" was a denial for a period of time: I installed the viewer before sending, and the data permission pop-up window appeared several times from scratch.
// Do not rely on fixed waiting to sample. If the submission window that cannot be written/edited pops up, the count will be more than 1 when the actual workflow confirmation window is reached.
async function watchPermissionDialogs() {
  await browser.execute(() => {
    const probe = window as Window & {
      __dweDialogs?: number;
      __dweObserver?: MutationObserver;
    };
    probe.__dweObserver?.disconnect();
    probe.__dweDialogs = 0;
    const seen = () =>
      Array.from(document.querySelectorAll<HTMLElement>('[role="listbox"]')).some((element) => {
        const label = (element.getAttribute("aria-label") ?? "").trim();
        return label === "Permission required" || label === "需要权限";
      });
    let present = seen();
    const observer = new MutationObserver(() => {
      const now = seen();
      if (now && !present) probe.__dweDialogs = (probe.__dweDialogs ?? 0) + 1;
      present = now;
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true });
    probe.__dweObserver = observer;
  });
}

function permissionDialogCount(): Promise<number> {
  return browser.execute(() => (window as Window & { __dweDialogs?: number }).__dweDialogs ?? 0);
}

// The tool lines for the completed round are stored in the "Processed" fold (folded by default), and the round that is still running is drawn directly on the timeline.
// If the row is not in the DOM, expand all collapsed folds until it appears.
async function revealToolRow(toolCallId: string) {
  const row = $(triggerOf(toolCallId));
  await browser.waitUntil(
    async () => {
      if (await isOutsideClosedHistory(triggerOf(toolCallId))) return true;
      await openClosedHistoryFolds();
      return false;
    },
    { timeout: 30000, timeoutMsg: `tool row did not appear: ${toolCallId}` },
  );
  await browser.execute((selector: string) => {
    document.querySelector(selector)?.scrollIntoView({ block: "center" });
  }, triggerOf(toolCallId));
  return row;
}

/** Each slot on the line: getText may be empty during the folding animation, and textContent will always be read. */
function readDraftRow(toolCallId: string): Promise<DraftRowState | null> {
  return browser.execute((selector: string) => {
    const trigger = document.querySelector<HTMLElement>(selector);
    if (!trigger) return null;
    const read = (testId: string) =>
      trigger.querySelector<HTMLElement>(`[data-testid="${testId}"]`)?.textContent?.trim() ?? null;
    return {
      text: (trigger.textContent ?? "").replace(/\s+/g, " ").trim(),
      ordinal: read("workflow-draft-ordinal"),
      // Reason for repair: The status slot has been changed to "pending correction" and "not running". The two spans are separated by gap-2 (no more midpoint).
      // textContent will directly splice the two paragraphs; read them by sub-nodes and connect them with spaces, corresponding to the two paragraphs of text seen by the user.
      status: (() => {
        const status = trigger.querySelector<HTMLElement>('[data-testid="workflow-draft-status"]');
        if (!status) return null;
        return Array.from(status.children)
          .map((child) => child.textContent?.trim() ?? "")
          .filter(Boolean)
          .join(" ");
      })(),
      lamp:
        trigger
          .querySelector<HTMLElement>('[data-testid="workflow-draft-lamp"]')
          ?.getAttribute("data-draft-lamp") ?? null,
    };
  }, triggerOf(toolCallId));
}

async function waitForDraftRow(
  toolCallId: string,
  accept: (row: DraftRowState) => boolean,
  timeoutMsg: string,
): Promise<DraftRowState> {
  await revealToolRow(toolCallId);
  let last: DraftRowState | null = null;
  await browser
    .waitUntil(
      async () => {
        last = await readDraftRow(toolCallId);
        return last !== null && accept(last);
      },
      { timeout: 30000 },
    )
    .catch((error: unknown) => {
      throw new Error(`${timeoutMsg}; last read ${JSON.stringify(last)}`, { cause: error });
    });
  return last as unknown as DraftRowState;
}

/** Expand the feedback line and read the compile feedback card below it. */
async function openFeedbackCard(toolCallId: string): Promise<FeedbackCardState> {
  await revealToolRow(toolCallId);
  const readCard = () =>
    browser.execute((selector: string) => {
      const trigger = document.querySelector<HTMLElement>(selector);
      const root = trigger?.parentElement;
      const card = root?.querySelector<HTMLElement>('[data-testid="workflow-compiler-feedback"]');
      if (!trigger || !root || !card) return null;
      const read = (testId: string) =>
        card.querySelector<HTMLElement>(`[data-testid="${testId}"]`)?.textContent?.trim() ?? "";
      return {
        title: read("workflow-compiler-feedback-title"),
        count: read("workflow-compiler-feedback-count"),
        lede: read("workflow-compiler-feedback-lede"),
        lines: Array.from(
          card.querySelectorAll<HTMLElement>('[data-testid="workflow-compiler-feedback-line"]'),
        )
          // Coordinates, text, and code are three adjacent elements. textContent will stick them together: read them one by one and connect them with spaces.
          .map((line) =>
            Array.from(line.children)
              .map((part) => (part.textContent ?? "").replace(/\s+/g, " ").trim())
              .join(" "),
          ),
        hasScript: Boolean(root.querySelector('[data-testid="workflow-script-codeblock"]')),
      };
    }, triggerOf(toolCallId));
  let card: FeedbackCardState | null = null;
  await browser.waitUntil(
    async () => {
      card = await readCard();
      if (card) return true;
      await browser.execute((selector: string) => {
        // Reason for repair: After the round, the assistant history is collapsed by default, and the expanded state will be reset back to the default as the group key changes;
        // Only when revealToolRow is expanded once, the group may be collapsed again during card reading (actual test open=false, tool row is not in DOM).
        // In each round, the closed history is opened according to the user's operation, and then the feedback line is opened.
        for (const history of document.querySelectorAll<HTMLElement>(
          '[data-testid^="chat-assistant-history-trigger-"][data-history-open="false"]',
        )) {
          history.click();
        }
        const trigger = document.querySelector<HTMLElement>(selector);
        if (trigger?.getAttribute("aria-expanded") !== "true") trigger?.click();
      }, triggerOf(toolCallId));
      return false;
    },
    {
      timeout: 30000,
      timeoutMsg: `${toolCallId} did not show the compile feedback card after expanding`,
    },
  );
  return card as unknown as FeedbackCardState;
}

/** Diagnostic line for model side: `{path}:L{line}:C{column} {message}`. */
function modelDiagnosticLines(content: string, path: string): string[] {
  return content.split("\n").filter((line) => line.startsWith(`${path}:L`));
}

describe("Dynamic workflow · Compile feedback, skill gates and draft files", () => {
  before(async () => {
    await prepareV4ConversationE2E();
    // Assert Chinese copy: fixed interface language, does not follow the host system language (default English in the container).
    await pinE2ELocale("zh-CN");
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("DWE-01 cannot compile inline scripts: no pop-up window appears, compilation feedback is displayed on each line, and the model is returned according to the draft file line for diagnosis; in the next round, directly change the draft and press path again, and a confirmation window appears.", async function () {
    this.timeout(300000);
    expect((await readDynamicWorkflowGrayMockStatus()).scenario).toBe("alwaysOn");

    await startNewV4Draft();
    await watchPermissionDialogs();
    await sendV4Prompt("E2E_DWE_INLINE use a workflow to check the repository");

    // The next request of the model comes with a diagnosis: the draft has been placed on the disk, the diagnosis line names the draft file, NOTE tells it to change the file, and press path to retry.
    const result = await waitForToolResult("toolu_dwe_inline_create");
    const diagnostics = modelDiagnosticLines(result.content, INLINE_DRAFT);
    expect(result.content).toContain("The workflow script has errors:");
    // The three agents have the same name: the analyzer reports a 9005 in each of the last two places (the analyzer rules do not run when TypeScript has an error, so the script only makes this type of error).
    expect(diagnostics).toHaveLength(2);
    expect(diagnostics[0]).toMatch(
      /:L3:C\d+ two actors are named "E2E_DWE_REVIEWER" \(the first is on line 2\)/,
    );
    expect(diagnostics[1]).toMatch(
      /:L4:C\d+ two actors are named "E2E_DWE_REVIEWER" \(the first is on line 2\)/,
    );
    expect(result.content).toContain(
      `NOTE: The workflow was NOT executed. The script is saved at ${INLINE_DRAFT}. Edit that file in place and resubmit with \`path: "${INLINE_DRAFT}"\``,
    );
    await waitForV4AssistantMessageContaining("E2E_DWE_INLINE_DONE", 60000);
    await waitForTurnIdle("the turn did not settle after compile feedback");

    // Scripts that cannot be compiled will not pop up in any mode and cannot be run.
    expect(await permissionDialogCount()).toBe(0);
    expect(await $(RUN_DIGEST).isExisting()).toBe(false);

    // Row: Category word "workflow draft", first draft, "n places to be corrected, not running", the light of the latest draft is warning color (open).
    const count = diagnostics.length;
    const row = await waitForDraftRow(
      "toolu_dwe_inline_create",
      (state) => state.status !== null,
      "the compile feedback row did not draw the status word",
    );
    expect(row.text).toContain("工作流草稿");
    expect(row.text).toContain("E2E_DWE_INLINE");
    expect(row.ordinal).toBe("第 1 稿");
    expect(row.status).toBe(`${count} 处待修正 未运行`);
    expect(row.lamp).toBe("open");

    // Expand: script + compilation feedback card (title, number of items, sentence, item-by-item diagnosis; the analyzer has its own code to write "rule n" instead of TSn).
    const card = await openFeedbackCard("toolu_dwe_inline_create");
    expect(card.hasScript).toBe(true);
    expect(card.title).toBe("编译反馈");
    expect(card.count).toBe(`${count} 条`);
    expect(card.lede).toBe(FEEDBACK_LEDE);
    expect(card.lines).toHaveLength(count);
    expect(card.lines[0]).toMatch(/^L3:C\d+ two actors are named "E2E_DWE_REVIEWER".*规则 9005$/);
    expect(card.lines[1]).toMatch(/^L4:C\d+ two actors are named "E2E_DWE_REVIEWER".*规则 9005$/);

    // Next round: Directly edit the model inline draft (without Read), press path to retry; the first window that appears is the workflow confirmation window.
    await sendV4Prompt(
      "E2E_DWE_INLINE_FIX revise the draft according to the feedback and resubmit",
    );
    await waitForWorkflowWindow("E2E_DWE_INLINE_FIXED");
    expect(await permissionDialogCount()).toBe(1);
    // Inline drafts are recorded as files written by the model: Edit does not require Read first.
    const edit = await waitForToolResult("toolu_dwe_inline_edit");
    expect(edit.isError).toBe(false);
    expect(edit.content).toContain("E2E_DWE_INLINE.dwf.ts");

    // When there is an updated line in the same lineage, the light of the old feedback line fades to neutral (settled), and everything else remains unchanged.
    const superseded = await waitForDraftRow(
      "toolu_dwe_inline_create",
      (state) => state.lamp === "settled",
      "the old feedback row did not fade after a newer draft appeared",
    );
    expect(superseded.ordinal).toBe("第 1 稿");
    expect(superseded.status).toBe(`${count} 处待修正 未运行`);

    await rejectWorkflowWindow();
    expect((await waitForToolResult("toolu_dwe_inline_resubmit")).isError).toBe(true);
    await waitForV4AssistantMessageContaining("E2E_DWE_INLINE_FIX_DONE", 60000);
    await waitForTurnIdle(
      "the turn did not settle after the resubmitted confirmation window was denied",
    );
    expect(await $(RUN_DIGEST).isExisting()).toBe(false);
  });

  it("DWE-02 Skill Gate: When the dynamic-workflows skill is not loaded, CreateWorkflow is rejected (the tool incorrectly names the skill) and no pop-up window appears; after loading the skill, the same call opens the confirmation window.", async function () {
    this.timeout(240000);
    await startNewV4Draft();
    await watchPermissionDialogs();
    await sendV4Prompt("E2E_DWE_GATE use a workflow to check the repository");

    const refused = await waitForToolResult("toolu_dwe_gate_create_1");
    expect(refused.isError).toBe(true);
    expect(refused.content).toContain(
      "CreateWorkflow needs the `dynamic-workflows` skill loaded in this session before it accepts a script.",
    );
    expect(refused.content).toContain('Call the Skill tool with skill "dynamic-workflows" first');
    expect(refused.content).toContain("then call CreateWorkflow again. Nothing was started.");

    // Recall after the model is loaded with skills: The first and only window painting that appears is the second call.
    await waitForWorkflowWindow("E2E_DWE_GATE_RUN_2");
    expect(await permissionDialogCount()).toBe(1);
    expect(
      await browser.execute(
        (selector: string) => document.querySelector<HTMLElement>(selector)?.innerText ?? "",
        WORKFLOW_BLOCK,
      ),
    ).not.toContain("E2E_DWE_GATE_RUN_1");
    expect((await waitForToolResult("toolu_dwe_gate_skill")).isError).toBe(false);

    // Lines rejected by the gate have no display: no numbering, no compilation feedback.
    const gated = await waitForDraftRow(
      "toolu_dwe_gate_create_1",
      () => true,
      "the row denied by the skill gate was not drawn",
    );
    expect(gated.ordinal).toBeNull();
    expect(gated.status).toBeNull();

    await rejectWorkflowWindow();
    expect((await waitForToolResult("toolu_dwe_gate_create_2")).isError).toBe(true);
    await waitForV4AssistantMessageContaining("E2E_DWE_GATE_DONE", 60000);
    await waitForTurnIdle(
      "the turn did not settle after the skill-gate confirmation window was denied",
    );
    expect(await $(RUN_DIGEST).isExisting()).toBe(false);
  });

  it("DWE-03 path draft: The model writes a script file in the draft directory and submits it according to path. The diagnosis is returned according to the file line (including metadata block) and the card according to the text line; no confirmation is required when changing the draft, and the confirmation window will appear after resubmitting.", async function () {
    this.timeout(240000);
    await startNewV4Draft();
    await watchPermissionDialogs();
    await sendV4Prompt("E2E_DWE_PATH use a workflow to check the repository");

    // Write → CreateWorkflow(path) cannot edit → Edit → CreateWorkflow(path): There is only the final workflow confirmation window along the way.
    await waitForWorkflowWindow("E2E_DWE_PATH_RUN");
    expect(await permissionDialogCount()).toBe(1);

    expect((await waitForToolResult("toolu_dwe_path_write")).isError).toBe(false);
    // The first 3 lines of the file are metadata blocks: for errors in line 2 of the text, the model reads line 5 of the file, which can be directly pasted into Edit.
    const failed = await waitForToolResult("toolu_dwe_path_create_1");
    const diagnostics = modelDiagnosticLines(failed.content, PATH_DRAFT);
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toContain(
      `${PATH_DRAFT}:L5:C7 Type 'string' is not assignable to type 'number'`,
    );
    expect(failed.content).toContain(
      `NOTE: The workflow was NOT executed. The script file is ${PATH_DRAFT}. Edit that file in place and resubmit with \`path: "${PATH_DRAFT}"\``,
    );
    expect((await waitForToolResult("toolu_dwe_path_edit")).isError).toBe(false);

    // Feedback line: Draft 1, 1 to be corrected; there is an updated draft, the light has faded. The coordinates on the card are by text line (L2).
    const feedbackRow = await waitForDraftRow(
      "toolu_dwe_path_create_1",
      (state) => state.status !== null && state.lamp === "settled",
      "the path-submitted feedback row was not drawn as the superseded first draft",
    );
    expect(feedbackRow.ordinal).toBe("第 1 稿");
    expect(feedbackRow.status).toBe("1 处待修正 未运行");
    const card = await openFeedbackCard("toolu_dwe_path_create_1");
    expect(card.count).toBe("1 条");
    expect(card.lines).toHaveLength(1);
    expect(card.lines[0]?.startsWith("L2:C7")).toBe(true);
    expect(card.lines[0]?.endsWith("TS2322")).toBe(true);

    // Reprint line to be confirmed: The second draft of the same turn and the same lineage, write "Draft 2" in the details when in transit.
    const pending = await waitForDraftRow(
      "toolu_dwe_path_create_2",
      (state) => state.ordinal !== null,
      "the pending resubmission row did not write the draft number",
    );
    expect(pending.ordinal).toBe("第 2 稿");
    expect(pending.text).toContain("工作流待确认");
    expect(pending.status).toBeNull();

    await rejectWorkflowWindow();
    expect((await waitForToolResult("toolu_dwe_path_create_2")).isError).toBe(true);
    await waitForV4AssistantMessageContaining("E2E_DWE_PATH_DONE", 60000);
    await waitForTurnIdle(
      "the turn did not settle after the path resubmission confirmation window was denied",
    );
    expect(await $(RUN_DIGEST).isExisting()).toBe(false);
  });
});
