import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { TID_CHAT_WORKFLOW_RUN_DIGEST } from "@pixcode/shared";
import { clearAppData, pinE2ELocale } from "#e2e/helpers/desktop-app";
import { readDynamicWorkflowGrayMockStatus } from "#e2e/helpers/dynamic-workflow-gray";
import { resolveE2ERuntimePath } from "#e2e/helpers/e2e-runtime-paths";
import {
  approveV4Permission,
  getV4ConfigProjection,
  prepareV4ConversationE2E,
  sendV4Prompt,
  startNewV4Draft,
  switchV4Mode,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
  waitForV4PermissionDialogInComposerDock,
} from "#e2e/helpers/v4-conversation";
import {
  getLatestUpstreamToolResultByToolCallId,
  type UpstreamToolResultSnapshot,
} from "#e2e/helpers/conversation-session-network";
import {
  isOutsideClosedHistory,
  openClosedHistoryFolds,
  revealOutsideClosedHistory,
} from "#e2e/helpers/v4-history-folds";

// EvalWorkflowSnippet: A testbed for workflow authoring (docs/dynamic-workflow/authoring.md "EvalWorkflowSnippet"
// "The skill gate"; for the compilation feedback card, see docs/dynamic-workflow/presentation.md "Compiler feedback").
//
// The file name contains `gray-always-on`: configure the mock gateway to issue alwaysOn according to the file name, and the workflow tool will be in the tool set.
// case-local playback only fixes the model's Skill / EvalWorkflowSnippet selection and closing text; real Skill loading, skill gate,
// Fragment compilation, sandbox execution, world reading and writing, confirmation gates and tool results all go through the product link. Fragments are completely transient and cannot be run.
// Each it opens a new session: whether the skill is loaded is determined based on the session history.
const RUN_DIGEST = `[data-testid^="${TID_CHAT_WORKFLOW_RUN_DIGEST}"]`;
const OK_SNIPPET = "dwy-ok-snippet.ts";
const BAD_SNIPPET = "dwy-bad-snippet.ts";
const GATE_OUTPUT = "dwy-gate-output.txt";
const RUNNING_GATE = "dwy-gate-running";
const NOT_EXECUTED_NOTE =
  "NOTE: The snippet was NOT executed — fix the errors above and call the tool again.";

const triggerOf = (toolCallId: string) => `[data-testid="tool-summary-trigger-${toolCallId}"]`;

interface SnippetCardState {
  /** Summary line text (getText may be empty during collapse animation, read textContent). */
  row: string;
  /** Whether the summary line has an expansion entry: non-expandable lines are not aria-expanded. */
  expanded: string | null;
  hasBody: boolean;
  bodyText: string;
  headings: string[];
  result: string | null;
  resultLanguage: string | null;
  runningCode: string | null;
  logs: string | null;
  hasCodeFold: boolean;
  codeText: string | null;
  feedbackCount: string | null;
  feedbackLede: string | null;
  feedbackLines: string[];
}

function readSnippetCard(toolCallId: string): Promise<SnippetCardState | null> {
  return browser.execute((selector: string) => {
    const trigger = document.querySelector<HTMLElement>(selector);
    if (!trigger) return null;
    const root = trigger.parentElement;
    const body = root?.querySelector<HTMLElement>('[data-testid="workflow-snippet-body"]') ?? null;
    // The code block is drawn in the shadow DOM by @pierre/diffs, and the textContent cannot be read: it goes with the shadow root and skips the style node.
    const collect = (node: Node): string => {
      if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
      if (node.nodeName === "STYLE" || node.nodeName === "SCRIPT") return "";
      const shadow = node instanceof Element ? (node.shadowRoot?.childNodes ?? []) : [];
      return [...Array.from(shadow), ...Array.from(node.childNodes)].map(collect).join("");
    };
    const text = (element: Element | null | undefined) =>
      element ? collect(element).replace(/\s+/g, " ").trim() : null;
    const within = (testId: string) => body?.querySelector(`[data-testid="${testId}"]`) ?? null;
    const feedback = within("workflow-compiler-feedback");
    const result = within("snippet-result");
    return {
      row: text(trigger) ?? "",
      expanded: trigger.getAttribute("aria-expanded"),
      hasBody: body !== null,
      bodyText: text(body) ?? "",
      headings: Array.from(body?.querySelectorAll("h4, summary") ?? []).map(
        (element) => text(element) ?? "",
      ),
      result: text(result),
      resultLanguage:
        result?.querySelector("[data-language]")?.getAttribute("data-language") ?? null,
      runningCode: text(within("snippet-running-code")),
      logs: text(within("snippet-logs")?.querySelector("pre")),
      hasCodeFold: within("snippet-code") !== null,
      codeText: text(within("snippet-code")),
      feedbackCount: text(
        feedback?.querySelector('[data-testid="workflow-compiler-feedback-count"]'),
      ),
      feedbackLede: text(
        feedback?.querySelector('[data-testid="workflow-compiler-feedback-lede"]'),
      ),
      feedbackLines: Array.from(
        feedback?.querySelectorAll('[data-testid="workflow-compiler-feedback-line"]') ?? [],
      )
        // Coordinates, text, and codes are three adjacent elements: read them one by one and connect them with spaces.
        .map((line) =>
          Array.from(line.children)
            .map((part) => text(part) ?? "")
            .join(" "),
        ),
    };
  }, triggerOf(toolCallId));
}

