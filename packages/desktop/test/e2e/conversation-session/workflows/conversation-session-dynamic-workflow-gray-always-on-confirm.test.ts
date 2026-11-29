import { TID_CHAT_WORKFLOW_RUN_DIGEST } from "@pixcode/shared";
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
  countUpstreamRequests,
  countUpstreamRequestsContaining,
  getLatestUpstreamToolResultByToolCallId,
  getUpstreamRequestEvidence,
  type UpstreamToolResultSnapshot,
} from "#e2e/helpers/conversation-session-network";

// The options of the CreateWorkflow confirmation window (docs/dynamic-workflow/launch.md "The confirmation window": The options,
// Adjusting the settings in the window, Refine, Always allow in this session; see outside
// docs/dynamic-workflow/presentation.md "The confirmation window").
//
// The file name contains `gray-always-on`: configure the mock gateway to issue alwaysOn according to the file name, and the workflow tool will be in the tool set.
// case-local playback only fixes the model's Skill/CreateWorkflow selection and closing text; real Skill loading, script compilation,
// Confirmation window, response, session authorization, setting adjustment, run startup and completion notification all go through the product link. The script does not adjust agent(),
// The run after release does not generate subagent requests. Each it opens a new session: session authorization only lives within its own session.
const RUN_DIGEST = `[data-testid^="${TID_CHAT_WORKFLOW_RUN_DIGEST}"]`;
const WORKFLOW_BLOCK = '[data-workflow-permission-block="true"]';
const REFINE_INPUT = 'textarea[data-permission-feedback-option="workflowRefine"]';
const RUN_LINE = '[data-workflow-run-line="true"]';

type OptionKind = "allowOnce" | "allowAlways" | "rejectOnce";

