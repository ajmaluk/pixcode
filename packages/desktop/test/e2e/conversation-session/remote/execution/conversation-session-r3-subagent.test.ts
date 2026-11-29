import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  TID_CHAT_ASSISTANT_HISTORY_TRIGGER,
  TID_TASK_ITEM,
  testId,
  TID_V4_SESSION_PANE,
  TID_V4_RETRY_SUBSCRIBE,
  TID_V4_SUBAGENT_OPEN_SIDE_PANE,
  TID_V4_STOP,
  TID_V4_COMPOSER_INPUT,
  TID_V4_COMPOSER_SEND,
} from "@pixcode/shared/test-ids";
import { clearAppData, switchToWorkspaceRendererWindow } from "#e2e/helpers/desktop-app";
import { reloadElectronSessionPreservingBrowserProfile } from "#e2e/helpers/e2e-electron-reload";
import {
  getUpstreamRequestRecordCount,
  getUpstreamRequestEvidence,
  waitForUpstreamRequest,
} from "#e2e/helpers/conversation-session-network";
import {
  connectSSHWorkspaceAndSendFirstTurn,
  listRemoteAgentProcesses,
  readRemoteCoreIdentity,
  terminateRemoteProcess,
  SSH_LIFECYCLE_MODEL_ID,
  type SSHLifecycleProvider,
} from "#e2e/helpers/ssh-remote-lifecycle";
import {
  seedCustomAnthropicMessagesProvider,
  refreshSeededOpenAIProvidersThroughSettings,
} from "#e2e/helpers/custom-openai-provider";
import {
  createSSHReplayTunnel,
  readHostProcesses,
  readRemoteTabSnapshot,
  waitForRemoteTab,
  readSSHRuntimeConfig,
  runSSHCommand,
} from "#e2e/helpers/ssh-remote-p0";
import {
  approveV4Permission,
  clickFirstV4Fork,
  waitForV4Fork,
  clickV4StopInPane,
  getV4ConfigProjection,
  getV4ConversationState,
  prepareV4ConversationE2E,
  scrollV4TimelineToTop,
  sendV4Prompt,
  selectV4TaskById,
  sendV4PromptAndWaitAccepted,
  switchV4Mode,
  waitForV4ConversationState,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const CASE_MARKER = "E2E_R3_SUBAGENT";
// Remote use case preset: Set PIXCODE_DYNAMIC_WORKFLOW_MODE=alwaysOn when the server starts; WDIO is also turned on for this file.
// The resident server does not inherit the client environment; this use case verifies session ownership, and Grayscale has another dedicated use case.
const artifactDir = resolve(process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/r3-subagent");
const REMOTE_RELEASE_DIR = "/home/dev/r3-workspace-a/.pixcode-e2e/r3-subagent";
const REMOTE_RELEASE_FILE = `${REMOTE_RELEASE_DIR}/release-child`;

async function selectFullAccessMode(): Promise<void> {
  // The sub-session Bash tool requires confirmation-free mode; the same entrance as subagent E2E: switch composer mode to yolo.
  await switchV4Mode("yolo");
  await browser.waitUntil(async () => (await getV4ConfigProjection()).mode === "yolo", {
    timeout: 30_000,
    timeoutMsg: `${CASE_MARKER}: Composer did not settle into Full access mode`,
  });
}

async function readPanes(): Promise<
  Array<{
    paneTestId: string | null;
    sessionId: string | null;
    canStop: boolean;
    runningSubagentIds: string[];
    projectionSeq: string;
    rowCount: number;
    subscriptionFailed: boolean;
  }>
> {
  return browser.execute(
    (paneTestId, stopTestId, retrySubscribeTestId) =>
      Array.from(document.querySelectorAll<HTMLElement>(`[data-testid^="${paneTestId}"]`)).map(
        (pane) => ({
          paneTestId: pane.getAttribute("data-testid"),
          sessionId: pane.getAttribute("data-session-id"),
          canStop: Boolean(pane.querySelector(`[data-testid="${stopTestId}"]`)),
          runningSubagentIds: (pane.dataset.runningSubagentIds ?? "").split(",").filter(Boolean),
          projectionSeq: pane.dataset.projectionSeq ?? "",
          rowCount: pane.querySelectorAll("[data-row-id]").length,
          subscriptionFailed: Boolean(
            pane.querySelector(`[data-testid="${retrySubscribeTestId}"]`),
          ),
        }),
      ),
    TID_V4_SESSION_PANE,
    TID_V4_STOP,
    TID_V4_RETRY_SUBSCRIBE,
  );
}

describe(`${CASE_MARKER}: project attribution for remote Agents, workflow actors, and side conversations`, () => {
  let provider: SSHLifecycleProvider | null = null;
  const facts: Record<string, unknown> = {};

  after(async () => {
    await mkdir(artifactDir, { recursive: true });
    await writeFile(resolve(artifactDir, "subagent.json"), JSON.stringify(facts, null, 2));
    await provider?.tunnel.close().catch(() => undefined);
    provider = null;
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("R3A-TASK-06 The child session has the same source as the parent task and is an independent session; the child session is opened from the Agent line; the parent/child status is closed after the parent task is stopped; the workflow actor can be read and the auxiliary dialogue can be continued.", async function () {
    this.timeout(30 * 60_000);
    expect(await browser.electron.execute(() => process.env.PIXCODE_DYNAMIC_WORKFLOW_MODE)).toBe(
      "alwaysOn",
    );
    const prepared = { config: readSSHRuntimeConfig(CASE_MARKER) };
    await prepareV4ConversationE2E({ skipProvider: true });
    expect(await readHostProcesses()).toHaveLength(1);
    const tunnel = await createSSHReplayTunnel(prepared.config, CASE_MARKER, {
      username: "tunnel",
    });
    provider = { id: "", name: "", tunnel };
    Object.assign(
      provider,
      await seedCustomAnthropicMessagesProvider({
        baseURL: `${tunnel.baseURL}/anthropic`,
        modelId: SSH_LIFECYCLE_MODEL_ID,
        providerId: `e2e-ssh-remote-lifecycle-${Date.now()}`,
        providerName: "SSH workflow lifecycle",
      }),
    );
    // The main/sub model is configured at the same refresh and before the first connection synchronization to ensure that the remote Agent has complete provider configuration when it starts.
    await seedCustomAnthropicMessagesProvider({
      baseURL: `${provider.tunnel.baseURL}/anthropic`,
      modelId: "GLM-5.3",
      providerId: "e2e-workflow-actors",
      providerName: "Workflow actors",
    });
    await refreshSeededOpenAIProvidersThroughSettings([provider.name, "Workflow actors"]);
    const [workspaceA] = prepared.config.workspacePaths;
    await runSSHCommand(
      prepared.config,
      `rm -rf "${REMOTE_RELEASE_DIR}"; mkdir -p "${REMOTE_RELEASE_DIR}"`,
    );
    const taskA = await connectSSHWorkspaceAndSendFirstTurn({
      caseMarker: CASE_MARKER,
      config: prepared.config,
      label: "A",
      provider,
      workspacePath: workspaceA,
    });
    await selectFullAccessMode();

    // The parent round first performs Bash cd to the subdirectory, and then triggers the Agent tool → remote subsession (the subsession executes Bash waiting for the remote release file).
    const start = await getUpstreamRequestRecordCount();
    await sendV4Prompt(`${CASE_MARKER}_PARENT start the subtask`);
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: [`${CASE_MARKER}_PARENT`] },
      `${CASE_MARKER}: Parent round did not reach replay`,
      90_000,
      { afterIndex: start - 1 },
    );
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: ["R3_PARENT_CD_DONE"] },
      `${CASE_MARKER}: Parent conversation did not complete cd`,
      90_000,
      { afterIndex: start - 1 },
    );
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: ["R3_SUBAGENT_CHILD_TASK"] },
      `${CASE_MARKER}: Child conversation did not issue a model request`,
      120_000,
      { afterIndex: start - 1 },
    );
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: ["Async agent launched successfully"] },
      `${CASE_MARKER}: Parent round did not receive the child Agent start confirmation`,
      120_000,
      { afterIndex: start - 1 },
    );
    await waitForV4TimelineContaining("R3_SUBAGENT_PARENT_LAUNCHED", 90_000);
    await waitForV4ConversationState(
      (s) => s.taskId === taskA.taskId && s.state === "idle",
      `${CASE_MARKER}: Parent round did not complete`,
      90_000,
    );

    // Open a subsession: The Agent tool row is collapsed in the "Worked for N Seconds" group. Expand this group first, and then click the "Open Sidebar" entry of the Agent row → the second pane.
    let childSessionId = "";
    await browser
      .waitUntil(
        async () => {
          const result = await browser.execute(
            (prefix, historyTrigger) => {
              for (const trigger of Array.from(
                document.querySelectorAll<HTMLElement>(`[data-testid^="${historyTrigger}"]`),
              )) {
                if (
                  trigger.getAttribute("aria-expanded") !== "true" &&
                  trigger.getAttribute("data-history-open") !== "true"
                )
                  trigger.click();
              }
              const button = Array.from(
                document.querySelectorAll<HTMLElement>(`[data-testid^="${prefix}"]`),
              ).find((b) => b.getClientRects().length);
              if (!button) return null;
              const id = (button.getAttribute("data-testid") ?? "").slice(prefix.length + 1);
              button.click();
              return id;
            },
            TID_V4_SUBAGENT_OPEN_SIDE_PANE,
            TID_CHAT_ASSISTANT_HISTORY_TRIGGER,
          );
          if (result) childSessionId = result;
          return Boolean(result);
        },
        {
          timeout: 60_000,
          interval: 500,
          timeoutMsg: `${CASE_MARKER}: Agent row did not expose the open-child-conversation entry`,
        },
      )
      .catch(async (error) => {
        // Diagnosis: Whether the Agent row of the remote session lacks childSessionId mapping (the entry depends on subagentRow.childSessionId).
        facts.agentRowDiagnostics = await browser.execute(() => {
          const pane = document.querySelector<HTMLElement>('[data-testid^="v4-session-pane"]');
          const rows = Array.from(document.querySelectorAll<HTMLElement>("[data-row-id]"));
          return {
            rowCount: rows.length,
            rows: rows.map((row) => ({
              text: row.innerText.replace(/\s+/gu, " ").slice(0, 160),
              testIds: Array.from(row.querySelectorAll<HTMLElement>("[data-testid]"))
                .map((n) => n.dataset.testid ?? "")
                .slice(0, 12),
            })),
            paneTestIds: Array.from(
              new Set(
                Array.from(pane?.querySelectorAll<HTMLElement>("[data-testid]") ?? []).map((n) =>
                  (n.dataset.testid ?? "")
                    .replace(/-\d+$/u, "-N")
                    .replace(/sess_[a-z0-9-]+/u, "sess_X"),
                ),
              ),
            ).slice(0, 80),
            paneText: (pane?.innerText ?? "").replace(/\s+/gu, " ").slice(0, 1200),
            subagentTestIds: Array.from(
              document.querySelectorAll<HTMLElement>(
                "[data-testid*='subagent'], [data-testid*='agent']",
              ),
            ).map((n) => n.dataset.testid ?? ""),
          };
        });
        const remoteLog = await runSSHCommand(
          prepared.config,
          'F=$(ls -t ~/.pixcode/cli/log/*.jsonl | head -n1); grep -c "\"Agent\"" "$F" || true; grep -o "\"event\":\"[a-z_.]*subagent[a-z_.]*\"" "$F" | sort | uniq -c | tail -n 8',
        );
        facts.remoteSubagentLog = remoteLog.stdout.trim().split("\n");
        throw error;
      });
    let panes = await readPanes();
    await browser.waitUntil(
      async () => {
        panes = await readPanes();
        // The old assertion only sees that the panel is mounted, even if the subscription error is reported; it must be confirmed that the first frame of the child and the main text have been loaded.
        return panes.some(
          (pane) =>
            pane.sessionId === childSessionId &&
            pane.projectionSeq !== "" &&
            pane.rowCount > 0 &&
            !pane.subscriptionFailed,
        );
      },
      {
        timeout: 30_000,
        timeoutMsg: `${CASE_MARKER}: Child conversation pane did not open: ${JSON.stringify(panes)}`,
      },
    );
    facts.childOpened = { childSessionId, parent: taskA.taskId, panes };
    expect(childSessionId).not.toBe(taskA.taskId);
    expect(childSessionId.startsWith("sess_")).toBe(true);
    // The child sessions belong to the same Source (under the same remote tab), and there is still only one remote workspace Agent.
    const tab = await readRemoteTabSnapshot(taskA.identity);
    expect(tab.remoteSessionId).toBe(taskA.remoteSessionId);
    // The cwd of the Agent is determined by the server startup method; the process ownership is based on the direct child process of the Core.
    const allRemoteAgents = await listRemoteAgentProcesses(prepared.config);
    facts.remoteAllAgents = allRemoteAgents.map((agent) => ({
      pid: agent.pid,
      ppid: agent.ppid,
      startTicks: agent.startTicks,
      cwd: agent.cwd,
    }));
    const remoteAgents = allRemoteAgents.filter(
      (agent) => agent.cwd === workspaceA || agent.cwd.startsWith(`${workspaceA} `),
    );
    facts.remoteWorkspaceAgents = remoteAgents.map((agent) => ({ pid: agent.pid, cwd: agent.cwd }));
    expect(allRemoteAgents.length).toBeGreaterThanOrEqual(1);
    expect(allRemoteAgents.length).toBeLessThanOrEqual(2);
    // The subpane can be a read-only view, and "no stop button" cannot be regarded as completed.
    await browser.waitUntil(
      async () => {
        panes = await readPanes();
        return (
          panes
            .find((pane) => pane.sessionId === taskA.taskId)
            ?.runningSubagentIds.includes(childSessionId) ?? false
        );
      },
      {
        timeout: 30_000,
        timeoutMsg: `${CASE_MARKER}: Parent projection did not track the running child conversation`,
      },
    );
    facts.childRunningWhenOpened = true;

    // The child session is still running (waiting for remote release): the remote Bash process exists.
    const waitingBash = await runSSHCommand(prepared.config, `pgrep -f "release-child" | wc -l`);
    facts.remoteChildBashWaiting = Number.parseInt(waitingBash.stdout.trim() || "0", 10);

    // It must first be proven that the parent round has been admitted and is being executed. Stop cannot be skipped directly from the previous idle round.
    const parent2Marker = `${CASE_MARKER}_PARENT2`;
    const parent2Start = await getUpstreamRequestRecordCount();
    await sendV4PromptAndWaitAccepted(
      `${parent2Marker} wait a little longer`,
      parent2Marker,
      `${CASE_MARKER}: Parent follow-up was not accepted`,
    );
    await waitForUpstreamRequest(
      { lastUserMessageIncludes: [parent2Marker] },
      `${CASE_MARKER}: Parent follow-up did not run`,
      60_000,
      { afterIndex: parent2Start - 1 },
    );
    await waitForV4TimelineContaining("R3_SUBAGENT_PARENT2_STREAMING", 60_000);
    await waitForV4Pane(
      (pane) => pane.sessionId === taskA.taskId && pane.canStop,
      `${CASE_MARKER}: Parent follow-up has no stoppable running state`,
      30_000,
    );
    facts.parentBeforeStop = (await getV4ConversationState()).state;
    expect(facts.parentBeforeStop).toBe("streaming");
    await clickV4StopInPane("workspace-main");
    await waitForV4ConversationState(
      (state) => state.taskId === taskA.taskId && state.state === "idle",
      `${CASE_MARKER}: Parent task did not complete after Stop`,
      60_000,
    );
    // Releases the controlled background subtask and independently waits for the parent projection to acknowledge its end; does not replace state evidence with a fixed 10 seconds.
    await runSSHCommand(prepared.config, `touch "${REMOTE_RELEASE_FILE}"`);
    await browser.waitUntil(
      async () => {
        panes = await readPanes();
        const parent = panes.find((pane) => pane.sessionId === taskA.taskId);
        return Boolean(
          parent && !parent.canStop && !parent.runningSubagentIds.includes(childSessionId),
        );
      },
      {
        timeout: 90_000,
        timeoutMsg: `${CASE_MARKER}: Parent and child states did not settle after the subtask was released`,
      },
    );
    await waitForV4ConversationState(
      (state) => state.taskId === taskA.taskId && state.state === "idle",
      `${CASE_MARKER}: Parent conversation was still running after the background result completed`,
      60_000,
    );
    const afterRelease = await runSSHCommand(prepared.config, `pgrep -f "release-child" | wc -l`);
    facts.afterParentStop = {
      panes,
      parentState: (await getV4ConversationState()).state,
      remoteChildBashWaiting: Number.parseInt(afterRelease.stdout.trim() || "0", 10),
    };
    expect(panes.every((pane) => !pane.canStop)).toBe(true);
    const childPane = $(`[data-session-id="${childSessionId}"]`);
    await browser.waitUntil(
      async () => (await childPane.getText()).includes("R3_SUBAGENT_CHILD_DONE"),
      {
        timeout: 60_000,
        timeoutMsg: `${CASE_MARKER}: Details did not receive the final body after the child conversation completed`,
      },
    );
    expect(await childPane.$(`[data-testid="${TID_V4_RETRY_SUBSCRIBE}"]`).isExisting()).toBe(false);

    // Workflow actors in the same remote project do not have tasks lines and must open the body along the real CLI parent chain.
    await sendV4Prompt("/workflow E2E_R3_WORKFLOW_START");
    await approveV4Permission();
    await waitForV4TimelineContaining("R3_WORKFLOW_STARTED", 120_000);
    await browser.waitUntil(
      async () =>
        browser.execute(() => {
          const pill = document.querySelector<HTMLElement>(
            '[data-testid="workflow-agent-pill"][data-agent-open="true"][data-agent-status="done"]',
          );
          if (!pill) return false;
          pill.click();
          return true;
        }),
      { timeout: 120_000, timeoutMsg: "Workflow actor did not complete or has no details entry" },
    );
    let actorSessionId = "";
    await browser.waitUntil(
      async () => {
        const actor = (await readPanes()).find((pane) => pane.sessionId?.startsWith("sess_dwf-"));
        actorSessionId = actor?.sessionId ?? "";
        return Boolean(actor?.projectionSeq && actor.rowCount > 0 && !actor.subscriptionFailed);
      },
      { timeout: 30_000, timeoutMsg: "Remote workflow actor details did not load" },
    );
    const actorPane = $(`[data-session-id="${actorSessionId}"]`);
    expect(await actorPane.getText()).toContain("R3_WORKFLOW_CHILD_DONE");
    expect(await actorPane.$(`[data-testid="${TID_V4_COMPOSER_INPUT}"]`).isExisting()).toBe(false);
    const actorRequests = await getUpstreamRequestEvidence({
      lastUserMessageIncludes: ["E2E_R3_WORKFLOW_CHILD"],
    });
    expect(
      actorRequests.some(
        (request) => (request.requestJson as { model?: string })?.model === "GLM-5.3",
      ),
    ).toBe(true);
    facts.workflowActor = { actorSessionId, model: "GLM-5.3", panes: await readPanes() };

    // Auxiliary conversations also inherit projects but retain user input; they cannot be made read-only along with workflows.
    await sendV4Prompt("/side E2E_R3_SIDE_CHAT");
    let sideSessionId = "";
    await browser.waitUntil(
      async () => {
        const pane = (await readPanes()).find(
          (entry) =>
            entry.sessionId !== taskA.taskId &&
            entry.sessionId !== childSessionId &&
            entry.sessionId !== actorSessionId &&
            Boolean(entry.projectionSeq) &&
            !entry.subscriptionFailed,
        );
        if (!pane?.paneTestId || !pane.sessionId) return false;
        sideSessionId = pane.sessionId;
        return (await $(`[data-session-id="${sideSessionId}"]`).getText()).includes(
          "R3_SIDE_CHAT_DONE",
        );
      },
      { timeout: 60_000, timeoutMsg: "Remote side conversation did not open or cannot send" },
    );
    // The auxiliary dialog directly mounts the SessionPane, without a split-screen pane shell; type in the real input box to continue.
    const sidePane = $(`[data-session-id="${sideSessionId}"]`);
    const sideInput = sidePane.$(`[data-testid="${TID_V4_COMPOSER_INPUT}"]`);
    await browser.waitUntil(
      async () => (await sideInput.getAttribute("contenteditable")) === "true",
      { timeout: 15_000, timeoutMsg: "Side-conversation input is not editable" },
    );
    await sideInput.click();
    await browser.keys("E2E_R3_SIDE_FOLLOWUP");
    await browser.waitUntil(async () => (await sideInput.getText()) === "E2E_R3_SIDE_FOLLOWUP", {
      timeout: 15_000,
      timeoutMsg: "Side-conversation follow-up did not enter the input box",
    });
    const sideSend = sidePane.$(`[data-testid="${TID_V4_COMPOSER_SEND}"]`);
    await sideSend.waitForClickable();
    await sideSend.click();
    await browser.waitUntil(
      async () =>
        (await $(`[data-session-id="${sideSessionId}"]`).getText()).includes(
          "R3_SIDE_FOLLOWUP_DONE",
        ),
      { timeout: 60_000, timeoutMsg: "Side-conversation follow-up did not complete" },
    );
    facts.selectionSideChat = { sideSessionId, panes: await readPanes() };
    // The original regression only opens the hot child and misses the reverse setting request after the process restarts. Terminate the real remote Agent first,
    // Restart the desktop and clear the renderer cache; simply mounting the pane or retaining the old text does not count as a successful cold recovery.
    const beforeRestart = await listRemoteAgentProcesses(prepared.config);
    expect(beforeRestart.length).toBeGreaterThan(0);
    const core = await readRemoteCoreIdentity(prepared.config, CASE_MARKER);
    expect(beforeRestart.every((process) => process.ppid === core.pid)).toBe(true);
    await reloadElectronSessionPreservingBrowserProfile(browser, {
      afterElectronProcessExit: async () => {
        // The desktop exits first to prevent old subscriptions from restarting the Agent immediately after fault injection and polluting the cold recovery frontend.
        for (const process of beforeRestart) {
          await terminateRemoteProcess(prepared.config, process, CASE_MARKER);
        }
        expect(await listRemoteAgentProcesses(prepared.config)).toEqual([]);
      },
    });
    await switchToWorkspaceRendererWindow("", 60_000);
    await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: taskA.identity,
      expectedPath: workspaceA,
    });
    await selectV4TaskById(taskA.taskId, 60_000);
    await waitForV4TimelineContaining("R3_SUBAGENT_PARENT_LAUNCHED", 90_000);
    // The restart stops at the bottom by default, and the earlier Agent rows are not mounted in the virtual list; first scroll to the history window and then find the details entry.
    await scrollV4TimelineToTop();
    await browser.waitUntil(
      async () =>
        browser.execute(
          (prefix, historyTrigger, childId) => {
            for (const trigger of document.querySelectorAll<HTMLElement>(
              `[data-testid^="${historyTrigger}"]`,
            )) {
              if (
                trigger.getAttribute("aria-expanded") !== "true" &&
                trigger.getAttribute("data-history-open") !== "true"
              )
                trigger.click();
            }
            const button = document.querySelector<HTMLElement>(
              `[data-testid="${prefix}-${childId}"]`,
            );
            if (!button?.getClientRects().length) return false;
            button.click();
            return true;
          },
          TID_V4_SUBAGENT_OPEN_SIDE_PANE,
          TID_CHAT_ASSISTANT_HISTORY_TRIGGER,
          childSessionId,
        ),
      {
        timeout: 30_000,
        timeoutMsg: "Atomic conversation has no details entry after cold start",
      },
    );
    await browser.waitUntil(
      async () => {
        const pane = (await readPanes()).find((entry) => entry.sessionId === childSessionId);
        return (
          Boolean(pane?.projectionSeq && pane.rowCount > 0 && !pane.subscriptionFailed) &&
          (await $(`[data-session-id="${childSessionId}"]`).getText()).includes(
            "R3_SUBAGENT_CHILD_DONE",
          )
        );
      },
      {
        timeout: 60_000,
        timeoutMsg:
          "Atomic conversation did not restore its history body after the remote Agent restarted",
      },
    );
    const afterRestart = await listRemoteAgentProcesses(prepared.config);
    expect(afterRestart.length).toBeGreaterThan(0);
    expect(
      afterRestart.every((current) =>
        beforeRestart.every(
          (previous) => current.pid !== previous.pid || current.startTicks !== previous.startTicks,
        ),
      ),
    ).toBe(true);
    expect(
      await $(`[data-session-id="${childSessionId}"]`)
        .$(`[data-testid="${TID_V4_COMPOSER_INPUT}"]`)
        .isExisting(),
    ).toBe(false);
    facts.coldResume = { beforeRestart, afterRestart, childSessionId, panes: await readPanes() };
    await browser.saveScreenshot(resolve(artifactDir, "cold-resume-child.png"));
    // Fork ACK will only be returned after the Host is available; first open it immediately, and then exit the processes at both ends to verify the drop.
    await selectV4TaskById(taskA.taskId, 60_000);
    await waitForV4Fork(30_000);
    expect(await clickFirstV4Fork()).toBe(true);
    let forkId = "";
    await browser.waitUntil(
      async () => {
        const state = await getV4ConversationState();
        if (!state.taskId || state.taskId === "draft" || state.taskId === taskA.taskId)
          return false;
        forkId = state.taskId;
        return state.state === "idle";
      },
      { timeout: 60_000, timeoutMsg: "New conversation could not open after the fork ACK" },
    );
    await waitForV4TimelineContaining(taskA.firstPrompt, 60_000);
    const forkProcesses = await listRemoteAgentProcesses(prepared.config);
    await reloadElectronSessionPreservingBrowserProfile(browser, {
      afterElectronProcessExit: async () => {
        for (const process of forkProcesses)
          await terminateRemoteProcess(prepared.config, process, CASE_MARKER);
        expect(await listRemoteAgentProcesses(prepared.config)).toEqual([]);
      },
    });
    await switchToWorkspaceRendererWindow("", 60_000);
    await waitForRemoteTab({
      caseMarker: CASE_MARKER,
      expectedIdentity: taskA.identity,
      expectedPath: workspaceA,
    });
    await selectV4TaskById(forkId, 60_000);
    await waitForV4TimelineContaining(taskA.firstPrompt, 60_000);
    const reopenedForkProcesses = await listRemoteAgentProcesses(prepared.config);
    expect(reopenedForkProcesses.length).toBeGreaterThan(0);
    expect(
      reopenedForkProcesses.every((current) =>
        forkProcesses.every(
          (old) => current.pid !== old.pid || current.startTicks !== old.startTicks,
        ),
      ),
    ).toBe(true);
    facts.forkColdResume = {
      forkId,
      forkProcesses,
      reopenedForkProcesses,
      panes: await readPanes(),
    };

    await browser.saveScreenshot(resolve(artifactDir, "cold-resume-fork.png"));
    expect(await $(`[data-testid="${testId(TID_TASK_ITEM, taskA.taskId)}"]`).isExisting()).toBe(
      true,
    );
    for (const hiddenId of [childSessionId, actorSessionId, sideSessionId]) {
      expect(await $(`[data-testid="${testId(TID_TASK_ITEM, hiddenId)}"]`).isExisting()).toBe(
        false,
      );
    }
  });
});
