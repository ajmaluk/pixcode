import { describe, expect, it } from "vitest";
import {
  GET_WORKFLOW_RUN_TOOL_NAME,
  GetWorkflowRunOutputSchema,
  type DynamicWorkflowRunDetail,
  type DynamicWorkflowRunPort,
  type GetWorkflowRunOutput,
} from "@pixcode/contracts";
import { PermissionService } from "../src/permission/service.js";
import { resolveRuntimePermissionCapability } from "../src/tool/executor/permission-capability.js";
import { getWorkflowRunToolEntry } from "../src/tool/handlers/get-workflow-run.js";
import { buildWorkflowRunSummary } from "../src/tool/handlers/get-workflow-run-summary.js";
import { registerBuiltInTools } from "../src/tool/handlers/index.js";
import { createToolRegistry } from "../src/tool/registry.js";
import { expectV2CommonContract } from "./tool-contract-assertions.js";
import type { ToolExecutionContext, ToolHandlerFailure } from "../src/tool/types.js";

/** Snapshot time: 40 seconds after updatedAt of run, 5m 40s after createdAt. All ages count against it. */
const NOW = Date.UTC(2026, 7, 21, 9, 5, 40);

const RUNNING_DETAIL: DynamicWorkflowRunDetail = {
  runId: "dwfrun-running",
  label: "nightly triage",
  labelSource: "name",
  status: "running",
  ownedByThisSession: true,
  createdAt: Date.UTC(2026, 7, 21, 9, 0, 0),
  updatedAt: Date.UTC(2026, 7, 21, 9, 5, 0),
  usage: {
    spentTokens: 1_204,
    nodesObserved: 3,
    nodesRunning: 1,
    nodesCompleted: 2,
    nodesFailed: 0,
  },
  actors: [
    { siteId: "agent#1", ordinal: 1, name: "judge" },
    { siteId: "agent#2", ordinal: 1 },
  ],
  logTail: [
    { sequence: 11, message: "collected the failing specs", at: Date.UTC(2026, 7, 21, 9, 0, 50) },
    { sequence: 14, message: "asked the judge", at: Date.UTC(2026, 7, 21, 9, 4, 40) },
  ],
  subagents: [
    {
      siteId: "agent#1",
      ordinal: 1,
      name: "judge",
      state: "executing",
      phaseName: "judge",
      currentAsk: {
        siteId: "ask#4",
        ordinal: 1,
        actorSeq: 2,
        instructionsHead: "Judge specs 1-7 for flakiness; report real failures with evidence",
        startedAt: Date.UTC(2026, 7, 21, 9, 4, 28),
        turn: 4,
        toolCalls: 7,
        lastTool: {
          name: "Read",
          target: "packages/net/retry.spec.ts",
          at: Date.UTC(2026, 7, 21, 9, 5, 32),
        },
      },
      stepsSettled: 1,
      stepsFailed: 0,
      tokens: 5_100,
      lastProgressAt: Date.UTC(2026, 7, 21, 9, 5, 32),
    },
    {
      siteId: "agent#2",
      ordinal: 1,
      // The live run port never sends `done` (that is the final state word): the resting subagent is `idle`.
      state: "idle",
      phaseName: "collect",
      stepsSettled: 1,
      stepsFailed: 0,
      tokens: 2_130,
    },
  ],
  health: {
    lastProgressAt: Date.UTC(2026, 7, 21, 9, 5, 0),
    consecutiveFailures: 0,
    cachedSteps: 0,
    pendingQuestionsKnown: true,
  },
};

/**
 * The input to the model surface is the tool output, not the port details: `summary` and `generatedAt` are cast by the handler,
 * Formatters are just pure functions of them. Pin a fixed `generatedAt`, the entire text (including each "how long ago")
 * So it can be asserted verbatim.
 */
const RUNNING_OUTPUT: GetWorkflowRunOutput = {
  ...(RUNNING_DETAIL as unknown as Omit<GetWorkflowRunOutput, "summary" | "generatedAt">),
  generatedAt: NOW,
  summary:
    "Running for 5m 40s. 2 of 3 dispatched steps settled, 1 running (1 executing). Last progress 40s ago.",
};

/** Only implement the stub port of `getRunDetail`; if other members are touched, it means the wiring is deviated. */
function stubDetailPort(
  details: Readonly<Record<string, DynamicWorkflowRunDetail>>,
): DynamicWorkflowRunPort {
  const unreachable = (name: string) => () => {
    throw new Error(`stubDetailPort.${name} must not be touched by the GetWorkflowRun handler`);
  };
  return {
    submit: unreachable("submit"),
    getTask: unreachable("getTask"),
    waitForTask: unreachable("waitForTask"),
    cancel: unreachable("cancel"),
    listEvents: unreachable("listEvents"),
    listRuns: unreachable("listRuns"),
    async getRunDetail(runId: string) {
      return details[runId];
    },
  } as unknown as DynamicWorkflowRunPort;
}

function contextWith(port?: DynamicWorkflowRunPort): ToolExecutionContext {
  return {
    abortSignal: new AbortController().signal,
    sessionId: "sess_get_run" as never,
    toolCallId: "toolu_get_run",
    traceId: "trace_get_run" as never,
    workingDirectory: "/workspace/project",
    workspaceRoot: "/workspace/project",
    ...(port === undefined ? {} : { dynamicWorkflowRunPort: port }),
  } as ToolExecutionContext;
}

async function call(
  runId: string,
  port?: DynamicWorkflowRunPort,
): Promise<Record<string, unknown>> {
  return (await getWorkflowRunToolEntry.handler({ run_id: runId }, contextWith(port))) as Record<
    string,
    unknown
  >;
}

function asFailure(output: unknown): ToolHandlerFailure {
  const failure = output as ToolHandlerFailure;
  expect(failure.result).toBe(false);
  return failure;
}

/**
 * Output = Port details are moved field by field, plus two things created by the handler itself: the summary, and the time of this snapshot.
 * The clock is true for `Date.now()`, so only the shape is nailed here and not the value - the certainty of the value is nailed by a single test of the formatter and digest.
 */
function expectMirrorsDetail(
  output: Record<string, unknown>,
  detail: DynamicWorkflowRunDetail,
): void {
  expect(GetWorkflowRunOutputSchema.parse(output)).toEqual({
    ...detail,
    summary: expect.any(String),
    generatedAt: expect.any(Number),
  });
}

describe("GetWorkflowRun handler — capability and identity", () => {
  it("returns the same business failure for an absent port and an absent method", async () => {
    const portWithoutMethod = {
      async submit() {
        throw new Error("unreachable");
      },
    } as unknown as DynamicWorkflowRunPort;

    const withoutPort = asFailure(await call("dwfrun-x"));
    const withoutMethod = asFailure(await call("dwfrun-x", portWithoutMethod));

    expect(withoutPort.message).toContain("workflow_introspection_unavailable");
    expect(withoutMethod).toEqual(withoutPort);
  });

  // The unknown runId is a **structured failure** rather than an empty object: the latter will make the model think that the run exists but has no content.
  it("fails with run_not_found for an unknown run id", async () => {
    const failure = asFailure(await call("dwfrun-nope", stubDetailPort({})));

    expect(failure.message).toContain("run_not_found");
    expect(failure.message).toContain("dwfrun-nope");
    // Abilities absent and run unknown must be distinguishable.
    expect(failure.errorCode).not.toBe(asFailure(await call("dwfrun-nope")).errorCode);
  });
});

