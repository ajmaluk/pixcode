import { TID_V4_SESSION_PANE, testId } from "@pixcode/shared/test-ids";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  clickV4Stop,
  prepareV4ConversationE2E,
  getV4ConversationState,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4ComposerText,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";
import {
  countUpstreamRequests,
  getUpstreamRequestEvidence,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";

const GOAL_MARKER_PREFIX = "E2E_GOAL_TIMELINE_REPRO";
const GOAL_A_MARKER = `${GOAL_MARKER_PREFIX}_A`;
const GOAL_B_MARKER = `${GOAL_MARKER_PREFIX}_B`;
// The Chinese reply and objective strings below are functional replay fixture data.
const FIRST_REPLY = "人类灭绝后，机器哭了。";
const FINAL_REPLY = "人类灭绝之后，机器哭了。";
const SECOND_TARGET_REPLY = "这需要长篇连载，无法一次交付十万字。";
const SECOND_TARGET_CONTINUATION = "E2E_GOAL_TIMELINE_REPRO_B_CONTINUING";
interface GoalTimelineExpectation {
  label: string;
  texts: readonly string[];
}

const FIRST_TARGET_TIMELINE_STEPS = [
  {
    label: "iteration-1-incomplete",
    texts: ["第 1 次迭代 · 目标未完成，任务继续", "Iteration 1 · Goal incomplete, continuing"],
  },
  {
    label: "iteration-2-complete",
    texts: ["第 2 次迭代 · 目标已完成，任务结束", "Iteration 2 · Goal complete, ending task"],
  },
] as const satisfies readonly GoalTimelineExpectation[];

const NEW_TARGET_TIMELINE_STEP = {
  label: "new-target-iteration-1",
  texts: [
    "第 1 次迭代 · 目标校验中",
    "Iteration 1 · Verifying goal",
    "第 1 次迭代 · 目标未完成，任务继续",
    "Iteration 1 · Goal incomplete, continuing",
  ],
} as const satisfies GoalTimelineExpectation;

const EXPECTED_TIMELINE_STEPS = [
  ...FIRST_TARGET_TIMELINE_STEPS,
  {
    ...NEW_TARGET_TIMELINE_STEP,
  },
] as const satisfies readonly GoalTimelineExpectation[];

interface ConversationEntrySnapshot {
  id: string | null;
  kind: "assistant" | "goalTimeline" | "user";
  text: string;
  title: string | null;
}

describe("Conversation Area Goal Timeline E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("The automatic continuation of the same target and the verifier timeline of the new target should not be strung together into the same sequence.", async function () {
    this.timeout(180000);

    await prepareV4ConversationE2E();

    const objective = `${GOAL_A_MARKER}: 写一篇恰好 10 个汉字的科幻小说。不要调用工具。`;
    await sendV4Prompt(`/goal ${objective}`);
    await waitForV4ComposerText("", "goal timeline: input was not cleared after sending /goal");
    await waitForV4UserMessageContaining(objective);

    await waitForUpstreamRequest(
      {
        excludes: [FINAL_REPLY],
        includes: [GOAL_A_MARKER, "Verify whether the active session goal"],
      },
      "goal timeline: first verifier request was not captured",
      90000,
    );
    await waitForV4AssistantMessageContaining(FIRST_REPLY);

    await waitForUpstreamRequest(
      {
        includes: [GOAL_A_MARKER, FINAL_REPLY, "Verify whether the active session goal"],
      },
      "goal timeline: second verifier request was not captured",
      120000,
    );
    await waitForV4AssistantMessageContaining(FINAL_REPLY);
    await waitForV4ConversationState(
      (snapshot) =>
        snapshot.state !== "streaming" &&
        snapshot.queueCount === 0 &&
        snapshot.targetObjective?.includes(GOAL_A_MARKER) === true &&
        // The current V4 projection uses verified to indicate that the verifier has confirmed completion, and the old complete belongs to the legacy meta.
        snapshot.targetStatus === "verified",
      "goal timeline: first goal never returned to the completed state",
      120000,
    );
    // Reason for fix: targetStatus may have finished rendering earlier than the synthetic timeline divider has finished rendering;
    // Wait for the two dividers of the first target to fall into the DOM before cutting the new target to avoid testing and creating a sorting race.
    await waitForGoalTimelineTexts(FIRST_TARGET_TIMELINE_STEPS);

    const secondTargetObjective = `${GOAL_B_MARKER}: 写一篇 10w 字科幻小说。不要调用工具。`;
    await sendV4Prompt(`/goal ${secondTargetObjective}`);
    await waitForV4ComposerText(
      "",
      "goal timeline: input was not cleared after sending the second /goal",
    );
    await waitForV4UserMessageContaining(secondTargetObjective);
    await waitForV4AssistantMessageContaining(SECOND_TARGET_REPLY);
    await waitForUpstreamRequest(
      {
        includes: [GOAL_B_MARKER, SECOND_TARGET_REPLY, "Verify whether the active session goal"],
      },
      "goal timeline: third verifier request for the new target was not captured",
      120000,
    );
    // If the new goal is not completed, it will continue to run legally; if the old fixture lacks this round, 500 can also be asserted through the timeline.
    // Wait until the controlled flow text actually arrives, then check the timeline and stop to avoid erroneous requests pretending to continue running normally.
    await waitForV4AssistantMessageContaining(SECOND_TARGET_CONTINUATION);
    const continuationRequests = await getUpstreamRequestEvidence({
      lastUserMessageIncludes: [GOAL_B_MARKER, "Reason: 没有交付 10w 字小说。"],
      excludes: ["Verify whether the active session goal", "Generate a concise title"],
    });
    expect(continuationRequests).toHaveLength(1);
    expect(continuationRequests[0]?.fixtureId).toBe(
      "upstream-goal-timeline-new-target-continuation",
    );
    const entries = await waitForGoalTimelineTexts(EXPECTED_TIMELINE_STEPS);
    await stopIfStreaming();

    // The fourth round of text remains open, will not be completed before stop, and no additional verifier will be generated.
    expect(
      await countUpstreamRequests({
        includes: [GOAL_MARKER_PREFIX, "Verify whether the active session goal"],
      }),
    ).toBe(3);

    const timelineTexts = entries
      .filter((entry) => entry.kind === "goalTimeline")
      .map((entry) => normalizeEntryText(entry.text));

    expect(resolveGoalTimelineSteps(timelineTexts, EXPECTED_TIMELINE_STEPS)).toEqual(
      EXPECTED_TIMELINE_STEPS.map((step) => step.label),
    );

    const firstAssistantIndex = findEntryIndex(entries, "assistant", FIRST_REPLY);
    const firstTimelineIndex = findEntryIndex(entries, "goalTimeline", EXPECTED_TIMELINE_STEPS[0]);
    const finalTimelineIndex = findEntryIndex(entries, "goalTimeline", EXPECTED_TIMELINE_STEPS[1]);
    const secondTargetUserIndex = findEntryIndex(entries, "user", secondTargetObjective);
    const secondTargetTimelineIndex = findEntryIndexFrom(
      entries,
      "goalTimeline",
      NEW_TARGET_TIMELINE_STEP,
      finalTimelineIndex + 1,
    );

    const orderSnapshot = {
      entries,
      firstAssistantIndex,
      firstTimelineIndex,
      finalTimelineIndex,
      secondTargetUserIndex,
      secondTargetTimelineIndex,
    };
    if (
      firstAssistantIndex < 0 ||
      firstTimelineIndex < 0 ||
      finalTimelineIndex < 0 ||
      secondTargetUserIndex < 0 ||
      secondTargetTimelineIndex < 0
    ) {
      throw new Error(
        `goal timeline: missing expected message or timeline: ${JSON.stringify(orderSnapshot, null, 2)}`,
      );
    }
    expect(firstAssistantIndex).toBeLessThan(firstTimelineIndex);
    expect(firstTimelineIndex).toBeLessThan(finalTimelineIndex);
    // Bugfix: synthetic divider after first target complete may be later than second /goal user
    // Enter the DOM; this case only requires that the internal order of the same target is correct, and that the new target timeline does not precede the old target.
    expect(secondTargetUserIndex).toBeLessThan(secondTargetTimelineIndex);
    expect(finalTimelineIndex).toBeLessThan(secondTargetTimelineIndex);
  });
});

