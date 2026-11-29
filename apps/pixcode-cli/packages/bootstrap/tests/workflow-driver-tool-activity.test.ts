/**
 * Tool activity side on the driver side (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Amend-resume"):
 *   - In the `ToolCallStarted` session event of the actor runtime, the one whose ability after parsing is judged to be "will overwrite the workspace" → onMutating;
 *   - At most once per ask; rearm after reset;
 *   - Read-only tools, other sessions, and other event types are not counted;
 *   - Two counts (all calls / calls that touched the outside world) are counted from this subscription and fed to statsFromTurn.
 */

import { describe, expect, it, vi } from "vitest";
import {
  SessionEventType,
  createSessionId,
  type SessionEvent,
  type SessionEventSink,
} from "@pixcode/contracts";
import type { TurnResult } from "@pixcode/core";
import { createActorToolActivity } from "../src/app/workflow-driver-tool-activity.js";
import { deriveToolTarget, summarizeToolCall } from "../src/app/workflow-driver-tool-target.js";
import { statsFromTurn } from "../src/app/workflow-driver-helpers.js";

const SESSION = createSessionId("sess-actor");

function stubRuntime() {
  const sinks = new Set<SessionEventSink>();
  return {
    unsubscribeCalls: 0,
    subscribeEvents(sink: SessionEventSink) {
      sinks.add(sink);
      return () => {
        this.unsubscribeCalls++;
        sinks.delete(sink);
      };
    },
    emit(type: SessionEventType, payload: Record<string, unknown>, sessionId: string = SESSION) {
      const event = {
        id: "evt",
        sessionId,
        type,
        timestamp: new Date(),
        traceId: "trace",
        sequenceNumber: 1,
        payload,
      } as unknown as SessionEvent;
      for (const sink of sinks) void sink.onSessionEvent(event);
    },
  };
}

const started = (flags: Record<string, unknown>) => ({
  toolCallId: "tc",
  toolName: "Probe",
  startedAt: new Date(),
  ...flags,
});

describe("createActorToolActivity", () => {
  it("reports the first workspace write of an ask once, and again after reset", () => {
    const onMutating = vi.fn();
    const activity = createActorToolActivity({ onMutating });
    const runtime = stubRuntime();
    activity.observe(runtime as never, SESSION);

    runtime.emit(
      SessionEventType.ToolCallStarted,
      started({ toolName: "Read", readOnly: true, sideEffectScope: "none" }),
    );
    expect(onMutating).not.toHaveBeenCalled();
    runtime.emit(
      SessionEventType.ToolCallStarted,
      started({ toolName: "Write", readOnly: false, sideEffectScope: "workspace" }),
    );
    runtime.emit(
      SessionEventType.ToolCallStarted,
      started({ toolName: "Edit", readOnly: false, sideEffectScope: "workspace" }),
    );
    expect(onMutating).toHaveBeenCalledTimes(1);

    activity.reset();
    runtime.emit(
      SessionEventType.ToolCallStarted,
      started({ toolName: "Bash", readOnly: false, sideEffectScope: "system" }),
    );
    expect(onMutating).toHaveBeenCalledTimes(2);
  });

  it("ignores other sessions, other event types, and tools that only touch the network or the session", () => {
    const onMutating = vi.fn();
    const activity = createActorToolActivity({ onMutating });
    const runtime = stubRuntime();
    activity.observe(runtime as never, SESSION);

    runtime.emit(
      SessionEventType.ToolCallStarted,
      started({ readOnly: false, sideEffectScope: "workspace" }),
      "sess-other",
    );
    runtime.emit(SessionEventType.ToolCallResult, {
      toolCallId: "tc",
      readOnly: false,
      sideEffectScope: "workspace",
    });
    runtime.emit(
      SessionEventType.ToolCallStarted,
      started({ toolName: "WebFetch", readOnly: false, sideEffectScope: "network" }),
    );
    runtime.emit(
      SessionEventType.ToolCallStarted,
      started({ toolName: "submit_result", readOnly: false, sideEffectScope: "session" }),
    );
    runtime.emit(
      SessionEventType.ToolCallStarted,
      started({ toolName: "escalate", readOnly: false, sideEffectScope: "session" }),
    );
    expect(onMutating).not.toHaveBeenCalled();
  });

  it("treats a call without flags as a write (conservative), and unsubscribes cleanly", () => {
    const onMutating = vi.fn();
    const activity = createActorToolActivity({ onMutating });
    const runtime = stubRuntime();
    activity.observe(runtime as never, SESSION);
    runtime.emit(SessionEventType.ToolCallStarted, started({}));
    expect(onMutating).toHaveBeenCalledTimes(1);
    activity.unsubscribe();
    expect(runtime.unsubscribeCalls).toBe(1);
    activity.reset();
    runtime.emit(SessionEventType.ToolCallStarted, started({}));
    expect(onMutating).toHaveBeenCalledTimes(1);
  });

  it("is a no-op on a runtime without subscribeEvents", () => {
    const activity = createActorToolActivity({ onMutating: () => {} });
    expect(() => activity.observe({} as never, SESSION)).not.toThrow();
    expect(() => activity.unsubscribe()).not.toThrow();
  });
});