describe("GetWorkflowRun handler — running snapshot", () => {
  it("gives progress, actors and the log tail, with neither result nor error", async () => {
    const output = await call(
      "dwfrun-running",
      stubDetailPort({ "dwfrun-running": RUNNING_DETAIL }),
    );

    expectMirrorsDetail(output, RUNNING_DETAIL);
    expect("result" in output).toBe(false);
    expect("error" in output).toBe(false);
  });

  // The concurrency upper bound on each run (docs/dynamic-workflow/concurrency.md "Two bounds on a run"). Port only if not equal to
  // By default, this field is given during concurrency, so "absent if there is none" is structurally established on the reading surface, and is not judged again here.
  it("carries the run's own concurrency bound when it has one", async () => {
    const detail: DynamicWorkflowRunDetail = { ...RUNNING_DETAIL, maxConcurrency: 3 };
    const output = await call("dwfrun-running", stubDetailPort({ "dwfrun-running": detail }));

    expectMirrorsDetail(output, detail);
  });

  it("omits the bound entirely for a run at the machine default", async () => {
    const output = await call(
      "dwfrun-running",
      stubDetailPort({ "dwfrun-running": RUNNING_DETAIL }),
    );

    expect("maxConcurrency" in output).toBe(false);
  });

  // Per-run subagent model (docs/dynamic-workflow/launch.md). The same rule as the concurrency upper bound "nothing means absence":
  // There is nothing to say about run that inherits the session model.
  it("carries the run's own subagent model when it chose one", async () => {
    const detail: DynamicWorkflowRunDetail = {
      ...RUNNING_DETAIL,
      subagentModel: "account-provider/GLM-4.6$high",
    };
    const output = await call("dwfrun-running", stubDetailPort({ "dwfrun-running": detail }));

    expectMirrorsDetail(output, detail);
  });

  it("omits the model entirely for a run on the session model", async () => {
    const output = await call(
      "dwfrun-running",
      stubDetailPort({ "dwfrun-running": RUNNING_DETAIL }),
    );

    expect("subagentModel" in output).toBe(false);
  });

  // The script file for this run (docs/dynamic-workflow/launch.md "Script files"). port gives absolute path (run
  // part of the identity), the model side is written relative to the workspace - the model next edits this file, and that is where it is elsewhere
  // The path used when reading and writing files.
  it("rewrites the run's script file as a workspace-relative path", async () => {
    const detail: DynamicWorkflowRunDetail = {
      ...RUNNING_DETAIL,
      scriptPath: "/workspace/project/.pixcode/workflow-drafts/audit.dwf.ts",
    };
    const output = await call("dwfrun-running", stubDetailPort({ "dwfrun-running": detail }));

    expect(output.scriptPath).toBe(".pixcode/workflow-drafts/audit.dwf.ts");
  });

  it("keeps a script file outside the working directory absolute", async () => {
    const detail: DynamicWorkflowRunDetail = {
      ...RUNNING_DETAIL,
      scriptPath: "/elsewhere/shared/audit.dwf.ts",
    };
    const output = await call("dwfrun-running", stubDetailPort({ "dwfrun-running": detail }));

    expect(output.scriptPath).toBe("/elsewhere/shared/audit.dwf.ts");
    expectMirrorsDetail(output, detail);
  });

  it("omits the script file entirely for a run that recorded none", async () => {
    const output = await call(
      "dwfrun-running",
      stubDetailPort({ "dwfrun-running": RUNNING_DETAIL }),
    );

    expect("scriptPath" in output).toBe(false);
  });

  it("carries the possiblyInterrupted annotation", async () => {
    const detail: DynamicWorkflowRunDetail = {
      ...RUNNING_DETAIL,
      ownedByThisSession: false,
      possiblyInterrupted: true,
    };
    const output = await call("dwfrun-running", stubDetailPort({ "dwfrun-running": detail }));

    expectMirrorsDetail(output, detail);
  });
});

describe("GetWorkflowRun handler — the situation cross-section", () => {
  it("carries the phase table, the roster and health across the boundary unchanged", async () => {
    const detail: DynamicWorkflowRunDetail = {
      ...RUNNING_DETAIL,
      phases: [
        {
          name: "collect",
          state: "done",
          rounds: 1,
          nodesSettled: 2,
          nodesRunning: 0,
          enteredAt: 1,
          exitedAt: 2,
        },
        {
          name: "judge",
          state: "current",
          rounds: 1,
          nodesSettled: 1,
          nodesRunning: 1,
          enteredAt: 2,
        },
      ],
    };
    const output = await call("dwfrun-running", stubDetailPort({ "dwfrun-running": detail }));

    expectMirrorsDetail(output, detail);
  });

  // A run without an actor is an empty array, not an absence: there is always an answer to "how many subagents", and 0 is that answer.
  it("keeps an empty roster as an empty array and an absent phase table absent", async () => {
    const detail: DynamicWorkflowRunDetail = { ...RUNNING_DETAIL, subagents: [] };
    const output = await call("dwfrun-running", stubDetailPort({ "dwfrun-running": detail }));

    expect(output.subagents).toEqual([]);
    expect("phases" in output).toBe(false);
  });

  it("clamps the roster at 64 rows and says it clamped", async () => {
    const one = RUNNING_DETAIL.subagents[1]!;
    const many = Array.from({ length: 70 }, (_, index) => ({ ...one, ordinal: index + 1 }));
    const output = await call(
      "dwfrun-many",
      stubDetailPort({ "dwfrun-many": { ...RUNNING_DETAIL, subagents: many } }),
    );

    expect(output.subagents).toHaveLength(64);
    expect(output.subagentsTruncated).toBe(true);
    expect(GetWorkflowRunOutputSchema.safeParse(output).success).toBe(true);

    const exact = await call(
      "dwfrun-exact",
      stubDetailPort({ "dwfrun-exact": { ...RUNNING_DETAIL, subagents: many.slice(0, 64) } }),
    );
    expect("subagentsTruncated" in exact).toBe(false);
  });

  // It is normal for the final run state to have no remaining lines; `leftover_running=0` reads like an event that happened.
  it("drops a zero leftover count instead of reporting it", async () => {
    const detail: DynamicWorkflowRunDetail = {
      ...RUNNING_DETAIL,
      status: "stopped",
      stopReason: "interrupted",
      health: { ...RUNNING_DETAIL.health, leftoverRunning: 0 },
    };
    const output = await call("dwfrun-left", stubDetailPort({ "dwfrun-left": detail }));

    expect((output.health as Record<string, unknown>).leftoverRunning).toBeUndefined();
    expect(GetWorkflowRunOutputSchema.safeParse(output).success).toBe(true);
  });

  // The absence of turn / toolCalls is read as "don't know": the old journal does not have node-progress, and the handler must not add 0.
  it("never fabricates progress readings a journal does not have", async () => {
    const detail: DynamicWorkflowRunDetail = {
      ...RUNNING_DETAIL,
      subagents: [
        {
          siteId: "agent#1",
          ordinal: 1,
          state: "executing",
          currentAsk: { siteId: "ask#1", ordinal: 0 },
          stepsSettled: 0,
          stepsFailed: 0,
          tokens: 0,
        },
      ],
    };
    const output = await call("dwfrun-old", stubDetailPort({ "dwfrun-old": detail }));
    const ask = (output.subagents as Record<string, unknown>[])[0]!.currentAsk as Record<
      string,
      unknown
    >;

    for (const key of [
      "turn",
      "toolCalls",
      "lastTool",
      "startedAt",
      "actorSeq",
      "instructionsHead",
    ]) {
      expect(key in ask).toBe(false);
    }
  });

  // Call one ruler at a time: each age of the summary and model surface is calculated for one reading.
  it("stamps the snapshot with one clock and assembles the summary from it", async () => {
    const before = Date.now();
    const output = await call(
      "dwfrun-running",
      stubDetailPort({ "dwfrun-running": RUNNING_DETAIL }),
    );

    expect(output.generatedAt as number).toBeGreaterThanOrEqual(before);
    expect(output.generatedAt as number).toBeLessThanOrEqual(Date.now());
    expect(String(output.summary)).toContain("dispatched steps settled");
    expect(String(output.summary).length).toBeLessThanOrEqual(400);
  });
});

describe("GetWorkflowRun handler — terminal artifact", () => {
  function completedWith(result: unknown): DynamicWorkflowRunDetail {
    return { ...RUNNING_DETAIL, status: "completed", result };
  }

  it("passes a string artifact through verbatim", async () => {
    const output = await call(
      "dwfrun-done",
      stubDetailPort({ "dwfrun-done": completedWith("all specs green") }),
    );

    expect(output.result).toBe("all specs green");
  });

  // Serialization is the only implementation of core (serializeWorkflowArtifact), which is the same text as completion notification and TaskOutput.
  it("pretty-prints a structured artifact exactly like the completion notification", async () => {
    const output = await call(
      "dwfrun-done",
      stubDetailPort({ "dwfrun-done": completedWith({ verdict: "ship", failures: [] }) }),
    );

    expect(output.result).toBe('{\n  "verdict": "ship",\n  "failures": []\n}');
    expect(GetWorkflowRunOutputSchema.safeParse(output).success).toBe(true);
  });

  it("keeps null as a legal artifact and omits the field for undefined", async () => {
    const nullResult = await call(
      "dwfrun-null",
      stubDetailPort({ "dwfrun-null": completedWith(null) }),
    );
    const voidResult = await call(
      "dwfrun-void",
      stubDetailPort({ "dwfrun-void": { ...RUNNING_DETAIL, status: "completed" } }),
    );

    expect(nullResult.result).toBe("null");
    expect("result" in voidResult).toBe(false);
  });
});