// Tool rows that have completed a round are collapsed in the "Processed" fold (collapsed by default). If the row is not in the expanded position, expand all collapsed folds until it appears.
async function revealToolRow(toolCallId: string) {
  await revealOutsideClosedHistory(triggerOf(toolCallId), `tool row did not appear: ${toolCallId}`);
  await browser.execute((selector: string) => {
    document.querySelector(selector)?.scrollIntoView({ block: "center" });
  }, triggerOf(toolCallId));
}

/** Expand the fragment card and wait for content that meets the conditions (the card will be rekeyed when switching to the final state, and cannot be clicked only once). */
async function openSnippetCard(
  toolCallId: string,
  accept: (card: SnippetCardState) => boolean,
  timeoutMsg: string,
): Promise<SnippetCardState> {
  await revealToolRow(toolCallId);
  let last: SnippetCardState | null = null;
  await browser
    .waitUntil(
      async () => {
        // At the end of the round, the cards are folded in place (see helpers/v4-history-folds.ts): the cards being folded are not counted, and the folded cards are re-opened and read again.
        if (!(await isOutsideClosedHistory(triggerOf(toolCallId)))) await openClosedHistoryFolds();
        last = await readSnippetCard(toolCallId);
        if (last?.hasBody && accept(last)) return true;
        await browser.execute((selector: string) => {
          const trigger = document.querySelector<HTMLElement>(selector);
          if (trigger?.getAttribute("aria-expanded") === "false") trigger.click();
        }, triggerOf(toolCallId));
        return false;
      },
      { timeout: 30000 },
    )
    .catch((error: unknown) => {
      throw new Error(`${timeoutMsg}; last read ${JSON.stringify(last)}`, { cause: error });
    });
  return last as unknown as SnippetCardState;
}

async function waitForToolResult(toolCallId: string): Promise<UpstreamToolResultSnapshot> {
  let result: UpstreamToolResultSnapshot | null = null;
  await browser.waitUntil(
    async () => {
      result = await getLatestUpstreamToolResultByToolCallId(toolCallId);
      return result !== null;
    },
    {
      timeout: 90000,
      timeoutMsg: `the tool result of ${toolCallId} did not return to the model request`,
    },
  );
  return result as unknown as UpstreamToolResultSnapshot;
}

/** The return value segment of the model surface: the serialization method is the same as the completion notification (with indentation), and is compared by value. */
function returnValueOf(content: string): unknown {
  const start = content.indexOf("Return value:\n") + "Return value:\n".length;
  const end = content.indexOf("\n\nLogs:\n");
  return JSON.parse(end === -1 ? content.slice(start) : content.slice(start, end));
}

async function waitForTurnIdle(timeoutMsg: string) {
  await waitForV4Pane((pane) => !pane.canStop, timeoutMsg, 60000);
}

async function startSession(mode: "build" | "yolo") {
  await startNewV4Draft();
  await switchV4Mode(mode);
  await browser.waitUntil(async () => (await getV4ConfigProjection()).mode === mode, {
    timeout: 30000,
    timeoutMsg: `composer did not switch to mode=${mode}`,
  });
  await watchPermissionDialogs();
}

