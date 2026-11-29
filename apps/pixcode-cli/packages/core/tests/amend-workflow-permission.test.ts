import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  CoreErrorType,
  SessionEventType,
  createRootTraceContext,
  createSessionId,
  createToolCallId,
  createTurnId,
  type CollaborationMode,
  type CreateWorkflowOutput,
  type DynamicWorkflowRunAmendRequest,
  type DynamicWorkflowRunAmendResult,
  type DynamicWorkflowRunPort,
  type DynamicWorkflowRunRetuneRequest,
  type DynamicWorkflowRunRetuneResult,
  type DynamicWorkflowRunSnapshot,
  type ModelCatalogEntry,
  type ModelCatalogPort,
  type PermissionBrokerPort,
  type PermissionBrokerRequest,
  type PermissionRequestedPayload,
  type SessionEvent,
  type ToolExecutionResult,
} from "@pixcode/contracts";
import { PermissionService, defaultPermissionConfig } from "../src/permission/service.js";
import { createToolExecutor } from "../src/tool/executor.js";
import { amendWorkflowToolEntry } from "../src/tool/handlers/amend-workflow.js";
import { createToolRegistry } from "../src/tool/registry.js";
import { AMEND_WORKFLOW_ERROR_CODE } from "../src/tool/handlers/amend-workflow-resolve.js";
import { workflowRunNotFoundFailure } from "../src/tool/handlers/workflow-run-introspection.js";

// docs/dynamic-workflow/launch.md "The `AmendWorkflow` tool" and "Amending this session's runs":
// resolveInput resolves the run_id into the predecessor fact block → the permission service releases the run of this session according to it / ask others as usual
// → The handler adjusts port.amend (the service is responsible for stopping at the front of the flight, waiting for settlement, import, and startup).

function cleanScript(actor: string): string {
  return [
    "interface R { done: boolean }",
    `const r = await agent("${actor}").ask<R>("do");`,
    "return r.done;",
  ].join("\n");
}

/** The script in the analyzer corpus (the same corpus and the same reading method as create-workflow-tool.test.ts). */
function fixture(name: string): string {
  return readFileSync(
    new URL(`../../dynamic-workflow/tests/graphs/${name}`, import.meta.url),
    "utf8",
  );
}

const BROKEN_SCRIPT = 'const x: number = "s";';

// A real directory rather than a hard-coded /tmp path: inline revisions will write drafts to `<cwd>/.pixcode/workflow-drafts/`
// (docs/dynamic-workflow/launch.md "Script files"), use cases should not see each other's drafts.
const AMEND_CWD = mkdtempSync(join(tmpdir(), "dwf-amend-cwd-"));
afterAll(() => {
  rmSync(AMEND_CWD, { force: true, recursive: true });
});

/** The id of this session is derived from the use case name (the same derivation in run()), so "attribution" is controllable here. */
function sessionOf(name: string): string {
  return createSessionId(name) as unknown as string;
}

interface StubPortOptions {
  /** The answer to getTask: Absence means "run does not exist". */
  snapshot?: Partial<DynamicWorkflowRunSnapshot>;
  /** The answer to amend; defaults to successfully casting `dwfrun-amended`. */
  amend?: DynamicWorkflowRunAmendResult;
  /** Default concurrency D; absent i.e. the port does not have `defaultConcurrency` (the shape of the old host). */
  defaultConcurrency?: number;
  /**
   * The precursor archived script, the answer to `getScript` (docs/dynamic-workflow/launch.md "Keeping the
   * predecessor's script"). Absent means that the port **does not** `getScript` (the shape of the old host); `null` means that the method is in,
   * There is no script in the record (the old run before the script was dropped into the library).
   */
  storedScript?: string | null;
  /**
   * Reply to `retuneConcurrency` (docs/dynamic-workflow/launch.md "Changing only the parallelism of a
   * live run"). The absence means that the port does not have this method (the state of the old host) - at that time, only concurrent calls were modified as usual.
   */
  retune?:
    | DynamicWorkflowRunRetuneResult
    | ((request: DynamicWorkflowRunRetuneRequest) => DynamicWorkflowRunRetuneResult);
}

function stubRunPort(options: StubPortOptions = {}): {
  port: DynamicWorkflowRunPort;
  amends: DynamicWorkflowRunAmendRequest[];
  getTaskCalls: string[];
  getScriptCalls: string[];
  retunes: DynamicWorkflowRunRetuneRequest[];
} {
  const amends: DynamicWorkflowRunAmendRequest[] = [];
  const getTaskCalls: string[] = [];
  const getScriptCalls: string[] = [];
  const retunes: DynamicWorkflowRunRetuneRequest[] = [];
  const unreachable = (name: string) => () => {
    throw new Error(`stubRunPort.${name} must not be touched by AmendWorkflow`);
  };
  return {
    port: {
      async getTask(taskId: string) {
        getTaskCalls.push(taskId);
        if (options.snapshot === undefined) return undefined;
        // Only given to base class fields; `runStatus` is determined by the use case - absence means "still running" (resolveInput is accordingly read as running).
        return {
          runId: taskId,
          taskId,
          startedAt: new Date(0),
          status: "running",
          ...options.snapshot,
        } as DynamicWorkflowRunSnapshot;
      },
      async amend(request) {
        amends.push(request);
        return options.amend ?? { ok: true, runId: "dwfrun-amended" };
      },
      ...(options.defaultConcurrency === undefined
        ? {}
        : { defaultConcurrency: () => options.defaultConcurrency as number }),
      ...(options.storedScript === undefined
        ? {}
        : {
            async getScript(runId: string) {
              getScriptCalls.push(runId);
              return options.storedScript ?? undefined;
            },
          }),
      ...(options.retune === undefined
        ? {}
        : {
            async retuneConcurrency(request: DynamicWorkflowRunRetuneRequest) {
              retunes.push(request);
              return typeof options.retune === "function"
                ? options.retune(request)
                : (options.retune as DynamicWorkflowRunRetuneResult);
            },
          }),
      submit: unreachable("submit"),
      waitForTask: unreachable("waitForTask"),
      cancel: unreachable("cancel"),
      listEvents: unreachable("listEvents"),
    } as unknown as DynamicWorkflowRunPort,
    amends,
    getTaskCalls,
    getScriptCalls,
    retunes,
  };
}

interface RunOptions {
  broker?: PermissionBrokerPort;
  input?: Record<string, unknown>;
  /** The model directory of the host; its absence means "this machine cannot select subagent models". */
  modelCatalogPort?: ModelCatalogPort;
  mode?: CollaborationMode;
  name: string;
  port?: DynamicWorkflowRunPort;
  runId?: string;
  script?: string;
}

interface RunOutcome {
  brokerRequests: PermissionBrokerRequest[];
  permissionRequested: PermissionRequestedPayload[];
  result: ToolExecutionResult;
}

async function run(options: RunOptions): Promise<RunOutcome> {
  const sessionId = createSessionId(options.name);
  const turnId = createTurnId(options.name);
  const traceContext = createRootTraceContext({ sessionId, turnId });
  const events: SessionEvent[] = [];
  const brokerRequests: PermissionBrokerRequest[] = [];
  const permissionBroker: PermissionBrokerPort = {
    async requestPermission(request, requestOptions) {
      brokerRequests.push(request);
      return (
        options.broker?.requestPermission(request, requestOptions) ?? { decision: "allow" as const }
      );
    },
  };
  const registry = createToolRegistry();
  registry.register(amendWorkflowToolEntry);
  const executor = createToolExecutor({
    emitEvent: async (event) => {
      events.push(event);
    },
    ...(options.port ? { dynamicWorkflowRunPort: options.port } : {}),
    ...(options.modelCatalogPort ? { modelCatalogPort: options.modelCatalogPort } : {}),
    mode: options.mode ?? "build",
    permissionBroker,
    permissionService: new PermissionService(defaultPermissionConfig),
    registry,
    sessionId,
    turnId,
    traceContext,
    workingDirectory: AMEND_CWD,
  });
  const result = await executor.execute(
    {
      id: createToolCallId(options.name),
      input: options.input ?? {
        run_id: options.runId ?? "dwfrun-prev",
        script: options.script ?? cleanScript(options.name),
      },
      name: "AmendWorkflow",
    },
    { traceContext },
  );
  return {
    brokerRequests,
    permissionRequested: events
      .filter((event) => event.type === SessionEventType.PermissionRequested)
      .map((event) => event.payload as PermissionRequestedPayload),
    result,
  };
}