// ⚠ Terminology: The "artifact" of the previous describe was the top-level return value of the script (into `result`); this one is
// The output of the script is published to the user via `artifact.*` (enter `artifacts`). Both are juxtaposed in the same output.
// See docs/dynamic-workflow/authoring.md "Artifacts: what the user keeps".
describe("GetWorkflowRun handler — published artifacts", () => {
  const AUDIT = {
    id: "audit",
    kind: "file" as const,
    title: "audit report",
    contentType: "application/pdf",
    sourcePath: "out/audit.pdf",
    version: 2,
    itemCount: 0,
    versions: [
      { version: 1, publishedAt: 1, bytes: 10, uri: "pixcode-artifact://one" },
      { version: 2, publishedAt: 2, bytes: 4_096, uri: "pixcode-artifact://two" },
    ],
  };
  const PERF = {
    id: "perf",
    kind: "chart" as const,
    version: 1,
    itemCount: 12,
    spec: { x: { field: "round" }, y: { field: "ms" } },
    versions: [{ version: 1, publishedAt: 3 }],
  };

  it("hoists the latest version's bytes and drops uri / spec / versions from the model face", async () => {
    const output = await call(
      "dwfrun-art",
      stubDetailPort({
        "dwfrun-art": { ...RUNNING_DETAIL, status: "completed", artifacts: [AUDIT, PERF] },
      }),
    );

    expect(output.artifacts).toEqual([
      {
        id: "audit",
        kind: "file",
        title: "audit report",
        version: 2,
        contentType: "application/pdf",
        // The number of bytes in the latest version, not the first version.
        bytes: 4_096,
        sourcePath: "out/audit.pdf",
        itemCount: 0,
      },
      { id: "perf", kind: "chart", version: 1, itemCount: 12 },
    ]);
    expect(GetWorkflowRunOutputSchema.safeParse(output).success).toBe(true);
  });

  // Any state is attached: a run that is still running may have delivered the first image.
  it("carries artifacts on a running run too, and omits the field when there are none", async () => {
    const running = await call(
      "dwfrun-art-running",
      stubDetailPort({ "dwfrun-art-running": { ...RUNNING_DETAIL, artifacts: [PERF] } }),
    );
    expect(running.status).toBe("running");
    expect(running.artifacts).toHaveLength(1);

    // Part/Port does not issue this key ⇒ The entire field is absent (an empty array reads like "ran but no output").
    const none = await call("dwfrun-running", stubDetailPort({ "dwfrun-running": RUNNING_DETAIL }));
    expect("artifacts" in none).toBe(false);
    const empty = await call(
      "dwfrun-art-empty",
      stubDetailPort({ "dwfrun-art-empty": { ...RUNNING_DETAIL, artifacts: [] } }),
    );
    expect("artifacts" in empty).toBe(false);
  });

  it("bounds the section at 32 (= ARTIFACT_CAPS.maxArtifactsPerRun)", async () => {
    const many = Array.from({ length: 40 }, (_, index) => ({
      id: `a${index + 1}`,
      kind: "markdown" as const,
      version: 1,
      itemCount: 0,
      versions: [{ version: 1, publishedAt: 1, bytes: 8 }],
    }));
    const output = await call(
      "dwfrun-art-many",
      stubDetailPort({ "dwfrun-art-many": { ...RUNNING_OUTPUT, artifacts: many } }),
    );
    expect(output.artifacts).toHaveLength(32);
  });

  it("renders one line per artifact after <result> / <error>, in the notification's format", () => {
    const content = String(
      getWorkflowRunToolEntry.formatModelContent?.({
        ...RUNNING_OUTPUT,
        status: "completed",
        result: "shipped",
        artifacts: [
          {
            id: "audit",
            kind: "file",
            title: "audit report",
            version: 2,
            contentType: "application/pdf",
            bytes: 4_096,
            sourcePath: "out/audit.pdf",
            itemCount: 0,
          },
          { id: "perf", kind: "chart", version: 1, itemCount: 12 },
        ],
      }),
    );

    expect(content).toContain('<artifacts count="2">');
    // Shares a formatter verbatim with the completion notice: the readers in both places are the same model.
    expect(content).toContain("- audit (file, v2, application/pdf, 4096 bytes): audit report");
    expect(content).toContain("- perf (chart, v1, 12 items)");
    // After result: The end of run is read first, and the list of deliverables is the index.
    expect(content.indexOf("<artifacts")).toBeGreaterThan(content.indexOf("<result>"));
  });

  it("keeps the primary flag on the model face and marks its line right after the kind", async () => {
    const REPORT = {
      id: "report",
      kind: "markdown" as const,
      title: "audit report",
      description: "conclusions and remediation suggestions",
      version: 1,
      itemCount: 0,
      primary: true as const,
      versions: [{ version: 1, publishedAt: 4, bytes: 2_048, primary: true as const }],
    };
    const output = await call(
      "dwfrun-art-primary",
      stubDetailPort({
        "dwfrun-art-primary": {
          ...RUNNING_OUTPUT,
          status: "completed",
          // The port already orders the deliverable first; the handler keeps that order.
          artifacts: [REPORT, PERF],
        },
      }),
    );
    expect(output.artifacts).toEqual([
      {
        id: "report",
        kind: "markdown",
        title: "audit report",
        version: 1,
        bytes: 2_048,
        itemCount: 0,
        primary: true,
      },
      { id: "perf", kind: "chart", version: 1, itemCount: 12 },
    ]);
    expect(GetWorkflowRunOutputSchema.safeParse(output).success).toBe(true);

    const content = String(
      getWorkflowRunToolEntry.formatModelContent?.({
        ...RUNNING_OUTPUT,
        status: "completed",
        artifacts: output.artifacts!,
      }),
    );
    expect(content).toContain("- report (markdown, primary, v1, 2048 bytes): audit report");
    expect(content).toContain("- perf (chart, v1, 12 items)");
  });

  it("omits the block when there are no artifacts", () => {
    expect(String(getWorkflowRunToolEntry.formatModelContent?.(RUNNING_OUTPUT))).not.toContain(
      "<artifacts",
    );
  });

  // That sentence in the description copy: The product is already in front of the user. Quote by title rather than retelling the content.
  it("tells the model in the tool description not to paste artifact contents", () => {
    expect(getWorkflowRunToolEntry.metadata.description).toContain(
      "ALREADY shown to them as cards",
    );
    expect(getWorkflowRunToolEntry.metadata.description).toContain(
      "The one marked `primary` is the deliverable",
    );
  });
});

describe("GetWorkflowRun handler — terminal failure", () => {
  it("passes the Interrupted code and the stop reason through so the model can tell a dead process from a bad script", async () => {
    const detail: DynamicWorkflowRunDetail = {
      ...RUNNING_DETAIL,
      status: "stopped",
      stopReason: "interrupted",
      error: {
        code: "Interrupted",
        message: "dynamic workflow run dwfrun-dead was interrupted",
      },
    };
    const output = await call("dwfrun-dead", stubDetailPort({ "dwfrun-dead": detail }));

    expectMirrorsDetail(output, detail);
  });

  it("carries an errored run's failure", async () => {
    const detail: DynamicWorkflowRunDetail = {
      ...RUNNING_DETAIL,
      status: "errored",
      error: { code: "DriverError", message: "the script threw" },
    };
    const output = await call("dwfrun-errored", stubDetailPort({ "dwfrun-errored": detail }));

    expect(output.status).toBe("errored");
    expect("stopReason" in output).toBe(false);
    expect(output.error).toEqual(detail.error);
  });

  // Provider stops (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md): The structured details cross the boundary as is, and the model selects copy based on it.
  it("carries a provider stop's structured details", async () => {
    const detail: DynamicWorkflowRunDetail = {
      ...RUNNING_DETAIL,
      status: "stopped",
      stopReason: "provider",
      error: {
        code: "ProviderStop",
        message: "Subagent turn failed: [1006] token expired",
        providerStop: {
          kind: "auth",
          reason: "auth_failed",
          providerId: "account:pixcode-account-plan",
          providerLabel: "account provider",
          modelId: "GLM-5.3",
          providerCode: "1006",
          subagent: "verify@2",
          phase: "Verify",
          rawMessage: "[1006] token expired",
        },
      },
    };
    const output = await call("dwfrun-stop", stubDetailPort({ "dwfrun-stop": detail }));

    expectMirrorsDetail(output, detail);
  });
});

