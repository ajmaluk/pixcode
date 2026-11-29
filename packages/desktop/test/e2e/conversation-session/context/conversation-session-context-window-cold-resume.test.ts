import { DEFAULT_WORKSPACE } from "#e2e/helpers/desktop-app";
import { openWorkspaceDraftFromSidebar } from "#e2e/helpers/workspace-agent-warmup";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { restartIntoWorkspacePreservingProfile as restartWithFixture } from "#e2e/helpers/model-provider-restart-runtime";
import {
  TID_V4_COMPOSER_INPUT,
  TID_V4_MODEL_CONFIG,
  TID_V4_SESSION_PANE,
  testId,
} from "@pixcode/shared/test-ids";
import {
  clearAppData,
  getE2EAppDataPaths,
  setInputValueByTestIdDom,
  waitForDefaultWorkspaceReady,
} from "#e2e/helpers/desktop-app";
import {
  restartIntoWorkspacePreservingProfile,
  waitForSelectedModel,
} from "#e2e/helpers/model-provider-restart";
import {
  CONTEXT_WINDOW_COLD_RESUME_MAX_TOKENS,
  CONTEXT_WINDOW_COLD_RESUME_MAX_OUTPUT_TOKENS,
  CONTEXT_WINDOW_COLD_RESUME_MODEL_ID,
  CONTEXT_WINDOW_COLD_RESUME_PROVIDER_ID,
} from "#e2e/helpers/provider-readiness-history-fixture";
import {
  clickV4Send,
  getV4CompactMarkers,
  getV4ConfigProjection,
  selectV4TaskById,
  sendV4Prompt,
  V4_MAIN_PANE_ID,
  waitForV4CompactMarker,
  waitForV4Pane,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const PROVIDER_ID = CONTEXT_WINDOW_COLD_RESUME_PROVIDER_ID;
const MODEL_ID = CONTEXT_WINDOW_COLD_RESUME_MODEL_ID;
const CONTEXT_WINDOW = CONTEXT_WINDOW_COLD_RESUME_MAX_TOKENS;
const MAX_OUTPUT_TOKENS = CONTEXT_WINDOW_COLD_RESUME_MAX_OUTPUT_TOKENS;
const HIGH_USAGE_INPUT_TOKENS = 157_762;
const TOOL_CALL_ID = "call_cw_pwd";
const CREATE_HISTORY_MARKER = "E2E_CW_CREATE_HISTORY";
const CREATE_HISTORY_REPLY = "cw-history-created-ok";
const PARKING_MARKER = "E2E_CW_PARKING";
const PARKING_REPLY = "cw-parking-ok";
const HIGH_USAGE_MARKER = "E2E_CW_HIGH_USAGE_TOOL";
const TOOL_FOLLOWUP_REPLY = "cw-tool-followup-ok";
const CONTINUE_REPLY = "cw-continue-ok";
const paths = getE2EAppDataPaths();

describe("Context window and output budget cold recovery E2E", () => {
  // Reason for repair: Wdio’s Mocha single case upper limit is fixed at 120s, and this.timeout does not take effect in the use case. The original single it contains 4 times Electron
  // A complete restart (each time you have to wait for the old process tree to exit the barrier + new session reconstruction), the machine takes about 75s without load, and exceeds 120s under Windows CI load.
  // Mocha was truncated midway through the restart, and the subsequent cleanup hit the old process exit barrier, which was manifested as "Electron reload old process exit barrier failed."
  // According to the restart phase, it is divided into three ITs that share the same batch of real sessions and are executed sequentially. Each segment has an exclusive 120s budget and the assertion remains unchanged.
  let targetSessionId: string;
  let parkingSessionId: string;
  let preCompactProjection: ConfigProjection;
  let postCompactProjection: ConfigProjection;
  let coldPostCompactProjection: ConfigProjection;
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("CW01-CW03: The 1M/64K session cold recovery limits are correct, and the tool resumes without errors. compact", async () => {
    await waitForDefaultWorkspaceReady(30_000);
    await waitForSelectedModel(PROVIDER_ID, MODEL_ID);

    // First create and complete the 1M session through the real UI/protocol; then create a parking session and keep it selected.
    // In this way, the target session has not resumed after restarting, so you can install the first projection recorder before clicking.
    // The startup fixture is already an empty draft in the target directory, so it can be started directly to avoid meaningless replacement of the draft in warm-up.
    await sendV4Prompt(CREATE_HISTORY_MARKER);
    await waitForV4TimelineContaining(CREATE_HISTORY_REPLY);
    targetSessionId = await waitForBoundSession(
      "Real 1M-history session was not created successfully",
    );

    // The cold recovery fixture is fixed in the project directory; global new creation will create an independent cwd, and the recorder in this directory cannot be reused.
    await openWorkspaceDraftFromSidebar(DEFAULT_WORKSPACE);
    await sendV4Prompt(PARKING_MARKER);
    await waitForV4TimelineContaining(PARKING_REPLY);
    parkingSessionId = await waitForBoundSession("Parking session was not created successfully");
    expect(parkingSessionId).not.toBe(targetSessionId);

    await restartIntoWorkspacePreservingProfile();
    await waitForV4Pane(
      (snapshot) => snapshot.sessionId !== targetSessionId,
      "The target session was opened before the recorder was installed after restart",
    );
    await installContextWindowProjectionRecorder(paths.workspace, targetSessionId);
    await selectV4TaskById(targetSessionId);
    await waitForV4TimelineContaining(CREATE_HISTORY_MARKER);
    await waitForV4TimelineContaining(CREATE_HISTORY_REPLY);
    await waitForV4Pane(
      (snapshot) => snapshot.sessionId === targetSessionId,
      "1M-history session did not finish cold restore",
    );

    const coldProjection = await waitForConfigProjection(
      (projection) => projection.usageUsed > 0 && projection.usageMax === CONTEXT_WINDOW,
      "First projection of the history session with the 1M provider configured did not use 1M",
    );
    expect(coldProjection.usageMax).toBe(CONTEXT_WINDOW);
    const observedContextWindows = await readContextWindowProjectionRecorder();
    const nonZeroContextWindows = observedContextWindows.filter((value) => value > 0);
    // Root cause of the bug: The old E2E directly forged the sqlite history and did not use the real create/request/restart;
    // Here Zustand + DOM is recorded from before clicking on the cold session, locking the first projection that the user can see.
    expect(observedContextWindows).not.toContain(200_000);
    expect(nonZeroContextWindows[0]).toBe(CONTEXT_WINDOW);
    expect(new Set(nonZeroContextWindows)).toEqual(new Set([CONTEXT_WINDOW]));

    const highUsagePrompt =
      `${HIGH_USAGE_MARKER}: run readonly Bash pwd, then reply with ` + `"${TOOL_FOLLOWUP_REPLY}".`;
    await sendV4Prompt(highUsagePrompt);
    await waitForV4TimelineContaining(TOOL_FOLLOWUP_REPLY);
    await waitForV4Pane(
      (snapshot) => snapshot.sessionId === targetSessionId && !snapshot.canStop,
      "High-usage tool continuation turn did not complete",
      90_000,
    );

    const highUsageProjection = await waitForConfigProjection(
      (projection) =>
        projection.usageMax === CONTEXT_WINDOW && projection.usageUsed >= HIGH_USAGE_INPUT_TOKENS,
      "Provider usage was not reflected in the state projection of the same 1M session",
    );
    expect(highUsageProjection.usageUsed).toBeGreaterThanOrEqual(HIGH_USAGE_INPUT_TOKENS);

    const afterTool = await waitForModelIoSequence(targetSessionId, 3);
    expect(afterTool.filter((record) => record.querySource === "compact")).toHaveLength(0);
    const afterToolMainTurns = afterTool.filter((record) => record.querySource === "main_turn");
    expect(afterToolMainTurns).toHaveLength(3);
    expect(
      afterToolMainTurns.every((record) => record.body.max_completion_tokens === MAX_OUTPUT_TOKENS),
    ).toBe(true);
    // Reason for repair: compact.auto.skipped is a debug diagnostic event for asynchronous disk placement and cannot be used as a formal gate;
    // Here, real provider request sequence and fail-closed fixture are used to prove that the 1M session did not send compact by mistake.
    expect(afterTool.every((record) => record.modelId === MODEL_ID)).toBe(true);
    expect(JSON.stringify(afterToolMainTurns[2]?.body)).toContain(TOOL_CALL_ID);
    expect(await getV4CompactMarkers()).toHaveLength(0);

    await sendV4Prompt("Continue");
    await waitForV4TimelineContaining(CONTINUE_REPLY);
    await waitForV4Pane(
      (snapshot) => snapshot.sessionId === targetSessionId && !snapshot.canStop,
      'The "Continue" turn did not complete',
      90_000,
    );

    const finalRequests = await waitForModelIoSequence(targetSessionId, 4);
    expect(finalRequests.filter((record) => record.querySource === "compact")).toHaveLength(0);
    const finalMainTurns = finalRequests.filter((record) => record.querySource === "main_turn");
    expect(finalMainTurns).toHaveLength(4);
    expect(
      finalMainTurns.every((record) => record.body.max_completion_tokens === MAX_OUTPUT_TOKENS),
    ).toBe(true);
    expect(finalRequests.every((record) => record.modelId === MODEL_ID)).toBe(true);
    expect(JSON.stringify(finalMainTurns[3]?.body)).toContain("Continue");
    expect(await getV4CompactMarkers()).toHaveLength(0);
    expect((await getV4ConfigProjection()).usageMax).toBe(CONTEXT_WINDOW);
  });

  it("CW04: Restart after compact to maintain post-compression water level", async () => {
    preCompactProjection = await getV4ConfigProjection();
    expect(preCompactProjection.usageUsed).toBeGreaterThanOrEqual(HIGH_USAGE_INPUT_TOKENS);
    await setInputValueByTestIdDom(TID_V4_COMPOSER_INPUT, "/compact", {
      timeout: 15_000,
      timeoutMsg: "CW04 composer input did not appear before manual compact",
    });
    await clickV4Send();
    await waitForV4CompactMarker({ origin: "manual", status: "success" }, 90_000);
    await waitForV4Pane(
      (snapshot) => snapshot.sessionId === targetSessionId && !snapshot.canStop,
      "CW04 did not return to idle after manual compact completed",
      90_000,
    );
    postCompactProjection = await waitForConfigProjection(
      (projection) =>
        projection.usageMax === CONTEXT_WINDOW &&
        projection.usageUsed > 0 &&
        projection.usageUsed < preCompactProjection.usageUsed,
      "CW04 warm meter did not drop to the post-compact level",
    );

    // Bug root cause: the water level after compact is persisted at the user summary boundary; if cold recovery continues, only look
    // Assistant tokens will cross the boundary and restore the meter to the old value before compaction.
    await selectV4TaskById(parkingSessionId);
    // Bug root cause: Just wait for the pane sessionId to be earlier than the initial snapshot of the parking session; immediately
    // Restarting will interrupt the subscribe in progress, causing the old window to briefly display a "reconnect" error page.
    await waitForV4TimelineContaining(PARKING_REPLY);
    await waitForV4Pane(
      (snapshot) => snapshot.sessionId === parkingSessionId && !snapshot.canStop,
      "CW04 did not switch back to the parking session before restart",
    );
    await restartIntoWorkspacePreservingProfile();
    await waitForV4Pane(
      (snapshot) => snapshot.sessionId !== targetSessionId,
      "CW04 target session was opened early after the second restart",
    );
    await selectV4TaskById(targetSessionId);
    await waitForV4Pane(
      (snapshot) => snapshot.sessionId === targetSessionId && !snapshot.canStop,
      "CW04 compacted history session did not finish cold restore",
      90_000,
    );
    await waitForV4CompactMarker({ origin: "manual", status: "success" }, 90_000);
    await waitForSelectedModel(PROVIDER_ID, MODEL_ID);

    coldPostCompactProjection = await waitForConfigProjection(
      (projection) => projection.usageMax === CONTEXT_WINDOW && projection.usageUsed > 0,
      "CW04 did not publish context usage after cold restore",
    );
    expect(coldPostCompactProjection.usageUsed).toBe(postCompactProjection.usageUsed);
    expect(coldPostCompactProjection.usageUsed).toBeLessThan(preCompactProjection.usageUsed);
  });

  it("CW05-CW06: If the gear history is missing, the reserved capacity is selected, and the unknown model does not forge the capacity.", async () => {
    // Todo123: Only change this real created session after the isolation E2E process exits the barrier to simulate the old selected missing position.
    // Transcript, compact water level and old fields will not be changed; no fake chat text will be constructed to replace restoration.
    await selectV4TaskById(parkingSessionId);
    await restartWithFixture(paths.workspace, {
      afterElectronProcessExit: () => patchFixtureSelection(targetSessionId, false),
    });
    await installContextWindowProjectionRecorder(paths.workspace, targetSessionId);
    await selectV4TaskById(targetSessionId);
    await waitForV4TimelineContaining(CREATE_HISTORY_REPLY);
    const missingReasoning = await waitForConfigProjection(
      (projection) => projection.usageMax === CONTEXT_WINDOW && projection.usageUsed > 0,
      "CW05 history selection without a level did not retain real capacity and usage",
    );
    expect(missingReasoning.usageUsed).toBe(coldPostCompactProjection.usageUsed);
    expect(await readContextWindowProjectionRecorder()).not.toContain(200_000);

    await selectV4TaskById(parkingSessionId);
    await restartWithFixture(paths.workspace, {
      afterElectronProcessExit: () => patchFixtureSelection(targetSessionId, true),
    });
    await selectV4TaskById(targetSessionId);
    await waitForV4TimelineContaining(CREATE_HISTORY_REPLY);
    await waitForV4Pane(
      (snapshot) => snapshot.sessionId === targetSessionId && !snapshot.canStop,
      "CW06 unknown-model session should be openable",
    );
    await waitForConfigProjection(
      (projection) => projection.usageMax === 0,
      "CW06 unknown model should not show fabricated capacity",
    );
  });
});

function patchFixtureSelection(sessionId: string, unknownModel: boolean): void {
  // node:sqlite only has synchronous API; here we only write new fields specified in the session specified in the test-specific library.
  const database = new DatabaseSync(join(paths.homeDir, ".pixcode", "cli", "db", "db.sqlite"));
  try {
    const result = database
      .prepare(`UPDATE session_entry
      SET data=json_set(data, '$.modelSelection', json(?))
      WHERE session_id=? AND type='runtime/model_selection'`)
      .run(
        JSON.stringify({
          providerId: PROVIDER_ID,
          modelId: unknownModel ? "missing-cw-model" : MODEL_ID,
        }),
        sessionId,
      );
    expect(Number(result.changes)).toBeGreaterThan(0);
  } finally {
    database.close();
  }
}

async function waitForBoundSession(timeoutMsg: string): Promise<string> {
  const snapshot = await waitForV4Pane(
    (current) => Boolean(current.sessionId && current.sessionId !== "draft" && !current.canStop),
    timeoutMsg,
    90_000,
  );
  if (!snapshot.sessionId || snapshot.sessionId === "draft") {
    throw new Error(`${timeoutMsg}; sessionId=${snapshot.sessionId}`);
  }
  return snapshot.sessionId;
}

interface ConfigProjection {
  mode: string | null;
  usageMax: number;
  usageUsed: number;
}

async function waitForConfigProjection(
  predicate: (projection: ConfigProjection) => boolean,
  timeoutMsg: string,
): Promise<ConfigProjection> {
  let latest: ConfigProjection = await getV4ConfigProjection();
  await browser.waitUntil(
    async () => {
      latest = await getV4ConfigProjection();
      return predicate(latest);
    },
    {
      interval: 100,
      timeout: 30_000,
      timeoutMsg: `${timeoutMsg}; latest=${JSON.stringify(latest)}`,
    },
  );
  return latest;
}

interface ContextWindowProjectionRecorder {
  dom: number[];
  store: number[];
}

async function installContextWindowProjectionRecorder(
  workspacePath: string,
  sessionId: string,
): Promise<void> {
  const paneTestId = testId(TID_V4_SESSION_PANE, V4_MAIN_PANE_ID);
  await browser.execute(
    (targetWorkspacePath, targetSessionId, targetPaneTestId, modelConfigTestId) => {
      interface SessionStoreState {
        getWorkspaceState: (workspace: string) => {
          taskRuntimeByTaskId: Record<
            string,
            {
              contextWindow?: number | null;
              usage?: { size?: number } | null;
            }
          >;
        };
      }
      interface SessionStoreBridge {
        getState: () => SessionStoreState;
        subscribe: (listener: (state: SessionStoreState) => void) => () => void;
      }
      interface RecorderHost {
        __pixcodeContextWindowColdResumeE2E?: {
          dom: number[];
          observer: MutationObserver;
          store: number[];
          unsubscribe: () => void;
        };
        __pixcodeSessionStoreE2E?: SessionStoreBridge;
      }
      const host = window as unknown as RecorderHost;
      host.__pixcodeContextWindowColdResumeE2E?.observer.disconnect();
      host.__pixcodeContextWindowColdResumeE2E?.unsubscribe();

      const dom: number[] = [];
      const store: number[] = [];
      const append = (target: number[], value: unknown) => {
        const numeric = Number(value);
        if (Number.isFinite(numeric) && target[target.length - 1] !== numeric) {
          target.push(numeric);
        }
      };
      const recordDom = () => {
        const pane = document.querySelector<HTMLElement>(`[data-testid="${targetPaneTestId}"]`);
        if (pane?.getAttribute("data-session-id") !== targetSessionId) {
          return;
        }
        const modelConfig = pane.querySelector<HTMLElement>(`[data-testid="${modelConfigTestId}"]`);
        append(dom, modelConfig?.getAttribute("data-usage-max"));
      };
      const observer = new MutationObserver(recordDom);
      observer.observe(document.body, {
        attributeFilter: ["data-session-id", "data-usage-max"],
        attributes: true,
        childList: true,
        subtree: true,
      });

      const bridge = host.__pixcodeSessionStoreE2E;
      if (!bridge) {
        throw new Error("PixCode session E2E store bridge is not registered");
      }
      const recordStore = (state: SessionStoreState) => {
        const runtime =
          state.getWorkspaceState(targetWorkspacePath).taskRuntimeByTaskId[targetSessionId];
        append(store, runtime?.usage?.size ?? runtime?.contextWindow);
      };
      const unsubscribe = bridge.subscribe(recordStore);
      recordStore(bridge.getState());
      recordDom();
      host.__pixcodeContextWindowColdResumeE2E = {
        dom,
        observer,
        store,
        unsubscribe,
      };
    },
    workspacePath,
    sessionId,
    paneTestId,
    TID_V4_MODEL_CONFIG,
  );
}

async function readContextWindowProjectionRecorder(): Promise<number[]> {
  const recorder = await browser.execute(() => {
    const value = (
      window as unknown as {
        __pixcodeContextWindowColdResumeE2E?: ContextWindowProjectionRecorder;
      }
    ).__pixcodeContextWindowColdResumeE2E;
    return value ? { dom: [...value.dom], store: [...value.store] } : null;
  });
  if (!recorder) {
    throw new Error("1M context cold-restore projection recorder was unexpectedly lost");
  }
  return [...recorder.store, ...recorder.dom];
}

interface ModelIoRecord {
  error?: unknown;
  model?: { modelId?: string };
  querySource?: string;
  request?: { body?: unknown };
  response?: unknown;
  sessionId?: string;
}

interface ModelIoMatch {
  body: Record<string, unknown>;
  modelId: string | undefined;
  querySource: string;
}

async function waitForModelIoSequence(
  sessionId: string,
  expectedMainTurnCount: number,
): Promise<ModelIoMatch[]> {
  let matched: ModelIoMatch[] = [];
  // Reason for repair: timeoutMsg is a string that is evaluated before calling waitUntil, and latest always prints the initial empty array.
  // I once misled "the follow-up request was rejected by replay and there were only 2 main_turns" into "cannot read model-io". After the timeout, an error will be reported based on the actual result.
  await browser
    .waitUntil(
      async () => {
        matched = await readSuccessfulModelIo(sessionId);
        return (
          matched.filter((record) => record.querySource === "main_turn").length >=
          expectedMainTurnCount
        );
      },
      { interval: 100, timeout: 30_000 },
    )
    .catch(() => {
      throw new Error(
        `model-io did not reach ${expectedMainTurnCount} main_turn entries; ` +
          `latest=${JSON.stringify(matched.map((record) => record.querySource))}`,
      );
    });
  return matched;
}

async function readSuccessfulModelIo(sessionId: string): Promise<ModelIoMatch[]> {
  const debugDir = join(paths.homeDir, ".pixcode", "cli", "debug");
  const files = (await readdir(debugDir).catch(() => []))
    .filter((name) => name.startsWith("model-io-") && name.endsWith(".jsonl"))
    .sort();
  const matched: ModelIoMatch[] = [];
  for (const file of files) {
    const content = await readFile(join(debugDir, file), "utf-8").catch(() => "");
    for (const line of content.split("\n")) {
      const record = parseJsonObject(line) as ModelIoRecord | null;
      if (
        !record ||
        record.error !== undefined ||
        record.response === undefined ||
        record.sessionId !== sessionId ||
        typeof record.querySource !== "string"
      ) {
        continue;
      }
      const body = parseJsonObject(record.request?.body);
      if (!body || body.bodySource === "ai_sdk_options") {
        continue;
      }
      matched.push({
        body,
        modelId: record.model?.modelId,
        querySource: record.querySource,
      });
    }
  }
  return matched;
}

function parseJsonObject(value: unknown): Record<string, unknown> | null {
  if (typeof value === "string") {
    try {
      return parseJsonObject(JSON.parse(value));
    } catch {
      return null;
    }
  }
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}