describe("AmendWorkflow — owner rule", () => {
  it("amends a settled run this session started without a window, naming both runs", async () => {
    const name = "amend-owned-settled";
    const { port, amends, getTaskCalls } = stubRunPort({
      snapshot: { parentSessionId: sessionOf(name), runStatus: "errored", status: "failed" },
    });
    const outcome = await run({ name, port });

    // The first getTask is resolveInput parsing the precursor; after that, the background tracker polls for new runs (same as CreateWorkflow).
    expect(getTaskCalls[0]).toBe("dwfrun-prev");
    expect(outcome.permissionRequested).toHaveLength(0);
    expect(outcome.brokerRequests).toHaveLength(0);
    expect(outcome.result.success).toBe(true);
    expect(amends).toHaveLength(1);
    expect(amends[0]).toMatchObject({
      cwd: AMEND_CWD,
      predecessorRunId: "dwfrun-prev",
      parentSessionId: sessionOf(name),
    });
    expect("name" in amends[0]!).toBe(false);
    const output = outcome.result.output as CreateWorkflowOutput;
    expect(output.status).toBe("backgrounded");
    expect(output.backgroundTaskId).toBe("dwfrun-amended");
    expect(output.response).toContain("dwfrun-prev had already settled");
    expect(output.response).toContain("run dwfrun-amended");
    expect(output.response).toContain("Do not wait for it");
  });

  it("amends a RUNNING run this session started without a window and reports the supersede", async () => {
    const name = "amend-owned-running";
    const { port, amends } = stubRunPort({
      snapshot: { parentSessionId: sessionOf(name), status: "running" },
      amend: { ok: true, runId: "dwfrun-next", supersededRunId: "dwfrun-prev" },
    });
    const outcome = await run({ name, port, mode: "plan" });

    expect(outcome.permissionRequested).toHaveLength(0);
    expect(amends).toHaveLength(1);
    const output = outcome.result.output as CreateWorkflowOutput;
    expect(output.backgroundTaskId).toBe("dwfrun-next");
    expect(output.response).toContain("dwfrun-prev was still running");
    expect(output.response).toContain("stopped and superseded");
    expect(output.response).toContain("will not send a notification of its own");
  });

  // The track draws the site of the **new script**: the revision uses the anchor point of the predecessor, but the two tables must be taken from the map of the new script together.
  it("passes the new script's phase table and its alongside table through", async () => {
    const name = "amend-alongside";
    const { port, amends } = stubRunPort({
      snapshot: { parentSessionId: sessionOf(name), status: "completed", runStatus: "completed" },
    });
    await run({
      name,
      port,
      input: { run_id: "dwfrun-prev", script: fixture("strand-fanout-two-phases-join.ts") },
    });
    expect(amends).toHaveLength(1);
    expect(amends[0]!.phaseNames).toEqual(["A", "B", "C"]);
    expect(amends[0]!.phaseAlongside).toEqual([[], [0], []]);
  });

  it("passes the optional display name through", async () => {
    const name = "amend-owned-named";
    const { port, amends } = stubRunPort({
      snapshot: { parentSessionId: sessionOf(name), status: "completed", runStatus: "completed" },
    });
    await run({
      name,
      port,
      input: { run_id: "dwfrun-prev", script: cleanScript(name), name: "second pass" },
    });
    expect(amends[0]?.name).toBe("second pass");
  });

  // The in-flight run of other processes: importing the cache after approval will also fail (the predecessor has not been settled), so the window cannot be opened (launch.md "Amending").
  it("refuses a run live in another process before any window", async () => {
    const name = "amend-other-process";
    const { port, amends } = stubRunPort({
      snapshot: {
        parentSessionId: "sess_someone-else",
        status: "running",
        liveInThisProcess: false,
      },
    });
    const outcome = await run({ name, port });
    expect(outcome.permissionRequested).toHaveLength(0);
    expect(outcome.result.success).toBe(false);
    expect(outcome.result.error?.message).toContain("workflow_run_held_elsewhere");
    expect(amends).toHaveLength(0);
  });

  it("asks for another session's run, with the create_workflow graph and the predecessor facts in the input", async () => {
    const name = "amend-foreign";
    const { port, amends } = stubRunPort({
      snapshot: { parentSessionId: "sess_someone-else", status: "running", name: "triage" },
    });
    const outcome = await run({ name, port });

    expect(outcome.permissionRequested).toHaveLength(1);
    const payload = outcome.permissionRequested[0]!;
    expect(payload.toolName).toBe("AmendWorkflow");
    expect(payload.optionsPolicy).toBe("session-always-allow");
    expect(payload.display?.kind).toBe("create_workflow");
    expect(
      (payload.display as { causalityGraph?: { steps: unknown[] } }).causalityGraph?.steps,
    ).toHaveLength(1);
    // The confirmation window reads the lineage line from the input parameters and the "still running" annotation (protocol zero new payload).
    expect(payload.input).toMatchObject({
      run_id: "dwfrun-prev",
      predecessor: { name: "triage", status: "running", owned_by_this_session: false },
    });
    // Allow → amend as usual.
    expect(amends).toHaveLength(1);
  });

  it("asks again for an own run the user stopped", async () => {
    const name = "amend-user-stopped";
    const { port } = stubRunPort({
      snapshot: {
        parentSessionId: sessionOf(name),
        status: "cancelled",
        runStatus: "stopped",
        stopReason: "user",
      },
    });
    const outcome = await run({ name, port });
    expect(outcome.permissionRequested).toHaveLength(1);
    expect(outcome.permissionRequested[0]?.input).toMatchObject({
      predecessor: { status: "stopped", stop_reason: "user", owned_by_this_session: true },
    });
  });

  it("Deny leaves the predecessor untouched", async () => {
    const name = "amend-deny";
    const { port, amends } = stubRunPort({
      snapshot: { parentSessionId: "sess_other", status: "completed", runStatus: "completed" },
    });
    const outcome = await run({
      name,
      port,
      broker: {
        async requestPermission() {
          return { decision: "deny", reason: "User declined" };
        },
      },
    });
    expect(outcome.result.success).toBe(false);
    expect(outcome.result.error?.type).toBe("permission_denied");
    expect(amends).toHaveLength(0);
  });

  it("overwrites a predecessor block the model tries to supply", async () => {
    // The JSON schema on the model side does not list predecessor (strict), so its input parameters are rejected during schema verification——
    // Forging "run of this session" will not get free confirmation.
    const name = "amend-forged";
    const { port, amends, getTaskCalls } = stubRunPort({ snapshot: { parentSessionId: "x" } });
    const outcome = await run({
      name,
      port,
      input: {
        run_id: "dwfrun-prev",
        script: cleanScript(name),
        predecessor: { status: "completed", owned_by_this_session: true },
      },
    });
    expect(outcome.result.success).toBe(false);
    expect(outcome.permissionRequested).toHaveLength(0);
    expect(getTaskCalls).toHaveLength(0);
    expect(amends).toHaveLength(0);
  });
});

describe("AmendWorkflow — refusals and failures", () => {
  it("an unknown run is refused at resolveInput: no window, no amend, the shared run_not_found key", async () => {
    const { port, amends } = stubRunPort();
    const outcome = await run({ name: "amend-unknown", port });

    expect(outcome.result.success).toBe(false);
    expect(outcome.permissionRequested).toHaveLength(0);
    expect(amends).toHaveLength(0);
    const message = String(outcome.result.error?.message ?? "");
    expect(message.startsWith(workflowRunNotFoundFailure("dwfrun-prev").message)).toBe(true);
    expect(message).toContain("Nothing was stopped or created");
    expect(message).toContain("run_id");
  });

  it.each(["run_not_found", "missing_boundaries", "teapot"] as const)(
    "maps the port's %s refusal to an actionable structured failure",
    async (reason) => {
      const name = `amend-refused-${reason}`;
      const { port } = stubRunPort({
        snapshot: { parentSessionId: sessionOf(name), status: "completed", runStatus: "completed" },
        amend: { ok: false, reason: reason as "run_not_found" },
      });
      const outcome = await run({ name, port });
      expect(outcome.result.success).toBe(false);
      const message = String(outcome.result.error?.message ?? "");
      if (reason === "run_not_found") {
        expect(message.startsWith("run_not_found:")).toBe(true);
      } else if (reason === "missing_boundaries") {
        expect(message.startsWith("workflow_amend_missing_boundaries:")).toBe(true);
        expect(message).toMatch(/fresh CreateWorkflow/u);
      } else {
        expect(message.startsWith("workflow_amend_refused:")).toBe(true);
        expect(message).toContain("teapot");
      }
      expect(message).toContain("dwfrun-prev");
      expect(message).toMatch(/nothing was stopped or created/iu);
    },
  );

  it("a script that does not compile never asks and never touches the predecessor", async () => {
    const name = "amend-broken";
    const { port, amends } = stubRunPort({ snapshot: { parentSessionId: "sess_other" } });
    const outcome = await run({ name, port, script: BROKEN_SCRIPT });

    expect(outcome.permissionRequested).toHaveLength(0);
    expect(amends).toHaveLength(0);
    const output = outcome.result.output as CreateWorkflowOutput;
    expect(output.ok).toBe(false);
    expect(output.diagnostics.length).toBeGreaterThan(0);
    expect(output.response).toContain("Run dwfrun-prev was not touched");
  });

  it("without a run port the script is only typechecked", async () => {
    const outcome = await run({ name: "amend-no-port" });
    // The port is absent: resolveInput is released, the permissions are as usual ask (no attribution fact), and the handler only reports that the compilation passed.
    expect(outcome.permissionRequested).toHaveLength(1);
    const output = outcome.result.output as CreateWorkflowOutput;
    expect(output.ok).toBe(true);
    expect(output.backgroundTaskId).toBeUndefined();
    expect(output.response).toContain("NOT executed");
  });
});

