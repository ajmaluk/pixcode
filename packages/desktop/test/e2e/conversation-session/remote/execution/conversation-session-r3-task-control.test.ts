import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  getUpstreamRequestRecordCount,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import {
  connectSSHWorkspaceAndSendFirstTurn,
  prepareSSHLifecycle,
  type SSHLifecycleProvider,
} from "#e2e/helpers/ssh-remote-lifecycle";
import { runSSHCommand } from "#e2e/helpers/ssh-remote-p0";
import {
  approveV4Permission,
  clickV4PausedQueueResume,
  clickV4QueueItemDelete,
  clickV4Stop,
  getLatestV4CommandAck,
  getV4ComposerText,
  getV4PaneSnapshot,
  getV4QueueAutoDrain,
  getV4QueueItems,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4Pane,
  waitForV4PausedQueueBanner,
  waitForV4PermissionDialogInComposerDock,
  waitForV4QueueCount,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";
import {
  openV4QueueItemEditInComposer,
  waitForV4ComposerEditClosed,
} from "#e2e/helpers/v4-composer-edit";

const CASE_MARKER = "E2E_R3_TASK_CONTROL";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-task-control",
);
const REMOTE_PERMISSION_DIR = "/home/dev/r3-workspace-a/.pixcode-e2e/r3-task-control";
const REMOTE_PERMISSION_FILE = `${REMOTE_PERMISSION_DIR}/permission-output.txt`;

