import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { getLatestUpstreamToolResultByToolCallId } from "#e2e/helpers/conversation-session-network";
import { reloadElectronSessionSafely } from "#e2e/helpers/e2e-electron-reload";
import { TID_LOGIN_USE_API_KEY_BUTTON, TID_TASK_ITEM, testId } from "@pixcode/shared/test-ids";
import { DEFAULT_WORKSPACE, clearAppData, pinE2ELocale } from "#e2e/helpers/desktop-app";
import {
  approveV4Permission,
  getV4PaneSnapshot,
  loginWithApiKey,
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  waitForV4Pane,
} from "#e2e/helpers/v4-conversation";

// Restart and reload (docs/dynamic-workflow/presentation.md "Cold replay" "Joining cards to runs",
// docs/dynamic-workflow/transcript-and-notifications.md「The pipeline and cold restore」「What a run
// leaves behind", apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Engine ownership")
// Three desktop links:
// - The renderer reload does not touch the Host and CLI: run continues to run. After reloading, the card is still running and reaches the final state on its own;
// - Completely restart Electron / Host / CLI: the completed run is cold-played back into the projection by CLI, and the card, completion card and side panel are the same as before the restart;
// - run is still running during a complete restart: the engine writes stopped(interrupted) before the App is closed, and the final notification is discarded when the runtime is closed.
//   After restarting, the cold playback shows that it has been stopped and can be resumed, and there is no final notification line.
//
// case-local Playback only determines the answers of the main model and subagents;Skill, compilation, approval, engine, closing and cold playback all follow the product link.
// Run A stops at a `world.run("node", …)` that only looks at the release file. The test writes the file and releases it, without waiting for a timer.
const RELEASE_FILE = join(DEFAULT_WORKSPACE, ".e2e-dwp-release");
const DIGEST = '[data-workflow-run-digest="true"]';
const NOTIFICATION_ROW = '[data-testid^="chat-workflow-notification-row-"]';
const COMPLETION_CARD = '[data-workflow-completion-card="true"]';

interface DigestSnapshot {
  runId: string | null;
  status: string | null;
  kind: string;
  stations: { status: string | null; text: string }[];
  pills: { status: string | null; text: string }[];
}

interface CompletedSurfaces {
  digest: DigestSnapshot;
  notification: string;
  figures: Record<string, string>;
  phases: { id: string | null; status: string | null; text: string }[];
}

let sessionA = "";
let runA = "";
let completedBefore: CompletedSurfaces | undefined;

function digestFor(runId: string) {
  return `${DIGEST}[data-workflow-run-id="${runId}"]`;
}

function readDigest(runId: string): Promise<DigestSnapshot | null> {
  return browser.execute((selector) => {
    const root = document.querySelector<HTMLElement>(selector);
    if (!root) return null;
    const text = (element: Element | null) =>
      ((element as HTMLElement | null)?.innerText ?? "").replace(/\s+/g, " ").trim();
    return {
      runId: root.dataset.workflowRunId ?? null,
      status: root.dataset.workflowRunStatus ?? null,
      kind: text(root.querySelector('[data-testid="workflow-card-kind"]')),
      stations: Array.from(
        root.querySelectorAll<HTMLElement>('[data-testid="workflow-timeline-station"]'),
      ).map((station) => ({ status: station.dataset.stationStatus ?? null, text: text(station) })),
      pills: Array.from(
        root.querySelectorAll<HTMLElement>('[data-testid="workflow-agent-pill"]'),
      ).map((pill) => ({ status: pill.dataset.agentStatus ?? null, text: text(pill) })),
    };
  }, digestFor(runId));
}

async function waitForDigest(
  runId: string,
  accept: (snapshot: DigestSnapshot) => boolean,
  timeoutMsg: string,
  timeout = 120_000,
): Promise<DigestSnapshot> {
  let latest: DigestSnapshot | null = null;
  await browser.waitUntil(
    async () => {
      latest = await readDigest(runId);
      return latest !== null && accept(latest);
    },
    { timeout, timeoutMsg: `${timeoutMsg}; last read ${JSON.stringify(latest)}` },
  );
  return latest!;
}

/** The run id of the latest run card on the card (there is only one for this session). */
async function waitForOnlyRunId(): Promise<string> {
  let runId: string | null = null;
  await browser.waitUntil(
    async () => {
      runId = await browser.execute((selector) => {
        const cards = document.querySelectorAll<HTMLElement>(selector);
        return cards.length === 1 ? (cards[0]!.dataset.workflowRunId ?? null) : null;
      }, DIGEST);
      return Boolean(runId);
    },
    { timeout: 120_000, timeoutMsg: "the session did not grow exactly one run card with a run id" },
  );
  return runId!;
}

