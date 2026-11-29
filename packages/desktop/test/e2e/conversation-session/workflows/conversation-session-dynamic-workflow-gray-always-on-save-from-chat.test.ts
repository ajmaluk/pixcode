import { access, mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  TID_AUTOMATIONS_PAGE_TAB,
  TID_WORKFLOW_CARD,
  TID_WORKFLOW_DETAIL,
  TID_WORKFLOW_LAUNCH_ARG,
  TID_WORKFLOW_LAUNCH_DIALOG,
} from "@pixcode/shared";
import { TID_AUTOMATIONS_OPEN, testId } from "@pixcode/shared/test-ids";
import {
  clearAppData,
  clickTestIdByDom,
  DEFAULT_WORKSPACE,
  pinE2ELocale,
  setInputValueByTestIdDom,
  waitForTestIdByDom,
} from "#e2e/helpers/desktop-app";
import {
  approveV4Permission,
  denyV4PermissionWithFeedback,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
  waitForV4PermissionDialogInComposerDock,
} from "#e2e/helpers/v4-conversation";
import { getLatestUpstreamToolResultByToolCallId } from "#e2e/helpers/conversation-session-network";
import { expandToolCallDetails } from "#e2e/helpers/conversation-session-tool";
import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import { isOutsideClosedHistory, openClosedHistoryFolds } from "#e2e/helpers/v4-history-folds";

// Save workflows from conversations (docs/dynamic-workflow/launch.md "Saved workflows",
// docs/dynamic-workflow/transcript-and-notifications.md "Saving the run, and running it again"):
// - DWS-02: The model calls SaveWorkflow, the user allows it, the file is dropped into the project directory, and the hub lists it;
// - DWS-03: Re-save with the same name: refuse to move the file and allow overall replacement;
// - DWS-04: Complete the save pop-up layer of the card: name, scope, consequence sentence, coverage and masking, write failure, direct save;
// - DWS-05: Skill is not loaded, run from saved source: list, wrong name, wrong arguments, confirmation window, completion card saved.
//
// The file name contains `gray-always-on`: configure the mock gateway to issue alwaysOn according to the file name, and the workflow tool will be in the tool set.
// Playback only determines the selection of the model; the skill door, confirmation window, disk writing, saved analysis, compilation, run engine and notification go through the product link.
// New sessions must be opened from the project line: the sidebar "New Tasks" falls in a draft virtual workspace, and the `.pixcode/workflows/` there does not belong to this project.
// The writing failure is caused by changing the directory to an ordinary file with the same name: the container may be root, and the permission bit cannot block writing, and root cannot pass this path.
const NAME = "dws-release-check";
const WORKFLOWS_DIR = join(DEFAULT_WORKSPACE, ".pixcode", "workflows");
const WORKFLOW_FILE = join(WORKFLOWS_DIR, `${NAME}.dwf.ts`);
const VERBATIM_NAME = "dws-verbatim";
const VERBATIM_FILE = join(WORKFLOWS_DIR, `${VERBATIM_NAME}.dwf.ts`);
const BROKEN_FILE = join(WORKFLOWS_DIR, "dws-broken.dwf.ts");
const SHADOWED_NAME = "dws-shadowed";
// The HOME of the agent process is one level above DEFAULT_WORKSPACE (same fact as automations-workflows-hub).
const GLOBAL_DIR = join(dirname(DEFAULT_WORKSPACE), ".pixcode", "workflows");
const SHADOWED_FILE = join(GLOBAL_DIR, `${SHADOWED_NAME}.dwf.ts`);
// It matches the script in the replay verbatim.
const SCRIPT_V1 =
  'phase("Check");\nreturn `E2E_DWS_RESULT_V1 ${String(args.target)} ${String(args.skipTests)}`;\n';
const SCRIPT_V2 =
  'phase("Recheck");\nreturn `E2E_DWS_RESULT_V2 ${String(args.target)} ${String(args.skipTests)}`;\n';
const SCRIPT_C =
  'phase("Organize");\nreturn "E2E_DWS_C_RESULT The run used by the dialog has completed.";\n';
const RUN_C = "E2E save dialog";

const BLOCK = '[data-save-workflow-permission-block="true"]';
const POPOVER = '[data-testid="workflow-save-popover"]';

