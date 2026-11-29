import { assertIncomingMessage, wireText } from "#e2e/helpers/incoming-message-evidence";
import {
  INCOMING_MESSAGE_MODES,
  prepareIncomingMessageCapability,
  switchIncomingMessageCapability,
} from "#e2e/helpers/incoming-message-capability";
import { TID_CHAT_ASSISTANT_HISTORY_TRIGGER, TID_V4_TIMELINE } from "@pixcode/shared/test-ids";
import { clearAppData, readSettings, waitForDefaultWorkspaceReady } from "#e2e/helpers/desktop-app";
import {
  E2E_READONLY_TOOL_FILE_CONTENT,
  ensureReadonlyToolFixtureFile,
} from "#e2e/helpers/conversation-session-readonly-tool";
import {
  getUpstreamRequestRecordCount,
  getUpstreamRequestEvidence,
  waitForUpstreamRequest,
  waitForUpstreamRequestContaining,
} from "#e2e/helpers/conversation-session-network";
import { getQueueItems } from "#e2e/helpers/conversation-session-queue";
import { waitForTaskStoreSnapshot } from "#e2e/helpers/conversation-session-store";
import {
  E2E_REPLY_TOKEN,
  clickV4Stop,
  getV4ConversationState,
  getV4GoalProjection,
  getV4Messages,
  prepareV4ConversationE2E,
  sendV4Prompt,
  selectV4TaskById,
  waitForV4AssistantMessageContaining,
  waitForV4ComposerText,
  waitForV4ConversationState,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";

const GUIDE_GOAL_SEED_REPLY = "running-guide-goal-seed-ok";

describe("Conversation Area Running Guide / Steer E2E", () => {
  before(async () => {
    await ensureReadonlyToolFixtureFile();
  });

  afterEach(async () => {
    await stopIfBusy();
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  for (const { label, mcs } of INCOMING_MESSAGE_MODES) {
    it(`P06 ${label}: steers appear in same-turn timeline order after tool-batch and text-only drains`, async function () {
      this.timeout(150000);

      // Reason for repair: The previous steer/stop of the same worker will leave completed or interrupted session;
      // The guide, active goal, and verifier must each create owners in the new draft, and the status of the previous case cannot be used in tandem.
      await prepareIncomingMessageCapability(mcs);
      expect((await readSettings()).pixcodeInteractionBehavior).toBe("guide");

      const runId = Date.now();
      const baseMarker = `E2E_GUIDE_TIMELINE_BASE_${runId}`;
      const guideOneMarker = `E2E_GUIDE_TIMELINE_GUIDE_ONE_${runId}`;
      const guideTwoMarker = `E2E_GUIDE_TIMELINE_GUIDE_TWO_${runId}`;
      const middleAssistantMarker = "E2E_GUIDE_TIMELINE_MIDDLE_ASSISTANT";
      const finalAssistantMarker = "guide-timeline-final-assistant-ok";
      const requestCountBefore = await getUpstreamRequestRecordCount();
      // Bug root cause: capture's afterIndex is "the last consumed array index", not the number of records;
      // When the number of records is 0, passing 0 directly will exclude the first request (index 0) and falsely report that the provider has not sent a request.
      const lastRequestIndexBefore = requestCountBefore - 1;

      await sendV4Prompt(
        `${baseMarker}: Read the readonly fixture, then keep following both guide messages in this active turn.`,
      );
      await waitForUpstreamRequest(
        { lastUserMessageIncludes: [baseMarker] },
        "P06 first-turn provider request was not sent",
        30000,
        { afterIndex: lastRequestIndexBefore },
      );
      await waitForV4ConversationState(
        (snapshot) => snapshot.state === "streaming",
        "P06 first-turn request did not keep a running window that admits guide-1",
        15000,
      );

      await sendV4Prompt(`${guideOneMarker}: apply the first guide after the Read result batch.`);
      await waitForGuidedPromptProjection(guideOneMarker);

      await waitForUpstreamRequest(
        {
          includes: [guideOneMarker, E2E_READONLY_TOOL_FILE_CONTENT],
          lastUserMessageIncludes: [E2E_READONLY_TOOL_FILE_CONTENT],
        },
        "P06 guide-1 did not enter the same active turn after the complete Read result batch",
        30000,
        { afterIndex: lastRequestIndexBefore },
      );
      const firstEvidence = await getUpstreamRequestEvidence(
        { includes: [guideOneMarker, E2E_READONLY_TOOL_FILE_CONTENT] },
        { afterIndex: lastRequestIndexBefore },
      );
      const firstWire = await assertIncomingMessage(firstEvidence[0]!.requestJson, {
        presentation: "user_steer",
        marker: guideOneMarker,
        // Guide is a midway message: a system that is incorporated into run under MCS, and is a user reminder when MCS is closed.
        role: mcs ? "system" : "user",
        evidenceLabel: label,
        body: `${guideOneMarker}: apply the first guide after the Read result batch.`,
      });
      expect(JSON.stringify(firstWire.messages.slice(0, firstWire.index + 1))).toContain(
        '"type":"tool_result"',
      );
      await waitForV4UserMessageContaining(guideOneMarker);
      await waitForV4ConversationState(
        (snapshot) => snapshot.state === "streaming",
        "P06 guide-1 continuation did not stay streaming",
        15000,
      );

      await sendV4Prompt(`${guideTwoMarker}: apply the second guide after the text-only response.`);
      await waitForGuidedPromptProjection(guideTwoMarker);

      await waitForUpstreamRequest(
        {
          includes: [guideTwoMarker, middleAssistantMarker],
          lastUserMessageIncludes: [guideTwoMarker],
        },
        "P06 guide-2 did not enter the same active turn after the text-only assistant completed",
        30000,
        { afterIndex: lastRequestIndexBefore },
      );
      const secondEvidence = await getUpstreamRequestEvidence(
        { includes: [guideTwoMarker, middleAssistantMarker] },
        { afterIndex: lastRequestIndexBefore },
      );
      const secondWire = await assertIncomingMessage(secondEvidence[0]!.requestJson, {
        presentation: "user_steer",
        marker: guideTwoMarker,
        evidenceLabel: label,
        // There is no user/tool ​​anchor after the text-only reply, and MCS degrades to user reminder.
        role: "user",
        mcsFallback: mcs,
        body: `${guideTwoMarker}: apply the second guide after the text-only response.`,
      });
      expect(secondWire.messages[secondWire.index - 1]?.role).toBe("assistant");
      expect(JSON.stringify(secondWire.messages[secondWire.index - 1]?.content)).toContain(
        middleAssistantMarker,
      );
      await waitForV4UserMessageContaining(guideTwoMarker);
      await waitForV4AssistantMessageContaining(finalAssistantMarker);
      await waitForV4ConversationState(
        (snapshot) => snapshot.state !== "streaming" && snapshot.runtimeStatus !== "streaming",
        "The session did not complete after two guide drains in P06",
        30000,
      );
      expect(await getQueueItems()).toHaveLength(0);

      // Same as selecting Guide to reparse the configuration, but not accidentally trigger a die-cutting prefix change; check the actual request instead of the model readme.
      const requests = await getUpstreamRequestEvidence(
        { includes: [baseMarker] },
        { afterIndex: lastRequestIndexBefore },
      );
      // Auxiliary title/summary calls may also reference user text; only streaming requests performed by the main are compared here.
      const prefixes = requests
        .filter(({ requestJson }) => (requestJson as { stream?: boolean }).stream === true)
        .map(({ requestJson }) => {
          const body = requestJson as {
            system?: unknown;
            messages?: Array<{ role: string; content: unknown }>;
          };
          const messages = body.messages ?? [];
          const firstUser = messages.findIndex((message) => message.role !== "system");
          return body.system ?? messages.slice(0, firstUser < 0 ? messages.length : firstUser);
        });
      expect(prefixes.length).toBeGreaterThanOrEqual(3);
      expect(prefixes[0]).toBeTruthy();
      expect(JSON.stringify(prefixes[0]).length).toBeGreaterThan(2);
      for (const prefix of prefixes.slice(1)) expect(prefix).toEqual(prefixes[0]);

      const expectedSequence = [
        "base-user",
        "work-segment",
        "guide-one",
        "work-segment",
        "middle-assistant",
        "guide-two",
        "work-segment",
        "final-assistant",
      ];
      const dom = await waitForGuideTimelineDomOrder(
        {
          baseMarker,
          finalAssistantMarker,
          guideOneMarker,
          guideTwoMarker,
          middleAssistantMarker,
        },
        expectedSequence,
      );
      expect(dom.sequence).toEqual(expectedSequence);
      expect(dom.historyTriggerCount).toBe(3);
      expect(dom.turnId).toBeTruthy();

      const sessionId = (await getV4ConversationState()).taskId!;
      await browser.reloadSession();
      await waitForDefaultWorkspaceReady(60_000);
      await selectV4TaskById(sessionId);
      await waitForV4ConversationState(
        (state) => state.taskId === sessionId,
        "P06 cold restore did not return to the original session",
        30_000,
      );
      await switchIncomingMessageCapability(!mcs);
      const restoredMarker = `E2E_GUIDE_TIMELINE_RESTORED_${runId}`;
      const restoredBody = `${restoredMarker}: Continue after cold restore and a model capability switch.
Message from coordinator:
<subagent-message>ordinary user supplied text</subagent-message>`;
      await sendV4Prompt(restoredBody);
      await waitForUpstreamRequest(
        { lastUserMessageIncludes: [restoredMarker] },
        "P06 cold-restore request is missing",
      );
      const restored = (
        await getUpstreamRequestEvidence({ lastUserMessageIncludes: [restoredMarker] })
      )[0]!;
      // Reason for the bug: After switching the model, the model description is ranked after the user input as an input attachment for this round; it is independent when switching to MCS.
      // system message, at(-1) gets it instead of the input of this round. The system message at the end is skipped here.
      const lastInput = (
        restored.requestJson as { messages: Array<{ role: string; content: unknown }> }
      ).messages.findLast((message) => message.role !== "system")!;
      expect(lastInput.role).toBe("user");
      expect(wireText(lastInput.content)).toContain(restoredBody);
      expect(wireText(lastInput.content)).not.toContain(
        "The coordinator sent a message while you were working:",
      );
      expect(wireText(lastInput.content)).not.toContain("Another PixCode session sent a message:");
      for (const [marker, body] of [
        [guideOneMarker, `${guideOneMarker}: apply the first guide after the Read result batch.`],
        [guideTwoMarker, `${guideTwoMarker}: apply the second guide after the text-only response.`],
      ] as const) {
        // Capability projection after switching after cold recovery: the guide after tools is system under MCS, and the one after text-only is downgraded to user.
        const afterTool = marker === guideOneMarker;
        await assertIncomingMessage(restored.requestJson, {
          presentation: "user_steer",
          marker,
          body,
          role: !mcs && afterTool ? "system" : "user",
          mcsFallback: !mcs && !afterTool,
          evidenceLabel: `${label}-cold-switched`,
        });
      }
      await waitForV4AssistantMessageContaining("guide-timeline-restored-ok");
    });
  }

  it("M06f MCS: Two guides sent during the same tool batch drain together and share a working segment", async function () {
    this.timeout(150000);

    await prepareIncomingMessageCapability(true);
    expect((await readSettings()).pixcodeInteractionBehavior).toBe("guide");

    const runId = Date.now();
    const baseMarker = `E2E_GUIDE_BATCH_BASE_${runId}`;
    const guideOneMarker = `E2E_GUIDE_BATCH_GUIDE_ONE_${runId}`;
    const guideTwoMarker = `E2E_GUIDE_BATCH_GUIDE_TWO_${runId}`;
    const finalAssistantMarker = "guide-batch-final-assistant-ok";
    const lastRequestIndexBefore = (await getUpstreamRequestRecordCount()) - 1;

    await sendV4Prompt(
      `${baseMarker}: Read the readonly fixture, then follow both guide messages.`,
    );
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: [baseMarker] },
      "M06f first-turn provider request was not sent",
      30000,
      { afterIndex: lastRequestIndexBefore },
    );
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "streaming",
      "M06f first-turn request did not keep a running window that admits guide",
      15000,
    );

    // Both guides will wait before the Read tool batch is completed.
    await sendV4Prompt(`${guideOneMarker}: first guide during the Read batch.`);
    await waitForGuidedPromptProjection(guideOneMarker);
    await sendV4Prompt(`${guideTwoMarker}: second guide during the Read batch.`);
    await waitForGuidedPromptProjection(guideTwoMarker);

    await waitForUpstreamRequest(
      { includes: [guideOneMarker, guideTwoMarker, E2E_READONLY_TOOL_FILE_CONTENT] },
      "M06f two guides did not enter the request together after the same Read result batch",
      30000,
      { afterIndex: lastRequestIndexBefore },
    );
    // The same boundary is taken out at one time: the main requests with guide-1 also carry guide-2, and are arranged in admission order.
    const guideRequests = (
      await getUpstreamRequestEvidence(
        { includes: [guideOneMarker] },
        { afterIndex: lastRequestIndexBefore },
      )
    ).filter(({ requestJson }) => (requestJson as { stream?: boolean }).stream === true);
    expect(guideRequests.length).toBeGreaterThan(0);
    for (const { requestJson } of guideRequests) {
      const body = JSON.stringify(requestJson);
      expect(body).toContain(guideTwoMarker);
      expect(body.indexOf(guideOneMarker)).toBeLessThan(body.indexOf(guideTwoMarker));
    }
    await waitForV4AssistantMessageContaining(finalAssistantMarker);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state !== "streaming" && snapshot.runtimeStatus !== "streaming",
      "The session did not complete after two guide drains in M06f",
      30000,
    );
    expect(await getQueueItems()).toHaveLength(0);

    const markers = {
      baseMarker,
      finalAssistantMarker,
      guideOneMarker,
      guideTwoMarker,
      middleAssistantMarker: `guide-batch-no-middle-${runId}`,
    };
    // Adjacent guides share the first opened work segment, and there will be no empty "Worked" in the middle.
    const expectedSequence = [
      "base-user",
      "work-segment",
      "guide-one",
      "guide-two",
      "work-segment",
      "final-assistant",
    ];
    expect((await waitForGuideTimelineDomOrder(markers, expectedSequence)).sequence).toEqual(
      expectedSequence,
    );

    // Cold recovery synthesizes a drained event for each guide, and the working segment must be the same as live.
    const sessionId = (await getV4ConversationState()).taskId!;
    await browser.reloadSession();
    await waitForDefaultWorkspaceReady(60_000);
    await selectV4TaskById(sessionId);
    await waitForV4ConversationState(
      (state) => state.taskId === sessionId,
      "M06f cold restore did not return to the original session",
      30_000,
    );
    expect((await waitForGuideTimelineDomOrder(markers, expectedSequence)).sequence).toEqual(
      expectedSequence,
    );
  });

  it("Guide messages are sent while running in guide mode and must not disappear from the steer queue and history.", async function () {
    this.timeout(150000);

    await prepareV4ConversationE2E({ resetDraftBeforeProvider: true });
    expect((await readSettings()).pixcodeInteractionBehavior).toBe("guide");

    const runId = Date.now();
    const runningMarker = `E2E_RUNNING_GUIDE_STEER_BASE_${runId}`;
    const guidedMarker = `E2E_RUNNING_GUIDE_STEER_FOLLOWUP_${runId}`;

    const runningPrompt = `E2E_SLOW_STREAM ${runningMarker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(runningPrompt);
    await waitForV4ComposerText(
      "",
      "Input was not cleared after sending the running guide steer base message",
    );
    await waitForV4UserMessageContaining(runningMarker);
    await waitForV4ConversationState(
      (snapshot) => snapshot.state === "streaming",
      "running guide steer base message did not enter streaming",
      30000,
    );
    await waitForUpstreamRequestContaining(runningMarker);

    const runningSnapshot = await getV4ConversationState();
    expect(runningSnapshot.taskId).toBeTruthy();
    const storeSnapshot = await waitForTaskStoreSnapshot(
      runningSnapshot.taskId!,
      (snapshot) => snapshot.workspaceKey !== null,
      "running guide steer base message did not enter the task store",
    );
    expect(storeSnapshot.selectedProvider).toBe("glm");
    expect(storeSnapshot.queueCount).toBe(0);

    const guidedPrompt = `${guidedMarker}: Keep guiding the current turn and preserve this message.`;
    await sendV4Prompt(guidedPrompt);
    await waitForV4ComposerText(
      "",
      "Input was not cleared after sending the running guide steer guidance message",
    );

    await browser.waitUntil(
      () =>
        browser.execute((marker) => {
          const list = document.querySelector('[data-v4-pending-guide-list="true"]');
          const row = Array.from(list?.querySelectorAll<HTMLElement>("[data-row-id]") ?? []).find(
            (element) => element.innerText.includes(marker),
          );
          return Boolean(row?.querySelector('[data-v4-user-input-status="true"]'));
        }, guidedMarker),
      {
        timeout: 15000,
        timeoutMsg: "Guidance message did not show a waiting hint, so alignment cannot be checked",
      },
    );
    const alignment = await browser.execute((marker) => {
      const list = document.querySelector('[data-v4-pending-guide-list="true"]');
      const row = Array.from(list?.querySelectorAll<HTMLElement>("[data-row-id]") ?? []).find(
        (element) => element.innerText.includes(marker),
      )!;
      const status = row.querySelector<HTMLElement>('[data-v4-user-input-status="true"]')!;
      const bubble = row.querySelector<HTMLElement>('[data-v4-user-input-bubble="true"]')!;
      const composer = document.querySelector<HTMLElement>(".chat-composer-input-surface")!;
      return {
        rowRight: row.getBoundingClientRect().right,
        statusRight: status.getBoundingClientRect().right,
        bubbleRight: bubble.getBoundingClientRect().right,
        composerRight: composer.getBoundingClientRect().right,
      };
    }, guidedMarker);
    // Reason for regression: The to-be-guided list misses the horizontal white space after bypassing the wheel container, and the bubble and waiting prompt are further to the right than the input box.
    for (const right of [alignment.rowRight, alignment.statusRight, alignment.bubbleRight]) {
      expect(Math.abs(right - alignment.composerRight)).toBeLessThanOrEqual(1);
    }

    const firstProjection = await waitForGuidedPromptProjection(guidedMarker);
    expect(firstProjection.location).not.toBe("missing");
    if (firstProjection.location === "queue") {
      // Reason for repair: V4 temporarily stores guide admission in the host runtime sendText queue.
      // The old renderer-local DOM only exposes turn-steer; the final semantics are verified by the user row after drain.
      expect(["turn-steer", "text"]).toContain(firstProjection.kind);
      expect(["submitting", "queued"]).toContain(firstProjection.status);
    }

    // Reason for repair: Users reported that messages appeared briefly and then were lost in guide/steer mode;
    // Therefore, it is not only necessary to verify the moment of joining the queue, but also to wait for a short period of time to confirm that it is still in the steer queue,
    // Has been converted to a normal local queue, or has been projected into a user message.
    await browser.pause(1500);
    const stableProjection = await getGuidedPromptProjection(guidedMarker);
    expect(stableProjection.location).not.toBe("missing");
  });

  it("In guide mode, active goal sends guidance messages while running, and active target must not be stopped.", async function () {
    this.timeout(150000);

    await prepareV4ConversationE2E({ resetDraftBeforeProvider: true });
    expect((await readSettings()).pixcodeInteractionBehavior).toBe("guide");

    const runId = Date.now();
    await establishGuideGoalSession(`E2E_RUNNING_GUIDE_GOAL_SEED_ACTIVE_${runId}`);
    const goalMarker = `E2E_RUNNING_GUIDE_GOAL_ACTIVE_${runId}`;
    const guidedMarker = `E2E_RUNNING_GUIDE_GOAL_STEER_${runId}`;
    const requestCountBefore = await getUpstreamRequestRecordCount();
    const lastRequestIndexBefore = requestCountBefore - 1;

    const goalPrompt = `/goal E2E_SLOW_STREAM ${goalMarker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(goalPrompt);
    await waitForV4ComposerText(
      "",
      "Input was not cleared after sending the running guide goal steer goal message",
    );
    await waitForV4UserMessageContaining(goalMarker);
    await waitForUpstreamRequest(
      {
        includes: [goalMarker, "Continue working toward the active session goal"],
      },
      "running guide goal steer active-goal continuation request was not sent",
      30000,
      { afterIndex: lastRequestIndexBefore },
    );
    await waitForV4GoalProjection(
      goalMarker,
      ["active"],
      "running guide goal steer did not form an active-goal projection",
    );

    const guidedPrompt = `${guidedMarker}: Guide the active goal without stopping it.`;
    await sendV4Prompt(guidedPrompt);
    await waitForV4ComposerText(
      "",
      "Input was not cleared after sending the running guide goal steer guidance message",
    );

    const firstProjection = await waitForGuidedPromptProjection(guidedMarker);
    expect(firstProjection.location).not.toBe("missing");
    if (firstProjection.location === "queue") {
      expect(["turn-steer", "text"]).toContain(firstProjection.kind);
      expect(["submitting", "queued"]).toContain(firstProjection.status);
    }

    await waitForUpstreamRequestContaining(guidedMarker, 30000);
    const afterGuide = await getV4ConversationState();
    expect(afterGuide.stopRequested).toBe(false);
    const goalAfterGuide = await waitForV4GoalProjection(
      goalMarker,
      ["active", "verifying"],
      "Active-goal projection was lost after the running guide goal steer drain",
    );
    expect(goalAfterGuide.objective).toContain(goalMarker);

    await browser.pause(1500);
    const stableProjection = await getGuidedPromptProjection(guidedMarker);
    expect(stableProjection.location).not.toBe("missing");
    const stableSnapshot = await getV4ConversationState();
    expect(stableSnapshot.stopRequested).toBe(false);
    const stableGoal = await getV4GoalProjection();
    expect(stableGoal?.status).toBe("active");
    expect(stableGoal?.objective).toContain(goalMarker);
  });

  it("In guide mode, goal verifier sends messages while running and should be kept as future queue without stopping active target.", async function () {
    this.timeout(150000);

    await prepareV4ConversationE2E({ resetDraftBeforeProvider: true });
    expect((await readSettings()).pixcodeInteractionBehavior).toBe("guide");

    const runId = Date.now();
    await establishGuideGoalSession(`E2E_RUNNING_GUIDE_GOAL_SEED_VERIFY_${runId}`);
    const goalMarker = `E2E_RUNNING_GUIDE_GOAL_VERIFY_${runId}`;
    const guidedMarker = `E2E_RUNNING_GUIDE_GOAL_VERIFY_QUEUE_${runId}`;
    const requestCountBefore = await getUpstreamRequestRecordCount();
    const lastRequestIndexBefore = requestCountBefore - 1;

    const goalPrompt = `/goal ${goalMarker}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`;
    await sendV4Prompt(goalPrompt);
    await waitForV4ComposerText(
      "",
      "Input was not cleared after sending the running guide goal verifier steer goal message",
    );
    await waitForV4UserMessageContaining(goalMarker);
    await waitForUpstreamRequest(
      {
        includes: [goalMarker, "Verify whether the active session goal"],
      },
      "running guide goal verifier steer did not enter the verifier request",
      90000,
      { afterIndex: lastRequestIndexBefore },
    );
    await waitForV4GoalProjection(
      goalMarker,
      ["active", "verifying"],
      "running guide goal verifier steer did not form a verifier goal projection",
    );

    const guidedPrompt = `${guidedMarker}: Queue guidance while the active verifier keeps running.`;
    await sendV4Prompt(guidedPrompt);
    await waitForV4ComposerText(
      "",
      "Input was not cleared after sending the running guide goal verifier steer guidance message",
    );

    const firstProjection = await waitForGuidedPromptProjection(guidedMarker);
    expect(firstProjection.location).toBe("queue");
    if (firstProjection.location !== "queue") {
      throw new Error(
        `running guide goal verifier queue projection is in the wrong position: ${JSON.stringify(firstProjection)}`,
      );
    }
    expect(firstProjection.kind).toBe("text");
    expect(firstProjection.status).toBe("queued");

    const afterGuide = await getV4ConversationState();
    expect(afterGuide.stopRequested).toBe(false);
    const goalAfterGuide = await getV4GoalProjection();
    expect(["active", "verifying"]).toContain(goalAfterGuide?.status);
    expect(goalAfterGuide?.objective).toContain(goalMarker);
  });
});