async function stopIfStreaming() {
  const snapshot = await getV4ConversationState();
  if (snapshot.state !== "streaming" && snapshot.runtimeStatus !== "streaming") {
    return;
  }

  // The continuation response is kept open by the fixture; actually click stop to cancel the flow and complete the test.
  await clickV4Stop();
  await waitForV4ConversationState(
    (latest) => latest.state !== "streaming" && latest.runtimeStatus !== "streaming",
    "goal timeline: did not exit streaming after the cleanup stop",
    30000,
  );
}

async function waitForGoalTimelineTexts(expectedSteps: readonly GoalTimelineExpectation[]) {
  let entries: ConversationEntrySnapshot[] = [];
  let timelineTexts: string[] = [];
  let timelineSteps: Array<string | null> = [];
  await browser.waitUntil(
    async () => {
      entries = await getConversationEntrySnapshot();
      timelineTexts = entries
        .filter((entry) => entry.kind === "goalTimeline")
        .map((entry) => normalizeEntryText(entry.text));
      timelineSteps = resolveGoalTimelineSteps(timelineTexts, expectedSteps);
      // Reason for repair: CI and local may use different locales, and the timeline copy will switch between Chinese and English.
      // This locks the verifier turn/completion semantics instead of fixing the display copy of a certain language.
      return expectedSteps.every((step, index) => timelineSteps[index] === step.label);
    },
    {
      timeout: 30000,
      timeoutMsg: `goal timeline: did not see the goal verification sequence after completion, expected=${JSON.stringify(
        expectedSteps.map((step) => step.label),
      )}, actual=${JSON.stringify(timelineSteps)}, texts=${JSON.stringify(
        timelineTexts,
      )}, entries=${JSON.stringify(entries)}`,
    },
  );
  return entries;
}