// Three states of concurrency upper bounds (docs/dynamic-workflow/concurrency.md "Two bounds on a run"): omitted = follow the predecessor,
// `null` = cancel, number = set. The three-state only survives until resolveInput——handler and confirmation window will only face "a number or nothing" thereafter.
// The handler itself will use .strict() to re-parse the normalized input parameters, so out-of-bounds shapes will inevitably explode in these use cases.
describe("AmendWorkflow — max_concurrency", () => {
  /** The number passed to the port after normalization; if the key is absent, it is undefined. */
  async function amendWith(
    name: string,
    options: { defaultConcurrency?: number; inherited?: number; requested?: number | null },
  ): Promise<{ amends: DynamicWorkflowRunAmendRequest[]; outcome: RunOutcome }> {
    const { port, amends } = stubRunPort({
      snapshot: {
        parentSessionId: sessionOf(name),
        status: "completed",
        runStatus: "completed",
        ...(options.inherited === undefined ? {} : { maxConcurrency: options.inherited }),
      },
      ...(options.defaultConcurrency === undefined
        ? {}
        : { defaultConcurrency: options.defaultConcurrency }),
    });
    const outcome = await run({
      name,
      port,
      input: {
        run_id: "dwfrun-prev",
        script: cleanScript(name),
        ...(options.requested === undefined ? {} : { max_concurrency: options.requested }),
      },
    });
    return { amends, outcome };
  }

  it("a number above the default goes through unclamped and is named in the result", async () => {
    const { amends, outcome } = await amendWith("amend-maxconc-raised", {
      defaultConcurrency: 8,
      requested: 32,
    });
    expect(amends[0]?.maxConcurrency).toBe(32);
    expect((outcome.result.output as CreateWorkflowOutput).response).toContain(
      "At most 32 subagents run at once.",
    );
  });

  it("a number equal to the default is named as the default", async () => {
    const { amends, outcome } = await amendWith("amend-maxconc-at-default", {
      defaultConcurrency: 8,
      requested: 8,
    });
    expect(amends[0]?.maxConcurrency).toBe(8);
    expect((outcome.result.output as CreateWorkflowOutput).response).toContain(
      "At most 8 subagents run at once (the default).",
    );
  });

  it("a number under the default goes through unchanged", async () => {
    const { amends, outcome } = await amendWith("amend-maxconc-set", {
      defaultConcurrency: 8,
      requested: 2,
    });
    expect(amends[0]?.maxConcurrency).toBe(2);
    const response = (outcome.result.output as CreateWorkflowOutput).response;
    expect(response).toContain("At most 2 subagents run at once.");
    expect(response).not.toContain("(the default)");
  });

  it("null removes the predecessor's limit: the key is gone, not zeroed", async () => {
    const { amends, outcome } = await amendWith("amend-maxconc-null", {
      defaultConcurrency: 8,
      inherited: 2,
      requested: null,
    });
    expect(amends).toHaveLength(1);
    expect("maxConcurrency" in amends[0]!).toBe(false);
    expect((outcome.result.output as CreateWorkflowOutput).response).not.toContain("At most");
  });

  it("omitting the field inherits the predecessor's limit", async () => {
    const { amends, outcome } = await amendWith("amend-maxconc-inherit", {
      defaultConcurrency: 8,
      inherited: 2,
    });
    expect(amends[0]?.maxConcurrency).toBe(2);
    expect((outcome.result.output as CreateWorkflowOutput).response).toContain(
      "At most 2 subagents run at once.",
    );
  });

  it("omitting the field inherits a raised predecessor's limit as is", async () => {
    // The snapshot only takes maxConcurrency when it is not equal to the default: a predecessor that has been increased has its data passed on unchanged and is no longer clamped.
    const { amends } = await amendWith("amend-maxconc-inherit-raised", {
      defaultConcurrency: 8,
      inherited: 40,
    });
    expect(amends[0]?.maxConcurrency).toBe(40);
  });

  it("omitting it stays absent when the predecessor ran at the default", async () => {
    // The snapshot only has maxConcurrency when it is not equal to the default, so "predecessor is not set" means the field is absent here.
    const { amends } = await amendWith("amend-maxconc-none", { defaultConcurrency: 8 });
    expect(amends).toHaveLength(1);
    expect("maxConcurrency" in amends[0]!).toBe(false);
  });

  it("shows the inherited limit in the confirmation window of another session's run", async () => {
    // The confirmation window reads the normalized input parameters: the inherited upper bound must be there, otherwise the user approves another run.
    const { port } = stubRunPort({
      snapshot: { parentSessionId: "sess_someone-else", status: "running", maxConcurrency: 2 },
      defaultConcurrency: 8,
    });
    const outcome = await run({
      name: "amend-maxconc-window",
      port,
      input: { run_id: "dwfrun-prev", script: cleanScript("amend-maxconc-window") },
    });
    expect(outcome.permissionRequested).toHaveLength(1);
    expect(outcome.permissionRequested[0]!.input).toMatchObject({ max_concurrency: 2 });
  });

  it("strips null and passes a number through when the session has no run port", async () => {
    // The port is absent: there is neither predecessor nor default concurrency, the three states collapse to "a number or none", and the normalized input parameters still need to be
    // Passed handler's .strict() reparsing.
    const removed = await run({
      name: "amend-maxconc-no-port-null",
      input: {
        run_id: "dwfrun-prev",
        script: cleanScript("amend-maxconc-no-port-null"),
        max_concurrency: null,
      },
    });
    expect(removed.result.success).toBe(true);
    expect(removed.permissionRequested[0]!.input).not.toHaveProperty("max_concurrency");

    const kept = await run({
      name: "amend-maxconc-no-port-number",
      input: {
        run_id: "dwfrun-prev",
        script: cleanScript("amend-maxconc-no-port-number"),
        max_concurrency: 4,
      },
    });
    expect(kept.permissionRequested[0]!.input).toMatchObject({ max_concurrency: 4 });
  });
});