interface WindowOption {
  kind: string | null;
  label: string | null;
  text: string;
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

function readWindowOptions(): Promise<WindowOption[]> {
  return browser.execute(() =>
    Array.from(
      document.querySelectorAll<HTMLButtonElement>(
        '[data-v4-composer-dock="true"] [role="listbox"] button[role="option"]',
      ),
    ).map((button) => ({
      kind: button.getAttribute("data-permission-option-kind"),
      label: button.getAttribute("aria-label"),
      text: button.innerText.replace(/\s+/g, " ").trim(),
    })),
  );
}

/**
 * Click an option: if it is not selected, the first click will only select it, and the next click will respond (the click semantics of PermissionDialog).
 * So click until the window closes.
 */
async function answerWorkflowWindow(kind: OptionKind) {
  const clickOption = () =>
    browser.execute((optionKind: string) => {
      const option = document.querySelector<HTMLButtonElement>(
        `[data-v4-composer-dock="true"] [role="listbox"] button[role="option"][data-permission-option-kind="${optionKind}"]`,
      );
      option?.click();
      return Boolean(option);
    }, kind);
  expect(await clickOption()).toBe(true);
  await browser.waitUntil(
    async () => {
      if (!(await hasV4PermissionDialog())) return true;
      await clickOption();
      return false;
    },
    { timeout: 15000, timeoutMsg: `the confirmation window did not close after choosing ${kind}` },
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

/** After the released run is completed, the main agent reads its <task-notification> and completes the reply, and the session returns to idle. */
async function waitForRunNotificationConsumed(runName: string) {
  await browser.waitUntil(
    async () =>
      (await countUpstreamRequests({
        lastUserMessageIncludes: ["<task-notification>", runName],
      })) > 0,
    {
      timeout: 120000,
      timeoutMsg: `the completion notification of ${runName} was not delivered to the main agent`,
    },
  );
  await waitForTurnIdle(`the completion notification turn of ${runName} did not finish`);
}

describe("Dynamic Workflow · CreateWorkflow confirmation window options", () => {
  before(async () => {
    await prepareV4ConversationE2E();
    // Assert Chinese copy: fixed interface language, does not follow the host system language (default English in the container).
    await pinE2ELocale("zh-CN");
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("DWC-01 window shape and rejection: three options plus modification lines; reject the draft without modification lines, cannot run, the model is told that it is not approved, turn and close", async function () {
    this.timeout(240000);
    expect((await readDynamicWorkflowGrayMockStatus()).scenario).toBe("alwaysOn");

    await startNewV4Draft();
    await sendV4Prompt("E2E_DWC_DENY use a workflow to check the repository");
    await waitForWorkflowWindow("E2E_DWC_DENY_RUN");

    // Question in the header; two run settings (always drawn when the agent backfills adjustable_settings).
    const block = await $(WORKFLOW_BLOCK);
    expect(await block.getText()).toContain("运行此工作流？");
    await expect(block.$('[data-testid="workflow-permission-settings-model"]')).toBeExisting();
    await expect(block.$('[data-testid="workflow-permission-settings-bound"]')).toBeExisting();

    // Options: Allow/Always allow in this session/Deny. The 4th item is the modified row of Refine, which is not in the button list.
    const options = await readWindowOptions();
    expect(options.map((option) => option.kind)).toEqual([
      "allowOnce",
      "allowAlways",
      "rejectOnce",
    ]);
    expect(options.map((option) => option.label)).toEqual(["允许", "本会话内始终允许", "拒绝"]);
    expect(options[0]?.text).toContain("仅允许这一次");
    expect(options[1]?.text).toContain("本会话内运行工作流不再询问");
    const refineInput = await $(REFINE_INPUT);
    await expect(refineInput).toBeDisplayed();
    expect(await refineInput.getAttribute("aria-label")).toBe("提出修改");
    expect(await refineInput.getAttribute("placeholder")).toBe("描述这个工作流应该怎么改…");

    // Leave a draft in the modification line and click Reject: the draft belongs to Refine, and an ordinary rejection is an ordinary rejection.
    const draft = "E2E_DWC_DENY_DRAFT this draft should not be sent to the model";
    await refineInput.setValue(draft);
    await answerWorkflowWindow("rejectOnce");

    const result = await waitForToolResult("toolu_dwc_deny_create");
    expect(result.isError).toBe(true);
    // Ordinary rejection uses standard permission rejection copywriting, not Refine's "not approved" + following user messages.
    expect(result.content).toContain("The tool use was rejected");
    expect(result.content).not.toContain("The workflow run was not approved by the user.");
    expect(result.content).not.toContain("E2E_DWC_DENY_DRAFT");
    await waitForV4AssistantMessageContaining("E2E_DWC_DENY_DONE", 60000);
    await waitForTurnIdle("the turn did not settle after denial");
    expect(await countUpstreamRequestsContaining("E2E_DWC_DENY_DRAFT")).toBe(0);

    // No run: Neither the card nor the sidebar run line appears.
    expect(await $(RUN_DIGEST).isExisting()).toBe(false);
    expect(await $(RUN_LINE).isExisting()).toBe(false);
  });

  it("DWC-02 Refine: Modification comments are sent to the model after the tool results as real user messages, and cannot be run; the window reappears after the model is reloaded.", async function () {
    this.timeout(240000);
    await startNewV4Draft();
    await sendV4Prompt("E2E_DWC_REFINE_START use a workflow to check the repository");
    await waitForWorkflowWindow("E2E_DWC_REFINE_RUN_1");

    const feedback = "E2E_DWC_REFINE_FEEDBACK split it into two phases and run again";
    const refineInput = await $(REFINE_INPUT);
    await refineInput.click();
    await refineInput.setValue(feedback);
    // Press Enter in the modification line to submit your modification comments.
    await browser.keys("Enter");
    await browser.waitUntil(
      async () =>
        browser.execute(
          (selector: string, expected: string) =>
            !document.querySelector<HTMLElement>(selector)?.innerText.includes(expected),
          WORKFLOW_BLOCK,
          "E2E_DWC_REFINE_RUN_1",
        ),
      {
        timeout: 15000,
        timeoutMsg:
          "the first confirmation window did not close after submitting the revision feedback",
      },
    );

    // Tool result: Run not approved; modification comments are treated as user messages, ranked after tool_result.
    const result = await waitForToolResult("toolu_dwc_refine_create_1");
    expect(result.isError).toBe(true);
    expect(result.content).toContain("The workflow run was not approved by the user.");
    expect(result.content).not.toContain("E2E_DWC_REFINE_FEEDBACK");
    const [revised] = await getUpstreamRequestEvidence({
      lastUserMessageIncludes: ["E2E_DWC_REFINE_FEEDBACK"],
    });
    expect(revised).toBeDefined();
    const body = JSON.stringify(revised!.requestJson);
    const toolResultAt = body.indexOf('"tool_use_id":"toolu_dwc_refine_create_1"');
    expect(toolResultAt).toBeGreaterThanOrEqual(0);
    expect(body.indexOf("E2E_DWC_REFINE_FEEDBACK")).toBeGreaterThan(toolResultAt);

    // Model revision and resubmission: draw the revised name in a new window; use numeric key 3 to reject directly.
    await waitForWorkflowWindow("E2E_DWC_REFINE_RUN_2");
    await browser.waitUntil(
      async () =>
        browser.execute(
          () => document.activeElement?.getAttribute("data-permission-option-kind") === "allowOnce",
        ),
      {
        timeout: 5000,
        timeoutMsg:
          "focus was not on the first option after the revised confirmation window opened",
      },
    );
    await browser.keys("3");
    await browser.waitUntil(async () => !(await hasV4PermissionDialog()), {
      timeout: 15000,
      timeoutMsg: "number key 3 did not deny directly",
    });
    expect((await waitForToolResult("toolu_dwc_refine_create_2")).isError).toBe(true);
    await waitForV4AssistantMessageContaining("E2E_DWC_REFINE_DONE", 60000);
    await waitForTurnIdle("the turn did not settle after the revision window was denied");

    expect(await $(RUN_DIGEST).isExisting()).toBe(false);
    expect(await $(RUN_LINE).isExisting()).toBe(false);
  });

  it("DWC-03 This session is always allowed: Next time in the same session, CreateWorkflow will not pop up and run directly; the new session will pop up again.", async function () {
    this.timeout(360000);
    await startNewV4Draft();
    await sendV4Prompt("E2E_DWC_SESSION_FIRST use a workflow to check the repository");
    await waitForWorkflowWindow("E2E_DWC_SESSION_RUN_1");
    await answerWorkflowWindow("allowAlways");

    expect((await waitForToolResult("toolu_dwc_session_create_1")).isError).toBe(false);
    await $(RUN_DIGEST).waitForDisplayed({ timeout: 120000 });
    await waitForRunNotificationConsumed("E2E_DWC_SESSION_RUN_1");

    // Install the observer before the second call: note the confirmation window once it appears.
    await browser.execute(() => {
      const probe = window as Window & { __dwcPermissionSeen?: boolean };
      probe.__dwcPermissionSeen = false;
      const seen = () =>
        Array.from(document.querySelectorAll('[role="listbox"]')).some((element) =>
          ["Permission required", "需要权限"].includes(element.getAttribute("aria-label") ?? ""),
        );
      const observer = new MutationObserver(() => {
        if (seen()) {
          probe.__dwcPermissionSeen = true;
          observer.disconnect();
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
    });
    await sendV4Prompt("E2E_DWC_SESSION_AGAIN check again with the workflow");
    expect((await waitForToolResult("toolu_dwc_session_create_2")).isError).toBe(false);
    await browser.waitUntil(async () => (await $$(RUN_DIGEST).length) >= 2, {
      timeout: 120000,
      timeoutMsg: "the second CreateWorkflow after session authorization did not start a run",
    });
    await waitForRunNotificationConsumed("E2E_DWC_SESSION_RUN_2");
    expect(
      await browser.execute(
        () => (window as Window & { __dwcPermissionSeen?: boolean }).__dwcPermissionSeen,
      ),
    ).toBe(false);

    // Authorization belongs only to that session: CreateWorkflow pops up as usual for new sessions. Refuse to finish.
    await startNewV4Draft();
    await sendV4Prompt("E2E_DWC_SESSION_NEW check with the workflow in a different session");
    await waitForWorkflowWindow("E2E_DWC_SESSION_RUN_NEW");
    await answerWorkflowWindow("rejectOnce");
    expect((await waitForToolResult("toolu_dwc_session_new_create")).isError).toBe(true);
    await waitForV4AssistantMessageContaining("E2E_DWC_SESSION_NEW_DONE", 60000);
  });

  it('DWC-04 Increase the concurrency upper limit in the window: the option description is changed to say "run according to the adjusted settings", and after release, run starts according to the new upper limit and tells the model', async function () {
    this.timeout(240000);
    await startNewV4Draft();
    await sendV4Prompt("E2E_DWC_ADJUST use a workflow to check the repository");
    await waitForWorkflowWindow("E2E_DWC_ADJUST_RUN");

    // The call does not set max_concurrency: the stepper starts from the default and writes "= default" at the end.
    const bound = await $('[data-testid="workflow-permission-settings-bound"]');
    const value = await bound.$('[data-testid="workflow-permission-settings-bound-value"]');
    const initial = Number.parseInt(await value.getValue(), 10);
    expect(Number.isFinite(initial)).toBe(true);
    expect(await bound.getAttribute("data-changed")).toBeNull();
    expect(
      await bound.$('[data-testid="workflow-permission-settings-bound-tail"]').getText(),
    ).toContain("= 默认");

    await bound.$('[data-testid="workflow-permission-settings-bound-increase"]').click();
    const adjusted = initial + 1;
    await browser.waitUntil(async () => (await value.getValue()) === String(adjusted), {
      timeout: 5000,
      timeoutMsg: "the concurrency stepper did not increase by one",
    });
    expect(await bound.getAttribute("data-changed")).toBe("true");
    expect(
      await bound.$('[data-testid="workflow-permission-settings-bound-tail"]').getText(),
    ).toContain(`默认 ${initial}`);
    expect(
      await bound.$('[data-testid="workflow-permission-settings-bound-was"]').getText(),
    ).toContain(`原为 ${initial}`);

    // After changing the settings, the descriptions of the first two options change.
    const options = await readWindowOptions();
    expect(options[0]?.text).toContain("按调整后的设置运行一次");
    expect(options[1]?.text).toContain(
      "本次按调整后的设置运行；之后的工作流不再询问，各用各的设置",
    );

    await answerWorkflowWindow("allowOnce");
    const result = await waitForToolResult("toolu_dwc_adjust_create");
    expect(result.isError).toBe(false);
    expect(result.content).toContain(
      "Before approving, the user adjusted the settings in the confirmation window:",
    );
    expect(result.content).toContain(
      `at most ${adjusted} subagents run at once (the default is ${initial})`,
    );
    // The model was not informed of the model change: only the changed half.
    expect(result.content).not.toContain("back on the session model");
    await $(RUN_DIGEST).waitForDisplayed({ timeout: 120000 });
    await waitForRunNotificationConsumed("E2E_DWC_ADJUST_RUN");
  });
});