describe("statsFromTurn · Instrument counts come from observation surface, not TurnResult", () => {
  const result = (totalTokens: number, modelRequestCount: number) =>
    ({
      response: "done",
      usage: { totalTokens, modelRequestCount },
      events: [],
    }) as unknown as TurnResult;

  it("Two counts observed on the as-is strip", () => {
    expect(statsFromTurn(result(42, 2), { toolCalls: 4, worldToolCalls: 2 })).toEqual({
      tokens: 42,
      toolCalls: 4,
      turns: 2,
      worldToolCalls: 2,
    });
  });

  it("A typed ask that only submits the results is pure: toolCalls 1 (submit_result) and worldToolCalls 0", () => {
    expect(statsFromTurn(result(7, 1), { toolCalls: 1, worldToolCalls: 0 })).toEqual({
      tokens: 7,
      toolCalls: 1,
      turns: 1,
      worldToolCalls: 0,
    });
  });

  it("Count without looking at TurnResult.events - there are no tool events there (it is this 0 that is being repaired this round)", () => {
    const withToolEvents = {
      response: "done",
      usage: { totalTokens: 5, modelRequestCount: 1 },
      events: [
        {
          type: SessionEventType.ToolCallStarted,
          payload: started({ readOnly: false, sideEffectScope: "workspace" }),
        },
        {
          type: SessionEventType.ToolCallStarted,
          payload: started({ readOnly: true, sideEffectScope: "none" }),
        },
      ],
    } as unknown as TurnResult;
    expect(statsFromTurn(withToolEvents, { toolCalls: 0, worldToolCalls: 0 })).toMatchObject({
      toolCalls: 0,
      worldToolCalls: 0,
    });
  });
});

describe("Count of observation surfaces (accumulated in ask, reset to zero in startAsk)", () => {
  it("Count the total number of calls and those that touch the outside world; protocol tools do not count the world; count again after reset", () => {
    const activity = createActorToolActivity({ onMutating: () => {} });
    const runtime = stubRuntime();
    activity.observe(runtime as never, SESSION);
    expect(activity.counts()).toEqual({ toolCalls: 0, worldToolCalls: 0 });

    runtime.emit(
      SessionEventType.ToolCallStarted,
      started({ toolName: "Read", readOnly: true, sideEffectScope: "none" }),
    );
    runtime.emit(
      SessionEventType.ToolCallStarted,
      started({ toolName: "Write", readOnly: false, sideEffectScope: "workspace" }),
    );
    runtime.emit(
      SessionEventType.ToolCallStarted,
      started({ toolName: "Edit", readOnly: false, sideEffectScope: "workspace" }),
    );
    // Agreement tools (results/questions) count towards the total, but do not count as touching the outside world - otherwise each typed ask would no longer be pure.
    runtime.emit(
      SessionEventType.ToolCallStarted,
      started({ toolName: "submit_result", readOnly: false, sideEffectScope: "session" }),
    );
    runtime.emit(
      SessionEventType.ToolCallStarted,
      started({ toolName: "escalate", readOnly: false, sideEffectScope: "session" }),
    );
    // Other conversations don’t count.
    runtime.emit(
      SessionEventType.ToolCallStarted,
      started({ readOnly: false, sideEffectScope: "workspace" }),
      "sess-other",
    );
    expect(activity.counts()).toEqual({ toolCalls: 5, worldToolCalls: 3 });

    activity.reset();
    expect(activity.counts()).toEqual({ toolCalls: 0, worldToolCalls: 0 });
    // Read declares a scope of none (no side effects), but its answer depends on the workspace - it counts as a touch.
    runtime.emit(
      SessionEventType.ToolCallStarted,
      started({ toolName: "Read", readOnly: true, sideEffectScope: "none" }),
    );
    expect(activity.counts()).toEqual({ toolCalls: 1, worldToolCalls: 1 });
  });
});