/** Reopen the run side panel (⤢) to read the stage list and status line. */
async function readRunPane(runId: string) {
  await $(digestFor(runId)).$('[data-testid="workflow-card-open-details"]').click();
  await $('[data-testid="workflow-run-status-row"]').waitForDisplayed({ timeout: 60_000 });
  await $('[data-testid="workflow-run-phase"]').waitForExist({ timeout: 60_000 });
  return browser.execute(() => {
    const text = (element: Element | null) =>
      ((element as HTMLElement | null)?.innerText ?? "").replace(/\s+/g, " ").trim();
    const toggle = (phase: HTMLElement) =>
      phase.querySelector('[data-testid="workflow-run-phase-toggle"]');
    return {
      status: text(document.querySelector('[data-testid="workflow-run-status-row"]')),
      reason: text(document.querySelector('[data-testid="workflow-run-status-reason"]')),
      resumable: Boolean(document.querySelector('[data-testid="workflow-run-status-resumable"]')),
      phases: Array.from(
        document.querySelectorAll<HTMLElement>('[data-testid="workflow-run-phase"]'),
      ).map((phase) => ({
        id: phase.dataset.phaseId ?? null,
        status: phase.dataset.phaseStatus ?? null,
        text: text(toggle(phase)),
      })),
    };
  });
}

async function readCompletedSurfaces(runId: string): Promise<CompletedSurfaces> {
  const digest = await waitForDigest(
    runId,
    (snapshot) => snapshot.status === "completed" && snapshot.stations.length > 0,
    "the run card was not shown as completed",
  );
  const row = $(NOTIFICATION_ROW);
  await row.waitForDisplayed({ timeout: 60_000 });
  const card = $(COMPLETION_CARD);
  await card.waitForDisplayed({ timeout: 60_000 });
  // The four-digit number will turn up from 0 when it is first mounted (640 ms, under prefers-reduced-motion: no-preference);
  // The first round takes the value halfway through the flip, and the half-way number is read. When two consecutive readings are consistent, the final value is read.
  let figures: Record<string, string> = {};
  let previous = "";
  await browser.waitUntil(
    async () => {
      figures = await browser.execute((selector) => {
        const root = document.querySelector(selector);
        const values: Record<string, string> = {};
        for (const key of ["time", "tokens", "subagents", "phases"]) {
          values[key] =
            root
              ?.querySelector<HTMLElement>(`[data-testid="workflow-completion-figure-${key}"]`)
              ?.getAttribute("data-value") ?? "—";
        }
        return values;
      }, COMPLETION_CARD);
      const current = JSON.stringify(figures);
      const settled = current === previous;
      previous = current;
      return settled;
    },
    {
      timeout: 30_000,
      interval: 1_000,
      timeoutMsg: "the four-cell numbers in the completion card did not stop",
    },
  );
  const pane = await readRunPane(runId);
  return { digest, notification: await row.getText(), figures, phases: pane.phases };
}

/** Renderer reloading: Host and CLI are unchanged, only a new renderer is replaced. */
async function reloadRenderer(sessionId: string) {
  await browser.refresh();
  const login = $(`[data-testid="${TID_LOGIN_USE_API_KEY_BUTTON}"]`);
  const task = $(`[data-testid="${testId(TID_TASK_ITEM, sessionId)}"]`);
  await browser.waitUntil(async () => (await login.isDisplayed()) || (await task.isExisting()), {
    timeout: 60_000,
    timeoutMsg: "after the renderer reload there was neither a sign-in page nor a task item",
  });
  if (await login.isDisplayed()) await loginWithApiKey();
  // Language pinning is only in memory; new renderers need to be re-pinned.
  await pinE2ELocale("zh-CN");
  await reopenSession(sessionId);
}

/** Complete restart: Electron, Host and CLI are all replaced with new processes, and sessions can only be cold materialized from persistent data. */
async function relaunchApp(sessionId: string) {
  await reloadElectronSessionSafely(browser);
  await pinE2ELocale("zh-CN");
  await reopenSession(sessionId);
}

async function reopenSession(sessionId: string) {
  if ((await getV4PaneSnapshot()).sessionId !== sessionId) {
    await selectV4TaskById(sessionId, 60_000);
  }
  await waitForV4Pane(
    (snapshot) => snapshot.sessionId === sessionId,
    `did not reopen session ${sessionId}`,
    60_000,
  );
}

async function launchWorkflow(tag: "A" | "B", prompt: string) {
  await sendV4Prompt(`E2E_DWP_${tag}_START ${prompt}`);
  await approveV4Permission();
  const toolCallId = `toolu_dwp_${tag.toLowerCase()}_create`;
  await browser.waitUntil(
    async () => (await getLatestUpstreamToolResultByToolCallId(toolCallId))?.isError === false,
    { timeout: 60_000, timeoutMsg: `${tag}: CreateWorkflow did not execute successfully` },
  );
  await waitForV4AssistantMessageContaining(`E2E_DWP_${tag}_STARTED`, 60_000);
  const sessionId = (await getV4PaneSnapshot()).sessionId;
  if (!sessionId || sessionId === "draft") throw new Error(`${tag}: no real sessionId`);
  return { sessionId, runId: await waitForOnlyRunId() };
}