describe(`${CASE_MARKER}: stop/queue and permission blocking within the remote running window`, () => {
  let provider: SSHLifecycleProvider | null = null;
  const facts: Record<string, unknown> = {};

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "task-control.json"), JSON.stringify(facts, null, 2));
    await provider?.tunnel.close().catch(() => undefined);
    provider = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("R3A-TASK-02/03 busy enqueuing, deleting/editing, stop retaining queue, resume FIFO consumption; permissions are blocked and executed remotely", async function () {
    this.timeout(30 * 60_000);
    const prepared = await prepareSSHLifecycle(CASE_MARKER, { apiType: "anthropic-messages" });
    provider = prepared.provider;
    const [workspaceA] = prepared.config.workspacePaths;
    await runSSHCommand(prepared.config, `rm -rf "${REMOTE_PERMISSION_DIR}"`);
    const taskA = await connectSSHWorkspaceAndSendFirstTurn({
      caseMarker: CASE_MARKER,
      config: prepared.config,
      label: "A",
      provider,
      workspacePath: workspaceA,
    });

    // 1. The running window is held by the fixture gate to Stop to avoid the natural end of the queuing/editing period.
    const slowStart = await getUpstreamRequestRecordCount();
    await sendV4Prompt(`${CASE_MARKER}_SLOW answer slowly`);
    await waitForV4TimelineContaining("R3_TASK_STREAMING", 60_000);
    await waitForV4Pane(
      (s) => s.canStop && s.sessionId === taskA.taskId,
      "Remote turn did not enter running",
      45_000,
    );
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: [`${CASE_MARKER}_SLOW`] },
      `${CASE_MARKER}: Slow-stream request did not reach replay`,
      30_000,
      { afterIndex: slowStart - 1 },
    );

    // 2. Busy input two consecutive words → enqueue FIFO; the source commandId is visible through ACK.
    await sendV4Prompt(`${CASE_MARKER}_Q1 first queued message`);
    await waitForV4QueueCount(1, 30_000);
    await sendV4Prompt(`${CASE_MARKER}_Q2 second queued message`);
    await waitForV4QueueCount(2, 30_000);
    let queue = await getV4QueueItems();
    expect(queue.map((item) => item.text.includes("_Q1"))).toEqual([true, false]);
    facts.queueAfterEnqueue = queue.map((item) => item.text.slice(0, 40));

    // 3. Delete Q1 → only Q2 remains in the authoritative projection; edit Q2 and freeze it in place, and replace it in place after modification → queueItemId remains unchanged.
    expect(await clickV4QueueItemDelete(queue[0]!.queueItemId)).toBe(true);
    await waitForV4QueueCount(1, 30_000);
    queue = await getV4QueueItems();
    expect(queue[0]!.text).toContain("_Q2");
    const q2Id = queue[0]!.queueItemId;
    // Edit queue item: freeze in place and enter the composer editing state, send editQueueItem and replace it in place (the ID remains unchanged).
    await openV4QueueItemEditInComposer(q2Id, 30_000);
    expect(await getV4QueueItems()).toHaveLength(1);
    await browser.waitUntil(async () => ((await getV4ComposerText()) ?? "").includes("_Q2"), {
      timeout: 15_000,
      timeoutMsg: `${CASE_MARKER}: Edit mode did not load the original queued text`,
    });
    await sendV4Prompt(`${CASE_MARKER}_Q3 edited and resent`);
    await waitForV4ComposerEditClosed(
      `${CASE_MARKER}: Did not exit edit mode after editQueueItem`,
      30_000,
    );
    await browser.waitUntil(
      async () => ((await getV4QueueItems())[0]?.text ?? "").includes("_Q3"),
      {
        timeout: 30_000,
        timeoutMsg: `${CASE_MARKER}: Queued item was not replaced in place with Q3`,
      },
    );
    queue = await getV4QueueItems();
    expect(queue).toHaveLength(1);
    expect(queue[0]!.queueItemId).toBe(q2Id);
    facts.queueAckEdit = await getLatestV4CommandAck("editQueueItem").catch(() => null);

    // 4. stop: The current flow is closed, the queue is retained as is, autoDrain=false, and a pause prompt is displayed; no loss or duplication.
    expect((await getV4PaneSnapshot()).canStop).toBe(true);
    await clickV4Stop();
    await waitForV4Pane((s) => !s.canStop, `${CASE_MARKER}: Did not complete after stop`, 30_000);
    await waitForV4PausedQueueBanner(30_000);
    expect(await getV4QueueAutoDrain()).toBe(false);
    queue = await getV4QueueItems();
    expect(queue).toHaveLength(1);
    expect(queue[0]!.text).toContain("_Q3");
    facts.stopAck = await getLatestV4CommandAck("stop").catch(() => null);

    // 5. Resume: According to the FIFO consumption queue head, it is a new turn, and the request actually reaches the remote end → playback; it returns to idle and the queue is empty.
    const resumeStart = await getUpstreamRequestRecordCount();
    await clickV4PausedQueueResume();
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: [`${CASE_MARKER}_Q3`] },
      `${CASE_MARKER}: Queue-head consumption request did not reach replay`,
      60_000,
      { afterIndex: resumeStart - 1 },
    );
    await waitForV4AssistantMessageContaining("R3_TASK_Q_REPLY", 60_000);
    await waitForV4QueueCount(0, 30_000);
    await waitForV4ConversationState(
      (s) => s.taskId === taskA.taskId && s.state === "idle" && s.queueCount === 0,
      `${CASE_MARKER}: Did not return to idle after the queue was consumed`,
      60_000,
    );

    // 6. TASK-03: The Write tool triggers remote permission blocking; after allowing the tool to actually execute on the remote end and output the final text.
    const permissionStart = await getUpstreamRequestRecordCount();
    await sendV4Prompt(`${CASE_MARKER}_PERMISSION write the file ${REMOTE_PERMISSION_FILE}`);
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: [`${CASE_MARKER}_PERMISSION`] },
      `${CASE_MARKER}: Permission-request turn did not reach replay`,
      60_000,
      { afterIndex: permissionStart - 1 },
    );
    const dock = await waitForV4PermissionDialogInComposerDock(60_000);
    expect(dock.inDock).toBe(true);
    const beforeApprove = await runSSHCommand(
      prepared.config,
      `test -f "${REMOTE_PERMISSION_FILE}" && echo exists || echo absent`,
    );
    expect(beforeApprove.stdout.trim()).toBe("absent");
    expect(await approveV4Permission()).toBe(true);
    await waitForV4TimelineContaining("R3_TASK_PERMISSION_DONE", 90_000);
    const afterApprove = await runSSHCommand(prepared.config, `cat "${REMOTE_PERMISSION_FILE}"`);
    expect(afterApprove.stdout).toContain("R3_TASK_PERMISSION_RESULT");
    facts.permissionFileOnRemote = afterApprove.stdout.trim();
    facts.permissionAck = await getLatestV4CommandAck("resolveInteraction").catch(() => null);
    await waitForV4ConversationState(
      (s) => s.taskId === taskA.taskId && s.state === "idle",
      `${CASE_MARKER}: Permission turn did not return to idle`,
      60_000,
    );
    const snapshot = await getV4PaneSnapshot();
    expect(snapshot.canStop).toBe(false);
  });
});
