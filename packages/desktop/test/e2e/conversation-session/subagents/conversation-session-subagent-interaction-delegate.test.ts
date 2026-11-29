import { clearAppData } from "#e2e/helpers/desktop-app";
import { waitForUpstreamRequest } from "#e2e/helpers/conversation-session-network";
import {
  approveV4Permission,
  clickV4Stop,
  getV4ConfigProjection,
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  sendV4Prompt,
  switchV4Mode,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
  waitForV4PermissionDialogInComposerDock,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const YOLO_PARENT_MARKER = "E2E_SUBAGENT_HITL_YOLO_PARENT";
const YOLO_CHILD_MARKER = "E2E_SUBAGENT_HITL_YOLO_CHILD";
const YOLO_QUESTION_MARKER = "E2E_SUBAGENT_HITL_YOLO_QUESTION";
const YOLO_ANSWER_MARKER = "E2E_SUBAGENT_HITL_YOLO_ANSWER";
const YOLO_CHILD_DONE = "E2E_SUBAGENT_HITL_YOLO_CHILD_DONE";
const YOLO_PARENT_DONE = "E2E_SUBAGENT_HITL_YOLO_PARENT_DONE";
const YOLO_AGENT_TOOL_CALL_ID = "toolu_e2e_subagent_hitl_yolo_agent";
const YOLO_ASK_TOOL_CALL_ID = "toolu_e2e_subagent_hitl_yolo_ask";

const PERMISSION_PARENT_MARKER = "E2E_SUBAGENT_HITL_PERMISSION_PARENT";
const PERMISSION_CHILD_MARKER = "E2E_SUBAGENT_HITL_PERMISSION_CHILD";
const PERMISSION_BASH_OUTPUT = "E2E_SUBAGENT_HITL_PERMISSION_BASH_OUTPUT";
const PERMISSION_CHILD_DONE = "E2E_SUBAGENT_HITL_PERMISSION_CHILD_DONE";
const PERMISSION_PARENT_DONE = "E2E_SUBAGENT_HITL_PERMISSION_PARENT_DONE";
const PERMISSION_AGENT_TOOL_CALL_ID = "toolu_e2e_subagent_hitl_permission_agent";
const PERMISSION_BASH_TOOL_CALL_ID = "toolu_e2e_subagent_hitl_permission_bash";

describe("Conversation area subagent human-computer interaction agent E2E", () => {
  afterEach(async () => {
    // When a single case fails, the child broker is released first to avoid the still waiting interaction from contaminating the next case.
    try {
      let snapshot = await getV4PaneSnapshot();
      if (snapshot.sessionId === "draft") {
        // After sending, the optimistic draft will be rendered first, and the real session will be bound later; if the assertion happens to fail in
        // This window must wait until the binding is completed before stopping, otherwise the child broker will continue to block the next case.
        try {
          snapshot = await waitForV4Pane(
            (current) => current.sessionId !== "draft",
            "subagent interaction case teardown timed out waiting for the real session binding",
            10_000,
          );
        } catch {
          // No need to clean up when draft has never been started.
        }
      }
      if (snapshot.canStop) {
        await clickV4Stop();
        await waitForV4Pane(
          (snapshot) => !snapshot.canStop,
          "still running after the subagent interaction case teardown",
          30_000,
        );
      }
    } catch {
      // teardown is only responsible for isolating the next case and does not cover the original assertion failure.
    }
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("T01: Under Full access, the child AskUserQuestion is still proxied to the parent task.", async function () {
    this.timeout(180_000);

    await prepareConversationE2EInMode("yolo");

    const runId = Date.now();
    const prompt = [
      `${YOLO_PARENT_MARKER}_${runId}: Use the Agent tool with subagent_type "general-purpose".`,
      `Ask the child to trigger ${YOLO_CHILD_MARKER}, ask one question, and then finish.`,
      `After the child returns, reply with exactly ${YOLO_PARENT_DONE}.`,
    ].join(" ");
    const answer = `${YOLO_ANSWER_MARKER}_${runId}`;

    await sendV4Prompt(prompt);
    const parentPane = await waitForV4Pane(
      // Formal IDs created by Host use session_; the prefix is ​​not a product identity contract.
      (snapshot) => Boolean(snapshot.sessionId && snapshot.sessionId !== "draft"),
      "did not bind a real session after the subagent AskUserQuestion case was sent",
      30_000,
    );
    await waitForV4TimelineContaining(`${YOLO_PARENT_MARKER}_${runId}`, 30_000);

    // Reason for regression: V4 uses parent ProductProjection.pendingInteractions as the authority and can no longer read it.
    // legacy taskUiByTaskId.elicitationRequest; the visible dock in the parent pane is the product contract.
    const interaction = await waitForSubagentInteractionInParentDock(
      "elicitation",
      YOLO_QUESTION_MARKER,
      60_000,
    );
    expect(interaction.parentSessionId).toBe(parentPane.sessionId);
    expect(interaction.originTitle).toContain("general-purpose");

    await submitCustomElicitationAnswer(answer);
    await waitForInteractionClosed("elicitation", 30_000);

    await waitForUpstreamRequest(
      {
        includes: [answer, YOLO_CHILD_MARKER, YOLO_ASK_TOOL_CALL_ID],
        excludes: ["Generate a concise title", "CRITICAL: Respond with TEXT ONLY"],
      },
      "child AskUserQuestion answer did not enter the child next model request",
      60_000,
    );
    await waitForUpstreamRequest(
      {
        includes: [YOLO_PARENT_MARKER, YOLO_CHILD_DONE, YOLO_AGENT_TOOL_CALL_ID],
        excludes: ["Generate a concise title", "CRITICAL: Respond with TEXT ONLY"],
      },
      "parent session did not receive the Agent tool_result continuation after the child AskUserQuestion completed",
      60_000,
    );
    await waitForV4AssistantMessageContaining(YOLO_PARENT_DONE, 60_000);
    await waitForV4Pane(
      (snapshot) => !snapshot.canStop,
      "did not return to idle after the subagent AskUserQuestion delegate case completed",
      60_000,
    );
  });

  it("T02: In build mode, child Bash permission request is proxy to parent task", async function () {
    this.timeout(180_000);

    await prepareConversationE2EInMode("build");

    const runId = Date.now();
    const prompt = [
      `${PERMISSION_PARENT_MARKER}_${runId}: Use the Agent tool with subagent_type "general-purpose".`,
      `Ask the child to trigger ${PERMISSION_CHILD_MARKER}, run one Bash command, and then finish.`,
      `After the child returns, reply with exactly ${PERMISSION_PARENT_DONE}.`,
    ].join(" ");

    await sendV4Prompt(prompt);
    const parentPane = await waitForV4Pane(
      (snapshot) => Boolean(snapshot.sessionId && snapshot.sessionId !== "draft"),
      "did not bind a real session after the subagent permission case was sent",
      30_000,
    );
    await waitForV4TimelineContaining(`${PERMISSION_PARENT_MARKER}_${runId}`, 30_000);

    const dockState = await waitForV4PermissionDialogInComposerDock(60_000);
    expect(dockState.inDock).toBe(true);
    expect(dockState.composerHidden).toBe(true);
    const interaction = await waitForSubagentInteractionInParentDock(
      "permission",
      PERMISSION_BASH_OUTPUT,
      60_000,
    );
    expect(interaction.parentSessionId).toBe(parentPane.sessionId);
    expect(interaction.originTitle).toContain("general-purpose");
    expect(await hasInteraction("elicitation")).toBe(false);

    expect(await approveV4Permission()).toBe(true);
    await waitForInteractionClosed("permission", 30_000);

    await waitForUpstreamRequest(
      {
        includes: [PERMISSION_CHILD_MARKER, PERMISSION_BASH_OUTPUT, PERMISSION_BASH_TOOL_CALL_ID],
        excludes: ["Generate a concise title", "CRITICAL: Respond with TEXT ONLY"],
      },
      "child Bash output did not enter the child next model request after being allowed",
      60_000,
    );
    await waitForUpstreamRequest(
      {
        includes: [PERMISSION_PARENT_MARKER, PERMISSION_CHILD_DONE, PERMISSION_AGENT_TOOL_CALL_ID],
        excludes: ["Generate a concise title", "CRITICAL: Respond with TEXT ONLY"],
      },
      "parent session did not receive the Agent tool_result continuation after the child Bash completed",
      60_000,
    );
    await waitForV4AssistantMessageContaining(PERMISSION_PARENT_DONE, 60_000);
    await waitForV4Pane(
      (snapshot) => !snapshot.canStop,
      "did not return to idle after the subagent permission delegate case completed",
      60_000,
    );
  });
});

type InteractionKind = "elicitation" | "permission";

interface InteractionDockSnapshot {
  parentSessionId: string | null;
  originTitle: string;
  text: string;
}

async function prepareConversationE2EInMode(mode: "build" | "yolo") {
  await prepareV4ConversationE2E();
  await switchV4Mode(mode);
  await browser.waitUntil(async () => (await getV4ConfigProjection()).mode === mode, {
    timeout: 30_000,
    timeoutMsg: `subagent interaction case did not switch to mode=${mode}`,
  });
}

async function waitForSubagentInteractionInParentDock(
  kind: InteractionKind,
  expectedText: string,
  timeoutMs: number,
): Promise<InteractionDockSnapshot> {
  let latest: InteractionDockSnapshot | null = null;
  await browser.waitUntil(
    async () => {
      latest = await readInteractionDock(kind);
      return Boolean(
        latest?.parentSessionId && latest.originTitle && latest.text.includes(expectedText),
      );
    },
    {
      timeout: timeoutMs,
      timeoutMsg: `parent task did not surface a ${kind} interaction with a subagent origin; latest=${JSON.stringify(
        latest,
      )}`,
    },
  );
  const snapshot = await readInteractionDock(kind);
  if (!snapshot) {
    throw new Error(`${kind} interaction still missing after waiting to complete`);
  }
  return snapshot;
}

function readInteractionDock(kind: InteractionKind): Promise<InteractionDockSnapshot | null> {
  return browser.execute((kindArg) => {
    const normalize = (value: string | null | undefined) =>
      (value ?? "").replace(/\u00a0/g, " ").trim();
    const anchor =
      kindArg === "elicitation"
        ? document.querySelector<HTMLElement>('[data-elicitation-dialog-body="true"]')
        : Array.from(document.querySelectorAll<HTMLElement>('[role="listbox"]')).find((element) => {
            const label = normalize(element.getAttribute("aria-label"));
            // The CJK alternatives below match the zh-CN locale resource; keep them byte-identical.
            return label === "Permission required" || label === "需要权限";
          });
    const dock = anchor?.closest<HTMLElement>('[data-v4-composer-dock="true"]');
    const pane = dock?.closest<HTMLElement>('[data-testid^="v4-session-pane-"]');
    const badge = dock?.querySelector<HTMLElement>('[data-interaction-origin-badge="subagent"]');
    if (!anchor || !dock || !pane || !badge) {
      return null;
    }
    return {
      parentSessionId: pane.getAttribute("data-session-id"),
      originTitle: normalize(badge.getAttribute("title")),
      text: normalize(dock.innerText || dock.textContent),
    };
  }, kind);
}

function hasInteraction(kind: InteractionKind): Promise<boolean> {
  return browser.execute((kindArg) => {
    if (kindArg === "elicitation") {
      return Boolean(document.querySelector<HTMLElement>('[data-elicitation-dialog-body="true"]'));
    }
    const normalize = (value: string | null | undefined) =>
      (value ?? "").replace(/\u00a0/g, " ").trim();
    return Array.from(document.querySelectorAll<HTMLElement>('[role="listbox"]')).some(
      (element) => {
        const label = normalize(element.getAttribute("aria-label"));
        return label === "Permission required" || label === "需要权限";
      },
    );
  }, kind);
}

async function waitForInteractionClosed(kind: InteractionKind, timeoutMs: number) {
  await browser.waitUntil(async () => !(await hasInteraction(kind)), {
    timeout: timeoutMs,
    timeoutMsg: `${kind} interaction was not cleared from the parent task after responding`,
  });
}

async function submitCustomElicitationAnswer(answer: string) {
  const input = await $('[data-elicitation-dialog-body="true"] textarea');
  await input.waitForDisplayed({
    timeout: 30_000,
    timeoutMsg: "AskUserQuestion custom answer input did not appear",
  });
  await input.setValue(answer);
  await browser.waitUntil(async () => (await input.getValue()) === answer, {
    timeout: 10_000,
    timeoutMsg: "custom AskUserQuestion answer was not written into the input",
  });

  const submitButton = await $("//button[contains(., 'Submit') or contains(., '提交')]");
  await submitButton.waitForEnabled({
    timeout: 30_000,
    timeoutMsg: "AskUserQuestion submit button was not enabled",
  });
  await submitButton.click();
}