describe("GetWorkflowRun model content", () => {
  it("renders the common cross-section, usage, actors and log tail as blocks", () => {
    const content = String(getWorkflowRunToolEntry.formatModelContent?.(RUNNING_OUTPUT));

    expect(content).toContain("<run_id>dwfrun-running</run_id>");
    expect(content).toContain('<label source="name">nightly triage</label>');
    expect(content).toContain("<status>running</status>");
    expect(content).toContain("<owned_by_this_session>true</owned_by_this_session>");
    // Always write it twice: the verifiable ISO, plus the amount the reader really wants (relative to the age of generatedAt).
    expect(content).toContain("<updated_at>2026-08-21T09:05:00.000Z (40s ago)</updated_at>");
    expect(content).toContain("<created_at>2026-08-21T09:00:00.000Z (5m 40s ago)</created_at>");
    expect(content).toContain("<usage>spent_tokens=1204");
    expect(content).not.toContain("budget");
    expect(content).toContain("nodes_observed=3");
    expect(content).toContain("nodes_running=1");
    // The roster replaced the original "identity only" list of actors: name first, address and phase later.
    expect(content).toContain("judge  agent#1@1  executing");
    expect(content).toContain("agent#2@1");
    expect(content).toContain("[11]  4m 50s ago  collected the failing specs");
    expect(content).not.toContain("possibly_interrupted");
    expect(content).not.toContain("<result>");
    expect(content).not.toContain("<error");
  });

  // An AmendWorkflow that omits `max_concurrency` will inherit this number, so it must be on the model surface
  // Visible - otherwise the model has no way of knowing what a revision will inherit.
  it("gives the run's concurrency bound its own tag, and only when there is one", () => {
    const limited = String(
      getWorkflowRunToolEntry.formatModelContent?.({ ...RUNNING_OUTPUT, maxConcurrency: 3 }),
    );
    expect(limited).toContain("<max_concurrency>3</max_concurrency>");
    expect(String(getWorkflowRunToolEntry.formatModelContent?.(RUNNING_OUTPUT))).not.toContain(
      "max_concurrency",
    );
  });

  // In the same way: AmendWorkflow that omits `subagent_model` once will continue to use this string.
  it("gives the run's subagent model its own tag, and only when there is one", () => {
    const chosen = String(
      getWorkflowRunToolEntry.formatModelContent?.({
        ...RUNNING_OUTPUT,
        subagentModel: "account-provider/GLM-4.6$high",
      }),
    );
    expect(chosen).toContain("<subagent_model>account-provider/GLM-4.6$high</subagent_model>");
    expect(String(getWorkflowRunToolEntry.formatModelContent?.(RUNNING_OUTPUT))).not.toContain(
      "subagent_model",
    );
  });

  // Models named by the script (docs/dynamic-workflow/launch.md "GetWorkflowRun"): Models with the same name in the revision inherit these bindings.
  it("lists the script's model bindings one per line, next to the subagent model, only when there are any", () => {
    const bound = String(
      getWorkflowRunToolEntry.formatModelContent?.({
        ...RUNNING_OUTPUT,
        subagentModel: "account-provider/GLM-4.6$high",
        modelBindings: {
          "GLM-5.3-Flash": "acme/GLM-5.3-Flash",
          "GLM-5.3$high": "acme/GLM-5.3$high",
        },
      }),
    );
    expect(bound).toContain(
      '<script_models>\n"GLM-5.3-Flash" = acme/GLM-5.3-Flash\n"GLM-5.3$high" = acme/GLM-5.3$high\n</script_models>',
    );
    expect(bound.indexOf("<subagent_model>")).toBeLessThan(bound.indexOf("<script_models>"));
    expect(String(getWorkflowRunToolEntry.formatModelContent?.(RUNNING_OUTPUT))).not.toContain(
      "script_models",
    );
  });

  // The sentence about script files goes into `<amendable>` (docs/dynamic-workflow/launch.md "Script files"): This section
  // What I'm talking about is "how to revise". Without the file, it is equivalent to letting the model repost a script worth 20,000 tokens inline.
  it("names the script file inside <amendable>, in both the short and the full form", () => {
    const sentence =
      ' Its script is at .pixcode/workflow-drafts/audit.dwf.ts: edit that file in place and pass `path: ".pixcode/workflow-drafts/audit.dwf.ts"` to AmendWorkflow instead of a script.';

    // Health is running: There is only one sentence in the whole block, and the sentence about script file still follows.
    const running = String(
      getWorkflowRunToolEntry.formatModelContent?.({
        ...RUNNING_OUTPUT,
        scriptPath: ".pixcode/workflow-drafts/audit.dwf.ts",
      }),
    );
    expect(running).toContain(`cache.${sentence}</amendable>`);

    // Final state (errored is the branch with the highest value): The complete argument is followed by the same sentence.
    const errored = String(
      getWorkflowRunToolEntry.formatModelContent?.({
        ...RUNNING_OUTPUT,
        status: "errored" as const,
        scriptPath: ".pixcode/workflow-drafts/audit.dwf.ts",
      }),
    );
    expect(errored).toContain("Do NOT rewrite from scratch.");
    expect(errored).toContain(`${sentence}</amendable>`);
  });

  it("says nothing about a script file when the run recorded none", () => {
    for (const output of [RUNNING_OUTPUT, { ...RUNNING_OUTPUT, status: "errored" as const }]) {
      const content = String(getWorkflowRunToolEntry.formatModelContent?.(output));
      expect(content).toContain("<amendable>");
      expect(content).not.toContain("Its script is at");
    }
  });

  it("says so in words when a running run has produced no log yet", () => {
    const content = String(
      getWorkflowRunToolEntry.formatModelContent?.({
        ...RUNNING_OUTPUT,
        actors: [],
        logTail: [],
      }),
    );

    expect(content).toMatch(/no log/i);
  });

  it("puts the artifact in its own block and the failure code in an attribute", () => {
    const completed = String(
      getWorkflowRunToolEntry.formatModelContent?.({
        ...RUNNING_OUTPUT,
        status: "completed",
        result: '{\n  "verdict": "ship"\n}',
      }),
    );
    const interrupted = String(
      getWorkflowRunToolEntry.formatModelContent?.({
        ...RUNNING_OUTPUT,
        status: "stopped",
        stopReason: "interrupted",
        error: { code: "Interrupted", message: "the owning process exited" },
      }),
    );

    expect(completed).toContain('<result>\n{\n  "verdict": "ship"\n}\n</result>');
    expect(interrupted).toContain("<stop_reason>interrupted</stop_reason>");
    expect(interrupted).toContain('<error code="Interrupted">the owning process exited</error>');
  });

  // The `<error>` block where the provider stops shares the same function as the final state notification: reason → action → fact line → source line.
  it("renders a provider stop as the curated cause/fix block", () => {
    const content = String(
      getWorkflowRunToolEntry.formatModelContent?.({
        ...RUNNING_OUTPUT,
        status: "stopped",
        stopReason: "provider",
        error: {
          code: "ProviderStop",
          message: "Subagent turn failed: [1006] token expired",
          providerStop: {
            kind: "auth",
            reason: "auth_failed",
            providerId: "account:pixcode-account-plan",
            providerLabel: "account provider",
            modelId: "GLM-5.3",
            providerCode: "1006",
            subagent: "verify@2",
            phase: "Verify",
            rawMessage: "[1006] token expired",
          },
        },
      }),
    );

    expect(content).toContain("<stop_reason>provider</stop_reason>");
    expect(content).toContain('<error code="ProviderStop">');
    expect(content).toContain("Sign-in to account provider (account:pixcode-account-plan) expired");
    expect(content).toContain(`ResumeWorkflowRun with run_id="${RUNNING_OUTPUT.runId}"`);
    expect(content).toContain(
      "provider=account:pixcode-account-plan model=GLM-5.3 subagent=verify@2 phase=Verify code=1006",
    );
    expect(content).toContain("raw: [1006] token expired");
    // Recoverable prompts should first let the model solve the cause, rather than blindly continue running.
    expect(content).toContain("<resumable>");
    expect(content).toMatch(/resolve the cause/i);
  });

  it("reports an invalid result instead of throwing", () => {
    expect(String(getWorkflowRunToolEntry.formatModelContent?.({ runId: 42 }))).toContain(
      "invalid result",
    );
  });

  // <resumable> The predicate of the prompt block has the same semantics as the gate of port.resume: `stopped`, regardless of reason
  // (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md). Pin positive and negative examples to prevent it from being relaxed to errored (ScriptError's
  // run replay will reproduce the failure verbatim and must not instruct the model to recover from it).
  it("adds the <resumable> hint exactly for stopped runs, with the reason-specific caveat", () => {
    const user = String(
      getWorkflowRunToolEntry.formatModelContent?.({
        ...RUNNING_OUTPUT,
        status: "stopped",
        stopReason: "user",
      }),
    );
    const interrupted = String(
      getWorkflowRunToolEntry.formatModelContent?.({
        ...RUNNING_OUTPUT,
        status: "stopped",
        stopReason: "interrupted",
        error: { code: "Interrupted", message: "the owning process exited" },
      }),
    );

    expect(user).toContain("<resumable>");
    expect(user).toContain("ResumeWorkflowRun");
    expect(interrupted).toContain("<resumable>");
    expect(interrupted).toContain("ResumeWorkflowRun");
    // The user prompt block should indicate that it was stopped intentionally and will only be resumed when the user requests it; interrupted does not include this sentence.
    // (cancel-resume post-date 2026-09-09).
    expect(user).toMatch(/stopped on purpose/i);
    expect(user).toMatch(/only when the user asks/i);
    expect(interrupted).not.toMatch(/stopped on purpose/i);
    // "Continue running as is and wait for the user to speak" and "fix it now if it is stopped for repair" are two different things: the prompt block for the model to stop must have both sentences.
    // User only stopped the previous sentence (amend-resume postscript 2026-09-14).
    const model = String(
      getWorkflowRunToolEntry.formatModelContent?.({
        ...RUNNING_OUTPUT,
        status: "stopped",
        stopReason: "model",
      }),
    );
    expect(model).toMatch(/only if that is what the user wants/i);
    expect(model).toMatch(/amend it now/i);
    expect(user).not.toMatch(/amend it now/i);
    expect(getWorkflowRunToolEntry.metadata.description ?? "").toMatch(/only when the user asks/i);
  });

  it("keeps the <resumable> hint off every non-resumable state", () => {
    const nonResumable = [
      // completed: The run has been completed and there is nothing to recover.
      { ...RUNNING_OUTPUT, status: "completed" as const, result: "done" },
      // running / pending: flying or not taking off, recovery is a meaningless action.
      RUNNING_OUTPUT,
      { ...RUNNING_OUTPUT, status: "pending" as const },
      // errored: The script really failed, and replay will reproduce the failure verbatim - the predicate must not be relaxed to it.
      {
        ...RUNNING_OUTPUT,
        status: "errored" as const,
        error: { code: "DriverError", message: "the script itself failed" },
      },
    ];
    for (const detail of nonResumable) {
      expect(String(getWorkflowRunToolEntry.formatModelContent?.(detail))).not.toContain(
        "<resumable>",
      );
    }
  });

  // Revised continuation (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Terminal states"): The available set of amend is **any
  // Final state**, deliberately different from the plain resume set. The two reminders each have their own say, and no one is allowed to contaminate the other.
  it("adds the <amendable> hint for every terminal run, including completed and ScriptError", () => {
    const terminal = [
      { ...RUNNING_OUTPUT, status: "completed" as const, result: "done" },
      { ...RUNNING_OUTPUT, status: "stopped" as const, stopReason: "user" as const },
      {
        ...RUNNING_OUTPUT,
        status: "errored" as const,
        error: { code: "DriverError", message: "the script itself failed" },
      },
      {
        ...RUNNING_OUTPUT,
        status: "stopped" as const,
        stopReason: "interrupted" as const,
        error: { code: "Interrupted", message: "the owning process exited" },
      },
    ];
    for (const detail of terminal) {
      const content = String(getWorkflowRunToolEntry.formatModelContent?.(detail));
      expect(content).toContain("<amendable>");
      expect(content).toContain("AmendWorkflow");
      expect(content).toContain("run_id");
      // Run ID prompt: The model can be copied directly without going back to <run_id>.
      expect(content).toContain(RUNNING_OUTPUT.runId);
      // Omit script when only changing settings (docs/dynamic-workflow/launch.md "Keeping the predecessor's script"):
      // If you don't say it, the model will copy the entire script again just to change a number.
      expect(content).toContain(
        "To change only its settings (max_concurrency, subagent_model, name), omit both `script` and `path`: the new run keeps this run's script.",
      );
    }
  });

  // docs/dynamic-workflow/launch.md "The `AmendWorkflow` tool": It can also be revised on the fly (amend will stop it first),
  // So the prompt block is also present for running / pending, and the last sentence says "Change now, don't TaskStop first."
  // But the one that is running healthily is reduced to one sentence: There was no decision for the model to make now, and the entire argument was just a squeeze.
  // It reads the attention of the roster; those that are pending and those that have stalled are still fully justified.
  it("keeps the <amendable> hint on runs that have not finished, with the amend-now tail", () => {
    const stalled = {
      ...RUNNING_OUTPUT,
      health: { ...RUNNING_OUTPUT.health, stalledSince: Date.UTC(2026, 7, 21, 9, 3, 0) },
    };
    for (const detail of [{ ...RUNNING_OUTPUT, status: "pending" as const }, stalled]) {
      const content = String(getWorkflowRunToolEntry.formatModelContent?.(detail));
      expect(content).toContain("<amendable>");
      expect(content).toContain("It is still running");
      expect(content).toContain("Do not TaskStop it first");
    }
  });

  it("collapses <amendable> to one sentence while the run is running and healthy", () => {
    const content = String(getWorkflowRunToolEntry.formatModelContent?.(RUNNING_OUTPUT));

    expect(content).toContain(
      '<amendable>AmendWorkflow with run_id "dwfrun-running" supersedes this run with a revised script and imports its finished work as cache.</amendable>',
    );
    // A sentence without "script omitted" in the form of a sentence: a run that is running healthily does not require the model to make decisions now.
    expect(content).not.toContain("omit both `script` and `path`");
    expect(content).not.toContain("Do not TaskStop it first");
  });

  it("replaces <resumable> and <amendable> with <superseded> on a superseded run", () => {
    const content = String(
      getWorkflowRunToolEntry.formatModelContent?.({
        ...RUNNING_OUTPUT,
        status: "stopped" as const,
        stopReason: "superseded" as const,
        supersededBy: "dwfrun-next",
      }),
    );
    expect(content).toContain("<superseded_by>dwfrun-next</superseded_by>");
    expect(content).toContain("<superseded>");
    expect(content).toContain("run dwfrun-next");
    expect(content).not.toContain("<resumable>");
    expect(content).not.toContain("<amendable>");
  });

  // Script true failure is the highest value scenario for revision, and the model's default reflection is to rewrite it from scratch. The last sentence must break it down.
  it("tells a script-failed run to fix the script instead of rewriting from scratch", () => {
    const scriptError = String(
      getWorkflowRunToolEntry.formatModelContent?.({
        ...RUNNING_OUTPUT,
        status: "errored" as const,
        error: { code: "DriverError", message: "the script itself failed" },
      }),
    );

    expect(scriptError).toMatch(/rewrite/i);
    expect(scriptError).toMatch(/fix the script/i);
  });

  // When two prompts are present at the same time (stopped can be either plain resume or revised), the difference must be written in the prompt:
  // Same run same script vs new run new script. Otherwise the model will only see two routes that can be clicked.
  it("distinguishes plain resume from amend when a run qualifies for both", () => {
    const cancelled = String(
      getWorkflowRunToolEntry.formatModelContent?.({
        ...RUNNING_OUTPUT,
        status: "stopped" as const,
        stopReason: "user" as const,
      }),
    );

    expect(cancelled).toContain("<resumable>");
    expect(cancelled).toContain("<amendable>");
    // The semantics on the plain resume side are not compromised: same run ID, same script byte-for-byte.
    expect(cancelled).toContain("same run ID");
    expect(cancelled).toMatch(/byte-for-byte/i);
    // amend side: new run, revised script.
    expect(cancelled).toMatch(/revised script/i);
  });
});