// Three states of the subagent model (docs/dynamic-workflow/launch.md): omitted = inherit the predecessor, `null` = return to the session model,
// string = setting . It is isomorphic to the concurrency upper bound one by one. The only difference is that the one that is used must also be re-analyzed. ——The precursor may
// It started a few days ago, and the models it selected may have been deleted or deactivated since then.
describe("AmendWorkflow — subagent_model", () => {
  function entry(
    providerId: string,
    modelId: string,
    extra: Partial<ModelCatalogEntry> = {},
  ): ModelCatalogEntry {
    return { providerId, modelId, reasoningLevels: [], current: false, ...extra };
  }

  const CATALOG: ModelCatalogPort = {
    listModels: () => [entry("account-provider", "GLM-4.6", { current: true }), entry("openai", "gpt-5")],
  };

  /** There is only one model left in the catalog: the one selected by the predecessor is no longer there. */
  const SHRUNK_CATALOG: ModelCatalogPort = {
    listModels: () => [entry("openai", "gpt-5", { current: true })],
  };

  async function amendWith(
    name: string,
    options: {
      catalog?: ModelCatalogPort;
      inherited?: string;
      requested?: string | null;
    },
  ): Promise<{ amends: DynamicWorkflowRunAmendRequest[]; outcome: RunOutcome }> {
    const { port, amends } = stubRunPort({
      snapshot: {
        parentSessionId: sessionOf(name),
        status: "completed",
        runStatus: "completed",
        ...(options.inherited === undefined ? {} : { subagentModel: options.inherited }),
      },
    });
    const outcome = await run({
      name,
      port,
      ...(options.catalog === undefined ? {} : { modelCatalogPort: options.catalog }),
      input: {
        run_id: "dwfrun-prev",
        script: cleanScript(name),
        ...(options.requested === undefined ? {} : { subagent_model: options.requested }),
      },
    });
    return { amends, outcome };
  }

  it("a model id is resolved to its canonical form and named in the result", async () => {
    const { amends, outcome } = await amendWith("amend-model-set", {
      catalog: CATALOG,
      // Full name: `gpt-5` If not under the session's provider (account-provider), the naked name will be blocked by the provider boundary.
      requested: "openai/gpt-5",
    });
    // Switch to a provider that has not been used by the predecessor: the run of this session must also open the window (the next set of use cases), and the stub broker defaults to Allow.
    expect(outcome.permissionRequested).toHaveLength(1);
    expect(amends[0]?.subagentModel).toEqual({ providerId: "openai", modelId: "gpt-5" });
    expect((outcome.result.output as CreateWorkflowOutput).response).toContain(
      "Subagents run on openai/gpt-5 (the main agent stays on the session model).",
    );
  });

  it("null puts the subagents back on the session model: the key is gone, not blanked", async () => {
    const { amends, outcome } = await amendWith("amend-model-null", {
      catalog: CATALOG,
      inherited: "account-provider/GLM-4.6",
      requested: null,
    });
    expect(amends).toHaveLength(1);
    expect("subagentModel" in amends[0]!).toBe(false);
    expect((outcome.result.output as CreateWorkflowOutput).response).not.toContain(
      "Subagents run on",
    );
  });

  it("omitting the field inherits the predecessor's model", async () => {
    const { amends, outcome } = await amendWith("amend-model-inherit", {
      catalog: CATALOG,
      inherited: "account-provider/GLM-4.6",
    });
    expect(amends[0]?.subagentModel).toEqual({ providerId: "account-provider", modelId: "GLM-4.6" });
    expect((outcome.result.output as CreateWorkflowOutput).response).toContain(
      "Subagents run on account-provider/GLM-4.6",
    );
  });

  it("omitting it stays absent when the predecessor ran on the session model", async () => {
    const { amends } = await amendWith("amend-model-none", { catalog: CATALOG });
    expect(amends).toHaveLength(1);
    expect("subagentModel" in amends[0]!).toBe(false);
  });

  /**
   * The one that is inherited also needs to be reparsed: without reparsing, the failure will not occur until the subagent first speaks, at which time it will look like
   * Runtime failures are not a one-time option that can be changed on the spot.
   */
  it("fails now, not at the first ask, when the inherited model has vanished from the catalog", async () => {
    const { amends, outcome } = await amendWith("amend-model-vanished", {
      catalog: SHRUNK_CATALOG,
      inherited: "account-provider/GLM-4.6",
    });
    expect(outcome.result.success).toBe(false);
    expect(amends).toHaveLength(0);
    expect(outcome.permissionRequested).toHaveLength(0);
    const message = String(outcome.result.error?.message ?? "");
    // The copy must make it clear that it is inherited: the model name is not mentioned at all in this call.
    expect(message).toContain("inherited the predecessor run's subagent model");
    expect(message).toContain("account-provider/GLM-4.6");
    expect(message).toContain("subagent_model: null");
    expect(message).toContain("Nothing was stopped or created.");
  });

  it("an unresolvable id stops the call before anything is stopped or created", async () => {
    const { amends, outcome } = await amendWith("amend-model-miss", {
      catalog: CATALOG,
      requested: "gemini-3",
    });
    expect(outcome.result.success).toBe(false);
    expect(amends).toHaveLength(0);
    expect(outcome.permissionRequested).toHaveLength(0);
    expect(String(outcome.result.error?.message ?? "")).toContain("No configured model matches");
  });

  it("shows the inherited model in the confirmation window of another session's run", async () => {
    // The confirmation window reads the normalized input parameters: the inherited model must be there, otherwise the user approves another run.
    const { port } = stubRunPort({
      snapshot: {
        parentSessionId: "sess_someone-else",
        status: "running",
        subagentModel: "account-provider/GLM-4.6",
      },
    });
    const outcome = await run({
      name: "amend-model-window",
      port,
      modelCatalogPort: CATALOG,
      input: { run_id: "dwfrun-prev", script: cleanScript("amend-model-window") },
    });
    expect(outcome.permissionRequested).toHaveLength(1);
    expect(outcome.permissionRequested[0]!.input).toMatchObject({
      subagent_model: "account-provider/GLM-4.6",
    });
  });

  it("refuses a model id on a host with no catalog, and still strips null", async () => {
    const refused = await amendWith("amend-model-no-catalog", { requested: "gpt-5" });
    expect(refused.outcome.result.success).toBe(false);
    expect(String(refused.outcome.result.error?.message ?? "")).toContain(
      "This host cannot choose a subagent model",
    );

    const removed = await amendWith("amend-model-no-catalog-null", { requested: null });
    expect(removed.outcome.result.success).toBe(true);
    expect("subagentModel" in removed.amends[0]!).toBe(false);
  });

  it("strips the field and passes a resolved id through when the session has no run port", async () => {
    // The port is absent: there is no predecessor to be used, `null` and omission both collapse into absence, and the string still needs to be parsed once -
    // The normalized input parameters must pass the handler's .strict() re-parsing.
    const resolved = await run({
      name: "amend-model-no-port",
      modelCatalogPort: CATALOG,
      input: {
        run_id: "dwfrun-prev",
        script: cleanScript("amend-model-no-port"),
        // Full name: `gpt-5` If not under the session's provider (account-provider), the naked name will be blocked by the provider boundary.
        subagent_model: "openai/gpt-5",
      },
    });
    expect(resolved.result.success).toBe(true);
    expect(resolved.permissionRequested[0]!.input).toMatchObject({
      subagent_model: "openai/gpt-5",
    });

    const removed = await run({
      name: "amend-model-no-port-null",
      modelCatalogPort: CATALOG,
      input: {
        run_id: "dwfrun-prev",
        script: cleanScript("amend-model-no-port-null"),
        subagent_model: null,
      },
    });
    expect(removed.result.success).toBe(true);
    expect(removed.permissionRequested[0]!.input).not.toHaveProperty("subagent_model");
  });
});

// The run of this session does not require confirmation, but changing the provider does not require confirmation (docs/dynamic-workflow/launch.md "Amending
// "this session's runs"): resolveInput is calculated from the session model, the model used by the predecessor, and the model to be used this time.
// `predecessor.introduces_providers`, the permission service will ask as usual when it is present. The full model name only proves that the writing method is clear.
// It does not prove that the user has clicked on the name - the user's Allow / Deny must be left when crossing providers.
describe("AmendWorkflow — a new provider on this session's run", () => {
  function entry(providerId: string, modelId: string, current = false): ModelCatalogEntry {
    return { providerId, modelId, reasoningLevels: [], current };
  }

  const CATALOG: ModelCatalogPort = {
    listModels: () => [
      entry("account-provider", "GLM-4.6", true),
      entry("account-provider", "GLM-4.5"),
      entry("openai", "gpt-5"),
      entry("acme", "atlas"),
    ],
  };

  function personaScript(actor: string, model: string): string {
    return [
      "interface R { done: boolean }",
      `const r = await agent("${actor}", { model: "${model}" }).ask<R>("do");`,
      "return r.done;",
    ].join("\n");
  }

  async function amendOwn(
    name: string,
    options: {
      requested?: string | null;
      script?: string;
      inherited?: string;
      inheritedBindings?: Record<string, string>;
      broker?: PermissionBrokerPort;
      forged?: Record<string, unknown>;
    },
  ) {
    const { port, amends } = stubRunPort({
      snapshot: {
        parentSessionId: sessionOf(name),
        status: "completed",
        runStatus: "completed",
        ...(options.inherited === undefined ? {} : { subagentModel: options.inherited }),
        ...(options.inheritedBindings === undefined
          ? {}
          : { modelBindings: options.inheritedBindings }),
      },
    });
    const outcome = await run({
      name,
      port,
      modelCatalogPort: CATALOG,
      ...(options.broker === undefined ? {} : { broker: options.broker }),
      input: {
        run_id: "dwfrun-prev",
        script: options.script ?? cleanScript(name),
        ...(options.requested === undefined ? {} : { subagent_model: options.requested }),
        ...(options.forged === undefined ? {} : { predecessor: options.forged }),
      },
    });
    return { amends, outcome };
  }

  it("asks when the amendment moves the subagents to a provider the run never used", async () => {
    const { amends, outcome } = await amendOwn("amend-provider-new", {
      requested: "openai/gpt-5",
    });
    expect(outcome.permissionRequested).toHaveLength(1);
    expect(outcome.permissionRequested[0]!.input).toMatchObject({
      predecessor: { owned_by_this_session: true, introduces_providers: ["openai"] },
    });
    // Stake broker default Allow: revise as usual after approval.
    expect(amends).toHaveLength(1);
  });

  it("Deny leaves the predecessor untouched", async () => {
    const { amends, outcome } = await amendOwn("amend-provider-deny", {
      requested: "openai/gpt-5",
      broker: { requestPermission: async () => ({ decision: "deny" as const }) },
    });
    expect(outcome.permissionRequested).toHaveLength(1);
    expect(outcome.result.success).toBe(false);
    expect(amends).toHaveLength(0);
  });

  it("asks when a model the new script names brings in a new provider", async () => {
    const { amends, outcome } = await amendOwn("amend-provider-binding", {
      script: personaScript("amend-provider-binding", "openai/gpt-5"),
    });
    expect(outcome.permissionRequested).toHaveLength(1);
    expect(outcome.permissionRequested[0]!.input).toMatchObject({
      model_bindings: { "openai/gpt-5": "openai/gpt-5" },
      predecessor: { introduces_providers: ["openai"] },
    });
    expect(amends).toHaveLength(1);
  });

  it("stays window-free for another model under the session's provider", async () => {
    const { amends, outcome } = await amendOwn("amend-provider-same", {
      requested: "account-provider/GLM-4.5",
    });
    expect(outcome.permissionRequested).toHaveLength(0);
    expect(amends[0]?.subagentModel).toEqual({ providerId: "account-provider", modelId: "GLM-4.5" });
  });

  it("stays window-free when the provider is one the run already used", async () => {
    // The precursor subagent is already running on openai (approved by the user in the confirmation window of CreateWorkflow): keep using it,
    // Or changing a name under it are not new options.
    const inheritedModel = await amendOwn("amend-provider-inherited", {
      inherited: "openai/gpt-5",
    });
    expect(inheritedModel.outcome.permissionRequested).toHaveLength(0);
    expect(inheritedModel.amends[0]?.subagentModel).toEqual({
      providerId: "openai",
      modelId: "gpt-5",
    });

    const inheritedBinding = await amendOwn("amend-provider-inherited-binding", {
      script: personaScript("amend-provider-inherited-binding", "gpt-5"),
      inheritedBindings: { "gpt-5": "openai/gpt-5" },
    });
    expect(inheritedBinding.outcome.permissionRequested).toHaveLength(0);
    expect(inheritedBinding.amends).toHaveLength(1);
  });

  it("names only the providers that are new, once each", async () => {
    const { outcome } = await amendOwn("amend-provider-two", {
      requested: "acme/atlas",
      script: personaScript("amend-provider-two", "openai/gpt-5"),
      inherited: "account-provider/GLM-4.5",
    });
    expect(outcome.permissionRequested).toHaveLength(1);
    const predecessor = (outcome.permissionRequested[0]!.input as Record<string, unknown>)
      .predecessor as Record<string, unknown>;
    expect(predecessor.introduces_providers).toEqual(["acme", "openai"]);
  });

  it("the model cannot suppress the fact by supplying its own predecessor block", async () => {
    // The model surface JSON schema does not list predecessor (strict): its input parameters will be rejected during schema verification.
    // It's the same without this key or with an empty list - nothing is stopped, nothing is built, and no windows are opened.
    for (const forged of [
      { status: "completed", owned_by_this_session: true },
      { status: "completed", owned_by_this_session: true, introduces_providers: [] },
    ]) {
      const { amends, outcome } = await amendOwn("amend-provider-forged", {
        requested: "openai/gpt-5",
        forged,
      });
      expect(outcome.result.success).toBe(false);
      expect(outcome.permissionRequested).toHaveLength(0);
      expect(amends).toHaveLength(0);
    }
  });

  it("carries no such key when nothing new is introduced", async () => {
    const { outcome } = await amendOwn("amend-provider-none", {});
    expect(outcome.permissionRequested).toHaveLength(0);
    expect(outcome.result.success).toBe(true);
  });
});

