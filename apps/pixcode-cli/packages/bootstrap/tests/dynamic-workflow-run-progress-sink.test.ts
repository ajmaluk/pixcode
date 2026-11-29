// Three downgrade paths of dwf run progress sink + identity gate.
// See apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "How progress and completion reach the app and the main agent".
//
// The reason for the existence of this file: any problems that arise during run observation during flight cannot interrupt run (the truth about run is in the journal).
// "Which session does the event fall into" is an invariant that is difficult to check if a silent error occurs - no error is reported, but the event appears in other people's conversations.
import { describe, expect, it, vi } from "vitest";
import { createSessionId, type DynamicWorkflowRunProgressPayload, type SessionId } from "@pixcode/contracts";
import type { AgentRuntime } from "@pixcode/core";
import { createDynamicWorkflowRunProgressSink } from "../src/app/dynamic-workflow-run-progress-sink.js";

const OWN_SESSION = createSessionId("progress-sink-owner");

const progress: DynamicWorkflowRunProgressPayload = {
  runId: "dwfrun-1",
  sequence: 4,
  eventType: "node-dispatched",
  payload: { instance: { siteId: "ask#1", ordinal: 1 } },
};

function makeSink(
  options: {
    record?: (input: DynamicWorkflowRunProgressPayload) => Promise<void>;
    getRuntime?: () => AgentRuntime;
    sessionId?: SessionId;
  } = {},
) {
  const appended: DynamicWorkflowRunProgressPayload[] = [];
  const warnings: { message: string; context: Record<string, unknown> }[] = [];
  const record =
    options.record ??
    (async (input: DynamicWorkflowRunProgressPayload) => {
      appended.push(input);
    });
  const runtime = { recordDynamicWorkflowRunProgress: record } as unknown as AgentRuntime;
  const sink = createDynamicWorkflowRunProgressSink({
    getRuntime: options.getRuntime ?? (() => runtime),
    logger: {
      warn: (message: string, context?: Record<string, unknown>) => {
        warnings.push({ message, context: context ?? {} });
      },
    } as never,
    sessionId: options.sessionId ?? OWN_SESSION,
  });
  return { appended, sink, warnings };
}

describe("dwf run progress sink: positive path", () => {
  it("Append the payload to the runtime of this app as it is", async () => {
    const { appended, sink, warnings } = makeSink();
    sink(progress, { parentSessionId: OWN_SESSION });
    await Promise.resolve();

    expect(appended).toEqual([progress]);
    expect(warnings).toEqual([]);
  });

  it("Routing is also added if absent: the port of this app can only be reached by this session", async () => {
    // When submit does not include parentSessionId, absence is equivalent to "this is the session" - only **explicit absence** is a wiring error.
    const { appended, sink, warnings } = makeSink();
    sink(progress);
    await Promise.resolve();

    expect(appended).toEqual([progress]);
    expect(warnings).toEqual([]);
  });
});

describe("dwf run progress sink: identity gate", () => {
  it("When parentSessionId is not the current session, it will not be appended, but will only be logged.", async () => {
    // Today this branch is unreachable (only the top-level runtime of the app can get the dynamicWorkflowRunPort, subagent sub
    // It is not included in the dependency objects of runtime and workflow actor runtime). It is a tripwire: if someone takes the
    // The port is added to the dependency of the child runtime. The run initiated by the child session will throw the event into the transcript of the **parent** session——
    // No error is reported, it just appears in the wrong dialogue. It's better to have one less projection than contaminate another session.
    const { appended, sink, warnings } = makeSink();
    sink(progress, { parentSessionId: createSessionId("someone-elses-session") });
    await Promise.resolve();

    expect(appended).toEqual([]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.context).toMatchObject({
      event: "dynamic_workflow.run_progress.session_mismatch",
      expectedSessionId: OWN_SESSION,
      runId: "dwfrun-1",
    });
  });
});

describe("dwf run progress sink: downgrade path (run must not be blocked by the observation surface)", () => {
  it("The runtime has not yet been constructed (getRuntime throws an error synchronously) → no-op for logging", () => {
    const { appended, sink, warnings } = makeSink({
      getRuntime: () => {
        throw new Error("PixCode runtime is not initialized yet.");
      },
    });

    // No throwing: The emit of the run service is in the engine's synchronization record(). If it is thrown, it will go up along the engine.
    expect(() => sink(progress)).not.toThrow();
    expect(appended).toEqual([]);
    expect(warnings[0]?.context).toMatchObject({ reason: "runtime_unavailable" });
  });

  it("append rejected (session closed/storage disposed) → logging no-op, and does not generate unhandled rejection", async () => {
    const rejections: unknown[] = [];
    const onUnhandled = (error: unknown): void => {
      rejections.push(error);
    };
    process.on("unhandledRejection", onUnhandled);
    try {
      const { appended, sink, warnings } = makeSink({
        record: async () => {
          throw new Error("session store is closed");
        },
      });

      expect(() => sink(progress)).not.toThrow();
      // Let the microtask run to completion and unhandled rejections (if any) will pop up here.
      await new Promise((resolve) => setImmediate(resolve));

      expect(appended).toEqual([]);
      expect(warnings[0]?.context).toMatchObject({
        errorMessage: "session store is closed",
        reason: "append_rejected",
      });
      expect(rejections).toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });

  it("record throws an error synchronously (instead of returning a rejected promise) and is also swallowed", () => {
    const { appended, sink, warnings } = makeSink({
      record: (() => {
        throw new Error("synchronous boom");
      }) as never,
    });

    expect(() => sink(progress)).not.toThrow();
    expect(appended).toEqual([]);
    expect(warnings).toHaveLength(1);
  });

  it("A failure does not affect subsequent events: final events can still be implemented.", async () => {
    let calls = 0;
    const landed: string[] = [];
    const { sink } = makeSink({
      record: async (input) => {
        calls += 1;
        if (calls === 1) throw new Error("transient");
        landed.push(input.eventType);
      },
    });

    sink(progress);
    sink({ ...progress, sequence: 5, eventType: "run-settled", payload: { status: "completed" } });
    await new Promise((resolve) => setImmediate(resolve));

    // run-settled is the authoritative closure, it must be able to land as usual after an intermediate failure.
    expect(landed).toEqual(["run-settled"]);
  });
});

describe("dwf run progress summary: does not crash even without logger", () => {
  it("The downgrade path is swallowed silently when the logger is absent.", () => {
    const sink = createDynamicWorkflowRunProgressSink({
      getRuntime: () => {
        throw new Error("no runtime");
      },
      sessionId: OWN_SESSION,
    });
    expect(() => sink(progress)).not.toThrow();
  });
});
