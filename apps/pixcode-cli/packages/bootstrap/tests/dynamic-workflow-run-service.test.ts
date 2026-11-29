/**
 * Integration testing of dwf run service. Assemble runDriverScript of workflow-driver.helpers.ts: real script →
 * Real compilation / schema synthesis / validate / lowering → sandbox process → engine core → real AgentRuntime
 * driver, which simply replaces the model with a predictable scriptable adapter. The object under test is the run service itself: compiled once,
 * The engine is exclusive to createRun, run metadata storage, actor session realization, cancellation semantics, caps default values, and event paging.
 */
import {
  TYPED_SCRIPT,
  type ActorPlan,
  type ModelRequestLog,
  type HarnessOptions,
  type Harness,
  HARNESS_PARENT_SESSION,
  SweepableJournalStore,
  preloadRun,
  makeHarness,
} from "./dynamic-workflow-run-service-fixture.js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestAgentRuntime } from "./helpers/test-agent-runtime.js";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInMemorySessionEventStore, createSqliteSessionStore } from "@pixcode/adapters/storage";
import type { DwfRunIntrospectionQueries, DwfRunLifeSpan } from "@pixcode/adapters/storage";
import {
  ESCALATE_TOOL_NAME,
  RESOLVE_WORKFLOW_QUESTION_TOOL_NAME,
  createRootTraceContext,
  createSessionId,
  createToolCallId,
  createTurnId,
  DYNAMIC_WORKFLOW_RUN_EVENT_PAYLOAD_LIMITS,
  LIST_WORKFLOW_RUNS_MAX_LIMIT,
  type CollaborationMode,
  type DynamicWorkflowRunDetail,
  type DynamicWorkflowRunListQuery,
  type DynamicWorkflowRunListResult,
  type DynamicWorkflowRunProgressPayload,
  type MessageWithParts,
  type ModelSelection,
  type SessionId,
  type ToolArtifactStorePort,
  type ToolArtifactWriteRequest,
  type WorkflowEscalatePort,
} from "@pixcode/contracts";
import {
  AgentRuntime,
  PermissionService,
  builtInTools,
  createToolExecutor,
  createToolRegistry,
  defaultPermissionConfig,
} from "@pixcode/core";
import {
  reduceWorkflowRunsState,
  WORKFLOW_RUN_EVENTS_PAGE_LIMITS,
  workflowRunsStateSchema,
  type WorkflowRunProgressEnvelope,
  type WorkflowRunsState,
} from "@pixcode/shared/pixcode-protocol-v4";
import {
  holeSiteId,
  InMemoryJournalStore,
  refToString,
  type JournalStorePort,
  type RunEvent,
  type RunStatus,
  type RunStopReason,
} from "@pixcode/dynamic-workflow";
import { resolveDynamicWorkflowJournalStore } from "../src/app/dynamic-workflow-run-service.js";
import {
  createWorkflowConcurrencyGovernor,
  type WorkflowConcurrencyPort,
} from "../src/app/workflow-concurrency-governor.js";
import { resolveWorkflowDefaultConcurrency } from "../src/app/workflow-default-concurrency.js";
import { replayRunProgress } from "../src/app/dynamic-workflow-run-replay.js";
import {
  WORKFLOW_QUOTA_RESUME_MARGIN_MS,
  startWorkflowQuotaAutoResume,
} from "../src/app/dynamic-workflow-quota-resume.js";
import { fakeFileSystemPort } from "./workflow-driver.helpers.js";
import type { ExecutionPort } from "@pixcode/contracts";
import { mkdtempSync, readFileSync } from "node:fs";

/**
 * Independent run cwd: harness writes the entry file to `<cwd>/.pixcode/workflow-runs/<runId>.mjs` and retains it.
 * Using process.cwd() will leave the archive in the package directory and let parallel test files overwrite each other's entry files with the same name.
 */
const TEST_CWD: string = mkdtempSync(join(tmpdir(), "dwf-bootstrap-test-cwd-"));

// Count how many times the real ts.Program is built, making "compile once" an assertable fact. Use importOriginal to keep
// The compilation itself is real - the rest of the use cases rely on real lowering and schema composition.
const { compiledScripts } = vi.hoisted(() => ({ compiledScripts: [] as string[] }));

vi.mock("@pixcode/dynamic-workflow", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@pixcode/dynamic-workflow")>();
  return {
    ...actual,
    createWorkflowProgram: (scriptText: string) => {
      compiledScripts.push(scriptText);
      return actual.createWorkflowProgram(scriptText);
    },
  };
});

const BROKEN_SCRIPT = 'const x: number = "definitely not a number";';

/**
 * Publish a user surface product (docs/dynamic-workflow/authoring.md). Use markdown instead of file: this use case
 * What is required to prove is **wiring** (service → launch → driver → store), and markdown does not need to have one in the workspace.
 * File - Path/cap/type semantics on the file side of workflow-driver-artifacts.test.ts.
 */
const ARTIFACT_SCRIPT = ['artifact.markdown("summary", "# Conclusion");', 'return "done";'].join("\n");

function traceFor(name: string) {
  const sessionId = createSessionId(name);
  return createRootTraceContext({ sessionId, turnId: createTurnId(name) });
}

/**
 * submit and assert it is accepted, return runId. The result of submit is a discriminant union (the three gates of amend-resume can be rejected once
 * Submit, see DynamicWorkflowRunSubmitResult of contracts), so "submit successfully" must be
 * Established first; by collecting this assertion in one place, the use case body does not have to write if (!result.ok) one by one.
 * The rejection path is determined by amend that set of use cases asserting directly against service.submit.
 */
async function submitRun(
  harness: Harness,
  request: Parameters<Harness["service"]["submit"]>[0],
): Promise<string> {
  const result = await harness.service.submit(request);
  return result.runId;
}

/** The success path of amend entry (refusal is asserted in special use cases). */
async function amendRun(
  harness: Harness,
  request: Parameters<NonNullable<Harness["service"]["amend"]>>[0],
): Promise<{ runId: string; supersededRunId?: string }> {
  const result = await harness.service.amend!(request);
  if (!result.ok) throw new Error(`amend refused unexpectedly: ${result.reason}`);
  return result;
}

/** Wait for a certain run to settle (waitForTask is the port's own waiting surface, incidentally covered by these use cases). */
async function settle(harness: Harness, runId: string): Promise<void> {
  await harness.service.waitForTask(runId);
}

describe("dynamic workflow run service — On-the-fly counting and settlement subscription (reading side of registry security boundary)", () => {
  it("countLiveRuns is 1 after submit; it returns to zero after settlement. The listener receives exactly once and the count has been deducted from this run.", async () => {
    const harness = makeHarness();
    const notices: { runId: string; liveRunCount: number }[] = [];
    const unsubscribe = harness.service.subscribeRunSettled((notice) => {
      notices.push(notice);
    });

    expect(harness.service.countLiveRuns()).toBe(0);
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      parentSessionId: createSessionId("live-count-parent"),
      scriptText: TYPED_SCRIPT,
      toolCallId: createToolCallId("live-count-call"),
      trace: traceFor("live-count"),
    });
    expect(harness.service.countLiveRuns()).toBe(1);
    expect(notices).toEqual([]);

    await settle(harness, runId);

    expect(harness.service.countLiveRuns()).toBe(0);
    expect(notices).toEqual([{ runId, liveRunCount: 0 }]);

    // Run another run after unsubscribing: no more notifications, but counting as usual.
    unsubscribe();
    const second = await submitRun(harness, {
      cwd: TEST_CWD,
      parentSessionId: createSessionId("live-count-parent"),
      scriptText: TYPED_SCRIPT,
      toolCallId: createToolCallId("live-count-call-2"),
      trace: traceFor("live-count-2"),
    });
    await settle(harness, second);
    expect(notices).toHaveLength(1);
    expect(harness.service.countLiveRuns()).toBe(0);
  });

  it("If the listener throws an error, it will only be logged and will not affect settlement or other listeners.", async () => {
    const harness = makeHarness();
    const seen: string[] = [];
    harness.service.subscribeRunSettled(() => {
      throw new Error("listener boom");
    });
    harness.service.subscribeRunSettled((notice) => {
      seen.push(notice.runId);
    });

    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      parentSessionId: createSessionId("listener-throw-parent"),
      scriptText: TYPED_SCRIPT,
      toolCallId: createToolCallId("listener-throw-call"),
      trace: traceFor("listener-throw"),
    });
    await settle(harness, runId);

    expect((await harness.service.getTask(runId))?.status).toBe("completed");
    expect(seen).toEqual([runId]);
    expect(
      harness.logs.some(
        (log) =>
          log.level === "warn" &&
          log.context?.event === "dynamic_workflow.run.settled_listener_failed",
      ),
    ).toBe(true);
  });
});

/**
 * Resident registration (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Engine ownership" rule 1).
 *
 * Bug root cause (2026-09-15): The engine lives in the closure of the session App, does not enter the runtime task registry, and the resident pool is read-only
 * registry - a running run is read as idle, the app is closed (10 minutes idle), and resume starts the second engine.
 * The registration must fall in the same synchronization slice that was started, so the following two use cases are asserted before the await entry promise.
 */
describe("dynamic workflow run service — resident registration (Engine ownership rule 1)", () => {
  /** Keep track of registered promises and whether they have settled; the latter proves that registered promises are not placeholder promises on registry entries. */
  function recorder(): {
    register: (work: Promise<unknown>) => void;
    settled: boolean[];
    works: Promise<unknown>[];
  } {
    const works: Promise<unknown>[] = [];
    const settled: boolean[] = [];
    return {
      settled,
      works,
      register: (work: Promise<unknown>) => {
        const index = works.push(work) - 1;
        settled[index] = false;
        void work.then(() => {
          settled[index] = true;
        });
      },
    };
  }

  it("submit is registered exactly once in the same sync slice, and the registered promise is released with run settlement.", async () => {
    const hook = recorder();
    const harness = makeHarness({ registerResidencyBlockingWork: hook.register });

    const submitted = harness.service.submit({
      cwd: TEST_CWD,
      parentSessionId: HARNESS_PARENT_SESSION,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("residency-submit"),
    });
    // The promise of submit has not yet been awaited, and registration has already occurred: the resident rebalancing that falls here will see this run.
    expect(hook.works).toHaveLength(1);

    const runId = (await submitted).runId;
    // What is registered is the true settlement promise, not the synchronously visible placeholder Promise.resolve on the entry.
    expect(hook.settled[0]).toBe(false);
    expect(harness.service.countLiveRuns()).toBe(1);

    await settle(harness, runId);
    await hook.works[0];
    expect(hook.settled[0]).toBe(true);
    // Exactly once: submit only passes through the trackSettlement registration point.
    expect(hook.works).toHaveLength(1);
    expect(harness.journal.getRun(runId)?.status).toBe("completed");
  });

  it("resume is also registered once in the same sync slice (the newly started settlement is registered)", async () => {
    const hook = recorder();
    const journal = new SweepableJournalStore();
    const runId = "dwfrun-residency-resume";
    preloadRun(journal, {
      cwd: TEST_CWD,
      parentSessionId: HARNESS_PARENT_SESSION,
      runId,
      scriptText: TYPED_SCRIPT,
      status: "stopped",
      stopReason: "user",
    });
    const harness = makeHarness({
      journal,
      registerResidencyBlockingWork: hook.register,
    });

    const resumed = harness.service.resume!(runId);
    expect(hook.works).toHaveLength(1);

    expect(await resumed).toMatchObject({ ok: true, runId });
    expect(hook.settled[0]).toBe(false);

    await settle(harness, runId);
    await hook.works[0];
    expect(hook.settled[0]).toBe(true);
    expect(hook.works).toHaveLength(1);
    expect(harness.journal.getRun(runId)?.status).toBe("completed");
  });
});

describe("dynamic workflow run service — submit", () => {
  it("Return runId and run run to completed", async () => {
    const harness = makeHarness();

    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      parentSessionId: createSessionId("submit-parent"),
      scriptText: TYPED_SCRIPT,
      toolCallId: createToolCallId("submit-call"),
      trace: traceFor("submit-ok"),
    });

    expect(runId).toBeTruthy();
    await settle(harness, runId);

    const snapshot = await harness.service.getTask(runId);
    expect(snapshot?.status).toBe("completed");
    // The top-level return value of the script is the product of run (Answer.text).
    expect(snapshot?.output).toBe("done");
  });

  // The GUI "Configuration" reads the snapshot and takes the run name (launch.md "The settings turn"); the snapshot did not have a name, and the settings wheel and notification returned to the run id.
  it("The snapshot carries the name of the run; the unnamed run does not carry the name.", async () => {
    const harness = makeHarness();

    const named = await submitRun(harness, {
      cwd: TEST_CWD,
      name: "triage",
      scriptText: TYPED_SCRIPT,
      trace: traceFor("submit-named"),
    });
    const unnamed = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("submit-unnamed"),
    });
    await settle(harness, named);
    await settle(harness, unnamed);

    expect((await harness.service.getTask(named))?.name).toBe("triage");
    expect("name" in (await harness.service.getTask(unnamed))!).toBe(false);
  });

  it("The snapshot indicates whether the engine is in this process: the running run of other processes is false, and the run of the final state is false.", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("submit-live-here"),
    });
    await settle(harness, runId);
    expect("liveInThisProcess" in (await harness.service.getTask(runId))!).toBe(false);

    preloadRun(harness.journal, {
      runId: "dwfrun-other-process",
      cwd: TEST_CWD,
      status: "running",
      parentSessionId: "sess_other",
    });
    expect((await harness.service.getTask("dwfrun-other-process"))?.liveInThisProcess).toBe(false);
  });

  it("runId charset security: none # @ /", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("submit-charset"),
    });
    await settle(harness, runId);

    expect(runId).toMatch(/^[A-Za-z0-9._-]+$/);
  });

  // "Compile once": a ts.Program feeds the site table/schema synthesis/lowering. Each of the three convenient entrances has its own
  // program, will typecheck three times when strung together - this assertion is to prevent someone from changing the chain back to the convenient entrance.
  it("Only one ts.Program is created once submit", async () => {
    const harness = makeHarness();
    compiledScripts.length = 0;

    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("submit-compile-once"),
    });
    await settle(harness, runId);

    expect(compiledScripts.filter((script) => script === TYPED_SCRIPT)).toHaveLength(1);
  });

  // Engine exclusive createRun: The submit path will never pre-insert the dwf_run line, otherwise the engine structure will flip into the resume branch.
  // Silently "restore" from an empty journal.
  it("submit does not pre-insert dwf_run lines, run is created by the engine", async () => {
    const journal = new InMemoryJournalStore();
    const createRun = vi.spyOn(journal, "createRun");
    const getRun = vi.spyOn(journal, "getRun");
    const harness = makeHarness({ journal });

    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("submit-create-run"),
    });
    await settle(harness, runId);

    // createRun happens exactly once, and it occurs in engine construction - the previous getRun must return undefined
    // (That is the basis on which the engine determines "new run instead of resume").
    expect(createRun).toHaveBeenCalledTimes(1);
    const firstGetRunResult = getRun.mock.results[0];
    expect(firstGetRunResult?.value).toBeUndefined();
  });

  // Run metadata is stored in the database: without these four fields, the script_hash check of resume has no comparison object.
  it("scriptText / scriptHash / parentSessionId / cwd drop library", async () => {
    const harness = makeHarness();
    const parentSessionId = createSessionId("meta-parent");

    const runId = await submitRun(harness, {
      cwd: "/tmp/dwf-meta",
      parentSessionId,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("submit-meta"),
    });
    await settle(harness, runId);

    const record = harness.journal.getRun(runId);
    expect(record?.scriptText).toBe(TYPED_SCRIPT);
    expect(record?.parentSessionId).toBe(parentSessionId);
    expect(record?.cwd).toBe("/tmp/dwf-meta");
    // scriptHash is calculated by the caller (this service): sha256 hex over the author's original text, not the lowered function body.
    const { createHash } = await import("node:crypto");
    expect(record?.scriptHash).toBe(
      createHash("sha256").update(TYPED_SCRIPT, "utf8").digest("hex"),
    );
  });

  // Defensive: Dirty scripts should not go to submit (the handler is only called when ok). If it goes, it will fail hard and not run.
  it("Dirty script fails hard and does not build run", async () => {
    const journal = new InMemoryJournalStore();
    const createRun = vi.spyOn(journal, "createRun");
    const harness = makeHarness({ journal });

    await expect(
      harness.service.submit({
        cwd: TEST_CWD,
        scriptText: BROKEN_SCRIPT,
        trace: traceFor("submit-broken"),
      }),
    ).rejects.toThrow(/does not typecheck/);

    // Not a single line of dwf_run is built: the dirty script is blocked during compilation and the engine is never built.
    expect(createRun).not.toHaveBeenCalled();
    // The actor session also never starts.
    expect(harness.actorRuntimeInputs).toEqual([]);
  });

  it("caps only leaves the concurrency upper bound; the default concurrency floor for dual-core machines is 4", async () => {
    const harness = makeHarness({ availableParallelism: () => 2 });
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("submit-caps"),
    });
    await settle(harness, runId);

    const record = harness.journal.getRun(runId);
    expect(record?.caps).toEqual({ maxConcurrency: 4 });
  });

  it("The default concurrency hard cap is 16", async () => {
    const harness = makeHarness({ availableParallelism: () => 64 });
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("submit-caps-ceiling"),
    });
    await settle(harness, runId);

    expect(harness.journal.getRun(runId)?.caps.maxConcurrency).toBe(16);
  });
});

// ── Requested concurrency upper bound (docs/dynamic-workflow/concurrency.md "Two bounds on a run")─────────────
// `max_concurrency` will be used if it is higher than or lower than the default concurrency, and there is no upper limit: in its absence, the default concurrency is used. This set
// "Request → round → drop dwf_run.caps_max_concurrency → two read faces → run-started payload" the whole path is nailed.
describe("dynamic workflow run service — request concurrency upper bound", () => {
  /** 10 cores → Default concurrency 8: both above the floor of 4 and below the hard cap of 16. */
  const TEN_CORES = () => 10;
  const DEFAULT_OF_TEN_CORES = 8;

  async function submitWithLimit(
    harness: Harness,
    name: string,
    maxConcurrency?: number,
  ): Promise<string> {
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      ...(maxConcurrency === undefined ? {} : { maxConcurrency }),
      trace: traceFor(name),
    });
    await settle(harness, runId);
    return runId;
  }

  it("Requests are below default concurrency → drop dwf_run.caps_max_concurrency as is", async () => {
    const harness = makeHarness({ availableParallelism: TEN_CORES });
    const runId = await submitWithLimit(harness, "limit-3", 3);
    expect(harness.journal.getRun(runId)?.caps).toEqual({ maxConcurrency: 3 });
  });

  it("Requests are higher than the default concurrency → use as is (no upper limit: the default is the starting point, not the ceiling)", async () => {
    const harness = makeHarness({ availableParallelism: TEN_CORES });
    const runId = await submitWithLimit(harness, "limit-99", 99);
    expect(harness.journal.getRun(runId)?.caps.maxConcurrency).toBe(99);
  });

  it("absent → default concurrency", async () => {
    const harness = makeHarness({ availableParallelism: TEN_CORES });
    const runId = await submitWithLimit(harness, "limit-absent");
    expect(harness.journal.getRun(runId)?.caps.maxConcurrency).toBe(DEFAULT_OF_TEN_CORES);
  });

  it("0 / negative number → floor 1; non-integer numbers are rounded down (never sneak past the number stated by the user)", async () => {
    const harness = makeHarness({ availableParallelism: TEN_CORES });
    const zero = await submitWithLimit(harness, "limit-zero", 0);
    expect(harness.journal.getRun(zero)?.caps.maxConcurrency).toBe(1);
    const negative = await submitWithLimit(harness, "limit-negative", -5);
    expect(harness.journal.getRun(negative)?.caps.maxConcurrency).toBe(1);
    const fractional = await submitWithLimit(harness, "limit-fractional", 3.7);
    expect(harness.journal.getRun(fractional)?.caps.maxConcurrency).toBe(3);
  });

  it("amend brings the upper bound to the subsequent run (the value of the predecessor is not inherited - the three-state normalization is at the tool layer)", async () => {
    // Hang the actor: The predecessor does not have a completed ask, so the preflight does not require a message boundary (it does not exist in the assembly without transcript storage).
    // Boundary accounting, the same as the existing amend use case).
    const harness = makeHarness({ availableParallelism: TEN_CORES, hangActors: true });
    const predecessor = await submitRun(harness, {
      cwd: TEST_CWD,
      maxConcurrency: 2,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("amend-limit-a"),
    });
    await vi.waitFor(() => {
      expect(harness.journal.getRun(predecessor)?.caps.maxConcurrency).toBe(2);
    });

    const amended = await amendRun(harness, {
      cwd: TEST_CWD,
      maxConcurrency: 5,
      predecessorRunId: predecessor,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("amend-limit-b"),
    });
    await vi.waitFor(() => {
      expect(harness.journal.getRun(amended.runId)?.caps.maxConcurrency).toBe(5);
    });
    expect(await harness.service.cancel(amended.runId)).toBe(true);
    await settle(harness, amended.runId);

    // Same predecessor, this time without fields: successor runs on default concurrency (absent ≠ inherits 2 from predecessor).
    const inherited = await amendRun(harness, {
      cwd: TEST_CWD,
      predecessorRunId: predecessor,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("amend-limit-c"),
    });
    await vi.waitFor(() => {
      expect(harness.journal.getRun(inherited.runId)?.caps.maxConcurrency).toBe(
        DEFAULT_OF_TEN_CORES,
      );
    });
    expect(await harness.service.cancel(inherited.runId)).toBe(true);
    await settle(harness, inherited.runId);
  });

  it("defaultConcurrency() has the same value as the only implementation of default concurrency (must match the number in the default library)", () => {
    const harness = makeHarness({ availableParallelism: TEN_CORES });
    expect(harness.service.defaultConcurrency!()).toBe(
      resolveWorkflowDefaultConcurrency(TEN_CORES),
    );
    expect(harness.service.defaultConcurrency!()).toBe(DEFAULT_OF_TEN_CORES);
  });

  it("The snapshot only takes maxConcurrency when it is not equal to the default concurrency (both higher and lower)", async () => {
    const harness = makeHarness({ availableParallelism: TEN_CORES });
    const limited = await submitWithLimit(harness, "snapshot-limited", 2);
    expect(await harness.service.getTask(limited)).toMatchObject({ maxConcurrency: 2 });
    const raised = await submitWithLimit(harness, "snapshot-raised", 20);
    expect(await harness.service.getTask(raised)).toMatchObject({ maxConcurrency: 20 });

    // There is nothing to say about run on the default value: the field is completely absent, instead of reporting a number equal to the default value.
    const unlimited = await submitWithLimit(harness, "snapshot-unlimited");
    const snapshot = await harness.service.getTask(unlimited);
    expect("maxConcurrency" in snapshot!).toBe(false);
    const explicitDefault = await submitWithLimit(
      harness,
      "snapshot-default",
      DEFAULT_OF_TEN_CORES,
    );
    expect("maxConcurrency" in (await harness.service.getTask(explicitDefault))!).toBe(false);
  });

  // The gap (submit has returned, the dwf_run line has not yet fallen) is where AmendWorkflow's resolveInput is most likely to read the snapshot
  // Moment - Revise a fledgling run. The registry copy must give the same answer as the row.
  it("The snapshots and details in the gap read the registry copy, and the answer is the same as after the execution.", async () => {
    await withSqliteJournal(async (real) => {
      const hidden = new Set<string>();
      const journal = hideRunsFromReads(real, hidden);
      const harness = makeHarness({
        availableParallelism: TEN_CORES,
        hangActors: true,
        journal,
      });

      const runId = await submitRun(harness, {
        cwd: projectCwd,
        maxConcurrency: 2,
        parentSessionId: HARNESS_PARENT_SESSION,
        scriptText: TYPED_SCRIPT,
        trace: traceFor("limit-gap"),
      });
      hidden.add(runId);

      expect(await harness.service.getTask(runId)).toMatchObject({ maxConcurrency: 2 });
      expect(await introspectionOf(harness).getRunDetail(runId)).toMatchObject({
        maxConcurrency: 2,
      });

      hidden.delete(runId);
      await vi.waitFor(async () => {
        expect(await introspectionOf(harness).getRunDetail(runId)).toMatchObject({
          maxConcurrency: 2,
        });
      });

      await harness.service.cancel(runId);
      await settle(harness, runId);
    });
  });

  it("getRunDetail has maxConcurrency, list rows do not (fields that are rarely set should not widen each row)", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ availableParallelism: TEN_CORES, journal });
      const limited = await submitRun(harness, {
        cwd: projectCwd,
        maxConcurrency: 2,
        parentSessionId: HARNESS_PARENT_SESSION,
        scriptText: TYPED_SCRIPT,
        trace: traceFor("detail-limited"),
      });
      await settle(harness, limited);
      const unlimited = await submitRun(harness, {
        cwd: projectCwd,
        parentSessionId: HARNESS_PARENT_SESSION,
        scriptText: TYPED_SCRIPT,
        trace: traceFor("detail-unlimited"),
      });
      await settle(harness, unlimited);

      const introspection = introspectionOf(harness);
      expect(await introspection.getRunDetail(limited)).toMatchObject({ maxConcurrency: 2 });
      const plain = await introspection.getRunDetail(unlimited);
      expect("maxConcurrency" in plain!).toBe(false);

      const { runs } = await introspection.listRuns({ cwd: projectCwd, limit: 20 });
      expect(runs).toHaveLength(2);
      for (const row of runs) expect("maxConcurrency" in row).toBe(false);
    });
  });

  // Cross-slice wire contract: `concurrencyCeiling` on `run-started` payload is shared reducer judgment
  // The other half of "Does this run have its own upper bound" (the other half is the engine's own caps.maxConcurrency).
  it("run-started payload with concurrencyCeiling, parallel to engine caps", async () => {
    const harness = makeHarness({ availableParallelism: TEN_CORES });
    const runId = await submitWithLimit(harness, "payload-ceiling", 2);

    const started = harness.runEvents.find(
      (event) => event.runId === runId && event.eventType === "run-started",
    );
    expect(started?.payload).toMatchObject({
      caps: { maxConcurrency: 2 },
      concurrencyCeiling: DEFAULT_OF_TEN_CORES,
    });
  });
});

// ── Change the upper bound of a live run in place (docs/dynamic-workflow/concurrency.md "Retuning a live run")──
// Revisions that only change `max_concurrency` at one time will not cast successors: the same runId, no supersede, and flying ask will not be lost.
// This set of all observable consequences of pinning this side of the port - rows, registry copies, events (with host-derived default concurrency), two rejections,
// Clamp, and "resume starting from the new upper bound". The internal half of the engine (caps read now, pumpAll, no-op) is composed of
// dynamic-workflow's engine-retune-concurrency test is responsible.
describe("dynamic workflow run service — retuneConcurrency", () => {
  const TEN_CORES = () => 10;
  const DEFAULT_OF_TEN_CORES = 8;

  /** Start a hung run (actor never returns ⇒ run keeps flying) and wait for the engine to drop the dwf_run line. */
  async function liveRun(harness: Harness, name: string, maxConcurrency?: number): Promise<string> {
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      ...(maxConcurrency === undefined ? {} : { maxConcurrency }),
      trace: traceFor(name),
    });
    await vi.waitFor(() => {
      expect(harness.journal.getRun(runId)?.caps).toBeDefined();
    });
    return runId;
  }

  function retune(harness: Harness, runId: string, maxConcurrency: number | null) {
    return harness.service.retuneConcurrency!({ maxConcurrency, runId });
  }

  async function stop(harness: Harness, runId: string): Promise<void> {
    await harness.service.cancel(runId);
    await settle(harness, runId);
  }

  it("On the fly run: The line, registry copy and event are moved at the same time. The same runId has no successor.", async () => {
    const harness = makeHarness({ availableParallelism: TEN_CORES, hangActors: true });
    const runId = await liveRun(harness, "retune-ok", 4);

    expect(await retune(harness, runId, 2)).toEqual({
      ok: true,
      maxConcurrency: 2,
      previous: 4,
      defaultConcurrency: DEFAULT_OF_TEN_CORES,
    });
    // resume inherits the caps in the line, so if it is not dropped into the library, it means nothing has been changed.
    expect(harness.journal.getRun(runId)?.caps).toEqual({ maxConcurrency: 2 });
    // Registry copy: The snapshot reads it first. If it is not moved, it will continue to report the number when it was submitted after retune.
    // The resolveInput of `AmendWorkflow` reads this snapshot to determine "what to use".
    expect(await harness.service.getTask(runId)).toMatchObject({ maxConcurrency: 2 });

    const changed = harness.runEvents.filter(
      (event) => event.runId === runId && event.eventType === "run-caps-changed",
    );
    expect(changed).toHaveLength(1);
    expect(changed[0]?.payload).toMatchObject({
      runId,
      caps: { maxConcurrency: 2 },
      previous: { maxConcurrency: 4 },
      // Host-derived field: The reader uses it to determine whether the new upper bound should be written or cleared, which is the same as `run-started`.
      concurrencyCeiling: DEFAULT_OF_TEN_CORES,
    });
    await stop(harness, runId);
  });

  it("The same value ⇒ unchanged, name the upper bound that is effective at this moment; write nothing and send nothing.", async () => {
    const harness = makeHarness({ availableParallelism: TEN_CORES, hangActors: true });
    const runId = await liveRun(harness, "retune-unchanged", 3);

    expect(await retune(harness, runId, 3)).toEqual({ ok: false, reason: "unchanged", current: 3 });
    expect(harness.journal.getRun(runId)?.caps).toEqual({ maxConcurrency: 3 });
    expect(
      harness.runEvents.filter((event) => event.eventType === "run-caps-changed"),
    ).toHaveLength(0);
    await stop(harness, runId);
  });

  it("If the concurrency is higher than the default, the concurrency will still be used and there is no upper limit; if it is equal to the default, the entire field will be removed from the reading surface.", async () => {
    const harness = makeHarness({ availableParallelism: TEN_CORES, hangActors: true });
    const runId = await liveRun(harness, "retune-clamp", 2);

    expect(await retune(harness, runId, 99)).toEqual({
      ok: true,
      maxConcurrency: 99,
      previous: 2,
      defaultConcurrency: DEFAULT_OF_TEN_CORES,
    });
    expect(await harness.service.getTask(runId)).toMatchObject({ maxConcurrency: 99 });
    expect(await retune(harness, runId, DEFAULT_OF_TEN_CORES)).toMatchObject({ ok: true });
    const snapshot = await harness.service.getTask(runId);
    expect("maxConcurrency" in snapshot!).toBe(false);
    // The floor follows the same rules: 0 and negative numbers all fall to 1.
    expect(await retune(harness, runId, 0)).toMatchObject({ ok: true, maxConcurrency: 1 });
    await stop(harness, runId);
  });

  it("null = default concurrency = release this run's own bounds", async () => {
    const harness = makeHarness({ availableParallelism: TEN_CORES, hangActors: true });
    const runId = await liveRun(harness, "retune-null", 2);

    expect(await retune(harness, runId, null)).toEqual({
      ok: true,
      maxConcurrency: DEFAULT_OF_TEN_CORES,
      previous: 2,
      defaultConcurrency: DEFAULT_OF_TEN_CORES,
    });
    expect(harness.journal.getRun(runId)?.caps.maxConcurrency).toBe(DEFAULT_OF_TEN_CORES);
    // It is already at the default value, and it will be the same value if you want to "release" it again.
    expect(await retune(harness, runId, null)).toMatchObject({ ok: false, reason: "unchanged" });
    await stop(harness, runId);
  });

  // The governor side (docs/dynamic-workflow/concurrency.md "The governor" "The control path"):
  // launch registers the upper limit of this run to the manager (raising the upper limit of the growth of keys it has used), and retune is overwritten by the control plane.
  // Cleared during launch settlement - the three places are exchanged at the same time as the scheduler and seat gate.
  it("Launch registration upper bound, retune override, settlement clearing: the growth upper limit on the manager follows run", async () => {
    const governor = createWorkflowConcurrencyGovernor({
      defaultConcurrency: DEFAULT_OF_TEN_CORES,
    });
    const calls: string[] = [];
    const concurrency: WorkflowConcurrencyPort = {
      tryAdmit: (runId, key) => governor.tryAdmit(runId, key),
      admit: (runId, key, signal) => governor.admit(runId, key, signal),
      subscribe: (runId, listener) => governor.subscribe(runId, listener),
      setRunBound: (runId, bound) => {
        calls.push(`set:${runId}:${bound}`);
        governor.setRunBound(runId, bound);
      },
      clearRunBound: (runId) => {
        calls.push(`clear:${runId}`);
        governor.clearRunBound(runId);
      },
    };
    const harness = makeHarness({ availableParallelism: TEN_CORES, hangActors: true, concurrency });
    const runId = await liveRun(harness, "retune-governor", 30);
    await vi.waitFor(() => {
      expect(calls).toContain(`set:${runId}:30`);
    });
    expect(await retune(harness, runId, 40)).toMatchObject({ ok: true, maxConcurrency: 40 });
    expect(calls).toContain(`set:${runId}:40`);
    await stop(harness, runId);
    await vi.waitFor(() => {
      expect(calls.at(-1)).toBe(`clear:${runId}`);
    });
  });

  it("After settlement and unknown run both are not_live (caller falls back to a real revision)", async () => {
    const harness = makeHarness({ availableParallelism: TEN_CORES, hangActors: true });
    const runId = await liveRun(harness, "retune-settled", 4);
    await stop(harness, runId);

    expect(await retune(harness, runId, 2)).toEqual({ ok: false, reason: "not_live" });
    expect(await retune(harness, "dwfrun-nobody", 2)).toEqual({ ok: false, reason: "not_live" });
    // Rejection means zero side effects: the moment you go or stop.
    expect(harness.journal.getRun(runId)?.caps).toEqual({ maxConcurrency: 4 });
  });

  it("resume starts from the upper bound after retune (the line is the authority of caps, and the entry is copied from it)", async () => {
    const harness = makeHarness({ availableParallelism: TEN_CORES, hangActors: true });
    const runId = await liveRun(harness, "retune-resume", 4);
    expect(await retune(harness, runId, 2)).toMatchObject({ ok: true, maxConcurrency: 2 });
    await stop(harness, runId);

    const resumed = await harness.service.resume!(runId);
    expect(resumed).toMatchObject({ ok: true, runId });
    await vi.waitFor(() => {
      expect(harness.journal.getRun(runId)?.caps).toEqual({ maxConcurrency: 2 });
    });
    // The registry entry of the new generation copies the number in the row, so `previous` refers to the upper bound after retune.
    expect(await harness.service.getTask(runId)).toMatchObject({ maxConcurrency: 2 });
    expect(await retune(harness, runId, 5)).toMatchObject({ ok: true, previous: 2 });
    await stop(harness, runId);
  });

  // The **end-to-end** half of the same contract: the live side is cast by launch's emit hook (toProgressPayload's
  // `run-caps-changed` branch), the cold side is cast by replayRunProgress. The two must be byte-for-byte equal - the live path only gives
  // `run-started` uses default concurrency and cold paths for each event. This difference is exactly what this use case wants to block.
  it("live and cold replay cast byte-for-byte identical payloads for the same run-caps-changed", async () => {
    const journal = new SweepableJournalStore();
    const harness = makeHarness({
      availableParallelism: TEN_CORES,
      hangActors: true,
      journal,
    });
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      maxConcurrency: 4,
      parentSessionId: HARNESS_PARENT_SESSION,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("retune-live-vs-cold"),
    });
    await vi.waitFor(() => {
      expect(harness.journal.getRun(runId)?.caps).toBeDefined();
    });
    expect(await retune(harness, runId, 2)).toMatchObject({ ok: true });
    await stop(harness, runId);

    const live = harness.runEvents.find(
      (event) => event.runId === runId && event.eventType === "run-caps-changed",
    );
    // Cold side: the same journal, new service (this process does not have an entry for this run, so it will be replayed).
    const cold = makeHarness({ availableParallelism: TEN_CORES, journal });
    const replayed = await cold.service.replayProgressForSession!({ excludeRunIds: new Set() });
    const coldEvent = replayed.find(
      (event) => event.runId === runId && event.eventType === "run-caps-changed",
    );

    expect(live).toBeDefined();
    expect(coldEvent).toEqual(live);
  });

  // Contract of cold replay: same casting chain, same default concurrency, so `run-caps-changed` is byte-for-byte equal before and after restart.
  it("Cold replay casts the same concurrencyCeiling to run-caps-changed", async () => {
    const journal = new SweepableJournalStore();
    preloadRun(journal, {
      runId: "dwfrun-retuned",
      parentSessionId: HARNESS_PARENT_SESSION,
      scriptText: TYPED_SCRIPT,
      status: "stopped",
      stopReason: "user",
      caps: { maxConcurrency: 2 },
    });
    journal.appendEvent("dwfrun-retuned", {
      type: "run-started",
      caps: { maxConcurrency: 4 },
    } as never);
    journal.appendEvent("dwfrun-retuned", {
      type: "run-caps-changed",
      runId: "dwfrun-retuned",
      caps: { maxConcurrency: 2 },
      previous: { maxConcurrency: 4 },
    } as never);

    const harness = makeHarness({ availableParallelism: TEN_CORES, journal });
    const replayed = await harness.service.replayProgressForSession!({ excludeRunIds: new Set() });
    const changed = replayed.find((event) => event.eventType === "run-caps-changed");
    expect(changed?.payload).toEqual({
      runId: "dwfrun-retuned",
      caps: { maxConcurrency: 2 },
      previous: { maxConcurrency: 4 },
      concurrencyCeiling: DEFAULT_OF_TEN_CORES,
    });
  });
});

// ── End-to-end: true AmendWorkflow tool → true run service → true engine → journal / event ─────────────
// docs/dynamic-workflow/launch.md "Changing only the parallelism of a live run". The group above
// Assert directly to the service, and the use case on the core side replaces the port with a stub - there is nothing between the two seams to prove them
// It really fits. This group strings together the tool executor, resolveInput routing, handler, port, engine and journal.
//
// **What is true**: Tool registry and executor, AmendWorkflow's resolveInput/permission step/handler,
// `createDynamicWorkflowRunService`, engine and scheduler, driver, journal row and event flow, progress load.
// **Which are substitutes**: actor's model adapter (`hangActors`: generateText never resolves, so three ask
// Stably parked on the fly), and concurrency detection (fixed 10 cores → default concurrency 8).
//
// **Not valid here**: To allow the sub-agent to actually issue the "next turn step" requires a fake model that can be externally toggled. This harness
// The scriptable adapter doesn't give that control point. The seat gate half is used by workflow-driver-seat-gate.test.ts
// Manager + real driver certificate (lower 4→1 parking, FIFO release, no parking on the east and west side, no seat vacancy when canceled); the certificates in this group are
// "One call of the tool really changed the upper bound to the engine and journal, and not a single flying ask was touched."
describe("dynamic workflow run service — AmendWorkflow retune in place (end-to-end)", () => {
  const TEN_CORES = () => 10;
  const DEFAULT_OF_TEN_CORES = 8;

  /**Three sub-agents are flying at the same time: To lower the upper limit, there must be "those beyond" to be able to speak. */
  const THREE_PARALLEL_SCRIPT = [
    "interface Answer { text: string }",
    'const one = agent("one");',
    'const two = agent("two");',
    'const three = agent("three");',
    "const [a, b, c] = await Promise.all([",
    '  one.ask<Answer>("first"),',
    '  two.ask<Answer>("second"),',
    '  three.ask<Answer>("third"),',
    "]);",
    "return `${a.text}|${b.text}|${c.text}`;",
  ].join("\n");

  interface AmendOutcome {
    success: boolean;
    message: string;
    output: { response: string; diagnostics?: unknown[]; retuned?: Record<string, unknown> };
  }

  it("Only one call with max_concurrency: the same run is changed to low in place, and ask is kept flying.", async () => {
    const journal = new SweepableJournalStore();
    const sessionId = createSessionId("retune-e2e");
    const harness = makeHarness({
      availableParallelism: TEN_CORES,
      hangActors: true,
      journal,
      parentSessionId: sessionId,
    });
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      parentSessionId: sessionId,
      scriptText: THREE_PARALLEL_SCRIPT,
      trace: traceFor("retune-e2e"),
    });
    // All three asks have been dispatched and are stuck in the model request; run starts with default concurrency (max_concurrency was not given when submitting).
    await vi.waitFor(() => {
      expect(
        journal
          .listNodes(runId, { kinds: "all", withResult: true })
          .filter((node) => node.status === "running"),
      ).toHaveLength(3);
    });
    expect(journal.getRun(runId)?.caps.maxConcurrency).toBe(DEFAULT_OF_TEN_CORES);
    const runsBefore = journal.listRunsByParentSession(sessionId, 50).length;

    // ————True Tool Actuator————
    const registry = createToolRegistry();
    const amendEntry = builtInTools.find((entry) => entry.metadata.name === "AmendWorkflow");
    expect(amendEntry).toBeDefined();
    registry.register(amendEntry!);
    const turnId = createTurnId("retune-e2e");
    const traceContext = createRootTraceContext({ sessionId, turnId });
    const permissionAsks: unknown[] = [];
    const executor = createToolExecutor({
      emitEvent: async () => {},
      dynamicWorkflowRunPort: harness.service,
      mode: "build",
      permissionBroker: {
        async requestPermission(request) {
          permissionAsks.push(request);
          return { decision: "allow" as const };
        },
      },
      permissionService: new PermissionService(defaultPermissionConfig),
      registry,
      sessionId,
      turnId,
      traceContext,
      workingDirectory: TEST_CWD,
    });
    const amend = async (maxConcurrency: number | null): Promise<AmendOutcome> => {
      const result = await executor.execute(
        {
          id: createToolCallId(`retune-e2e-${String(maxConcurrency)}`),
          input: { max_concurrency: maxConcurrency, run_id: runId },
          name: "AmendWorkflow",
        },
        { traceContext },
      );
      return {
        success: result.success,
        message: String(result.error?.message ?? ""),
        output: result.output as AmendOutcome["output"],
      };
    };

    // ——— 1. Press down to 1 ———
    const lowered = await amend(1);
    expect(lowered.success).toBe(true);
    expect(lowered.output.response).toBe(
      `Applied to the running run ${runId}; at most 1 subagent runs at once. ` +
        `Run ${runId} keeps running under it: nothing was stopped and no new run was started.`,
    );
    expect(lowered.output.retuned).toEqual({
      runId,
      maxConcurrency: 1,
      previous: DEFAULT_OF_TEN_CORES,
      defaultConcurrency: DEFAULT_OF_TEN_CORES,
    });
    // Not a revision: no background tasks, no build artifacts, no diagnostics.
    expect(lowered.output).not.toHaveProperty("backgroundTaskId");
    expect(lowered.output).not.toHaveProperty("status");
    expect(lowered.output).not.toHaveProperty("causalityGraph");
    expect(lowered.output.diagnostics).toEqual([]);
    // This session's own on-the-fly run: the confirmation window should not pop up (attribution rules of docs/dynamic-workflow/launch.md).
    expect(permissionAsks).toEqual([]);

    // Same run, no successors, no one superseded.
    expect(journal.listRunsByParentSession(sessionId, 50)).toHaveLength(runsBefore);
    const row = journal.getRun(runId);
    expect(row?.status).toBe("running");
    expect(row?.supersededBy).toBeUndefined();
    expect(row?.caps.maxConcurrency).toBe(1);
    expect(harness.runEvents.filter((event) => event.eventType === "run-settled")).toEqual([]);

    // Exactly one run-caps-changed, with the default concurrency set by the host.
    const changed = harness.runEvents.filter(
      (event) => event.runId === runId && event.eventType === "run-caps-changed",
    );
    expect(changed).toHaveLength(1);
    expect(changed[0]?.payload).toEqual({
      runId,
      caps: { maxConcurrency: 1 },
      previous: { maxConcurrency: DEFAULT_OF_TEN_CORES },
      concurrencyCeiling: DEFAULT_OF_TEN_CORES,
    });

    // The snapshot immediately reports the new value (`AmendWorkflow`'s resolveInput determines "what to use" and reads it). Interview for details
    // `GetWorkflowRun` reads the same `runConcurrencyField`, and the value comes from the line caps asserted below;
    // The journal that needs to be read with introspection query is covered by the "getRunDetail with maxConcurrency" set of this file.
    expect(await harness.service.getTask(runId)).toMatchObject({ maxConcurrency: 1 });

    // None of the three flying asks has been stopped: OK or running, not a single node-settled one.
    expect(
      journal
        .listNodes(runId, { kinds: "all", withResult: true })
        .filter((node) => node.status === "running"),
    ).toHaveLength(3);
    expect(
      harness.runEvents.filter(
        (event) => event.runId === runId && event.eventType === "node-settled",
      ),
    ).toEqual([]);

    // ——— 2. The same value again ———
    const again = await amend(1);
    expect(again.success).toBe(false);
    expect(again.message.startsWith("workflow_retune_unchanged:")).toBe(true);
    expect(again.message).toContain(runId);
    // Rejection has zero side effects: no action is taken, and there is no second event.
    expect(journal.getRun(runId)?.caps.maxConcurrency).toBe(1);
    expect(
      harness.runEvents.filter(
        (event) => event.runId === runId && event.eventType === "run-caps-changed",
      ),
    ).toHaveLength(1);

    // ———— 3. null returns to default concurrency ————
    const raised = await amend(null);
    expect(raised.success).toBe(true);
    expect(raised.output.response).toBe(
      `Applied to the running run ${runId}; at most ${DEFAULT_OF_TEN_CORES} subagents run at once ` +
        `(the default). ` +
        `Run ${runId} keeps running under it: nothing was stopped and no new run was started.`,
    );
    expect(journal.getRun(runId)?.caps.maxConcurrency).toBe(DEFAULT_OF_TEN_CORES);
    // Return to the default concurrency ⇒ Remove the entire field when reading ("nothing means absence").
    const snapshot = await harness.service.getTask(runId);
    expect("maxConcurrency" in snapshot!).toBe(false);
    expect(
      harness.runEvents.filter(
        (event) => event.runId === runId && event.eventType === "run-caps-changed",
      ),
    ).toHaveLength(2);

    // After three calls, run is still healthy and still owned by the service: it can be stopped as usual, and a recoverable stopped(user) is completed.
    expect(
      journal
        .listNodes(runId, { kinds: "all", withResult: true })
        .filter((node) => node.status === "running"),
    ).toHaveLength(3);
    expect(await harness.service.cancel(runId)).toBe(true);
    await settle(harness, runId);
    expect(journal.getRun(runId)).toMatchObject({ status: "stopped", stopReason: "user" });
    expect(journal.listRunsByParentSession(sessionId, 50)).toHaveLength(runsBefore);
  });
});

// ── Subagent model of this run (docs/dynamic-workflow/launch.md)─────────────────────────────
// `subagent_model` only describes which model the **subagent** runs on. The main agent is still on the session model. This set
// "Request → normalized into canonical string → recorded in journal event run-launched → two reads → run-started payload →
// actor runtime factory" the whole way is nailed. Absent means that the subagent runs on the session model, and the keys everywhere do not appear.
//
// The landing point is an event rather than a column (the user decides not to migrate): live with the launch anchor and stage table `run-launched`,
// It is only written once in the life of the build run, and the host reads it back from the event header.
describe("dynamic workflow run service — subagent model for this run", () => {
  /** Selection with levels: `$level` is part of the selection, and the specification string must carry it through the entire process. */
  const FLASH: ModelSelection = {
    providerId: "acme",
    modelId: "glm-5.3-flash",
    options: { reasoningLevel: "high" },
  };
  const FLASH_CANONICAL = "acme/glm-5.3-flash$high";
  /** Selection without gears: the canonical string therefore has only two segments. */
  const HAIKU: ModelSelection = { providerId: "anthropic", modelId: "haiku" };

  /** The `run-launched` event of this run: the subagent model lives here (there is no such column on dwf_run). */
  const launchedOf = (harness: Harness, runId: string): RunEvent | undefined =>
    harness.journal
      .listEvents(runId, { types: "all", reportItems: "all" })
      .map((stored) => stored.event)
      .find((event) => event.type === "run-launched");

  const subagentModelOf = (harness: Harness, runId: string): string | undefined => {
    const launched = launchedOf(harness, runId);
    return launched?.type === "run-launched" ? launched.subagentModel : undefined;
  };

  it("submit records the standard picker string into run-launched (including reasoning gear), but there is no such fact on the line", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      subagentModel: FLASH,
      trace: traceFor("subagent-model-submit"),
    });
    await settle(harness, runId);

    expect(subagentModelOf(harness, runId)).toBe(FLASH_CANONICAL);
    // Zero SQL: There is no such fact on the record line, and the event will be processed on the reading side (the user decides not to migrate).
    expect("subagentModel" in harness.journal.getRun(runId)!).toBe(false);
  });

  it("Selections without gears are recorded as two segments; if not set, the entire key is absent (not undefined)", async () => {
    const harness = makeHarness();
    const levelled = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      subagentModel: HAIKU,
      trace: traceFor("subagent-model-two-part"),
    });
    await settle(harness, levelled);
    expect(subagentModelOf(harness, levelled)).toBe("anthropic/haiku");

    const plain = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("subagent-model-absent"),
    });
    await settle(harness, plain);
    // The key is absent instead of `undefined`: the reader determines whether this run has set up a subagent model based on "presence".
    expect("subagentModel" in launchedOf(harness, plain)!).toBe(false);
  });

  it("Snapshot and details give the same specification string; if not set, neither reading surface will have this key.", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ journal });
      const chosen = await submitRun(harness, {
        cwd: projectCwd,
        parentSessionId: HARNESS_PARENT_SESSION,
        scriptText: TYPED_SCRIPT,
        subagentModel: FLASH,
        trace: traceFor("subagent-model-read-set"),
      });
      await settle(harness, chosen);
      const plain = await submitRun(harness, {
        cwd: projectCwd,
        parentSessionId: HARNESS_PARENT_SESSION,
        scriptText: TYPED_SCRIPT,
        trace: traceFor("subagent-model-read-absent"),
      });
      await settle(harness, plain);

      const introspection = introspectionOf(harness);
      expect(await harness.service.getTask(chosen)).toMatchObject({
        subagentModel: FLASH_CANONICAL,
      });
      expect(await introspection.getRunDetail(chosen)).toMatchObject({
        subagentModel: FLASH_CANONICAL,
      });

      const snapshot = await harness.service.getTask(plain);
      expect("subagentModel" in snapshot!).toBe(false);
      const detail = await introspection.getRunDetail(plain);
      expect("subagentModel" in detail!).toBe(false);

      // List rows without: Same as concurrency upper bounds - rarely set fields should not widen every row of the enumeration surface.
      const { runs } = await introspection.listRuns({ cwd: projectCwd, limit: 20 });
      expect(runs).toHaveLength(2);
      for (const row of runs) expect("subagentModel" in row).toBe(false);

      // Restart (new service, empty registry, same journal): the memory copy is gone, and the two reading surfaces can only be read from
      // `run-launched` event readback - This assertion is evidence that "zero SQL can also be cold read".
      const cold = makeHarness({ journal });
      const coldIntrospection = introspectionOf(cold);
      expect(await cold.service.getTask(chosen)).toMatchObject({
        subagentModel: FLASH_CANONICAL,
      });
      expect(await coldIntrospection.getRunDetail(chosen)).toMatchObject({
        subagentModel: FLASH_CANONICAL,
      });
      expect("subagentModel" in (await cold.service.getTask(plain))!).toBe(false);
      expect("subagentModel" in (await coldIntrospection.getRunDetail(plain))!).toBe(false);
    });
  });

  // Gap (submit has returned, dwf_run line has not yet been completed): `AmendWorkflow`'s resolveInput read snapshot judgment "inherited"
  // What", and revising a fledgling run falls right in here. A copy of the registry must be the same as the answer after the line is dropped.
  it("The snapshots and details in the gap read the registry copy, and the answer is the same as after the execution.", async () => {
    await withSqliteJournal(async (real) => {
      const hidden = new Set<string>();
      const journal = hideRunsFromReads(real, hidden);
      const harness = makeHarness({ hangActors: true, journal });

      const runId = await submitRun(harness, {
        cwd: projectCwd,
        parentSessionId: HARNESS_PARENT_SESSION,
        scriptText: TYPED_SCRIPT,
        subagentModel: FLASH,
        trace: traceFor("subagent-model-gap"),
      });
      hidden.add(runId);

      expect(await harness.service.getTask(runId)).toMatchObject({
        subagentModel: FLASH_CANONICAL,
      });
      expect(await introspectionOf(harness).getRunDetail(runId)).toMatchObject({
        subagentModel: FLASH_CANONICAL,
      });

      hidden.delete(runId);
      await vi.waitFor(async () => {
        expect(await introspectionOf(harness).getRunDetail(runId)).toMatchObject({
          subagentModel: FLASH_CANONICAL,
        });
      });

      await harness.service.cancel(runId);
      await settle(harness, runId);
    });
  });

  it("amend uses the value in the request and never inherits the predecessor (three-state normalization is at the tool layer)", async () => {
    const harness = makeHarness({ hangActors: true });
    const predecessor = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      subagentModel: FLASH,
      trace: traceFor("subagent-model-amend-a"),
    });
    await vi.waitFor(() => {
      expect(subagentModelOf(harness, predecessor)).toBe(FLASH_CANONICAL);
    });

    // Change a model: the successor will drop the new value.
    const amended = await amendRun(harness, {
      cwd: TEST_CWD,
      predecessorRunId: predecessor,
      scriptText: TYPED_SCRIPT,
      subagentModel: HAIKU,
      trace: traceFor("subagent-model-amend-b"),
    });
    await vi.waitFor(() => {
      expect(subagentModelOf(harness, amended.runId)).toBe("anthropic/haiku");
    });
    expect(await harness.service.cancel(amended.runId)).toBe(true);
    await settle(harness, amended.runId);

    // Same predecessor, this time without fields: successor returns to session model (absent ≠ inherits FLASH from predecessor). If the port is here
    // Once inherited, the `null` ("return to the session model") in the tool surface will never reach the stage of being dropped.
    const cleared = await amendRun(harness, {
      cwd: TEST_CWD,
      predecessorRunId: predecessor,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("subagent-model-amend-c"),
    });
    await vi.waitFor(() => {
      expect(launchedOf(harness, cleared.runId)).toBeDefined();
    });
    expect("subagentModel" in launchedOf(harness, cleared.runId)!).toBe(false);
    expect(await harness.service.cancel(cleared.runId)).toBe(true);
    await settle(harness, cleared.runId);
  });

  it("run-started payload with subagentModel, parallel to concurrencyCeiling; if not set, it will not be output", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      subagentModel: FLASH,
      trace: traceFor("subagent-model-payload"),
    });
    await settle(harness, runId);

    const started = harness.runEvents.find(
      (event) => event.runId === runId && event.eventType === "run-started",
    );
    expect(started?.payload).toMatchObject({ subagentModel: FLASH_CANONICAL });

    const plain = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("subagent-model-payload-absent"),
    });
    await settle(harness, plain);
    const plainStarted = harness.runEvents.find(
      (event) => event.runId === plain && event.eventType === "run-started",
    );
    expect("subagentModel" in plainStarted!.payload).toBe(false);
  });

  it("The actor runtime factory gets the entire selection (including gears) returned by the parsing, and is absent when not set.", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      subagentModel: FLASH,
      trace: traceFor("subagent-model-factory"),
    });
    await settle(harness, runId);

    // The factory collects structured choices instead of the string: the pin only remembers two segments of identity, and the gear can only go from here.
    expect(harness.actorRuntimeInputs.at(-1)?.runSubagentModel).toEqual(FLASH);

    const plain = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("subagent-model-factory-absent"),
    });
    await settle(harness, plain);
    expect("runSubagentModel" in harness.actorRuntimeInputs.at(-1)!).toBe(false);
  });

  it("resume reads back the selection from the run-launched event, passes it to the factory and copies it into the registry entry", async () => {
    // resume follows the one written down, and follows the same rule as caps / args: the identity of a run includes the model on which it is run.
    const harness = makeHarness({ hangActors: true });
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      subagentModel: FLASH,
      trace: traceFor("subagent-model-resume"),
    });
    await vi.waitFor(() => {
      expect(harness.actorRuntimeInputs).toHaveLength(1);
    });
    expect(await harness.service.cancel(runId)).toBe(true);
    await settle(harness, runId);

    const resumed = await harness.service.resume!(runId);
    expect(resumed).toMatchObject({ ok: true, runId });
    await vi.waitFor(() => {
      expect(harness.actorRuntimeInputs.length).toBeGreaterThan(1);
    });
    // The factory input of the resume life: the entire selection is returned (the gear is not lost), but the resume entry does not have this formal parameter at all.
    expect(harness.actorRuntimeInputs.at(-1)?.runSubagentModel).toEqual(FLASH);

    // The entry for the continuation of that life also carries this choice, so there is only one rule left for reading: if there is an entry, read the entry, and only if you are cold
    // Go scan the event header. Spy is evidence of this rule - the model is obtained in a snapshot, but no listEvents are sent.
    const listEvents = vi.spyOn(harness.journal, "listEvents");
    expect(await harness.service.getTask(runId)).toMatchObject({
      subagentModel: FLASH_CANONICAL,
    });
    expect(listEvents).not.toHaveBeenCalled();
    listEvents.mockRestore();

    expect(await harness.service.cancel(runId)).toBe(true);
    await settle(harness, runId);
  });

  it("amend with subagentModel: the run selection overrides the pin inherited from the predecessor, and the resolved_model of the new run remembers the new selection.", async () => {
    // Regression use case (2026-09-17 testfield, dwf-assets/workflow-subagent-model-precedence-brief.md):
    // The precursor's subagent runs on the pin; AmendWorkflow takes `subagent_model` to change the model, run-launched notes the new selection,
    // The confirmation window says "Subagents run on Z", but the driver still presses the pin to create a session - every continued subagent with a live job
    // Running the wrong model. Omission means inheritance, explicit value means substitution: pin only respects the implicit default when no run is selected.
    const tempRoot = await mkdtemp(join(tmpdir(), "pixcode-dwf-amend-model-"));
    const store = await createSqliteSessionStore({ dbPath: join(tempRoot, "session.sqlite") });
    const journal = new SweepableJournalStore();
    try {
      // Precursor: worker, both questions are live, session and boundary are really in the library - the second question is different during revision, the first question is regarded as completed prefix
      // Let the seed be transcribed on the import table, and the pin will be inherited from the seed (seq 0 means different actors have no prefix and no seed).
      const before = makeHarness({
        actorScripts: {
          "actor#1@1": [
            { kind: "submit", result: { text: "one" } },
            { kind: "submit", result: { text: "two" } },
          ],
        },
        journal,
        sessionStore: store as never,
      });
      const runA = await submitRun(before, {
        cwd: TEST_CWD,
        scriptText: amendScript("second question"),
        trace: traceFor("subagent-model-over-pin-a"),
      });
      await settle(before, runA);

      // Precursor workers run on the session model. Change its record to sentinel so that pin ≠ session model ≠ this selection——
      // The three sources are different in pairs, and "who wins" is the fact that can be asserted.
      const workerRow = journal.getActor(runA, "actor#1", 1)!;
      expect(workerRow.resolvedModel).toBe("test/default-runtime-model");
      journal.putActor({ ...workerRow, resolvedModel: "pinned/from-predecessor" });

      // Revision: Only the second question is changed and a new sub-agent model is given.
      const after = makeHarness({
        actorScripts: { "actor#1@1": [{ kind: "submit", result: { text: "revised" } }] },
        journal,
        sessionStore: store as never,
      });
      const amended = await amendRun(after, {
        cwd: TEST_CWD,
        predecessorRunId: runA,
        scriptText: amendScript("second question, revised"),
        subagentModel: HAIKU,
        trace: traceFor("subagent-model-over-pin-b"),
      });
      await settle(after, amended.runId);
      expect((await after.service.getTask(amended.runId))?.output).toBe("one|revised|0");

      // The worker only established one session on the different issue, and the factory got the inherited pin and the selection of this run at the same time - both were present.
      // It is the priority that is asserted rather than the absence of one party.
      expect(after.actorRuntimeInputs).toHaveLength(1);
      expect(after.actorRuntimeInputs[0]).toMatchObject({
        pinnedModel: "pinned/from-predecessor",
        runSubagentModel: HAIKU,
      });
      // Regression point: The new run's own record writes the run selection (the pin was read here before the repair).
      expect(journal.getActor(amended.runId, "actor#1", 1)?.resolvedModel).toBe("anthropic/haiku");
      // The predecessor's record does not change one byte: lineage therefore retains the history of "changing models", and nothing is silent.
      expect(journal.getActor(runA, "actor#1", 1)?.resolvedModel).toBe("pinned/from-predecessor");
    } finally {
      store.close();
      await rm(tempRoot, { force: true, recursive: true });
    }
  });
});

// ── Models of script names (docs/dynamic-workflow/launch.md "Models the script names")─────────────
// Persona's `model` name → Binding table on run-launched → Look up the table when creating a session, override run's sub-agent model →
// dwf_actor.resolved_model Note which one is actually used. resume reads back the same table from the same event.
describe("dynamic workflow run service — model named by script", () => {
  const LIGHT: ModelSelection = { providerId: "acme", modelId: "GLM-5.3-Flash" };
  const STRONG: ModelSelection = {
    providerId: "acme",
    modelId: "GLM-5.3",
    options: { reasoningLevel: "high" },
  };
  const RUN_DEFAULT: ModelSelection = { providerId: "anthropic", modelId: "haiku" };
  const ROUTED_SCRIPT = [
    "interface Answer { text: string }",
    'const MODELS = { light: model("GLM-5.3-Flash"), strong: model("GLM-5.3$high") };',
    'const judge = await agent("Reviewer", { model: MODELS.light }).ask<Answer>("judge");',
    'const writer = await agent("Writer", { model: MODELS.strong }).ask<Answer>("write");',
    'const plain = await agent("Bystander").ask<Answer>("watch");',
    'return [judge.text, writer.text, plain.text].join(",");',
  ].join("\n");

  const launchedOf = (harness: Harness, runId: string): RunEvent | undefined =>
    harness.journal
      .listEvents(runId, { types: "all", reportItems: "all" })
      .map((stored) => stored.event)
      .find((event) => event.type === "run-launched");

  it("Each sub-agent runs on the model named by its own persona, overriding the sub-agent model run; those not named will still run on the run model.", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: ROUTED_SCRIPT,
      subagentModel: RUN_DEFAULT,
      modelBindings: { "GLM-5.3-Flash": LIGHT, "GLM-5.3$high": STRONG },
      trace: traceFor("script-models-routed"),
    });
    await settle(harness, runId);
    expect((await harness.service.getTask(runId))?.runStatus).toBe("completed");

    const launched = launchedOf(harness, runId);
    expect(launched).toMatchObject({
      modelBindings: {
        "GLM-5.3-Flash": "acme/GLM-5.3-Flash",
        "GLM-5.3$high": "acme/GLM-5.3$high",
      },
    });
    // The factory receives the entire selection (including gears), and subagents that do not name models do not have this key.
    const byActor = new Map(
      harness.actorRuntimeInputs.map((input) => [refToString(input.actor), input]),
    );
    expect(byActor.get("actor#1@1")?.actorModel).toEqual(LIGHT);
    expect(byActor.get("actor#2@1")?.actorModel).toEqual(STRONG);
    expect("actorModel" in byActor.get("actor#3@1")!).toBe(false);
    // What is dropped is the one actually obtained by runtime: persona's model overwhelms run's subagent model.
    expect(harness.journal.getActor(runId, "actor#1", 1)?.resolvedModel).toBe(
      "acme/GLM-5.3-Flash",
    );
    expect(harness.journal.getActor(runId, "actor#2", 1)?.resolvedModel).toBe("acme/GLM-5.3");
    expect(harness.journal.getActor(runId, "actor#3", 1)?.resolvedModel).toBe("anthropic/haiku");
    // Persona records the name written verbatim in the script (ModelRef has been erased into the name in lowering).
    expect(harness.journal.getActor(runId, "actor#2", 1)?.persona).toMatchObject({
      model: "GLM-5.3$high",
    });
  });

  it("The actor-created payload derives the canonical model string of the subagent; if the model is not named, it will not be included.", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: ROUTED_SCRIPT,
      modelBindings: { "GLM-5.3-Flash": LIGHT, "GLM-5.3$high": STRONG },
      trace: traceFor("script-models-payload"),
    });
    await settle(harness, runId);
    const created = harness.runEvents.filter(
      (event) => event.runId === runId && event.eventType === "actor-created",
    );
    expect(created.map((event) => event.payload.model)).toEqual([
      "acme/GLM-5.3-Flash",
      "acme/GLM-5.3$high",
      undefined,
    ]);
    expect("model" in created[2]!.payload).toBe(false);
    // Dispatching repeated birth facts: the engine takes the persona's name (actorPersonaModel), the host derives the specification string (actorModel),
    // When reading data, it builds the subagent and model of the table that is retrieved during dispatch.
    const dispatched = harness.runEvents.filter(
      (event) =>
        event.runId === runId &&
        event.eventType === "node-dispatched" &&
        event.payload.kind === "ask",
    );
    expect(
      dispatched.map((event) => [event.payload.actorPersonaModel, event.payload.actorModel]),
    ).toEqual([
      ["GLM-5.3-Flash", "acme/GLM-5.3-Flash"],
      ["GLM-5.3$high", "acme/GLM-5.3$high"],
      [undefined, undefined],
    ]);
  });

  it("Binding names that are not in the table (only bypassing 9010 assertions can be done) makes that question fail with a DriverError and does not fall back to another model", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: [
        "interface Answer { text: string }",
        'const name = "GLM-9" as unknown as ModelRef;',
        'const a = await agent("Reviewer", { model: name }).ask<Answer>("judge");',
        "return a.text;",
      ].join("\n"),
      subagentModel: RUN_DEFAULT,
      trace: traceFor("script-models-unbound"),
    });
    await settle(harness, runId);
    const snapshot = await harness.service.getTask(runId);
    expect(snapshot?.runStatus).toBe("errored");
    expect(JSON.stringify(snapshot)).toContain('\\"GLM-9\\"');
    expect(harness.actorRuntimeInputs).toHaveLength(0);
  });

  const TABLE = { "GLM-5.3-Flash": "acme/GLM-5.3-Flash", "GLM-5.3$high": "acme/GLM-5.3$high" };

  it("Snapshots and details bring out the binding table: hot path reading entries, cold path scanning event headers", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ journal });
      const runId = await submitRun(harness, {
        cwd: projectCwd,
        parentSessionId: HARNESS_PARENT_SESSION,
        scriptText: ROUTED_SCRIPT,
        modelBindings: { "GLM-5.3-Flash": LIGHT, "GLM-5.3$high": STRONG },
        trace: traceFor("script-models-read"),
      });
      await settle(harness, runId);
      expect(await harness.service.getTask(runId)).toMatchObject({ modelBindings: TABLE });
      expect(await introspectionOf(harness).getRunDetail(runId)).toMatchObject({
        modelBindings: TABLE,
      });
      // Cold row (another process, no entries): read back the same table from run-launched.
      const cold = makeHarness({ journal });
      expect(await cold.service.getTask(runId)).toMatchObject({ modelBindings: TABLE });
      expect(await introspectionOf(cold).getRunDetail(runId)).toMatchObject({
        modelBindings: TABLE,
      });
    });
  });

  it("resume reads back the same table from run-launched to the factory and copies the registry entries", async () => {
    const harness = makeHarness({ hangActors: true });
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: ROUTED_SCRIPT,
      modelBindings: { "GLM-5.3-Flash": LIGHT, "GLM-5.3$high": STRONG },
      trace: traceFor("script-models-resume"),
    });
    await vi.waitFor(() => {
      expect(harness.actorRuntimeInputs).toHaveLength(1);
    });
    expect(await harness.service.cancel(runId)).toBe(true);
    await settle(harness, runId);

    const resumed = await harness.service.resume!(runId);
    expect(resumed).toMatchObject({ ok: true, runId });
    await vi.waitFor(() => {
      expect(harness.actorRuntimeInputs.length).toBeGreaterThan(1);
    });
    expect(harness.actorRuntimeInputs.at(-1)?.actorModel).toEqual(LIGHT);
    expect(await harness.service.getTask(runId)).toMatchObject({ modelBindings: TABLE });
    expect(await harness.service.cancel(runId)).toBe(true);
    await settle(harness, runId);
  });

  it("Run without naming the model: events, snapshots, loads, and factory inputs do not have these keys", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("script-models-absent"),
    });
    await settle(harness, runId);
    expect("modelBindings" in launchedOf(harness, runId)!).toBe(false);
    expect("modelBindings" in (await harness.service.getTask(runId))!).toBe(false);
    expect("actorModel" in harness.actorRuntimeInputs.at(-1)!).toBe(false);
  });
});

// ── Permission mode of this run subagent (docs/dynamic-workflow/launch.md "Permissions inside a run")──
// When running, record the permission mode of the initiated session into `run-launched.subagentPermissionMode`, and resume from the same entry.
// The event is read back; this run will not be changed no matter how the mode is changed after the session. plan is not carried into run.
describe("dynamic workflow run service — Permission mode for this run subagent", () => {
  const launchedOf = (harness: Harness, runId: string): RunEvent | undefined =>
    harness.journal
      .listEvents(runId, { types: "all", reportItems: "all" })
      .map((stored) => stored.event)
      .find((event) => event.type === "run-launched");

  it("The mode that initiated the session is recorded as is and given to the actor factory; the old plan value is recorded as build", async () => {
    let mode: CollaborationMode = "guarded";
    const harness = makeHarness({ permissionMode: () => mode });
    const cases: ReadonlyArray<readonly [CollaborationMode, string]> = [
      ["guarded", "guarded"],
      ["build", "build"],
      ["edit", "edit"],
      ["yolo", "yolo"],
      ["auto", "auto"],
      ["plan", "build"],
    ];
    for (const [sessionMode, recorded] of cases) {
      mode = sessionMode;
      const runId = await submitRun(harness, {
        cwd: TEST_CWD,
        scriptText: TYPED_SCRIPT,
        trace: traceFor(`permission-mode-${sessionMode}`),
      });
      await settle(harness, runId);
      expect(launchedOf(harness, runId)).toMatchObject({ subagentPermissionMode: recorded });
      expect(harness.actorRuntimeInputs.at(-1)?.subagentPermissionMode).toBe(recorded);
      // Zero SQL: This fact is not present on the record row.
      expect("subagentPermissionMode" in harness.journal.getRun(runId)!).toBe(false);
    }
  });

  it("The host (CLI, test installation) that does not read in mode is still YOLO: the key is absent", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("permission-mode-unwired"),
    });
    await settle(harness, runId);
    expect("subagentPermissionMode" in launchedOf(harness, runId)!).toBe(false);
    expect("subagentPermissionMode" in harness.actorRuntimeInputs.at(-1)!).toBe(false);
  });

  it("resume is subject to run-launched: the session has been changed to yolo, and the resumed subagent is still guarded", async () => {
    let mode: CollaborationMode = "guarded";
    const harness = makeHarness({ hangActors: true, permissionMode: () => mode });
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("permission-mode-resume"),
    });
    await vi.waitFor(() => {
      expect(harness.actorRuntimeInputs).toHaveLength(1);
    });
    expect(await harness.service.cancel(runId)).toBe(true);
    await settle(harness, runId);

    mode = "yolo";
    const resumed = await harness.service.resume!(runId);
    expect(resumed).toMatchObject({ ok: true, runId });
    await vi.waitFor(() => {
      expect(harness.actorRuntimeInputs.length).toBeGreaterThan(1);
    });
    expect(harness.actorRuntimeInputs.at(-1)?.subagentPermissionMode).toBe("guarded");
    expect(await harness.service.cancel(runId)).toBe(true);
    await settle(harness, runId);
  });

  it("amend is the new run: the session mode at the moment of revision is taken, and the predecessor is not inherited.", async () => {
    let mode: CollaborationMode = "yolo";
    const harness = makeHarness({ hangActors: true, permissionMode: () => mode });
    const predecessor = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("permission-mode-amend-a"),
    });
    await vi.waitFor(() => {
      expect(launchedOf(harness, predecessor)).toBeDefined();
    });
    expect(launchedOf(harness, predecessor)).toMatchObject({ subagentPermissionMode: "yolo" });

    mode = "guarded";
    const guarded = await amendRun(harness, {
      cwd: TEST_CWD,
      predecessorRunId: predecessor,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("permission-mode-amend-b"),
    });
    await vi.waitFor(() => {
      expect(launchedOf(harness, guarded.runId)).toMatchObject({
        subagentPermissionMode: "guarded",
      });
    });

    mode = "build";
    const relaxed = await amendRun(harness, {
      cwd: TEST_CWD,
      predecessorRunId: guarded.runId,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("permission-mode-amend-c"),
    });
    await vi.waitFor(() => {
      expect(launchedOf(harness, relaxed.runId)).toBeDefined();
    });
    expect(launchedOf(harness, relaxed.runId)).toMatchObject({ subagentPermissionMode: "build" });
    expect(await harness.service.cancel(relaxed.runId)).toBe(true);
    await settle(harness, relaxed.runId);
  });
});

// ── The script file of this run (Provenance of "Script files" in docs/dynamic-workflow/launch.md)───────
// `scriptPath` records "which file this run script comes from", an absolute path. The same rules as the sub-agent model:
// Recorded once with `run-launched`, the engine does not read, zero SQL, and two reading surfaces are read back (there are entries to read, and cold scan event headers).
// The only difference is that it has no three-state: the revision will always be the file of the new script, and will never follow the predecessor-predecessor path.
// Point to the old script and use it to let the model edit a file that is no longer running next time.
describe("dynamic workflow run service — the script file for this run", () => {
  const DRAFT = "/repo/.pixcode/workflow-drafts/audit.dwf.ts";
  const REVISED = "/repo/.pixcode/workflow-drafts/audit-2.dwf.ts";

  const launchedOf = (harness: Harness, runId: string): RunEvent | undefined =>
    harness.journal
      .listEvents(runId, { types: "all", reportItems: "all" })
      .map((stored) => stored.event)
      .find((event) => event.type === "run-launched");

  const scriptPathOf = (harness: Harness, runId: string): string | undefined => {
    const launched = launchedOf(harness, runId);
    return launched?.type === "run-launched" ? launched.scriptPath : undefined;
  };

  it("submit records the absolute path into run-launched. There is no such fact on the line; if not given, the entire key is absent.", async () => {
    const harness = makeHarness();
    const withFile = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      scriptPath: DRAFT,
      trace: traceFor("script-path-submit"),
    });
    await settle(harness, withFile);
    expect(scriptPathOf(harness, withFile)).toBe(DRAFT);
    // Zero SQL: There is no such fact on the record line (the user decides not to migrate), and the reading side always takes the event.
    expect("scriptPath" in harness.journal.getRun(withFile)!).toBe(false);

    const without = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("script-path-submit-absent"),
    });
    await settle(harness, without);
    // The key is absent instead of `undefined`: the model decides which sentence to say next based on its presence or absence.
    expect("scriptPath" in launchedOf(harness, without)!).toBe(false);
  });

  it("The snapshot and details give the same absolute path; if not given, neither reading surface will have this key (still the same after cold restart)", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ journal });
      const withFile = await submitRun(harness, {
        cwd: projectCwd,
        parentSessionId: HARNESS_PARENT_SESSION,
        scriptText: TYPED_SCRIPT,
        scriptPath: DRAFT,
        trace: traceFor("script-path-read-set"),
      });
      await settle(harness, withFile);
      const without = await submitRun(harness, {
        cwd: projectCwd,
        parentSessionId: HARNESS_PARENT_SESSION,
        scriptText: TYPED_SCRIPT,
        trace: traceFor("script-path-read-absent"),
      });
      await settle(harness, without);

      const introspection = introspectionOf(harness);
      expect(await harness.service.getTask(withFile)).toMatchObject({ scriptPath: DRAFT });
      expect(await introspection.getRunDetail(withFile)).toMatchObject({ scriptPath: DRAFT });
      expect("scriptPath" in (await harness.service.getTask(without))!).toBe(false);
      expect("scriptPath" in (await introspection.getRunDetail(without))!).toBe(false);

      // The list row does not contain: Same as the subagent model and concurrency upper bound - only fields used by AmendWorkflow should not be
      // Each row of the enumeration face is widened.
      const { runs } = await introspection.listRuns({ cwd: projectCwd, limit: 20 });
      expect(runs).toHaveLength(2);
      for (const row of runs) expect("scriptPath" in row).toBe(false);

      // Restart (new service, empty registry, same journal): the memory copy is gone, and the two reading surfaces can only be read from
      // `run-launched` event readback - evidence of "cold reading can be done with zero SQL".
      const cold = makeHarness({ journal });
      const coldIntrospection = introspectionOf(cold);
      expect(await cold.service.getTask(withFile)).toMatchObject({ scriptPath: DRAFT });
      expect(await coldIntrospection.getRunDetail(withFile)).toMatchObject({ scriptPath: DRAFT });
      expect("scriptPath" in (await cold.service.getTask(without))!).toBe(false);
      expect("scriptPath" in (await coldIntrospection.getRunDetail(without))!).toBe(false);
    });
  });

  // Gap (submit has returned, dwf_run line has not yet fallen): Same argument as the subagent model - the registry copy must be
  // The same answer is given after the line is dropped.
  it("The snapshots and details in the gap read the registry copy, and the answer is the same as after the execution.", async () => {
    await withSqliteJournal(async (real) => {
      const hidden = new Set<string>();
      const journal = hideRunsFromReads(real, hidden);
      const harness = makeHarness({ hangActors: true, journal });

      const runId = await submitRun(harness, {
        cwd: projectCwd,
        parentSessionId: HARNESS_PARENT_SESSION,
        scriptText: TYPED_SCRIPT,
        scriptPath: DRAFT,
        trace: traceFor("script-path-gap"),
      });
      hidden.add(runId);

      expect(await harness.service.getTask(runId)).toMatchObject({ scriptPath: DRAFT });
      expect(await introspectionOf(harness).getRunDetail(runId)).toMatchObject({
        scriptPath: DRAFT,
      });

      hidden.delete(runId);
      await vi.waitFor(async () => {
        expect(await introspectionOf(harness).getRunDetail(runId)).toMatchObject({
          scriptPath: DRAFT,
        });
      });

      await harness.service.cancel(runId);
      await settle(harness, runId);
    });
  });

  it("amend uses the path in the request and will never inherit the predecessor (if you don't give it, you will be absent, not inherited)", async () => {
    const harness = makeHarness({ hangActors: true });
    const predecessor = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      scriptPath: DRAFT,
      trace: traceFor("script-path-amend-a"),
    });
    await vi.waitFor(() => {
      expect(scriptPathOf(harness, predecessor)).toBe(DRAFT);
    });

    const amended = await amendRun(harness, {
      cwd: TEST_CWD,
      predecessorRunId: predecessor,
      scriptText: TYPED_SCRIPT,
      scriptPath: REVISED,
      trace: traceFor("script-path-amend-b"),
    });
    await vi.waitFor(() => {
      expect(scriptPathOf(harness, amended.runId)).toBe(REVISED);
    });
    expect(await harness.service.cancel(amended.runId)).toBe(true);
    await settle(harness, amended.runId);

    // Same predecessor, this time without fields: successor has no files (absent ≠ inherits DRAFT from predecessor). The path of the predecessor points to
    // This is an old script. If the port is inherited once, the model will edit a file that is no longer running next time.
    const cleared = await amendRun(harness, {
      cwd: TEST_CWD,
      predecessorRunId: predecessor,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("script-path-amend-c"),
    });
    await vi.waitFor(() => {
      expect(launchedOf(harness, cleared.runId)).toBeDefined();
    });
    expect("scriptPath" in launchedOf(harness, cleared.runId)!).toBe(false);
    expect(await harness.service.cancel(cleared.runId)).toBe(true);
    await settle(harness, cleared.runId);
  });

  it("resume reads the entry from the run-launched event readback path: the reading interface is still \"read the entry if there is an entry\"", async () => {
    const harness = makeHarness({ hangActors: true });
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      scriptPath: DRAFT,
      trace: traceFor("script-path-resume"),
    });
    await vi.waitFor(() => {
      expect(harness.actorRuntimeInputs).toHaveLength(1);
    });
    expect(await harness.service.cancel(runId)).toBe(true);
    await settle(harness, runId);

    expect(await harness.service.resume!(runId)).toMatchObject({ ok: true, runId });
    await vi.waitFor(() => {
      expect(harness.actorRuntimeInputs.length).toBeGreaterThan(1);
    });

    // The entry for the continuation of that life brings this path (the resume entry does not have this formal parameter at all, and the only source is the event).
    // The spy is the evidence that "there is an entry to read the entry": the snapshot answers the path, but not a single listEvents is sent.
    const listEvents = vi.spyOn(harness.journal, "listEvents");
    expect(await harness.service.getTask(runId)).toMatchObject({ scriptPath: DRAFT });
    expect(listEvents).not.toHaveBeenCalled();
    listEvents.mockRestore();

    expect(await harness.service.cancel(runId)).toBe(true);
    await settle(harness, runId);
  });
});

describe("dynamic workflow run service — launch anchor (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md \"Token telemetry for subagents\")", () => {
  const anchoredEvents = (harness: Harness) =>
    harness.runEvents.filter(
      (event) => event.eventType === "actor-created" || event.eventType === "run-settled",
    );

  it("Active round hit → journal first run-launched and actor-created / run-settled payload with the same anchor point", async () => {
    const trace = traceFor("anchor-active");
    const harness = makeHarness({
      resolveLaunchInputId: (candidate) =>
        candidate.turnId === trace.turnId ? "launch-input-active" : undefined,
    });
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      parentSessionId: createSessionId("anchor-parent"),
      scriptText: TYPED_SCRIPT,
      toolCallId: "tool-anchor",
      trace,
    });
    await settle(harness, runId);

    const events = harness.journal.listEvents(runId, { types: "all", reportItems: "all" });
    expect(events.slice(0, 2).map((stored) => stored.event.type)).toEqual([
      "run-started",
      "run-launched",
    ]);
    expect(events[1]?.event).toMatchObject({
      inputId: "launch-input-active",
      toolCallId: "tool-anchor",
    });
    const anchored = anchoredEvents(harness);
    expect(anchored.map((event) => event.eventType)).toEqual(["actor-created", "run-settled"]);
    expect(anchored.every((event) => event.launchInputId === "launch-input-active")).toBe(true);
    // The remaining events do not take derived fields: the anchors are only needed at the two moments of belonging.
    expect(
      harness.runEvents
        .filter((event) => event.eventType === "node-queued")
        .every((event) => event.launchInputId === undefined),
    ).toBe(true);
  });

  it("The phaseNames of submit fall into run-launched (journal is the only copy, and cold replay is rebuilt for free)", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      launchInputId: "launch-input-phases",
      phaseNames: ["Research", "Write"],
      scriptText: TYPED_SCRIPT,
      trace: traceFor("anchor-phases"),
    });
    await settle(harness, runId);
    expect(
      harness.journal.listEvents(runId, { types: "all", reportItems: "all" })[1]?.event,
    ).toEqual({
      type: "run-launched",
      inputId: "launch-input-phases",
      phaseNames: ["Research", "Write"],
    });
  });

  it("The phaseAlongside of submit is in the same journal as the phase table (service only forwards, not processes)", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      launchInputId: "launch-input-alongside",
      phaseNames: ["A", "B", "C"],
      phaseAlongside: [[], [0], []],
      scriptText: TYPED_SCRIPT,
      trace: traceFor("anchor-alongside"),
    });
    await settle(harness, runId);
    expect(
      harness.journal.listEvents(runId, { types: "all", reportItems: "all" })[1]?.event,
    ).toEqual({
      type: "run-launched",
      inputId: "launch-input-alongside",
      phaseNames: ["A", "B", "C"],
      phaseAlongside: [[], [0], []],
    });
  });

  it("Explicit launchInputId (hub direct launch) takes precedence over activity wheel resolution", async () => {
    const harness = makeHarness({ resolveLaunchInputId: () => "active-should-lose" });
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      launchInputId: "launch-input-direct",
      scriptText: TYPED_SCRIPT,
      trace: traceFor("anchor-direct"),
    });
    await settle(harness, runId);
    expect(
      harness.journal.listEvents(runId, { types: "all", reportItems: "all" })[1]?.event,
    ).toMatchObject({
      inputId: "launch-input-direct",
    });
    expect(
      anchoredEvents(harness).every((event) => event.launchInputId === "launch-input-direct"),
    ).toBe(true);
  });

  it("No resolver and no explicit value → cast UUID v7 anchor", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("anchor-minted"),
    });
    await settle(harness, runId);
    const launched = harness.journal.listEvents(runId, { types: "all", reportItems: "all" })[1]
      ?.event;
    expect(launched?.type).toBe("run-launched");
    const inputId = launched?.type === "run-launched" ? launched.inputId : "";
    expect(inputId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u,
    );
    expect(anchoredEvents(harness).every((event) => event.launchInputId === inputId)).toBe(true);
  });
});

describe("dynamic workflow run service — wiring for product storage", () => {
  /** Record the fake store where the parameters are written (just text is required: the script is sent in markdown). */
  function recordingArtifactStore(): {
    store: ToolArtifactStorePort;
    writes: ToolArtifactWriteRequest[];
  } {
    const writes: ToolArtifactWriteRequest[] = [];
    return {
      writes,
      store: {
        writeToolResultArtifact: async (request) => {
          writes.push(request);
          return {
            id: "artifact-1",
            uri: "pixcode-artifact://harness/artifact-1",
            bytes: Buffer.byteLength(request.content, "utf8"),
            contentType: request.contentType ?? "text/plain",
            createdAt: new Date(0),
          };
        },
        readToolResultArtifact: async () => {
          throw new Error("readToolResultArtifact must not be touched by this case");
        },
      },
    };
  }

  it("The store is served via service → launch → driver. The session scope is the parent session of this service.", async () => {
    const { store, writes } = recordingArtifactStore();
    const harness = makeHarness({ artifactStore: store });

    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      parentSessionId: createSessionId("some-other-session"),
      scriptText: ARTIFACT_SCRIPT,
      trace: traceFor("artifact-wiring"),
    });
    await settle(harness, runId);

    expect(harness.journal.getRun(runId)?.status).toBe("completed");
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({
      // **The parent session of this service is not the optional parentSessionId in the submit request: both have the same value in production.
      // And only the former is required (the directory of which session the bytes are written into should not have undefined branches).
      sessionId: HARNESS_PARENT_SESSION,
      toolName: "CreateWorkflow",
      retention: "project",
      contentType: "text/markdown",
    });
    expect(String(writes[0]?.toolCallId)).toBe(`${runId}:artifact#1@1`);
  });

  it("In an assembly that does not connect to the store, the release is rejected with ArtifactStoreUnavailable and the run is settled as usual.", async () => {
    const harness = makeHarness();

    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      // The script catch rejects and hands over the error code as the result: this is exactly the spec's gating idiom.
      scriptText: [
        "let code = 'none';",
        'try { await artifact.markdown("summary", "# Conclusion"); }',
        "catch (error) { code = (error as { code?: string }).code ?? 'unknown'; }",
        "return code;",
      ].join("\n"),
      trace: traceFor("artifact-no-store"),
    });
    await settle(harness, runId);

    const snapshot = await harness.service.getTask(runId);
    expect(snapshot?.status).toBe("completed");
    expect(snapshot?.output).toBe("ArtifactStoreUnavailable");
  });
});

// ── Reading of user interface products (docs/dynamic-workflow/authoring.md "How the user sees them") ──────────────
// ⚠ Terminology: artifact = the output of a script published to **users** via `artifact.*`, not the `output` on the port
// (The top-level return value of the script is the same name as it is inside the engine).
//
// Three port methods: listArtifacts (list)/listArtifactItems (kanban access)/readArtifact (bytes).
// The authorization chain of readArtifact is the focus of this section: run belongs to this session ∧ journal has a completed line of this version ⇒
// Then take the ** uri on the ** line and read it in the store. Each negative example asserts that the store has not been touched even once.
describe("dynamic workflow run service — Reading interface of user interface products", () => {
  /** Fake store that records reading and writing; `readToolResultBinaryArtifact` returns the bytes it has written according to uri. */
  function readableArtifactStore(): {
    store: ToolArtifactStorePort;
    reads: string[];
  } {
    const bytesByUri = new Map<string, Uint8Array>();
    const reads: string[] = [];
    let next = 0;
    return {
      reads,
      store: {
        writeToolResultArtifact: async (request) => {
          next += 1;
          const uri = `pixcode-artifact://harness/artifact-${next}`;
          bytesByUri.set(uri, new TextEncoder().encode(request.content));
          return {
            id: `artifact-${next}`,
            uri,
            bytes: Buffer.byteLength(request.content, "utf8"),
            contentType: request.contentType ?? "text/plain",
            createdAt: new Date(0),
          };
        },
        readToolResultArtifact: async () => {
          throw new Error(
            "byte read-back must use readToolResultBinaryArtifact (a text read would corrupt office files)",
          );
        },
        readToolResultBinaryArtifact: async (request) => {
          reads.push(request.uri);
          const bytes = bytesByUri.get(request.uri);
          if (bytes === undefined) throw new Error(`unknown uri: ${request.uri}`);
          // Store Press the file name and push the contentType again, deliberately giving an **wrong**: journal must be used to read the page
          // The one on the record (the exact match contract for the UI dispatch renderer).
          return { uri: request.uri, bytes, contentType: "application/json" };
        },
      },
    };
  }

  /** Declare a Kanban board, feed it two tags report, and publish two versions of markdown. */
  const MIXED_SCRIPT = [
    'artifact.chart("perf", { x: { field: "round" }, y: { field: "ms" } });',
    'report({ round: 1, ms: 40 }, "perf");',
    'report({ round: 2, ms: 31 }, "perf");',
    "report({ untagged: true });",
    'await artifact.markdown("summary", "# version one");',
    'await artifact.markdown("summary", "# version two");',
    'return "done";',
  ].join("\n");

  async function runMixed(overrides: { parentSessionId?: SessionId } = {}) {
    const { store, reads } = readableArtifactStore();
    const harness = makeHarness({ artifactStore: store });
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      parentSessionId: overrides.parentSessionId ?? HARNESS_PARENT_SESSION,
      scriptText: MIXED_SCRIPT,
      trace: traceFor("artifact-reads"),
    });
    await settle(harness, runId);
    expect(harness.journal.getRun(runId)?.status).toBe("completed");
    return { harness, runId, reads };
  }

  it("listArtifacts is grouped by id, in ascending order of versions, and the latest version is taken at the top level; the Kanban board has itemCount, and the content product is always 0", async () => {
    const { harness, runId } = await runMixed();
    const artifacts = await harness.service.listArtifacts!(runId);

    expect(artifacts).toHaveLength(2);
    // Order = First appearance order: Kanban declares first, markdown publishes later.
    const [chart, summary] = artifacts!;
    // The report that is not tagged is not included in any product.
    expect(chart).toMatchObject({ id: "perf", kind: "chart", version: 1, itemCount: 2 });
    expect(chart?.versions).toHaveLength(1);
    expect(summary).toMatchObject({
      id: "summary",
      kind: "markdown",
      version: 2,
      contentType: "text/markdown",
      itemCount: 0,
    });
    expect(summary?.versions.map((entry) => entry.version)).toEqual([1, 2]);
  });

  it("listArtifactItems is paged in ascending order by sequence, afterSequence is strictly greater than, hasMore is determined by the storage layer", async () => {
    const { harness, runId } = await runMixed();
    const read = (page: { afterSequence?: number; limit: number }, artifactId = "perf") =>
      harness.service.listArtifactItems!(runId, artifactId, { ...page, maxBytes: 1 << 30 });
    const all = await read({ limit: 10 });
    expect(all.items.map((entry) => entry.item)).toEqual([
      { round: 1, ms: 40 },
      { round: 2, ms: 31 },
    ]);
    expect(all.items[0]?.siteId).toBe("report#1");
    expect(all.hasMore).toBe(false);

    // Limit is precise: the storage layer will never be clamped by itself, and it will tell whether there will be any after the page is drawn.
    const firstPage = await read({ limit: 1 });
    expect(firstPage.items).toHaveLength(1);
    expect(firstPage.hasMore).toBe(true);
    // Cursors are strictly greater than.
    const secondPage = await read({ afterSequence: firstPage.items[0]!.sequence, limit: 10 });
    expect(secondPage.items.map((entry) => entry.item)).toEqual([{ round: 2, ms: 31 }]);
    // Out-of-bounds cursor gets an empty page, which is not an error - turning to the tail is a normal page turning ending.
    expect(await read({ afterSequence: 9_999, limit: 10 })).toEqual({ items: [], hasMore: false });
    // Unknown id is also an empty page (the unlabeled report does not belong to any id).
    expect(await read({ limit: 10 }, "ghost")).toEqual({ items: [], hasMore: false });
  });

  it("readArtifact returns bytes + **contentType on the **journal record (not the one pushed by the store)", async () => {
    const { harness, runId, reads } = await runMixed();
    const first = await harness.service.readArtifact!(runId, "summary", 1);
    const second = await harness.service.readArtifact!(runId, "summary", 2);

    expect(new TextDecoder().decode(first!.bytes)).toBe("# version one");
    expect(new TextDecoder().decode(second!.bytes)).toBe("# version two");
    // The stand-in for store intentionally returns application/json; the text/markdown on the record is the UI dispatch contract.
    expect(first!.contentType).toBe("text/markdown");
    // The respective uri-version history of the two versions is true, not the same bytes with different numbers.
    expect(new Set(reads).size).toBe(2);
  });

  it("Negative authorization example: The parent session of run is not of this service ⇒ Rejected, and the store has not been touched once", async () => {
    // This is step 2 of the authorization chain at spec line 177. Service instances are constructed from parent sessions, the bytes of a different session's run
    // It must not flow out through this service.
    const { harness, runId, reads } = await runMixed({
      parentSessionId: createSessionId("some-other-session"),
    });
    expect(await harness.service.readArtifact!(runId, "summary", 1)).toBeUndefined();
    expect(reads).toEqual([]);
  });

  it("Authorization negative example: unknown runId / unknown artifactId / unknown version ⇒ Rejected, the store has not been touched", async () => {
    const { harness, runId, reads } = await runMixed();
    expect(await harness.service.readArtifact!("dwfrun-nope", "summary", 1)).toBeUndefined();
    expect(await harness.service.readArtifact!(runId, "ghost", 1)).toBeUndefined();
    // Only two versions were released, and version 3 does not exist - the version number is part of the authorization chain, not a hint that can be crossed.
    expect(await harness.service.readArtifact!(runId, "summary", 3)).toBeUndefined();
    expect(reads).toEqual([]);
  });

  it("Authorization negative example: Preset Kanban has no bytes ⇒ Reject (its data is the label report row in the journal)", async () => {
    const { harness, runId, reads } = await runMixed();
    expect(await harness.service.readArtifact!(runId, "perf", 1)).toBeUndefined();
    expect(reads).toEqual([]);
  });

  it("store absent / without binary readback ⇒ read back the entire article absent, never return the text read and then decode", async () => {
    // The returned text read is exactly the bug recorded on ToolBinaryArtifactReadResult on 2026-09-04:
    // The store pushes the contentType according to the file name, and the office extension falls into application/json and is decoded as utf8 and damaged.
    const textOnly: ToolArtifactStorePort = {
      writeToolResultArtifact: async (request) => ({
        id: "a1",
        uri: "pixcode-artifact://harness/a1",
        bytes: Buffer.byteLength(request.content, "utf8"),
        contentType: request.contentType ?? "text/plain",
        createdAt: new Date(0),
      }),
      readToolResultArtifact: async () => {
        throw new Error("a store without binary capability must not fall back to text reads");
      },
    };
    const harness = makeHarness({ artifactStore: textOnly });
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      parentSessionId: HARNESS_PARENT_SESSION,
      scriptText: ARTIFACT_SCRIPT,
      trace: traceFor("artifact-read-textonly"),
    });
    await settle(harness, runId);
    expect(await harness.service.readArtifact!(runId, "summary", 1)).toBeUndefined();
  });

  it("Events emitted by the engine can really be reduced by the shared reducer to workflowRuns.artifacts (the seam of the two halves)", async () => {
    // This nail is the seam, not any half: reducer assumes that the load of `artifact-published` is
    // `{ instance, artifact: ArtifactVersionRecord }`, and the payload is actually sent and processed by the engine.
    // toProgressPayload is bounded. The individual tests on both sides are green, but the shapes don’t match up. This is the most typical example of this type of layering.
    // Silent failure - the symptom is that the side panel is always empty and no error is reported anywhere.
    const { harness, runId } = await runMixed();

    const published = harness.runEvents.filter((event) => event.eventType === "artifact-published");
    // One kanban statement + two versions of markdown = three items; only artifact-failed will be used for failed releases (not in this script).
    expect(published).toHaveLength(3);
    expect(harness.runEvents.some((event) => event.eventType === "artifact-failed")).toBe(false);
    // The production site does not emit any node lifecycle events (slice 1 ruling: otherwise the projection will reduce it to nodes[],
    // There is one more untracked node on the side panel that no one can wait for).
    expect(
      published.every((event) => (event.payload as { instance?: unknown }).instance !== undefined),
    ).toBe(true);

    let state: WorkflowRunsState | undefined;
    for (const event of harness.runEvents) {
      state = reduceWorkflowRunsState(state, event as WorkflowRunProgressEnvelope) ?? state;
    }
    expect(state?.runs[0]?.artifacts).toEqual([
      { id: "perf", kind: "chart", version: 1, itemCount: 2 },
      // Bytes are brought up with the record (the card should show the size); 11 = the number of UTF-8 bytes of "# second version".
      { id: "summary", kind: "markdown", version: 2, contentType: "text/markdown", bytes: 11 },
    ]);
    // The reduced state passes strict schema - the online frame will not be discarded due to one more or one less key.
    expect(workflowRunsStateSchema.parse(state)).toEqual(state);
    // The tagged reports are still in the Results area (one channel has an upper limit), and the untagged reports are also there.
    expect(state?.runs[0]?.reports?.map((report) => report.artifactId)).toEqual([
      "perf",
      "perf",
      undefined,
    ]);
  });

  it("Run with zero artifacts: listArtifacts is entirely absent (not an empty array)", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      parentSessionId: HARNESS_PARENT_SESSION,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("artifact-none"),
    });
    await settle(harness, runId);
    expect(await harness.service.listArtifacts!(runId)).toBeUndefined();
  });
});

describe("dynamic workflow run service — actor sessions", () => {
  it("Both persistence calls occur, and task link occurs after the session is dropped.", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      parentSessionId: createSessionId("actor-parent"),
      scriptText: TYPED_SCRIPT,
      trace: traceFor("actor-persist"),
    });
    await settle(harness, runId);

    // 1. ensureSessionPersistedForExternalActivity
    expect(harness.persistedTitles).toHaveLength(1);
    expect(harness.persistedTitles[0]).toContain("actor#1@1");
    // 2. createSessionTaskLink
    expect(harness.taskLinks).toHaveLength(1);
    const link = harness.taskLinks[0]!;
    expect(link.role).toBe("workflow_actor");
    expect(link.parentSessionId).toBe(createSessionId("actor-parent"));
    // The run identity path column has no FK: rootWorkflowRunId has FK for legacy workflow_run(id).
    // Filling in the dwf runId will reject each link with FOREIGN KEY constraint failed.
    expect(link.rootWorkflowRunId).toBeUndefined();
    expect(link.path).toContain(runId);
  });

  /**
   * The tripwire of production wiring (amend-resume): the transcription surface is handed over from the service deps all the way to the driver, and the boundary can be written down.
   * If you forget to pass through any link in the middle, there will be no compilation errors and the run will be completed as usual - it’s just that this run cannot be revised from now on.
   * Precursor** (the service's "no marker precursor overall rejection" door will block it), and the symptoms are far from the cause. So this use case
   * Go to the real library: The actor's message is really dropped into the library, and the boundary must be equal to the length counted from the same access plane.
   */
  it("After connecting to the session storage, the ask node brings a message number boundary (transparent transmission of service → launch → driver)", async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), "pixcode-dwf-boundary-"));
    const store = await createSqliteSessionStore({ dbPath: join(tempRoot, "session.sqlite") });
    try {
      const harness = makeHarness({ sessionStore: store as never });
      const runId = await submitRun(harness, {
        cwd: TEST_CWD,
        scriptText: TYPED_SCRIPT,
        trace: traceFor("actor-boundary"),
      });
      await settle(harness, runId);

      const node = harness.journal.getNode(runId, "ask#1", 1);
      const actorSessionId = harness.actorRuntimeInputs[0]!.sessionId;
      const persisted = await store.messages({ sessionID: actorSessionId });
      expect(persisted.length).toBeGreaterThan(0);
      expect(node?.messageBoundary).toBe(persisted.length);
      // Read, modify, and write: No fields written by the engine are allowed to be deleted.
      expect(node?.status).toBe("completed");
      expect(node?.actorSeq).toBe(0);
      expect(node?.stats?.tokens).toBeGreaterThan(0);
    } finally {
      store.close();
      await rm(tempRoot, { force: true, recursive: true });
    }
  });

  // transcript There is only one channel left in the live broadcast: the **construction period** eventSink of the child runtime. run service no more
  // Subscribe yourself - the old `onActorSessionEvent` + `subscribeEvents` are installed after persist, and
  // The SessionTitleUpdated written by persist is seq 1. The v4 gateway only drains consecutive seqs, so that
  // The subscription starts at seq 2 and waits forever for a seq 1 that never comes (the transcript is permanently blank).
  // The driver's current-limited observation subscription (exactly once per actor) is not a live channel: it only reads ModelNetworkStatus,
  // Missing seq 1 doesn't matter - so what's nailed here is "exactly once per actor", not zero.
  it("Actor events are only broadcast live through the sink during the construction period, and subscribeEvents only has two observation surfaces of the driver (once for each actor)", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("actor-live-channel"),
    });
    await settle(harness, runId);

    const actorSessionId = harness.actorRuntimeInputs[0]!.sessionId;
    expect(harness.sessionEvents.length).toBeGreaterThan(0);
    expect(
      harness.sessionEvents.every(
        (event) => (event as { sessionId: string }).sessionId === actorSessionId,
      ),
    ).toBe(true);
    expect(harness.actorSubscribeCalls).toEqual([actorSessionId, actorSessionId]);
    // The aspect of shared store: actor events fall into the store (the parent runtime’s in production) according to their own sessionId.
    // This is exactly where v4 `loadPersistedEvents(actorSessionId)` reads.
    const stored = await harness.actorEventStore.getEvents(actorSessionId);
    expect(stored.length).toBe(harness.sessionEvents.length);
  });

  it("actor session id contains runId and is character set safe", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("actor-session-id"),
    });
    await settle(harness, runId);

    expect(harness.actorRuntimeInputs).toHaveLength(1);
    const sessionId = harness.actorRuntimeInputs[0]!.sessionId;
    expect(sessionId).toContain(runId);
    // refToString(actor) is `actor#1@1`: # and @ must have been collapsed.
    expect(sessionId).not.toMatch(/[#@/]/);
  });

  // The persistence sequence must be **per-actor, on creation, atomic**: never batched to submit, and never delayed until after the first ask.
  // This article nails exactly that degradation - if someone changes the factory back to fire-and-forget in the future, the drop-in and link-building will be the same as the first one.
  // turn racing, and the FK for session_task_link.child_session_id requires the session row to exist first.
  it("Persistence is done before the actor's first turn (not fire-and-forget)", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      parentSessionId: createSessionId("order-parent"),
      scriptText: TYPED_SCRIPT,
      trace: traceFor("actor-order"),
    });
    await settle(harness, runId);

    const persistIndex = harness.order.findIndex((entry) => entry.startsWith("persist:"));
    const linkIndex = harness.order.findIndex((entry) => entry.startsWith("link:"));
    const turnIndex = harness.order.findIndex((entry) => entry.startsWith("turn:"));
    const constructIndex = harness.order.findIndex((entry) => entry.startsWith("construct:"));

    expect(persistIndex).toBeGreaterThanOrEqual(0);
    expect(linkIndex).toBeGreaterThanOrEqual(0);
    expect(turnIndex).toBeGreaterThanOrEqual(0);
    expect(constructIndex).toBeGreaterThanOrEqual(0);
    // The runtime construction (= live sink installed) must be earlier than persist: persist written SessionTitleUpdated
    // It is seq 1. A sink that takes effect later than it will cause the continuous drainage of the v4 gateway to wait forever for seq 1 starting from seq 2.
    expect(constructIndex).toBeLessThan(persistIndex);
    // Drop the session line → create link (FK order) → to allow the first turn to start.
    expect(persistIndex).toBeLessThan(linkIndex);
    expect(linkIndex).toBeLessThan(turnIndex);
  });

  it("dwf_actor.session_id receives the session id cast by the driver", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("actor-journal"),
    });
    await settle(harness, runId);

    const actors = harness.journal.listActors(runId, { withPersona: true });
    expect(actors).toHaveLength(1);
    expect(actors[0]!.sessionId).toBe(harness.actorRuntimeInputs[0]!.sessionId);
  });

  // The old solution `wf-actor-${refToString(actor)}` does not contain runId, and runs two concurrent runs of the same site×ordinal
  // Actors will collide with the same session id.
  it("Two concurrent runs of the same site×ordinal actor do not collide with session IDs", async () => {
    const harness = makeHarness();
    const [first, second] = await Promise.all([
      submitRun(harness, {
        cwd: TEST_CWD,
        scriptText: TYPED_SCRIPT,
        trace: traceFor("collide-a"),
      }),
      submitRun(harness, {
        cwd: TEST_CWD,
        scriptText: TYPED_SCRIPT,
        trace: traceFor("collide-b"),
      }),
    ]);
    await Promise.all([settle(harness, first), settle(harness, second)]);

    expect(first).not.toBe(second);
    const sessionIds = harness.actorRuntimeInputs.map((input) => input.sessionId);
    expect(sessionIds).toHaveLength(2);
    expect(new Set(sessionIds).size).toBe(2);
  });
});

describe("dynamic workflow run service — cancellation", () => {
  it("cancel causes the run to resolve as canceled instead of failed, and retains completed journal entries", async () => {
    const harness = makeHarness({ hangActors: true });
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("cancel-run"),
    });

    // Wait for the actor session to be established (meaning ask has been dispatched and turn is in flight) before canceling.
    await vi.waitFor(() => {
      expect(harness.actorRuntimeInputs.length).toBeGreaterThan(0);
    });

    expect(await harness.service.cancel(runId)).toBe(true);
    await settle(harness, runId);

    const snapshot = await harness.service.getTask(runId);
    // Failure is never coded as stop, and stop is never coded as failure: the semantics of the two in journal are different from resume UX.
    // The status of the snapshot base class is the general vocabulary for background task trackers (stopped → canceled); the real word is in runStatus.
    expect(snapshot?.status).toBe("cancelled");
    expect(snapshot?.runStatus).toBe("stopped");
    expect(snapshot?.stopReason).toBe("user");
    expect(harness.journal.getRun(runId)?.status).toBe("stopped");
    expect(harness.journal.getRun(runId)?.stopReason).toBe("user");

    // The records of dropped actors are retained (cancelled runs can be resumed).
    expect(harness.journal.listActors(runId, { withPersona: true })).toHaveLength(1);
  });

  it("cancel for unknown run returns false", async () => {
    const harness = makeHarness();
    expect(await harness.service.cancel("dwfrun-does-not-exist")).toBe(false);
  });

  it("cancel of a settled run returns false", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("cancel-settled"),
    });
    await settle(harness, runId);

    expect(await harness.service.cancel(runId)).toBe(false);
  });
});

/**
 * Close (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Engine ownership" rule 2).
 *
 * The engine is the closure of this App. Once the App is closed, it loses its host. Therefore, the shutdown must be stopped actively: abort each with `"interrupted"`
 * The in-flight entries are waiting for settlement, and that transaction is written by the engine itself (updateRunStatus + run-settled + driver dispose).
 * service doesn't complement a word - writing around the engine will create a second writer for dwf_run.
 */
describe("dynamic workflow run service — close (Engine ownership rule 2)", () => {
  /** The current maximum event sequence of the run in the journal; used to prove that "there will be no more events after closing". */
  function maxSequence(harness: Harness, runId: string): number {
    return harness.journal
      .listEvents(runId, { types: "all", reportItems: "all" })
      .reduce((max, entry) => Math.max(max, entry.sequence), 0);
  }

  it("close stopped in flight run: behavior stopped(interrupted) + Interrupted, and written by the engine", async () => {
    const harness = makeHarness({ hangActors: true });
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      parentSessionId: HARNESS_PARENT_SESSION,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("close-live"),
    });
    await vi.waitFor(() => {
      expect(harness.actorRuntimeInputs.length).toBeGreaterThan(0);
    });
    expect(harness.service.countLiveRuns()).toBe(1);

    await harness.service.close();

    // Close Settlement has been completed when parsing: no need to wait for waitForTask.
    expect(harness.service.countLiveRuns()).toBe(0);
    const record = harness.journal.getRun(runId);
    expect(record?.status).toBe("stopped");
    // interrupted instead of user: user on the UI is read as "the user pressed stop", and the host stopped it for it.
    expect(record?.stopReason).toBe("interrupted");
    expect(record?.failure?.code).toBe("Interrupted");
    expect(record?.failure?.message).toContain("the owning session closed");
    expect(record?.failure?.message).toContain(runId);

    // The final state of the entry is in place, and the snapshot is said to be stopped (can be resumed).
    const snapshot = await harness.service.getTask(runId);
    expect(snapshot?.runStatus).toBe("stopped");
    expect(snapshot?.stopReason).toBe("interrupted");

    // The engine itself: There is run-settled in the journal, instead of a line of bare status written by the service.
    const settled = harness.journal
      .listEvents(runId, { types: "all", reportItems: "all" })
      .filter(({ event }) => event.type === "run-settled");
    expect(settled).toHaveLength(1);

    // The journal is no longer long after closing: the settlement is written before close is parsed, without any lagging events afterward.
    const sequenceAtClose = maxSequence(harness, runId);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(maxSequence(harness, runId)).toBe(sequenceAtClose);
  });

  it("Close waits for settlement: close will not be resolved before run is settled.", async () => {
    const harness = makeHarness({ hangActors: true });
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      parentSessionId: HARNESS_PARENT_SESSION,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("close-awaits"),
    });
    await vi.waitFor(() => {
      expect(harness.actorRuntimeInputs.length).toBeGreaterThan(0);
    });

    let settledFirst: string | undefined;
    const unsubscribe = harness.service.subscribeRunSettled((notice) => {
      settledFirst ??= `settled:${notice.runId}`;
    });
    let resolved = false;
    const closing = harness.service.close().then(() => {
      resolved = true;
    });
    // Settlement relies on the real abort → engine stop → finishRun link, which cannot be completed by a microtask.
    expect(resolved).toBe(false);
    await closing;
    expect(resolved).toBe(true);
    // The settlement notification precedes close parsing: close is waiting for the end of that link.
    expect(settledFirst).toBe(`settled:${runId}`);
    unsubscribe();
  });

  it("After closing submit / amend / resume throw line errors (instead of structured rejects)", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      parentSessionId: HARNESS_PARENT_SESSION,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("close-refuses"),
    });
    await settle(harness, runId);
    await harness.service.close();

    await expect(
      harness.service.submit({
        cwd: TEST_CWD,
        parentSessionId: HARNESS_PARENT_SESSION,
        scriptText: TYPED_SCRIPT,
        trace: traceFor("close-refuses-submit"),
      }),
    ).rejects.toThrow(/service is closed/);
    await expect(harness.service.resume!(runId)).rejects.toThrow(/service is closed/);
    await expect(
      harness.service.amend!({
        cwd: TEST_CWD,
        parentSessionId: HARNESS_PARENT_SESSION,
        predecessorRunId: runId,
        scriptText: TYPED_SCRIPT,
        trace: traceFor("close-refuses-amend"),
      }),
    ).rejects.toThrow(/service is closed/);
  });

  it("When zero is running, the close is directly resolved; the second close returns the same promise and no longer aborts.", async () => {
    const harness = makeHarness();
    const first = harness.service.close();
    const second = harness.service.close();
    // Idempotence relies on remembering the promise, rather than going through the closing process again.
    expect(second).toBe(first);
    await first;
    const closing = harness.logs.filter(
      (entry) => entry.context?.event === "dynamic_workflow.service.closing",
    );
    expect(closing).toHaveLength(1);
    expect(closing[0]?.context?.liveRunCount).toBe(0);
  });
});

/**
 * Foreign final state line (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Engine ownership" rule three).
 *
 * Bug root cause (2026-09-04 / 2026-09-15): The second desktop instance cold restored the same session, and its orphans converged in this process
 * Write the final line on the run where the engine is still alive. This process accepts everything as ordered: the tracker gets the final state snapshot and notifies the model that it has run
 * Ending, marking the task as completed, the real completion is then discarded, and the line ends with completed but still carries the old failure.
 *
 * The assembly uses the upgrade question and answer to stop the run on a real live node (escalate does not terminate the turn, and continues to work after answering the question),
 * Therefore, the same run can be observed and released to completed.
 */
describe("dynamic workflow run service — foreign final state line (Engine ownership rule 3)", () => {
  const FOREIGN_FAILURE = { code: "Interrupted" as const, message: "owning process exited" };

  /** Start a run and stop at the upgrade question and answer; return runId and qid. */
  async function parkedRun(
    harness: Harness,
    name: string,
  ): Promise<{ runId: string; qid: string }> {
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      parentSessionId: HARNESS_PARENT_SESSION,
      scriptText: TYPED_SCRIPT,
      trace: traceFor(name),
    });
    await vi.waitFor(async () => {
      expect((await harness.service.getTask(runId))?.pendingQuestions).toHaveLength(1);
    });
    const qid = (await harness.service.getTask(runId))?.pendingQuestions?.[0]?.qid;
    if (qid === undefined) throw new Error("the parked question did not appear in the snapshot");
    return { runId, qid };
  }

  function parkedHarness(answer: string, journal?: JournalStorePort): Harness {
    return makeHarness({
      actorScripts: {
        "actor#1@1": [
          { kind: "escalate", question: "park here during the external write" },
          { kind: "submit", result: { text: answer } },
        ],
      },
      ...(journal === undefined ? {} : { journal }),
    });
  }

  // Real library: Two of the four reading surfaces (listRuns/getRunDetail) are connected by ability detection, but they are not included in the avatar;
  // What this use case wants to prove is **the same answer for four readings**.
  it("All four reading surfaces ignore the foreign final state line under the live entry, and warn that each entry is only recorded once.", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = parkedHarness("the real result", journal);
      const { runId } = await parkedRun(harness, "foreign-row");

      // The second example of orphan convergence: writing the final state line directly to the journal without the registry of this process knowing anything about it.
      harness.journal.updateRunStatus(runId, "stopped", {
        stopReason: "interrupted",
        failure: FOREIGN_FAILURE,
      });
      expect(harness.journal.getRun(runId)?.status).toBe("stopped");

      // (1) Snapshot: Still running, none of the three final state fields appear.
      const snapshot = await harness.service.getTask(runId);
      expect(snapshot?.status).toBe("running");
      expect(snapshot).not.toHaveProperty("runStatus");
      expect(snapshot).not.toHaveProperty("stopReason");
      expect(snapshot).not.toHaveProperty("failure");
      expect(snapshot).not.toHaveProperty("error");

      // (2) List and (3) Details: Same answer as Snapshot (three forks are harder to find than all three wrong).
      const introspection = introspectionOf(harness);
      const { runs: listed } = await introspection.listRuns({ cwd: TEST_CWD, limit: 20 });
      const row = listed.find((item) => item.runId === runId);
      expect(row?.status).toBe("running");
      expect(row).not.toHaveProperty("stopReason");
      const detail = await introspection.getRunDetail(runId);
      expect(detail?.status).toBe("running");
      expect(detail).not.toHaveProperty("stopReason");
      expect(detail).not.toHaveProperty("error");
      expect(detail).not.toHaveProperty("result");

      // (4) Session enumeration surface (it does not have a registry of its own and relies on service to pass entries in).
      const sessionRows = await harness.service.listRunsForSession(20);
      const sessionRow = sessionRows.find((item) => item.runId === runId);
      expect(sessionRow?.status).toBe("running");
      expect(sessionRow).not.toHaveProperty("stopReason");
      expect(sessionRow).not.toHaveProperty("failureCode");
      expect(sessionRow?.resumable).toBe(false);

      // Leave a trace but don't refresh: The tracker polls every second, warning that each entry is logged only once.
      await harness.service.getTask(runId);
      await harness.service.getTask(runId);
      const warns = harness.logs.filter(
        (entry) => entry.context?.event === "dynamic_workflow.run.foreign_terminal_row",
      );
      expect(warns).toHaveLength(1);
      expect(warns[0]?.context).toMatchObject({
        journalStatus: "stopped",
        runId,
        stopReason: "interrupted",
      });

      // Closing: Let the run really end, don't leave a flying engine for the next use case.
      await harness.service.cancel(runId);
      await settle(harness, runId);
    });
  });

  it("The engine's own settlement rewrites that line: completed without stale failure", async () => {
    const harness = parkedHarness("the real result");
    const { runId, qid } = await parkedRun(harness, "foreign-row-then-settle");
    harness.journal.updateRunStatus(runId, "stopped", {
      stopReason: "interrupted",
      failure: FOREIGN_FAILURE,
    });

    // Release: The actor gets the answer and continues working and submits it.
    expect(await harness.service.resolveQuestion(qid, "continue")).toMatchObject({ ok: true });
    await settle(harness, runId);

    const snapshot = await harness.service.getTask(runId);
    expect(snapshot?.status).toBe("completed");
    expect(snapshot?.runStatus).toBe("completed");
    expect(snapshot?.output).toBe("the real result");
    expect(snapshot).not.toHaveProperty("failure");
    // The other half of the storage side ("clears a stale failure..." of the journal contract): completed rows without failure.
    const record = harness.journal.getRun(runId);
    expect(record?.status).toBe("completed");
    expect(record?.failure).toBeUndefined();
    expect(record?.stopReason).toBeUndefined();
  });

  it("During the foreign final state, waitForTask is still waiting for the real settlement.", async () => {
    const harness = parkedHarness("it arrived");
    const { runId, qid } = await parkedRun(harness, "foreign-row-wait");
    harness.journal.updateRunStatus(runId, "stopped", {
      stopReason: "interrupted",
      failure: FOREIGN_FAILURE,
    });

    let resolved = false;
    const waiting = harness.service.waitForTask(runId).then((snapshot) => {
      resolved = true;
      return snapshot;
    });
    // The row is already in a final state, but the entry's settlement promise is pending - it has not yet been fulfilled.
    await Promise.resolve();
    expect(resolved).toBe(false);

    expect(await harness.service.resolveQuestion(qid, "continue")).toMatchObject({ ok: true });
    expect((await waiting)?.status).toBe("completed");
    expect(resolved).toBe(true);
  });
});

describe("dynamic workflow run service — observation", () => {
  it("getTask for unknown run returns undefined", async () => {
    const harness = makeHarness();
    expect(await harness.service.getTask("dwfrun-unknown")).toBeUndefined();
  });

  // The tracker will poll immediately after submit returns, while the dwf_run line will wait for the engine to construct. The snapshot must be running at this moment,
  // Otherwise, the first run will be judged as lost in the first poll.
  it("When submit returns, the snapshot is already running", async () => {
    const harness = makeHarness({ hangActors: true });
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("snapshot-immediate"),
    });

    const snapshot = await harness.service.getTask(runId);
    expect(snapshot?.status).toBe("running");
    expect(snapshot?.runId).toBe(runId);

    await harness.service.cancel(runId);
    await settle(harness, runId);
  });

  // The restart recovery aspect of the desktop measured bug: the registry is empty after the process is restarted, and the snapshot can only be synthesized from journal records.
  // When the completed record contains result, it must be returned as output, otherwise TaskOutput will never get the product after restarting.
  it("Restart recovery: When the registry is empty, the result of the completed record is returned as output.", async () => {
    const journal = new SweepableJournalStore();
    preloadRun(journal, { runId: "dwfrun-restart", status: "running" });
    journal.updateRunStatus("dwfrun-restart", "completed", {
      result: { report: "final answer", steps: 3 },
    });
    const harness = makeHarness({ journal });

    const snapshot = await harness.service.getTask("dwfrun-restart");
    expect(snapshot?.status).toBe("completed");
    expect(snapshot?.output).toEqual({ report: "final answer", steps: 3 });
  });

  it("Restart recovery: non-record products (strings) are also returned", async () => {
    const journal = new SweepableJournalStore();
    preloadRun(journal, { runId: "dwfrun-restart-string", status: "running" });
    journal.updateRunStatus("dwfrun-restart-string", "completed", { result: "plain answer" });
    const harness = makeHarness({ journal });

    expect((await harness.service.getTask("dwfrun-restart-string"))?.output).toBe("plain answer");
  });

  it("Restart recovery: completed but the output is absent when the record has no result", async () => {
    const journal = new SweepableJournalStore();
    preloadRun(journal, { runId: "dwfrun-restart-empty", status: "running" });
    journal.updateRunStatus("dwfrun-restart-empty", "completed");
    const harness = makeHarness({ journal });

    const snapshot = await harness.service.getTask("dwfrun-restart-empty");
    expect(snapshot?.status).toBe("completed");
    expect(snapshot && "output" in snapshot).toBe(false);
  });

  it("Restart recovery: failed record does not return output", async () => {
    const journal = new SweepableJournalStore();
    preloadRun(journal, { runId: "dwfrun-restart-failed", status: "running" });
    journal.updateRunStatus("dwfrun-restart-failed", "errored", {
      failure: { code: "DriverError", message: "script threw" },
    });
    const harness = makeHarness({ journal });

    const snapshot = await harness.service.getTask("dwfrun-restart-failed");
    expect(snapshot?.status).toBe("failed");
    expect(snapshot?.runStatus).toBe("errored");
    expect(snapshot && "output" in snapshot).toBe(false);
    expect(snapshot?.error).toBe("script threw");
  });

  // ── The final state snapshot carries the progressive product (the data source of the completion notification)──
  //
  // Entries are taken from the journal 's kind="report" line rather than the memory-only workflowRuns projection: that's what
  // The permanent home of the item will remain after restarting. Notifications can also retrieve half-finished products on failed / canceled.

  function preloadReports(journal: JournalStorePort, runId: string, items: unknown[]): void {
    items.forEach((item, index) => {
      journal.putNode({
        runId,
        siteId: "report#1",
        ordinal: index + 1,
        kind: "report",
        inputHash: `hash-${index}`,
        status: "completed",
        result: item,
      });
    });
  }

  it("Final state snapshot with report entries in journal, in report order", async () => {
    const journal = new SweepableJournalStore();
    preloadRun(journal, { runId: "dwfrun-reports", status: "running" });
    preloadReports(journal, "dwfrun-reports", ["first finding", { file: "a.ts" }]);
    journal.updateRunStatus("dwfrun-reports", "completed", { result: "done" });
    const harness = makeHarness({ journal });

    const snapshot = await harness.service.getTask("dwfrun-reports");
    expect(snapshot?.reports).toEqual(["first finding", { file: "a.ts" }]);
    expect(snapshot?.output).toBe("done");
  });

  it("Failed and canceled runs have the same reports (this is the purpose of the report feature)", async () => {
    for (const [status, taskStatus] of [
      ["errored", "failed"],
      ["stopped", "cancelled"],
    ] as const) {
      const journal = new SweepableJournalStore();
      const runId = `dwfrun-reports-${status}`;
      preloadRun(journal, { runId, status: "running" });
      preloadReports(journal, runId, ["finding before the end"]);
      journal.updateRunStatus(journal.getRun(runId)!.runId, status, {
        ...(status === "stopped" ? { stopReason: "user" as const } : {}),
        failure: { code: "DriverError", message: "boom" },
      });
      const harness = makeHarness({ journal });

      const snapshot = await harness.service.getTask(runId);
      expect(snapshot?.status).toBe(taskStatus);
      expect(snapshot?.runStatus).toBe(status);
      expect(snapshot?.reports).toEqual(["finding before the end"]);
    }
  });

  it("The ask / world-read node is not mixed into reports; when there are zero records, the field is completely absent.", async () => {
    const journal = new SweepableJournalStore();
    preloadRun(journal, { runId: "dwfrun-reports-mixed", status: "running" });
    journal.putNode({
      runId: "dwfrun-reports-mixed",
      siteId: "ask#1",
      ordinal: 1,
      kind: "ask",
      inputHash: "hash-ask",
      status: "completed",
      result: "an ask result, not a report",
    });
    journal.updateRunStatus("dwfrun-reports-mixed", "completed");
    const harness = makeHarness({ journal });

    const snapshot = await harness.service.getTask("dwfrun-reports-mixed");
    expect(snapshot?.status).toBe("completed");
    // Absent instead of an empty array: The notifier accordingly makes the entire <reports> section disappear and does not emit empty sections.
    expect(snapshot && "reports" in snapshot).toBe(false);
  });

  /**
   * Not read on the fly: `getTask` will be polled repeatedly by the background tracker, while `listNodes` is a full table scan. sole consumer
   * It is a final notification. Reading it during operation has no readers and only costs.
   */
  it("The running snapshot does not read the report node (to avoid scanning the entire table in each poll)", async () => {
    const journal = new SweepableJournalStore();
    preloadRun(journal, { runId: "dwfrun-reports-running", status: "running" });
    preloadReports(journal, "dwfrun-reports-running", ["mid-run finding"]);
    const harness = makeHarness({ journal });
    const listNodes = vi.spyOn(journal, "listNodes");

    const snapshot = await harness.service.getTask("dwfrun-reports-running");
    expect(snapshot?.status).toBe("running");
    expect(snapshot && "reports" in snapshot).toBe(false);
    expect(listNodes).not.toHaveBeenCalled();
  });

  // Memory final state priority: The run that has just been settled by this process is based on the artifact returned by the engine, and the journal record will not be returned.
  it("The artifact in the memory final state takes precedence over the result recorded in the journal.", async () => {
    const journal = new SweepableJournalStore();
    const harness = makeHarness({ journal });
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("in-memory-wins"),
    });
    await settle(harness, runId);
    // The journal side is rewritten to another value; the memory final state remains authoritative.
    journal.updateRunStatus(runId, "completed", { result: "journal-side value" });

    const snapshot = await harness.service.getTask(runId);
    expect(snapshot?.status).toBe("completed");
    expect(snapshot?.output).toBe("done");
  });

  it("listEvents is paginated by cursor and returns an empty page out of bounds.", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("list-events"),
    });
    await settle(harness, runId);

    const { events: all, hasMore: allHasMore } = await harness.service.listEvents(runId, {});
    expect(allHasMore).toBe(false);
    expect(all.length).toBeGreaterThan(0);
    // The sequence is monotonic, and the payload is the remaining fields of the event object after removing the type.
    expect(all[0]!.type).toBe("run-started");
    expect(all[0]!.payload).toMatchObject({ runId });
    expect(all.map((event) => event.sequence)).toEqual(
      [...all.map((event) => event.sequence)].sort((a, b) => a - b),
    );

    const { events: firstPage, hasMore } = await harness.service.listEvents(runId, { limit: 2 });
    expect(firstPage).toHaveLength(2);
    expect(hasMore).toBe(true);
    const { events: secondPage } = await harness.service.listEvents(runId, {
      afterSequence: firstPage[1]!.sequence,
      limit: 2,
    });
    // Page boundaries do not overlap or leak.
    expect(secondPage[0]!.sequence).toBeGreaterThan(firstPage[1]!.sequence);

    const beyond = await harness.service.listEvents(runId, {
      afterSequence: all[all.length - 1]!.sequence + 1000,
    });
    expect(beyond).toEqual({ events: [], hasMore: false });
  });

  it("When listEvents is not given a limit, there are 500 items per page (the event log is never read all at once)", async () => {
    // docs/execution-engine.md "Reading the journal": The limit of v4 workflowRunEvents is optional.
    // The default used to mean reading the entire event log at once - a run with a full report was an item in the order of GiB.
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("list-events-page-cap"),
    });
    await settle(harness, runId);
    for (let i = 0; i < 600; i += 1) {
      harness.journal.appendEvent(runId, { type: "log", message: `line ${i}` });
    }

    const page = await harness.service.listEvents(runId, {});
    expect(page.events).toHaveLength(500);
    expect(page.hasMore).toBe(true);
    // Explicit limits are respected as is (v4 gateways are clamped by schema).
    const asked = await harness.service.listEvents(runId, { limit: 501 });
    expect(asked.events).toHaveLength(501);
    const small = await harness.service.listEvents(runId, { limit: 3 });
    expect(small.events).toHaveLength(3);
  });

  it("When the journal can page by bytes, listEvents takes it and brings the two default boundaries of the protocol.", async () => {
    // In the byte world, only SQLite's listEventPage can fulfill it (it reads the payload length from the head of the line, not the payload);
    // When the caller does not give a bound, the service will give both bounds according to the upper limit of the protocol, and hasMore will take the judgment of the storage layer as it is.
    const calls: Array<{ afterSequence?: number; limit: number; maxBytes: number }> = [];
    class PagingJournal extends SweepableJournalStore {
      listEventPage(
        runId: string,
        query: { afterSequence?: number; limit: number; maxBytes: number },
      ) {
        calls.push(query);
        const events = this.listEvents(runId, { types: "all", reportItems: "all" }).slice(0, 1);
        return { events, hasMore: true };
      }
    }
    const harness = makeHarness({ journal: new PagingJournal() });
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("list-events-byte-pages"),
    });
    await settle(harness, runId);

    const page = await harness.service.listEvents(runId, {});
    expect(calls).toEqual([
      {
        limit: WORKFLOW_RUN_EVENTS_PAGE_LIMITS.maxEvents,
        maxBytes: WORKFLOW_RUN_EVENTS_PAGE_LIMITS.maxBytes,
      },
    ]);
    expect(page.events).toHaveLength(1);
    expect(page.hasMore).toBe(true);
  });

  it("The run event is fanned out via the onRunEvent hook", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("run-events"),
    });
    await settle(harness, runId);

    expect(harness.runEvents.every((event) => event.runId === runId)).toBe(true);
    const types = harness.runEvents.map((event) => event.eventType);
    expect(types).toContain("run-started");
    expect(types).toContain("run-settled");
  });

  // ── The seams of progress projection (docs/dynamic-workflow/presentation.md "The run state the pane draws")──
  // The hook hands over the **prepared session event payload**: journal sequence, bounded payload, and two
  // Derived field that does not exist on Boundary C. create-app is only responsible for appending it to the parent session.

  it("The sequence carried by the hook is the journal sequence (the same ruler as listEvents)", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      toolCallId: createToolCallId(),
      trace: traceFor("run-progress-sequence"),
    });
    await settle(harness, runId);

    const { events: journalPage } = await harness.service.listEvents(runId, {});
    // Alignment one by one: The same event must be of the same sequence and type in two consumers.
    expect(harness.runEvents.map((event) => [event.sequence, event.eventType])).toEqual(
      journalPage.map((event) => [event.sequence, event.type]),
    );
    // Monotonic and starting from 0 (appendEvent's assignment semantics).
    expect(harness.runEvents.map((event) => event.sequence)).toEqual(
      harness.runEvents.map((_, index) => index),
    );
  });

  it("actor-created carries the actor session id and is consistent with the one actually used by the driver", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("run-progress-actor"),
    });
    await settle(harness, runId);

    const created = harness.runEvents.find((event) => event.eventType === "actor-created");
    // This assertion is the tripwire between "deterministic casting" and "actual casting of the driver": the session id is the entry point for phase 5 drilldown,
    // Once the two sides drift, the details page will open a non-existent session.
    expect(created?.actorSessionId).toBe(harness.actorRuntimeInputs[0]?.sessionId);
    expect(created?.actorSessionId).toContain(runId);
  });

  it("The usage-updated payload comes with a spent token and is equal to the journal column value (generated in the same synchronization step)", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("run-progress-usage"),
    });
    await settle(harness, runId);

    const usage = harness.runEvents.filter((event) => event.eventType === "usage-updated");
    expect(usage.length).toBeGreaterThan(0);
    const last = usage.at(-1)!;
    // docs/dynamic-workflow/authoring.md "Usage, not budget": The event payload and dwf_run.spent_tokens are always equal.
    expect(last.payload.spentTokens).toBe(harness.journal.getRun(runId)?.spentTokens);
    expect(last.payload.spentTokens).toBeGreaterThan(0);
    // There are no more derived fields: the payload is just as sent by the engine.
    expect("spentTokens" in last).toBe(false);
  });

  it("The payload is bounded: the very long persona system prompt is truncated and truncated", async () => {
    const harness = makeHarness();
    const longPrompt = "x".repeat(5_000);
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: [
        "interface Answer { text: string }",
        `const a = await agent("worker", ${JSON.stringify(longPrompt)}).ask<Answer>("go");`,
        "return a.text;",
      ].join("\n"),
      trace: traceFor("run-progress-bounds"),
    });
    await settle(harness, runId);

    const created = harness.runEvents.find((event) => event.eventType === "actor-created");
    const persona = created?.payload.persona as { system?: string } | undefined;
    expect(created?.truncated).toBe(true);
    expect(persona?.system?.length).toBe(DYNAMIC_WORKFLOW_RUN_EVENT_PAYLOAD_LIMITS.maxStringLength);
    // The same serialization is also fed to listEvents: both consumers get the same bounded payload.
    const { events: page } = await harness.service.listEvents(runId, {});
    const pageCreated = page.find((event) => event.type === "actor-created");
    expect((pageCreated?.payload.persona as { system?: string }).system?.length).toBe(
      DYNAMIC_WORKFLOW_RUN_EVENT_PAYLOAD_LIMITS.maxStringLength,
    );
    expect(pageCreated?.truncated).toBe(true);
  });

  it("The final state event is always settled: run-settled is the authoritative closure", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("run-progress-terminal"),
    });
    await settle(harness, runId);

    const settled = harness.runEvents.at(-1);
    expect(settled?.eventType).toBe("run-settled");
    expect(settled?.payload.status).toBe("completed");
  });

  it("The routing of the hook carries parentSessionId: the event must fall in the session that initiated the run.", async () => {
    // The other half of the identity gate is in createDynamicWorkflowRunProgressSink; here is the proof of run service
    // Really handed over the identity (otherwise the gate can only be released through the loose branch of "absence is the session", which is like there is no gate).
    const harness = makeHarness();
    const parentSessionId = createSessionId("run-progress-routing-parent");
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      parentSessionId,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("run-progress-routing"),
    });
    await settle(harness, runId);

    expect(harness.runEventRoutings.length).toBe(harness.runEvents.length);
    expect(new Set(harness.runEventRoutings.map((routing) => routing.parentSessionId))).toEqual(
      new Set([parentSessionId]),
    );
  });

  it("When submit does not bring parentSessionId, it will not be in routing (absent, not an empty string)", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("run-progress-routing-absent"),
    });
    await settle(harness, runId);

    expect(harness.runEventRoutings.every((routing) => !("parentSessionId" in routing))).toBe(true);
  });

  it("The hook throws an error without interrupting the run (the observer boundary swallows the exception)", async () => {
    const harness = makeHarness({
      onRunEvent: () => {
        throw new Error("hook blew up");
      },
    });
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("run-progress-hook-throws"),
    });
    await settle(harness, runId);
    expect((await harness.service.getTask(runId))?.status).toBe("completed");
  });
});

describe("dynamic workflow run service — orphan run convergence", () => {
  // Desktop actual test bug (2026-08-19, dwfrun-734d1f9d): The process is shut down after run-started, dwf_run line
  // **Always stops at running**——getTask/waitForTask returns directly to the journal for runs that are not in the registry of this process.
  // Snapshot, so after restoring the session, each journal read page will be told that it is "still running" and will never heal itself. The time to converge is next time
  // The app structure of this parent session: At that time, there are zero running instances under this service instance, and any non-final lines of this session in the journal
  // They can only be relics of a dead process.
  it("During construction, the non-terminal run of this session is converged to failed (interrupted encoding)", () => {
    const journal = new SweepableJournalStore();
    preloadRun(journal, {
      parentSessionId: HARNESS_PARENT_SESSION,
      runId: "dwfrun-orphan-running",
      status: "running",
    });
    preloadRun(journal, {
      parentSessionId: HARNESS_PARENT_SESSION,
      runId: "dwfrun-orphan-pending",
      status: "pending",
    });

    makeHarness({ journal });

    for (const runId of ["dwfrun-orphan-running", "dwfrun-orphan-pending"]) {
      const record = journal.getRun(runId);
      expect(record?.status).toBe("stopped");
      expect(record?.stopReason).toBe("interrupted");
      // The failure code follows the engine's WorkflowErrorJson form, and the code must be different from "script true failure" at the same time.
      // (harness encodes script errors into DriverError) and "user cancellation" (stopped(user), can be resumed).
      expect(record?.failure?.code).toBe("Interrupted");
      expect(record?.failure?.message).toContain(runId);
    }
  });

  it("Each converged run records a warn (with runId)", () => {
    const journal = new SweepableJournalStore();
    preloadRun(journal, {
      parentSessionId: HARNESS_PARENT_SESSION,
      runId: "dwfrun-orphan-logged",
      status: "running",
    });

    const harness = makeHarness({ journal });

    const warnings = harness.logs.filter(
      (entry) => entry.level === "warn" && entry.context?.runId === "dwfrun-orphan-logged",
    );
    expect(warnings).toHaveLength(1);
  });

  it("The final state run of this session will never move.", () => {
    const journal = new SweepableJournalStore();
    for (const status of ["completed", "errored", "stopped"] as const) {
      preloadRun(journal, {
        parentSessionId: HARNESS_PARENT_SESSION,
        runId: `dwfrun-terminal-${status}`,
        status,
      });
    }

    makeHarness({ journal });

    for (const status of ["completed", "errored", "stopped"] as const) {
      const record = journal.getRun(`dwfrun-terminal-${status}`);
      expect(record?.status).toBe(status);
      // Even the failure reason is not allowed to be written in the final state line: stopped means "cancel by user and can be resumed", not interrupted.
      expect(record?.failure).toBeUndefined();
    }
  });

  // Never clean globally: run service is constructed per-app (= per parent session), and sibling sessions in the same process each have their own
  // The memory registry shares the same sqlite. Cleaning without parentSessionId will cause other sessions to run
  // Marked to death. Likewise, rows whose parent session is absent do not belong to this session.
  it("The non-final state run of other sessions (and sessions without a parent) does not move", () => {
    const journal = new SweepableJournalStore();
    preloadRun(journal, {
      parentSessionId: createSessionId("sibling-session"),
      runId: "dwfrun-sibling-live",
      status: "running",
    });
    preloadRun(journal, { runId: "dwfrun-orphaned-parentless", status: "running" });

    makeHarness({ journal });

    expect(journal.getRun("dwfrun-sibling-live")?.status).toBe("running");
    expect(journal.getRun("dwfrun-orphaned-parentless")?.status).toBe("running");
  });

  it("The run of submit after construction is not affected by convergence", async () => {
    const journal = new SweepableJournalStore();
    preloadRun(journal, {
      parentSessionId: HARNESS_PARENT_SESSION,
      runId: "dwfrun-orphan-before-submit",
      status: "running",
    });
    const harness = makeHarness({ journal });

    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      parentSessionId: HARNESS_PARENT_SESSION,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("sweep-then-submit"),
    });
    await settle(harness, runId);

    expect((await harness.service.getTask(runId))?.status).toBe("completed");
    expect(journal.getRun(runId)?.failure).toBeUndefined();
    expect(journal.getRun("dwfrun-orphan-before-submit")?.status).toBe("stopped");
  });

  // This is the user-visible aspect of the bug: what the journal snapshot returns, what TaskOutput displays after the session is restored.
  it("getTask returns stopped(interrupted) for the converged run with the failure reason.", async () => {
    const journal = new SweepableJournalStore();
    preloadRun(journal, {
      parentSessionId: HARNESS_PARENT_SESSION,
      runId: "dwfrun-orphan-snapshot",
      status: "running",
    });
    const harness = makeHarness({ journal });

    const snapshot = await harness.service.getTask("dwfrun-orphan-snapshot");
    // Tracker vocabulary: stopped → canceled; real words and reasons on runStatus / stopReason.
    expect(snapshot?.status).toBe("cancelled");
    expect(snapshot?.runStatus).toBe("stopped");
    expect(snapshot?.stopReason).toBe("interrupted");
    expect(snapshot?.failure?.code).toBe("Interrupted");
    expect(snapshot?.error).toContain("dwfrun-orphan-snapshot");
  });

  // Not synthesizing dwf_event: The contract of the event log is "what the engine sent", and the status authority is on the run line.
  // The run-settled is the engine's choke, not the sweeper's.
  it("Convergence does not add any events to the event log", async () => {
    const journal = new SweepableJournalStore();
    preloadRun(journal, {
      parentSessionId: HARNESS_PARENT_SESSION,
      runId: "dwfrun-orphan-events",
      status: "running",
    });
    journal.appendEvent("dwfrun-orphan-events", {
      caps: { maxConcurrency: 4 },
      runId: "dwfrun-orphan-events",
      type: "run-started",
    });

    const harness = makeHarness({ journal });

    const { events } = await harness.service.listEvents("dwfrun-orphan-events", {});
    expect(events.map((event) => event.type)).toEqual(["run-started"]);
  });

  it("Quadratic construction is idempotent: no convergence items can be written at once", () => {
    const journal = new SweepableJournalStore();
    preloadRun(journal, {
      parentSessionId: HARNESS_PARENT_SESSION,
      runId: "dwfrun-orphan-idempotent",
      status: "running",
    });

    makeHarness({ journal });
    expect(journal.getRun("dwfrun-orphan-idempotent")?.status).toBe("stopped");

    const updateRunStatus = vi.spyOn(journal, "updateRunStatus");
    makeHarness({ journal });
    expect(updateRunStatus).not.toHaveBeenCalled();
  });

  // The journal implementation cannot crash without narrow queries, nor can it pretend to have converged: skip and note the reason (visible degradation).
  it("journal skips convergence and records the reason when it does not have a narrow query", () => {
    const journal = new InMemoryJournalStore();
    preloadRun(journal, {
      parentSessionId: HARNESS_PARENT_SESSION,
      runId: "dwfrun-no-query",
      status: "running",
    });

    const harness = makeHarness({ journal });

    expect(journal.getRun("dwfrun-no-query")?.status).toBe("running");
    expect(
      harness.logs.some((entry) => JSON.stringify(entry.context ?? {}).includes("non_terminal")),
    ).toBe(true);
  });

  // Trip wires for production wiring. Narrow queries are **capability-detected** (it's not on the engine's JournalStorePort), so
  // Once a method name or signature drifts, there will be no compilation errors - it will just silently skip convergence and fall back to "orphan run forever"
  // running" that bug. This use case therefore uses the real sqlite session store, that is, the production one
  // resolveDynamicWorkflowJournalStore path.
  it("Convergence takes effect on the real sqlite journal and only touches this session", async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), "pixcode-dwf-sweep-"));
    const store = await createSqliteSessionStore({ dbPath: join(tempRoot, "session.sqlite") });
    try {
      const journal = resolveDynamicWorkflowJournalStore(store as never);
      expect(journal).toBeDefined();

      preloadRun(journal!, {
        parentSessionId: HARNESS_PARENT_SESSION,
        runId: "dwfrun-sqlite-orphan",
        status: "running",
      });
      preloadRun(journal!, {
        parentSessionId: createSessionId("sqlite-sibling"),
        runId: "dwfrun-sqlite-sibling",
        status: "running",
      });
      journal!.appendEvent("dwfrun-sqlite-orphan", {
        caps: { maxConcurrency: 4 },
        runId: "dwfrun-sqlite-orphan",
        type: "run-started",
      });

      const harness = makeHarness({ journal: journal! });

      const reconciled = journal!.getRun("dwfrun-sqlite-orphan");
      expect(reconciled?.status).toBe("stopped");
      expect(reconciled?.stopReason).toBe("interrupted");
      expect(reconciled?.failure?.code).toBe("Interrupted");
      expect(journal!.getRun("dwfrun-sqlite-sibling")?.status).toBe("running");
      // The status authority is on the run line, and the event log still only has the one sent by the engine.
      expect((await harness.service.listEvents("dwfrun-sqlite-orphan", {})).events).toHaveLength(1);
    } finally {
      store.close();
      await rm(tempRoot, { force: true, recursive: true });
    }
  });
});

// ————————————————————————————————————————————————————————————————
// run introspection (listRuns/getRunDetail)
// See docs/dynamic-workflow/launch.md
// ————————————————————————————————————————————————————————————————

/**
 * The cwd of this project and the cwd of "other projects" (cwd is the project key for literal equivalent matching).
 *
 * It must be a **real existing directory**: when it is actually run, run will use it as the cwd of the sandbox process, and non-existing paths will
 * spawn fails directly, run fails to resolve - then what is being tested is not the true synthesis. (This is when writing these use cases
 * What I actually encountered: Originally using two literal false paths, all run in the flying use case became failed. )
 */
let projectCwd = "";
let otherCwd = "";
let introspectCwdRoot = "";

beforeAll(async () => {
  introspectCwdRoot = await mkdtemp(join(tmpdir(), "pixcode-dwf-cwd-"));
  projectCwd = join(introspectCwdRoot, "project");
  otherCwd = join(introspectCwdRoot, "other");
  await mkdir(projectCwd, { recursive: true });
  await mkdir(otherCwd, { recursive: true });
});

afterAll(async () => {
  await rm(introspectCwdRoot, { force: true, recursive: true });
});

/**
 * Run introspection use case on real sqlite journal.
 *
 * This group of people must use the real database: the four introspection queries are not on the engine's JournalStorePort, but are connected through capability detection.
 * Rewriting them in JS in a double is equivalent to replacing the tested semantics with a copy - and the symptom of drift is precisely the "silent absence of ability" or
 * "Count/Tail looks right but SQL is another story". The semantics of the query itself (cwd pushdown, sorting, limit clamping) are in
 * `adapters/tests/dwf-journal-store.test.ts` pins the real library; what is pinned here is the **truth synthesis** on the service side.
 */
async function withSqliteJournal(
  run: (journal: JournalStorePort & DwfRunIntrospectionQueries) => Promise<void>,
): Promise<void> {
  const tempRoot = await mkdtemp(join(tmpdir(), "pixcode-dwf-introspect-"));
  const store = await createSqliteSessionStore({ dbPath: join(tempRoot, "session.sqlite") });
  try {
    const journal = resolveDynamicWorkflowJournalStore(store as never);
    expect(journal).toBeDefined();
    await run(journal as JournalStorePort & DwfRunIntrospectionQueries);
  } finally {
    store.close();
    await rm(tempRoot, { force: true, recursive: true });
  }
}

/** Two optional members of the port: must be implemented if the capability is present, otherwise the use case fails (instead of silently skipping the assertion). */
function introspectionOf(harness: Harness): {
  getRunDetail: (runId: string) => Promise<DynamicWorkflowRunDetail | undefined>;
  listRuns: (query: DynamicWorkflowRunListQuery) => Promise<DynamicWorkflowRunListResult>;
} {
  const { getRunDetail, listRuns } = harness.service;
  return { getRunDetail: getRunDetail!, listRuns: listRuns! };
}

/**
 * The forwarding layer that hides several runIds from the **reading surface**: simulates the microtask gap of submit → createRun (the registry already
 * entry, journal has no rows yet).
 *
 * Why "hide reading" instead of "hold writing": dwf_event / dwf_node both have FK for dwf_run(id), really hold createRun
 * This will cause the engine's first run-started event to fail to be inserted, and run will directly change to failed - then the gap is not being measured. Hidden Reading
 * What is created is exactly the state that the service in the gap can see: registry hits, `getRun` and `listRuns` do not recognize it.
 *
 * Explicit forwarding method by method (no need to expand): Both journal implementations are classes, `{...journal}` only copies its own attributes,
 * All methods on the prototype will be discarded (same argument for createJournalSequenceCapture).
 */
function hideRunsFromReads(
  journal: JournalStorePort & DwfRunIntrospectionQueries,
  hidden: ReadonlySet<string>,
): JournalStorePort & DwfRunIntrospectionQueries {
  return {
    createRun: (record) => journal.createRun(record),
    getRun: (runId) => (hidden.has(runId) ? undefined : journal.getRun(runId)),
    updateRunStatus: (runId, status, settlement) =>
      journal.updateRunStatus(runId, status, settlement),
    updateRunUsage: (runId, spentTokens) => journal.updateRunUsage(runId, spentTokens),
    updateRunCaps: (runId, caps) => journal.updateRunCaps(runId, caps),
    putActor: (record) => journal.putActor(record),
    getActor: (runId, siteId, ordinal) => journal.getActor(runId, siteId, ordinal),
    listActors: (runId, opts) => journal.listActors(runId, opts),
    putNode: (record) => journal.putNode(record),
    getNode: (runId, siteId, ordinal, opts) => journal.getNode(runId, siteId, ordinal, opts),
    listNodes: (runId, opts) => journal.listNodes(runId, opts),
    countNodes: (runId, kind) => journal.countNodes(runId, kind),
    appendEvent: (runId, event) => journal.appendEvent(runId, event),
    listEvents: (runId, opts) => journal.listEvents(runId, opts),
    countNodesByStatus: (runId) => journal.countNodesByStatus(runId),
    getRunRow: (runId) => (hidden.has(runId) ? undefined : journal.getRunRow(runId)),
    listRecentLogEvents: (runId, limit) => journal.listRecentLogEvents(runId, limit),
    listRuns: (query) => journal.listRuns(query).filter((row) => !hidden.has(row.runId)),
    // Product reading (two new queries for DwfRunIntrospectionQueries after migration 0029). This must be done item by item
    // Forward ** but cannot expand `...journal`: Both journal implementations are classes. Expansion only copies its own attributes and prototypes.
    // The method will throw away the whole piece. hidden does not participate - this substitute only hides the run line, the product is counted according to runId, and the hidden run
    // You can't get your own way.
    listArtifactRows: (runId) => journal.listArtifactRows(runId),
    countTaggedReports: (runId) => journal.countTaggedReports(runId),
    listArtifactItems: (runId, artifactId, query) =>
      journal.listArtifactItems(runId, artifactId, query),
    listEventPage: (runId, query) => journal.listEventPage(runId, query),
  };
}

describe("dynamic workflow run service — run name drop library", () => {
  // input.name previously only lived in the backend chain between the tool line and the task title, and did not fall into dwf_run, so it was enumerated across sessions.
  // run can only be a string of bare runIds. This nail is the entire path of submit → EngineConfig → createRun.
  it("submit with name → dwf_run.name dropped into library", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      name: "nightly triage",
      scriptText: TYPED_SCRIPT,
      trace: traceFor("submit-name"),
    });
    await settle(harness, runId);

    expect(harness.journal.getRun(runId)?.name).toBe("nightly triage");
  });

  it("Unnamed submit does not write name (the key is absent, and the first line of the script will be read)", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("submit-no-name"),
    });
    await settle(harness, runId);

    expect("name" in harness.journal.getRun(runId)!).toBe(false);
  });
});

describe("dynamic workflow run service — introspection capability detection", () => {
  // "No run" and "no ability" must be distinguishable: the two optional members of journal without introspection query are **entirely absent**,
  // The tool layer's typeof detection returns business failure based on this, rather than an empty list that looks like "this project has not run through the workflow".
  it("Two optional members are absent when journal is queried without introspection", () => {
    const harness = makeHarness({ journal: new InMemoryJournalStore() });
    expect(harness.service.listRuns).toBeUndefined();
    expect(harness.service.getRunDetail).toBeUndefined();
  });
});

describe("dynamic workflow run service — listRuns truth synthesis", () => {
  it("This session is running on the fly: running, return to original session, not marked possiblyInterrupted", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ hangActors: true, journal });
      const runId = await submitRun(harness, {
        cwd: projectCwd,
        name: "in flight",
        parentSessionId: HARNESS_PARENT_SESSION,
        scriptText: TYPED_SCRIPT,
        trace: traceFor("list-in-flight"),
      });
      await vi.waitFor(() => {
        expect(harness.actorRuntimeInputs.length).toBeGreaterThan(0);
      });

      const { runs } = await introspectionOf(harness).listRuns({ cwd: projectCwd, limit: 20 });
      expect(runs).toHaveLength(1);
      expect(runs[0]).toMatchObject({
        label: "in flight",
        labelSource: "name",
        ownedByThisSession: true,
        runId,
        status: "running",
      });
      // A running run must never be marked as "possibly aborted" - that's the first way the list lies to the model.
      expect("possiblyInterrupted" in runs[0]!).toBe(false);

      await harness.service.cancel(runId);
      await settle(harness, runId);
    });
  });

  // A registry hit is owned, even if the journal line records another session. This file is what possiblyInterrupted should not be
  // The mislabeled file: Brother sessions of the same process share the same sqlite, and each has its own registry.
  it("A registry hit returns the current session, even if the journal line records another session.", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ hangActors: true, journal });
      const runId = await submitRun(harness, {
        cwd: projectCwd,
        parentSessionId: createSessionId("some-other-session"),
        scriptText: TYPED_SCRIPT,
        trace: traceFor("list-registry-owned"),
      });
      await vi.waitFor(() => {
        expect(harness.actorRuntimeInputs.length).toBeGreaterThan(0);
      });

      const { runs } = await introspectionOf(harness).listRuns({ cwd: projectCwd, limit: 20 });
      expect(runs[0]).toMatchObject({ ownedByThisSession: true, runId, status: "running" });
      expect("possiblyInterrupted" in runs[0]!).toBe(false);

      await harness.service.cancel(runId);
      await settle(harness, runId);
    });
  });

  // The first level of state priority: memory final state > journal state. The settlement in memory is what this process just took over from the engine.
  // The journal line may not be finished yet (or may have been modified by something else).
  it("Memory final state takes precedence over journal state", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ journal });
      const runId = await submitRun(harness, {
        cwd: projectCwd,
        parentSessionId: HARNESS_PARENT_SESSION,
        scriptText: TYPED_SCRIPT,
        trace: traceFor("list-memory-wins"),
      });
      await settle(harness, runId);
      // Artificially returning the journal line to a non-final state creates a divergence between the two sources of truth.
      journal.updateRunStatus(runId, "running");

      const { runs } = await introspectionOf(harness).listRuns({ cwd: projectCwd, limit: 20 });
      expect(runs[0]).toMatchObject({ runId, status: "completed" });
      // Return to original session + have memory final state ⇒ No matter what the journal says, you should not have this doubt.
      expect("possiblyInterrupted" in runs[0]!).toBe(false);
    });
  });

  it("The non-terminal run of another session is marked possiblyInterrupted and does not return to the current session.", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ journal });
      preloadRun(journal, {
        cwd: projectCwd,
        parentSessionId: createSessionId("sibling-session"),
        runId: "dwfrun-sibling-running",
        status: "running",
      });

      const { runs } = await introspectionOf(harness).listRuns({ cwd: projectCwd, limit: 20 });
      expect(runs[0]).toMatchObject({
        ownedByThisSession: false,
        possiblyInterrupted: true,
        runId: "dwfrun-sibling-running",
        status: "running",
      });
      // Only mark, never rewrite: the journal line must still be running (for the brother's conversation, run collects the corpse = remove the alive
      // run is marked dead; the execution rights of orphan convergence belong only to the construction time of the owning session).
      expect(journal.getRun("dwfrun-sibling-running")?.status).toBe("running");
    });
  });

  it("The final state of his session run is not marked possiblyInterrupted", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ journal });
      for (const status of ["completed", "errored", "stopped"] as const) {
        preloadRun(journal, {
          cwd: projectCwd,
          parentSessionId: createSessionId("sibling-session"),
          runId: `dwfrun-sibling-${status}`,
          status,
          ...(status === "stopped" ? { stopReason: "user" as const } : {}),
        });
      }

      const { runs } = await introspectionOf(harness).listRuns({ cwd: projectCwd, limit: 20 });
      expect(runs).toHaveLength(3);
      for (const item of runs) {
        expect(item.ownedByThisSession).toBe(false);
        expect("possiblyInterrupted" in item).toBe(false);
      }
    });
  });

  it("The run of other projects is not visible (cwd is the literal equivalent of the project key)", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ journal });
      preloadRun(journal, {
        cwd: projectCwd,
        runId: "dwfrun-here",
        status: "completed",
      });
      preloadRun(journal, {
        cwd: otherCwd,
        runId: "dwfrun-elsewhere",
        status: "completed",
      });

      const { runs } = await introspectionOf(harness).listRuns({ cwd: projectCwd, limit: 20 });
      expect(runs.map((item) => item.runId)).toEqual(["dwfrun-here"]);
    });
  });

  it("statuses filtering and limit are pushed down to the query", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ journal });
      for (const status of ["completed", "errored"] as const) {
        preloadRun(journal, { cwd: projectCwd, runId: `dwfrun-${status}`, status });
      }
      const introspection = introspectionOf(harness);

      const filtered = await introspection.listRuns({
        cwd: projectCwd,
        limit: 20,
        statuses: ["errored"],
      });
      expect(filtered.runs.map((item) => item.runId)).toEqual(["dwfrun-errored"]);

      const limited = await introspection.listRuns({ cwd: projectCwd, limit: 1 });
      expect(limited.runs).toHaveLength(1);
    });
  });

  // The criterion for truncated is "take one more item" rather than "take the full limit": the latter falsely reports when the number of items is exactly equal to the limit.
  // False positives will cause the model to chase a page of history that does not exist.
  describe("truncated", () => {
    it("Is true if and only if there is still run that has not entered this page", async () => {
      await withSqliteJournal(async (journal) => {
        const harness = makeHarness({ journal });
        for (const index of [1, 2, 3]) {
          preloadRun(journal, {
            cwd: projectCwd,
            runId: `dwfrun-page-${index}`,
            status: "completed",
          });
        }
        const introspection = introspectionOf(harness);

        const firstPage = await introspection.listRuns({ cwd: projectCwd, limit: 2 });
        expect(firstPage.runs).toHaveLength(2);
        expect(firstPage.truncated).toBe(true);

        // The number of items is exactly equal to the limit: none is missing, so the entire field is absent (not false).
        const exactPage = await introspection.listRuns({ cwd: projectCwd, limit: 3 });
        expect(exactPage.runs).toHaveLength(3);
        expect("truncated" in exactPage).toBe(false);

        const roomyPage = await introspection.listRuns({ cwd: projectCwd, limit: 20 });
        expect("truncated" in roomyPage).toBe(false);
      });
    });

    /**
     * Clamp the upper limit page. This one looks like a repeat of the previous one, but it actually nails a coupling that cannot be measured elsewhere: truncated
     * Decision-dependent storage queries accept "upper limit + 1". If someone adds one to SqliteDwfJournalStore.listRuns in the future
     * Defensive ceiling of `Math.min(50, limit)`, detection row will be eaten, truncated just at **exactly** limit = 50
     * is permanently absent - and none of the 2/3/20 edge cases fail. The upper limit is taken from the contract constant, and the tool side increases the upper limit.
     * This use case will automatically follow.
     */
    it("The page with the clamp limit is still marked truncated (the probe line must be able to pass the storage layer)", async () => {
      await withSqliteJournal(async (journal) => {
        const harness = makeHarness({ journal });
        const overflow = LIST_WORKFLOW_RUNS_MAX_LIMIT + 1;
        for (let index = 0; index < overflow; index += 1) {
          preloadRun(journal, {
            cwd: projectCwd,
            runId: `dwfrun-max-${String(index).padStart(3, "0")}`,
            status: "completed",
          });
        }

        const page = await introspectionOf(harness).listRuns({
          cwd: projectCwd,
          limit: LIST_WORKFLOW_RUNS_MAX_LIMIT,
        });
        expect(page.runs).toHaveLength(LIST_WORKFLOW_RUNS_MAX_LIMIT);
        expect(page.truncated).toBe(true);
      });
    });

    it("Empty items and empty pages filtered by statuses are not marked truncated.", async () => {
      await withSqliteJournal(async (journal) => {
        const harness = makeHarness({ journal });
        preloadRun(journal, { cwd: projectCwd, runId: "dwfrun-only", status: "completed" });
        const introspection = introspectionOf(harness);

        expect(await introspection.listRuns({ cwd: otherCwd, limit: 20 })).toEqual({ runs: [] });
        expect(
          await introspection.listRuns({ cwd: projectCwd, limit: 20, statuses: ["errored"] }),
        ).toEqual({ runs: [] });
      });
    });

    // Complements also count within pages: when a run in a gap pushes out the oldest journal line, the one pushed out is "there are more".
    it("Registry complement pushes journal lines out of page time stamp truncated", async () => {
      await withSqliteJournal(async (real) => {
        const hidden = new Set<string>();
        const journal = hideRunsFromReads(real, hidden);
        const harness = makeHarness({ hangActors: true, journal });
        preloadRun(real, { cwd: projectCwd, runId: "dwfrun-older", status: "completed" });

        const runId = await submitRun(harness, {
          cwd: projectCwd,
          parentSessionId: HARNESS_PARENT_SESSION,
          scriptText: TYPED_SCRIPT,
          trace: traceFor("gap-truncates"),
        });
        hidden.add(runId);

        const page = await introspectionOf(harness).listRuns({ cwd: projectCwd, limit: 1 });
        expect(page.runs.map((item) => item.runId)).toEqual([runId]);
        expect(page.truncated).toBe(true);

        await harness.service.cancel(runId);
        await settle(harness, runId);
      });
    });
  });

  it("Label: Take the first non-empty line of the script from the old line without name", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ journal });
      preloadRun(journal, {
        cwd: projectCwd,
        runId: "dwfrun-unnamed",
        scriptText: "\n  // triage the failing tests\nreturn 1;",
        status: "completed",
      });

      const { runs } = await introspectionOf(harness).listRuns({ cwd: projectCwd, limit: 20 });
      expect(runs[0]).toMatchObject({
        label: "// triage the failing tests",
        labelSource: "script",
      });
      // Derive when reading, never write back: Dropping the library is equivalent to solidifying a display heuristic into data.
      expect("name" in journal.getRun("dwfrun-unnamed")!).toBe(false);
    });
  });

  // Positive assertion of the read-only invariant: the last write to the journal did not occur after the two reads.
  it("The synthesis process does not write a journal (the writing surface is called zero, and the rows and fields are unchanged)", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ journal });
      preloadRun(journal, {
        cwd: projectCwd,
        parentSessionId: createSessionId("sibling-session"),
        runId: "dwfrun-readonly",
        status: "running",
      });
      const before = journal.getRun("dwfrun-readonly");

      const createRun = vi.spyOn(journal, "createRun");
      const updateRunStatus = vi.spyOn(journal, "updateRunStatus");
      const updateRunUsage = vi.spyOn(journal, "updateRunUsage");
      const appendEvent = vi.spyOn(journal, "appendEvent");
      const putNode = vi.spyOn(journal, "putNode");
      const putActor = vi.spyOn(journal, "putActor");

      const introspection = introspectionOf(harness);
      await introspection.listRuns({ cwd: projectCwd, limit: 20 });
      await introspection.getRunDetail("dwfrun-readonly");

      for (const spy of [
        createRun,
        updateRunStatus,
        updateRunUsage,
        appendEvent,
        putNode,
        putActor,
      ]) {
        expect(spy).not.toHaveBeenCalled();
      }
      expect(journal.getRun("dwfrun-readonly")).toEqual(before);
    });
  });
});

describe("dynamic workflow run service — submit → createRun gap", () => {
  // Runs that do not yet have rows in the journal must appear in the list as pending: without this one, the run that the model just started will be in its own
  // The project list completely disappeared (and it clearly just got the runId).
  it("Registry-only runs are appended with pending and come before the journal line", async () => {
    await withSqliteJournal(async (real) => {
      const hidden = new Set<string>();
      const journal = hideRunsFromReads(real, hidden);
      const harness = makeHarness({ hangActors: true, journal });
      preloadRun(real, {
        cwd: projectCwd,
        parentSessionId: createSessionId("sibling-session"),
        runId: "dwfrun-already-journaled",
        status: "completed",
      });

      const runId = await submitRun(harness, {
        cwd: projectCwd,
        name: "just submitted",
        parentSessionId: HARNESS_PARENT_SESSION,
        scriptText: TYPED_SCRIPT,
        trace: traceFor("list-gap"),
      });
      hidden.add(runId);

      const { runs } = await introspectionOf(harness).listRuns({ cwd: projectCwd, limit: 20 });
      expect(runs.map((item) => item.runId)).toEqual([runId, "dwfrun-already-journaled"]);
      expect(runs[0]).toMatchObject({
        label: "just submitted",
        labelSource: "name",
        ownedByThisSession: true,
        spentTokens: 0,
        status: "pending",
      });
      expect("possiblyInterrupted" in runs[0]!).toBe(false);

      await harness.service.cancel(runId);
      await settle(harness, runId);
    });
  });

  it("Runs in gaps are not exempt from cwd and statuses filtering", async () => {
    await withSqliteJournal(async (real) => {
      const hidden = new Set<string>();
      const journal = hideRunsFromReads(real, hidden);
      const harness = makeHarness({ hangActors: true, journal });

      const runId = await submitRun(harness, {
        cwd: projectCwd,
        parentSessionId: HARNESS_PARENT_SESSION,
        scriptText: TYPED_SCRIPT,
        trace: traceFor("list-gap-filters"),
      });
      hidden.add(runId);
      const introspection = introspectionOf(harness);

      // It shouldn't show up when asked about it by other projects (the registry entry comes with cwd).
      expect((await introspection.listRuns({ cwd: otherCwd, limit: 20 })).runs).toEqual([]);
      // Explicit state filters also handle this - complements are not exempt from filters.
      expect(
        (await introspection.listRuns({ cwd: projectCwd, limit: 20, statuses: ["completed"] }))
          .runs,
      ).toEqual([]);

      await harness.service.cancel(runId);
      await settle(harness, runId);
    });
  });

  // A run report of not_found in the gap would be a lie: it just handed over the runId to the caller.
  it("getRunDetail returns pending details instead of not_found for runs in the gap", async () => {
    await withSqliteJournal(async (real) => {
      const hidden = new Set<string>();
      const journal = hideRunsFromReads(real, hidden);
      const harness = makeHarness({ hangActors: true, journal });

      const runId = await submitRun(harness, {
        cwd: projectCwd,
        parentSessionId: HARNESS_PARENT_SESSION,
        scriptText: TYPED_SCRIPT,
        trace: traceFor("detail-gap"),
      });
      hidden.add(runId);

      const detail = await introspectionOf(harness).getRunDetail(runId);
      expect(detail).toMatchObject({
        actors: [],
        logTail: [],
        ownedByThisSession: true,
        runId,
        status: "pending",
      });
      // The count is honestly reported as 0 when there is no authoritative source.
      expect(detail?.usage).toEqual({
        nodesCompleted: 0,
        nodesFailed: 0,
        nodesObserved: 0,
        nodesRunning: 0,
        spentTokens: 0,
      });
      expect("result" in detail!).toBe(false);
      expect("error" in detail!).toBe(false);

      await harness.service.cancel(runId);
      await settle(harness, runId);
    });
  });
});

describe("dynamic workflow run service — getRunDetail combination", () => {
  // ── Product cross section (`GetWorkflowRun` line in docs/dynamic-workflow/authoring.md)─────────────
  // ⚠ Terminology: artifact = the output of the script published to **users** via `artifact.*`, not the `result` in the details
  // (The top-level return value of the script is the same name as it is inside the engine). The two are juxtaposed on the same return object, so they must be stated here.
  //
  // getRunDetail has **two** return branches, both of which must have products: journal line branch (normal) and registry gap branch
  // (run has been submitted, and the dwf_run line has not yet been dropped). The symptom of missing any one of them is "the model cannot see what this run produces".
  // And the one in the gap is the easiest to miss - it reads like a complete bag.
  const DETAIL_ARTIFACT_SCRIPT = [
    'artifact.chart("perf", { x: { field: "round" }, y: { field: "ms" } });',
    'report({ round: 1, ms: 40 }, "perf");',
    'await artifact.markdown("summary", "# Conclusion");',
    'return "done";',
  ].join("\n");

  /** Fake store that only writes text (the script is sent in markdown). */
  function detailArtifactStore(): ToolArtifactStorePort {
    return {
      writeToolResultArtifact: async (request) => ({
        id: "artifact-1",
        uri: "pixcode-artifact://harness/artifact-1",
        bytes: Buffer.byteLength(request.content, "utf8"),
        contentType: request.contentType ?? "text/plain",
        createdAt: new Date(0),
      }),
      readToolResultArtifact: async () => {
        throw new Error("this case does not read bytes");
      },
    };
  }

  it("Journal row branch with artifacts section (kanban + content products, version and itemCount complete)", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ artifactStore: detailArtifactStore(), journal });
      const runId = await submitRun(harness, {
        cwd: projectCwd,
        parentSessionId: HARNESS_PARENT_SESSION,
        scriptText: DETAIL_ARTIFACT_SCRIPT,
        trace: traceFor("detail-artifacts"),
      });
      await settle(harness, runId);

      const detail = await introspectionOf(harness).getRunDetail(runId);
      expect(detail?.artifacts).toHaveLength(2);
      expect(detail?.artifacts?.[0]).toMatchObject({
        id: "perf",
        kind: "chart",
        version: 1,
        itemCount: 1,
      });
      expect(detail?.artifacts?.[1]).toMatchObject({
        id: "summary",
        kind: "markdown",
        version: 1,
        contentType: "text/markdown",
        itemCount: 0,
      });
      // It is the same artifactsOf as the listArtifacts of the port, so the two places are the same byte by byte -
      // Merging one copy of each of the three places will sooner or later branch off at the point of "does the failed line count as one edition?"
      expect(detail?.artifacts).toEqual(await harness.service.listArtifacts!(runId));
    });
  });

  it("Gap branches also carry artifacts: the dwf_run line has not yet fallen, but the node line may have fallen.", async () => {
    // The engine can putNode an artifact line immediately after createRun, so "the line has not yet fallen" does not mean
    // "Nothing is produced." This branch reads like a pure clue, and it is precisely the one where products are most likely to be missed.
    await withSqliteJournal(async (real) => {
      const hidden = new Set<string>();
      const journal = hideRunsFromReads(real, hidden);
      const harness = makeHarness({ artifactStore: detailArtifactStore(), journal });
      const runId = await submitRun(harness, {
        cwd: projectCwd,
        parentSessionId: HARNESS_PARENT_SESSION,
        scriptText: DETAIL_ARTIFACT_SCRIPT,
        trace: traceFor("detail-artifacts-gap"),
      });
      await settle(harness, runId);
      // Hide the dwf_run line: getRunRow returns undefined, the registry entry is still there ⇒ Take the gap branch.
      hidden.add(runId);

      const detail = await introspectionOf(harness).getRunDetail(runId);
      // Signs of a gap branch: count honestly 0, actors / logTail empty.
      expect(detail?.usage).toMatchObject({ nodesObserved: 0, spentTokens: 0 });
      expect(detail?.actors).toEqual([]);
      // But the product is still there.
      expect(detail?.artifacts?.map((entry) => entry.id)).toEqual(["perf", "summary"]);
    });
  });

  it("Run with zero artifacts: Both branches leave the entire artifacts field absent (not an empty array)", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ journal });
      const runId = await submitRun(harness, {
        cwd: projectCwd,
        parentSessionId: HARNESS_PARENT_SESSION,
        scriptText: TYPED_SCRIPT,
        trace: traceFor("detail-artifacts-none"),
      });
      await settle(harness, runId);

      const detail = await introspectionOf(harness).getRunDetail(runId);
      expect(detail).toBeDefined();
      expect("artifacts" in detail!).toBe(false);
    });
  });

  it("Unknown runId returns to undefined (the tool layer is normalized to run_not_found)", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ journal });
      expect(await introspectionOf(harness).getRunDetail("dwfrun-nope")).toBeUndefined();
    });
  });

  it("The three-state count of nodes, nodesObserved is the sum of the three, and the usage directly reads the journal line", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ journal });
      preloadRun(journal, {
        spentTokens: 4_321,
        caps: { maxConcurrency: 4 },
        cwd: projectCwd,
        parentSessionId: HARNESS_PARENT_SESSION,
        runId: "dwfrun-counts",
        status: "completed",
      });
      const nodes: { ordinal: number; status: "completed" | "failed" | "running" }[] = [
        { ordinal: 1, status: "completed" },
        { ordinal: 2, status: "completed" },
        { ordinal: 3, status: "failed" },
        { ordinal: 4, status: "running" },
      ];
      for (const node of nodes) {
        journal.putNode({
          runId: "dwfrun-counts",
          siteId: "ask#1",
          ordinal: node.ordinal,
          kind: "ask",
          inputHash: `hash-${node.ordinal}`,
          status: node.status,
        });
      }

      const detail = await introspectionOf(harness).getRunDetail("dwfrun-counts");
      expect(detail?.usage).toEqual({
        nodesCompleted: 2,
        nodesFailed: 1,
        // "The number of rows of dropped nodes" is not the "total number of steps" - there is no static total in dynamic workflows.
        nodesObserved: 4,
        nodesRunning: 1,
        spentTokens: 4_321,
      });
    });
  });

  // ── Situation cross-section (docs/dynamic-workflow/launch.md "`GetWorkflowRun`")────────────────
  // The rule itself is nailed by the dynamic-workflow-run-roster.test.ts hand rub event; here it only proves that the wiring is connected:
  // The events, node lines, and actor lines of the real journal are indeed read and fed into the set of rules, instead of three empty fields.
  it("Journal line branch with status section: subagent's current ask with task summary and progress reading, stage table in declaration order", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ journal });
      const runId = "dwfrun-roster-wired";
      preloadRun(journal, {
        cwd: projectCwd,
        parentSessionId: HARNESS_PARENT_SESSION,
        runId,
        status: "running",
      });
      journal.putActor({ runId, siteId: "agent#1", ordinal: 1, name: "scout" });
      journal.putNode({
        runId,
        siteId: "ask#1",
        ordinal: 1,
        kind: "ask",
        actorSiteId: "agent#1",
        actorOrdinal: 1,
        actorSeq: 1,
        inputHash: "hash-ask-1",
        status: "running",
      });
      for (const event of [
        { type: "run-started", runId, caps: { maxConcurrency: 4 } },
        { type: "run-launched", inputId: "in-wired", phaseNames: ["collect", "verify"] },
        { type: "phase-entered", name: "collect", ordinal: 1 },
        { type: "actor-created", actor: { siteId: "agent#1", ordinal: 1 }, name: "scout" },
        {
          type: "node-queued",
          instance: { siteId: "ask#1", ordinal: 1 },
          kind: "ask",
          actor: { siteId: "agent#1", ordinal: 1 },
          actorSeq: 1,
          phaseName: "collect",
          instructionsHead: "Collect every regression named in the release notes.",
        },
        { type: "node-dispatched", instance: { siteId: "ask#1", ordinal: 1 } },
        { type: "node-executing", instance: { siteId: "ask#1", ordinal: 1 } },
        {
          type: "node-progress",
          instance: { siteId: "ask#1", ordinal: 1 },
          turn: 2,
          toolCalls: 7,
          lastTool: { name: "Read", target: "docs/release.md" },
        },
      ] as RunEvent[]) {
        journal.appendEvent(runId, event);
      }

      const detail = await introspectionOf(harness).getRunDetail(runId);
      expect(detail?.subagents).toHaveLength(1);
      expect(detail?.subagents[0]).toMatchObject({
        siteId: "agent#1",
        name: "scout",
        state: "executing",
        phaseName: "collect",
        currentAsk: {
          siteId: "ask#1",
          ordinal: 1,
          actorSeq: 1,
          instructionsHead: "Collect every regression named in the release notes.",
          turn: 2,
          toolCalls: 7,
          lastTool: { name: "Read", target: "docs/release.md" },
        },
      });
      // The time comes from dwf_event.time_created, so in real libraries it must be a real number of milliseconds.
      expect(detail?.subagents[0]?.currentAsk?.startedAt).toBeGreaterThan(0);
      expect(detail?.phases).toMatchObject([
        { name: "collect", state: "current", rounds: 1, nodesRunning: 1 },
        { name: "verify", state: "ahead", rounds: 0 },
      ]);
      // The line says that this session is the initiator, but it is not in the registry of this session - that is, the relic after the restart: the one in the process
      // The parking table has long since disappeared with the previous process, so this time I cannot tell whether there are any questions waiting, so I can only honestly say that I don't know.
      expect(detail?.ownedByThisSession).toBe(true);
      expect(detail?.health).toMatchObject({
        consecutiveFailures: 0,
        cachedSteps: 0,
        pendingQuestionsKnown: false,
      });
    });
  });

  it("Final state run: pendingQuestionsKnown is true (no one is still listening) and the remaining running lines are counted", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ journal });
      const runId = "dwfrun-roster-terminal";
      preloadRun(journal, {
        cwd: projectCwd,
        parentSessionId: HARNESS_PARENT_SESSION,
        runId,
        status: "stopped",
        stopReason: "interrupted",
      });
      journal.putActor({ runId, siteId: "agent#1", ordinal: 1, name: "worker" });
      journal.putNode({
        runId,
        siteId: "ask#1",
        ordinal: 1,
        kind: "ask",
        actorSiteId: "agent#1",
        actorOrdinal: 1,
        actorSeq: 1,
        inputHash: "hash-ask-1",
        status: "running",
      });
      for (const event of [
        { type: "run-started", runId, caps: { maxConcurrency: 4 } },
        { type: "actor-created", actor: { siteId: "agent#1", ordinal: 1 }, name: "worker" },
        {
          type: "node-queued",
          instance: { siteId: "ask#1", ordinal: 1 },
          kind: "ask",
          actor: { siteId: "agent#1", ordinal: 1 },
          actorSeq: 1,
        },
        { type: "node-dispatched", instance: { siteId: "ask#1", ordinal: 1 } },
      ] as RunEvent[]) {
        journal.appendEvent(runId, event);
      }

      const detail = await introspectionOf(harness).getRunDetail(runId);
      // In the final state of run, by definition, there is no one still listening, so "no questions to be answered" is a definite statement.
      expect(detail?.health).toMatchObject({ pendingQuestionsKnown: true, leftoverRunning: 1 });
      expect(detail?.subagents[0]).toMatchObject({ name: "worker", state: "unfinished" });
      // The script has no phase() tag and has not entered any phase ⇒ The entire field is absent.
      expect("phases" in detail!).toBe(false);
    });
  });

  it("All actors are listed (siteId / ordinal / name), persona is not displayed", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ journal });
      preloadRun(journal, { cwd: projectCwd, runId: "dwfrun-actors", status: "completed" });
      journal.putActor({
        runId: "dwfrun-actors",
        siteId: "actor#1",
        ordinal: 1,
        name: "worker",
        persona: { system: "a very long system prompt" },
      });
      journal.putActor({ runId: "dwfrun-actors", siteId: "actor#2", ordinal: 3 });

      const detail = await introspectionOf(harness).getRunDetail("dwfrun-actors");
      expect(detail?.actors).toEqual([
        { siteId: "actor#1", ordinal: 1, name: "worker" },
        { siteId: "actor#2", ordinal: 3 },
      ]);
    });
  });

  it("logTail: only take log events, the last 20 entries, in chronological order, one by one, 2048 character limit", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ journal });
      preloadRun(journal, { cwd: projectCwd, runId: "dwfrun-logs", status: "completed" });
      journal.appendEvent("dwfrun-logs", {
        caps: { maxConcurrency: 4 },
        runId: "dwfrun-logs",
        type: "run-started",
      });
      for (let index = 1; index <= 25; index += 1) {
        journal.appendEvent("dwfrun-logs", { message: `step ${index}`, type: "log" });
      }
      const overlong = "x".repeat(5_000);
      journal.appendEvent("dwfrun-logs", { message: overlong, type: "log" });

      const detail = await introspectionOf(harness).getRunDetail("dwfrun-logs");
      const logTail = detail!.logTail;
      expect(logTail).toHaveLength(20);
      // Time sequence (sequence ascending order), and the tail is taken from the **last** 20 items: the earliest one retained is step 7.
      expect(logTail.map((entry) => entry.sequence)).toEqual(
        [...logTail].sort((left, right) => left.sequence - right.sequence).map((e) => e.sequence),
      );
      expect(logTail[0]?.message).toBe("step 7");
      expect(logTail.at(-1)?.message).toHaveLength(
        DYNAMIC_WORKFLOW_RUN_EVENT_PAYLOAD_LIMITS.maxStringLength,
      );
      // run-started is not log: type filtering is pushed down to SQL and cannot be sneaked in by "the model can't understand it anyway".
      expect(logTail.some((entry) => entry.message.includes("run-started"))).toBe(false);
      // Each narrative has its own drop-in moment (dwf_event.time_created): read according to it to calculate "how long ago",
      // Instead of using Date.now() when reading, mark all the history a week ago as "just now".
      for (const entry of logTail) {
        expect(typeof entry.at).toBe("number");
        expect(entry.at).toBeLessThanOrEqual(Date.now());
      }
    });
  });

  it("When there is no log event, logTail is an empty array.", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ journal });
      preloadRun(journal, { cwd: projectCwd, runId: "dwfrun-nologs", status: "completed" });

      expect((await introspectionOf(harness).getRunDetail("dwfrun-nologs"))?.logTail).toEqual([]);
    });
  });

  // The timestamp is read directly from the journal line, deliberately bypassing the new Date(0) on the snapshot surface to reveal the starting time after the memory entry evaporates.
  // is false, and the model uses it to determine "how long ago this run was."
  it("createdAt / updatedAt from journal line", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ journal });
      const before = Date.now();
      preloadRun(journal, { cwd: projectCwd, runId: "dwfrun-times", status: "running" });
      journal.updateRunStatus("dwfrun-times", "completed");
      const after = Date.now();

      const detail = await introspectionOf(harness).getRunDetail("dwfrun-times");
      expect(detail!.createdAt).toBeGreaterThanOrEqual(before);
      expect(detail!.updatedAt).toBeGreaterThanOrEqual(detail!.createdAt);
      expect(detail!.updatedAt).toBeLessThanOrEqual(after);
    });
  });

  it("running's run has neither result nor error", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ journal });
      preloadRun(journal, {
        cwd: projectCwd,
        parentSessionId: createSessionId("sibling-session"),
        runId: "dwfrun-running",
        status: "running",
      });

      const detail = await introspectionOf(harness).getRunDetail("dwfrun-running");
      expect("result" in detail!).toBe(false);
      expect("error" in detail!).toBe(false);
    });
  });

  it("completed: the memory final state product is handed over as is (not serialized)", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({
        actorScripts: { "actor#1@1": [{ kind: "submit", result: { text: "the answer" } }] },
        journal,
      });
      const runId = await submitRun(harness, {
        cwd: projectCwd,
        parentSessionId: HARNESS_PARENT_SESSION,
        scriptText: TYPED_SCRIPT,
        trace: traceFor("detail-result-memory"),
      });
      await settle(harness, runId);

      const detail = await introspectionOf(harness).getRunDetail(runId);
      expect(detail?.status).toBe("completed");
      // Raw value, not JSON text: model-oriented serialization has the only implementation in core (completion notifications and TaskOutput
      // share it), the port will appear "two looks of the same product" if you do it again.
      expect(detail?.result).toBe("the answer");
      expect("error" in detail!).toBe(false);
    });
  });

  it("completed: The result_json of the journal is returned after the registry is evaporated", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ journal });
      preloadRun(journal, { cwd: projectCwd, runId: "dwfrun-result-json", status: "running" });
      journal.updateRunStatus("dwfrun-result-json", "completed", {
        result: { report: "final answer", steps: 3 },
      });

      const detail = await introspectionOf(harness).getRunDetail("dwfrun-result-json");
      expect(detail?.result).toEqual({ report: "final answer", steps: 3 });
    });
  });

  it("completed but the product is undefined → the entire result field is absent", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ journal });
      preloadRun(journal, { cwd: projectCwd, runId: "dwfrun-void", status: "completed" });

      expect("result" in (await introspectionOf(harness).getRunDetail("dwfrun-void"))!).toBe(false);
    });
  });

  // The model must be able to distinguish between "the process died" (Interrupted) and "the script really failed" (DriverError): the code is exposed as it is,
  // Never collapse into a generic fail.
  it("errored / stopped(interrupted): The code of failure_json is exposed as it is (including Interrupted)", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ journal });
      for (const code of ["Interrupted", "DriverError"] as const) {
        preloadRun(journal, {
          cwd: projectCwd,
          failure: { code, message: `failed with ${code}` },
          runId: `dwfrun-failed-${code}`,
          ...(code === "Interrupted"
            ? { status: "stopped" as const, stopReason: "interrupted" as const }
            : { status: "errored" as const }),
        });
      }
      const introspection = introspectionOf(harness);

      expect((await introspection.getRunDetail("dwfrun-failed-Interrupted"))?.error).toEqual({
        code: "Interrupted",
        message: "failed with Interrupted",
      });
      expect((await introspection.getRunDetail("dwfrun-failed-DriverError"))?.error).toEqual({
        code: "DriverError",
        message: "failed with DriverError",
      });
    });
  });

  it("canceled: with error (when failure code is present)", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ journal });
      preloadRun(journal, {
        cwd: projectCwd,
        failure: { code: "Cancelled", message: "cancelled by user" },
        runId: "dwfrun-cancelled",
        status: "stopped",
        stopReason: "user",
      });

      expect((await introspectionOf(harness).getRunDetail("dwfrun-cancelled"))?.error).toEqual({
        code: "Cancelled",
        message: "cancelled by user",
      });
    });
  });
});

describe("resolveDynamicWorkflowJournalStore", () => {
  // The service is not constructed without a journal: a run that silently loses persistence is worse than no run at all.
  it("When store lacks workflowJournalStore, undefined is returned and the reason is noted.", () => {
    const messages: string[] = [];
    const resolved = resolveDynamicWorkflowJournalStore(
      {} as never,
      {
        info: (message: string) => {
          messages.push(message);
        },
      } as never,
    );

    expect(resolved).toBeUndefined();
    expect(messages.join(" ")).toContain("dwf journal");
  });

  it("Store exposes the journal when providing workflowJournalStore", () => {
    const journal = new InMemoryJournalStore();
    const resolved = resolveDynamicWorkflowJournalStore({
      workflowJournalStore: () => journal,
    } as never);

    expect(resolved).toBe(journal);
  });
});

describe("dynamic workflow run service — resume", () => {
  const TWO_ASK_SCRIPT = [
    "interface Answer { text: string }",
    'const worker = agent("worker");',
    'const first = await worker.ask<Answer>("step one");',
    "const second = await worker.ask(`step two after ${first.text}`);",
    "return `${first.text}+${second}`;",
  ].join("\n");

  const RESUME_TOOL_CALL = createToolCallId("resume-origin");

  /**
   * Stage 1: Run a run to "ask#1 is completed, ask#2 is flying" and then cancel it.
   * The journal contains: actor (with session id), completed ask#1, running ask#2——
   * This is the form that resume wants to take over. The options object is held by the makeHarness closure, and the test can be performed between the two phases.
   * Rewrite actorScripts (the fresh runtime in phase 2 takes the script according to the current value).
   */
  async function cancelledMidFlight(options: HarnessOptions = {}) {
    options.actorScripts = {
      "actor#1@1": [{ kind: "submit", result: { text: "one" } }, { kind: "hang" }],
    };
    const harness = makeHarness(options);
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      parentSessionId: HARNESS_PARENT_SESSION,
      scriptText: TWO_ASK_SCRIPT,
      toolCallId: RESUME_TOOL_CALL,
      trace: traceFor("resume-phase1"),
    });
    await vi.waitFor(() => {
      expect(harness.journal.getNode(runId, "ask#2", 1)?.status).toBe("running");
    });
    expect(await harness.service.cancel(runId)).toBe(true);
    await settle(harness, runId);
    expect(harness.journal.getRun(runId)?.status).toBe("stopped");
    expect(harness.journal.getNode(runId, "ask#1", 1)?.status).toBe("completed");
    expect(harness.journal.getActor(runId, "actor#1", 1)?.sessionId).toBeDefined();
    return { harness, runId };
  }

  it("Restoring a canceled run: completing the node short circuit, redistributing on-fly nodes, and running to completed", async () => {
    const options: HarnessOptions = {};
    const { harness, runId } = await cancelledMidFlight(options);
    const linksAfterPhaseOne = harness.taskLinks.length;
    const persistsAfterPhaseOne = harness.persistedTitles.length;

    // Phase 2 script: the fresh runtime only needs to respond to the redistributed ask#2 (untyped → a piece of text).
    options.actorScripts = { "actor#1@1": [{ kind: "text", text: "two" }] };
    const result = await harness.service.resume?.(runId);
    expect(result).toMatchObject({ ok: true, runId, toolCallId: RESUME_TOOL_CALL });

    await settle(harness, runId);
    const snapshot = await harness.service.getTask(runId);
    expect(snapshot?.status).toBe("completed");
    expect(snapshot?.output).toBe("one+two");
    expect(harness.journal.getRun(runId)?.status).toBe("completed");

    // ask#1 is not re-run: a total of 3 model requests in two stages (submit + hang + text in stage 2),
    // If ask#1 is redispatched it will be 4 times. The actor runtime is constructed once per stage.
    expect(harness.order.filter((entry) => entry.startsWith("turn:")).length).toBe(3);
    expect(harness.order.filter((entry) => entry.startsWith("construct:")).length).toBe(2);
    // Rehydration: journaled actors are resuspended via resumeFromStore; session lines and task links are no longer rebuilt.
    expect(harness.resumeCalls).toHaveLength(1);
    expect(harness.taskLinks.length).toBe(linksAfterPhaseOne);
    expect(harness.persistedTitles.length).toBe(persistsAfterPhaseOne);

    // Event surface: sequence is monotonically continued across two stages; run-started appears twice; ask#1 is settled with a cached short-circuit.
    const sequences = harness.runEvents.map((event) => event.sequence);
    for (let i = 1; i < sequences.length; i++) {
      expect(sequences[i]!).toBeGreaterThan(sequences[i - 1]!);
    }
    expect(harness.runEvents.filter((event) => event.eventType === "run-started")).toHaveLength(2);
    const cachedSettles = harness.runEvents.filter(
      (event) =>
        event.eventType === "node-settled" &&
        (event.payload as { cached?: boolean }).cached === true,
    );
    expect(cachedSettles.length).toBeGreaterThanOrEqual(1);
  });

  it("cancel is still available after recovery (the registry entry is replaced with the new AbortController)", async () => {
    const options: HarnessOptions = {};
    const { harness, runId } = await cancelledMidFlight(options);

    options.actorScripts = { "actor#1@1": [{ kind: "hang" }] };
    const result = await harness.service.resume?.(runId);
    expect(result).toMatchObject({ ok: true });

    // The equal-weight dispatch ask#2 is actually flying (3rd model request in phase two).
    await vi.waitFor(() => {
      expect(harness.order.filter((entry) => entry.startsWith("turn:")).length).toBe(3);
    });
    expect(await harness.service.cancel(runId)).toBe(true);
    await settle(harness, runId);
    expect((await harness.service.getTask(runId))?.status).toBe("cancelled");
    expect(harness.journal.getRun(runId)?.status).toBe("stopped");
  });

  it("After resume returns, getTask immediately reports running (journal status has been reversed)", async () => {
    const options: HarnessOptions = {};
    const { harness, runId } = await cancelledMidFlight(options);

    options.actorScripts = { "actor#1@1": [{ kind: "hang" }] };
    await harness.service.resume?.(runId);
    // Not waiting for settlement: The synchronization prefix of launch has allowed the engine structure to complete the resume branch (updateRunStatus running).
    expect((await harness.service.getTask(runId))?.status).toBe("running");

    await harness.service.cancel(runId);
    await settle(harness, runId);
  });

  it("The stopped(interrupted) run from orphan convergence can be recovered, and the recovery will clear the old failure.", async () => {
    const { createHash } = await import("node:crypto");
    const journal = new SweepableJournalStore();
    const runId = "dwfrun-interrupted";
    journal.createRun({
      runId,
      parentSessionId: HARNESS_PARENT_SESSION,
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      scriptHash: createHash("sha256").update(TYPED_SCRIPT, "utf8").digest("hex"),
      toolCallId: "call-interrupted",
      caps: { maxConcurrency: 4 },
      spentTokens: 0,
      status: "stopped",
      stopReason: "interrupted",
      failure: { code: "Interrupted", message: "owning process exited" },
    });

    const harness = makeHarness({
      journal,
      actorScripts: { "actor#1@1": [{ kind: "submit", result: { text: "revived" } }] },
    });
    const result = await harness.service.resume?.(runId);
    expect(result).toMatchObject({ ok: true, runId, toolCallId: "call-interrupted" });

    await settle(harness, runId);
    const record = harness.journal.getRun(runId);
    expect(record?.status).toBe("completed");
    // Non-final state flipping clears the Interrupted residue (the new semantics of updateRunStatus take the real path).
    expect(record?.failure).toBeUndefined();
    expect(record?.stopReason).toBeUndefined();
    expect((await harness.service.getTask(runId))?.output).toBe("revived");
    // Empty journal (no actor records) → New persistence path without heavy hydration.
    expect(harness.resumeCalls).toHaveLength(0);
    expect(harness.persistedTitles).toHaveLength(1);
  });

  it("Fallback: Return to a new persistence path when resumeFromStore throws SessionNotFound", async () => {
    const options: HarnessOptions = { resumeSessionMissing: true };
    const { harness, runId } = await cancelledMidFlight(options);
    const persistsAfterPhaseOne = harness.persistedTitles.length;

    options.actorScripts = { "actor#1@1": [{ kind: "text", text: "two" }] };
    const result = await harness.service.resume?.(runId);
    expect(result).toMatchObject({ ok: true });

    await settle(harness, runId);
    expect((await harness.service.getTask(runId))?.status).toBe("completed");
    // Rehydration was attempted (journaled actor), failed and fell back: the session was persisted again.
    expect(harness.resumeCalls).toHaveLength(1);
    expect(harness.persistedTitles.length).toBe(persistsAfterPhaseOne + 1);
    // Rollback is warning, not silent.
    expect(
      harness.logs.some(
        (log) =>
          log.level === "warn" &&
          log.context?.event === "dynamic_workflow.actor.rehydrate_fallback",
      ),
    ).toBe(true);
  });
});

/**
 * Persistence and replay of actual parameters (docs/dynamic-workflow/launch.md "Running a saved workflow").
 *
 * This group adheres to one sentence: **resume replays the saved actual parameters and never accepts new **. Failure mode is quiet - a
 * When the restored run is run again with `{}`, the script goes to another branch, but nothing can be seen on the run panel.
 */
describe("dynamic workflow run service — run args", () => {
  // Bring actual parameters to the product: In this way, "whether the actual parameters have reached the sandbox" is a fact that can be seen directly from getTask.
  // Rather than something that needs to be inferred by indirect counting.
  const ARGS_SCRIPT = [
    "interface Answer { text: string }",
    'const a = await agent("worker").ask<Answer>(`work on ${String(args.target)}`);',
    "return `${String(args.target)}:${a.text}`;",
  ].join("\n");

  it("Drop the actual parameters received by submit and inject it into the sandbox", async () => {
    const harness = makeHarness({
      actorScripts: { "actor#1@1": [{ kind: "submit", result: { text: "done" } }] },
    });

    const runId = await submitRun(harness, {
      args: { target: "packages/core" },
      cwd: TEST_CWD,
      parentSessionId: HARNESS_PARENT_SESSION,
      scriptText: ARGS_SCRIPT,
      trace: traceFor("args-submit"),
    });
    await settle(harness, runId);

    expect(harness.journal.getRun(runId)?.args).toEqual({ target: "packages/core" });
    // Logging is only half the story: the product proves that this actual parameter has really been injected into the sandbox and read by the script.
    const snapshot = await harness.service.getTask(runId);
    expect(snapshot?.status).toBe("completed");
    expect(snapshot?.output).toBe("packages/core:done");
  });

  it("Inline run does not implement the parameter column (the old line and the parameterless run take the same absent path)", async () => {
    const harness = makeHarness({
      actorScripts: { "actor#1@1": [{ kind: "submit", result: { text: "x" } }] },
    });

    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      parentSessionId: HARNESS_PARENT_SESSION,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("args-absent"),
    });
    await settle(harness, runId);

    expect(harness.journal.getRun(runId)?.args).toBeUndefined();
  });

  it("resume replays persistent arguments, and the resume entry cannot accept new arguments at all.", async () => {
    const options: HarnessOptions = {
      actorScripts: { "actor#1@1": [{ kind: "hang" }] },
    };
    const harness = makeHarness(options);
    const runId = await submitRun(harness, {
      args: { target: "original-target" },
      cwd: TEST_CWD,
      parentSessionId: HARNESS_PARENT_SESSION,
      scriptText: ARGS_SCRIPT,
      trace: traceFor("args-resume"),
    });
    await vi.waitFor(() => {
      expect(harness.journal.getNode(runId, "ask#1", 1)?.status).toBe("running");
    });
    expect(await harness.service.cancel(runId)).toBe(true);
    await settle(harness, runId);

    options.actorScripts = { "actor#1@1": [{ kind: "submit", result: { text: "resumed" } }] };
    // The signature of resume only accepts runId: changing the actual parameters is **unable to express** at this entry, and that is the design——
    // Changing actual parameters = a new run = a new confirmation window.
    expect(await harness.service.resume?.(runId)).toMatchObject({ ok: true, runId });
    await settle(harness, runId);

    // The resumed run still uses the approved actual parameters, and the records have not been overwritten by resume.
    expect(harness.journal.getRun(runId)?.args).toEqual({ target: "original-target" });
    const resumed = await harness.service.getTask(runId);
    expect(resumed?.status).toBe("completed");
    // The actual parameter in the product is the one approved for the first time: resume replays it without re-collection.
    expect(resumed?.output).toBe("original-target:resumed");
  });

  // GUI "Configuration" reruns the precursor's own script (docs/dynamic-workflow/launch.md "Changing a run's settings from the
  // GUI"): `inheritArgs` allows the revision to inherit the actual parameters dropped by the predecessor; the tool path is not passed, and the revision still has no actual parameters.
  it("amend takes no actual parameters by default; inheritArgs inherits the copy dropped by the predecessor and injects it into the sandbox.", async () => {
    const options: HarnessOptions = {
      actorScripts: { "actor#1@1": [{ kind: "hang" }] },
    };
    const harness = makeHarness(options);
    const runA = await submitRun(harness, {
      args: { target: "packages/core" },
      cwd: TEST_CWD,
      parentSessionId: HARNESS_PARENT_SESSION,
      scriptText: ARGS_SCRIPT,
      trace: traceFor("args-amend-a"),
    });
    await vi.waitFor(() => {
      expect(harness.journal.getNode(runA, "ask#1", 1)?.status).toBe("running");
    });

    options.actorScripts = { "actor#1@1": [{ kind: "submit", result: { text: "kept" } }] };
    const inherited = await amendRun(harness, {
      cwd: TEST_CWD,
      inheritArgs: true,
      parentSessionId: HARNESS_PARENT_SESSION,
      predecessorRunId: runA,
      scriptText: ARGS_SCRIPT,
      trace: traceFor("args-amend-b"),
    });
    await settle(harness, inherited.runId);
    expect(harness.journal.getRun(inherited.runId)?.args).toEqual({ target: "packages/core" });
    expect((await harness.service.getTask(inherited.runId))?.output).toBe("packages/core:kept");

    // Tool path (do not pass inheritArgs): Revise again from the same predecessor, new run without actual parameters. Front drive hangs without completion
    // of ask, the boundary preflight passes naturally.
    const plain = await amendRun(harness, {
      cwd: TEST_CWD,
      parentSessionId: HARNESS_PARENT_SESSION,
      predecessorRunId: runA,
      scriptText: ARGS_SCRIPT,
      trace: traceFor("args-amend-c"),
    });
    await settle(harness, plain.runId);
    expect(harness.journal.getRun(plain.runId)?.args).toBeUndefined();
  });
});

describe("dynamic workflow run service — resume gate", () => {
  it("unknown runId → not_found", async () => {
    const harness = makeHarness();
    await expect(harness.service.resume?.("dwfrun-nope")).resolves.toEqual({
      ok: false,
      reason: "not_found",
    });
  });

  it("completed run → not_resumable", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      parentSessionId: HARNESS_PARENT_SESSION,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("gate-completed"),
    });
    await settle(harness, runId);
    await expect(harness.service.resume?.(runId)).resolves.toEqual({
      ok: false,
      reason: "not_resumable",
    });
  });

  it("errored → not_resumable (if the script really fails, replay will only reproduce it verbatim)", async () => {
    const journal = new SweepableJournalStore();
    journal.createRun({
      runId: "dwfrun-script-failed",
      parentSessionId: HARNESS_PARENT_SESSION,
      scriptText: TYPED_SCRIPT,
      caps: { maxConcurrency: 4 },
      spentTokens: 0,
      status: "errored",
      failure: { code: "DriverError", message: "script threw" },
    });
    const harness = makeHarness({ journal });
    await expect(harness.service.resume?.("dwfrun-script-failed")).resolves.toEqual({
      ok: false,
      reason: "not_resumable",
    });
  });

  it("Record missing scriptText → script_missing", async () => {
    const journal = new SweepableJournalStore();
    journal.createRun({
      runId: "dwfrun-old",
      parentSessionId: HARNESS_PARENT_SESSION,
      caps: { maxConcurrency: 4 },
      spentTokens: 0,
      status: "stopped",
      stopReason: "user",
    });
    const harness = makeHarness({ journal });
    await expect(harness.service.resume?.("dwfrun-old")).resolves.toEqual({
      ok: false,
      reason: "script_missing",
    });
  });

  it("scriptHash is inconsistent with the original text → script_mismatch, journal status is not touched", async () => {
    const journal = new SweepableJournalStore();
    journal.createRun({
      runId: "dwfrun-tampered",
      parentSessionId: HARNESS_PARENT_SESSION,
      scriptText: TYPED_SCRIPT,
      scriptHash: "bogus-hash",
      caps: { maxConcurrency: 4 },
      spentTokens: 0,
      status: "stopped",
      stopReason: "user",
    });
    const harness = makeHarness({ journal });
    await expect(harness.service.resume?.("dwfrun-tampered")).resolves.toEqual({
      ok: false,
      reason: "script_mismatch",
    });
    // Rejection does not create registry entries and does not start the engine: the record remains stopped and can still be restored after repairing the record.
    expect(harness.journal.getRun("dwfrun-tampered")?.status).toBe("stopped");
  });

  // The old run after facade reconstruction (2026-09-15): The original text was written according to the facade at that time, and the current type check no longer passes.
  it("The original text cannot be compiled under the current facade → compile_failed carries bounded diagnosis, and the journal status is not touched", async () => {
    const journal = new SweepableJournalStore();
    const legacyScript =
      "const planner = agent('planner');\nawait planner.askWithOldFacade('x');\n";
    journal.createRun({
      runId: "dwfrun-legacy-facade",
      parentSessionId: HARNESS_PARENT_SESSION,
      scriptText: legacyScript,
      caps: { maxConcurrency: 4 },
      spentTokens: 0,
      status: "stopped",
      stopReason: "interrupted",
    });
    const harness = makeHarness({ journal });
    const result = await harness.service.resume?.("dwfrun-legacy-facade");
    expect(result).toMatchObject({ ok: false, reason: "compile_failed" });
    expect((result as { message?: string }).message).toMatch(/no longer compiles/);
    expect((result as { message?: string }).message).toMatch(/L\d+:C\d+/);
    expect(harness.journal.getRun("dwfrun-legacy-facade")?.status).toBe("stopped");
  });

  it("Same as runId flying → already_running", async () => {
    const harness = makeHarness({
      actorScripts: { "actor#1@1": [{ kind: "hang" }] },
    });
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      parentSessionId: HARNESS_PARENT_SESSION,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("gate-inflight"),
    });
    await vi.waitFor(() => {
      expect(harness.actorRuntimeInputs.length).toBeGreaterThan(0);
    });
    await expect(harness.service.resume?.(runId)).resolves.toEqual({
      ok: false,
      reason: "already_running",
    });
    await harness.service.cancel(runId);
    await settle(harness, runId);
  });
});

// Cold playback (docs/dynamic-workflow/presentation.md): journal → the same progress load as live.
// "Restart is consistent" becomes an assertable fact here: after running a run on the same sqlite journal, onRunEvent is used during live
// The payload sequence handed over is byte-for-byte equal to the playback sequence of a **new** service instance (registry empty = restart); both are shared
// The workflowRuns reduced by the reducer are naturally equal.
describe("dynamic workflow run service — replayProgressForSession (cold playback)", () => {
  const REPLAY_SCRIPT = [
    "interface Answer { text: string }",
    'const a = await agent("worker").ask<Answer>("do the thing");',
    'await artifact.markdown("summary", a.text);',
    "return a.text;",
  ].join("\n");

  /** Minimum artifact storage: only to enable `artifact.markdown` to be published (reading is not within the scope of this group of use cases). */
  function artifactStore(): ToolArtifactStorePort {
    let next = 0;
    return {
      writeToolResultArtifact: async (request) => {
        next += 1;
        return {
          id: `artifact-${next}`,
          uri: `pixcode-artifact://replay/artifact-${next}`,
          bytes: Buffer.byteLength(request.content, "utf8"),
          contentType: request.contentType ?? "text/plain",
          createdAt: new Date(0),
        };
      },
      readToolResultArtifact: async () => {
        throw new Error("not read in replay tests");
      },
      readToolResultBinaryArtifact: async () => {
        throw new Error("not read in replay tests");
      },
    };
  }

  function reduceAll(payloads: readonly DynamicWorkflowRunProgressPayload[]) {
    let state: WorkflowRunsState | undefined;
    for (const payload of payloads) {
      state = reduceWorkflowRunsState(state, payload as WorkflowRunProgressEnvelope) ?? state;
    }
    return state;
  }

  it("After running a run, the playback payload of the new instance is equal to the live payload byte by byte, and the reduction state is equal to the strict schema.", async () => {
    await withSqliteJournal(async (journal) => {
      const live = makeHarness({ artifactStore: artifactStore(), journal });
      const toolCallId = createToolCallId("call-replay");
      const runId = await submitRun(live, {
        cwd: projectCwd,
        name: "replay me",
        parentSessionId: HARNESS_PARENT_SESSION,
        scriptText: REPLAY_SCRIPT,
        toolCallId,
        trace: traceFor("replay-live"),
      });
      await settle(live, runId);
      expect(journal.getRun(runId)?.status).toBe("completed");
      // There are things to compare: actors, nodes, usage, products, and settlements are all on this run.
      const kinds = new Set(live.runEvents.map((event) => event.eventType));
      for (const kind of [
        "run-started",
        "actor-created",
        "node-settled",
        "usage-updated",
        "artifact-published",
        "run-settled",
      ]) {
        expect(kinds.has(kind)).toBe(true);
      }

      // "Restart" = create a service on the same journal: the registry is empty and there are no events in the memory.
      const cold = makeHarness({ artifactStore: artifactStore(), journal });
      const replayed = await cold.service.replayProgressForSession!({ excludeRunIds: new Set() });

      expect(replayed).toEqual(live.runEvents);
      // The host-derived fields must also be consistent on both sides: `concurrencyCeiling` only lives in the payload (the engine does not know how many cores the machine has),
      // One less key cast in cold playback is a silent projective fork - the equality assertion above is its guardrail, here is the statement "it does
      // "Present and default concurrent" is pinned separately so that the equality assertion will still pass when both sides are absent together.
      const startedCeiling = (event: DynamicWorkflowRunProgressPayload | undefined) =>
        (event?.payload as { concurrencyCeiling?: number } | undefined)?.concurrencyCeiling;
      const liveStarted = live.runEvents.find((event) => event.eventType === "run-started");
      const coldStarted = replayed.find((event) => event.eventType === "run-started");
      expect(startedCeiling(liveStarted)).toBe(resolveWorkflowDefaultConcurrency());
      expect(startedCeiling(coldStarted)).toBe(startedCeiling(liveStarted));
      const liveState = reduceAll(live.runEvents);
      const coldState = reduceAll(replayed);
      expect(coldState).toEqual(liveState);
      expect(coldState?.runs[0]).toMatchObject({
        runId,
        status: "completed",
        toolCallId: String(toolCallId),
      });
      expect(coldState?.runs[0]?.actors.length).toBeGreaterThan(0);
      expect(coldState?.runs[0]?.nodes.length).toBeGreaterThan(0);
      expect(coldState?.runs[0]?.usage.spentTokens).toBeGreaterThan(0);
      expect(workflowRunsStateSchema.parse(coldState)).toEqual(coldState);
    });
  });

  it("The canceled line also carries resumable; when the line is in final state and the event stream already contains run-settled, the second line will not be synthesized.", async () => {
    const journal = new SweepableJournalStore();
    preloadRun(journal, {
      runId: "dwfrun-cancelled",
      parentSessionId: HARNESS_PARENT_SESSION,
      scriptText: TYPED_SCRIPT,
      status: "stopped",
      stopReason: "user",
    });
    journal.appendEvent("dwfrun-cancelled", {
      type: "run-started",
      caps: { maxConcurrency: 4 },
    } as never);
    journal.appendEvent("dwfrun-cancelled", {
      type: "run-settled",
      status: "stopped",
      stopReason: "user",
    } as never);
    preloadRun(journal, {
      runId: "dwfrun-crashed",
      parentSessionId: HARNESS_PARENT_SESSION,
      scriptText: TYPED_SCRIPT,
      status: "errored",
      failure: { code: "DriverError", message: "script threw" },
    });
    journal.appendEvent("dwfrun-crashed", {
      type: "run-started",
      caps: { maxConcurrency: 4 },
    } as never);

    const harness = makeHarness({ journal });
    const replayed = await harness.service.replayProgressForSession!({ excludeRunIds: new Set() });
    const byRun = new Map<string, DynamicWorkflowRunProgressPayload[]>();
    for (const event of replayed) {
      byRun.set(event.runId, [...(byRun.get(event.runId) ?? []), event]);
    }
    // Already contains settle: exactly one, and resumable is added by row predicate (the settle event of the old journal does not have this bit).
    const cancelled = byRun.get("dwfrun-cancelled") ?? [];
    expect(cancelled.filter((event) => event.eventType === "run-settled")).toHaveLength(1);
    expect(cancelled.at(-1)?.payload).toMatchObject({
      status: "stopped",
      stopReason: "user",
      resumable: true,
    });
    // Script really fails: synthesize settle without resumable.
    const crashed = byRun.get("dwfrun-crashed") ?? [];
    expect(crashed.at(-1)?.payload).toEqual({
      status: "errored",
      error: { code: "DriverError", message: "script threw" },
    });
  });

  it("Exclusion set: Runs with existing runIds in the memory and in the registry will not be played back; runs of sibling sessions will not be entered; the upper bound is 8 and the oldest is given priority.", async () => {
    const journal = new SweepableJournalStore();
    for (let index = 1; index <= 10; index += 1) {
      preloadRun(journal, {
        runId: `dwfrun-old-${index}`,
        parentSessionId: HARNESS_PARENT_SESSION,
        scriptText: TYPED_SCRIPT,
        status: "completed",
      });
      journal.appendEvent(`dwfrun-old-${index}`, {
        type: "run-started",
        caps: { maxConcurrency: 4 },
      } as never);
      journal.appendEvent(`dwfrun-old-${index}`, {
        type: "run-settled",
        status: "completed",
      } as never);
    }
    preloadRun(journal, {
      runId: "dwfrun-sibling",
      parentSessionId: "ses_other",
      scriptText: TYPED_SCRIPT,
      status: "completed",
    });
    journal.appendEvent("dwfrun-sibling", {
      type: "run-started",
      caps: { maxConcurrency: 4 },
    } as never);

    const harness = makeHarness({ hangActors: true, journal });
    const inFlight = await submitRun(harness, {
      cwd: projectCwd,
      parentSessionId: HARNESS_PARENT_SESSION,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("replay-in-flight"),
    });
    await vi.waitFor(() => {
      expect(harness.actorRuntimeInputs.length).toBeGreaterThan(0);
    });

    const replayed = await harness.service.replayProgressForSession!({
      excludeRunIds: new Set(["dwfrun-old-10"]),
    });
    const order: string[] = [];
    for (const event of replayed) {
      if (order.at(-1) !== event.runId) order.push(event.runId);
    }
    // The enumeration surface gives the latest 8 items (old-3..old-10 and the 8 most recent items in the flying one), and the oldest is played back first;
    // Those who are flying and those who have been excluded are not there, and those who are talking to brothers are not there either.
    expect(order).not.toContain(inFlight);
    expect(order).not.toContain("dwfrun-old-10");
    expect(order).not.toContain("dwfrun-sibling");
    expect(order).toEqual([
      "dwfrun-old-4",
      "dwfrun-old-5",
      "dwfrun-old-6",
      "dwfrun-old-7",
      "dwfrun-old-8",
      "dwfrun-old-9",
    ]);

    expect(await harness.service.cancel(inFlight)).toBe(true);
    await settle(harness, inFlight);
  });

  it("Memory journal (no enumeration side): playback empty", async () => {
    const harness = makeHarness({ journal: new InMemoryJournalStore() });
    await expect(
      harness.service.replayProgressForSession!({ excludeRunIds: new Set() }),
    ).resolves.toEqual([]);
  });
});

describe("dynamic workflow run service — listRunsForSession", () => {
  it("Return the run summary of this session, resumable has the same origin as the resume gate", async () => {
    const journal = new SweepableJournalStore();
    const seed = (input: {
      runId: string;
      status: RunStatus;
      failure?: { code: string; message: string };
      stopReason?: RunStopReason;
      toolCallId?: string;
      parentSessionId?: string;
    }): void => {
      journal.createRun({
        runId: input.runId,
        parentSessionId: input.parentSessionId ?? HARNESS_PARENT_SESSION,
        scriptText: TYPED_SCRIPT,
        caps: { maxConcurrency: 4 },
        spentTokens: 0,
        status: input.status,
        ...(input.stopReason === undefined ? {} : { stopReason: input.stopReason }),
        ...(input.failure === undefined ? {} : { failure: input.failure as never }),
        ...(input.toolCallId === undefined ? {} : { toolCallId: input.toolCallId }),
      });
    };
    seed({ runId: "dwfrun-done", status: "completed", toolCallId: "call-done" });
    seed({
      runId: "dwfrun-stopped",
      status: "stopped",
      stopReason: "user",
      toolCallId: "call-stopped",
    });
    seed({
      runId: "dwfrun-interrupted",
      status: "stopped",
      stopReason: "interrupted",
      failure: { code: "Interrupted", message: "owning process exited" },
    });
    seed({
      runId: "dwfrun-crashed",
      status: "errored",
      failure: { code: "DriverError", message: "script threw" },
    });
    seed({
      runId: "dwfrun-other",
      status: "stopped",
      stopReason: "user",
      parentSessionId: "ses_other",
    });

    const harness = makeHarness({ journal });
    const summaries = await harness.service.listRunsForSession?.();

    expect(summaries?.map((summary) => summary.runId).sort()).toEqual([
      "dwfrun-crashed",
      "dwfrun-done",
      "dwfrun-interrupted",
      "dwfrun-stopped",
    ]);
    const byId = new Map(summaries?.map((summary) => [summary.runId, summary]));
    expect(byId.get("dwfrun-stopped")).toMatchObject({
      resumable: true,
      status: "stopped",
      stopReason: "user",
      toolCallId: "call-stopped",
    });
    expect(byId.get("dwfrun-interrupted")).toMatchObject({
      failureCode: "Interrupted",
      resumable: true,
      status: "stopped",
      stopReason: "interrupted",
    });
    expect(byId.get("dwfrun-done")).toMatchObject({ resumable: false, status: "completed" });
    expect(byId.get("dwfrun-crashed")).toMatchObject({
      failureCode: "DriverError",
      resumable: false,
    });
  });

  it("When journal does not have enumeration capability (memory implementation), it returns an empty list instead of throwing an error.", async () => {
    const harness = makeHarness({ journal: new InMemoryJournalStore() });
    await expect(harness.service.listRunsForSession?.()).resolves.toEqual([]);
  });

  // label is shared with the tool surface resolveDynamicWorkflowRunLabel: the enumeration surface spells it out once, and the same run
  // Two names will be displayed in /dwf list and tool card (docs/dynamic-workflow/launch.md "`/dwf`").
  it("label follows the same derivation chain of name → first line of script → runId", async () => {
    const journal = new SweepableJournalStore();
    const seed = (input: { runId: string; name?: string; scriptText?: string }): void => {
      journal.createRun({
        runId: input.runId,
        parentSessionId: HARNESS_PARENT_SESSION,
        ...(input.scriptText === undefined ? {} : { scriptText: input.scriptText }),
        ...(input.name === undefined ? {} : { name: input.name }),
        caps: { maxConcurrency: 4 },
        spentTokens: 0,
        status: "completed",
      });
    };
    seed({ runId: "dwfrun-named", name: "nightly audit", scriptText: TYPED_SCRIPT });
    seed({ runId: "dwfrun-unnamed", scriptText: TYPED_SCRIPT });
    // A completely blank name is equivalent to no name - otherwise the list will be a blank line that cannot be clicked.
    seed({ runId: "dwfrun-blank", name: "   ", scriptText: TYPED_SCRIPT });
    seed({ runId: "dwfrun-bare" });

    const harness = makeHarness({ journal });
    const byId = new Map(
      (await harness.service.listRunsForSession?.())?.map((summary) => [summary.runId, summary]),
    );

    expect(byId.get("dwfrun-named")?.label).toBe("nightly audit");
    expect(byId.get("dwfrun-unnamed")?.label).toBe("interface Answer { text: string }");
    expect(byId.get("dwfrun-blank")?.label).toBe("interface Answer { text: string }");
    expect(byId.get("dwfrun-bare")?.label).toBe("dwfrun-bare");
  });

  // updatedAt directly reads the time_updated of the journal line: `RunRecord` does not carry time, so the enumeration surface must be narrowly projected
  // row type (DwfRunSessionListItem) - falling back to RunRecord will silently make this field undefined.
  it("updatedAt transparently transmits time_updated of journal rows", async () => {
    const journal = new SweepableJournalStore();
    preloadRun(journal, {
      runId: "dwfrun-timed",
      parentSessionId: HARNESS_PARENT_SESSION,
      scriptText: TYPED_SCRIPT,
      status: "completed",
    });

    const harness = makeHarness({ journal });
    const [summary] = (await harness.service.listRunsForSession?.()) ?? [];

    expect(summary?.updatedAt).toBe(journal.rowTimeOf("dwfrun-timed"));
  });

  // Failure must survive the narrow projection: the model surface must report failureCode / failureMessage (the fact that "the process died"
  // Taking the Interrupted code as the second evidence), resumable is determined by status === "stopped".
  it("Narrow projection still has failure, stopped (interrupted) and can be restored", async () => {
    const journal = new SweepableJournalStore();
    preloadRun(journal, {
      runId: "dwfrun-interrupted",
      failure: { code: "Interrupted", message: "owning process exited" },
      parentSessionId: HARNESS_PARENT_SESSION,
      scriptText: TYPED_SCRIPT,
      status: "stopped",
      stopReason: "interrupted",
    });

    const harness = makeHarness({ journal });
    const [summary] = (await harness.service.listRunsForSession?.()) ?? [];

    expect(summary).toMatchObject({
      failureCode: "Interrupted",
      failureMessage: "owning process exited",
      resumable: true,
      status: "stopped",
      stopReason: "interrupted",
    });
  });
});

// ————————————————————————————————————————————————————————————————
// amend-resume (amend-resume): apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md
// ————————————————————————————————————————————————————————————————

/**
 * A named actor asks twice + once world-read script; the `tail` parameter changes the text of the second question.
 * Therefore, seq 0 always hits and seq 1 always diverges - this is exactly what "prefix hit/divergence point live" should observe.
 */
function amendScript(tail: string): string {
  return [
    "interface Answer { text: string }",
    'const w = agent("worker");',
    'const paths = await files.glob("src/**/*.ts");',
    'const first = await w.ask<Answer>("first question");',
    `const last = await w.ask<Answer>(${JSON.stringify(tail)});`,
    "return `${first.text}|${last.text}|${paths.length}`;",
  ].join("\n");
}

/**
 * Asked once for each of the two named actors: Rebuilding the use case after a crash relies on it to leave "unconsumed imports" on beta.
 *
 * Postscript 2026-09-12: persona no longer declares the tool level, so any ask difference to live will **turn off** the import cache
 * (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md). Imports of beta after revising alpha are permanently invalidated - rebuild after crash
 * The table that comes out is only used to prove "closing door judgment is recovered from the event" on this path. For the hit path, see the world node use case.
 */
const TWO_ACTOR_SCRIPT = [
  "interface Answer { text: string }",
  'const alpha = agent("alpha");',
  'const beta = agent("beta");',
  'const a = await alpha.ask<Answer>("alpha question");',
  'const b = await beta.ask<Answer>("beta question");',
  "return `${a.text}|${b.text}`;",
].join("\n");

/** The node-settled events of a certain run (including the cached flag), in order of occurrence. */
function settledEvents(
  harness: Harness,
  runId: string,
): { siteId: string; ordinal: number; cached: boolean }[] {
  return harness.runEvents
    .filter((event) => event.runId === runId && event.eventType === "node-settled")
    .map((event) => {
      const instance = event.payload.instance as { siteId: string; ordinal: number };
      return { ...instance, cached: event.payload.cached === true };
    });
}

/** The model is really adjusted several times (each turn of scriptedModelAdapter). */
function turnCount(harness: Harness): number {
  return harness.order.filter((entry) => entry.startsWith("turn:")).length;
}

/**
 * Hide a run from `getRun` (when the predecessor is cleared). The memory journal has not deleted the face, but this
 * The observation point of the degradation path happens to be only getRun - Proxy only changes this method, and the rest (including orphan convergence/enumeration capability detection)
 * Forward as is.
 */
function withHiddenRun(journal: JournalStorePort, hiddenRunId: string): JournalStorePort {
  return new Proxy(journal, {
    get(target, prop) {
      if (prop === "getRun") {
        return (runId: string) => (runId === hiddenRunId ? undefined : journal.getRun(runId));
      }
      const value = Reflect.get(target, prop, target);
      return typeof value === "function" ? (value as () => unknown).bind(target) : value;
    },
  }) as JournalStorePort;
}

// docs/dynamic-workflow/launch.md「Keeping the predecessor's script」：AmendWorkflow omitting `script`
// Read the script of the predecessor archive through getScript in resolveInput - it is the same byte that is replayed by resume; `path` is revised
// `script_unchanged` is what preflight reads (more bytes, not hashes). It is a separate reading,
// Do not enter getTask snapshot: Snapshot is polled by the background tracker, script is the largest string on the port.
describe("dynamic workflow run service — getScript (revised script inherited from predecessor)", () => {
  it("Return the byte-by-byte script_text on the journal line (no trim, no line breaks)", async () => {
    const journal = new SweepableJournalStore();
    const harness = makeHarness({ journal });
    const script = `${TYPED_SCRIPT}\r\n// Trailing note: byte by byte\n\n`;
    preloadRun(journal, { runId: "dwfrun-stored", scriptText: script, status: "errored" });

    expect(await harness.service.getScript!("dwfrun-stored")).toBe(script);
  });

  it("If there is no script on the line (the old run before dropping the library) and unknown run, undefined will be returned.", async () => {
    const journal = new SweepableJournalStore();
    const harness = makeHarness({ journal });
    preloadRun(journal, { runId: "dwfrun-scriptless", status: "completed" });

    expect(await harness.service.getScript!("dwfrun-scriptless")).toBeUndefined();
    expect(await harness.service.getScript!("dwfrun-nope")).toBeUndefined();
  });

  it("Read the script on the registry entry in the gap between submit → createRun", async () => {
    await withSqliteJournal(async (real) => {
      const hidden = new Set<string>();
      const harness = makeHarness({ hangActors: true, journal: hideRunsFromReads(real, hidden) });
      const runId = await submitRun(harness, {
        cwd: TEST_CWD,
        scriptText: TYPED_SCRIPT,
        trace: traceFor("get-script-gap"),
      });
      hidden.add(runId);

      expect(await harness.service.getScript!(runId)).toBe(TYPED_SCRIPT);

      await harness.service.cancel(runId);
      await settle(harness, runId);
    });
  });

  it("It is still readable after closing: it is a read-only surface, not a startup entrance", async () => {
    const journal = new SweepableJournalStore();
    const harness = makeHarness({ journal });
    preloadRun(journal, { runId: "dwfrun-closed", scriptText: TYPED_SCRIPT, status: "completed" });
    await harness.service.close();

    expect(await harness.service.getScript!("dwfrun-closed")).toBe(TYPED_SCRIPT);
  });
});

describe("dynamic workflow run service — amend's door", () => {
  it("The predecessor does not exist → run_not_found, and no run is created.", async () => {
    const journal = new SweepableJournalStore();
    const createRun = vi.spyOn(journal, "createRun");
    const harness = makeHarness({ journal });

    const result = await harness.service.amend!({
      cwd: TEST_CWD,
      predecessorRunId: "dwfrun-nope",
      scriptText: TYPED_SCRIPT,
      trace: traceFor("amend-missing"),
    });

    expect(result).toEqual({ ok: false, reason: "run_not_found" });
    // Rejection means zero side effects: no lines, no registry entries, no flying engines.
    expect(createRun).not.toHaveBeenCalled();
    expect(harness.actorRuntimeInputs).toEqual([]);
  });

  // docs/execution-engine.md "Amend-resume": Flying precursors are no longer rejected (old `not_amendable`), but amend
  // Stop with `{ superseded: newRunId }`, wait for it to resolve, then import and start the successor - one call, no "polling after stopping"
  // Stopped and resubmitted" race condition.
  it("The precursor is still flying → stop to stopped(superseded, supersededBy), wait for settlement, and restart the successor", async () => {
    const harness = makeHarness({ hangActors: true });
    const runA = await submitRun(harness, {
      cwd: TEST_CWD,
      name: "triage",
      scriptText: TYPED_SCRIPT,
      trace: traceFor("amend-live-a"),
    });
    // Wait until the actor session is established (ask has been dispatched and turn is in flight) before revising it.
    await vi.waitFor(() => {
      expect(harness.actorRuntimeInputs.length).toBeGreaterThan(0);
    });

    const amended = await amendRun(harness, {
      cwd: TEST_CWD,
      predecessorRunId: runA,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("amend-live-b"),
    });
    const runB = amended.runId;
    expect(runB).not.toBe(runA);
    expect(amended.supersededRunId).toBe(runA);

    // The predecessor has been settled when amend returns (await is its own settlement promise, not timeout).
    const a = harness.journal.getRun(runA);
    expect(a).toMatchObject({ status: "stopped", stopReason: "superseded", supersededBy: runB });
    expect(a?.failure).toBeUndefined();
    const snapshotA = await harness.service.getTask(runA);
    expect(snapshotA).toMatchObject({
      runStatus: "stopped",
      stopReason: "superseded",
      supersededBy: runB,
    });
    // The replaced run cannot be restored; the successor has a lineage pointer and inherits the name of the predecessor.
    expect(await harness.service.resume(runA)).toEqual({ ok: false, reason: "superseded" });
    expect((await harness.service.getTask(runB))?.resumedFrom).toBe(runA);
    await vi.waitFor(() => {
      expect(harness.journal.getRun(runB)).toMatchObject({ resumedFrom: runA, name: "triage" });
    });

    // Progress load: The predecessor's run-settled has supersededBy and **without** resumable; the successor's run-started has resumedFrom.
    const settledA = harness.runEvents.find(
      (event) => event.runId === runA && event.eventType === "run-settled",
    );
    expect(settledA?.payload).toMatchObject({ stopReason: "superseded", supersededBy: runB });
    expect(settledA?.payload).not.toHaveProperty("resumable");
    const startedB = harness.runEvents.find(
      (event) => event.runId === runB && event.eventType === "run-started",
    );
    expect(startedB?.payload).toMatchObject({ resumedFrom: runA });

    // Closure: The successor is also hung (the same hung actor script) and the user cancels it.
    expect(await harness.service.cancel(runB)).toBe(true);
    await settle(harness, runB);
  });

  it("When pre-check fails, the front-wheel drive is not stopped in flight", async () => {
    const harness = makeHarness({ hangActors: true });
    const runA = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("amend-preflight-a"),
    });
    await vi.waitFor(() => {
      expect(harness.actorRuntimeInputs.length).toBeGreaterThan(0);
    });
    // Let a predecessor of a completed ask have missing boundaries: the preflight must reject before stopping.
    harness.journal.putNode({
      runId: runA,
      siteId: "ask#99",
      ordinal: 99,
      kind: "ask",
      actorSiteId: "actor#1",
      actorOrdinal: 1,
      actorSeq: 7,
      inputHash: "h99",
      status: "completed",
      result: { text: "done" },
    });

    const result = await harness.service.amend!({
      cwd: TEST_CWD,
      predecessorRunId: runA,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("amend-preflight-b"),
    });
    expect(result).toEqual({ ok: false, reason: "missing_boundaries" });
    expect(harness.journal.getRun(runA)?.status).toBe("running");
    expect(harness.service.countLiveRuns()).toBe(1);

    expect(await harness.service.cancel(runA)).toBe(true);
    await settle(harness, runA);
  });

  it("The predecessor has been completed ask missing boundaries marker → missing_boundaries", async () => {
    const journal = new SweepableJournalStore();
    const harness = makeHarness({ journal });
    preloadRun(journal, { runId: "dwfrun-old", scriptText: TYPED_SCRIPT, status: "completed" });
    journal.putActor({
      runId: "dwfrun-old",
      siteId: "actor#1",
      ordinal: 1,
      name: "worker",
      persona: { name: "worker" },
      sessionId: "sess-old",
    });
    journal.putNode({
      runId: "dwfrun-old",
      siteId: "ask#1",
      ordinal: 1,
      kind: "ask",
      actorSiteId: "actor#1",
      actorOrdinal: 1,
      actorSeq: 0,
      inputHash: "h0",
      status: "completed",
      result: { text: "done" },
    });

    const result = await harness.service.amend!({
      cwd: TEST_CWD,
      predecessorRunId: "dwfrun-old",
      scriptText: TYPED_SCRIPT,
      trace: traceFor("amend-no-marker"),
    });

    expect(result).toEqual({ ok: false, reason: "missing_boundaries" });
  });

  // Revisable set = any final state. Completed and "script really failed" are exactly the two categories that plain resume excludes and revision is most useful for.
  it.each(["completed", "errored", "stopped"] as const)("the predecessor of terminal state %s passes the gate", async (status) => {
    const journal = new SweepableJournalStore();
    const harness = makeHarness({ journal });
    preloadRun(journal, { runId: `dwfrun-${status}`, scriptText: TYPED_SCRIPT, status });

    const result = await harness.service.amend!({
      cwd: TEST_CWD,
      predecessorRunId: `dwfrun-${status}`,
      scriptText: TYPED_SCRIPT,
      trace: traceFor(`amend-${status}`),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // The precursor has long been resolved: no supersededRunId.
    expect(result.supersededRunId).toBeUndefined();
    await settle(harness, result.runId);
    expect(harness.journal.getRun(result.runId)?.resumedFrom).toBe(`dwfrun-${status}`);
  });
});

describe("dynamic workflow run service — warm start of amend-resume", () => {
  // docs/dynamic-workflow/launch.mdEnd-to-end evidence of "Keeping the predecessor's script": the real AmendWorkflow
  // The tool (executor → resolveInput → getScript → prepareApproval → handler) is connected to the real run service.
  // The revision that only changes the concurrency upper bound runs the pre-eviction byte script, so every query hits the cache: zero turn, but the upper bound is replaced by a new value.
  it("AmendWorkflow omits script: the tool uses the precursor script via getScript, all caches are hit, and only the upper bound is changed.", async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), "pixcode-dwf-amend-keep-"));
    const store = await createSqliteSessionStore({ dbPath: join(tempRoot, "session.sqlite") });
    const journal = new SweepableJournalStore();
    try {
      const script = amendScript("second question");
      const before = makeHarness({
        actorScripts: {
          "actor#1@1": [
            { kind: "submit", result: { text: "one" } },
            { kind: "submit", result: { text: "two" } },
          ],
        },
        journal,
        sessionStore: store as never,
      });
      const runA = await submitRun(before, {
        cwd: TEST_CWD,
        scriptText: script,
        trace: traceFor("amend-keep-predecessor"),
      });
      await settle(before, runA);
      expect(journal.getRun(runA)?.caps.maxConcurrency).not.toBe(1);

      // Revised run actors do not have any scripted answers: whenever a question is asked and transferred to live, it will not get the result.
      const after = makeHarness({ journal, sessionStore: store as never });
      const registry = createToolRegistry();
      const amendEntry = builtInTools.find((entry) => entry.metadata.name === "AmendWorkflow");
      expect(amendEntry).toBeDefined();
      registry.register(amendEntry!);
      const sessionId = createSessionId("amend-keep-tool");
      const turnId = createTurnId("amend-keep-tool");
      const traceContext = createRootTraceContext({ sessionId, turnId });
      const permissionAsks: string[] = [];
      const executor = createToolExecutor({
        emitEvent: async () => {},
        dynamicWorkflowRunPort: after.service,
        mode: "build",
        // The precursor does not belong to this session (submit does not include parentSessionId): a pop-up window will appear, which is agreed here.
        permissionBroker: {
          async requestPermission(request) {
            permissionAsks.push(JSON.stringify(request));
            return { decision: "allow" as const };
          },
        },
        permissionService: new PermissionService(defaultPermissionConfig),
        registry,
        sessionId,
        turnId,
        traceContext,
        workingDirectory: TEST_CWD,
      });

      const result = await executor.execute(
        {
          id: createToolCallId("amend-keep-tool"),
          input: { run_id: runA, max_concurrency: 1 },
          name: "AmendWorkflow",
        },
        { traceContext },
      );

      expect(result.success).toBe(true);
      // Confirm that the window is reviewing the script that will be run (backfilling the input parameters), with the "inherit" flag.
      expect(permissionAsks).toHaveLength(1);
      expect(permissionAsks[0]).toContain('"script_inherited":true');
      const output = result.output as { backgroundTaskId?: string; response: string };
      const runB = output.backgroundTaskId;
      expect(runB).toBeDefined();
      expect(output.response).toContain(`The script of run ${runA} started unchanged`);
      await settle(after, runB!);

      const rowB = journal.getRun(runB!);
      expect(rowB?.scriptText).toBe(script);
      expect(rowB?.caps.maxConcurrency).toBe(1);
      expect(rowB?.resumedFrom).toBe(runA);
      // There is also a script that is used (docs/dynamic-workflow/launch.md "Provenance"): the precursor has not recorded the file, so the tool
      // Complete the archived script as a draft, and the new run will remember it - edit this file for the next revision, there is no need to copy it inline.
      const recordedScriptPath = (await after.service.getTask(runB!))?.scriptPath;
      expect(recordedScriptPath).toBeDefined();
      expect(readFileSync(recordedScriptPath!, "utf8")).toBe(script);
      expect((await after.service.getTask(runB!))?.output).toBe("one|two|0");
      expect(turnCount(after)).toBe(0);
      expect(settledEvents(after, runB!)).toEqual([
        { siteId: "world-read#1", ordinal: 1, cached: true },
        { siteId: "ask#1", ordinal: 1, cached: true },
        { siteId: "ask#2", ordinal: 1, cached: true },
      ]);
    } finally {
      store.close();
      await rm(tempRoot, { force: true, recursive: true });
    }
  });

  // docs/dynamic-workflow/presentation.md End-to-end evidence of "Subagent transcripts" and "Reduction":
  // Revised run starts from an empty table, and the cache hit is not node-queued - the settlement of the hit must name the sub-agent yourself, otherwise the GUI
  // A subagent that is hit by all ask is "to be started", and clicked is "not started yet" (2026-09-22 user report).
  it("Modify the cache hit of run to be assigned to the name of the subagent, and the transcript points to the session in the predecessor that actually has the message; after the difference, it is replaced with the current run.", async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), "pixcode-dwf-amend-attrib-"));
    const store = await createSqliteSessionStore({ dbPath: join(tempRoot, "session.sqlite") });
    const journal = new SweepableJournalStore();
    try {
      const before = makeHarness({
        actorScripts: {
          "actor#1@1": [
            { kind: "submit", result: { text: "one" } },
            { kind: "submit", result: { text: "two" } },
          ],
        },
        journal,
        sessionStore: store as never,
      });
      const runA = await submitRun(before, {
        cwd: TEST_CWD,
        scriptText: amendScript("second question"),
        trace: traceFor("amend-attrib-predecessor"),
      });
      await settle(before, runA);
      const predecessorSession = before.runEvents.find(
        (event) => event.runId === runA && event.eventType === "actor-created",
      )?.actorSessionId;
      expect(predecessorSession).toBeDefined();
      expect((await store.messages({ sessionID: predecessorSession! })).length).toBeGreaterThan(0);

      // ——Revision of the same script: every question hits, zero turns.
      const same = makeHarness({ journal, sessionStore: store as never });
      const unchanged = await amendRun(same, {
        cwd: TEST_CWD,
        predecessorRunId: runA,
        scriptText: amendScript("second question"),
        trace: traceFor("amend-attrib-same"),
      });
      await settle(same, unchanged.runId);
      expect(turnCount(same)).toBe(0);
      const ownSession = same.runEvents.find(
        (event) => event.runId === unchanged.runId && event.eventType === "actor-created",
      )?.actorSessionId;
      expect(ownSession).toBeDefined();
      expect(ownSession).not.toBe(predecessorSession);

      const cachedRun = reduceAll(same)?.runs.find((run) => run.runId === unchanged.runId);
      expect(
        cachedRun?.nodes.map((node) => [
          node.siteId,
          node.cached === true,
          node.actorSiteId === undefined ? null : `${node.actorSiteId}@${node.actorOrdinal}`,
        ]),
      ).toEqual([
        ["world-read#1", true, null],
        ["ask#1", true, "actor#1@1"],
        ["ask#2", true, "actor#1@1"],
      ]);
      expect(cachedRun?.nodes.find((node) => node.siteId === "ask#2")?.instructionsHead).toBe(
        "second question",
      );
      // This run has never created a session for it: the transcript needs to be read in the precursor, and that session really contains news.
      expect(cachedRun?.actors).toMatchObject([
        { siteId: "actor#1", ordinal: 1, status: "completed", sessionId: predecessorSession },
      ]);

      // ——The second question has been revised: the first question is hit (precursor session), and the second question is live (the session of this run, with a prefix in the seed).
      const diverged = makeHarness({
        actorScripts: { "actor#1@1": [{ kind: "submit", result: { text: "revised" } }] },
        journal,
        sessionStore: store as never,
      });
      const revised = await amendRun(diverged, {
        cwd: TEST_CWD,
        predecessorRunId: runA,
        scriptText: amendScript("second question, revised"),
        trace: traceFor("amend-attrib-revised"),
      });
      await settle(diverged, revised.runId);
      const revisedSession = diverged.runEvents.find(
        (event) => event.runId === revised.runId && event.eventType === "actor-created",
      )?.actorSessionId;
      const firstSettle = diverged.runEvents.find(
        (event) =>
          event.runId === revised.runId &&
          event.eventType === "node-settled" &&
          (event.payload.instance as { siteId: string }).siteId === "ask#1",
      );
      expect(firstSettle?.payload).toMatchObject({
        cached: true,
        kind: "ask",
        actor: { siteId: "actor#1", ordinal: 1 },
        sourceSessionId: predecessorSession,
      });
      const revisedRun = reduceAll(diverged)?.runs.find((run) => run.runId === revised.runId);
      expect(revisedRun?.actors).toMatchObject([
        { siteId: "actor#1", status: "completed", sessionId: revisedSession },
      ]);
      expect((await store.messages({ sessionID: revisedSession! })).length).toBeGreaterThan(0);
    } finally {
      store.close();
      await rm(tempRoot, { force: true, recursive: true });
    }
  });

  it("Prefix zero dispatch hits, divergence points, live, boundary and lineage fallback", async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), "pixcode-dwf-amend-"));
    const store = await createSqliteSessionStore({ dbPath: join(tempRoot, "session.sqlite") });
    const journal = new SweepableJournalStore();
    try {
      // —— Pioneer run: Both questions are live, and the boundaries and conversations are really missing.
      const before = makeHarness({
        actorScripts: {
          "actor#1@1": [
            { kind: "submit", result: { text: "one" } },
            { kind: "submit", result: { text: "two" } },
          ],
        },
        journal,
        sessionStore: store as never,
      });
      const runA = await submitRun(before, {
        cwd: TEST_CWD,
        scriptText: amendScript("second question"),
        trace: traceFor("amend-predecessor"),
      });
      await settle(before, runA);
      expect((await before.service.getTask(runA))?.output).toBe("one|two|0");
      expect(turnCount(before)).toBe(2);

      // ——Revised run: only change the second question.
      const after = makeHarness({
        actorScripts: { "actor#1@1": [{ kind: "submit", result: { text: "revised" } }] },
        journal,
        sessionStore: store as never,
      });
      const submitted = await after.service.amend!({
        cwd: TEST_CWD,
        predecessorRunId: runA,
        scriptText: amendScript("second question, revised"),
        trace: traceFor("amend-run"),
      });
      expect(submitted.ok).toBe(true);
      if (!submitted.ok) return;
      const runB = submitted.runId;
      await settle(after, runB);

      // The answer to the first question comes from the predecessor, and the answer to the second question comes from the new driver.
      expect((await after.service.getTask(runB))?.output).toBe("one|revised|0");
      // The dispatch after the divergence is the only one: prefix zero token, zero call.
      expect(turnCount(after)).toBe(1);

      // Both world-read and seq 0's ask are resolved as cached; the different seq 1 is not.
      const settledB = settledEvents(after, runB);
      expect(settledB).toEqual([
        { siteId: "world-read#1", ordinal: 1, cached: true },
        { siteId: "ask#1", ordinal: 1, cached: true },
        { siteId: "ask#2", ordinal: 1, cached: false },
      ]);

      // The hit must hit the **true line**, and the boundaries are copied together - otherwise runB itself cannot be revised (the basis of chain revision).
      const cachedNode = journal.getNode(runB, "ask#1", 1);
      const sourceNode = journal.getNode(runA, "ask#1", 1);
      expect(cachedNode?.status).toBe("completed");
      expect(cachedNode?.result).toEqual({ text: "one" });
      expect(cachedNode?.messageBoundary).toBe(sourceNode?.messageBoundary);
      expect(cachedNode?.actorSeq).toBe(0);

      // lineage is a row-level fact: confirmation windows and detail pages "continued from run X" are rendered from it.
      expect(journal.getRun(runB)?.resumedFrom).toBe(runA);
      // Precursor read-only: The rows and nodes of runA are not changed by one byte.
      expect(journal.getRun(runA)?.status).toBe("completed");
      expect(journal.getRun(runA)?.resumedFrom).toBeUndefined();

      // Sessions of different actors are truncated and copied: the new session id and content are the first N items of the source session.
      const sourceSession = journal.getActor(runA, "actor#1", 1)?.sessionId;
      const amendedSession = after.actorRuntimeInputs[0]!.sessionId;
      expect(amendedSession).not.toBe(sourceSession);
      // There is the copied prefix first in the session, and then there is the message generated by the different one, so the length is strictly greater than the boundary.
      const seeded = await store.messages({ sessionID: amendedSession });
      expect(seeded.length).toBeGreaterThan(sourceNode!.messageBoundary!);
      // The accounting is based on the copied prefix followed by the following: the new run's own bounds = the current session length. count offset
      // Copying across prefixes remains unchanged. It is this that allows runB to be used as a precursor (chain revision).
      expect(journal.getNode(runB, "ask#2", 1)?.messageBoundary).toBe(seeded.length);
      // After copying, follow the existing heavy hydration machine instead of creating a new hydration path.
      expect(after.resumeCalls).toContain(amendedSession);

      // Pin inheritance: When the run is first dispatched, the run has not yet parsed the results, and the pin can only come from the predecessor.
      expect(after.actorRuntimeInputs[0]!.pinnedModel).toBe(
        journal.getActor(runA, "actor#1", 1)?.resolvedModel,
      );
    } finally {
      store.close();
      await rm(tempRoot, { force: true, recursive: true });
    }
  });

  // ————————————————————————————————————————————————————————————————
  // Continuation of ask on the fly (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md
  // "What is imported" "How the engine consumes the cache")
  // ————————————————————————————————————————————————————————————————

  /** "role + text" for each message in a session; seed copying will recast the id, so only the text can withstand cross-session comparison. */
  async function transcriptOf(
    store: { messages(input: { sessionID: SessionId }): Promise<MessageWithParts[]> },
    sessionId: SessionId,
  ): Promise<string[]> {
    const messages = await store.messages({ sessionID: sessionId });
    return messages.map((message) => {
      const text = message.parts
        .map((part) => (part.type === "text" ? part.text : `<${part.type}>`))
        .join("");
      return `${message.info.role}:${text}`;
    });
  }

  /**
   * The precursor ran to "The first question has been completed and the second question is flying" and then stopped, revising it with a **byte by byte identical** script.
   *
   * This is the half of the conversation that this feature is meant to save: the transcript where the second question was never resolved and had no boundaries to import, but it ran out
   * Still in the precursor session. The revision reissues the same command at the same location (the inputHash matches), so the new session starts from that period.
   * Transcribe and run instead of throwing it away and starting over.
   */
  /**
   * The precursor of "The first question has been completed and the second question is flying" is running on the same service (revising a running run can only be done by
   * The service that owns it stops, see amendDynamicWorkflowRun's on-the-fly determination).
   *
   * `plan` is a **variable** plan: the predecessor adapter has handed over its pending promise and will not read it again;
   * The actor runtime of the revised run is newly created and the table is reread from index 0. So replacing the contents of the table is equivalent to giving
   * Later, he changed his answer.
   */
  async function liveMidAskPredecessor(input: {
    journal: SweepableJournalStore;
    label: string;
    quiesceMs?: number;
    script: string;
    /** How to hang up the second question: ignore the cancellation (normal provider) or ignore the cancellation (the session will never be finished). */
    stall: "hang-until-cancelled" | "hang";
    store: Awaited<ReturnType<typeof createSqliteSessionStore>>;
  }): Promise<{ harness: Harness; plan: ActorPlan[]; prefixBoundary: number; runA: string }> {
    const { journal, label, script, stall, store } = input;
    const plan: ActorPlan[] = [{ kind: "submit", result: { text: "one" } }, { kind: stall }];
    const harness = makeHarness({
      actorScripts: { "actor#1@1": plan },
      journal,
      ...(input.quiesceMs === undefined ? {} : { quiesceMs: input.quiesceMs }),
      sessionStore: store as never,
    });
    const runA = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: script,
      trace: traceFor(`${label}-a`),
    });
    // Wait until the second question is actually sent out (the second turn has already started) and the boundaries of the first question have been written down.
    // The default 1s is not enough to complete TS compilation + SQLite database building + two rounds of scheduling under full parallel load, so a sufficient waiting window is explicitly given.
    await vi.waitFor(
      () => {
        expect(turnCount(harness)).toBe(2);
        expect(journal.getNode(runA, "ask#1", 1)?.messageBoundary).toBeDefined();
      },
      { timeout: 10_000 },
    );
    // The flying ask has lines, is running, has no boundaries of its own - it is the one that is to be continued.
    expect(journal.getNode(runA, "ask#2", 1)).toMatchObject({ status: "running", actorSeq: 1 });
    expect(journal.getNode(runA, "ask#2", 1)?.messageBoundary).toBeUndefined();
    plan.length = 0;
    plan.push({ kind: "submit", result: { text: "revised" } });
    return {
      harness,
      plan,
      prefixBoundary: journal.getNode(runA, "ask#1", 1)!.messageBoundary!,
      runA,
    };
  }

  it("The predecessor's flying ask is continued by the same command: the new conversation begins with the predecessor's **entire** transcription", async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), "pixcode-dwf-amend-inflight-"));
    const store = await createSqliteSessionStore({ dbPath: join(tempRoot, "session.sqlite") });
    const journal = new SweepableJournalStore();
    const script = amendScript("second question");
    try {
      const { harness, prefixBoundary, runA } = await liveMidAskPredecessor({
        journal,
        label: "amend-inflight",
        script,
        stall: "hang-until-cancelled",
        store,
      });

      // ——Revision: The script is the same byte by byte, so the inputHash in the second question matches the one in flight.
      const amended = await amendRun(harness, {
        cwd: TEST_CWD,
        predecessorRunId: runA,
        scriptText: script,
        trace: traceFor("amend-inflight-b"),
      });
      const runB = amended.runId;
      expect(amended.supersededRunId).toBe(runA);
      await settle(harness, runB);

      // The precursor half of the conversation is indeed longer than the boundary of the first question - otherwise this use case proves nothing.
      const sourceSession = journal.getActor(runA, "actor#1", 1)!.sessionId! as SessionId;
      const predecessorTranscript = await transcriptOf(store, sourceSession);
      expect(predecessorTranscript.length).toBeGreaterThan(prefixBoundary);

      // The first question still hits the cache; the second question is run live (it is the continued ask).
      expect((await harness.service.getTask(runB))?.output).toBe("one|revised|0");
      expect(settledEvents(harness, runB)).toEqual([
        { siteId: "world-read#1", ordinal: 1, cached: true },
        { siteId: "ask#1", ordinal: 1, cached: true },
        { siteId: "ask#2", ordinal: 1, cached: false },
      ]);

      // Core assertion: The beginning of the new conversation **item by item** is the entire transcription of the precursor (including the unfinished question and answer in the half),
      // Rather than just going to the boundary of the first question.
      const amendedSession = journal.getActor(runB, "actor#1", 1)!.sessionId! as SessionId;
      expect(amendedSession).not.toBe(sourceSession);
      const amendedTranscript = await transcriptOf(store, amendedSession);
      expect(amendedTranscript.slice(0, predecessorTranscript.length)).toEqual(
        predecessorTranscript,
      );
      // After the connection, ask runs as usual live, so the session will be longer.
      expect(amendedTranscript.length).toBeGreaterThan(predecessorTranscript.length);

      // The stats of the continued ask do not remember worldToolCalls: its transcription existed earlier than this dispatch,
      // The tool count in memory only counts the rounds it has run, and reporting 0 will be read as "pure" by subsequent revisions.
      const carried = journal.getNode(runB, "ask#2", 1);
      expect(carried?.status).toBe("completed");
      expect(carried?.stats?.worldToolCalls).toBeUndefined();
      // Accounting continues on the basis of subsequent transcriptions, so runB can also be used as a precursor (the basis for chained revisions).
      expect(carried?.messageBoundary).toBe(amendedTranscript.length);
    } finally {
      store.close();
      await rm(tempRoot, { force: true, recursive: true });
    }
  });

  /**
   * The same shape, just change the text of the second question: the inputHash no longer matches, and that half of the conversation is not related to this instruction.
   * Above. The new session only reaches the boundary of the first query, and the rest of the session is discarded - which is the behavior before this feature.
   */
  it("The revision has changed the command on the fly: do not continue, the new session will only reach the boundary of the completion prefix.", async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), "pixcode-dwf-amend-inflight-miss-"));
    const store = await createSqliteSessionStore({ dbPath: join(tempRoot, "session.sqlite") });
    const journal = new SweepableJournalStore();
    try {
      const { harness, prefixBoundary, runA } = await liveMidAskPredecessor({
        journal,
        label: "amend-inflight-miss",
        script: amendScript("second question"),
        stall: "hang-until-cancelled",
        store,
      });

      const amended = await amendRun(harness, {
        cwd: TEST_CWD,
        predecessorRunId: runA,
        scriptText: amendScript("second question, revised"),
        trace: traceFor("amend-inflight-miss-b"),
      });
      await settle(harness, amended.runId);

      const sourceSession = journal.getActor(runA, "actor#1", 1)!.sessionId! as SessionId;
      const predecessorTranscript = await transcriptOf(store, sourceSession);
      // The precursor does have a piece of flying transcription that can be lost (the control group and the experimental group face the same shape).
      expect(predecessorTranscript.length).toBeGreaterThan(prefixBoundary);

      // The opening of the new conversation happens to be the **prefix** ones, and none of the ones on the flight were brought over.
      const amendedSession = journal.getActor(amended.runId, "actor#1", 1)!.sessionId! as SessionId;
      const amendedTranscript = await transcriptOf(store, amendedSession);
      expect(amendedTranscript.slice(0, prefixBoundary)).toEqual(
        predecessorTranscript.slice(0, prefixBoundary),
      );
      // A **direct negation** of the core assertion that follows that use case: new sessions do not start with the entire transcript of the predecessor.
      expect(amendedTranscript.slice(0, predecessorTranscript.length)).not.toEqual(
        predecessorTranscript,
      );
      // The instructions have changed, so the text of the question in the precursor half does not appear at all in the new session.
      expect(amendedTranscript).not.toContain(predecessorTranscript[prefixBoundary]);
    } finally {
      store.close();
      await rm(tempRoot, { force: true, recursive: true });
    }
  });

  /**
   * End-to-end evidence of silent gate (driver’s account → amend → builder): The precursor’s second question didn’t even bother to cancel,
   * Its turn will never fall to the ground, so the conversation "Have you finished writing?" can never be answered.
   *
   * After the gate reaches the point, it is not continued to be used as silent: the connection is cancelled, and the completion prefix is ​​still imported - exactly the behavior before this feature.
   */
  it("The predecessor session is still being written → not continued, the completion prefix is ​​still imported", async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), "pixcode-dwf-amend-inflight-noisy-"));
    const store = await createSqliteSessionStore({ dbPath: join(tempRoot, "session.sqlite") });
    const journal = new SweepableJournalStore();
    const script = amendScript("second question");
    try {
      const { harness, prefixBoundary, runA } = await liveMidAskPredecessor({
        journal,
        label: "amend-inflight-noisy",
        // There's really no point in waiting for the full 5 seconds: the upper bound of the gate can be injected precisely to make the path testable.
        quiesceMs: 5,
        script,
        stall: "hang",
        store,
      });

      const amended = await amendRun(harness, {
        cwd: TEST_CWD,
        predecessorRunId: runA,
        // The instructions are byte-for-byte identical - so **only** the silent gate can explain "not connected".
        scriptText: script,
        trace: traceFor("amend-inflight-noisy-b"),
      });
      await settle(harness, amended.runId);

      // The prefix still hits (its boundary is the journal fact, regardless of whether the session is long or not).
      expect(settledEvents(harness, amended.runId)).toEqual([
        { siteId: "world-read#1", ordinal: 1, cached: true },
        { siteId: "ask#1", ordinal: 1, cached: true },
        { siteId: "ask#2", ordinal: 1, cached: false },
      ]);
      const sourceSession = journal.getActor(runA, "actor#1", 1)!.sessionId! as SessionId;
      const predecessorTranscript = await transcriptOf(store, sourceSession);
      // The precursor does have a period of flying transcription that can be taken away, so the "not taken away" can only be attributed to the gate.
      expect(predecessorTranscript.length).toBeGreaterThan(prefixBoundary);
      const amendedSession = journal.getActor(amended.runId, "actor#1", 1)!.sessionId! as SessionId;
      const amendedTranscript = await transcriptOf(store, amendedSession);
      expect(amendedTranscript.slice(0, prefixBoundary)).toEqual(
        predecessorTranscript.slice(0, prefixBoundary),
      );
      // The instructions are the same byte by byte, so the text of the question will appear again - the only one that can tell whether "connected or not" is:
      // The new session does not begin with the **entire** transcription of the precursor (the responses from the flying half were not brought over).
      expect(amendedTranscript.slice(0, predecessorTranscript.length)).not.toEqual(
        predecessorTranscript,
      );
    } finally {
      store.close();
      await rm(tempRoot, { force: true, recursive: true });
    }
  });
});

describe("dynamic workflow run service — the run identity read by the script", () => {
  // Facade's `run` (docs/dynamic-workflow/authoring.md "The run's identity"): Revise to get new id,
  // `resumedFrom` points to the predecessor; resume uses the same id, and the predecessor id is read back from the journal - the input parameter of resume
  // Without it, if the script cannot be read back, undefined will be seen in the continued run.
  // The run identity only enters the return value, not the ask command (cache key); the revision is forked by changing the question text so that the subagent can actually be dispatched.
  const identityScript = (question: string): string =>
    [
      "interface Answer { text: string }",
      `const a = await agent("worker").ask<Answer>(${JSON.stringify(question)});`,
      'return `${run.id}|${run.resumedFrom ?? "-"}|${a.text}`;',
    ].join("\n");

  it("The new run has no predecessor; amend gets the new id and points to the predecessor; resume inherits the id and predecessor", async () => {
    // amend needs to read the predecessor's message boundary, so the session is really dropped (same as the "prefix zero dispatch hit" use case).
    const tempRoot = await mkdtemp(join(tmpdir(), "pixcode-dwf-run-identity-"));
    const store = await createSqliteSessionStore({ dbPath: join(tempRoot, "session.sqlite") });
    try {
      await runIdentityLifecycle(store);
    } finally {
      store.close();
      await rm(tempRoot, { force: true, recursive: true });
    }
  });

  async function runIdentityLifecycle(
    store: Awaited<ReturnType<typeof createSqliteSessionStore>>,
  ): Promise<void> {
    const journal = new SweepableJournalStore();
    const options: HarnessOptions = {
      journal,
      sessionStore: store as never,
      actorScripts: { "actor#1@1": [{ kind: "submit", result: { text: "a" } }] },
    };
    const harness = makeHarness(options);

    const runA = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: identityScript("first"),
      trace: traceFor("run-identity-a"),
    });
    await settle(harness, runA);
    expect((await harness.service.getTask(runA))?.output).toBe(`${runA}|-|a`);

    // After revision, the subagent hangs so that the run stops in a resumable position.
    options.actorScripts = { "actor#1@1": [{ kind: "hang" }] };
    const { runId: runB } = await amendRun(harness, {
      cwd: TEST_CWD,
      predecessorRunId: runA,
      scriptText: identityScript("amended"),
      trace: traceFor("run-identity-b"),
    });
    expect(runB).not.toBe(runA);
    await vi.waitFor(() => {
      expect(harness.actorRuntimeInputs).toHaveLength(2);
    });
    expect(await harness.service.cancel(runB)).toBe(true);
    await settle(harness, runB);

    options.actorScripts = { "actor#1@1": [{ kind: "submit", result: { text: "b" } }] };
    expect(await harness.service.resume!(runB)).toMatchObject({ ok: true, runId: runB });
    await settle(harness, runB);
    expect((await harness.service.getTask(runB))?.output).toBe(`${runB}|${runA}|b`);
  }
});

describe("dynamic workflow run service — usage accumulates along lineage", () => {
  /**
   * The number of tokens for a scripted turn (see usage of scriptedModelAdapter at the top of this document).
   * The usage assertion requires an exact number rather than "greater than zero": the inherited part must be separated from the current part.
   */
  const TOKENS_PER_TURN = 20;

  it("The successor run starts from the total amount of the predecessor: no money will be added on hits, only the live turn will add money, and the predecessor row will not change at all; chain revisions will be summed according to the structure", async () => {
    // docs/dynamic-workflow/launch.md "The AmendWorkflow tool": The token on the completion card and details page is
    // Cost of **entire lineage**. True session store: hits the message boundary, and preflight requires that each completed ask has a boundary.
    // Chain revision (runB is the precursor) all depends on this.
    const tempRoot = await mkdtemp(join(tmpdir(), "pixcode-dwf-lineage-tokens-"));
    const store = await createSqliteSessionStore({ dbPath: join(tempRoot, "session.sqlite") });
    const journal = new SweepableJournalStore();
    try {
      // ——Front-wheel drive runA: both live = two turns.
      const before = makeHarness({
        actorScripts: {
          "actor#1@1": [
            { kind: "submit", result: { text: "one" } },
            { kind: "submit", result: { text: "two" } },
          ],
        },
        journal,
        sessionStore: store as never,
      });
      const runA = await submitRun(before, {
        cwd: TEST_CWD,
        scriptText: amendScript("second question"),
        trace: traceFor("lineage-tokens-a"),
      });
      await settle(before, runA);
      expect(turnCount(before)).toBe(2);
      const totalA = 2 * TOKENS_PER_TURN;
      expect(journal.getRun(runA)?.spentTokens).toBe(totalA);

      // ——Revised runB: The first question hits, the second question live = one turn.
      const after = makeHarness({
        actorScripts: { "actor#1@1": [{ kind: "submit", result: { text: "revised" } }] },
        journal,
        sessionStore: store as never,
      });
      const runB = await amendRun(after, {
        cwd: TEST_CWD,
        predecessorRunId: runA,
        scriptText: amendScript("second question, revised"),
        trace: traceFor("lineage-tokens-b"),
      });
      await settle(after, runB.runId);
      expect(turnCount(after)).toBe(1);

      // Inherit + the round of this current run. The hit question didn't add a penny (its account is in the inherited value).
      const totalB = totalA + TOKENS_PER_TURN;
      expect(journal.getRun(runB.runId)?.spentTokens).toBe(totalB);
      expect(settledEvents(after, runB.runId)).toEqual([
        { siteId: "world-read#1", ordinal: 1, cached: true },
        { siteId: "ask#1", ordinal: 1, cached: true },
        { siteId: "ask#2", ordinal: 1, cached: false },
      ]);

      // Predecessor read-only: lineage therefore retains the history of "how much did the last version cost".
      expect(journal.getRun(runA)?.spentTokens).toBe(totalA);

      // Projection surface: run-started clears the usage, and the first usage-updated following it must already be an inherited value——
      // Otherwise, the card will display 0 before the first live turn lands (that is, the illusion of "no money has been spent on this revision").
      const usageB = after.runEvents.filter(
        (event) => event.runId === runB.runId && event.eventType === "usage-updated",
      );
      expect(usageB[0]?.payload.spentTokens).toBe(totalA);
      expect(usageB.at(-1)?.payload.spentTokens).toBe(totalB);
      const typesB = after.runEvents
        .filter((event) => event.runId === runB.runId)
        .map((event) => event.eventType);
      // The reissued one falls in the starting prologue: before it only allowed run-started and run-launched (the revised path must have an anchor point),
      // Never allow any actor / node events - otherwise the card will already show 0 the first time it is dispatched.
      expect(typesB.slice(0, typesB.indexOf("usage-updated"))).toEqual([
        "run-started",
        "run-launched",
      ]);

      // ——Chain revision runC: The number of each predecessor is already a cumulative value, so the sum is constructed, and no one follows the resumedFrom chain.
      const third = makeHarness({
        actorScripts: { "actor#1@1": [{ kind: "submit", result: { text: "revised twice" } }] },
        journal,
        sessionStore: store as never,
      });
      const runC = await amendRun(third, {
        cwd: TEST_CWD,
        predecessorRunId: runB.runId,
        scriptText: amendScript("second question, revised twice"),
        trace: traceFor("lineage-tokens-c"),
      });
      await settle(third, runC.runId);
      expect(turnCount(third)).toBe(1);
      expect(journal.getRun(runC.runId)?.spentTokens).toBe(totalB + TOKENS_PER_TURN);
      expect(journal.getRun(runB.runId)?.spentTokens).toBe(totalB);
    } finally {
      store.close();
      await rm(tempRoot, { force: true, recursive: true });
    }
  });

  it("The new submit starts from zero (inheritance only occurs on amend road)", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("lineage-tokens-fresh"),
    });
    await settle(harness, runId);
    // The first usage-updated item is the cost of the first round of this run, not the inherited value (if absent, it is zero, and no replacement will be issued).
    const usage = harness.runEvents.filter(
      (event) => event.runId === runId && event.eventType === "usage-updated",
    );
    expect(usage[0]?.payload.spentTokens).toBe(TOKENS_PER_TURN);
    expect(harness.journal.getRun(runId)?.spentTokens).toBe(turnCount(harness) * TOKENS_PER_TURN);
  });

  it("Gap read (dwf_run line hidden) reports inherited value instead of 0", async () => {
    // Gap = There is an entry in the registry, but there is no row in the journal yet (hide-read simulation, see hideRunsFromReads). Revision run here
    // Reporting 0 will say "This lineage costs nothing", and its starting point is determined at the moment amend.
    const tempRoot = await mkdtemp(join(tmpdir(), "pixcode-dwf-lineage-gap-"));
    const store = await createSqliteSessionStore({ dbPath: join(tempRoot, "session.sqlite") });
    try {
      const real = resolveDynamicWorkflowJournalStore(store as never) as JournalStorePort &
        DwfRunIntrospectionQueries;
      const hidden = new Set<string>();
      const journal = hideRunsFromReads(real, hidden);
      // Precursor: The first question is submit (the amount of one turn + a message boundary, which is required for preflight), and the second question is canceled after it hangs.
      const harness = makeHarness({
        actorScripts: {
          "actor#1@1": [{ kind: "submit", result: { text: "one" } }, { kind: "hang" }],
        },
        journal,
        // `hang`'s turn doesn't even care about cancellation, so amend's silent gate will wait until the upper bound is filled before releasing it.
        // (workflow-driver-quiescence.ts). This use case counts tokens, so you don’t have to wait for 5 seconds.
        quiesceMs: 5,
        sessionStore: store as never,
      });
      const predecessor = await submitRun(harness, {
        cwd: TEST_CWD,
        parentSessionId: HARNESS_PARENT_SESSION,
        scriptText: amendScript("second question"),
        trace: traceFor("lineage-gap-a"),
      });
      await vi.waitFor(() => {
        expect(real.getRun(predecessor)?.spentTokens).toBe(TOKENS_PER_TURN);
      });
      expect(await harness.service.cancel(predecessor)).toBe(true);
      await settle(harness, predecessor);
      const inherited = real.getRun(predecessor)!.spentTokens;
      expect(inherited).toBe(TOKENS_PER_TURN);

      const amended = await amendRun(harness, {
        cwd: TEST_CWD,
        predecessorRunId: predecessor,
        parentSessionId: HARNESS_PARENT_SESSION,
        scriptText: amendScript("second question, revised"),
        trace: traceFor("lineage-gap-b"),
      });
      await settle(harness, amended.runId);
      // After falling: inheritance value + current round of running.
      expect(real.getRun(amended.runId)?.spentTokens).toBe(inherited + TOKENS_PER_TURN);

      // Hide the dropped row ⇒ Take the registry gap branch: report the inherited value (the entry only knows the starting point, which is already more honest than 0).
      hidden.add(amended.runId);
      const gap = await introspectionOf(harness).getRunDetail(amended.runId);
      expect(gap?.usage).toMatchObject({ nodesObserved: 0, spentTokens: inherited });
      const listed = await introspectionOf(harness).listRuns({ cwd: TEST_CWD, limit: 8 });
      const gapRow = listed.runs.find((row) => row.runId === amended.runId);
      expect(gapRow?.spentTokens).toBe(inherited);

      // The new submit entry has no starting point ⇒ The gap is still reported as 0 (inheritance only occurs on the amend road).
      const fresh = await submitRun(harness, {
        cwd: TEST_CWD,
        parentSessionId: HARNESS_PARENT_SESSION,
        scriptText: TYPED_SCRIPT,
        trace: traceFor("lineage-gap-fresh"),
      });
      hidden.add(fresh);
      expect((await introspectionOf(harness).getRunDetail(fresh))?.usage.spentTokens).toBe(0);
      hidden.delete(fresh);
      await harness.service.cancel(fresh);
      await settle(harness, fresh);
    } finally {
      store.close();
      await rm(tempRoot, { force: true, recursive: true });
    }
  });
});

describe("dynamic workflow run service — post-crash rebuild of amend-resume", () => {
  it("Resume after crash: alpha was live but did not write to the workspace ⇒ The door is not closed, beta is still settled from the import table; the journal pin overwhelms the inherited seed pin", async () => {
    // apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Amend-resume": The alpha difference in runB is converted to live and hangs; the process is gone.
    // The live conversion itself does not close the door - alpha does not write a single byte, and the workspace read by beta is the one left by the predecessor. resume after rebuilding the import table
    // beta hits as usual. (This article once asserted the opposite conclusion: "any ask live will close the door" at that time, which is to replace dependence with a clock.)
    const tempRoot = await mkdtemp(join(tmpdir(), "pixcode-dwf-amend-resume-"));
    const store = await createSqliteSessionStore({ dbPath: join(tempRoot, "session.sqlite") });
    const journal = new SweepableJournalStore();
    try {
      const before = makeHarness({
        actorScripts: {
          "actor#1@1": [{ kind: "submit", result: { text: "alpha-1" } }],
          "actor#2@1": [{ kind: "submit", result: { text: "beta-1" } }],
        },
        journal,
        sessionStore: store as never,
      });
      const runA = await submitRun(before, {
        cwd: TEST_CWD,
        scriptText: TWO_ACTOR_SCRIPT,
        trace: traceFor("amend-two-actor"),
      });
      await settle(before, runA);

      // Revision: only change the problem of alpha → alpha changes to live at seq 0 and hangs, beta has not yet been queued.
      const crashed = makeHarness({ hangActors: true, journal, sessionStore: store as never });
      const submitted = await crashed.service.amend!({
        cwd: TEST_CWD,
        predecessorRunId: runA,
        scriptText: TWO_ACTOR_SCRIPT.replace("alpha question", "alpha question, revised"),
        trace: traceFor("amend-crash"),
      });
      expect(submitted.ok).toBe(true);
      if (!submitted.ok) return;
      const runB = submitted.runId;
      await vi.waitFor(() => {
        expect(crashed.actorRuntimeInputs.length).toBeGreaterThan(0);
      });
      expect(await crashed.service.cancel(runB)).toBe(true);
      await settle(crashed, runB);
      // Cancellation occurs before beta: beta does not have any lines in runB's journal; there is no closing event.
      expect(
        journal
          .listNodes(runB, { kinds: "all", withResult: true })
          .some((node) => node.actorSiteId === "actor#2"),
      ).toBe(false);
      expect(
        journal
          .listEvents(runB, { types: "all", reportItems: "all" })
          .some(({ event }) => event.type === "import-cache-closed"),
      ).toBe(false);

      // The journal pin must override the inherited seed pin: the model actually run in this run is more specific than the predecessor.
      // The two should be equal, so the record of runB is changed to a sentinel value so that "who wins" becomes an assertable fact.
      const alphaRow = journal.getActor(runB, "actor#1", 1)!;
      journal.putActor({ ...alphaRow, resolvedModel: "sentinel/from-journal" });

      const resumed = makeHarness({
        actorScripts: {
          "actor#1@1": [{ kind: "submit", result: { text: "alpha-2" } }],
          "actor#2@1": [{ kind: "submit", result: { text: "beta-2" } }],
        },
        journal,
        sessionStore: store as never,
      });
      const outcome = await resumed.service.resume?.(runB);
      expect(outcome?.ok).toBe(true);
      await settle(resumed, runB);

      // beta settles from the reconstructed import table: the door never closes, only alpha actually escapes.
      expect((await resumed.service.getTask(runB))?.output).toBe("alpha-2|beta-1");
      expect(turnCount(resumed)).toBe(1);
      expect(resumed.actorRuntimeInputs.map((input) => refToString(input.actor))).toEqual([
        "actor#1@1",
      ]);
      expect(settledEvents(resumed, runB)).toContainEqual({
        siteId: "ask#2",
        ordinal: 1,
        cached: true,
      });
      expect(journal.getNode(runB, "ask#2", 1)?.result).toEqual({ text: "beta-1" });

      expect(resumed.actorRuntimeInputs[0]!.pinnedModel).toBe("sentinel/from-journal");
    } finally {
      store.close();
      await rm(tempRoot, { force: true, recursive: true });
    }
  });

  it("Resume after crash: alpha really writes the file ⇒ executor → driver → engine shutdown; beta live reruns (the shutdown determination is restored from import-cache-closed)", async () => {
    // The same scene, two differences:
    //   1. The beta of runA has used the tool (a Write), so its cache entry is not "pure" - it may have read the workspace;
    //   2. Before runB’s alpha hangs, the real `Write` is called once. The executor issues the
    //      readOnly:false / sideEffectScope:"workspace"'s ToolCallStarted, driver's tool activity observation report
    //      askMutating, the engine notes import-cache-closed.
    // resume only recognizes that event; beta then reruns live - the workspace it reads may have been modified by alpha.
    // (The tool will fail with fakeFileSystemPort in this fixture, so it doesn’t matter: ToolCallStarted is sent before the handler.
    //   What this chain needs to test is "the call happened". )
    const tempRoot = await mkdtemp(join(tmpdir(), "pixcode-dwf-amend-resume-write-"));
    const store = await createSqliteSessionStore({ dbPath: join(tempRoot, "session.sqlite") });
    const journal = new SweepableJournalStore();
    try {
      const before = makeHarness({
        actorScripts: {
          "actor#1@1": [{ kind: "submit", result: { text: "alpha-1" } }],
          "actor#2@1": [
            { kind: "write", path: join(TEST_CWD, "beta-notes.md"), content: "beta was here" },
            { kind: "submit", result: { text: "beta-1" } },
          ],
        },
        journal,
        sessionStore: store as never,
      });
      const runA = await submitRun(before, {
        cwd: TEST_CWD,
        scriptText: TWO_ACTOR_SCRIPT,
        trace: traceFor("amend-two-actor-write"),
      });
      await settle(before, runA);
      // Fixture premise: beta did touch the outside world (one Write) in runA, so its entries no longer hit after closing the door;
      // alpha only submitted the result, its worldToolCalls are 0 (`submit_result` only counts toolCalls) - pure entry,
      // It still hits after closing the door (the previous use case took exactly this path).
      expect(journal.getNode(runA, "ask#2", 1)?.stats?.worldToolCalls ?? 0).toBeGreaterThan(0);
      expect(journal.getNode(runA, "ask#1", 1)?.stats?.worldToolCalls).toBe(0);

      const crashed = makeHarness({
        actorScripts: {
          "actor#1@1": [
            { kind: "write", path: join(TEST_CWD, "notes.md"), content: "alpha was here" },
            { kind: "hang" },
          ],
        },
        journal,
        sessionStore: store as never,
      });
      const submitted = await crashed.service.amend!({
        cwd: TEST_CWD,
        predecessorRunId: runA,
        scriptText: TWO_ACTOR_SCRIPT.replace("alpha question", "alpha question, revised"),
        trace: traceFor("amend-crash-write"),
      });
      expect(submitted.ok).toBe(true);
      if (!submitted.ok) return;
      const runB = submitted.runId;
      // Wait until the shutdown event occurs: This is evidence that the entire chain (tool layer → driver → engine) is running smoothly.
      await vi.waitFor(() => {
        expect(
          journal
            .listEvents(runB, { types: "all", reportItems: "all" })
            .some(({ event }) => event.type === "import-cache-closed"),
        ).toBe(true);
      });
      const closed = journal
        .listEvents(runB, { types: "all", reportItems: "all" })
        .find(({ event }) => event.type === "import-cache-closed")!.event;
      expect(closed).toMatchObject({
        type: "import-cache-closed",
        instance: { siteId: "ask#1", ordinal: 1 },
        cause: "mutating-tool",
        actorName: "alpha",
      });
      expect(await crashed.service.cancel(runB)).toBe(true);
      await settle(crashed, runB);
      expect(
        journal
          .listNodes(runB, { kinds: "all", withResult: true })
          .some((node) => node.actorSiteId === "actor#2"),
      ).toBe(false);

      const resumed = makeHarness({
        actorScripts: {
          "actor#1@1": [{ kind: "submit", result: { text: "alpha-2" } }],
          "actor#2@1": [{ kind: "submit", result: { text: "beta-2" } }],
        },
        journal,
        sessionStore: store as never,
      });
      const outcome = await resumed.service.resume?.(runB);
      expect(outcome?.ok).toBe(true);
      await settle(resumed, runB);

      expect((await resumed.service.getTask(runB))?.output).toBe("alpha-2|beta-2");
      expect(turnCount(resumed)).toBe(2);
      expect(resumed.actorRuntimeInputs.map((input) => refToString(input.actor))).toEqual([
        "actor#1@1",
        "actor#2@1",
      ]);
      expect(settledEvents(resumed, runB)).toContainEqual({
        siteId: "ask#2",
        ordinal: 1,
        cached: false,
      });
      expect(journal.getNode(runB, "ask#2", 1)?.result).toEqual({ text: "beta-2" });
      // resume does not resend the shutdown event: it is determined to be recovered and not a new occurrence.
      expect(
        resumed.runEvents.filter(
          (event) => event.runId === runB && event.eventType === "import-cache-closed",
        ),
      ).toHaveLength(0);
    } finally {
      store.close();
      await rm(tempRoot, { force: true, recursive: true });
    }
  });

  it("The predecessor is cleared → resume is still successful, and unconsumed imports are downgraded to live reruns.", async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), "pixcode-dwf-amend-lost-"));
    const store = await createSqliteSessionStore({ dbPath: join(tempRoot, "session.sqlite") });
    const journal = new SweepableJournalStore();
    try {
      const before = makeHarness({
        actorScripts: {
          "actor#1@1": [{ kind: "submit", result: { text: "alpha-1" } }],
          "actor#2@1": [{ kind: "submit", result: { text: "beta-1" } }],
        },
        journal,
        sessionStore: store as never,
      });
      const runA = await submitRun(before, {
        cwd: TEST_CWD,
        scriptText: TWO_ACTOR_SCRIPT,
        trace: traceFor("amend-lost-predecessor"),
      });
      await settle(before, runA);

      const crashed = makeHarness({ hangActors: true, journal, sessionStore: store as never });
      const submitted = await crashed.service.amend!({
        cwd: TEST_CWD,
        predecessorRunId: runA,
        scriptText: TWO_ACTOR_SCRIPT.replace("alpha question", "alpha question, revised"),
        trace: traceFor("amend-lost-crash"),
      });
      expect(submitted.ok).toBe(true);
      if (!submitted.ok) return;
      const runB = submitted.runId;
      await vi.waitFor(() => {
        expect(crashed.actorRuntimeInputs.length).toBeGreaterThan(0);
      });
      await crashed.service.cancel(runB);
      await settle(crashed, runB);

      // The precursor journal is the **survival dependency of the revised run, but it is only an acceleration structure**: it becomes more expensive if it is lost, but it does not cause errors.
      const resumed = makeHarness({
        actorScripts: {
          "actor#1@1": [{ kind: "submit", result: { text: "alpha-2" } }],
          "actor#2@1": [{ kind: "submit", result: { text: "beta-live" } }],
        },
        journal: withHiddenRun(journal, runA),
        sessionStore: store as never,
      });
      const outcome = await resumed.service.resume?.(runB);
      expect(outcome?.ok).toBe(true);
      await settle(resumed, runB);

      // The beta actually ran the model this time, and the answer was different - it was the billing that degraded, not the correctness.
      expect((await resumed.service.getTask(runB))?.output).toBe("alpha-2|beta-live");
      expect(turnCount(resumed)).toBe(2);
      expect(
        resumed.logs.some(
          (entry) => entry.context?.event === "dynamic_workflow.amend.rebuild_skipped",
        ),
      ).toBe(true);
    } finally {
      store.close();
      await rm(tempRoot, { force: true, recursive: true });
    }
  });
});

describe("dynamic workflow run service — escalation", () => {
  /**
   * Start a run, wait for it to send ask, and return the upgrade port of the actor session.
   *
   * `hangActors` makes the model never resolve - that is exactly the shape of a turn blocked by the upgrade question and answer, and it is also the only
   * It can make "run is flying as usual while the problem is parked" a device that can assert the fact.
   */
  async function inflightEscalatePort(
    harness: Harness,
    name: string,
  ): Promise<{ runId: string; port: WorkflowEscalatePort }> {
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor(name),
    });
    await vi.waitFor(() => {
      expect(harness.actorRuntimeInputs.length).toBeGreaterThan(0);
    });
    // Only after ask is actually dispatched (the driver records the currentInstance) can we talk about parking.
    await vi.waitFor(() => {
      expect(harness.runEvents.some((event) => event.eventType === "node-dispatched")).toBe(true);
    });
    const port = harness.actorRuntimeInputs[0]?.escalatePort;
    if (port === undefined) throw new Error("actor runtime input has no escalatePort");
    return { runId, port };
  }

  it("Parked questions appear in the pendingQuestions of the snapshot and are cleared in place after being answered.", async () => {
    const harness = makeHarness({ hangActors: true });
    const { runId, port } = await inflightEscalatePort(harness, "escalation-snapshot");

    const answered = port.escalate({
      toolCallId: createToolCallId("escalate-1"),
      question: "The score cap is 95 but the pass threshold is 96. Is this gate broken?",
      trace: traceFor("escalation-snapshot"),
    });

    // Snapshot: When notifications are discarded, the master agent can still rediscover pending questions from here.
    const blocked = await harness.service.getTask(runId);
    expect(blocked?.pendingQuestions).toHaveLength(1);
    const question = blocked?.pendingQuestions?.[0];
    expect(question).toMatchObject({
      actor: "actor#1@1",
      // The script is `agent("worker")`, so the valid names go all the way up to the snapshot - the notification panel and sidebar don't have to be separate
      // Check back in journal.listActors (sooner or later that duplicate will not match the real-time track).
      actorName: "worker",
      question: "The score cap is 95 but the pass threshold is 96. Is this gate broken?",
    });
    // The run state remains unchanged throughout the process: the upgrade is a slow tool call inside ask, not a run life cycle event.
    expect(blocked?.status).toBe("running");
    // The real-time track (the sidebar is rendered according to it) and the snapshot bottom line (it is self-healed after the notification is discarded) report the same question time——
    // The two readings of "Waited for N minutes" will not each say their own words.
    const raisedPayload = harness.runEvents.find(
      (event) => event.eventType === "escalation-raised",
    )?.payload;
    expect(raisedPayload?.askedAt).toBe(question?.askedAt);

    const outcome = await harness.service.resolveQuestion?.(question!.qid, "The gate is broken; pass at 95.");
    expect(outcome).toEqual({ ok: true, qid: question!.qid });
    await expect(answered).resolves.toMatchObject({
      kind: "answered",
      answer: "The gate is broken; pass at 95.",
    });

    const after = await harness.service.getTask(runId);
    // When there are zero entries, the integer field is absent (same as reports), and an empty array is not sent.
    expect(after).not.toHaveProperty("pendingQuestions");
    expect(after?.status).toBe("running");
  });

  // The **query bottom line** after the notification is discarded is also the only discovery surface on the model side: `ResolveWorkflowQuestion` only recognizes qid.
  // There are two known drop paths for upgrade notifications (stale branch generation / shutdown). Snapshot service backend
  // Task tracker, this service `GetWorkflowRun` - the two reading surfaces have the same origin and projection. If this one is missing, the notification copy and
  // The server-side copy of `unknown_question` will point to a tool that returns nothing.
  it("The problem of parking also occurs in getRunDetail (the access side of GetWorkflowRun)", async () => {
    // sqlite journal: getRunDetail / listRuns are introspection query surfaces, the memory journal does not have them.
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ hangActors: true, journal });
      const { runId, port } = await inflightEscalatePort(harness, "escalation-detail");

      const answered = port.escalate({
        toolCallId: createToolCallId("escalate-detail"),
        question: "The two instructions conflict. Which one should be satisfied first?",
        context: "Step 3 requires preserving the original text, and step 5 requires rewriting it.",
        trace: traceFor("escalation-detail"),
      });

      const detail = await introspectionOf(harness).getRunDetail(runId);
      expect(detail?.pendingQuestions).toHaveLength(1);
      const question = detail?.pendingQuestions?.[0];
      expect(question).toMatchObject({
        actor: "actor#1@1",
        actorName: "worker",
        question: "The two instructions conflict. Which one should be satisfied first?",
        context: "Step 3 requires preserving the original text, and step 5 requires rewriting it.",
      });
      // Same source and projection as the snapshot: the same run must give the same qid and the same question time on both reading surfaces.
      // Otherwise, "How long have you been waiting" will be said in two places.
      const snapshotQuestion = (await harness.service.getTask(runId))?.pendingQuestions?.[0];
      expect(question?.qid).toBe(snapshotQuestion?.qid);
      expect(question?.askedAt).toBe(snapshotQuestion?.askedAt);
      // The run state does not move throughout the process.
      expect(detail?.status).toBe("running");

      await harness.service.resolveQuestion?.(question!.qid, "Follow step 5.");
      await expect(answered).resolves.toMatchObject({ kind: "answered" });

      // When there are zero records, the integer field is absent (same as snapshot, no empty array is sent).
      expect(await introspectionOf(harness).getRunDetail(runId)).not.toHaveProperty(
        "pendingQuestions",
      );

      // The actor's turn is still hanging (hangActors); close the library after closing to avoid writing to a closed store.
      await harness.service.cancel(runId);
      await settle(harness, runId);
    });
  });

  it("Both types of events raised / resolved are entered into the real-time track and event paging.", async () => {
    const harness = makeHarness({ hangActors: true });
    const { runId, port } = await inflightEscalatePort(harness, "escalation-events");

    const answered = port.escalate({
      toolCallId: createToolCallId("escalate-2"),
      question: "Is this gate broken?",
      trace: traceFor("escalation-events"),
    });
    const qid = (await harness.service.getTask(runId))?.pendingQuestions?.[0]?.qid;
    await harness.service.resolveQuestion?.(qid!, "It is broken.");
    await answered;

    // Real-time track: The payload received by the progress sink (the notification producer of Slice 2 reads it).
    const raised = harness.runEvents.find((event) => event.eventType === "escalation-raised");
    // The notification producer (Slice 2) reads this payload: structure ref positioning, actorName for human reading, and askedAt for calculation of waiting time.
    expect(raised?.payload).toMatchObject({
      qid,
      actorName: "worker",
      question: "Is this gate broken?",
    });
    expect(typeof raised?.payload.askedAt).toBe("number");
    expect(
      harness.runEvents.find((event) => event.eventType === "escalation-resolved")?.payload,
    ).toMatchObject({ answer: "It is broken.", qid });

    // Durable rail: Existing events are divided into pages to carry new types as they are (the protocol layer type is an opaque string, and the contract has zero bonus).
    const { events: page } = await harness.service.listEvents(runId, {});
    expect(
      page.filter((event) => event.type.startsWith("escalation-")).map((one) => one.type),
    ).toEqual(["escalation-raised", "escalation-resolved"]);
    // The allocation of sequence and journal is consistent (the record on the driver side and the record on the engine are intercepted in the same way).
    expect(page.find((one) => one.type === "escalation-raised")?.sequence).toBe(raised?.sequence);
  });

  it("Three types of structured rejection: unknown id / answered / not flying", async () => {
    const harness = makeHarness({ hangActors: true });
    const { runId, port } = await inflightEscalatePort(harness, "escalation-refusals");

    // (1) Unknown id (including the stale id of a dead run: the docked item is not persistent and will look like this after restarting).
    expect(await harness.service.resolveQuestion?.("dwfq-nonesuch-1", "answer")).toMatchObject({
      ok: false,
      reason: "unknown_question",
    });

    // (2) Answered.
    const answered = port.escalate({
      toolCallId: createToolCallId("escalate-3"),
      question: "first question",
      trace: traceFor("escalation-refusals"),
    });
    const firstQid = (await harness.service.getTask(runId))?.pendingQuestions?.[0]?.qid;
    await harness.service.resolveQuestion?.(firstQid!, "answer one");
    await answered;
    expect(await harness.service.resolveQuestion?.(firstQid!, "answer two")).toMatchObject({
      ok: false,
      reason: "already_resolved",
    });

    // (3) run is canceled → the docked item is removed with cancelAsk → then the answer is run_not_in_flight.
    const cancelled = port.escalate({
      toolCallId: createToolCallId("escalate-4"),
      question: "second question",
      trace: traceFor("escalation-refusals"),
    });
    const secondQid = (await harness.service.getTask(runId))?.pendingQuestions?.[0]?.qid;
    expect(await harness.service.cancel(runId)).toBe(true);
    await expect(cancelled).rejects.toMatchObject({ code: "Cancelled" });
    await settle(harness, runId);

    expect(await harness.service.resolveQuestion?.(secondQid!, "answer three")).toMatchObject({
      ok: false,
      reason: "run_not_in_flight",
    });
    // The semantics of cancellation are the same byte-by-byte as today: ask rejects Canceled, run resolves canceled (and therefore can be resumed).
    expect((await harness.service.getTask(runId))?.status).toBe("cancelled");
  });

  it("A docking table spans multiple on-the-fly runs of this service. The qids do not collide with each other and the pendingQuestions are isolated by run.", async () => {
    const harness = makeHarness({ hangActors: true });
    const first = await inflightEscalatePort(harness, "escalation-multi-a");
    const secondRunId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("escalation-multi-b"),
    });
    await vi.waitFor(() => {
      expect(harness.actorRuntimeInputs.length).toBe(2);
    });
    await vi.waitFor(() => {
      expect(
        harness.runEvents.filter((event) => event.eventType === "node-dispatched").length,
      ).toBe(2);
    });
    const secondPort = harness.actorRuntimeInputs[1]!.escalatePort;

    void first.port
      .escalate({
        toolCallId: createToolCallId("escalate-a"),
        question: "A's question",
        trace: traceFor("escalation-multi-a"),
      })
      .catch(() => {});
    void secondPort
      .escalate({
        toolCallId: createToolCallId("escalate-b"),
        question: "B's question",
        trace: traceFor("escalation-multi-b"),
      })
      .catch(() => {});

    const left = (await harness.service.getTask(first.runId))?.pendingQuestions;
    const right = (await harness.service.getTask(secondRunId))?.pendingQuestions;
    expect(left?.map((one) => one.question)).toEqual(["A's question"]);
    expect(right?.map((one) => one.question)).toEqual(["B's question"]);
    // The global uniqueness of qid is the premise of "resolveQuestion only accepts one opaque token".
    expect(left?.[0]?.qid).not.toBe(right?.[0]?.qid);
  });
});

// ————————————————————————————————————————————————
// Upgrade the end-to-end closed loop of question and answer (Slice 4).
//
// In the above set of use cases, the tester plays the model by holding the port; in this set, both ends are handed over to the real thing: the **model** of the actor is sent once
// `escalate` tool call, the **model** of the main session is issued once `ResolveWorkflowQuestion` tool call, two paths each
// After the real tool layer (registration door → permission → handler → port), it falls on the same docking table.
//
// Three things that are proven only at this layer and are not visible in the port layer use case structure:
//   1. `escalate` actually appears in the actor's tool surface (port presence → includeEscalate → registry).
//      If any link in the middle is missed, the assertions at the port layer will still be all green, and the actor will not have this tool in his hand when he hits the broken door;
//   2. The answer **verbatim** is returned as the tool result to the actor's next model request - that's the only way to "continue working with the answer"
//      The physical channel is also the implementation of the cache invariant in the spec that "the whole Q&A pair lives inside the actor round transcription";
//   3. Zero new wiring on the main agent side: an ordinary session with only qid in hand can release the actor using the existing tools.
// ————————————————————————————————————————————————
describe("dynamic workflow run service — Upgrade the end-to-end closed loop of Q&A", () => {
  /**
   * A stand-in for the main session: a real AgentRuntime, injected into this service as the dwf run port (this is what the main agent does in production)
   * Get `ResolveWorkflowQuestion` - this tool has no registration gate, and the structure will fail when the port is absent). Model press
   * It is planned to send a tool call first and then receive a text to end the turn.
   */
  function mainSessionRuntime(
    service: Harness["service"],
    call: () => { question_id: string; answer: string },
  ): { runtime: AgentRuntime; log: ModelRequestLog } {
    const log: ModelRequestLog = { requests: [] };
    let index = 0;
    const usage = { inputTokens: 9, outputTokens: 4, totalTokens: 13 };
    const runtime = createTestAgentRuntime(
      createSessionId("escalation-main"),
      {
        systemPrompt: "You created this workflow.",
        mode: "yolo",
        subagents: { enabled: false },
        workingDirectory: TEST_CWD,
      },
      {
        dynamicWorkflowRunPort: service,
        eventStore: createInMemorySessionEventStore(),
        fileSystemPort: fakeFileSystemPort({}),
        modelAdapter: {
          async generateText(request?: {
            messages?: unknown;
            tools?: readonly { name: string }[];
          }) {
            log.requests.push({ messages: request?.messages, tools: request?.tools });
            if (index++ > 0) {
              return {
                finishReason: "stop",
                model: "scripted",
                providerMetadata: undefined,
                text: "answered.",
                usage,
              };
            }
            return {
              finishReason: "tool-calls",
              model: "scripted",
              providerMetadata: undefined,
              text: "",
              toolCalls: [
                {
                  id: "resolve-question-call-1",
                  name: RESOLVE_WORKFLOW_QUESTION_TOOL_NAME,
                  input: call(),
                },
              ],
              usage,
            };
          },
        } as never,
      },
    );
    return { runtime, log };
  }

  /** Start run and wait for the first problem to stop (the discovery surface on the master agent side is this snapshot). */
  async function runUntilParked(
    harness: Harness,
    name: string,
  ): Promise<{
    runId: string;
    question: NonNullable<DynamicWorkflowRunDetail["pendingQuestions"]>[number];
  }> {
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor(name),
    });
    await vi.waitFor(async () => {
      expect((await harness.service.getTask(runId))?.pendingQuestions).toHaveLength(1);
    });
    const question = (await harness.service.getTask(runId))?.pendingQuestions?.[0];
    if (question === undefined) throw new Error("the parked question did not appear in the snapshot");
    return { runId, question };
  }

  const QUESTION = "The score cap is 95 but the pass threshold is 96. Is this gate broken?";
  const CONTEXT = "Every item is maxed out, but the total is still 95.";
  const ANSWER = "The gate is indeed broken: pass at 95, and do not change the scoring rules just to reach 96.";

  it("The actor's model asks → The master agent's model answers → The answer is returned verbatim to the actor → ask settles as usual", async () => {
    const harness = makeHarness({
      actorScripts: {
        "actor#1@1": [
          { kind: "escalate", question: QUESTION, context: CONTEXT },
          // After getting the answer, the actor continues to work and submit - escalate does not terminate the turn. This step is the evidence.
          { kind: "submit", result: { text: "pass at 95" } },
        ],
      },
    });

    const { runId, question } = await runUntilParked(harness, "escalation-loop");
    expect(question).toMatchObject({
      actor: "actor#1@1",
      actorName: "worker",
      question: QUESTION,
      context: CONTEXT,
    });
    expect(question.qid).toMatch(/^dwfq-/);

    // (1) Tool surface: The actor’s first model request really contains escalate.
    const actorRequests = harness.actorModelRequests["actor#1@1"];
    expect(actorRequests?.requests[0]?.tools?.map((tool) => tool.name)).toContain(
      ESCALATE_TOOL_NAME,
    );

    // (2) Main agent side: a real ResolveWorkflowQuestion tool call (only qid on hand).
    const main = mainSessionRuntime(harness.service, () => ({
      question_id: question.qid,
      answer: ANSWER,
    }));
    await main.runtime.executeTurn(
      `workflow run ${runId} has a pending question ${question.qid}; go answer it.`,
    );

    await settle(harness, runId);
    const snapshot = await harness.service.getTask(runId);
    expect(snapshot?.status).toBe("completed");
    expect(snapshot?.output).toBe("pass at 95");
    // After settlement, the parking table is cleared on the spot (the whole field is absent when there are zero entries).
    expect(snapshot).not.toHaveProperty("pendingQuestions");

    // (3) The answer is returned verbatim to the actor's next model request: this is the only way for the actor to "continue with the answer."
    expect(actorRequests?.requests.length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(actorRequests?.requests[1]?.messages)).toContain(ANSWER);

    // The receipt received by the main agent carries the qid ("The answer has been delivered, and the run has not stopped because of this").
    expect(JSON.stringify(main.log.requests[1]?.messages)).toContain(question.qid);

    // Events are ordered in dual tracks: raised first, resolved last.
    expect(
      harness.runEvents
        .filter((event) => event.eventType.startsWith("escalation-"))
        .map((event) => event.eventType),
    ).toEqual(["escalation-raised", "escalation-resolved"]);
  });

  it("Canceled run while parked: actor's escalate call was interrupted and responded with run_not_in_flight", async () => {
    // Spec's "no answer = indefinite blocking" has one and only one escape hatch, which is the existing cancel. This use case nails it
    // Tool layer: What is parked is not a promise held by the test, but a tool call in the actor's real turn.
    const harness = makeHarness({
      actorScripts: {
        "actor#1@1": [
          { kind: "escalate", question: "Should we just skip this check?" },
          { kind: "submit", result: { text: "must not get here" } },
        ],
      },
    });

    const { runId, question } = await runUntilParked(harness, "escalation-loop-cancel");
    expect(await harness.service.cancel(runId)).toBe(true);
    await settle(harness, runId);

    const snapshot = await harness.service.getTask(runId);
    expect(snapshot?.status).toBe("cancelled");
    expect(snapshot).not.toHaveProperty("pendingQuestions");
    // Answers to stale qid's get a structured rejection instead of a silent success - a silent success would make the master agent think it has already answered.
    expect(await harness.service.resolveQuestion?.(question.qid, "too late")).toMatchObject({
      ok: false,
      reason: "run_not_in_flight",
    });
  });
});

// The stage enters the recorded seam (docs/dynamic-workflow/presentation.md): issued by the engine
// After phase-entered is bounded by toProgressPayload, the shared reducer can really reduce phases / currentPhase.
describe("dynamic workflow run service · phase-entered", () => {
  it("The phase-entered emitted by the engine is reduced by the progress pipeline into workflowRuns.phases and currentPhase", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      parentSessionId: HARNESS_PARENT_SESSION,
      scriptText: [
        'phase("Prepare");',
        'log("start");',
        "for (let i = 0; i < 2; i++) {",
        '  phase("Work");',
        "  report({ round: i });",
        "}",
        'phase("Wrap up");',
        'return "done";',
      ].join("\n"),
      trace: traceFor("phase-entered"),
    });
    await settle(harness, runId);
    expect(harness.journal.getRun(runId)).toMatchObject({ status: "completed" });

    const entered = harness.runEvents.filter((event) => event.eventType === "phase-entered");
    expect(entered.map((event) => event.payload)).toEqual([
      { name: "Prepare", ordinal: 1 },
      { name: "Work", ordinal: 1 },
      { name: "Work", ordinal: 2 },
      { name: "Wrap up", ordinal: 1 },
    ]);

    let state: WorkflowRunsState | undefined;
    for (const event of harness.runEvents) {
      state = reduceWorkflowRunsState(state, event as WorkflowRunProgressEnvelope) ?? state;
    }
    expect(state?.runs[0]?.phases).toEqual([
      { name: "Prepare", rounds: 1 },
      { name: "Work", rounds: 2 },
      { name: "Wrap up", rounds: 1 },
    ]);
    expect(state?.runs[0]?.currentPhase).toBe("Wrap up");
    expect(workflowRunsStateSchema.parse(state)).toEqual(state);
  });
});

// ————————————————————————————————————————————————————————————————
// Birth stage (docs/dynamic-workflow/presentation.md)
// ————————————————————————————————————————————————————————————————

/**
 * A script that spans "Before Marking/Prepare/Work": Create an actor in each section and ask once, and there is another one in Prepare
 * A world-read. Three types of birth events (actor-created/node-queued/cached node-settled) and
 * "Mark without stamp" is also observable on the same script.
 */
const BIRTH_PHASE_SCRIPT = [
  "interface Answer { text: string }",
  'const solo = agent("solo");',
  'const s = await solo.ask<Answer>("before any marker");',
  'phase("Prepare");',
  'const prep = agent("prep");',
  'const p = await prep.ask<Answer>("prepare question");',
  'const paths = await files.glob("src/**/*.ts");',
  'phase("Work");',
  'const worker = agent("worker");',
  'const w = await worker.ask<Answer>("work question");',
  "return `${s.text}|${p.text}|${w.text}|${paths.length}`;",
].join("\n");

/**
 * Stage coordinates on the birth event: compress `actor-created` / `node-queued` / `node-settled` into
 * (type, instance, stamp) triple. `phaseName` **absence** and "value is undefined" are two different things here - the engine only
 * The birth event is stamped, and the other events must not have a key - so press in to expand the judgment condition, and use toStrictEqual on the assertion side.
 */
function birthStamps(harness: Harness): { type: string; ref: string; phaseName?: string }[] {
  return harness.runEvents
    .filter(
      (event) =>
        event.eventType === "actor-created" ||
        event.eventType === "node-queued" ||
        event.eventType === "node-settled",
    )
    .map((event) => {
      const payload = event.payload as {
        actor?: { siteId: string; ordinal: number };
        instance?: { siteId: string; ordinal: number };
        phaseName?: string;
      };
      // Instance takes precedence: node-* payloads have both keys, and the one that is born is instance.
      const ref = payload.instance ?? payload.actor;
      return {
        type: `${event.eventType}${event.payload.cached === true ? "(cached)" : ""}`,
        ref: `${ref?.siteId}@${ref?.ordinal}`,
        ...("phaseName" in payload ? { phaseName: payload.phaseName } : {}),
      };
    });
}

/** The instance key named by the load (`instance` takes precedence, if not, use `actor`). */
function refOfPayload(payload: Record<string, unknown>): string {
  const ref = (payload.instance ?? payload.actor) as
    | { siteId: string; ordinal: number }
    | undefined;
  return `${ref?.siteId}@${ref?.ordinal}`;
}

/** Reduced instance → stage coordinates (absent means undefined). */
function reducedPhaseNames(state: WorkflowRunsState | undefined): {
  actors: [string, string | undefined][];
  nodes: [string, string | undefined][];
} {
  const run = state?.runs[0];
  return {
    actors: (run?.actors ?? []).map((actor) => [
      `${actor.siteId}@${actor.ordinal}`,
      actor.phaseName,
    ]),
    nodes: (run?.nodes ?? []).map((node) => [`${node.siteId}@${node.ordinal}`, node.phaseName]),
  };
}

/** The event stream is reduced piece by piece (each use case must go through the complete progress pipeline). */
function reduceAll(harness: Harness): WorkflowRunsState | undefined {
  let state: WorkflowRunsState | undefined;
  for (const event of harness.runEvents) {
    state = reduceWorkflowRunsState(state, event as WorkflowRunProgressEnvelope) ?? state;
  }
  return state;
}

/**
 * Runtime instance seam with phase coordinates (postscript 2026-09-09): The `phaseName` entered by the engine on the **birth event** has been
 * `toProgressPayload` transits as is, and then falls to `actors[*]` / `nodes[*]` from the shared reducer.
 *
 * This seam is the fix for the bug "all subagents appear in all stages": static images copy the site by stage, and when running
 * Instances must carry the same coordinates so that the UI can be bound by (site, stage) instead of by lane.
 */
describe("dynamic workflow run service · Birth stage (phaseName)", () => {
  it("Instances born before marking are not stamped, and Prepare/Work are each stamped; distribution and live settlement are not stamped, and fall to actors/nodes after reduction.", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      parentSessionId: HARNESS_PARENT_SESSION,
      scriptText: BIRTH_PHASE_SCRIPT,
      trace: traceFor("birth-phase"),
    });
    await settle(harness, runId);
    expect(harness.journal.getRun(runId)).toMatchObject({ status: "completed" });

    // Birth event: None of the keys before the mark are taken; the key after the mark is taken at the stage of **birth**.
    // The node-settled of live is not a birth event, so it is also not carried (it is carried forward from queued by the reducer).
    expect(birthStamps(harness)).toStrictEqual([
      { type: "actor-created", ref: "actor#1@1" },
      { type: "node-queued", ref: "ask#1@1" },
      { type: "node-settled", ref: "ask#1@1" },
      { type: "actor-created", ref: "actor#2@1", phaseName: "Prepare" },
      { type: "node-queued", ref: "ask#2@1", phaseName: "Prepare" },
      { type: "node-settled", ref: "ask#2@1" },
      { type: "node-queued", ref: "world-read#1@1", phaseName: "Prepare" },
      { type: "node-settled", ref: "world-read#1@1" },
      { type: "actor-created", ref: "actor#3@1", phaseName: "Work" },
      { type: "node-queued", ref: "ask#3@1", phaseName: "Work" },
      { type: "node-settled", ref: "ask#3@1" },
    ]);

    // ask 's node-dispatched repeats its own birth fact (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md
    // "Events"): The poke has the same origin as its node-queued, and the one born before the mark still does not have a key;
    // Dispatch of world-read is always naked.
    const dispatched = harness.runEvents.filter((event) => event.eventType === "node-dispatched");
    expect(
      dispatched.map((event) => ({
        ref: refOfPayload(event.payload),
        ...("phaseName" in event.payload ? { phaseName: event.payload.phaseName } : {}),
        ...("actorPhaseName" in event.payload
          ? { actorPhaseName: event.payload.actorPhaseName }
          : {}),
      })),
    ).toStrictEqual([
      { ref: "ask#1@1" },
      { ref: "ask#2@1", phaseName: "Prepare", actorPhaseName: "Prepare" },
      { ref: "world-read#1@1" },
      { ref: "ask#3@1", phaseName: "Work", actorPhaseName: "Work" },
    ]);
    // Events naming subagents all carry session ids: reading this entry will allow a running instance and its subagents to be included in the table.
    const askDispatch = dispatched.find((event) => refOfPayload(event.payload) === "ask#3@1");
    expect(askDispatch).toMatchObject({
      actorSessionId: expect.any(String),
      payload: { kind: "ask", actorName: "worker", instructionsHead: "work question" },
    });
    expect(askDispatch?.actorSessionId).toBe(
      harness.runEvents.find(
        (event) =>
          event.eventType === "actor-created" && refOfPayload(event.payload) === "actor#3@1",
      )?.actorSessionId,
    );
    // There is no actor in the world-read one, so there is no transcription to open.
    expect(
      dispatched.find((event) => refOfPayload(event.payload) === "world-read#1@1"),
    ).not.toHaveProperty("actorSessionId");

    // Reduction surface: actors are taken from actor-created; nodes are taken from node-queued and carried on dispatched/settled.
    const state = reduceAll(harness);
    expect(reducedPhaseNames(state)).toEqual({
      actors: [
        ["actor#1@1", undefined],
        ["actor#2@1", "Prepare"],
        ["actor#3@1", "Work"],
      ],
      nodes: [
        ["ask#1@1", undefined],
        ["ask#2@1", "Prepare"],
        ["world-read#1@1", "Prepare"],
        ["ask#3@1", "Work"],
      ],
    });
    // The node has indeed completed its entire life cycle (otherwise the "carry" above just happens to not be covered).
    expect(state?.runs[0]?.nodes.every((node) => node.phase === "settled")).toBe(true);
    expect(workflowRunsStateSchema.parse(state)).toEqual(state);
  });

  it("The cached node-settled when resume brings back the same birth stage as the previous life", async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), "pixcode-dwf-birth-phase-"));
    const store = await createSqliteSessionStore({ dbPath: join(tempRoot, "session.sqlite") });
    const journal = new SweepableJournalStore();
    try {
      // ——Precursor: Run all three ask and world-read live, and the boundary is really dropped (the threshold of resume).
      const before = makeHarness({ journal, sessionStore: store as never });
      const runA = await submitRun(before, {
        cwd: TEST_CWD,
        scriptText: BIRTH_PHASE_SCRIPT,
        trace: traceFor("birth-phase-predecessor"),
      });
      await settle(before, runA);
      expect(before.journal.getRun(runA)).toMatchObject({ status: "completed" });

      // ——Continue running: The script is the same byte by byte, so each node hits the import cache and there is no real dispatch.
      const after = makeHarness({ journal, sessionStore: store as never });
      const submitted = await after.service.amend!({
        cwd: TEST_CWD,
        predecessorRunId: runA,
        scriptText: BIRTH_PHASE_SCRIPT,
        trace: traceFor("birth-phase-resume"),
      });
      expect(submitted.ok).toBe(true);
      if (!submitted.ok) return;
      await settle(after, submitted.runId);
      expect(turnCount(after)).toBe(0);

      // The hit node is not queued, and the cached settle is its birth event - the stamps are the same as those in the previous life.
      // Because the script reruns the prefix phase() along the same trajectory, the currentPhase at each casting point remains unchanged.
      expect(birthStamps(after)).toStrictEqual([
        { type: "actor-created", ref: "actor#1@1" },
        { type: "node-settled(cached)", ref: "ask#1@1" },
        { type: "actor-created", ref: "actor#2@1", phaseName: "Prepare" },
        { type: "node-settled(cached)", ref: "ask#2@1", phaseName: "Prepare" },
        { type: "node-settled(cached)", ref: "world-read#1@1", phaseName: "Prepare" },
        { type: "actor-created", ref: "actor#3@1", phaseName: "Work" },
        { type: "node-settled(cached)", ref: "ask#3@1", phaseName: "Work" },
      ]);

      const state = reduceAll(after);
      expect(reducedPhaseNames(state)).toEqual({
        actors: [
          ["actor#1@1", undefined],
          ["actor#2@1", "Prepare"],
          ["actor#3@1", "Work"],
        ],
        nodes: [
          ["ask#1@1", undefined],
          ["ask#2@1", "Prepare"],
          ["world-read#1@1", "Prepare"],
          ["ask#3@1", "Work"],
        ],
      });
      expect(workflowRunsStateSchema.parse(state)).toEqual(state);
    } finally {
      store.close();
      await rm(tempRoot, { recursive: true, force: true });
    }
  });
});

describe("dynamic workflow run service — model-side error containment (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md)", () => {
  const PARALLEL_SCRIPT = [
    "interface Answer { text: string }",
    'const alpha = agent("alpha");',
    'const beta = agent("beta");',
    "const [a, b] = await Promise.all([",
    '  alpha.ask<Answer>("first"),',
    '  beta.ask<Answer>("second"),',
    "]);",
    "return a.text + b.text;",
  ].join("\n");

  const adapterError = (context: Record<string, unknown>, message: string) =>
    Object.assign(new Error(message), {
      name: "AiSdkModelAdapterError",
      code: "model_request_failed",
      context,
    });

  it("A subagent hits a deterministic model error → run stopped(provider), the brother is flying ask is abort, recoverable", async () => {
    const harness = makeHarness({
      actorScripts: {
        "actor#1@1": [
          {
            kind: "throw",
            error: adapterError(
              {
                reason: "auth_failed",
                providerId: "prov",
                modelId: "alpha",
                providerCode: "1006",
                retryable: false,
              },
              "[1006] token expired",
            ),
          },
        ],
        "actor#2@1": [{ kind: "hang" }],
      },
    });
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      parentSessionId: HARNESS_PARENT_SESSION,
      scriptText: PARALLEL_SCRIPT,
      trace: traceFor("provider-stop"),
    });
    await settle(harness, runId);

    const record = harness.journal.getRun(runId);
    expect(record?.status).toBe("stopped");
    expect(record?.stopReason).toBe("provider");
    expect(record?.failure?.code).toBe("ProviderStop");
    expect(record?.failure?.providerStop).toMatchObject({
      kind: "auth",
      reason: "auth_failed",
      providerCode: "1006",
      subagent: "actor#1@1",
      subagentName: "alpha",
      rawMessage: "[1006] token expired",
    });
    // Node: Both the triggerer and the brothers end up with node-settled(cancelled) (same as cancel), and there is no failed node;
    // The node row of journal remains running (same as cancel: redistributed when resume).
    // The abort settlement event of brother ask may arrive later than the run settlement event; wait until both items arrive before interrupting to avoid timing race conditions under load.
    await vi.waitFor(
      () => {
        const settledNodes = harness.runEvents.filter(
          (event) => event.runId === runId && event.eventType === "node-settled",
        );
        expect(settledNodes.map((event) => event.payload.outcome)).toEqual([
          "cancelled",
          "cancelled",
        ]);
      },
      { timeout: 10_000 },
    );
    const nodes = harness.journal
      .listNodes(runId, { kinds: "all", withResult: true })
      .filter((node) => node.kind === "ask");
    expect(nodes.map((node) => node.status)).toEqual(["running", "running"]);

    // Snapshot: tracker vocabulary canceled, real word stopped(provider) + structured failure.
    const snapshot = await harness.service.getTask(runId);
    expect(snapshot?.status).toBe("cancelled");
    expect(snapshot?.runStatus).toBe("stopped");
    expect(snapshot?.stopReason).toBe("provider");
    expect(snapshot?.failure?.code).toBe("ProviderStop");
    expect(snapshot?.failure?.providerStop?.kind).toBe("auth");

    // run-settled payload: resumable + stopReason is revealed with the event (the Resume control of the UI reads it with the reason line).
    const settled = harness.runEvents.find((event) => event.eventType === "run-settled");
    expect(settled?.payload).toMatchObject({
      status: "stopped",
      stopReason: "provider",
      resumable: true,
      error: { code: "ProviderStop" },
    });
    expect((await harness.service.listRunsForSession?.())?.[0]).toMatchObject({
      runId,
      status: "stopped",
      stopReason: "provider",
      failureCode: "ProviderStop",
      resumable: true,
    });
  });

  it('cancel(runId, "model")(TaskStop) → stopped(model); the default initiator is user', async () => {
    const harness = makeHarness({ hangActors: true });
    const byModel = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("stop-by-model"),
    });
    expect(await harness.service.cancel(byModel, "model")).toBe(true);
    await settle(harness, byModel);
    expect(harness.journal.getRun(byModel)).toMatchObject({
      status: "stopped",
      stopReason: "model",
    });
    expect((await harness.service.getTask(byModel))?.stopReason).toBe("model");
    const settled = harness.runEvents.find(
      (event) => event.runId === byModel && event.eventType === "run-settled",
    );
    expect(settled?.payload).toMatchObject({
      status: "stopped",
      stopReason: "model",
      resumable: true,
    });

    const byUser = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("stop-by-user"),
    });
    expect(await harness.service.cancel(byUser)).toBe(true);
    await settle(harness, byUser);
    expect(harness.journal.getRun(byUser)).toMatchObject({ status: "stopped", stopReason: "user" });
  });
});

/**
 * Calibration of how long it takes to complete the card (docs/dynamic-workflow/transcript-and-notifications.md "How long it took"):
 * The snapshot carries the activity duration of the entire lineage in the final state, but not before the final state.
 *
 * The summation rule itself is individually tested in `dynamic-workflow-run-elapsed.test.ts`, and the SQL of each life is in
 * `adapters/tests/dwf-journal-store.test.ts` is pinned to the real library; what is pinned here is **wiring** - the number when the reader is present
 * I really went to the snapshot (the final state notification is a read-only snapshot), and the fields did not appear when the reading surface was absent.
 */
class LifeSpanJournalStore extends SweepableJournalStore {
  /** The life of each run; absence means "this run has no readable life". */
  readonly lifeSpans = new Map<string, DwfRunLifeSpan[]>();

  listRunLifeSpans(runId: string): DwfRunLifeSpan[] {
    return this.lifeSpans.get(runId) ?? [];
  }
}

describe("dynamic workflow run service — duration of lineage activity on snapshot", () => {
  it("The final state snapshot has activeDurationMs (life-by-life summation), but does not have it during operation.", async () => {
    const journal = new LifeSpanJournalStore();
    const harness = makeHarness({ hangActors: true, journal });
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("lifespan-terminal"),
    });
    // Two lives: The first life ran for one hour and was interrupted, and this life (replay) lasted two minutes. The time of death between worlds does not count.
    journal.lifeSpans.set(runId, [
      { startedAt: 0, lastActivityAt: 3_600_000 },
      { startedAt: 200_000_000, lastActivityAt: 200_120_000 },
    ]);

    // Running: Same final state gate as reports/artifacts - snapshots are polled repeatedly by the background tracker,
    // The only consumer of this number is the final notification.
    const running = await harness.service.getTask(runId);
    expect(running?.status).toBe("running");
    expect(running?.activeDurationMs).toBeUndefined();

    expect(await harness.service.cancel(runId)).toBe(true);
    await settle(harness, runId);

    expect((await harness.service.getTask(runId))?.activeDurationMs).toBe(3_600_000 + 120_000);
  });

  it("Revision chain: The snapshot reports the activity duration of the entire lineage, not just the lifetime of this revision.", async () => {
    // Hang the actor: The predecessor does not have a completed ask, so the preflight does not require message boundaries (same as the rest of the amend use cases in this document).
    const journal = new LifeSpanJournalStore();
    const harness = makeHarness({ hangActors: true, journal });
    const predecessor = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("lifespan-predecessor"),
    });
    // The front-wheel drive lasted four hours.
    journal.lifeSpans.set(predecessor, [{ startedAt: 0, lastActivityAt: 4 * 3_600_000 }]);

    const amended = await amendRun(harness, {
      cwd: TEST_CWD,
      predecessorRunId: predecessor,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("lifespan-amendment"),
    });
    // This revised life is almost entirely cached replay: 12 seconds.
    journal.lifeSpans.set(amended.runId, [
      { startedAt: 10 * 3_600_000, lastActivityAt: 10 * 3_600_000 + 12_000 },
    ]);
    expect(await harness.service.cancel(amended.runId)).toBe(true);
    await settle(harness, amended.runId);

    // Reason for the defect: Only report this life → The four-hour life is written as 12 seconds on the completion card, and the tokens on the same card are the total number of lineages.
    expect(journal.getRun(amended.runId)?.resumedFrom).toBe(predecessor);
    expect((await harness.service.getTask(amended.runId))?.activeDurationMs).toBe(
      4 * 3_600_000 + 12_000,
    );
    // The precursor's own card is not affected (it is stopped by supersede, which is also the final state).
    expect((await harness.service.getTask(predecessor))?.activeDurationMs).toBe(4 * 3_600_000);
  });

  it("The journal does not have this reading surface (memory implementation of the engine): the field is completely absent, and the notification is returned to this world.", async () => {
    const harness = makeHarness();
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      scriptText: TYPED_SCRIPT,
      trace: traceFor("lifespan-absent"),
    });
    await settle(harness, runId);

    const snapshot = await harness.service.getTask(runId);
    expect(snapshot?.status).toBe("completed");
    expect(snapshot?.activeDurationMs).toBeUndefined();
    expect("activeDurationMs" in (snapshot ?? {})).toBe(false);
  });
});

describe("dynamic workflow run service — Leave blank (FillWorkflowHole)", () => {
  /** An open space, the prompt carries the value of the previous step; the stage table ["Preparation", "Judgment"], the space is at the 1st position by name. */
  const HOLE_SCRIPT = [
    'phase("Prepare");',
    'const a = await agent("worker").ask<{ text: string }>("do the thing");',
    'const v = await hole<string>("Verdict", `decide on ${a.text}`);',
    "return v;",
  ].join("\n");
  const HOLE_PHASES = ["Prepare", "Verdict"];
  // The blank id is the name key (docs/analysis.md "Sites"): taken by name, without writing the hash.
  const VERDICT = holeSiteId("Verdict");
  const LEFT = holeSiteId("Left");
  const RIGHT = holeSiteId("Right");
  const DECIDE = holeSiteId("Decide");
  const REFINE = holeSiteId("Refine");

  /** Submit and wait until run stops at the blank space (`hole-reached` stops when the progress event arrives: the engine stops first and then records the event). */
  async function submitAndReachHole(
    harness: Harness,
    name: string,
    extra: Partial<Parameters<Harness["service"]["submit"]>[0]> = {},
  ): Promise<string> {
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      parentSessionId: HARNESS_PARENT_SESSION,
      phaseNames: HOLE_PHASES,
      scriptText: HOLE_SCRIPT,
      trace: traceFor(name),
      ...extra,
    });
    await vi.waitFor(() => {
      expect(
        harness.runEvents.some(
          (event) => event.runId === runId && event.eventType === "hole-reached",
        ),
      ).toBe(true);
    });
    return runId;
  }

  function fill(harness: Harness, runId: string, body: string, holeId = VERDICT) {
    return harness.service.fillHole!({
      runId,
      holeId,
      body,
      parentSessionId: HARNESS_PARENT_SESSION,
      trace: traceFor("fill"),
    });
  }

  it("Stop in the blank space: run-launched holes subscript, snapshot waiting entry, hole-reached payload type / reachedAt", async () => {
    // Real library: The details page (getRunDetail) is only installed on the journal with introspection query, and the SQLite of `updateRunScript`
    // Implementation follows the entire link here.
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ journal });
      const runId = await submitAndReachHole(harness, "hole-wait");

      // Position 1 in the declaration stage table is open (by name).
      const launched = harness.journal.listEvents(runId, {
        types: ["run-launched"],
        reportItems: { limit: 0 },
      })[0]?.event;
      expect(launched).toMatchObject({ type: "run-launched", phaseNames: HOLE_PHASES, holes: [1] });

      // Progress load: The type comes from the compiled product, the arrival time comes from the stamp of the journal; the prompt carries the value of the previous step.
      const reached = harness.runEvents.find((event) => event.eventType === "hole-reached");
      expect(reached?.payload).toMatchObject({
        instance: { siteId: VERDICT, ordinal: 1 },
        name: "Verdict",
        prompt: "decide on done",
        type: "string",
      });
      expect(typeof reached?.payload.reachedAt).toBe("number");

      // Snapshot: waiting only because it is in the engine's docking table; line is the line called in the draft, and before is the previous stage.
      const waiting = await harness.service.getTask(runId);
      expect(waiting?.status).toBe("running");
      expect(waiting?.holes).toEqual([
        {
          siteId: VERDICT,
          ordinal: 1,
          name: "Verdict",
          type: "string",
          state: "waiting",
          since: reached?.payload.reachedAt,
          line: 3,
          before: "Prepare",
        },
      ]);
      // The detail surface has the same origin and projection.
      const detail = await harness.service.getRunDetail?.(runId);
      expect(detail?.holes).toEqual(waiting?.holes);

      const result = await fill(harness, runId, 'return "verdict";');
      expect(result).toMatchObject({ ok: true, phasesAdded: [] });
      if (!result.ok) throw new Error(result.message);
      expect(result.scriptText).toContain(
        'hole<string>("Verdict", `decide on ${a.text}`, async () => {',
      );
      expect(result.scriptText).toContain('  return "verdict";\n})');

      await settle(harness, runId);
      const done = await harness.service.getTask(runId);
      expect(done?.status).toBe("completed");
      expect(done?.output).toBe("verdict");
      // After completion: filled from the hole-filled event, with the session that completed it. The function body has no site or stage mark, but is left blank
      // The own stage relies on the mark node to stay in the stage table of the valid script (analysis.md "Sites"), so the previous neighbors can still be read.
      expect(done?.holes).toEqual([
        {
          before: "Prepare",
          siteId: VERDICT,
          ordinal: 1,
          name: "Verdict",
          type: "string",
          state: "filled",
          filledAt: expect.any(Number),
          filledBy: HARNESS_PARENT_SESSION,
          line: 3,
        },
      ]);
      // The run line is a valid script, the two columns are the same (hash versus text), and this is what getScript gives.
      const record = harness.journal.getRun(runId);
      expect(record?.scriptText).toBe(result.scriptText);
      expect(record?.scriptHash).toBe(
        createHash("sha256").update(result.scriptText, "utf8").digest("hex"),
      );
      expect(await harness.service.getScript(runId)).toBe(result.scriptText);
      // hole-filled forwards as-is like phase-entered, with a phase table of valid scripts.
      const filledEvent = harness.runEvents.find((event) => event.eventType === "hole-filled");
      expect(filledEvent?.payload).toMatchObject({
        siteId: VERDICT,
        filledBy: HARNESS_PARENT_SESSION,
        // Completion without sites and tags: the stage of leaving oneself blank is still inside and outside (analysis.md "Sites").
        phaseNames: ["Prepare", "Verdict"],
      });
    });
  });

  it("The function body can have stages and subagents: the new site has its own layer of prefixes left blank, and phasesAdded lists the stages of the function body.", async () => {
    const harness = makeHarness({
      actorScripts: { [`${VERDICT}/actor#1@1`]: [{ kind: "submit", result: { text: "judged" } }] },
    });
    const runId = await submitAndReachHole(harness, "hole-body-phases");
    const result = await fill(
      harness,
      runId,
      [
        'phase("Review");',
        'const j = await agent("judge").ask<{ text: string }>("judge it");',
        "return j.text;",
      ].join("\n"),
    );
    expect(result).toMatchObject({ ok: true, phasesAdded: ["Review"] });
    await settle(harness, runId);
    const done = await harness.service.getTask(runId);
    expect(done?.output).toBe("judged");
    expect(
      harness.runEvents.find((event) => event.eventType === "actor-created")?.payload,
    ).toMatchObject({ actor: { siteId: "actor#1", ordinal: 1 } });
    expect(
      harness.runEvents
        .filter((event) => event.eventType === "actor-created")
        .map((event) => (event.payload.actor as { siteId: string }).siteId),
    ).toEqual(["actor#1", `${VERDICT}/actor#1`]);
    expect(
      harness.runEvents.find((event) => event.eventType === "hole-filled")?.payload,
      // The function body starts with `phase("Review")` Start: Leave your own stage blank and have no members, but still remain in the table (analysis.md"Sites”).
      // Reason for fix: It had been dropped, so the names of each step in Solitaire disappeared from the sidebar and phaseNames.
    ).toMatchObject({ phaseNames: ["Prepare", "Verdict", "Review"] });
  });

  it("The function body can run commands that are not available in the seed script: world.run is only authorized during compilation, and the driver does not have a second list.", async () => {
    // Regression: The driver once held the declaredRunCommands collected from the seed script during launch, and the completed script was a valid script.
    // However, the driver still holds the seed, and the `world.run("echo", …)` that appears for the first time in the function body is rejected as a "wiring error".
    // The entire run therefore fails (workflow-world-read.ts file header item 2; authoring.md "Running commands").
    const ran: string[] = [];
    const stream = (text: string) => ({
      text,
      bytes: Buffer.byteLength(text, "utf8"),
      truncated: false,
    });
    const executionPort: ExecutionPort = {
      run: async (request) => {
        ran.push(request.command.mode === "argv" ? request.command.file : request.command.command);
        return {
          status: "completed",
          exitCode: 0,
          stdout: stream("hi\n"),
          stderr: stream(""),
          durationMs: 1,
          timedOut: false,
          cancelled: false,
          startedAt: new Date(0),
          completedAt: new Date(1),
        } as never;
      },
    };
    const harness = makeHarness({ executionPort });
    const runId = await submitAndReachHole(harness, "hole-body-new-command");
    const result = await fill(
      harness,
      runId,
      ['const r = await world.run("echo", ["hi"]);', "return r.stdout.trim();"].join("\n"),
    );
    expect(result).toMatchObject({ ok: true });
    await settle(harness, runId);
    const done = await harness.service.getTask(runId);
    expect(done?.status).toBe("completed");
    expect(done?.output).toBe("hi");
    expect(ran).toEqual(["echo"]);
  });

  it("The function body that cannot be edited is rejected: the diagnosis falls on the coordinates of the function body, nothing is written, and the blank is still waiting.", async () => {
    const harness = makeHarness();
    const runId = await submitAndReachHole(harness, "hole-diagnostics");
    const before = harness.journal.getRun(runId)?.scriptText;
    const refused = await fill(
      harness,
      runId,
      ['const x: number = "no";', 'return "v";'].join("\n"),
    );
    expect(refused.ok).toBe(false);
    if (refused.ok) throw new Error("expected compile_failed");
    expect(refused.reason).toBe("compile_failed");
    expect(refused.diagnostics).toEqual([
      // The parser anchored 2322 the declaration name `x` (column 7), and the splice pad indentation was taken off.
      expect.objectContaining({ inFill: true, line: 1, column: 7, code: 2322 }),
    ]);
    expect(harness.journal.getRun(runId)?.scriptText).toBe(before);
    expect((await harness.service.getTask(runId))?.holes?.[0]?.state).toBe("waiting");
    expect(harness.runEvents.some((event) => event.eventType === "hole-filled")).toBe(false);

    // Correct and resubmit: Leave the same place blank and accept it as usual.
    expect(await fill(harness, runId, 'return "v";')).toMatchObject({ ok: true });
    await settle(harness, runId);
  });

  describe("The model named by the function body can only take the binding table of this run (MR!2837 review CR-01)", () => {
    const LIGHT: ModelSelection = { providerId: "acme", modelId: "GLM-5.3-Flash" };
    const judgeBody = (name: string) =>
      [
        `const j = await agent("judge", { model: model(${JSON.stringify(name)}) }).ask<{ text: string }>("judge it");`,
        "return j.text;",
      ].join("\n");

    it("The name outside the table is 9011 rejected: it falls on the coordinates of the function body, nothing is written, and it is left blank and is still waiting.", async () => {
      const harness = makeHarness();
      const runId = await submitAndReachHole(harness, "hole-model-unbound", {
        modelBindings: { "GLM-5.3-Flash": LIGHT },
      });
      const before = harness.journal.getRun(runId)?.scriptText;
      const refused = await fill(harness, runId, judgeBody("GLM-5.3$high"));
      if (refused.ok) throw new Error("expected compile_failed");
      expect(refused.reason).toBe("compile_failed");
      expect(refused.diagnostics).toEqual([
        expect.objectContaining({ inFill: true, line: 1, code: 9011 }),
      ]);
      expect(refused.diagnostics?.[0]?.message).toContain('"GLM-5.3$high"');
      expect(refused.diagnostics?.[0]?.message).toContain('"GLM-5.3-Flash" = acme/GLM-5.3-Flash');
      expect(harness.journal.getRun(runId)?.scriptText).toBe(before);
      expect((await harness.service.getTask(runId))?.holes?.[0]?.state).toBe("waiting");
      expect(harness.runEvents.some((event) => event.eventType === "hole-filled")).toBe(false);
      expect(harness.actorRuntimeInputs.some((input) => "actorModel" in input)).toBe(false);
    });

    it("When run does not name any model, the model named in the function body will also be rejected.", async () => {
      const harness = makeHarness();
      const runId = await submitAndReachHole(harness, "hole-model-no-table");
      const refused = await fill(harness, runId, judgeBody("GLM-5.3-Flash"));
      if (refused.ok) throw new Error("expected compile_failed");
      expect(refused.diagnostics).toEqual([expect.objectContaining({ inFill: true, code: 9011 })]);
      expect(refused.diagnostics?.[0]?.message).toContain("without naming any model");
      expect((await harness.service.getTask(runId))?.holes?.[0]?.state).toBe("waiting");
    });

    it("Names in the table are accepted as usual, and the subagent runs on the bound model.", async () => {
      const harness = makeHarness({
        actorScripts: {
          [`${VERDICT}/actor#1@1`]: [{ kind: "submit", result: { text: "judged" } }],
        },
      });
      const runId = await submitAndReachHole(harness, "hole-model-bound", {
        modelBindings: { "GLM-5.3-Flash": LIGHT },
      });
      expect(await fill(harness, runId, judgeBody("GLM-5.3-Flash"))).toMatchObject({ ok: true });
      await settle(harness, runId);
      expect((await harness.service.getTask(runId))?.output).toBe("judged");
      const judge = harness.actorRuntimeInputs.find(
        (input) => refToString(input.actor) === `${VERDICT}/actor#1@1`,
      );
      expect(judge?.actorModel).toEqual(LIGHT);
    });
  });

  it("Various things that are not waiting: unknown run, unknown blank, not yet arrived, already filled in, stopped (pointing to ResumeWorkflowRun)", async () => {
    expect(await fill(makeHarness(), "dwfrun-nope", "return 1;")).toMatchObject({
      ok: false,
      reason: "run_not_found",
    });

    // Not yet arrived: the subagent hangs and the script stops at the blank ask.
    const hanging = makeHarness({ hangActors: true });
    const pending = await submitRun(hanging, {
      cwd: TEST_CWD,
      phaseNames: HOLE_PHASES,
      scriptText: HOLE_SCRIPT,
      trace: traceFor("hole-not-reached"),
    });
    await vi.waitFor(() => {
      expect(hanging.runEvents.some((event) => event.eventType === "node-dispatched")).toBe(true);
    });
    const notReached = await fill(hanging, pending, 'return "v";');
    expect(notReached).toMatchObject({ ok: false, reason: "hole_not_waiting" });
    expect((await hanging.service.getTask(pending))?.holes).toBeUndefined();
    await hanging.service.cancel(pending);
    await settle(hanging, pending);

    const harness = makeHarness();
    const runId = await submitAndReachHole(harness, "hole-refusals");
    const unknownHole = await fill(harness, runId, "return 1;", "hole#9");
    expect(unknownHole).toMatchObject({ ok: false, reason: "hole_not_waiting" });
    if (unknownHole.ok) throw new Error("unreachable");
    expect(unknownHole.message).toContain("hole#9");

    expect(await fill(harness, runId, 'return "v";')).toMatchObject({ ok: true });
    const again = await fill(harness, runId, 'return "w";');
    expect(again).toMatchObject({ ok: false, reason: "hole_not_waiting" });
    if (again.ok) throw new Error("unreachable");
    expect(again.message).toContain("already filled");
    await settle(harness, runId);

    // A run that stops at a blank space: the parked branch is removed with cancellation, and the completion points to resume.
    const stopped = makeHarness();
    const stoppedRun = await submitAndReachHole(stopped, "hole-stopped");
    await stopped.service.cancel(stoppedRun);
    await settle(stopped, stoppedRun);
    expect((await stopped.service.getTask(stoppedRun))?.status).toBe("cancelled");
    const afterStop = await fill(stopped, stoppedRun, 'return "v";');
    expect(afterStop).toMatchObject({ ok: false, reason: "hole_not_waiting" });
    if (afterStop.ok) throw new Error("unreachable");
    expect(afterStop.message).toContain("ResumeWorkflowRun");
    // Dead parking does not report waiting: there is no engine waiting, and this area on the snapshot is completely blank.
    expect((await stopped.service.getTask(stoppedRun))?.holes).toBeUndefined();
  });

  it("The draft is rewritten into a valid script in place, and the path remains unchanged; a run without a draft is filled in by the injected caster.", async () => {
    const dir = await mkdtemp(join(tmpdir(), "dwf-hole-draft-"));
    const draftPath = join(dir, "Verdict.dwf.ts");
    await writeFile(draftPath, HOLE_SCRIPT, "utf8");
    const harness = makeHarness();
    const runId = await submitAndReachHole(harness, "hole-draft", { scriptPath: draftPath });
    const result = await fill(harness, runId, 'return "v";');
    if (!result.ok) throw new Error(result.message);
    expect(result.scriptPath).toBe(draftPath);
    expect(await readFile(draftPath, "utf8")).toBe(result.scriptText);
    expect((await harness.service.getTask(runId))?.scriptPath).toBe(draftPath);
    await settle(harness, runId);

    // Run without draft: The caster is placed on the disk before the engine, and the path is hole-filled into the journal. It can still be found after the cold read interface is restarted.
    await withSqliteJournal(async (journal) => {
      const minted: { cwd: string; name: string; source: string }[] = [];
      const mintPath = join(dir, "minted.dwf.ts");
      const minting = makeHarness({
        journal,
        writeWorkflowDraft: async (input) => {
          minted.push(input);
          return { path: mintPath };
        },
      });
      const draftless = await submitAndReachHole(minting, "hole-mint", { name: "Nightly review" });
      const mintedResult = await fill(minting, draftless, 'return "v";');
      if (!mintedResult.ok) throw new Error(mintedResult.message);
      expect(mintedResult.scriptPath).toBe(mintPath);
      expect(minted).toEqual([
        { cwd: TEST_CWD, name: "Nightly review", source: mintedResult.scriptText },
      ]);
      expect((await minting.service.getTask(draftless))?.scriptPath).toBe(mintPath);
      expect(
        minting.runEvents.find((event) => event.eventType === "hole-filled")?.payload,
      ).toMatchObject({ siteId: VERDICT, scriptPath: mintPath });
      await settle(minting, draftless);
      // Cold reading: another service instance (without entries) reads back the completed copy from the journal event instead of run-launched
      // Absence on.
      const cold = makeHarness({ journal });
      expect((await cold.service.getTask(draftless))?.scriptPath).toBe(mintPath);
      expect((await cold.service.getRunDetail?.(draftless))?.scriptPath).toBe(mintPath);
    });
    await rm(dir, { recursive: true, force: true });
  });

  /** Each of the two futures stops at a blank place: they can wait at both places at the same time, and the model will also put the two completions into the same parallel batch. */
  const TWO_HOLES_SCRIPT = [
    'phase("Prepare");',
    "const left = future(async () => {",
    '  const a = await agent("l").ask<{ text: string }>("left");',
    '  return await hole<string>("Left", `l ${a.text}`);',
    "});",
    "const right = future(async () => {",
    '  const b = await agent("r").ask<{ text: string }>("right");',
    '  return await hole<string>("Right", `r ${b.text}`);',
    "});",
    "const [x, y] = await Promise.all([left, right]);",
    'return x + "+" + y;',
  ].join("\n");

  async function submitAndReachBothHoles(harness: Harness, name: string): Promise<string> {
    const runId = await submitRun(harness, {
      cwd: TEST_CWD,
      parentSessionId: HARNESS_PARENT_SESSION,
      phaseNames: ["Prepare", "Left", "Right"],
      scriptText: TWO_HOLES_SCRIPT,
      trace: traceFor(name),
    });
    await vi.waitFor(() => {
      expect(
        harness.runEvents.filter(
          (event) => event.runId === runId && event.eventType === "hole-reached",
        ),
      ).toHaveLength(2);
    });
    return runId;
  }

  it("Two concurrent completions of the same run are executed serially: the effective script of journal carries two function bodies at the same time, and both branches are completed.", async () => {
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({ journal });
      const runId = await submitAndReachBothHoles(harness, "hole-concurrent");
      expect((await harness.service.getTask(runId))?.holes?.map((hole) => hole.state)).toEqual([
        "waiting",
        "waiting",
      ]);
      const [first, second] = await Promise.all([
        fill(harness, runId, 'return "L";', LEFT),
        fill(harness, runId, 'return "R";', RIGHT),
      ]);
      expect(first).toMatchObject({ ok: true });
      expect(second).toMatchObject({ ok: true });
      if (!second.ok || !first.ok) throw new Error("unreachable");
      // The second time is spelled out on the valid script of the first time: the text it hands over contains two function bodies, and the journal line is it.
      expect(second.scriptText).toContain('hole<string>("Left", `l ${a.text}`, async () => {');
      expect(second.scriptText).toContain('hole<string>("Right", `r ${b.text}`, async () => {');
      expect(second.scriptText).toContain('return "L";');
      expect(second.scriptText).toContain('return "R";');
      const record = journal.getRun(runId);
      expect(record?.scriptText).toBe(second.scriptText);
      expect(record?.scriptHash).toBe(
        createHash("sha256").update(second.scriptText, "utf8").digest("hex"),
      );
      await settle(harness, runId);
      const done = await harness.service.getTask(runId);
      expect(done?.status).toBe("completed");
      expect(done?.output).toBe("L+R");
      expect(done?.holes?.map((hole) => [hole.siteId, hole.state])).toEqual([
        [LEFT, "filled"],
        [RIGHT, "filled"],
      ]);
      expect(
        harness.runEvents
          .filter((event) => event.eventType === "hole-filled")
          .map((event) => event.payload.siteId),
      ).toEqual([LEFT, RIGHT]);
    });
  });

  it("The first rejected completion does not block the second one that follows it.", async () => {
    const harness = makeHarness();
    const runId = await submitAndReachBothHoles(harness, "hole-refused-first");
    const [refused, accepted] = await Promise.all([
      // The body of `hole<string>` returns number: compile-time rejected.
      fill(harness, runId, "return 1;", LEFT),
      fill(harness, runId, 'return "R";', RIGHT),
    ]);
    expect(refused).toMatchObject({ ok: false, reason: "compile_failed" });
    expect(accepted).toMatchObject({ ok: true });
    if (!accepted.ok) throw new Error("unreachable");
    expect(accepted.scriptText).not.toContain("return 1;");
    expect(accepted.scriptText).toContain('return "R";');
    expect(
      (await harness.service.getTask(runId))?.holes?.map((hole) => [hole.siteId, hole.state]),
    ).toEqual([
      [LEFT, "waiting"],
      [RIGHT, "filled"],
    ]);
    const retried = await fill(harness, runId, 'return "L";', LEFT);
    expect(retried).toMatchObject({ ok: true });
    if (!retried.ok) throw new Error("unreachable");
    expect(retried.scriptText).toContain('return "R";');
    await settle(harness, runId);
    expect((await harness.service.getTask(runId))?.output).toBe("L+R");
  });

  it("Recursive completion: open another blank space in the outer function body, and the inner body reads the previous binding between the outer body and the blank space; both completions rewrite the draft on the spot; after stopping, resume no longer requests any blank space.", async () => {
    const NESTED_SCRIPT = [
      "interface Plan { step: string }",
      'phase("Explore");',
      'const seed = await agent("scout").ask<{ text: string }>("scout it");',
      'const plan = await hole<Plan>("Decide", `plan for ${seed.text}`);',
      'phase("Execute");',
      'const done = await agent("worker").ask<{ text: string }>(`execute ${plan.step}`);',
      "return done.text;",
    ].join("\n");
    const dir = await mkdtemp(join(tmpdir(), "dwf-hole-nested-"));
    const draftPath = join(dir, "Decide.dwf.ts");
    await writeFile(draftPath, NESTED_SCRIPT, "utf8");
    // The worker's plan is a **shared** array: suspend in the first life (so that run stops after two completions), before resume
    // Replace it with one submission - the new rehydrated runtime gets the same array reference.
    const workerPlan: ActorPlan[] = [{ kind: "hang-until-cancelled" }];
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({
        journal,
        actorScripts: {
          "actor#1@1": [{ kind: "submit", result: { text: "seed" } }],
          [`${DECIDE}/actor#1@1`]: [{ kind: "submit", result: { text: "draft" } }],
          "actor#2@1": workerPlan,
        },
      });
      const runId = await submitRun(harness, {
        cwd: TEST_CWD,
        parentSessionId: HARNESS_PARENT_SESSION,
        phaseNames: ["Explore", "Decide", "Execute"],
        scriptPath: draftPath,
        scriptText: NESTED_SCRIPT,
        trace: traceFor("hole-nested"),
      });
      const reachedIds = () =>
        harness.runEvents
          .filter((event) => event.runId === runId && event.eventType === "hole-reached")
          .map((event) => (event.payload.instance as { siteId: string }).siteId);
      await vi.waitFor(() => expect(reachedIds()).toEqual([DECIDE]));

      // First completion: Open a stage in the body first, ask once, and then return the result with the inner blank; the prompt with the inner blank reads the const in the body.
      const outer = await fill(
        harness,
        runId,
        [
          'phase("Initial");',
          'const draft = await agent("drafter").ask<{ text: string }>("draft it");',
          "const x = draft.text;",
          'return await hole<Plan>("Refine", `refine ${x}`);',
        ].join("\n"),
        DECIDE,
      );
      if (!outer.ok) throw new Error(outer.message);
      expect(outer.phasesAdded).toEqual(["Initial", "Refine"]);
      expect(outer.scriptPath).toBe(draftPath);
      expect(await readFile(draftPath, "utf8")).toBe(outer.scriptText);

      // run stops at the nested margin: id is its own name key (without an outer prefix), the type is from a valid script, and the neighbors before and after are
      // Stages of valid scripts.
      await vi.waitFor(() => expect(reachedIds()).toEqual([DECIDE, REFINE]));
      const nestedReached = harness.runEvents.find(
        (event) =>
          event.eventType === "hole-reached" &&
          reachedIds().length === 2 &&
          (event.payload.instance as { siteId: string }).siteId === REFINE,
      );
      expect(nestedReached?.payload).toMatchObject({
        name: "Refine",
        prompt: "refine draft",
        type: "Plan",
        reachedAt: expect.any(Number),
      });
      const parked = await harness.service.getTask(runId);
      expect(parked?.holes).toEqual([
        expect.objectContaining({
          siteId: DECIDE,
          state: "filled",
          filledBy: HARNESS_PARENT_SESSION,
        }),
        expect.objectContaining({
          siteId: REFINE,
          ordinal: 1,
          name: "Refine",
          type: "Plan",
          state: "waiting",
          before: "Initial",
          after: "Execute",
        }),
      ]);
      expect(
        harness.runEvents.find((event) => event.eventType === "hole-filled")?.payload,
        // The outer blank function body starts with a tag, and its own phase remains in the table ("decision" no longer disappears from phaseNames).
      ).toMatchObject({
        siteId: DECIDE,
        phaseNames: ["Explore", "Decide", "Initial", "Refine", "Execute"],
        holes: [3],
      });

      // The second completion: the inner body reads the `x` of the outer body and the `seed` before the outer space; the new id has its own prefix of the inner space.
      const inner = await fill(harness, runId, "return { step: `${seed.text}/${x}` };", REFINE);
      if (!inner.ok) throw new Error(inner.message);
      expect(inner.phasesAdded).toEqual([]);
      expect(inner.scriptPath).toBe(draftPath);
      expect(await readFile(draftPath, "utf8")).toBe(inner.scriptText);
      expect(inner.scriptText).toContain('hole<Plan>("Refine", `refine ${x}`, async () => {');
      expect(inner.scriptText).toContain("return { step: `${seed.text}/${x}` };");
      // The run line of journal: two function bodies nested in the valid script, hashed text.
      const record = journal.getRun(runId);
      expect(record?.scriptText).toBe(inner.scriptText);
      expect(record?.scriptHash).toBe(
        createHash("sha256").update(inner.scriptText, "utf8").digest("hex"),
      );
      expect((await harness.service.getTask(runId))?.holes?.map((hole) => hole.state)).toEqual([
        "filled",
        "filled",
      ]);

      // The value of the inner body flows into the stage after the outer layer is left blank: the worker's question contains seed/draft.
      await vi.waitFor(() => {
        expect(harness.actorModelRequests["actor#2@1"]?.requests.length ?? 0).toBeGreaterThan(0);
      });
      expect(
        JSON.stringify(harness.actorModelRequests["actor#2@1"]?.requests[0]?.messages),
      ).toContain("execute seed/draft");

      // After two completions, stop and then resume: the two function bodies of the valid script are executed inline, and there is no blank request.
      await harness.service.cancel(runId);
      await settle(harness, runId);
      expect((await harness.service.getTask(runId))?.status).toBe("cancelled");
      workerPlan.splice(0, workerPlan.length, { kind: "submit", result: { text: "shipped" } });
      const eventsBeforeResume = harness.runEvents.length;
      const resumed = await harness.service.resume(runId);
      expect(resumed).toMatchObject({ ok: true, runId });
      await settle(harness, runId);
      const secondLife = harness.runEvents.slice(eventsBeforeResume);
      expect(secondLife.some((event) => event.eventType === "hole-reached")).toBe(false);
      const finished = await harness.service.getTask(runId);
      expect(finished?.status).toBe("completed");
      expect(finished?.output).toBe("shipped");
      expect(finished?.scriptPath).toBe(draftPath);
      expect(
        JSON.stringify(harness.actorModelRequests["actor#2@1"]?.requests.at(-1)?.messages),
      ).toContain("execute seed/draft");
    });
    await rm(dir, { recursive: true, force: true });
  });

  // Reason for repair: The blank ids were spliced ​​layer by layer (`hole#1/hole#1/…`, 7 characters per layer), and the innermost id in the ten-layer Solitaire was passed.
  // The protocol's 64-character upper bound. Here is a ten-step tail-blank Solitaire run on a real SQLite journal: each step is once
  // FillWorkflowHole, the last step dispatches a subagent and returns; the id in the blank snapshot of each arriving event, each subagent, and run
  // All within 64, regardless of depth.
  it("The tail of ten steps is left blank and the Solitaire is completed: each step has a name key id, the depth does not enter the id, and all ids are within 64 characters.", async () => {
    const STEPS = 10;
    const stepName = (k: number) => `Step ${k}`;
    const SEED = [
      'phase("Start");',
      'const seed = await agent("Surveyor").ask<{ text: string }>("look");',
      `return await hole<string>("${stepName(1)}", \`from \${seed.text}\`);`,
    ].join("\n");
    const last = holeSiteId(stepName(STEPS));
    await withSqliteJournal(async (journal) => {
      const harness = makeHarness({
        journal,
        actorScripts: {
          "actor#1@1": [{ kind: "submit", result: { text: "seed" } }],
          [`${last}/actor#1@1`]: [{ kind: "submit", result: { text: "shipped" } }],
        },
      });
      const runId = await submitRun(harness, {
        cwd: TEST_CWD,
        parentSessionId: HARNESS_PARENT_SESSION,
        phaseNames: ["Start", stepName(1)],
        scriptText: SEED,
        trace: traceFor("hole-chain-ten"),
      });
      const reached = () =>
        harness.runEvents
          .filter((event) => event.runId === runId && event.eventType === "hole-reached")
          .map((event) => (event.payload.instance as { siteId: string }).siteId);
      for (let k = 1; k <= STEPS; k += 1) {
        const id = holeSiteId(stepName(k));
        await vi.waitFor(() => expect(reached()).toContain(id));
        const body =
          k === STEPS
            ? 'const done = await agent("Wrap up").ask<{ text: string }>(`finish ${seed.text}`);\nreturn done.text;'
            : `return await hole<string>("${stepName(k + 1)}", "progress ${k}");`;
        const result = await fill(harness, runId, body, id);
        if (!result.ok) throw new Error(`step ${k}: ${result.message}`);
      }
      await settle(harness, runId);
      const done = await harness.service.getTask(runId);
      expect(done?.status).toBe("completed");
      expect(done?.output).toBe("shipped");

      // Each step is reached exactly once, in the order of solitaire.
      expect(reached()).toEqual(
        Array.from({ length: STEPS }, (_, i) => holeSiteId(stepName(i + 1))),
      );
      // All IDs that have entered the event: the arrival space and the created subagent are all within the upper bound of the protocol, and the longest one has nothing to do with the depth.
      const actorIds = harness.runEvents
        .filter((event) => event.eventType === "actor-created")
        .map((event) => (event.payload.actor as { siteId: string }).siteId);
      expect(actorIds).toEqual(["actor#1", `${last}/actor#1`]);
      for (const id of [...reached(), ...actorIds]) expect(id.length, id).toBeLessThanOrEqual(64);
      expect(Math.max(...[...reached(), ...actorIds].map((id) => id.length))).toBe(
        `${last}/actor#1`.length,
      );
      // Snapshot: All ten blank spaces are filled in; the stage table of a valid script reads the name of each step.
      expect(done?.holes?.map((hole) => [hole.siteId, hole.state])).toEqual(
        Array.from({ length: STEPS }, (_, i) => [holeSiteId(stepName(i + 1)), "filled"]),
      );
      const lastFilled = harness.runEvents
        .filter((event) => event.eventType === "hole-filled")
        .at(-1);
      expect(lastFilled?.payload.phaseNames).toEqual([
        "Start",
        ...Array.from({ length: STEPS }, (_, i) => stepName(i + 1)),
      ]);
    });
  });

  it("Cold replay casts the same byte-for-byte payload for hole-reached as for live (type is reconstructed from the valid script in the line)", async () => {
    const harness = makeHarness();
    const runId = await submitAndReachHole(harness, "hole-replay");
    expect(await fill(harness, runId, 'return "v";')).toMatchObject({ ok: true });
    await settle(harness, runId);
    const live = harness.runEvents.filter(
      (event) => event.eventType === "hole-reached" || event.eventType === "hole-filled",
    );
    const row = (harness.journal as SweepableJournalStore)
      .listRunsByParentSession(HARNESS_PARENT_SESSION, 16)
      .find((item) => item.runId === runId);
    const replayed = replayRunProgress(
      row!,
      harness.journal,
      resolveWorkflowDefaultConcurrency(),
    ).filter((event) => event.eventType === "hole-reached" || event.eventType === "hole-filled");
    expect(replayed).toEqual(live);
  });
});

describe("dynamic workflow run service — automatically resumes running after the quota is reached.", () => {
  // apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md「Resuming after a quota
  // "reset": 1308 original text in real format (without Retry-After) → Stop recording with the reset time → Automatically continue running at the point.
  const SCRIPT = [
    "interface Answer { text: string }",
    'const a = await agent("worker").ask<Answer>("go");',
    "return a.text;",
  ].join("\n");

  /** "YYYY-MM-DD HH:MM:SS" in Beijing time is the same as the server copy. */
  const beijingText = (at: number): string => {
    const iso = new Date(at + 8 * 60 * 60 * 1000).toISOString();
    return `${iso.slice(0, 10)} ${iso.slice(11, 19)}`;
  };

  it("The reset time in the original text falls into the stop record, and when the point is reached, the subsequent run is completed.", async () => {
    const resetAt = Math.floor((Date.now() + 2 * 60 * 60 * 1000) / 1000) * 1000;
    const quotaError = Object.assign(
      new Error(
        `[1308][已达到 5 小时的使用上限。您的限额将在 ${beijingText(resetAt)} 重置。][20261019120000abc]`,
      ),
      {
        name: "AiSdkModelAdapterError",
        code: "model_rate_limited",
        context: { reason: "rate_limited", providerCode: "1308", retryable: false },
      },
    );
    const options: HarnessOptions = {
      actorScripts: { "actor#1@1": [{ kind: "throw", error: quotaError }] },
    };
    const harness = makeHarness(options);

    let now = Date.now();
    const timers: { at: number; callback: () => void }[] = [];
    const auto = startWorkflowQuotaAutoResume({
      journal: harness.journal,
      parentSessionId: HARNESS_PARENT_SESSION,
      resume: (runId) => harness.service.resume!(runId),
      subscribeRunSettled: (listener) => harness.service.subscribeRunSettled(listener),
      clock: {
        now: () => now,
        schedule: (callback, delayMs) => {
          timers.push({ at: now + delayMs, callback });
          return () => {};
        },
      },
    });
    try {
      const runId = await submitRun(harness, {
        cwd: TEST_CWD,
        parentSessionId: HARNESS_PARENT_SESSION,
        scriptText: SCRIPT,
        trace: traceFor("quota-auto-resume"),
      });
      await settle(harness, runId);
      expect(harness.journal.getRun(runId)).toMatchObject({
        status: "stopped",
        stopReason: "provider",
        failure: { providerStop: { kind: "quota", providerCode: "1308", resetAt } },
      });
      await vi.waitFor(() => {
        expect(timers).toHaveLength(1);
      });
      expect(timers[0]!.at).toBe(resetAt + WORKFLOW_QUOTA_RESUME_MARGIN_MS);

      // The quota has been restored: the sub-agent can answer this time. After the clock reaches the reset time, the timer triggers and continues running.
      options.actorScripts = { "actor#1@1": [{ kind: "submit", result: { text: "after reset" } }] };
      now = timers[0]!.at;
      timers.shift()!.callback();
      await vi.waitFor(() => {
        expect(harness.journal.getRun(runId)?.status).toBe("completed");
      });
      expect((await harness.service.getTask(runId))?.output).toBe("after reset");
    } finally {
      auto.dispose();
    }
  });
});

describe("session close waits for workflow actor resources", () => {
  it.each([true, false])(
    "drains actors even when run was already terminal=%s",
    async (terminal) => {
      let finish!: () => void;
      const cleanup = new Promise<void>((resolve) => {
        finish = resolve;
      });
      let cleanupStarted = false;
      const harness = makeHarness({
        hangActors: !terminal,
        actorCleanup: async () => {
          cleanupStarted = true;
          await cleanup;
        },
      });
      const runId = await submitRun(harness, {
        cwd: TEST_CWD,
        parentSessionId: HARNESS_PARENT_SESSION,
        scriptText: TYPED_SCRIPT,
        trace: traceFor("owned-workflow-close"),
      });
      await vi.waitFor(() => expect(harness.actorRuntimeInputs.length).toBeGreaterThan(0));
      if (terminal) await settle(harness, runId);
      let closed = false;
      const closing = harness.service.close().then(() => {
        closed = true;
      });
      try {
        await vi.waitFor(() => expect(cleanupStarted).toBe(true));
        expect(closed).toBe(false);
        finish();
        await closing;
        expect(closed).toBe(true);
      } finally {
        finish();
        await closing;
      }
    },
  );
});

it("owner close prevents an in-flight amend from launching a successor", async () => {
  const harness = makeHarness({ hangActors: true });
  const runId = await submitRun(harness, {
    cwd: TEST_CWD,
    parentSessionId: HARNESS_PARENT_SESSION,
    scriptText: TYPED_SCRIPT,
    trace: traceFor("close-amend-race"),
  });
  await vi.waitFor(() => expect(harness.actorRuntimeInputs.length).toBeGreaterThan(0));
  const amending = harness.service.amend!({
    cwd: TEST_CWD,
    parentSessionId: HARNESS_PARENT_SESSION,
    predecessorRunId: runId,
    scriptText: TYPED_SCRIPT,
    trace: traceFor("closing-amend"),
  });
  const rejected = expect(amending).rejects.toThrow(/closed/);
  await harness.service.close();
  await rejected;
  expect(harness.service.countLiveRuns()).toBe(0);
});