// Omitting `script` = keep the predecessor's script (docs/dynamic-workflow/launch.md "Keeping the predecessor's
// script"): The same rule and the same life cycle as the two settings - resolveInput reads the script of the predecessor archive and backfills it into the parameter merge
// Cover `predecessor.script_inherited`, and then hook, confirmation window, prepareApproval and handler will face
// "One script", the port always receives a script.
describe("AmendWorkflow — omitted script", () => {
  const STORED = fixture("strand-fanout-two-phases-join.ts");

  it("keeps the predecessor's script byte for byte and changes only the settings", async () => {
    const name = "amend-keep-script";
    const { port, amends, getScriptCalls } = stubRunPort({
      snapshot: { parentSessionId: sessionOf(name), status: "completed", runStatus: "completed" },
      defaultConcurrency: 8,
      storedScript: STORED,
    });
    const outcome = await run({
      name,
      port,
      input: { run_id: "dwfrun-prev", max_concurrency: 2 },
    });

    expect(outcome.result.success).toBe(true);
    expect(outcome.permissionRequested).toHaveLength(0);
    expect(getScriptCalls).toEqual(["dwfrun-prev"]);
    expect(amends).toHaveLength(1);
    expect(amends[0]!.scriptText).toBe(STORED);
    expect(amends[0]!.maxConcurrency).toBe(2);
    // The stage table is taken from the backfilled script: the sidebar track still draws the script that will be run.
    expect(amends[0]!.phaseNames).toEqual(["A", "B", "C"]);
    expect(amends[0]!.phaseAlongside).toEqual([[], [0], []]);
    const output = outcome.result.output as CreateWorkflowOutput;
    expect(output.status).toBe("backgrounded");
    expect(output.response).toContain(
      "The script of run dwfrun-prev started unchanged in the background as run dwfrun-amended.",
    );
    expect(output.response).not.toContain("revised script");
    expect(output.response).toContain("At most 2 subagents run at once.");
  });

  it("with nothing but run_id, re-runs the script under the predecessor's settings", async () => {
    const name = "amend-keep-everything";
    const catalog: ModelCatalogPort = {
      listModels: () => [
        { providerId: "openai", modelId: "gpt-5", reasoningLevels: [], current: true },
      ],
    };
    const { port, amends } = stubRunPort({
      snapshot: {
        parentSessionId: sessionOf(name),
        status: "failed",
        runStatus: "errored",
        maxConcurrency: 3,
        subagentModel: "openai/gpt-5",
      },
      defaultConcurrency: 8,
      storedScript: STORED,
    });
    const outcome = await run({
      name,
      port,
      modelCatalogPort: catalog,
      input: { run_id: "dwfrun-prev" },
    });

    expect(outcome.result.success).toBe(true);
    expect(amends).toHaveLength(1);
    expect(amends[0]).toMatchObject({
      scriptText: STORED,
      maxConcurrency: 3,
      subagentModel: { providerId: "openai", modelId: "gpt-5" },
    });
  });

  it("asks for another session's run with the predecessor's script, its graph and the inherited flag", async () => {
    const stored = cleanScript("amend-keep-foreign");
    const { port, amends } = stubRunPort({
      snapshot: { parentSessionId: "sess_someone-else", status: "running", name: "triage" },
      storedScript: stored,
    });
    const outcome = await run({
      name: "amend-keep-foreign",
      port,
      input: { run_id: "dwfrun-prev" },
    });

    expect(outcome.permissionRequested).toHaveLength(1);
    const payload = outcome.permissionRequested[0]!;
    // The confirmation window and hook read the normalized input parameters: the script is the one that will be run, and the flag makes the window say "the script remains unchanged".
    expect(payload.input).toMatchObject({
      run_id: "dwfrun-prev",
      script: stored,
      predecessor: {
        name: "triage",
        status: "running",
        owned_by_this_session: false,
        script_inherited: true,
      },
    });
    expect(payload.display?.kind).toBe("create_workflow");
    expect(
      (payload.display as { causalityGraph?: { steps: unknown[] } }).causalityGraph?.steps,
    ).toHaveLength(1);
    expect(amends).toHaveLength(1);
    expect(amends[0]!.scriptText).toBe(stored);
  });

  it("a passed script never reads the stored one and carries no inherited flag", async () => {
    const script = cleanScript("amend-pass-script");
    const { port, amends, getScriptCalls } = stubRunPort({
      snapshot: { parentSessionId: "sess_someone-else", status: "completed" },
      storedScript: "return 'stale';",
    });
    const outcome = await run({ name: "amend-pass-script", port, script });

    expect(getScriptCalls).toHaveLength(0);
    const predecessor = (outcome.permissionRequested[0]!.input as Record<string, unknown>)
      .predecessor as Record<string, unknown>;
    expect(predecessor).not.toHaveProperty("script_inherited");
    expect(amends[0]!.scriptText).toBe(script);
    expect((outcome.result.output as CreateWorkflowOutput).response).toContain(
      "The revised script started in the background as run dwfrun-amended.",
    );
  });

  it("an unknown run is refused as run_not_found before the script is read", async () => {
    const { port, amends, getScriptCalls } = stubRunPort({ storedScript: STORED });
    const outcome = await run({
      name: "amend-keep-unknown",
      port,
      input: { run_id: "dwfrun-prev" },
    });

    expect(outcome.result.success).toBe(false);
    expect(String(outcome.result.error?.message ?? "").startsWith("run_not_found:")).toBe(true);
    expect(getScriptCalls).toHaveLength(0);
    expect(amends).toHaveLength(0);
  });

  it.each([
    [
      "a predecessor whose record has no script",
      "no-record",
      { storedScript: null },
      "has no stored script",
    ],
    ["a host whose port cannot read scripts", "no-method", {}, "cannot read"],
  ] as const)(
    "%s is refused before any window, pointing at the whole script",
    async (_label, key, options, detail) => {
      const name = `amend-keep-unavailable-${key}`;
      const { port, amends } = stubRunPort({
        snapshot: { parentSessionId: sessionOf(name), status: "completed", runStatus: "completed" },
        ...options,
      });
      const outcome = await run({
        name,
        port,
        input: { run_id: "dwfrun-prev", max_concurrency: 2 },
      });

      expect(outcome.result.success).toBe(false);
      expect(outcome.permissionRequested).toHaveLength(0);
      expect(amends).toHaveLength(0);
      const message = String(outcome.result.error?.message ?? "");
      expect(message.startsWith("workflow_amend_script_unavailable:")).toBe(true);
      expect(message).toContain("dwfrun-prev");
      expect(message).toContain(detail);
      expect(message).toContain("pass the whole script");
      expect(message).toContain("Nothing was stopped or created.");
    },
  );

  it("a session without a run port is refused the same way: there is nothing to typecheck", async () => {
    const outcome = await run({ name: "amend-keep-no-port", input: { run_id: "dwfrun-prev" } });

    expect(outcome.result.success).toBe(false);
    expect(outcome.permissionRequested).toHaveLength(0);
    const message = String(outcome.result.error?.message ?? "");
    expect(message.startsWith("workflow_amend_script_unavailable:")).toBe(true);
    expect(message).toContain("pass the whole script");
  });

  /**
   * The inherited script cannot be compiled (the facade has changed after the predecessor): the model does not write these lines this time, and the diagnosis will be read as
   * I passed the wrong parameters - the same reason as "the inherited model is no longer available".
   */
  it("an inherited script that no longer compiles says it was inherited, and touches nothing", async () => {
    const name = "amend-keep-broken";
    const { port, amends } = stubRunPort({
      snapshot: { parentSessionId: sessionOf(name), status: "running" },
      storedScript: BROKEN_SCRIPT,
    });
    const outcome = await run({ name, port, input: { run_id: "dwfrun-prev", max_concurrency: 2 } });

    expect(outcome.permissionRequested).toHaveLength(0);
    expect(amends).toHaveLength(0);
    const output = outcome.result.output as CreateWorkflowOutput;
    expect(output.ok).toBe(false);
    expect(output.diagnostics.length).toBeGreaterThan(0);
    const [lead] = output.response.split("\n");
    expect(lead).toContain("run dwfrun-prev's script");
    expect(lead).toContain("inherited because you omitted both `script` and `path`");
    expect(output.response).toMatch(/L\d+:C\d+ /u);
    // Inherited scripts are launched into drafts like any script that does not come from a file (docs/dynamic-workflow/launch.md "Script files").
    // So the next step is to change that file instead of copying the entire script inline again.
    expect(output.response).toContain("Edit that file in place and resubmit with `path:");
    expect(output.response).toContain("Run dwfrun-prev was not touched");
  });
});