// ————————————————————————————————————————————————
// Dock upgrade issue (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md).
//
// This is the **only** discovery surface on the model side: the upgrade notification has two known drop paths (stale branch generation/
// shutdown), while `ResolveWorkflowQuestion` only recognizes qid. spec writes "query details" as those two paths
// Safety net, server copy and upgrade notification of `unknown_question` also clearly point here - so these assertions are nailed
// It's not a display detail, but whether those two promises are fulfilled.
// ————————————————————————————————————————————————
const PARKED_QUESTIONS = [
  {
    qid: "dwfq-parked01-1",
    actor: "agent#1@1",
    actorName: "judge",
    question: "The score cap is 95 and the pass line is 96, so this gate can never pass.",
    context: "Six rounds have been tried, with a maximum of 95.",
    askedAt: Date.UTC(2026, 7, 21, 9, 5, 0),
  },
  {
    qid: "dwfq-parked01-2",
    actor: "agent#2@1",
    question: "The two instructions conflict. Which one should be satisfied first?",
    askedAt: Date.UTC(2026, 7, 21, 9, 4, 30),
  },
];

const PARKED_DETAIL: DynamicWorkflowRunDetail = {
  ...RUNNING_DETAIL,
  runId: "dwfrun-parked",
  pendingQuestions: PARKED_QUESTIONS,
};

const PARKED_OUTPUT: GetWorkflowRunOutput = {
  ...RUNNING_OUTPUT,
  runId: "dwfrun-parked",
  pendingQuestions: PARKED_QUESTIONS,
};

