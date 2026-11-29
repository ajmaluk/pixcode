import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import {
  disconnectRemoteSource,
  reconnectRemoteProject,
} from "#e2e/helpers/remote-project-actions";
import { Buffer } from "node:buffer";
import { selectUpstreamModel } from "#e2e/helpers/upstream-provider";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseRemoteWorkspaceIdentity } from "@pixcode/shared";
import { TID_TASK_ARCHIVE, TID_TASK_ITEM, testId } from "@pixcode/shared/test-ids";
import { clearAppData, clickTestIdByDom } from "#e2e/helpers/desktop-app";
import {
  connectSSHWorkspaceAndSendFirstTurn,
  prepareSSHLifecycle,
  type SSHLifecycleProvider,
} from "#e2e/helpers/ssh-remote-lifecycle";
import { readRemoteTabSnapshot, runSSHCommand } from "#e2e/helpers/ssh-remote-p0";
import {
  selectV4TaskById,
  waitForV4ConversationState,
  sendV4PromptAndWaitAccepted,
  waitForV4AssistantMessageContaining,
} from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "E2E_R3_TASK_ACTIONS";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-task-actions",
);

async function readTaskOrder(): Promise<string[]> {
  return browser.execute(
    (prefix) =>
      Array.from(document.querySelectorAll<HTMLElement>(`[data-testid^="${prefix}-"]`))
        .filter((node) => node.getClientRects().length)
        .map((node) => (node.dataset.testid ?? "").slice(prefix.length + 1)),
    TID_TASK_ITEM,
  );
}

async function clickTaskAction(taskId: string, ariaLabel: string): Promise<boolean> {
  const item = $(`[data-testid="${testId(TID_TASK_ITEM, taskId)}"]`);
  await item.waitForExist({ timeout: 30_000 });
  await item.moveTo();
  return browser.waitUntil(
    () =>
      browser.execute(
        (itemTestId, label) => {
          const node = Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).find(
            (candidate) => candidate.dataset.testid === itemTestId,
          );
          const li = node?.closest("li") ?? node;
          const button = Array.from(li?.querySelectorAll<HTMLButtonElement>("button") ?? []).find(
            (b) => b.getAttribute("aria-label") === label && !b.disabled,
          );
          if (!button) return false;
          button.click();
          return true;
        },
        testId(TID_TASK_ITEM, taskId),
        ariaLabel,
      ),
    {
      timeout: 15_000,
      interval: 200,
      timeoutMsg: `${CASE_MARKER}: task ${taskId} has no enabled '${ariaLabel}'`,
    },
  );
}