async function establishGuideGoalSession(seedMarker: string) {
  // Reason for repair: draft prewarm is not the product prewarm of active goal/goal verifier; directly change /goal
  // Being the first input will mix prewarm admission into the assertion. Establish a stable session first, and then verify the target link.
  await sendV4Prompt(
    `${seedMarker}: Reply with exactly "${GUIDE_GOAL_SEED_REPLY}" and no other text.`,
  );
  await waitForV4ComposerText(
    "",
    "Input was not cleared after sending the running guide goal seed",
  );
  await waitForV4UserMessageContaining(seedMarker);
  await waitForV4AssistantMessageContaining(GUIDE_GOAL_SEED_REPLY);
  await waitForV4ConversationState(
    (snapshot) =>
      snapshot.taskId !== null &&
      snapshot.state !== "streaming" &&
      snapshot.runtimeStatus !== "streaming",
    "running guide goal seed did not establish a stable session",
    30000,
  );
}

async function waitForV4GoalProjection(
  marker: string,
  statuses: readonly string[],
  timeoutMsg: string,
) {
  let latest = await getV4GoalProjection();
  try {
    await browser.waitUntil(
      async () => {
        latest = await getV4GoalProjection();
        return (
          latest?.objective?.includes(marker) === true &&
          latest.status !== null &&
          statuses.includes(latest.status)
        );
      },
      { timeout: 30000, timeoutMsg },
    );
  } catch (error) {
    latest = await getV4GoalProjection();
    throw new Error(`${timeoutMsg}; latest=${JSON.stringify(latest)}`, { cause: error });
  }
  if (!latest) {
    throw new Error(`${timeoutMsg}; latest=null`);
  }
  return latest;
}