describe("GetWorkflowRun handler — pending escalations", () => {
  it("surfaces parked questions with their IDs, and keeps the field absent when there are none", async () => {
    const output = await call("dwfrun-parked", stubDetailPort({ "dwfrun-parked": PARKED_DETAIL }));
    const parsed = GetWorkflowRunOutputSchema.parse(output);

    expect(parsed.pendingQuestions).toHaveLength(2);
    expect(parsed.pendingQuestions?.[0]).toEqual({
      qid: "dwfq-parked01-1",
      actor: "agent#1@1",
      actorName: "judge",
      question: "The score cap is 95 and the pass line is 96, so this gate can never pass.",
      context: "Six rounds have been tried, with a maximum of 95.",
      askedAt: Date.UTC(2026, 7, 21, 9, 5, 0),
    });
    // Anonymous actors are not anonymous; the optional field is absent.
    expect(parsed.pendingQuestions?.[1] && "actorName" in parsed.pendingQuestions[1]).toBe(false);
    expect(parsed.pendingQuestions?.[1] && "context" in parsed.pendingQuestions[1]).toBe(false);

    // Zero → Integer field is absent (an empty array reads like "asked, answered", absence means "no one is waiting").
    const idle = await call("dwfrun-running", stubDetailPort({ "dwfrun-running": RUNNING_DETAIL }));
    expect("pendingQuestions" in idle).toBe(false);
    const empty = await call(
      "dwfrun-empty",
      stubDetailPort({
        "dwfrun-empty": { ...RUNNING_DETAIL, runId: "dwfrun-empty", pendingQuestions: [] },
      }),
    );
    expect("pendingQuestions" in empty).toBe(false);
  });

  it("renders the pending block with the qid and the ResolveWorkflowQuestion instruction", () => {
    const content = String(getWorkflowRunToolEntry.formatModelContent?.(PARKED_OUTPUT));

    expect(content).toContain("<pending_questions>");
    expect(content).toContain("dwfq-parked01-1");
    expect(content).toContain("dwfq-parked01-2");
    expect(content).toContain("judge");
    // Anonymous actors fall into structured refs.
    expect(content).toContain("agent#2@1");
    expect(content).toContain("ResolveWorkflowQuestion");
    // Arrange before the tail of the log: a parked actor is what is being done at the moment and should not be buried behind twenty lines of narrative.
    expect(content.indexOf("<pending_questions>")).toBeLessThan(content.indexOf("<log_tail>"));
  });

  it("omits the pending block entirely for a run with nothing parked", () => {
    expect(String(getWorkflowRunToolEntry.formatModelContent?.(RUNNING_OUTPUT))).not.toContain(
      "pending_questions",
    );
  });
});

// ————————————————————————————————————————————————
// Mode section (docs/dynamic-workflow/launch.md "`GetWorkflowRun`").
//
// The three scenes nail the same thing: can this output answer "where is the run, who is doing what, and is it still moving?"
// The block order is a contract, and so are the facts of each line - so here we assert both the order and the words in those lines.
// The `summary` is cast with a real assembler (not a handwritten sentence), so these three paragraphs of text are end-to-end true renderings.
// ————————————————————————————————————————————————

/** The position where the block appears in the text is used to assert the block order. */
function blockOrder(content: string, tags: readonly string[]): number[] {
  return tags.map((tag) => content.indexOf(tag));
}

function renderWithSummary(base: Omit<GetWorkflowRunOutput, "summary">): string {
  const output: GetWorkflowRunOutput = { ...base, summary: buildWorkflowRunSummary(base) };
  return String(getWorkflowRunToolEntry.formatModelContent?.(output));
}

const SITREP_BASE: Omit<GetWorkflowRunOutput, "summary"> = {
  runId: "dwfrun-7f3a",
  label: "nightly triage",
  labelSource: "name",
  status: "running",
  ownedByThisSession: true,
  createdAt: Date.UTC(2026, 7, 21, 9, 0, 0),
  updatedAt: Date.UTC(2026, 7, 21, 9, 5, 0),
  generatedAt: NOW,
  maxConcurrency: 3,
  subagentModel: "account-provider/GLM-4.6$high",
  // Counts and rosters are aligned: active subagents each have one running ask line (executing/waiting/
  // parked (one each), so nodesRunning = 3; nodesObserved is the sum of the three states = 5 + 3.
  usage: {
    spentTokens: 18_420,
    nodesObserved: 8,
    nodesRunning: 3,
    nodesCompleted: 5,
    nodesFailed: 0,
  },
  actors: [
    { siteId: "agent#1", ordinal: 1, name: "collector" },
    { siteId: "agent#2", ordinal: 1, name: "judge" },
    { siteId: "agent#2", ordinal: 2, name: "judge" },
    { siteId: "agent#3", ordinal: 1 },
  ],
  logTail: [
    { sequence: 11, message: "collected 14 failing specs", at: Date.UTC(2026, 7, 21, 9, 0, 50) },
    { sequence: 14, message: "dispatching judges in pairs", at: Date.UTC(2026, 7, 21, 9, 1, 50) },
    {
      sequence: 19,
      message: "judge#1 finished: 6 flaky, 1 real",
      at: Date.UTC(2026, 7, 21, 9, 4, 10),
    },
  ],
  phases: [
    {
      name: "collect",
      state: "done",
      rounds: 1,
      nodesSettled: 2,
      nodesRunning: 0,
      enteredAt: Date.UTC(2026, 7, 21, 9, 0, 0),
      exitedAt: Date.UTC(2026, 7, 21, 9, 1, 20),
    },
    {
      name: "judge",
      state: "current",
      rounds: 1,
      nodesSettled: 3,
      nodesRunning: 3,
      enteredAt: Date.UTC(2026, 7, 21, 9, 1, 20),
    },
    { name: "verify", state: "ahead", rounds: 0, nodesSettled: 0, nodesRunning: 0 },
    { name: "report", state: "ahead", rounds: 0, nodesSettled: 0, nodesRunning: 0 },
  ],
  subagents: [
    {
      siteId: "agent#1",
      ordinal: 1,
      name: "collector",
      // The port on the alive run never sends `done` (that is the final state word): the subagent that has done its part is `idle`.
      state: "idle",
      phaseName: "collect",
      stepsSettled: 2,
      stepsFailed: 0,
      tokens: 6_210,
    },
    {
      siteId: "agent#2",
      ordinal: 1,
      name: "judge",
      state: "parked",
      phaseName: "judge",
      currentAsk: {
        siteId: "ask#4",
        ordinal: 0,
        actorSeq: 1,
        instructionsHead: "Judge specs 8-14 for flakiness; report real failures with evidence",
        startedAt: Date.UTC(2026, 7, 21, 9, 2, 0),
      },
      parkedOn: "q-01",
      stepsSettled: 1,
      stepsFailed: 0,
      tokens: 4_980,
    },
    {
      siteId: "agent#2",
      ordinal: 2,
      name: "judge",
      state: "executing",
      phaseName: "judge",
      currentAsk: {
        siteId: "ask#4",
        ordinal: 1,
        actorSeq: 2,
        instructionsHead: "Judge specs 1-7 for flakiness; report real failures with evidence",
        startedAt: Date.UTC(2026, 7, 21, 9, 4, 28),
        turn: 4,
        toolCalls: 7,
        lastTool: {
          name: "Read",
          target: "packages/net/retry.spec.ts",
          at: Date.UTC(2026, 7, 21, 9, 5, 32),
        },
      },
      stepsSettled: 1,
      stepsFailed: 0,
      tokens: 5_100,
      lastProgressAt: Date.UTC(2026, 7, 21, 9, 5, 32),
    },
    {
      siteId: "agent#3",
      ordinal: 1,
      state: "waiting",
      phaseName: "judge",
      wait: {
        cause: "backoff",
        reason: "429",
        retryAfterMs: 20_000,
        since: Date.UTC(2026, 7, 21, 9, 5, 20),
      },
      stepsSettled: 1,
      stepsFailed: 0,
      tokens: 2_130,
    },
  ],
  health: {
    lastProgressAt: Date.UTC(2026, 7, 21, 9, 5, 0),
    concurrency: {
      effective: 2,
      cap: 3,
      reason: "rate_limited",
      since: Date.UTC(2026, 7, 21, 9, 4, 35),
    },
    consecutiveFailures: 0,
    cachedSteps: 0,
    pendingQuestionsKnown: true,
  },
  pendingQuestions: [
    {
      qid: "q-01",
      actor: "agent#2@1",
      actorName: "judge",
      question: "Two specs disagree on the retry budget; which one is authoritative?",
      context: "packages/net/retry.spec.ts vs docs/net/retry.md",
      askedAt: Date.UTC(2026, 7, 21, 9, 5, 0),
    },
  ],
  artifacts: [
    { id: "triage-board", kind: "board", title: "Triage board", version: 3, itemCount: 7 },
  ],
};