// "No pop-up windows" is a denial for a period of time: install the observer before sending, count the pop-up windows from scratch and appear several times, and do not rely on fixed waiting to sample.
async function watchPermissionDialogs() {
  await browser.execute(() => {
    const probe = window as Window & {
      __dwyDialogs?: number;
      __dwyObserver?: MutationObserver;
    };
    probe.__dwyObserver?.disconnect();
    probe.__dwyDialogs = 0;
    const seen = () =>
      Array.from(document.querySelectorAll<HTMLElement>('[role="listbox"]')).some((element) => {
        const label = (element.getAttribute("aria-label") ?? "").trim();
        return label === "Permission required" || label === "需要权限";
      });
    let present = seen();
    const observer = new MutationObserver(() => {
      const now = seen();
      if (now && !present) probe.__dwyDialogs = (probe.__dwyDialogs ?? 0) + 1;
      present = now;
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true });
    probe.__dwyObserver = observer;
  });
}

function permissionDialogCount(): Promise<number> {
  return browser.execute(() => (window as Window & { __dwyDialogs?: number }).__dwyDialogs ?? 0);
}

async function writeRuntimeFile(name: string, content: string) {
  const path = resolveE2ERuntimePath(name);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
}

describe("Dynamic workflow · EvalWorkflowSnippet", () => {
  before(async () => {
    await prepareV4ConversationE2E();
    // Assert Chinese copy: fixed interface language, does not follow the host system language (default English in the container).
    await pinE2ELocale("zh-CN");
    await Promise.all(
      [GATE_OUTPUT, RUNNING_GATE].map((name) => rm(resolveE2ERuntimePath(name), { force: true })),
    );
    await writeRuntimeFile(OK_SNIPPET, 'log("E2E_DWY_PATH_LOG");\nreturn "E2E_DWY_PATH_VALUE";\n');
    await writeRuntimeFile(
      BAD_SNIPPET,
      '// Line 1 is a comment\nconst broken: number = "x";\nreturn broken;\n',
    );
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it('DWY-01 read-only fragment: cannot run without a pop-up window; the model gets the return value and log; the card only draws "workflow fragment · N ms" and the return value, and fragment lines without return values ​​cannot be expanded.', async function () {
    this.timeout(240000);
    expect((await readDynamicWorkflowGrayMockStatus()).scenario).toBe("alwaysOn");

    await startSession("build");
    await sendV4Prompt("E2E_DWY_VALUE_START try a snippet first.");
    await waitForV4AssistantMessageContaining("E2E_DWY_VALUE_DONE", 120000);
    await waitForTurnIdle("the snippet turn did not finish");

    const value = await waitForToolResult("toolu_dwy_value_eval");
    expect(value.isError).toBe(false);
    expect(value.content).toMatch(/^The snippet completed in \d+ms\.\nReturn value:\n/);
    expect(returnValueOf(value.content)).toEqual({
      marker: "E2E_DWY_VALUE",
      sum: 3,
    });
    expect(value.content).toContain("\n\nLogs:\n- E2E_DWY_LOG_FIRST\n- E2E_DWY_LOG_SECOND");

    const empty = await waitForToolResult("toolu_dwy_value_empty");
    expect(empty.isError).toBe(false);
    expect(empty.content).toMatch(
      /^The snippet completed in \d+ms\.\nIt returned no value\.\n\nLogs:\n- E2E_DWY_LOG_ONLY$/,
    );

    // Read-only fragments are silently released; fragments are not included in the run list.
    expect(await permissionDialogCount()).toBe(0);
    expect(await $(RUN_DIGEST).isExisting()).toBe(false);

    // Completed: Only the return value is displayed (JSON beautified), no title, log and code folding, no repetition of time-consuming, PASS and paragraphs given to the model.
    const card = await openSnippetCard(
      "toolu_dwy_value_eval",
      (state) => state.result?.includes("E2E_DWY_VALUE") === true,
      "the snippet card did not draw the return value",
    );
    expect(card.row).toMatch(/工作流片段.*\d+ms/);
    expect(card.row).not.toContain("执行失败");
    expect(card.resultLanguage).toBe("json");
    expect(card.headings).toEqual([]);
    expect(card.logs).toBeNull();
    expect(card.hasCodeFold).toBe(false);
    expect(card.feedbackCount).toBeNull();
    expect(card.bodyText).not.toMatch(/E2E_DWY_LOG_|completed in|Return value:|\d+ms|PASS|通过/);

    // There is no return value: there is only time consumption on the line, there is no expansion entry, and no empty panel is left; the log is only given to the model.
    await revealToolRow("toolu_dwy_value_empty");
    const emptyCard = await readSnippetCard("toolu_dwy_value_empty");
    expect(emptyCard?.row).toMatch(/工作流片段.*\d+ms/);
    expect(emptyCard?.expanded).toBeNull();
    expect(emptyCard?.hasBody).toBe(false);
  });

  it("DWY-02 failure: error log, compilation failure (facade has no agent), return value exceeding the limit, reading outside the workspace, and wall clock timeout are all returned to the model in a structured form; the card takes the form of a general failure summary or compilation feedback card", async function () {
    this.timeout(240000);
    await startSession("build");
    await sendV4Prompt("E2E_DWY_FAIL_START try several snippets that will fail.");
    await waitForV4AssistantMessageContaining("E2E_DWY_FAIL_DONE", 120000);
    await waitForTurnIdle("the failing snippet turn did not finish");

    const thrown = await waitForToolResult("toolu_dwy_fail_throw");
    expect(thrown.content).toMatch(/^The snippet failed \(\w+\): .*E2E_DWY_BOOM/);
    expect(thrown.content).toContain("\n\nLogs:\n- E2E_DWY_BEFORE_THROW");

    const compile = await waitForToolResult("toolu_dwy_fail_compile");
    expect(compile.content).toMatch(/^The snippet has errors:\nL2:C\d+ Cannot find name 'agent'\./);
    expect(compile.content).toContain(NOT_EXECUTED_NOTE);
    // If I can't edit it, nothing will be run: the first line of log will not be left.
    expect(compile.content).not.toContain("E2E_DWY_NEVER_LOGGED");

    const large = await waitForToolResult("toolu_dwy_fail_large");
    expect(large.content).toMatch(/^The snippet failed \(ArtifactTooLarge\): /);
    expect(large.content).toContain("Return a summary");

    // Same as real run world read: Paths outside the workspace are rejected.
    const outside = await waitForToolResult("toolu_dwy_fail_outside");
    expect(outside.content).toMatch(/^The snippet failed \(\w+\): .*is outside the workspace/);

    const timedOut = await waitForToolResult("toolu_dwy_fail_timeout");
    expect(timedOut.content).toMatch(/^The snippet failed \(\w+\): .*1000ms/);

    expect(await permissionDialogCount()).toBe(0);
    expect(await $(RUN_DIGEST).isExisting()).toBe(false);

    // Error thrown: general failure summary (do not write time-consuming), the expansion order is errors, logs, code folding, the error message only appears once.
    const thrownCard = await openSnippetCard(
      "toolu_dwy_fail_throw",
      (state) => state.result?.includes("E2E_DWY_BOOM") === true,
      "the throwing snippet card did not expand the error",
    );
    expect(thrownCard.row).toContain("执行失败");
    expect(thrownCard.row).not.toMatch(/\d+ms/);
    expect(thrownCard.logs).toBe("E2E_DWY_BEFORE_THROW");
    expect(thrownCard.hasCodeFold).toBe(true);
    expect(thrownCard.codeText).toContain("代码");
    // The log is only unpacked in the log section: the error section, and the Logs tail given to the model is unpacked.
    expect(thrownCard.result).not.toContain("E2E_DWY_BEFORE_THROW");

    // Can't compile: Compile feedback card (same as CreateWorkflow), diagnostics are no longer repeated with error text.
    const compileCard = await openSnippetCard(
      "toolu_dwy_fail_compile",
      (state) => state.feedbackCount !== null,
      "the non-compiling snippet card did not expand the compile feedback",
    );
    expect(compileCard.row).toContain("执行失败");
    expect(compileCard.feedbackCount).toBe("1 条");
    expect(compileCard.feedbackLede).toBe(
      "类型检查未通过，脚本未运行；反馈已交回模型，由它修改后重新提交。",
    );
    expect(compileCard.feedbackLines).toHaveLength(1);
    expect(compileCard.feedbackLines[0]).toMatch(/^L2:C\d+ Cannot find name 'agent'.*TS2304$/);
    expect(compileCard.result).toBeNull();
    expect(compileCard.logs).toBeNull();
    expect(compileCard.hasCodeFold).toBe(true);

    const largeCard = await openSnippetCard(
      "toolu_dwy_fail_large",
      (state) => state.result?.includes("ArtifactTooLarge") === true,
      "the oversized snippet card did not expand the error",
    );
    expect(largeCard.row).toContain("执行失败");

    const timeoutCard = await openSnippetCard(
      "toolu_dwy_fail_timeout",
      (state) => state.result?.includes("1000ms") === true,
      "the timed-out snippet card did not expand the error",
    );
    expect(timeoutCard.row).toContain("执行失败");
  });

  it("DWY-03 Skill Gate: When the skill is not loaded, the fragment is rejected (the tool incorrectly names the skill), no pop-up window is displayed, and it is not executed; after loading, the same fragment has world.run, the confirmation gate asks, and is executed only after approval.", async function () {
    this.timeout(240000);
    await startSession("build");
    await sendV4Prompt("E2E_DWY_GATE_START run a snippet that writes a file.");

    const refused = await waitForToolResult("toolu_dwy_gate_eval_1");
    expect(refused.isError).toBe(true);
    expect(refused.content).toContain(
      "EvalWorkflowSnippet needs the `dynamic-workflows` skill loaded in this session before it accepts a script.",
    );
    expect(refused.content).toContain('Call the Skill tool with skill "dynamic-workflows" first');
    expect(refused.content).toContain("then call EvalWorkflowSnippet again. Nothing was started.");

    // Resend after the model is loaded with skills: the first and only window belongs to the second call; the fragment before approval is not executed.
    await waitForV4PermissionDialogInComposerDock(120000);
    expect((await waitForToolResult("toolu_dwy_gate_skill")).isError).toBe(false);
    expect(await permissionDialogCount()).toBe(1);
    await expect(readFile(resolveE2ERuntimePath(GATE_OUTPUT), "utf8")).rejects.toMatchObject({
      code: "ENOENT",
    });

    await approveV4Permission();
    const ran = await waitForToolResult("toolu_dwy_gate_eval_2");
    expect(ran.isError).toBe(false);
    expect(returnValueOf(ran.content)).toEqual({ marker: "E2E_DWY_GATE_VALUE", exitCode: 0 });
    expect(await readFile(resolveE2ERuntimePath(GATE_OUTPUT), "utf8")).toBe("ran\n");
    await waitForV4AssistantMessageContaining("E2E_DWY_GATE_DONE", 60000);
    await waitForTurnIdle("the skill-gate turn did not finish");
    expect(await permissionDialogCount()).toBe(1);

    // General failure summary for walking rejected by gate: Expansion is rejection text, no log and compile feedback.
    const refusedCard = await openSnippetCard(
      "toolu_dwy_gate_eval_1",
      (state) => state.result?.includes("dynamic-workflows") === true,
      "the row denied by the skill gate did not expand the error",
    );
    expect(refusedCard.row).toContain("执行失败");
    expect(refusedCard.logs).toBeNull();
    expect(refusedCard.feedbackCount).toBeNull();

    const ranCard = await openSnippetCard(
      "toolu_dwy_gate_eval_2",
      (state) => state.result?.includes("E2E_DWY_GATE_VALUE") === true,
      "the approved snippet card did not draw the return value",
    );
    expect(ranCard.row).toMatch(/工作流片段.*\d+ms/);
  });

  it('DWY-04 Running: full access to the fragment with world.run without asking; the line reads "Running Workflow Fragment · N s", and the expansion is the code; after the gate file is released, it becomes "Workflow Fragment · N ms" and the return value', async function () {
    this.timeout(240000);
    await startSession("yolo");
    await sendV4Prompt("E2E_DWY_RUNNING_START run a snippet that has to wait.");

    const running = await openSnippetCard(
      "toolu_dwy_running_eval",
      (state) => state.runningCode?.includes("E2E_DWY_RUNNING_VALUE") === true,
      "the running snippet card did not show code after expanding",
    );
    expect(running.row).toMatch(/正在运行工作流片段.*\d+s/);
    expect(running.row).not.toMatch(/\d+ms/);
    expect(running.result).toBeNull();
    expect(await getLatestUpstreamToolResultByToolCallId("toolu_dwy_running_eval")).toBeNull();

    await writeRuntimeFile(RUNNING_GATE, "open\n");
    const done = await waitForToolResult("toolu_dwy_running_eval");
    expect(done.isError).toBe(false);
    expect(returnValueOf(done.content)).toEqual({
      marker: "E2E_DWY_RUNNING_VALUE",
      out: "E2E_DWY_RUNNING_STDOUT",
      // The world.run of the fragment falls in the same workspace as files.*: the file written by the command, glob gives the relative path, and read can read it.
      found: ["dwy-running.txt"],
      written: "E2E_DWY_WRITTEN",
    });
    await waitForV4AssistantMessageContaining("E2E_DWY_RUNNING_DONE", 60000);
    await waitForTurnIdle("the running-snippet turn did not finish");
    expect(await permissionDialogCount()).toBe(0);

    const card = await openSnippetCard(
      "toolu_dwy_running_eval",
      (state) => state.result?.includes("E2E_DWY_RUNNING_STDOUT") === true,
      "the snippet card did not switch to the return value after completion",
    );
    expect(card.row).toMatch(/工作流片段.*\d+ms/);
    expect(card.row).not.toContain("正在运行");
    expect(card.runningCode).toBeNull();
  });

  it("DWY-05 Source: path reads a file and runs as a fragment. The diagnosis is based on the file line and the file is named; the file cannot be read, both code and path are given, or neither is given, each has its own rejection.", async function () {
    this.timeout(240000);
    await startSession("build");
    await sendV4Prompt("E2E_DWY_PATH_START run a snippet by file.");
    await waitForV4AssistantMessageContaining("E2E_DWY_PATH_DONE", 120000);
    await waitForTurnIdle("the path snippet turn did not finish");

    const ok = await waitForToolResult("toolu_dwy_path_ok");
    expect(ok.isError).toBe(false);
    expect(ok.content).toContain("Return value:\n");
    expect(ok.content).toContain("E2E_DWY_PATH_VALUE");
    expect(ok.content).toContain("Logs:\n- E2E_DWY_PATH_LOG");

    const bad = await waitForToolResult("toolu_dwy_path_bad");
    expect(bad.content).toContain("The snippet has errors:");
    expect(bad.content).toMatch(
      new RegExp(`${BAD_SNIPPET.replace(".", "\\.")}:L2:C7 Type 'string' is not assignable`),
    );
    expect(bad.content).toContain(NOT_EXECUTED_NOTE);

    const missing = await waitForToolResult("toolu_dwy_path_missing");
    expect(missing.isError).toBe(true);
    expect(missing.content).toContain("dwy-absent.ts");
    expect(missing.content).toContain("could not be read");

    const both = await waitForToolResult("toolu_dwy_path_both");
    expect(both.isError).toBe(true);
    expect(both.content).toContain(
      "Provide exactly one snippet source: `code` for the snippet inline, or `path` for a file holding it. Passing both is ambiguous.",
    );

    const neither = await waitForToolResult("toolu_dwy_path_neither");
    expect(neither.isError).toBe(true);
    expect(neither.content).toContain(
      "No snippet source arrived. Pass `code` for the snippet inline, or `path` for a file holding it.",
    );

    expect(await permissionDialogCount()).toBe(0);

    // Path cannot be compiled: the same compilation feedback card as inline, the coordinates are file lines.
    const badCard = await openSnippetCard(
      "toolu_dwy_path_bad",
      (state) => state.feedbackCount !== null,
      "the non-compiling path snippet card did not expand the compile feedback",
    );
    expect(badCard.feedbackLines[0]).toMatch(/^L2:C7 .*TS2322$/);
    // The diagnosis only belongs to the compilation feedback card: here I have drawn the full text of the model together with the absolute path of the machine again.
    expect(badCard.bodyText).not.toContain("The snippet has errors");
    expect(badCard.bodyText).not.toContain(BAD_SNIPPET);
  });
});