type GuidedPromptProjection =
  | { location: "queue"; kind: string | null; status: string | null }
  | { location: "user-message"; id: string | null }
  | { location: "missing"; queue: unknown[]; userMessages: unknown[] };

interface GuideTimelineMarkers {
  baseMarker: string;
  finalAssistantMarker: string;
  guideOneMarker: string;
  guideTwoMarker: string;
  middleAssistantMarker: string;
}

interface GuideTimelineDomSnapshot {
  historyTriggerCount: number;
  sequence: string[];
  turnId: string | null;
}

async function waitForGuideTimelineDomOrder(
  markers: GuideTimelineMarkers,
  expectedSequence: string[],
): Promise<GuideTimelineDomSnapshot> {
  let latest: GuideTimelineDomSnapshot = {
    historyTriggerCount: 0,
    sequence: [],
    turnId: null,
  };
  try {
    await browser.waitUntil(
      async () => {
        latest = await getGuideTimelineDomSnapshot(markers);
        return JSON.stringify(latest.sequence) === JSON.stringify(expectedSequence);
      },
      {
        timeout: 30000,
        timeoutMsg: "P06 steer and work segments were not rendered in full CLI row order",
      },
    );
  } catch (error) {
    latest = await getGuideTimelineDomSnapshot(markers);
    throw new Error(
      `P06 steer DOM order is wrong; expected=${JSON.stringify(expectedSequence)}; latest=${JSON.stringify(latest)}`,
      { cause: error },
    );
  }
  return latest;
}