// Only changing concurrency, run is still alive = adjusting concurrency in place, not a revision (docs/dynamic-workflow/launch.md "Changing only
// the parallelism of a live run"): the same run id, no successor, no supersede, no script reading, no compilation,
// Not a single window pops up. The route is determined by resolveInput, and the handler adjusts `port.retuneConcurrency`.
describe("AmendWorkflow — just change the concurrency and it will take effect locally", () => {
  const STORED = fixture("strand-fanout-two-phases-join.ts");

  /** A precursor that is still running, belongs to this session, and has retuneConcurrency port. */
  function liveRetunablePort(
    name: string,
    options: {
      defaultConcurrency?: number;
      inherited?: number;
      owner?: string;
      retune?: StubPortOptions["retune"];
      runStatus?: DynamicWorkflowRunSnapshot["runStatus"];
      storedScript?: string | null;
    } = {},
  ): ReturnType<typeof stubRunPort> {
    return stubRunPort({
      snapshot: {
        parentSessionId: options.owner ?? sessionOf(name),
        status: "running",
        ...(options.runStatus === undefined ? {} : { runStatus: options.runStatus }),
        ...(options.inherited === undefined ? {} : { maxConcurrency: options.inherited }),
      },
      defaultConcurrency: options.defaultConcurrency ?? 8,
      retune: options.retune ?? { ok: true, maxConcurrency: 2, previous: 8, defaultConcurrency: 8 },
      ...(options.storedScript === undefined ? {} : { storedScript: options.storedScript }),
    });
  }

  it("retunes in place: one run named, no successor, no compile, no script read, no window", async () => {
    const name = "retune-ok";
    const { port, amends, retunes, getScriptCalls } = liveRetunablePort(name, {
      retune: { ok: true, maxConcurrency: 2, previous: 8, defaultConcurrency: 8 },
    });
    const outcome = await run({ name, port, input: { run_id: "dwfrun-prev", max_concurrency: 2 } });

    expect(outcome.result.success).toBe(true);
    expect(outcome.permissionRequested).toHaveLength(0);
    expect(outcome.brokerRequests).toHaveLength(0);
    // This path does not read scripts, does not compile, and cannot be followed.
    expect(getScriptCalls).toHaveLength(0);
    expect(amends).toHaveLength(0);
    expect(retunes).toEqual([{ runId: "dwfrun-prev", maxConcurrency: 2 }]);

    const output = outcome.result.output as CreateWorkflowOutput;
    expect(output.ok).toBe(true);
    expect(output.diagnostics).toEqual([]);
    expect(output.status).toBeUndefined();
    expect(output.backgroundTaskId).toBeUndefined();
    expect(output.causalityGraph).toBeUndefined();
    // "In-place" is an explicit block, the consumer does not guess according to the shape; the tool card does not draw "compiled" according to it.
    expect(output.retuned).toEqual({
      runId: "dwfrun-prev",
      maxConcurrency: 2,
      previous: 8,
      defaultConcurrency: 8,
    });
    // There is no display payload: not a single line of script in this path is compiled, and the `ok` of `create_workflow` reads "compiled" on the card.
    expect(outcome.result.display).toBeUndefined();
    expect(output.response).toContain("Applied to the running run dwfrun-prev");
    expect(output.response).toContain("at most 2 subagents run at once");
    expect(output.response).toContain("no new run was started");
    // Only name one run: the model will use this to determine which path this call took.
    expect(output.response).not.toContain("superseded");
  });

  it("null travels to the port as null and the applied default is named as the default", async () => {
    const name = "retune-null";
    const { port, retunes } = liveRetunablePort(name, {
      inherited: 2,
      retune: { ok: true, maxConcurrency: 8, previous: 2, defaultConcurrency: 8 },
    });
    const outcome = await run({
      name,
      port,
      input: { run_id: "dwfrun-prev", max_concurrency: null },
    });

    // The port receives `null` itself in the three-state: only the port knows the default concurrency number, and the tool does not guess it a second time.
    expect(retunes).toEqual([{ runId: "dwfrun-prev", maxConcurrency: null }]);
    const response = (outcome.result.output as CreateWorkflowOutput).response;
    expect(response).toContain("Applied to the running run dwfrun-prev");
    expect(response).toContain("at most 8 subagents run at once (the default)");
  });

  it("a number above the default reaches the port as is and is applied as is", async () => {
    const name = "retune-raised";
    const { port, retunes } = liveRetunablePort(name, {
      defaultConcurrency: 16,
      inherited: 2,
      retune: { ok: true, maxConcurrency: 32, previous: 2, defaultConcurrency: 16 },
    });
    const outcome = await run({
      name,
      port,
      input: { run_id: "dwfrun-prev", max_concurrency: 32 },
    });

    // The default concurrency is not the upper limit: the tool is not clamped, the port is not clamped, and the model reads the 32 it wants.
    expect(retunes[0]?.maxConcurrency).toBe(32);
    const response = (outcome.result.output as CreateWorkflowOutput).response;
    expect(response).toContain("at most 32 subagents run at once");
    expect(response).not.toContain("(the default)");
  });

  it("the same bound is refused `unchanged` before any hook, naming the bound in force", async () => {
    const name = "retune-unchanged";
    const { port, retunes, amends, getScriptCalls } = liveRetunablePort(name, { inherited: 2 });
    const outcome = await run({ name, port, input: { run_id: "dwfrun-prev", max_concurrency: 2 } });

    expect(outcome.result.success).toBe(false);
    expect(outcome.permissionRequested).toHaveLength(0);
    // Before hooks and confirmation windows: the port has not been touched even once.
    expect(retunes).toHaveLength(0);
    expect(amends).toHaveLength(0);
    expect(getScriptCalls).toHaveLength(0);
    const message = String(outcome.result.error?.message ?? "");
    expect(message.startsWith("workflow_retune_unchanged:")).toBe(true);
    expect(message).toContain("dwfrun-prev");
    expect(message).toContain("2");
    expect(message).toMatch(/nothing was stopped/iu);
  });

  it("null against a run already at the default is `unchanged` too", async () => {
    const name = "retune-unchanged-default";
    const { port, retunes } = liveRetunablePort(name);
    const outcome = await run({
      name,
      port,
      input: { run_id: "dwfrun-prev", max_concurrency: null },
    });

    expect(outcome.result.success).toBe(false);
    expect(retunes).toHaveLength(0);
    const message = String(outcome.result.error?.message ?? "");
    expect(message.startsWith("workflow_retune_unchanged:")).toBe(true);
    expect(message).toContain(
      "already runs at the default parallelism (at most 8 subagents at once)",
    );
  });

  it("the port's own `unchanged` (the value moved under us) is the same refusal", async () => {
    const name = "retune-unchanged-race";
    const { port, amends } = liveRetunablePort(name, {
      inherited: 4,
      retune: { ok: false, reason: "unchanged", current: 2 },
    });
    const outcome = await run({ name, port, input: { run_id: "dwfrun-prev", max_concurrency: 2 } });

    expect(outcome.result.success).toBe(false);
    expect(amends).toHaveLength(0);
    const message = String(outcome.result.error?.message ?? "");
    expect(message.startsWith("workflow_retune_unchanged:")).toBe(true);
    expect(message).toContain("2");
  });

  it.each([
    ["a revised script", { script: cleanScript("retune-with-script") }],
    ["a script file", { path: "nope.ts" }],
    ["a subagent model", { subagent_model: null }],
    ["a name", { name: "second pass" }],
  ] as const)("%s sends the call down the amendment path", async (_label, extra) => {
    const name = `retune-not-only-${Object.keys(extra)[0]}`;
    const { port, retunes, amends } = liveRetunablePort(name, { storedScript: STORED });
    const outcome = await run({
      name,
      port,
      input: { run_id: "dwfrun-prev", max_concurrency: 2, ...extra },
    });

    expect(retunes).toHaveLength(0);
    if ("path" in extra) {
      // The file that cannot be read is the failure of the revision itself - proving that this call did indeed remove the revision.
      expect(outcome.result.success).toBe(false);
      expect(String(outcome.result.error?.message ?? "")).toContain(
        "workflow_script_file_unreadable:",
      );
      return;
    }
    expect(amends).toHaveLength(1);
    expect((outcome.result.output as CreateWorkflowOutput).status).toBe("backgrounded");
  });

  it("a run that already settled takes the amendment, unchanged", async () => {
    const name = "retune-settled";
    const { port, retunes, amends, getScriptCalls } = liveRetunablePort(name, {
      runStatus: "errored",
      storedScript: STORED,
    });
    const outcome = await run({ name, port, input: { run_id: "dwfrun-prev", max_concurrency: 2 } });

    expect(retunes).toHaveLength(0);
    expect(getScriptCalls).toEqual(["dwfrun-prev"]);
    expect(amends).toHaveLength(1);
    expect(amends[0]?.maxConcurrency).toBe(2);
    expect((outcome.result.output as CreateWorkflowOutput).status).toBe("backgrounded");
  });

  it("a port with no retuneConcurrency keeps today's amendment, window and all", async () => {
    const { port, amends, getScriptCalls } = stubRunPort({
      snapshot: { parentSessionId: "sess_someone-else", status: "running", name: "triage" },
      defaultConcurrency: 8,
      storedScript: STORED,
    });
    const outcome = await run({
      name: "retune-old-host",
      port,
      input: { run_id: "dwfrun-prev", max_concurrency: 2 },
    });

    expect(getScriptCalls).toEqual(["dwfrun-prev"]);
    expect(outcome.permissionRequested).toHaveLength(1);
    expect(amends).toHaveLength(1);
    expect((outcome.result.output as CreateWorkflowOutput).status).toBe("backgrounded");
  });

  // "There is no window" is true for any situation: the window is to put the script in front of people, and the script does not run along this road.
  /**
   * Rejections must be the same as those already present in this tool (run_not_found / missing_boundaries / script_unchanged)
   * Export**: `success: false` + coded `error`, no output. This path does not carry a display load, reading side (tool card)
   * Therefore, one can only rely on "whether it is an error" to distinguish between "successful adjustment" and "rejected" - the input parameters of the two endings are exactly the same.
   */
  /**
   * Reply text is the **only** fact that passes v4 (this path has no display payload, the protocol's toolOutput only takes text),
   * The tool card uses it as a whole line of drawing. So both upper bounds are nailed verbatim: changing the word equals changing the UI.
   */
  it.each([
    [
      "a bound below the default",
      { ok: true, maxConcurrency: 2, previous: 8, defaultConcurrency: 8 } as const,
      "Applied to the running run dwfrun-prev; at most 2 subagents run at once. Run dwfrun-prev keeps running under it: nothing was stopped and no new run was started.",
    ],
    [
      "a bound of one",
      { ok: true, maxConcurrency: 1, previous: 8, defaultConcurrency: 8 } as const,
      "Applied to the running run dwfrun-prev; at most 1 subagent runs at once. Run dwfrun-prev keeps running under it: nothing was stopped and no new run was started.",
    ],
    [
      "the default",
      { ok: true, maxConcurrency: 8, previous: 2, defaultConcurrency: 8 } as const,
      "Applied to the running run dwfrun-prev; at most 8 subagents run at once (the default). Run dwfrun-prev keeps running under it: nothing was stopped and no new run was started.",
    ],
    [
      "a bound above the default",
      { ok: true, maxConcurrency: 40, previous: 8, defaultConcurrency: 8 } as const,
      "Applied to the running run dwfrun-prev; at most 40 subagents run at once. Run dwfrun-prev keeps running under it: nothing was stopped and no new run was started.",
    ],
  ] as const)("reads back verbatim for %s", async (label, retune, expected) => {
    const name = `retune-text-${label.replace(/\s+/gu, "-")}`;
    const { port } = liveRetunablePort(name, { inherited: 4, retune });
    const outcome = await run({ name, port, input: { run_id: "dwfrun-prev", max_concurrency: 2 } });

    expect((outcome.result.output as CreateWorkflowOutput).response).toBe(expected);
  });

  it("a refusal comes back as a tool error with no output, like every other one", async () => {
    const name = "retune-refusal-shape";
    const { port } = liveRetunablePort(name, { inherited: 2 });
    const outcome = await run({ name, port, input: { run_id: "dwfrun-prev", max_concurrency: 2 } });

    expect(outcome.result.success).toBe(false);
    expect(outcome.result.output).toBeNull();
    expect(outcome.result.error?.type).toBe(CoreErrorType.ToolExecutionFailed);
    // The code is a stable discrimination key (house rule: do not use error text for process judgment), which is taken from the code table rather than scattered literals.
    expect(outcome.result.error?.code).toBe(String(AMEND_WORKFLOW_ERROR_CODE.RETUNE_UNCHANGED));
    expect(
      String(outcome.result.error?.message ?? "").startsWith("workflow_retune_unchanged:"),
    ).toBe(true);
  });

  it("another session's live run is retuned with no window either", async () => {
    const { port, retunes } = liveRetunablePort("retune-foreign-live", {
      owner: "sess_someone-else",
    });
    const outcome = await run({
      name: "retune-foreign-live",
      port,
      input: { run_id: "dwfrun-prev", max_concurrency: 2 },
    });

    expect(outcome.permissionRequested).toHaveLength(0);
    expect(outcome.brokerRequests).toHaveLength(0);
    expect(retunes).toHaveLength(1);
    expect(outcome.result.success).toBe(true);
  });
});