describe("lastTool · The last tool call that actually started", () => {
  const scheduled = (toolCallId: string, toolName: string, input: unknown) => ({
    toolCallId,
    assistantMessageId: "m1",
    toolName,
    input,
    schedule: { parallelGroups: [], executionOrder: [] },
  });
  const startedCall = (toolCallId: string, toolName: string) => ({
    toolCallId,
    toolName,
    startedAt: new Date(),
    readOnly: true,
    sideEffectScope: "none",
  });

  it("The name comes from started, and the target comes from the earlier scheduled input parameter; the latter one overwrites the previous one.", () => {
    const activity = createActorToolActivity({ onMutating: () => {} });
    const runtime = stubRuntime();
    activity.observe(runtime as never, SESSION);
    expect(activity.lastTool()).toBeUndefined();

    runtime.emit(
      SessionEventType.ToolCallScheduled,
      scheduled("tc-1", "Read", {
        file_path: "/repo/src/auth/session.ts",
      }),
    );
    runtime.emit(SessionEventType.ToolCallStarted, startedCall("tc-1", "Read"));
    expect(activity.lastTool()).toEqual({ name: "Read", target: "/repo/src/auth/session.ts" });

    runtime.emit(
      SessionEventType.ToolCallScheduled,
      scheduled("tc-2", "Bash", {
        command: "pnpm exec vitest run tests/auth.test.ts\n# the second line is not counted",
      }),
    );
    runtime.emit(SessionEventType.ToolCallStarted, startedCall("tc-2", "Bash"));
    expect(activity.lastTool()).toEqual({
      name: "Bash",
      target: "pnpm exec vitest run tests/auth.test.ts",
    });
  });

  it("Only falls on started: calls that are rejected after scheduled and never started do not pretend to be current actions.", () => {
    const activity = createActorToolActivity({ onMutating: () => {} });
    const runtime = stubRuntime();
    activity.observe(runtime as never, SESSION);
    runtime.emit(
      SessionEventType.ToolCallScheduled,
      scheduled("tc-1", "Write", { file_path: "/x" }),
    );
    expect(activity.lastTool()).toBeUndefined();
  });

  it("The hand without scheduled still gives the name, but without the target.", () => {
    const activity = createActorToolActivity({ onMutating: () => {} });
    const runtime = stubRuntime();
    activity.observe(runtime as never, SESSION);
    runtime.emit(SessionEventType.ToolCallStarted, startedCall("tc-lonely", "Glob"));
    expect(activity.lastTool()).toEqual({ name: "Glob" });
  });

  it("Other sessions do not count; after reset, start again from \"none\"", () => {
    const activity = createActorToolActivity({ onMutating: () => {} });
    const runtime = stubRuntime();
    activity.observe(runtime as never, SESSION);
    runtime.emit(
      SessionEventType.ToolCallScheduled,
      scheduled("tc-other", "Read", { file_path: "/other" }),
      "sess-other",
    );
    runtime.emit(SessionEventType.ToolCallStarted, startedCall("tc-other", "Read"), "sess-other");
    expect(activity.lastTool()).toBeUndefined();

    runtime.emit(
      SessionEventType.ToolCallScheduled,
      scheduled("tc-1", "Read", { file_path: "/mine" }),
    );
    runtime.emit(SessionEventType.ToolCallStarted, startedCall("tc-1", "Read"));
    expect(activity.lastTool()).toEqual({ name: "Read", target: "/mine" });
    activity.reset();
    expect(activity.lastTool()).toBeUndefined();
  });
});

describe("Proportion of target leads (deriveToolTarget / summarizeToolCall)", () => {
  it("Recognize by key name, not by tool name: file_path > path > command > pattern > url > query", () => {
    expect(deriveToolTarget({ file_path: "/a.ts", command: "rm -rf /" })).toBe("/a.ts");
    expect(deriveToolTarget({ path: "src", pattern: "TODO" })).toBe("src");
    expect(deriveToolTarget({ pattern: "TODO", url: "https://x" })).toBe("TODO");
    expect(deriveToolTarget({ url: "https://example.com/a" })).toBe("https://example.com/a");
    expect(deriveToolTarget({ query: "release notes" })).toBe("release notes");
  });

  it("Absent if not recognized: no known key, value is not a string, empty string, not an object", () => {
    expect(deriveToolTarget({ todos: [{ content: "x" }] })).toBeUndefined();
    expect(deriveToolTarget({ file_path: 42 })).toBeUndefined();
    expect(deriveToolTarget({ command: "   " })).toBeUndefined();
    expect(deriveToolTarget("/a.ts")).toBeUndefined();
    expect(deriveToolTarget(undefined)).toBeUndefined();
    expect(deriveToolTarget(["/a.ts"])).toBeUndefined();
  });

  it("The command only takes the first line and suppresses consecutive whitespace (the entire heredoc is not \"what is it running\")", () => {
    expect(deriveToolTarget({ command: "  git   log --oneline  \nwhile read x; do :; done" })).toBe(
      "git log --oneline",
    );
  });

  it("The tail of very long paths is preserved (the file name is the resolution point), and the header of very long commands is preserved.", () => {
    const deepPath = `/${"segment/".repeat(40)}session.ts`;
    const pathTarget = deriveToolTarget({ file_path: deepPath })!;
    expect(pathTarget.length).toBe(120);
    expect(pathTarget.startsWith("…")).toBe(true);
    expect(pathTarget.endsWith("session.ts")).toBe(true);

    const longCommand = `echo ${"a".repeat(300)}`;
    const commandTarget = deriveToolTarget({ command: longCommand })!;
    expect(commandTarget.length).toBe(120);
    expect(commandTarget.startsWith("echo a")).toBe(true);
  });

  it("If there is no name, the entire line will be absent; if the name is too long, it will be cut off to 64", () => {
    expect(summarizeToolCall({ input: { file_path: "/a.ts" } })).toBeUndefined();
    expect(summarizeToolCall({ toolName: "   " })).toBeUndefined();
    expect(summarizeToolCall({ toolName: "T".repeat(100) })?.name).toHaveLength(64);
  });
});