describe("GetWorkflowRun model content — a running situation report", () => {
  const content = renderWithSummary(SITREP_BASE);

  it("keeps the contract block order, summary first and routing last", () => {
    const order = blockOrder(content, [
      "<summary>",
      "<run_id>",
      "<status>",
      "<max_concurrency>",
      "<subagent_model>",
      "<created_at>",
      "<pending_questions>",
      "<health>",
      "<phases>",
      "<subagents>",
      "<log_tail>",
      "<usage>",
      "<artifacts",
      "<amendable>",
    ]);
    expect(order).toEqual([...order].sort((left, right) => left - right));
    expect(order.every((index) => index >= 0)).toBe(true);
  });

  it("assembles the summary from status, phase position, step counts, questions and progress", () => {
    expect(content).toContain(
      "<summary>Running for 5m 40s, in phase 2 of 4 (judge). 5 of 8 dispatched steps settled, 3 running (1 executing, 1 waiting, 1 parked). 1 question awaiting your answer. Last progress 40s ago.</summary>",
    );
  });

  it("reports health on one line with the throttle and its age", () => {
    expect(content).toContain(
      "<health>last_progress=40s ago  concurrency=2/3 (rate_limited since 1m 05s ago)  stalled=no  consecutive_failures=0  cached_steps=0</health>",
    );
  });

  // The lines in `ahead` just have a name and a status: it hasn't happened yet, so there are no turns, no counts, and no duration.
  it("draws the phase table with rounds, counts and the current phase's time so far", () => {
    expect(content).toContain("1. collect  done     1 round  2 steps settled  1m 20s");
    expect(content).toContain("2. judge    current  1 round  3 settled, 3 running  4m 20s so far");
    expect(content).toContain("3. verify   ahead");
    expect(content).toContain("4. report   ahead");
  });

  // One line reads "who · where · what phase · which stage · doing what · how much spent".
  it("draws one roster line per subagent, with the ask, the last tool and the wait cause", () => {
    expect(content).toContain(
      "judge      agent#2@2  executing  phase judge  ask#4@1 (step 3), 1m 12s on this step, turn 4, 7 tool calls, last Read packages/net/retry.spec.ts 8s ago  5,100 tokens",
    );
    expect(content).toContain(
      "judge      agent#2@1  parked     phase judge  on question q-01 for 40s  4,980 tokens",
    );
    expect(content).toContain(
      "agent#3@1  waiting    phase judge  backoff after 429 for 20s, retry in 20s  2,130 tokens",
    );
    expect(content).toContain(
      "collector  agent#1@1  idle       phase collect  2 steps  6,210 tokens",
    );
    // The task summary is indented one line and hangs below the line it belongs to.
    expect(content).toContain(
      "  task: Judge specs 1-7 for flakiness; report real failures with evidence",
    );
  });

  it("prefixes each log line with its age", () => {
    expect(content).toContain("[19]  1m 30s ago  judge#1 finished: 6 flaky, 1 real");
  });

  it("dates the parked question by age instead of an ISO instant", () => {
    expect(content).toContain("[q-01] judge asked 40s ago");
    expect(content).toContain("ResolveWorkflowQuestion");
  });
});

describe("GetWorkflowRun model content — a completed run", () => {
  const completed: Omit<GetWorkflowRunOutput, "summary"> = {
    ...SITREP_BASE,
    status: "completed",
    updatedAt: Date.UTC(2026, 7, 21, 9, 4, 20),
    usage: {
      ...SITREP_BASE.usage,
      spentTokens: 41_200,
      nodesRunning: 0,
      nodesCompleted: 12,
      nodesObserved: 12,
    },
    phases: [
      {
        name: "collect",
        state: "done",
        rounds: 1,
        nodesSettled: 2,
        nodesRunning: 0,
        enteredAt: Date.UTC(2026, 7, 21, 9, 0, 0),
        exitedAt: Date.UTC(2026, 7, 21, 9, 1, 20),
      },
      {
        name: "judge",
        state: "done",
        rounds: 1,
        nodesSettled: 6,
        nodesRunning: 0,
        enteredAt: Date.UTC(2026, 7, 21, 9, 1, 20),
        exitedAt: Date.UTC(2026, 7, 21, 9, 3, 0),
      },
      {
        name: "verify",
        state: "done",
        rounds: 2,
        nodesSettled: 3,
        nodesRunning: 0,
        enteredAt: Date.UTC(2026, 7, 21, 9, 3, 0),
        exitedAt: Date.UTC(2026, 7, 21, 9, 4, 0),
      },
      {
        name: "report",
        state: "done",
        rounds: 1,
        nodesSettled: 1,
        nodesRunning: 0,
        enteredAt: Date.UTC(2026, 7, 21, 9, 4, 0),
        exitedAt: Date.UTC(2026, 7, 21, 9, 4, 20),
      },
    ],
    // The subagent that is finished on the final run is `done`.
    subagents: [{ ...SITREP_BASE.subagents[0]!, state: "done" }],
    health: {
      lastProgressAt: Date.UTC(2026, 7, 21, 9, 4, 20),
      consecutiveFailures: 0,
      cachedSteps: 2,
      pendingQuestionsKnown: true,
    },
    pendingQuestions: undefined,
    result: "12 specs triaged",
    artifacts: [
      {
        id: "report",
        kind: "markdown",
        title: "Nightly triage report",
        version: 1,
        itemCount: 0,
        primary: true,
      },
    ],
  };
  const content = renderWithSummary(completed);

  it("counts phases instead of pointing at one, and names the deliverable", () => {
    expect(content).toContain(
      "<summary>Completed in 4m 20s, across 4 phases. 12 steps settled, 41,200 tokens. Deliverable: Nightly triage report (markdown, primary).</summary>",
    );
  });

  // The final state of run does not report stalled (of course it is not moving), nor does it report leftover (no remaining lines).
  it("drops the stalled reading from a terminal run's health", () => {
    expect(content).toContain(
      "<health>last_progress=1m 20s ago  consecutive_failures=0  cached_steps=2</health>",
    );
    expect(content).not.toContain("stalled=");
    expect(content).not.toContain("leftover");
  });

  it("gives every phase its duration and no 'so far'", () => {
    expect(content).toContain("2. judge    done  1 round  6 steps settled  1m 40s");
    expect(content).toContain("3. verify   done  2 rounds  3 steps settled  1m 00s");
    expect(content).not.toContain("so far");
  });
});

describe("GetWorkflowRun model content — an interrupted run seen from another session", () => {
  const interrupted: Omit<GetWorkflowRunOutput, "summary"> = {
    ...SITREP_BASE,
    status: "stopped",
    stopReason: "interrupted",
    ownedByThisSession: false,
    updatedAt: Date.UTC(2026, 7, 21, 9, 5, 0),
    error: { code: "Interrupted", message: "the owning process exited" },
    // The "still running" lines in the final state run are the remaining lines: nodesRunning = leftoverRunning = two unfinished
    // Each sub-agent has one. observed is still the sum of three states = 5 + 2.
    usage: { ...SITREP_BASE.usage, nodesObserved: 7, nodesRunning: 2 },
    phases: [
      {
        name: "collect",
        state: "done",
        rounds: 1,
        nodesSettled: 2,
        nodesRunning: 0,
        enteredAt: Date.UTC(2026, 7, 21, 9, 0, 0),
        exitedAt: Date.UTC(2026, 7, 21, 9, 1, 20),
      },
      {
        name: "judge",
        state: "unfinished",
        rounds: 1,
        nodesSettled: 3,
        nodesRunning: 2,
        enteredAt: Date.UTC(2026, 7, 21, 9, 1, 20),
      },
      { name: "verify", state: "ahead", rounds: 0, nodesSettled: 0, nodesRunning: 0 },
      { name: "report", state: "ahead", rounds: 0, nodesSettled: 0, nodesRunning: 0 },
    ],
    subagents: [
      { ...SITREP_BASE.subagents[0]!, state: "done" },
      {
        siteId: "agent#2",
        ordinal: 1,
        name: "judge",
        state: "unfinished",
        phaseName: "judge",
        currentAsk: {
          siteId: "ask#4",
          ordinal: 0,
          actorSeq: 1,
          startedAt: Date.UTC(2026, 7, 21, 9, 2, 0),
        },
        stepsSettled: 1,
        stepsFailed: 0,
        tokens: 4_980,
      },
      {
        siteId: "agent#2",
        ordinal: 2,
        name: "judge",
        state: "unfinished",
        phaseName: "judge",
        currentAsk: {
          siteId: "ask#4",
          ordinal: 1,
          actorSeq: 2,
          startedAt: Date.UTC(2026, 7, 21, 9, 4, 28),
        },
        stepsSettled: 1,
        stepsFailed: 0,
        tokens: 5_100,
      },
    ],
    health: {
      lastProgressAt: Date.UTC(2026, 7, 21, 9, 5, 0),
      consecutiveFailures: 0,
      cachedSteps: 0,
      leftoverRunning: 2,
      // The docking table only lives in the memory of the process that asks the question: this time I don’t know if anyone is waiting.
      pendingQuestionsKnown: false,
    },
    pendingQuestions: undefined,
    artifacts: undefined,
  };
  const content = renderWithSummary(interrupted);

  it("says the leftovers will be re-dispatched and that the run is another session's", () => {
    expect(content).toContain(
      "<summary>Stopped (interrupted) 40s ago after 5m 00s, in phase 2 of 4 (judge). 5 of 7 dispatched steps settled; 2 were still running when the owning process exited and will be re-dispatched on resume. Pending questions are unknown from this session. Owned by another session.</summary>",
    );
  });

  // Silence will be read as "no one is waiting", and that is the most dangerous misreading - it is one of the only two ways to "say what you don't know".
  it("replaces the pending block with the explicit unknown sentence", () => {
    expect(content).toContain(
      "<pending_questions>Unknown: pending questions are tracked only by the process",
    );
    expect(content).toContain(
      "Resuming the run will re-ask any question its subagent still needs answered.",
    );
    expect(content).not.toContain("[q-01]");
  });

  // Another point: The lines marked running in the final state run are residues, not live work.
  it("adds the leftover note under health and marks the phase unfinished", () => {
    expect(content).toContain(
      'The 2 "running" steps below are leftovers of the exited process, not live work.',
    );
    expect(content).toContain("2. judge    unfinished  1 round  3 settled, 2 unfinished");
    expect(content).toContain(
      "judge      agent#2@1  unfinished  phase judge  ask#4@0 (step 2) was in flight at the stop",
    );
  });

  it("still routes to ResumeWorkflowRun and AmendWorkflow with the full argument", () => {
    expect(content).toContain("<resumable>");
    expect(content).toContain("<amendable>");
    expect(content).toContain("Use it when the script or a setting needs to change");
  });
});