// Settlement race (docs/dynamic-workflow/launch.md "When the port says `not_live`"): The same input parameter is entered at this moment
// What is described is a revision, and whether it can be done depends on "whether the window should be opened for that revision."
describe("AmendWorkflow — in-place concurrency encounters not_live", () => {
  const STORED = fixture("strand-fanout-two-phases-join.ts");

  /**
   * What resolveInput sees is still live (the port then responds to not_live); when the handler reads the snapshot again, it is already `settled`
   * The final state described. The fact that the getTask answers are different twice is exactly the race condition that this path wants to cover.
   */
  function racingPort(options: {
    owner: string;
    inherited?: number;
    settled?: Partial<DynamicWorkflowRunSnapshot>;
    storedScript?: string | null;
  }): ReturnType<typeof stubRunPort> {
    const base = stubRunPort({
      snapshot: {
        parentSessionId: options.owner,
        status: "running",
        ...(options.inherited === undefined ? {} : { maxConcurrency: options.inherited }),
      },
      defaultConcurrency: 8,
      retune: { ok: false, reason: "not_live" },
      ...(options.storedScript === undefined ? {} : { storedScript: options.storedScript }),
    });
    let reads = 0;
    const port = base.port as unknown as Record<string, unknown>;
    const first = port.getTask as (runId: string) => Promise<DynamicWorkflowRunSnapshot>;
    port.getTask = async (runId: string) => {
      const snapshot = await first(runId);
      reads += 1;
      // The first time (resolveInput) is still read as running; the second time (handler's loopback) is read as the final state.
      return reads === 1 ? snapshot : ({ ...snapshot, ...options.settled } as typeof snapshot);
    };
    return base;
  }

  it("this session's own run falls through to a real amendment, reading the script at that point", async () => {
    const name = "retune-race-own";
    const { port, retunes, amends, getScriptCalls } = racingPort({
      owner: sessionOf(name),
      settled: { status: "completed", runStatus: "completed" },
      storedScript: STORED,
    });
    const outcome = await run({ name, port, input: { run_id: "dwfrun-prev", max_concurrency: 2 } });

    expect(retunes).toHaveLength(1);
    // The script was read only at this time: retune was not read once on the road.
    expect(getScriptCalls).toEqual(["dwfrun-prev"]);
    expect(outcome.permissionRequested).toHaveLength(0);
    expect(amends).toHaveLength(1);
    expect(amends[0]).toMatchObject({ scriptText: STORED, maxConcurrency: 2 });
    const output = outcome.result.output as CreateWorkflowOutput;
    expect(output.status).toBe("backgrounded");
    expect(output.response).toContain("started unchanged in the background as run dwfrun-amended");
  });

  it("null on the fall-through removes the limit: the port gets no maxConcurrency key", async () => {
    const name = "retune-race-own-null";
    const { port, amends } = racingPort({
      owner: sessionOf(name),
      // The precursor was originally pressed on 2, so `null` (returning to the default) is indeed a change, not `unchanged`.
      inherited: 2,
      settled: { status: "completed", runStatus: "completed" },
      storedScript: STORED,
    });
    await run({ name, port, input: { run_id: "dwfrun-prev", max_concurrency: null } });

    expect(amends).toHaveLength(1);
    expect("maxConcurrency" in amends[0]!).toBe(false);
  });

  it("a missing script on the fall-through is reported as the amendment's own refusal", async () => {
    const name = "retune-race-own-no-script";
    const { port, amends } = racingPort({
      owner: sessionOf(name),
      settled: { status: "completed", runStatus: "completed" },
      storedScript: null,
    });
    const outcome = await run({ name, port, input: { run_id: "dwfrun-prev", max_concurrency: 2 } });

    expect(outcome.result.success).toBe(false);
    expect(amends).toHaveLength(0);
    const message = String(outcome.result.error?.message ?? "");
    expect(message.startsWith("workflow_amend_script_unavailable:")).toBe(true);
    expect(message).toContain("pass the whole script");
  });

  it("a script that no longer compiles on the fall-through comes back as diagnostics", async () => {
    const name = "retune-race-own-broken";
    const { port, amends } = racingPort({
      owner: sessionOf(name),
      settled: { status: "failed", runStatus: "errored" },
      storedScript: BROKEN_SCRIPT,
    });
    const outcome = await run({ name, port, input: { run_id: "dwfrun-prev", max_concurrency: 2 } });

    expect(amends).toHaveLength(0);
    const output = outcome.result.output as CreateWorkflowOutput;
    expect(output.ok).toBe(false);
    expect(output.diagnostics.length).toBeGreaterThan(0);
    expect(output.response).toContain("Run dwfrun-prev was not touched");
  });

  it("another session's settled run is refused `run_settled`, not amended", async () => {
    const { port, amends } = racingPort({
      owner: "sess_someone-else",
      settled: { status: "completed", runStatus: "completed" },
      storedScript: STORED,
    });
    const outcome = await run({
      name: "retune-race-foreign-settled",
      port,
      input: { run_id: "dwfrun-prev", max_concurrency: 2 },
    });

    expect(outcome.result.success).toBe(false);
    expect(outcome.permissionRequested).toHaveLength(0);
    expect(amends).toHaveLength(0);
    // The same exit as the existing rejection: error + output is null (there is no display to see on the reading side, you can only rely on this to determine the outcome).
    expect(outcome.result.output).toBeNull();
    expect(outcome.result.error?.type).toBe(CoreErrorType.ToolExecutionFailed);
    expect(outcome.result.error?.code).toBe(String(AMEND_WORKFLOW_ERROR_CODE.RUN_SETTLED));
    const message = String(outcome.result.error?.message ?? "");
    expect(message.startsWith("workflow_run_settled:")).toBe(true);
    expect(message).toContain("dwfrun-prev");
    expect(message).toMatch(/call .*again/iu);
  });

  it("another session's run this agent never held live is refused `not_retunable`", async () => {
    const { port, amends } = racingPort({
      owner: "sess_someone-else",
      settled: { runStatus: "pending" },
      storedScript: STORED,
    });
    const outcome = await run({
      name: "retune-race-foreign-pending",
      port,
      input: { run_id: "dwfrun-prev", max_concurrency: 2 },
    });

    expect(outcome.result.success).toBe(false);
    expect(amends).toHaveLength(0);
    expect(outcome.result.output).toBeNull();
    expect(outcome.result.error?.type).toBe(CoreErrorType.ToolExecutionFailed);
    expect(outcome.result.error?.code).toBe(String(AMEND_WORKFLOW_ERROR_CODE.NOT_RETUNABLE));
    const message = String(outcome.result.error?.message ?? "");
    expect(message.startsWith("workflow_run_not_retunable:")).toBe(true);
    expect(message).toContain("dwfrun-prev");
  });

  // The run stopped by the user originally had to open the window on the revision path (the owner rule excludes it), so the loopback path cannot be skipped for it.
  it("an own run the user stopped is refused instead of silently amended", async () => {
    const name = "retune-race-own-user-stopped";
    const { port, amends } = racingPort({
      owner: sessionOf(name),
      settled: { status: "cancelled", runStatus: "stopped", stopReason: "user" },
      storedScript: STORED,
    });
    const outcome = await run({ name, port, input: { run_id: "dwfrun-prev", max_concurrency: 2 } });

    expect(outcome.result.success).toBe(false);
    expect(amends).toHaveLength(0);
    expect(String(outcome.result.error?.message ?? "").startsWith("workflow_run_settled:")).toBe(
      true,
    );
  });
});