function completionCard(name: string) {
  return $(
    `//*[@data-workflow-completion-card="true"][.//*[@data-testid="workflow-card-name" and normalize-space()="${name}"]]`,
  );
}

async function textOf(selector: string): Promise<string> {
  return String((await $(selector).getProperty("textContent")) ?? "").trim();
}

// The drop point of the confirmation window is the native absolute path of the host OS (`C:\...\.pixcode\workflows\x.dwf.ts` for Windows).
// The assertion only cares about the relative segments within the project, so first normalize the delimiter to `/` and then compare, otherwise it will fail on Windows.
function toPosixSeparators(text: string): string {
  return text.replaceAll("\\", "/");
}

async function fileExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function waitForText(selector: string, expected: string, timeoutMsg: string) {
  await browser.waitUntil(async () => (await textOf(selector)).includes(expected), {
    timeout: 15000,
    timeoutMsg: `${timeoutMsg} (actual: ${await textOf(selector).catch(() => "<read failed>")})`,
  });
}

function readWindowOptionKinds(): Promise<(string | null)[]> {
  return browser.execute(() =>
    Array.from(
      document.querySelectorAll<HTMLButtonElement>(
        '[data-v4-composer-dock="true"] [role="listbox"] button[role="option"]',
      ),
    ).map((button) => button.getAttribute("data-permission-option-kind")),
  );
}

async function waitForToolResult(toolCallId: string, isError: boolean) {
  await browser.waitUntil(
    async () => (await getLatestUpstreamToolResultByToolCallId(toolCallId))?.isError === isError,
    {
      timeout: 60000,
      timeoutMsg: `the tool_result of ${toolCallId} did not arrive (expected isError=${isError})`,
    },
  );
  return String((await getLatestUpstreamToolResultByToolCallId(toolCallId))?.content ?? "");
}

// Tool rows that have completed a round are collapsed in the "processed" fold: if the row is not in the DOM, all collapsed folds are expanded until it appears.
async function revealToolBlock(toolCallId: string) {
  const selector = `[data-tool-call-id="${toolCallId}"]`;
  await browser.waitUntil(
    async () => {
      if (await isOutsideClosedHistory(selector)) return true;
      await openClosedHistoryFolds();
      return false;
    },
    { timeout: 30000, timeoutMsg: `tool row did not appear: ${selector}` },
  );
  return selector;
}

async function chooseScope(label: string) {
  await $('[data-testid="workflow-save-scope"]').click();
  const option = $(`//*[@role="option"][contains(normalize-space(), "${label}")]`);
  await option.waitForDisplayed({ timeout: 10000 });
  await option.click();
  await waitForText('[data-testid="workflow-save-scope"]', label, "the scope did not switch");
}