describe("GetWorkflowRun declaration", () => {
  it("declares a read-only, no-side-effect capability consistently on both faces", () => {
    expect(getWorkflowRunToolEntry.metadata).toMatchObject({
      name: GET_WORKFLOW_RUN_TOOL_NAME,
      readOnly: true,
      destructive: false,
      concurrentSafe: true,
      needsApproval: false,
      sideEffectScope: "none",
      riskLevel: "low",
      timeoutMs: 10_000,
    });
    expect(getWorkflowRunToolEntry.permission).toMatchObject({
      permission: "getWorkflowRun",
      needsApproval: false,
      sideEffectScope: "none",
      riskLevel: "low",
      denyPriority: "beforeAsk",
    });
    expect(getWorkflowRunToolEntry.permission.alwaysAsk).toBeUndefined();
  });

  // An artifact is a payload that may be large enough to require an artifact (as in TaskOutput).
  it("budgets the result as a persistable artifact", () => {
    expect(getWorkflowRunToolEntry.resultBudget).toMatchObject({
      maxInlineBytes: 400_000,
      maxModelBytes: 400_000,
      strategy: "artifact",
      artifact: { enabled: true, retention: "session" },
    });
    expect(getWorkflowRunToolEntry.maxModelChars).toBe(100_000);
    expect(getWorkflowRunToolEntry.resultArtifactContentType).toBe("text/plain");
  });

  // The v2 full loop of tool-contracts.test.ts aborts at the first inconsistency; the new tools will be nailed here again.
  it("declares the v2 common contract", () => {
    expectV2CommonContract(getWorkflowRunToolEntry);
  });

  it("steers the model to TaskOutput for blocking waits and away from polling", () => {
    const description = getWorkflowRunToolEntry.metadata.description ?? "";

    expect(description).toMatch(/do not poll/i);
    expect(description).toMatch(/notification/i);
    expect(description).toContain("TaskOutput");
    expect(description).toMatch(/wait/i);
    expect(description).toContain("ListWorkflowRuns");
  });

  // Routing guidance (2026-08-29): The restorable final state should be directed to ResumeWorkflowRun. Pin key words, not every word.
  it("cross-references ResumeWorkflowRun for the resumable terminal states", () => {
    const description = getWorkflowRunToolEntry.metadata.description ?? "";

    expect(description).toContain("ResumeWorkflowRun");
    expect(description).toMatch(/cancel/i);
    expect(description).toContain("interrupted");
  });

  // Revised continuation (2026-08-31): There must also be a second route in the description, and it must be distinguished from the previous one.
  it("cross-references AmendWorkflow for any run and names the superseded state", () => {
    const description = getWorkflowRunToolEntry.metadata.description ?? "";

    expect(description).toContain("AmendWorkflow");
    expect(description).not.toContain("resume_from");
    expect(description).toMatch(/revised/i);
    expect(description).toContain("superseded");
  });
});

describe("GetWorkflowRun registration", () => {
  it("is always on, with no gate option", () => {
    const registry = createToolRegistry();
    registerBuiltInTools(registry);

    expect(registry.has(GET_WORKFLOW_RUN_TOOL_NAME)).toBe(true);
    expect(registry.toContracts().map((tool) => tool.name)).toContain(GET_WORKFLOW_RUN_TOOL_NAME);
  });

  for (const mode of ["plan", "build", "yolo"] as const) {
    it(`is auto-allowed in ${mode} mode`, () => {
      const capability = resolveRuntimePermissionCapability(
        getWorkflowRunToolEntry,
        { run_id: "dwfrun-x" },
        {
          workingDirectory: "/workspace/project",
          workspaceRoot: "/workspace/project",
        } as never,
      );

      expect(
        new PermissionService().checkPermission(
          {
            input: { run_id: "dwfrun-x" },
            mode,
            riskLevel: "low",
            toolName: GET_WORKFLOW_RUN_TOOL_NAME,
          },
          capability,
        ),
      ).toMatchObject({ allowed: true, decision: "allow" });
    });
  }
});

// Leave blank (docs/dynamic-workflow/launch.md "The `FillWorkflowHole` tool"): `holes` is the same as pendingQuestions——
// Zero absences, field-by-field mirroring; the `<holes>` block on the model surface lists the waiting and filled ones, and names FillWorkflowHole and hole_id.
describe("GetWorkflowRun handler — holes", () => {
  const holes = [
    {
      siteId: "hole#1",
      ordinal: 1,
      name: "Decide groups",
      type: "Verdict",
      state: "waiting" as const,
      since: NOW - 40_000,
    },
    {
      siteId: "hole#2",
      ordinal: 1,
      name: "Wrap up",
      type: "string",
      state: "filled" as const,
      filledAt: NOW - 10_000,
      filledBy: "sess_get_run",
    },
  ];

  it("mirrors the holes list and leaves it absent when empty", async () => {
    const detail: DynamicWorkflowRunDetail = { ...RUNNING_DETAIL, holes };
    const output = await call("dwfrun-running", stubDetailPort({ "dwfrun-running": detail }));
    expectMirrorsDetail(output, detail);
    // One sentence in the summary: The waiting blank is what is waiting for the model to do at this moment (anything that has been filled in is not counted).
    expect(output.summary).toContain("1 hole awaiting your code.");
    const empty = await call(
      "dwfrun-running",
      stubDetailPort({ "dwfrun-running": { ...RUNNING_DETAIL, holes: [] } }),
    );
    expect("holes" in empty).toBe(false);
    expect(empty.summary).not.toContain("hole");
  });

  it("renders a <holes> block naming FillWorkflowHole and the hole ids, after pending questions", () => {
    const text = getWorkflowRunToolEntry.formatModelContent!({
      ...RUNNING_OUTPUT,
      pendingQuestions: [
        { qid: "dwfq-1", actor: "agent#1@1", question: "q?", askedAt: NOW - 5_000 },
      ],
      holes,
    }) as string;
    expect(text).toContain("<holes>");
    expect(text).toContain('[hole#1] "Decide groups": Verdict — waiting 40s');
    expect(text).toContain('[hole#2] "Wrap up": string — filled 10s ago');
    expect(text).toContain(
      'FillWorkflowHole with run_id="dwfrun-running" and the hole id in brackets as hole_id',
    );
    expect(text.indexOf("<pending_questions>")).toBeLessThan(text.indexOf("<holes>"));
    expect(text.indexOf("<holes>")).toBeLessThan(text.indexOf("<health"));
    expect(getWorkflowRunToolEntry.formatModelContent!(RUNNING_OUTPUT) as string).not.toContain(
      "<holes>",
    );
  });
});

// Recursive white space: Nested site ids appear literally within the square brackets of a `<holes>` block (escaping leaves `/` and `#` untouched).
describe("GetWorkflowRun — nested hole ids", () => {
  it("prints the nested site id verbatim", () => {
    const text = getWorkflowRunToolEntry.formatModelContent!({
      ...RUNNING_OUTPUT,
      holes: [
        {
          siteId: "hole#1/hole#1/hole#2",
          ordinal: 1,
          name: "Inner",
          type: "Inner",
          state: "waiting" as const,
          since: NOW - 1_000,
        },
      ],
    }) as string;
    expect(text).toContain('[hole#1/hole#1/hole#2] "Inner": Inner — waiting 1s');
  });
});