// docs/dynamic-workflow/launch.md "What the model is told": The three bullets refer to the same rule (omitted)
// Follow the precursor), and the script comes first - if the model thinks that the script is required, it will copy the script of thousands of tokens again just to change a number.
// From 2026-09-21, only routing is described (docs/dynamic-workflow/launch.md "What the model is told"): following the rules
// Three-state fields, the sequence of two sources, and in-place concurrency are all moved into the dynamic-workflows skill §16.4, guaranteed by the skill gate
// Read; their order assertions are in bootstrap/tests/dynamic-workflow-skill.test.ts. Only the routes that must be left are pinned here.
describe("AmendWorkflow — description", () => {
  it("routes: a settings-only revision names neither script field, resume is another tool", () => {
    const description = amendWorkflowToolEntry.metadata.description;
    expect(description).toContain("neither `path` nor `script`");
    // Continue the stopped run without changing anything: that's ResumeWorkflowRun's job, not an empty revision.
    expect(description).toContain("To continue a stopped run unchanged, use ResumeWorkflowRun");
    // Repair it when you're halfway through, and don't wait until it's over without stopping first - the boundary of the door is also written here: skills are required only with scripts.
    expect(description).toContain("Do not TaskStop it first");
    expect(description).toContain("a settings-only call is not");
  });
});

// docs/dynamic-workflow/launch.md "Adjusting the settings in the window": The window is opened only after another session is run.
// The adjustments in the window are the same as those in CreateWorkflow - backfill blocks, enter parameters after approval, and say a word about the results first.
describe("AmendWorkflow — settings adjusted in the confirmation window", () => {
  const CATALOG: ModelCatalogPort = {
    listModels: () => [
      { providerId: "openai", modelId: "gpt-5", reasoningLevels: [], current: true },
    ],
  };

  it("the ask carries the adjustable_settings block next to the predecessor facts", async () => {
    const { port } = stubRunPort({
      snapshot: { parentSessionId: "sess_someone-else", status: "running", maxConcurrency: 2 },
      defaultConcurrency: 8,
    });
    const outcome = await run({ modelCatalogPort: CATALOG, name: "amend-adjustable", port });
    expect(outcome.permissionRequested[0]!.input).toMatchObject({
      max_concurrency: 2,
      adjustable_settings: { subagent_model: true, concurrency_ceiling: 8 },
    });
  });

  it("applies the adjustments to the amendment and names them in the result", async () => {
    const { port, amends } = stubRunPort({
      snapshot: { parentSessionId: "sess_someone-else", status: "running", maxConcurrency: 2 },
      defaultConcurrency: 8,
    });
    const outcome = await run({
      broker: {
        async requestPermission() {
          return {
            decision: "allow",
            inputAdjustments: { subagent_model: "gpt-5", max_concurrency: null },
          };
        },
      },
      modelCatalogPort: CATALOG,
      name: "amend-adjusted",
      port,
    });
    expect(amends).toHaveLength(1);
    expect(amends[0]!.subagentModel).toEqual({ providerId: "openai", modelId: "gpt-5" });
    expect("maxConcurrency" in amends[0]!).toBe(false);
    const response = (outcome.result.output as CreateWorkflowOutput).response;
    expect(response).toContain(
      "Before approving, the user adjusted the settings in the confirmation window: subagents run on openai/gpt-5 (the main agent stays on the session model); the limit on subagents at once is back to the default.",
    );
    expect(response).not.toContain("At most 2");
  });

  it("an own run amends without a window, so it carries the block but never an adjustment", async () => {
    const name = "amend-adjustable-owned";
    const { port, amends } = stubRunPort({
      snapshot: { parentSessionId: sessionOf(name), status: "completed", runStatus: "completed" },
      defaultConcurrency: 8,
    });
    const outcome = await run({ name, port });
    expect(outcome.permissionRequested).toHaveLength(0);
    expect(amends).toHaveLength(1);
    expect((outcome.result.output as CreateWorkflowOutput).response).not.toContain(
      "Before approving",
    );
  });
});