describe("Dynamic workflow · Restart and reload", () => {
  before(async () => {
    await rm(RELEASE_FILE, { force: true });
    await prepareV4ConversationE2E();
    // Assert Chinese copy: fixed interface language, does not follow the host system language (default English in the container).
    await pinE2ELocale("zh-CN");
  });
  after(async () => {
    await rm(RELEASE_FILE, { force: true });
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("DWP-01 renderer run is running when reloading: after reloading, the card is still running. After releasing, it will go to completed and a notification and completion card will appear.", async function () {
    this.timeout(360_000);
    ({ sessionId: sessionA, runId: runA } = await launchWorkflow(
      "A",
      "using a workflow: the recorder writes a line first, then waits for release.",
    ));
    // After the subagent finishes answering, run stops at world.run at the second station: reloading at this time is "run running".
    const running = await waitForDigest(
      runA,
      (snapshot) => snapshot.status === "running" && snapshot.stations[1]?.status === "running",
      "the run did not stop at the waiting-for-release station",
    );
    expect(running.stations[0]?.text).toContain("Prepare");
    expect(running.pills.some((pill) => pill.text.includes("Recorder"))).toBe(true);

    await reloadRenderer(sessionA);
    const afterReload = await waitForDigest(
      runA,
      (snapshot) => snapshot.status === "running" && snapshot.stations.length > 0,
      "the run card was not shown as running after the renderer reload",
      60_000,
    );
    expect(afterReload.stations.map((station) => station.status)).toEqual(
      running.stations.map((station) => station.status),
    );
    await expect($$(NOTIFICATION_ROW)).toBeElementsArrayOfSize(0);

    // Release: run reaches the final state without any user action; the final state notification wakes up the main agent, and the reply tail grows the completion card.
    await writeFile(RELEASE_FILE, "go\n");
    await waitForDigest(
      runA,
      (snapshot) => snapshot.status === "completed",
      "the run card did not reach completed after release",
    );
    await waitForV4AssistantMessageContaining("E2E_DWP_A_DONE", 120_000);
    await waitForV4Pane(
      (pane) => !pane.canStop,
      "the terminal notification turn did not finish",
      60_000,
    );
    const row = $(NOTIFICATION_ROW);
    await row.waitForDisplayed({ timeout: 60_000 });
    expect(await row.getText()).toContain("工作流已完成");
    await $(COMPLETION_CARD).waitForDisplayed({ timeout: 60_000 });
  });

  it("DWP-02 Cold playback after complete restart: run card, notification line, completion card and side panel stages are the same as before restart", async function () {
    this.timeout(300_000);
    if (!sessionA || !runA) throw new Error("DWP-01 did not leave a session and run");
    completedBefore = await readCompletedSurfaces(runA);
    expect(completedBefore.digest.stations.map((station) => station.text).join(" ")).toContain(
      "Wait for release",
    );
    expect(completedBefore.digest.pills.map((pill) => pill.text).join(" ")).toContain("Recorder");
    expect(completedBefore.phases.length).toBeGreaterThanOrEqual(2);
    // The stage grid is the number of stages entered, and the subagent grid is the number of actors (docs "Where the numbers come from").
    expect(completedBefore.figures.phases).toBe("2");
    expect(completedBefore.figures.subagents).toBe("1");

    await relaunchApp(sessionA);
    const after = await readCompletedSurfaces(runA);
    expect(after.digest).toEqual(completedBefore.digest);
    expect(after.notification).toBe(completedBefore.notification);
    expect(after.figures).toEqual(completedBefore.figures);
    expect(after.phases).toEqual(completedBefore.phases);
    // Cold replay does not add a resume button or Stop to a completed run.
    await expect($(digestFor(runA)).$('[data-testid="workflow-digest-resume"]')).not.toBeExisting();
  });

  it("DWP-03 run is running during a complete restart: run has stopped (the process has exited), is resumable, and has no final notification line after the restart.", async function () {
    this.timeout(360_000);
    await prepareV4ConversationE2E();
    const { sessionId, runId } = await launchWorkflow(
      "B",
      "using a workflow: wait for a long time.",
    );
    await waitForDigest(
      runId,
      (snapshot) => snapshot.status === "running" && snapshot.stations[0]?.status === "running",
      "run B did not enter running",
    );

    // The engine writes stopped(interrupted) before the App is closed; it is already shutting down during runtime, and the final notification is discarded without waking up the model.
    await relaunchApp(sessionId);
    const stopped = await waitForDigest(
      runId,
      (snapshot) => snapshot.status === "stopped",
      "run B was not shown as stopped after restart",
    );
    expect(stopped.kind).toContain("已停止");
    await expect($(digestFor(runId)).$('[data-testid="workflow-digest-resume"]')).toBeDisplayed();
    const pane = await readRunPane(runId);
    expect(pane.status).toContain("已停止");
    expect(pane.reason).toContain("进程已退出");
    expect(pane.resumable).toBe(true);
    await expect($$(NOTIFICATION_ROW)).toBeElementsArrayOfSize(0);
    expect((await getV4PaneSnapshot()).canStop).toBe(false);
  });
});
