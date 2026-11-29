// D21–D28 composer edit mode (docs/ui/composer-edit-mode.md): edit latest user query and reuse the bottom composer.
// Evidence layer L3:
// 1) Temporarily save the original draft before entering the editing state; restore the original draft after cancellation, successful submission, or successful normal sending after invalidation; cancel and restore the toolbar configuration,
//    If the submission is successful, the submitted model, mode, and plan will be retained and returned to the draft values;
// 2) The original message position displays "Editing below". Clicking only focuses on the composer and does not scroll; Esc does not cancel the editing state;
// 3) The editing capabilities are exactly the same as those of ordinary composer: new attachments and toolbar configurations are submitted with editUserQuery;
// 4) The target failure is only based on the projection canEdit: the normal sendText is sent after the queue continues running;
// 5) Switch tasks to maintain the editing state, and refresh only restores the original draft; confirm any changes before switching the editing target.
import { TID_V4_EDIT, testId } from "@pixcode/shared/test-ids";
import {
  DEFAULT_WORKSPACE,
  clearAppData,
  clickTestIdByDom,
  waitForWorkspaceApp,
} from "#e2e/helpers/desktop-app";
import { releaseControlledReplay } from "#e2e/helpers/controlled-replay";
import {
  countUpstreamRequestsContaining,
  getUpstreamRequestEvidence,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import {
  ensureUpstreamModelForE2E,
  selectUpstreamModelById,
  UPSTREAM_PROVIDER_ID,
  UPSTREAM_SECONDARY_MODEL,
} from "#e2e/helpers/upstream-provider";
import {
  clickV4ComposerEditCancel,
  clickV4UserRowEditHint,
  confirmV4ComposerEditSwitch,
  getV4ComposerEditState,
  getV4QueueItemEditLock,
  waitForV4QueueItemEditLock,
  getV4UserRowEditHint,
  hasV4ComposerEditSwitchDialog,
  openLatestV4UserQueryEditInComposer,
  openV4QueueItemEditInComposer,
  waitForV4ComposerEditClosed,
  waitForV4ComposerEditState,
} from "#e2e/helpers/v4-composer-edit";
import {
  clickV4Send,
  clickV4Stop,
  getV4ComposerAttachments,
  getV4ComposerText,
  getV4ConfigProjection,
  getV4ModelConfig,
  getV4PaneSnapshot,
  getV4QueueItems,
  getV4TimelineScrollState,
  isV4ComposerFocused,
  pasteV4ComposerFileAttachment,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  setV4ComposerText,
  startNewV4Draft,
  switchV4Mode,
  waitForV4ComposerText,
  waitForV4Pane,
  waitForV4QueueCount,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const DRAFT_TEXT = "E2E_CEM_DRAFT original draft retained";
const DRAFT_FILE = "e2e-cem-draft.txt";
const ADDED_FILE = "e2e-cem-added.txt";
const ADDED_FILE_CONTENT = "E2E_CEM_ADDED_ATTACHMENT_CONTENT";

describe("D21–D28 composer editing state: edit latest user query", () => {
  afterEach(async () => {
    const pane = await getV4PaneSnapshot();
    if (!pane.canStop) return;
    // When a controlled stream survives across cases, it will run in parallel with the next case; it actively stops and waits for closure.
    await clickV4Stop();
    await waitForV4Pane(
      (next) => !next.canStop,
      "composer edit-mode case cleanup stop did not complete",
      30000,
    );
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("D21/D26: Edit when there is a draft → Placeholder and status bar → Esc does not cancel, click the placeholder and only focus → Cancel to restore the original draft", async () => {
    await prepareV4ConversationE2E();
    await startNewV4Draft();
    await sendV4Prompt("E2E_CEM_ORIGINAL D21 original question");
    await waitForV4TimelineContaining("CEM_ORIGINAL_REPLY", 45000);
    await waitForV4Pane((s) => !s.canStop, "D21 first turn did not finish", 45000);

    await writeDraftWithAttachment();
    const rowId = await openLatestV4UserQueryEditInComposer();
    const editing = await getV4ComposerEditState();
    expect(editing).toMatchObject({ kind: "userQuery", state: "editing", hasCancel: true });
    expect(editing?.text.length).toBeGreaterThan(0);
    await waitForV4ComposerText(
      "E2E_CEM_ORIGINAL D21 original question",
      "Edit mode did not load the original message body",
    );
    expect(await getV4ComposerAttachments()).toHaveLength(0);

    // Display the placeholder in the original position and hide the editing entrance.
    await browser.waitUntil(async () => (await getV4UserRowEditHint(rowId)).hint, {
      timeout: 15000,
      timeoutMsg: 'The "Editing below" placeholder did not appear at the original message',
    });
    const hint = await getV4UserRowEditHint(rowId);
    expect(hint.hintText.length).toBeGreaterThan(0);
    expect(hint.editAction).toBe(false);

    // D26: Esc does not cancel the editing state.
    await browser.keys(["Escape"]);
    expect(await getV4ComposerEditState()).toMatchObject({ kind: "userQuery", state: "editing" });

    // D26: Clicking on the placeholder only focuses on the composer and does not scroll the timeline.
    await browser.execute(() => (document.activeElement as HTMLElement | null)?.blur());
    const scrollBefore = await getV4TimelineScrollState();
    await clickV4UserRowEditHint(rowId);
    await browser.waitUntil(() => isV4ComposerFocused(), {
      timeout: 5000,
      timeoutMsg: "Composer did not gain focus after clicking the placeholder",
    });
    expect((await getV4TimelineScrollState()).scrollTop).toBe(scrollBefore.scrollTop);

    await setV4ComposerText("E2E_CEM_ORIGINAL changed but cancelled");
    const editRequestsBefore = await countUpstreamRequestsContaining("changed but cancelled");
    await clickV4ComposerEditCancel();
    await waitForV4ComposerEditClosed("Did not exit edit mode after cancellation");
    await assertDraftRestored();
    expect((await getV4UserRowEditHint(rowId)).hint).toBe(false);
    expect(await countUpstreamRequestsContaining("changed but cancelled")).toBe(editRequestsBefore);
  });

  it("D27/D28/C07: Load the original configuration in the editing state → Send after adding the attachment → Request to carry the new attachment and the editing state model → Restore the original draft, retain the model and mode after exiting → Use the next item", async () => {
    await prepareV4ConversationE2E();
    await ensureUpstreamModelForE2E(UPSTREAM_SECONDARY_MODEL);
    await startNewV4Draft();
    await sendV4Prompt("E2E_CEM_ORIGINAL D27 original question");
    await waitForV4TimelineContaining("CEM_ORIGINAL_REPLY", 45000);
    await waitForV4Pane((s) => !s.canStop, "D27 first turn did not finish", 45000);

    // The original message is submitted in model A, the original mode, and Plan is closed; then the draft toolbar switches to model B, another mode, and Plan is turned on.
    const submittedConfig = await getV4ModelConfig();
    const submittedMode = await getV4ConfigProjection();
    expect(submittedConfig.model).not.toBe(UPSTREAM_SECONDARY_MODEL);
    expect(submittedMode.planEnabled).toBe(false);
    await writeDraftWithAttachment();
    await selectUpstreamModelById(UPSTREAM_SECONDARY_MODEL, {
      includePlainModelFallback: false,
      providerId: UPSTREAM_PROVIDER_ID,
    });
    const draftMode = submittedMode.mode === "guarded" ? "build" : "guarded";
    await switchV4Mode(draftMode);
    await switchV4Mode("plan");
    const configBefore = await getV4ModelConfig();
    const draftModeBefore = await getV4ConfigProjection();
    expect(configBefore.model).toBe(UPSTREAM_SECONDARY_MODEL);
    expect(draftModeBefore).toMatchObject({ mode: draftMode, planEnabled: true });

    await openLatestV4UserQueryEditInComposer();
    // D28: The editing state loads the configuration when the message is submitted (model A), which is the same rule as the queued message editing.
    await browser.waitUntil(
      async () => (await getV4ModelConfig()).model === submittedConfig.model,
      {
        timeout: 15000,
        timeoutMsg: "Edit mode did not load the model used when the original message was submitted",
      },
    );
    // mode and Plan also load the original commit value, and do not use the guarded/build and Plan of the draft.
    expect(await getV4ConfigProjection()).toMatchObject({
      mode: submittedMode.mode,
      planEnabled: false,
    });
    await setV4ComposerText("E2E_CEM_EDITED edited question");
    // D27: Adding new attachments in editing mode goes through the same upload transaction as normal composer.
    await pasteV4ComposerFileAttachment(ADDED_FILE, {
      base64: Buffer.from(ADDED_FILE_CONTENT).toString("base64"),
      mimeType: "text/plain",
    });
    await browser.waitUntil(
      async () => {
        const attachments = await getV4ComposerAttachments();
        return attachments.length === 1 && attachments[0]?.uploadStatus === "ready";
      },
      { timeout: 30000, timeoutMsg: "New attachment in edit mode did not finish uploading" },
    );
    // D28: Submit model A that remains loaded in the editing state; the draft is model B, and re-running with A means that the submitted configuration is the editing state.
    expect((await getV4ModelConfig()).model).toBe(submittedConfig.model);

    await clickV4Send();
    await waitForUpstreamRequest(
      { includes: ["E2E_CEM_EDITED", ADDED_FILE_CONTENT] },
      "Rerun request submitted from edit mode did not carry the new attachment",
      45000,
    );
    const [rerun] = await getUpstreamRequestEvidence({ includes: ["E2E_CEM_EDITED"] });
    expect(rerun?.requestJson).toMatchObject({ model: submittedConfig.model });

    await waitForV4TimelineContaining("CEM_EDITED_REPLY", 45000);
    const snapshot = await waitForV4Pane(
      (s) => !s.canStop && s.timelineText.includes("CEM_EDITED_REPLY"),
      "Edit rerun did not complete",
      45000,
    );
    expect(snapshot.timelineText).not.toContain("D27 original question");

    // C07/D28: After successful submission, exit the editing mode and restore the original draft text and attachments; the toolbar retains the submitted model A and the original mode.
    // Plan returns to draft values ​​(on). All three are different from drafts and can distinguish between "preservation" and "recovery".
    await waitForV4ComposerEditClosed(
      "Did not exit edit mode after editUserQuery succeeded",
      30000,
    );
    await assertDraftRestored();
    expect(await getV4ModelConfig()).toMatchObject({
      provider: submittedConfig.provider,
      model: submittedConfig.model,
    });
    expect(submittedConfig.model).not.toBe(configBefore.model);
    expect(await getV4ConfigProjection()).toMatchObject({
      mode: submittedMode.mode,
      planEnabled: true,
    });

    // The next message follows the retained model and does not slip back to Model B in the draft.
    await setV4ComposerText("E2E_CEM_NEXT next message after editing");
    await clickV4Send();
    await waitForUpstreamRequest(
      { includes: ["E2E_CEM_NEXT"] },
      "Next message after the edit submission was not sent",
      45000,
    );
    const [next] = await getUpstreamRequestEvidence({ includes: ["E2E_CEM_NEXT"] });
    expect(next?.requestJson).toMatchObject({ model: submittedConfig.model });
    await waitForV4TimelineContaining("CEM_NEXT_REPLY", 45000);
  });

  it("D23: The queue during editing is continued so that the original message is no longer the last one → the invalid state is sent as a normal new message", async () => {
    await prepareV4ConversationE2E();
    await startNewV4Draft();
    await sendV4Prompt("E2E_CEM_SLOW_D22 slow response");
    await waitForV4TimelineContaining("CEM_D22_STREAMING", 45000);
    await waitForV4Pane((s) => s.canStop, "D23 first turn did not enter running", 45000);
    await sendV4Prompt("E2E_CEM_QUEUED_D22 queued question");
    await waitForV4QueueCount(1, 30000);

    await setV4ComposerText(DRAFT_TEXT);
    const rowId = await openLatestV4UserQueryEditInComposer();
    await waitForV4ComposerText(
      "E2E_CEM_SLOW_D22 slow response",
      "Edit mode did not load the original message while running",
    );

    // After the current round ends, the queue continues running and new real-user input is generated. The original row canEdit=false.
    await releaseControlledReplay("cem-slow-d22");
    await waitForV4TimelineContaining("CEM_D22_QUEUED_REPLY", 45000);
    const invalid = await waitForV4ComposerEditState(
      (state) =>
        state?.kind === "userQuery" &&
        state.targetId === rowId &&
        state.state === "invalid" &&
        state.invalidReason === "notLatest",
      "After the original message was no longer the last one, edit mode did not become stale",
      30000,
    );
    expect(invalid?.hasCancel).toBe(true);

    // Ordinary sendText is used for invalid stateful sending: both the original message and the new message are retained.
    await setV4ComposerText("E2E_CEM_AS_NEW send as a new message");
    await clickV4Send();
    await waitForV4TimelineContaining("CEM_AS_NEW_REPLY", 45000);
    const snapshot = await waitForV4Pane(
      (s) => !s.canStop && s.timelineText.includes("CEM_AS_NEW_REPLY"),
      "New message sent from the stale state did not complete",
      45000,
    );
    expect(snapshot.timelineText).toContain("E2E_CEM_SLOW_D22 slow response");
    expect(snapshot.timelineText).toContain("E2E_CEM_QUEUED_D22 queued question");
    expect(snapshot.timelineText).toContain("E2E_CEM_AS_NEW send as a new message");
    await waitForV4ComposerEditClosed(
      "Did not exit edit mode after a successful normal send from the stale state",
      30000,
    );
    await waitForV4ComposerText(
      DRAFT_TEXT,
      "Original draft was not restored after a successful normal send from the stale state",
      15000,
    );
  });

  it("D25: Switch editing target: switch directly without changes (release the old lock first), confirm changes first; what is temporarily saved is always the original draft", async () => {
    await prepareV4ConversationE2E();
    await startNewV4Draft();
    await sendV4Prompt("E2E_CEM_SLOW_D24 slow response");
    await waitForV4TimelineContaining("CEM_D24_STREAMING", 45000);
    await waitForV4Pane((s) => s.canStop, "D25 first turn did not enter running", 45000);
    await sendV4Prompt("E2E_CEM_QUEUED_D24 queued question");
    await waitForV4QueueCount(1, 30000);
    const [queued] = await getV4QueueItems();
    if (!queued) throw new Error("D25 queue item does not exist");

    await setV4ComposerText(DRAFT_TEXT);
    const rowId = await openLatestV4UserQueryEditInComposer();

    // Unchanged: Switch directly to the queued message without popping up the confirmation message.
    await openV4QueueItemEditInComposer(queued.queueItemId);
    expect(await hasV4ComposerEditSwitchDialog()).toBe(false);
    await waitForV4ComposerText(
      "E2E_CEM_QUEUED_D24 queued question",
      "Queued message was not loaded after switching",
    );
    // Edit state is entered after lock ACK; editLock is subsequently reached via projection.
    await waitForV4QueueItemEditLock(
      queued.queueItemId,
      (state) => state.locked && state.owner === "self",
      "Queued message did not show the local edit lock after switching",
    );

    // Changed: Switch back to latest query to confirm first, and then release the lock on queued messages.
    await setV4ComposerText("E2E_CEM_QUEUED_D24 changes not saved");
    await clickTestIdByDom(testId(TID_V4_EDIT, rowId), {
      timeout: 15000,
      timeoutMsg: "Latest-query edit entry is not clickable",
    });
    await browser.waitUntil(() => hasV4ComposerEditSwitchDialog(), {
      timeout: 15000,
      timeoutMsg: "No confirmation appeared when switching the edit target with unsaved changes",
    });
    expect(await getV4ComposerEditState()).toMatchObject({
      kind: "queueItem",
      targetId: queued.queueItemId,
    });
    await confirmV4ComposerEditSwitch();
    await waitForV4ComposerEditState(
      (state) => state?.kind === "userQuery" && state.targetId === rowId,
      "Did not switch to latest-query edit mode after confirmation",
    );
    await waitForV4ComposerText(
      "E2E_CEM_SLOW_D24 slow response",
      "Latest query was not loaded after switching",
    );
    await browser.waitUntil(
      async () => !(await getV4QueueItemEditLock(queued.queueItemId)).locked,
      {
        timeout: 30000,
        timeoutMsg: "The queued-message lock was not released after switching targets",
      },
    );
    expect((await getV4QueueItems())[0]?.text).toContain("queued question");

    await clickV4ComposerEditCancel();
    await waitForV4ComposerEditClosed("Did not exit edit mode after cancellation");
    await waitForV4ComposerText(
      DRAFT_TEXT,
      "Original draft from before edit mode was not restored after multiple target switches",
      15000,
    );
  });

  it("D24: Switch back to the editing state after switching tasks; discard the editing state after refreshing and only restore the original draft.", async () => {
    await prepareV4ConversationE2E();
    await startNewV4Draft();
    await sendV4Prompt("E2E_CEM_ORIGINAL D24 original question");
    await waitForV4TimelineContaining("CEM_ORIGINAL_REPLY", 45000);
    const settled = await waitForV4Pane(
      (s) => !s.canStop && s.sessionId !== null && s.sessionId !== "draft",
      "D24 first turn did not finish",
      45000,
    );
    const sessionId = settled.sessionId!;

    await setV4ComposerText(DRAFT_TEXT);
    const rowId = await openLatestV4UserQueryEditInComposer();
    await setV4ComposerText("E2E_CEM_ORIGINAL D24 content being edited");

    await startNewV4Draft();
    expect(await getV4ComposerEditState()).toBeNull();
    await selectV4TaskById(sessionId);
    await waitForV4ComposerEditState(
      (state) =>
        state?.kind === "userQuery" && state.targetId === rowId && state.state === "editing",
      "Edit mode was not preserved after switching back to the task",
    );
    await waitForV4ComposerText(
      "E2E_CEM_ORIGINAL D24 content being edited",
      "Edited content was lost after switching back to the task",
    );

    await browser.execute(() => window.location.reload());
    await waitForWorkspaceApp(DEFAULT_WORKSPACE, 30000);
    await selectV4TaskById(sessionId);
    await waitForV4Pane(
      (s) => s.sessionId === sessionId,
      "Session was not restored after reload",
      30000,
    );
    await browser.waitUntil(async () => (await getV4ComposerText()) !== null, {
      timeout: 15000,
      timeoutMsg: "Composer was not mounted after reload",
    });
    // The editing content does not write a persistent draft: after refreshing, only the original draft before entering the editing state remains.
    await waitForV4ComposerText(
      DRAFT_TEXT,
      "Original draft from before edit mode was not restored after reload",
      15000,
    );
    expect(await getV4ComposerEditState()).toBeNull();
    expect((await getV4UserRowEditHint(rowId)).hint).toBe(false);
  });
});

async function writeDraftWithAttachment() {
  await setV4ComposerText(DRAFT_TEXT);
  await pasteV4ComposerFileAttachment(DRAFT_FILE, {
    base64: Buffer.from("E2E_CEM_DRAFT_ATTACHMENT").toString("base64"),
    mimeType: "text/plain",
  });
  await browser.waitUntil(
    async () => {
      const attachments = await getV4ComposerAttachments();
      return attachments.length === 1 && attachments[0]?.uploadStatus === "ready";
    },
    { timeout: 30000, timeoutMsg: "Original draft attachment did not finish uploading" },
  );
}

async function assertDraftRestored() {
  await waitForV4ComposerText(
    DRAFT_TEXT,
    "Original draft body was not restored after exiting edit mode",
    15000,
  );
  const attachments = await getV4ComposerAttachments();
  expect(attachments).toHaveLength(1);
  expect(attachments[0]?.text).toContain(DRAFT_FILE);
  expect(attachments[0]?.uploadStatus).toBe("ready");
}
