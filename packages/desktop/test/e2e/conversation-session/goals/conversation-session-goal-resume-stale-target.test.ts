import { DatabaseSync } from "node:sqlite";
import { homedir } from "node:os";
import { join } from "node:path";
import { ServiceChannels } from "@pixcode/shared";
import type { ProjectTree } from "@pixcode/services";
import { clearAppData } from "#e2e/helpers/desktop-app";
import {
  callHandoffHost,
  installHandoffRpcProbe,
  restoreHandoffProbes,
} from "#e2e/helpers/remote-project-handoff-probe";
import {
  E2E_REPLY_TOKEN,
  clickV4Stop,
  getV4PaneSnapshot,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  startNewV4Draft,
  waitForV4AssistantMessageContaining,
  waitForV4ConversationState,
  waitForV4UserMessageContaining,
} from "#e2e/helpers/v4-conversation";
import {
  clickFirstQueueSendNow,
  waitForQueueContaining,
} from "#e2e/helpers/conversation-session-queue";
import {
  countUpstreamRequestsContainingAll,
  waitForUpstreamRequestContaining,
} from "#e2e/helpers/conversation-session-network";

const OBJECTIVE = "E2E_GOAL_RESUME_STALE_OBJECTIVE";
const QUEUED = "E2E_GOAL_RESUME_STALE_SEND_NOW";
const VERIFIER = "Verify whether the active session goal";

describe("Session area Goal recovery stale target recurrence", () => {
  afterEach(async () => {
    if ((await getV4PaneSnapshot()).canStop) await clickV4Stop();
    await restoreHandoffProbes();
  });
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("After paused target is restored, the queue item points are sent immediately and cannot be stuck by stale active task meta.", async function () {
    this.timeout(180000);
    await prepareV4ConversationE2E();
    await sendV4Prompt(`/goal ${OBJECTIVE}: Reply with exactly "${E2E_REPLY_TOKEN}".`);
    await waitForUpstreamRequestContaining(OBJECTIVE);
    const active = await waitForV4ConversationState(
      (snapshot) =>
        Boolean(snapshot.taskId) &&
        snapshot.state === "streaming" &&
        snapshot.targetStatus === "active",
      "Real goal did not enter active streaming",
      45000,
    );
    const taskId = active.taskId!;
    // The old use case writes to the retired renderer queue and V4 never receives that input. Here the real Composer is enqueued.
    await sendV4Prompt(`${QUEUED}: Reply with exactly "${E2E_REPLY_TOKEN}" and no other text.`);
    await waitForQueueContaining(QUEUED);
    await clickV4Stop();
    await waitForV4ConversationState(
      (snapshot) =>
        snapshot.state === "idle" &&
        snapshot.targetStatus === "paused" &&
        snapshot.queueCount === 1,
      "Stop did not pause the goal and retain the queue",
      30000,
    );
    await startNewV4Draft();
    // The failure only pollutes the App's old list metadata; the Agent's target and queue retain the true Stop results.
    writeStaleTaskTarget(taskId);
    await installHandoffRpcProbe();
    const stale = (
      await callHandoffHost<ProjectTree>(ServiceChannels.Project, "readTree")
    ).tasks.find((task) => task.taskId === taskId);
    expect(stale?.target?.status).toBe("active");
    await selectV4TaskById(taskId);
    await waitForV4ConversationState(
      (snapshot) =>
        snapshot.taskId === taskId &&
        snapshot.targetStatus === "paused" &&
        snapshot.queueCount === 1 &&
        snapshot.state === "idle",
      "Resume did not use the backend paused target and queue",
      30000,
    );
    await waitForQueueContaining(QUEUED);
    const verifierBefore = await countUpstreamRequestsContainingAll([OBJECTIVE, VERIFIER]);
    const item = await clickFirstQueueSendNow();
    expect(item.content).toContain(QUEUED);
    await waitForUpstreamRequestContaining(QUEUED, 30000);
    await waitForV4UserMessageContaining(QUEUED);
    await waitForV4AssistantMessageContaining(E2E_REPLY_TOKEN);
    await waitForV4ConversationState(
      (snapshot) =>
        snapshot.taskId === taskId && snapshot.queueCount === 0 && snapshot.state === "idle",
      "Immediate send did not complete or left a queue behind",
      30000,
    );
    expect(await countUpstreamRequestsContainingAll([OBJECTIVE, VERIFIER])).toBe(verifierBefore);
    expect(await countUpstreamRequestsContainingAll([QUEUED])).toBe(1);
  });
});

function writeStaleTaskTarget(taskId: string) {
  const db = new DatabaseSync(join(homedir(), ".pixcode", "v2", "tasks-index.sqlite"));
  try {
    const row = db.prepare("SELECT meta_json FROM tasks WHERE task_id = ?").get(taskId) as
      | { meta_json: string }
      | undefined;
    if (!row) throw new Error(`Missing the real tasks-index row: ${taskId}`);
    const meta = JSON.parse(row.meta_json);
    if (!meta.target)
      throw new Error("The real task meta does not carry the goal target after Stop");
    meta.target.status = "active";
    db.prepare("UPDATE tasks SET meta_json = ? WHERE task_id = ?").run(
      JSON.stringify(meta),
      taskId,
    );
  } finally {
    db.close();
  }
}