describe("Dynamic workflow · Save from conversation", () => {
  before(async () => {
    await prepareV4ConversationE2E();
    // Assert Chinese copy: fixed interface language, does not follow the host system language (default English in the container).
    await pinE2ELocale("zh-CN");
    await rm(WORKFLOWS_DIR, { recursive: true, force: true });
    await mkdir(GLOBAL_DIR, { recursive: true });
    await writeFile(
      SHADOWED_FILE,
      `/* pixcode-workflow\ndescription: E2E 全局同名\n*/\nreturn 1;\n`,
    );
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await rm(WORKFLOWS_DIR, { recursive: true, force: true });
    await rm(SHADOWED_FILE, { force: true });
    await clearAppData();
  });

  it("DWS-02 model call SaveWorkflow: The window gives the path, description, actual parameters and only allows and rejects; after allowing, the file is dropped into the project directory according to the format, and the hub lists it", async function () {
    this.timeout(240000);

    await sendV4Prompt("E2E_DWS_A_START save this release check as a workflow");
    await waitForV4PermissionDialogInComposerDock();

    // Window: New question; no coverage mark; placement point, description, usage timing, and actual parameter list are all there.
    const block = await textOf(BLOCK);
    expect(block).toContain("把这个工作流保存到项目里？");
    expect(block).toContain(NAME);
    expect(toPosixSeparators(block)).toContain(`.pixcode/workflows/${NAME}.dwf.ts`);
    expect(block).toContain("E2E pre-release check");
    expect(block).toContain("When the user wants a pre-release check");
    await expect($(`${BLOCK} [data-workflow-overwrite-hint="true"]`)).not.toBeExisting();
    await expect($(`${BLOCK} [data-workflow-overwrite-badge="true"]`)).not.toBeExisting();
    await expect($(`${BLOCK} [data-workflow-save-arg="target"]`)).toBeExisting();
    await expect($(`${BLOCK} [data-workflow-save-arg="skipTests"]`)).toBeExisting();
    // Options: Allow once vs. Deny; no Refine and no session-level options.
    expect((await readWindowOptionKinds()).toSorted()).toEqual(["allowOnce", "rejectOnce"]);
    // Not a single byte was written before it was allowed.
    expect(await fileExists(WORKFLOW_FILE)).toBe(false);

    await approveV4Permission();
    await waitForV4AssistantMessageContaining("E2E_DWS_A_DONE", 60000);

    // File: `/* pixcode-workflow` Metadata block + byte-by-byte script; names and scopes are not written to the file.
    const saved = await readFile(WORKFLOW_FILE, "utf-8");
    expect(saved.startsWith("/* pixcode-workflow\n")).toBe(true);
    expect(saved.endsWith(`*/\n${SCRIPT_V1}`)).toBe(true);
    expect(saved).toContain("description: E2E pre-release check");
    expect(saved).toContain("whenToUse: When the user wants a pre-release check");
    expect(saved).toContain("target:");
    expect(saved).toContain("required: true");
    expect(saved).not.toContain("scope:");
    expect(saved).not.toContain(`name: ${NAME}`);
    expect(await waitForToolResult("toolu_dws_a_save", false)).toContain(
      `Saved the workflow '${NAME}' to`,
    );

    // The tool card left by the transcription: a row of records, expanded with a scope row.
    const tool = await revealToolBlock("toolu_dws_a_save");
    await waitForText(tool, "已保存工作流", "the tool card did not write saved workflow");
    await expandToolCallDetails("toolu_dws_a_save");
    await waitForText(tool, "作用域", "the tool card expanded without a scope row");
    expect(await textOf(tool)).toContain("项目");

    // Hub: Directory scanning is a fact, list this definition.
    await clickTestIdByDom(TID_AUTOMATIONS_OPEN, {
      timeoutMsg: "the sidebar did not show the automations entry",
    });
    await clickTestIdByDom(testId(TID_AUTOMATIONS_PAGE_TAB, "workflow"), {
      timeoutMsg: "the automation page title has no Workflow tab",
    });
    const card = `[data-testid="${testId(TID_WORKFLOW_CARD, NAME)}"]`;
    await waitForTestIdByDom(testId(TID_WORKFLOW_CARD, NAME), {
      timeout: 20000,
      timeoutMsg: "the hub did not list the workflow just saved",
    });
    expect(await textOf(card)).toContain("E2E pre-release check");
  });

  it("DWS-03 Save with the same name: the window is changed to an overlay question with a warning; the immutable file is rejected, and the entire file is replaced after permission and the result says Replaced", async function () {
    this.timeout(240000);
    const before = await readFile(WORKFLOW_FILE, "utf-8");

    await startDraftFromProject(DEFAULT_WORKSPACE);
    await sendV4Prompt("E2E_DWS_B_START change the workflow to the review version");
    await waitForV4PermissionDialogInComposerDock();

    // First time: Cover question, logo, warning line. Reject: The file is unchanged byte by byte and fed back to the model.
    await waitForText(BLOCK, "E2E rejected version", "the first save window did not appear");
    const block = await textOf(BLOCK);
    expect(block).toContain("覆盖已保存的同名工作流？");
    expect(await textOf(`${BLOCK} [data-workflow-overwrite-badge="true"]`)).toContain("覆盖");
    expect(await textOf(`${BLOCK} [data-workflow-overwrite-hint="true"]`)).toContain(
      "该路径下已存在同名工作流，保存会整体替换这个文件。",
    );
    await denyV4PermissionWithFeedback("do not overwrite yet");
    expect(await waitForToolResult("toolu_dws_b_save1", true)).toContain("do not overwrite yet");
    expect(await readFile(WORKFLOW_FILE, "utf-8")).toBe(before);

    // Second time: Allowed, the file is replaced in its entirety: the old script and the old whenToUse are gone.
    await waitForV4PermissionDialogInComposerDock();
    await waitForText(BLOCK, "E2E pre-release recheck", "the second save window did not appear");
    await expect($(`${BLOCK} [data-workflow-overwrite-hint="true"]`)).toBeExisting();
    await approveV4Permission();
    await waitForV4AssistantMessageContaining("E2E_DWS_B_DONE", 60000);

    const replaced = await readFile(WORKFLOW_FILE, "utf-8");
    expect(replaced.endsWith(`*/\n${SCRIPT_V2}`)).toBe(true);
    expect(replaced).toContain("description: E2E pre-release recheck");
    expect(replaced).not.toContain("E2E_DWS_RESULT_V1");
    expect(replaced).not.toContain("whenToUse");
    // `overwritten` is re-evaluated at the moment of writing: the result says Replaced, not Saved.
    expect(await waitForToolResult("toolu_dws_b_save2", false)).toContain(
      `Replaced the saved workflow '${NAME}' at`,
    );
  });

  it("DWS-04 completes the card to save the pop-up layer: name verification, scope, consequence sentence, coverage and masking; when the write fails, the pop-up layer remains and is not dropped to the disk. After recovery, it is directly saved and written byte by byte and converted to run again.", async function () {
    this.timeout(300000);

    await startDraftFromProject(DEFAULT_WORKSPACE);
    await sendV4Prompt("E2E_DWS_C_START run a workflow");
    await approveV4Permission();
    await waitForV4AssistantMessageContaining("E2E_DWS_C_DIGESTED", 120000);
    await waitForV4Pane(
      (pane) => !pane.canStop,
      "the completion notification turn did not finish",
      60000,
    );

    const card = completionCard(RUN_C);
    await card.waitForExist({ timeout: 60000 });
    const openSave = card.$('[data-testid="workflow-save-open"]');
    await openSave.waitForClickable({ timeout: 30000 });
    await expect(card.$('[data-testid="workflow-saved-chip"]')).not.toBeExisting();
    await openSave.click();
    await $(POPOVER).waitForDisplayed({ timeout: 15000 });

    const name = '[data-testid="workflow-save-name"]';
    const helper = '[data-testid="workflow-save-name-helper"]';
    const submit = $('[data-testid="workflow-save-submit"]');
    const consequence = '[data-testid="workflow-save-consequence"]';
    const overwrite = '[data-testid="workflow-save-overwrite"]';
    const setName = (value: string) =>
      setInputValueByTestIdDom("workflow-save-name", value, {
        timeoutMsg: "the popover has no name input",
      });

    // Open: The focus is on the name box; the Chinese run name cannot be used as the file name. If the name is blank, it means that the run name is pre-filled; direct saving cannot be clicked.
    await browser.waitUntil(
      () => browser.execute(() => document.activeElement?.id === "workflow-save-name"),
      { timeout: 10000, timeoutMsg: "focus is not on the name input after the popover opened" },
    );
    expect(await $(name).getValue()).toBe("");
    expect(await $('[data-testid="workflow-save-description"]').getValue()).toBe(RUN_C);
    expect(await textOf(helper)).toContain("字母、数字");
    expect(await submit.isEnabled()).toBe(false);

    // Illegal name: The prompt line becomes an error, and direct saving is still unavailable.
    await setName("bad name!");
    await waitForText(
      helper,
      "名字只能用字母、数字和",
      "an invalid name did not turn into an error hint",
    );
    expect(await $(name).getAttribute("aria-invalid")).toBe("true");
    expect(await submit.isEnabled()).toBe(false);

    // The name is already occupied by the project: the consequence sentence is replaced with an override warning, and the button is replaced with a word.
    await setName(NAME);
    await waitForText(
      overwrite,
      "本项目已有同名工作流，保存会覆盖它；已有的运行记录保留。",
      "the overwrite warning did not appear for the same name",
    );
    await waitForText(
      '[data-testid="workflow-save-submit"]',
      "覆盖并直接保存",
      "the button did not change its wording",
    );
    await expect($(consequence)).not.toBeExisting();

    // The global file has the same name, but the project file does not have the same name: add the masking sentence in the subsequent sentence.
    await setName(SHADOWED_NAME);
    await waitForText(
      consequence,
      "同名的全局工作流将被这一份遮蔽",
      "it did not state the shadowing fact",
    );
    expect(await textOf(consequence)).toContain(`.pixcode/workflows/${SHADOWED_NAME}.dwf.ts`);
    await waitForText(
      '[data-testid="workflow-save-submit"]',
      "直接保存",
      "the button did not change back to direct save",
    );

    // Change to the global file: change the path to `~`; when the project already has the same name, it says "it will be obscured".
    await setName(NAME);
    await waitForText(
      overwrite,
      "本项目已有同名工作流",
      "the overwrite warning before switching scope did not appear",
    );
    await chooseScope("全局");
    await waitForText(
      consequence,
      `~/.pixcode/workflows/${NAME}.dwf.ts`,
      "the global file path is wrong",
    );
    await waitForText(
      consequence,
      "本项目里已有同名工作流，在这里会遮蔽它",
      "the global file did not state shadowing",
    );
    await chooseScope("项目");

    // Write failure: If the workflow directory is replaced by a common file with the same name, the real mkdir must fail.
    const aside = `${WORKFLOWS_DIR}.e2e-aside`;
    await rename(WORKFLOWS_DIR, aside);
    await writeFile(WORKFLOWS_DIR, "");
    try {
      await setName(VERBATIM_NAME);
      await waitForText(
        consequence,
        `.pixcode/workflows/${VERBATIM_NAME}.dwf.ts`,
        "the consequence sentence has no path",
      );
      await waitForText(consequence, "按名字再次运行", "the consequence sentence is incomplete");
      await submit.click();
      const failure = '[data-testid="workflow-save-failure"]';
      await waitForText(
        failure,
        "写入失败，没有保存。",
        "the write failure did not show the rejection reason",
      );
      await expect($(consequence)).not.toBeExisting();
      // The elastic layer remains and the card is not flipped; the workflow directory is still the same ordinary file, not a single byte has been written.
      await expect($(POPOVER)).toBeDisplayed();
      await expect(card.$('[data-testid="workflow-saved-chip"]')).not.toBeExisting();
      expect((await stat(WORKFLOWS_DIR)).isFile()).toBe(true);
      expect(await readFile(WORKFLOWS_DIR, "utf-8")).toBe("");
    } finally {
      await rm(WORKFLOWS_DIR, { force: true });
      await rename(aside, WORKFLOWS_DIR);
    }

    // After recovery, click: Write down the script of this run, byte by byte; explain the return of the pre-filled run name; close the pop-up layer and flip the card over.
    await submit.click();
    await browser.waitUntil(() => fileExists(VERBATIM_FILE), {
      timeout: 15000,
      timeoutMsg: "direct save after restoring the directory did not write the file",
    });
    const verbatim = await readFile(VERBATIM_FILE, "utf-8");
    expect(verbatim.endsWith(`*/\n${SCRIPT_C}`)).toBe(true);
    expect(verbatim).toContain(`description: ${RUN_C}`);
    await $(POPOVER).waitForDisplayed({ reverse: true, timeout: 15000 });
    const chip = card.$('[data-testid="workflow-saved-chip"]');
    await chip.waitForExist({ timeout: 15000 });
    await expect(card.$('[data-testid="workflow-save-run-again"]')).toBeExisting();
    await expect(card.$('[data-testid="workflow-save-open"]')).not.toBeExisting();
    await browser.waitUntil(
      async () =>
        String(
          await card.$('[data-testid="workflow-save-announcement"]').getProperty("textContent"),
        ) === "已保存到项目",
      { timeout: 15000, timeoutMsg: "it did not announce saved to project after saving" },
    );
    await browser.waitUntil(
      () =>
        browser.execute(
          () => document.activeElement?.getAttribute("data-testid") === "workflow-save-run-again",
        ),
      { timeout: 10000, timeoutMsg: "focus did not return to run again after saving" },
    );

    // The chip is the button to the hub: Open the details page of this workflow.
    await chip.click();
    await waitForTestIdByDom(TID_WORKFLOW_DETAIL, {
      timeoutMsg: "clicking the chip did not open the workflow detail page",
    });
  });

  it("DWS-05 can run the saved workflow without loading the skill: list the available and damaged definitions, do not open the window with wrong names and parameters, confirm the source logo of the window belt, and the completion card shows that it has been saved after running.", async function () {
    this.timeout(300000);
    await writeFile(BROKEN_FILE, "return 1;\n");

    await startDraftFromProject(DEFAULT_WORKSPACE);
    await sendV4Prompt("E2E_DWS_D_START run the release review once more");

    // The list is read-only and does not open the window: it is defined in that the cause of the damaged file is named, the global copy is brought, and the script text is not entered into the context.
    const listed = await waitForToolResult("toolu_dws_d_list", false);
    expect(listed).toContain(NAME);
    expect(listed).toContain(SHADOWED_NAME);
    expect(listed).toContain("dws-broken.dwf.ts");
    expect(listed).toContain("missing_frontmatter");
    expect(listed).not.toContain("E2E_DWS_RESULT_V2");

    // Wrong names: List the names that actually exist and mark the scope.
    const missing = await waitForToolResult("toolu_dws_d_missing", true);
    expect(missing).toContain("No saved workflow named 'dws-nope'");
    expect(missing).toContain(`${NAME} (project)`);
    expect(missing).toContain(`${SHADOWED_NAME} (global)`);

    // Wrong arguments: Collect all problems at once: Undeclared keys that do not match the type are named.
    const badArgs = await waitForToolResult("toolu_dws_d_badargs", true);
    expect(badArgs).toContain("wrong");
    expect(badArgs).toContain("target");
    await rm(BROKEN_FILE, { force: true });

    // Confirmation window: saved logo, name, path, actual parameters. There are no Skill calls in the entire session: this window proves that the saved source is not available.
    await waitForV4PermissionDialogInComposerDock();
    const source = '[data-workflow-saved-source="true"]';
    await waitForText(
      source,
      "已保存的工作流",
      "the confirmation window has no saved source badge",
    );
    expect(await textOf(`${source} [data-workflow-saved-name="true"]`)).toBe(NAME);
    expect(
      toPosixSeparators(await textOf(`${source} [data-workflow-saved-path="true"]`)),
    ).toContain(`.pixcode/workflows/${NAME}.dwf.ts`);
    const grid = await textOf(`${source} [data-workflow-saved-args="true"]`);
    expect(grid).toContain("target");
    expect(grid).toContain("beta");
    await approveV4Permission();

    // The ending playback only matches when the notification payload has `E2E_DWS_RESULT_V2 beta false`: the second version after overwriting is running.
    // The actual parameters are in the sandbox, and the default values ​​are also filled in.
    await waitForV4AssistantMessageContaining("E2E_DWS_D_DIGESTED", 120000);
    await waitForV4Pane(
      (pane) => !pane.canStop,
      "the completion notification turn did not finish",
      60000,
    );

    // The run name defaults to the saved name; according to the "run call" rule, even if this completion card has not been saved, it will be displayed as saved + run again.
    const card = completionCard(NAME);
    await card.waitForExist({ timeout: 60000 });
    await card.$('[data-testid="workflow-saved-chip"]').waitForExist({ timeout: 30000 });
    await expect(card.$('[data-testid="workflow-save-open"]')).not.toBeExisting();
    const runAgain = card.$('[data-testid="workflow-save-run-again"]');
    await runAgain.waitForClickable({ timeout: 30000 });

    // Workflow with actual parameters: Run again to open the startup window and prefill the actual parameters of this run. Close the window and cannot afford a new run.
    await runAgain.click();
    await waitForTestIdByDom(TID_WORKFLOW_LAUNCH_DIALOG, {
      timeoutMsg: "run again did not open the launch window",
    });
    await browser.waitUntil(
      async () =>
        (await $(`[data-testid="${testId(TID_WORKFLOW_LAUNCH_ARG, "target")}"]`).getValue()) ===
        "beta",
      { timeout: 15000, timeoutMsg: "the launch window did not prefill this run arguments" },
    );
    await browser.keys(["Escape"]);
    await $(`[data-testid="${TID_WORKFLOW_LAUNCH_DIALOG}"]`).waitForExist({
      reverse: true,
      timeout: 15000,
    });
  });
});