function getConversationEntrySnapshot(): Promise<ConversationEntrySnapshot[]> {
  return browser.execute(
    (paneId) => {
      // V4's messages and target validation are both canonical rows; the old chat-messages / synthetic message DOM has been retired.
      const root = document.querySelector(`[data-testid="${paneId}"]`);
      const entries: ConversationEntrySnapshot[] = [];
      for (const element of root?.querySelectorAll<HTMLElement>("[data-row-id]") ?? []) {
        const kind = element.classList.contains("group/user-row")
          ? "user"
          : element.classList.contains("group/assistant-row")
            ? "assistant"
            : element.dataset.markerType === "goalVerify"
              ? "goalTimeline"
              : null;
        if (!kind) continue;
        const text = (element.innerText || element.textContent || "")
          .replace(/\u00a0/g, " ")
          .trim();
        if (!text) continue;
        entries.push({
          id: element.dataset.rowId ?? null,
          kind,
          text,
          title: element.getAttribute("title"),
        });
      }
      return entries;
    },
    testId(TID_V4_SESSION_PANE, "workspace-main"),
  );
}

function normalizeEntryText(text: string) {
  return text.replace(/\s+/g, " ").trim();
}

function normalizeGoalTimelineText(text: string) {
  const normalized = normalizeEntryText(text);
  const match = EXPECTED_TIMELINE_STEPS.find((step) => matchesGoalTimelineText(normalized, step));
  return match?.label ?? null;
}

function resolveGoalTimelineSteps(
  timelineTexts: readonly string[],
  expectedSteps: readonly GoalTimelineExpectation[],
) {
  return expectedSteps.map((step, index) =>
    matchesGoalTimelineText(timelineTexts[index] ?? "", step)
      ? step.label
      : normalizeGoalTimelineText(timelineTexts[index] ?? ""),
  );
}

function matchesGoalTimelineText(text: string, expected: GoalTimelineExpectation) {
  const normalized = normalizeEntryText(text);
  return expected.texts.includes(normalized);
}

function findEntryIndex(
  entries: readonly ConversationEntrySnapshot[],
  kind: ConversationEntrySnapshot["kind"],
  text: string | GoalTimelineExpectation,
) {
  return findEntryIndexFrom(entries, kind, text, 0);
}

function findEntryIndexFrom(
  entries: readonly ConversationEntrySnapshot[],
  kind: ConversationEntrySnapshot["kind"],
  text: string | GoalTimelineExpectation,
  fromIndex: number,
) {
  return entries.findIndex(
    (entry, index) => index >= fromIndex && entry.kind === kind && entryMatchesText(entry, text),
  );
}

function entryMatchesText(
  entry: ConversationEntrySnapshot,
  text: string | GoalTimelineExpectation,
) {
  if (typeof text === "string") {
    return entry.text.includes(text);
  }

  return matchesGoalTimelineText(entry.text, text);
}