function getGuideTimelineDomSnapshot(
  markers: GuideTimelineMarkers,
): Promise<GuideTimelineDomSnapshot> {
  return browser.execute(
    (timelineTestId, historyTriggerPrefix, expectedMarkers) => {
      const normalizeText = (value: string) => value.replace(/\u00a0/g, " ").trim();
      const timeline = document.querySelector<HTMLElement>(`[data-testid="${timelineTestId}"]`);
      const rowElements = Array.from(
        timeline?.querySelectorAll<HTMLElement>("[data-row-id]") ?? [],
      );
      const baseRow = rowElements.find(
        (element) =>
          element.classList.contains("group/user-row") &&
          normalizeText(element.innerText).includes(expectedMarkers.baseMarker),
      );
      const turn = baseRow?.closest<HTMLElement>("[data-turn-id]") ?? null;
      if (!turn) {
        return { historyTriggerCount: 0, sequence: [], turnId: null };
      }

      const sequence = Array.from(
        turn.querySelectorAll<HTMLElement>(
          `[data-row-id],[data-testid^="${historyTriggerPrefix}-"]`,
        ),
      )
        .map((element) => {
          const testIdValue = element.getAttribute("data-testid") ?? "";
          if (testIdValue.startsWith(`${historyTriggerPrefix}-`)) return "work-segment";
          const text = normalizeText(element.innerText);
          if (text.includes(expectedMarkers.baseMarker)) return "base-user";
          if (text.includes(expectedMarkers.guideOneMarker)) return "guide-one";
          if (text.includes(expectedMarkers.middleAssistantMarker)) return "middle-assistant";
          if (text.includes(expectedMarkers.guideTwoMarker)) return "guide-two";
          if (text.includes(expectedMarkers.finalAssistantMarker)) return "final-assistant";
          return null;
        })
        .filter((item) => item !== null);

      return {
        historyTriggerCount: sequence.filter((item) => item === "work-segment").length,
        sequence,
        turnId: turn.getAttribute("data-turn-id"),
      };
    },
    TID_V4_TIMELINE,
    TID_CHAT_ASSISTANT_HISTORY_TRIGGER,
    markers,
  );
}