describe(`${CASE_MARKER}: pin/archive writes for multi-Source tasks hit the original Source, fail closed while offline, and persist across reconnects`, () => {
  let provider: SSHLifecycleProvider | null = null;
  const facts: Record<string, unknown> = {};

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "task-actions.json"), JSON.stringify(facts, null, 2));
    await provider?.tunnel.close().catch(() => undefined);
    provider = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("R3A-UI-02 Remote task top/archive: list is updated instantly, maintained after reconnection (written in the original Source), local tasks are not affected; task rows are inoperable when offline (fail-closed)", async function () {
    this.timeout(30 * 60_000);
    const prepared = await prepareSSHLifecycle(CASE_MARKER, { tunnelUsername: "tunnel" });
    provider = prepared.provider;
    const [workspaceA] = prepared.config.workspacePaths;
    // The local comparison task must actually exist, otherwise "the local machine is not affected" is just an unverified statement.
    await selectUpstreamModel();
    // The local comparison of pinned/archived unexpectedly considers the gear; the current default playback model does not have the high option, and the old model menu front cannot be used.
    const localMarker = `${CASE_MARKER}_LOCAL_CONTROL`;
    await sendV4PromptAndWaitAccepted(
      `${localMarker} please reply`,
      localMarker,
      `${CASE_MARKER}: Local control task was not accepted`,
    );
    await waitForV4AssistantMessageContaining("R3_TASK_ACTIONS_REPLY", 90_000);
    const localControl = await waitForV4ConversationState(
      (state) => Boolean(state.taskId && state.taskId !== "draft") && state.state === "idle",
      `${CASE_MARKER}: Local control task did not complete`,
      60_000,
    );
    const taskA = await connectSSHWorkspaceAndSendFirstTurn({
      caseMarker: CASE_MARKER,
      config: prepared.config,
      label: "A",
      provider,
      workspacePath: workspaceA,
    });
    // The second remote task (same project).
    await startDraftFromProject(workspaceA, { workspaceIdentity: taskA.identity });
    await sendV4PromptAndWaitAccepted(
      `${CASE_MARKER}_SECOND please reply`,
      `${CASE_MARKER}_SECOND`,
      `${CASE_MARKER}: Second task was not accepted`,
    );
    const second = await waitForV4ConversationState(
      (s) => Boolean(s.taskId && s.taskId !== "draft" && s.taskId !== taskA.taskId),
      `${CASE_MARKER}: Second task was not created`,
      60_000,
    );
    await waitForV4AssistantMessageContaining("R3_TASK_ACTIONS_REPLY", 90_000);
    await waitForV4ConversationState(
      (s) => s.taskId === second.taskId && s.state === "idle",
      `${CASE_MARKER}: Second task did not complete`,
      90_000,
    );
    const taskB = second.taskId!;
    const orderBefore = await readTaskOrder();
    facts.orderBefore = orderBefore;
    expect(orderBefore).toEqual(expect.arrayContaining([taskA.taskId, taskB]));

    // Pin task A (created earlier, ranked after B by default) → ranked before B.
    // Task action aria-labels are zh-CN locale copy; this suite runs with the zh-CN UI.
    expect(await clickTaskAction(taskA.taskId, "置顶任务")).toBe(true);
    await browser.waitUntil(
      async () => {
        const order = await readTaskOrder();
        const indexA = order.indexOf(taskA.taskId);
        const indexB = order.indexOf(taskB);
        // A disappearing task returns -1 and cannot be misjudged as being moved to the front of the list.
        return indexA >= 0 && indexB >= 0 && indexA < indexB;
      },
      { timeout: 15_000, timeoutMsg: `${CASE_MARKER}: A was not placed before B after pinning` },
    );
    facts.orderAfterPin = await readTaskOrder();
    const unpinVisible = await browser.execute(
      (itemTestId) => {
        const node = Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).find(
          (candidate) => candidate.dataset.testid === itemTestId,
        );
        return Boolean(
          Array.from(node?.closest("li")?.querySelectorAll("button") ?? []).find(
            (b) => b.getAttribute("aria-label") === "取消置顶任务",
          ),
        );
      },
      testId(TID_TASK_ITEM, taskA.taskId),
    );
    facts.unpinAvailable = unpinVisible;
    expect(unpinVisible).toBe(true);

    // Archiving task B: The archiving button requires a second confirmation (click the same button again).
    await clickTaskAction(taskB, "归档任务");
    await clickTestIdByDom(testId(TID_TASK_ARCHIVE, taskB), {
      timeout: 10_000,
      timeoutMsg: `${CASE_MARKER}: Archive confirmation button did not appear`,
    }).catch(() => undefined);
    await browser.waitUntil(async () => !(await readTaskOrder()).includes(taskB), {
      timeout: 20_000,
      timeoutMsg: `${CASE_MARKER}: B was still in the list after archiving`,
    });
    facts.orderAfterArchive = await readTaskOrder();

    // pin/archive belongs to the tasks-index of Source. You cannot read the CLI db and use empty results or SQL errors as evidence.
    const idsBase64 = Buffer.from(JSON.stringify([taskA.taskId, taskB])).toString("base64");
    let remoteRows: Array<{
      task_id: string;
      workspace_path: string;
      pinned: number;
      archived: number;
    }> = [];
    await browser.waitUntil(
      async () => {
        const result = await runSSHCommand(
          prepared.config,
          `python3 - <<'PY'
import base64,json,os,sqlite3
ids=json.loads(base64.b64decode("${idsBase64}"))
path=os.path.expanduser("~/.pixcode/v2/tasks-index.sqlite")
with sqlite3.connect("file:"+path+"?mode=ro",uri=True) as connection:
    connection.row_factory=sqlite3.Row
    rows=connection.execute("SELECT task_id,workspace_path,pinned,archived FROM tasks WHERE task_id IN (?,?)",ids).fetchall()
    print(json.dumps([dict(row) for row in rows]))
PY`,
        );
        if (result.code !== 0)
          throw new Error(`${CASE_MARKER}: Failed to read the Source task index: ${result.stderr}`);
        remoteRows = JSON.parse(result.stdout);
        return (
          remoteRows.length === 2 &&
          remoteRows.some(
            (row) =>
              row.task_id === taskA.taskId &&
              row.workspace_path === workspaceA &&
              row.pinned === 1 &&
              row.archived === 0,
          ) &&
          remoteRows.some(
            (row) =>
              row.task_id === taskB && row.workspace_path === workspaceA && row.archived === 1,
          )
        );
      },
      {
        timeout: 15_000,
        interval: 500,
        timeoutMsg: `${CASE_MARKER}: Source task index did not persist pin and archive`,
      },
    );
    facts.remoteDbRows = remoteRows;

    // Offline fail-closed: The task row is invisible/inoperable after disconnecting the Source.
    const sourceId = parseRemoteWorkspaceIdentity(taskA.identity)?.sourceServerId ?? "";

    await disconnectRemoteSource(sourceId!, CASE_MARKER, { workspaceIdentities: [taskA.identity] });

    await browser.pause(2_000);
    const offlineRows = await readTaskOrder();
    const offlineActionable = await browser.execute(
      (itemTestId) => {
        const node = Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).find(
          (candidate) => candidate.dataset.testid === itemTestId,
        );
        if (!node) return "row-hidden";
        const buttons = Array.from(
          node.closest("li")?.querySelectorAll<HTMLButtonElement>("button") ?? [],
        );
        return buttons.some(
          (b) => !b.disabled && /置顶|归档/u.test(b.getAttribute("aria-label") ?? ""),
        )
          ? "enabled"
          : "disabled";
      },
      testId(TID_TASK_ITEM, taskA.taskId),
    );
    facts.offline = { rows: offlineRows, taskAActions: offlineActionable };
    expect(offlineActionable).not.toBe("enabled");

    // Reconnect → Pin/Archive status remains (from original Source).
    await reconnectRemoteProject(taskA.identity, CASE_MARKER);
    await browser.waitUntil(
      async () =>
        Boolean((await readRemoteTabSnapshot(taskA.identity).catch(() => null))?.remoteSessionId),
      { timeout: 120_000, interval: 1000, timeoutMsg: `${CASE_MARKER}: Reconnect did not recover` },
    );
    await browser.waitUntil(async () => (await readTaskOrder()).includes(taskA.taskId), {
      timeout: 60_000,
      timeoutMsg: `${CASE_MARKER}: Task list was not restored after reconnect`,
    });
    const orderAfterReconnect = await readTaskOrder();
    const pinnedAfterReconnect = await browser.execute(
      (itemTestId) => {
        const node = Array.from(document.querySelectorAll<HTMLElement>("[data-testid]")).find(
          (candidate) => candidate.dataset.testid === itemTestId,
        );
        return Boolean(
          Array.from(node?.closest("li")?.querySelectorAll("button") ?? []).find(
            (b) => b.getAttribute("aria-label") === "取消置顶任务",
          ),
        );
      },
      testId(TID_TASK_ITEM, taskA.taskId),
    );
    facts.afterReconnect = {
      order: orderAfterReconnect,
      archivedStillHidden: !orderAfterReconnect.includes(taskB),
      pinnedKept: pinnedAfterReconnect,
    };
    expect(orderAfterReconnect.includes(taskB)).toBe(false);
    expect(pinnedAfterReconnect).toBe(true);
    // The renewal confirmation task is still available (the remoteSessionId has been replaced after reconnection, and the strict session matching of the helper does not apply, so direct renewal is performed instead).
    await selectV4TaskById(taskA.taskId);
    await sendV4PromptAndWaitAccepted(
      `${taskA.followPrompt}: reply with only ${taskA.followReply}`,
      taskA.followPrompt,
      `${CASE_MARKER}: Follow-up after reconnect was not accepted`,
    );
    await waitForV4AssistantMessageContaining(taskA.followReply, 90_000);
    await selectV4TaskById(localControl.taskId!, 30_000);
    const localRow = $(`[data-testid="${testId(TID_TASK_ITEM, localControl.taskId!)}"]`);
    await localRow.waitForDisplayed({ timeout: 15_000 });
    await localRow.moveTo();
    await browser.waitUntil(
      () =>
        browser.execute(
          (rowId) => {
            const row = document.querySelector<HTMLElement>(`[data-testid="${rowId}"]`);
            return Array.from(
              row?.closest("li")?.querySelectorAll<HTMLButtonElement>("button") ?? [],
            ).some(
              (button) => button.getAttribute("aria-label") === "置顶任务" && !button.disabled,
            );
          },
          testId(TID_TASK_ITEM, localControl.taskId!),
        ),
      {
        timeout: 15_000,
        timeoutMsg: `${CASE_MARKER}: Local control task was incorrectly pinned or hidden`,
      },
    );
    expect((await readRemoteTabSnapshot()).activeWorkspaceIdentity).toBeNull();
    facts.localControlUnaffected = { taskId: localControl.taskId, visible: true, unpinned: true };
  });
});