async function waitForGuidedPromptProjection(marker: string): Promise<GuidedPromptProjection> {
  let latest: GuidedPromptProjection = {
    location: "missing",
    queue: [],
    userMessages: [],
  };
  await browser.waitUntil(
    async () => {
      latest = await getGuidedPromptProjection(marker);
      return latest.location !== "missing";
    },
    {
      timeout: 30000,
      timeoutMsg: `running guide steer did not observe a guidance-message projection: ${marker}`,
    },
  );
  return latest;
}

async function getGuidedPromptProjection(marker: string): Promise<GuidedPromptProjection> {
  const queue = await getQueueItems();
  const queued = queue.find((item) => item.content.includes(marker));
  if (queued) {
    return {
      kind: queued.kind,
      location: "queue",
      status: queued.status,
    };
  }

  const userMessages = await getV4Messages("user");
  const message = userMessages.find((candidate) => candidate.text.includes(marker));
  if (message) {
    return {
      id: message.id,
      location: "user-message",
    };
  }

  return {
    location: "missing",
    queue,
    userMessages,
  };
}

async function stopIfBusy() {
  const snapshot = await getV4ConversationState().catch(() => null);
  // Reason for repair: ChatView normal message status may be idle when goal verifier is running.
  // But the task runtime is still streaming; the cleanup phase must be stopped according to the runtime status.
  if (snapshot?.state !== "streaming" && snapshot?.runtimeStatus !== "streaming") {
    return;
  }
  await clickV4Stop().catch(() => undefined);
  await waitForV4ConversationState(
    (candidate) => candidate.state !== "streaming" && candidate.runtimeStatus !== "streaming",
    "running guide steer did not exit streaming during cleanup",
    30000,
  ).catch(() => undefined);
  await getQueueItems().catch(() => []);
}
