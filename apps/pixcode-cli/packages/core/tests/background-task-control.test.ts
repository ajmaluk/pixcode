import { existsSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import {
  SessionEventType,
  CoreErrorType,
  createModelId,
  createModelProviderId,
  createSessionEvent,
  createSessionId,
  createTurnId,
  type ExecutionPort,
  type SessionEvent,
} from "@pixcode/contracts";
import type { AgentRuntime } from "../src/runtime.js";
import { createTestAgentRuntime } from "./test-agent-runtime.js";
import {
  InMemoryRuntimeTaskRegistry,
  hasRunningBackgroundRuntimeTask,
} from "../src/runtime-task/registry.js";
import { BackgroundTaskTracker } from "../src/tool/executor/background-tasks.js";
import { updateRuntimeBackgroundTask } from "../src/tool/executor/background-task-registry.js";
import { createExploreSubagentPort } from "../src/subagent/runner.js";
import { taskStopToolEntry } from "../src/tool/handlers/task-stop.js";
import { createTestSessionEventStore } from "./test-event-store.js";
import { createTestModelFactory } from "./test-runtime-model.js";

function deferred<T = void>(): {
  promise: Promise<T>;
  reject: (error: unknown) => void;
  resolve: (value: T) => void;
} {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((innerResolve, innerReject) => {
    resolve = innerResolve;
    reject = innerReject;
  });
  return { promise, reject, resolve };
}

async function waitForCondition(predicate: () => boolean | Promise<boolean>): Promise<void> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < 1_000) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error("Timed out waiting for condition");
}

describe("background task control", () => {
  it("stops running local Bash tasks through the runtime registry dispatcher", async () => {
    const sessionId = createSessionId("background-control-bash");
    const eventStore = createTestSessionEventStore();
    const runtimeTaskRegistry = new InMemoryRuntimeTaskRegistry();
    const startedAt = new Date(0);
    const completedAt = new Date(1);
    const cancelledTaskIds: string[] = [];
    const executionPort: ExecutionPort = {
      async run() {
        throw new Error("run should not be called");
      },
      async cancelBackgroundTask(taskId) {
        cancelledTaskIds.push(taskId);
        return {
          taskId,
          status: "cancelled",
          startedAt,
          completedAt,
          stdoutTail: "cancelled",
        };
      },
    };
    runtimeTaskRegistry.register({
      agentId: "bash_bg",
      agentType: "local_bash",
      command: "npm run dev",
      description: "npm run dev",
      isBackgrounded: true,
      startedAt,
      status: "running",
      taskId: "bash_bg",
      taskType: "local_bash",
      type: "local_bash",
    } as never);
    await eventStore.append(
      createSessionEvent(SessionEventType.BackgroundTaskStarted, sessionId, {
        cancellable: true,
        command: "npm run dev",
        startedAt,
        status: "running",
        taskId: "bash_bg",
        terminalId: "bash_bg",
        toolCallId: "tool_bash",
        toolName: "Bash",
      }),
    );
    const runtime = createTestAgentRuntime(
      sessionId,
      { mode: "build" },
      { eventStore, executionPort, runtimeTaskRegistry },
    );

    const result = await runtime.cancelBackgroundTask("bash_bg");
    const events = await eventStore.getEvents(sessionId);

    expect(cancelledTaskIds).toEqual(["bash_bg"]);
    expect(result).toMatchObject({
      cancelled: true,
      status: "cancelled",
      taskId: "bash_bg",
    });
    expect(
      events.filter((event) => event.type === SessionEventType.BackgroundTaskUpdated),
    ).toHaveLength(1);
    expect(
      events.filter((event) => event.type === SessionEventType.BackgroundTaskCompleted),
    ).toHaveLength(0);
  });

  it("does not ask the execution port to stop an unknown UI-control task", async () => {
    const sessionId = createSessionId("background-control-missing-ui");
    const eventStore = createTestSessionEventStore();
    let cancelCalled = false;
    const runtime = createTestAgentRuntime(
      sessionId,
      { mode: "build" },
      {
        eventStore,
        executionPort: {
          async run() {
            throw new Error("run should not be called");
          },
          async cancelBackgroundTask() {
            cancelCalled = true;
            return undefined;
          },
        },
      },
    );

    const result = await runtime.cancelBackgroundTask("missing_bg");

    expect(cancelCalled).toBe(false);
    expect(result).toMatchObject({
      cancelled: false,
      reason: "background_task_not_found",
      status: "lost",
      taskId: "missing_bg",
    });
  });

  it("marks a registry-backed local Bash task lost when the execution adapter no longer has it", async () => {
    const sessionId = createSessionId("background-control-bash-lost-adapter");
    const eventStore = createTestSessionEventStore();
    const runtimeTaskRegistry = new InMemoryRuntimeTaskRegistry();
    const startedAt = new Date(0);
    const executionPort: ExecutionPort = {
      async run() {
        throw new Error("run should not be called");
      },
      async cancelBackgroundTask() {
        return undefined;
      },
    };
    runtimeTaskRegistry.register({
      agentId: "bash_lost_adapter",
      agentType: "local_bash",
      command: "sleep 999",
      description: "sleep 999",
      isBackgrounded: true,
      startedAt,
      status: "running",
      taskId: "bash_lost_adapter",
      taskType: "local_bash",
      type: "local_bash",
    } as never);
    const runtime = createTestAgentRuntime(
      sessionId,
      { mode: "build" },
      { eventStore, executionPort, runtimeTaskRegistry },
    );

    const result = await runtime.cancelBackgroundTask("bash_lost_adapter");
    const events = await eventStore.getEvents(sessionId);

    expect(result).toMatchObject({
      cancelled: false,
      reason: "background_task_not_found",
      status: "lost",
      taskId: "bash_lost_adapter",
    });
    expect(runtimeTaskRegistry.get("bash_lost_adapter")).toMatchObject({
      status: "lost",
    });
    expect(
      events.filter((event) => event.type === SessionEventType.BackgroundTaskCompleted),
    ).toHaveLength(1);
  });

  it("returns strict not-found and not-running results for model-tool callers", async () => {
    const sessionId = createSessionId("background-control-strict");
    const eventStore = createTestSessionEventStore();
    const runtimeTaskRegistry = new InMemoryRuntimeTaskRegistry();
    runtimeTaskRegistry.register({
      agentId: "terminal_bg",
      agentType: "local_bash",
      description: "finished",
      isBackgrounded: true,
      startedAt: new Date(0),
      status: "completed",
      taskId: "terminal_bg",
      taskType: "local_bash",
      type: "local_bash",
    } as never);
    const runtime = createTestAgentRuntime(
      sessionId,
      { mode: "build" },
      {
        eventStore,
        runtimeTaskRegistry,
        executionPort: {
          async run() {
            throw new Error("run should not be called");
          },
        },
      },
    );

    await expect(
      (runtime as any).stopBackgroundTask("missing_bg", {
        strict: true,
      }),
    ).resolves.toMatchObject({
      ok: false,
      reason: "background_task_not_found",
      taskId: "missing_bg",
    });
    await expect(
      (runtime as any).stopBackgroundTask("terminal_bg", {
        strict: true,
      }),
    ).resolves.toMatchObject({
      ok: false,
      reason: "background_task_not_running",
      status: "completed",
      taskId: "terminal_bg",
      type: "local_bash",
    });
  });

  it("treats stopped runtime task results as successful cancellation", async () => {
    const sessionId = createSessionId("background-control-stopped-status");
    const eventStore = createTestSessionEventStore();
    const runtimeTaskRegistry = new InMemoryRuntimeTaskRegistry();
    runtimeTaskRegistry.register({
      agentId: "agent_stopped",
      agentType: "general-purpose",
      description: "stoppable agent",
      isBackgrounded: true,
      outputFile: "/tmp/agent_stopped/output.txt",
      parentToolCallId: "tool_agent_stopped",
      startedAt: new Date(0),
      status: "running",
      taskId: "agent_stopped",
      taskType: "local_agent",
      type: "local_agent",
    } as never);
    const runtime = createTestAgentRuntime(
      sessionId,
      { mode: "build" },
      {
        eventStore,
        runtimeTaskRegistry,
        subagentPort: {
          async launch() {
            throw new Error("launch should not be called");
          },
          async run() {
            throw new Error("run should not be called");
          },
          async stopTask(taskId) {
            return {
              agentId: taskId,
              agentType: "general-purpose",
              childSessionId: "child_stopped" as never,
              description: "stoppable agent",
              isBackgrounded: true,
              outputFile: "/tmp/agent_stopped/output.txt",
              parentToolCallId: "tool_agent_stopped",
              parentSessionId: sessionId,
              prompt: "stop",
              startedAt: new Date(0),
              status: "stopped",
              taskId,
              taskType: "local_agent",
              type: "local_agent",
            } as never;
          },
        },
      },
    );

    await expect(runtime.cancelBackgroundTask("agent_stopped")).resolves.toMatchObject({
      cancelled: true,
      status: "cancelled",
      taskId: "agent_stopped",
    });
  });

  it("returns unsupported for runtime task types without a stop handler", async () => {
    const sessionId = createSessionId("background-control-unsupported");
    const eventStore = createTestSessionEventStore();
    const runtimeTaskRegistry = new InMemoryRuntimeTaskRegistry();
    runtimeTaskRegistry.register({
      agentId: "workflow_bg",
      agentType: "local_workflow",
      description: "workflow",
      isBackgrounded: true,
      startedAt: new Date(0),
      status: "running",
      taskId: "workflow_bg",
      taskType: "local_workflow",
      type: "local_workflow",
    } as never);
    const runtime = createTestAgentRuntime(
      sessionId,
      { mode: "build" },
      { eventStore, runtimeTaskRegistry },
    );

    await expect((runtime as any).stopBackgroundTask("workflow_bg", {})).resolves.toMatchObject({
      ok: false,
      reason: "background_task_cancel_not_supported",
      taskId: "workflow_bg",
      type: "local_workflow",
    });
  });

  it("stops running local Agent tasks through the subagent port", async () => {
    const sessionId = createSessionId("background-control-agent");
    const eventStore = createTestSessionEventStore();
    const runtimeTaskRegistry = new InMemoryRuntimeTaskRegistry();
    const stoppedTaskIds: string[] = [];
    runtimeTaskRegistry.register({
      agentId: "agent_bg",
      agentType: "general-purpose",
      description: "research",
      isBackgrounded: true,
      outputFile: "/tmp/agent_bg/output.txt",
      parentToolCallId: "tool_agent",
      startedAt: new Date(0),
      status: "running",
      taskId: "agent_bg",
      taskType: "local_agent",
      type: "local_agent",
    } as never);
    const runtime = createTestAgentRuntime(
      sessionId,
      { mode: "build" },
      {
        eventStore,
        runtimeTaskRegistry,
        subagentPort: {
          async launch() {
            throw new Error("launch should not be called");
          },
          async run() {
            throw new Error("run should not be called");
          },
          async stopTask(taskId, options) {
            stoppedTaskIds.push(`${taskId}:${options?.initiator}`);
            return {
              agentId: taskId,
              agentType: "general-purpose",
              description: "research",
              outputFile: "/tmp/agent_bg/output.txt",
              startedAt: new Date(0),
              status: "killed",
              taskId,
            };
          },
        },
      },
    );

    const result = await runtime.cancelBackgroundTask("agent_bg");

    // The GUI entry is the user's stop: the stopper is passed to the subagent along with the stopTask, and the final notification writes "was stopped by user" accordingly.
    expect(stoppedTaskIds).toEqual(["agent_bg:user"]);
    expect(result).toMatchObject({
      cancelled: true,
      status: "cancelled",
      taskId: "agent_bg",
    });
  });

  it("uses the local Agent description as the TaskStop command", async () => {
    const sessionId = createSessionId("background-control-agent-command");
    const eventStore = createTestSessionEventStore();
    const runtimeTaskRegistry = new InMemoryRuntimeTaskRegistry();
    const prompt = "Read every source and return a complete multi-section report.";
    runtimeTaskRegistry.register({
      agentId: "agent_command",
      agentType: "general-purpose",
      description: "Research the current odds",
      isBackgrounded: true,
      prompt,
      startedAt: new Date(0),
      status: "running",
      taskId: "agent_command",
      taskType: "local_agent",
      type: "local_agent",
    } as never);
    await eventStore.append(
      createSessionEvent(SessionEventType.BackgroundTaskStarted, sessionId, {
        cancellable: true,
        command: prompt,
        description: "Research the current odds",
        startedAt: new Date(0),
        status: "running",
        taskId: "agent_command",
        terminalId: "agent_command",
        toolCallId: "tool_agent_command",
        toolName: "Agent",
      }),
    );
    const runtime = createTestAgentRuntime(
      sessionId,
      { mode: "build" },
      {
        eventStore,
        runtimeTaskRegistry,
        subagentPort: {
          async launch() {
            throw new Error("launch should not be called");
          },
          async run() {
            throw new Error("run should not be called");
          },
          async stopTask(taskId) {
            return {
              agentId: taskId,
              agentType: "general-purpose",
              description: "Research the current odds",
              startedAt: new Date(0),
              status: "killed",
              taskId,
            };
          },
        },
      },
    );

    await expect(
      (runtime as any).stopBackgroundTask("agent_command", { strict: true }),
    ).resolves.toMatchObject({
      command: "Research the current odds",
      ok: true,
      status: "killed",
      taskId: "agent_command",
      type: "local_agent",
    });
  });

  it("aborts a running background subagent and enqueues one stopped notification", async () => {
    const sessionId = createSessionId("background-control-agent-port");
    const turnId = createTurnId("turn_background_control_agent_port");
    const outputRootDir = await mkdtemp(join(tmpdir(), "pixcode-background-control-agent-port-"));
    const aborted = deferred();
    let abortObserved = false;
    const notifications: string[] = [];
    const notificationOriginMetas: unknown[] = [];
    const notificationArtifactStates: Array<{ exists: boolean; content: string }> = [];
    const emittedEvents: Array<{ type: SessionEventType; payload: unknown }> = [];
    const backgroundCompletedAbortStates: boolean[] = [];
    const registry = new InMemoryRuntimeTaskRegistry();
    const port = createExploreSubagentPort({
      createAgentId: () => "agent_stop",
      emitParentEvent: async (event) => {
        if (event.type === SessionEventType.BackgroundTaskCompleted) {
          backgroundCompletedAbortStates.push(abortObserved);
        }
        emittedEvents.push({ type: event.type, payload: event.payload });
      },
      enqueueParentTaskNotification: (notification) => {
        const outputFile = notification.text.match(/<output-file>([^<]+)<\/output-file>/u)?.[1];
        notificationArtifactStates.push({
          exists: outputFile ? existsSync(outputFile) : false,
          content: outputFile && existsSync(outputFile) ? readFileSync(outputFile, "utf8") : "",
        });
        notifications.push(notification.text);
        notificationOriginMetas.push(notification.originMeta);
      },
      outputRootDir,
      runtimeTaskRegistry: registry,
      async runExploreAgent(request, options) {
        await request.onSessionReady?.();
        return await new Promise((_, reject) => {
          options?.signal?.addEventListener(
            "abort",
            () => {
              abortObserved = true;
              aborted.resolve();
              reject(options.signal?.reason ?? new Error("aborted"));
            },
            { once: true },
          );
        });
      },
    });

    try {
      await port.start?.({
        agentType: "general-purpose",
        description: "Stop me",
        parentToolCallId: "tool_agent_stop",
        prompt: "Wait until stopped",
        sessionId,
        trace: {
          traceId: "trace_background_control_agent_port",
          spanId: "span_background_control_agent_port",
          sessionId,
          turnId,
        },
        turnId,
        workingDirectory: outputRootDir,
        workspaceRoot: outputRootDir,
      });

      const stopped = await port.stopTask?.("agent_stop", { initiator: "model" });
      await aborted.promise;

      expect(stopped).toMatchObject({
        status: "killed",
        taskId: "agent_stop",
      });
      expect(registry.get("agent_stop")).toMatchObject({
        notified: true,
        status: "killed",
      });
      expect(notifications).toHaveLength(1);
      expect(notifications[0]).toContain("<status>killed</status>");
      // TaskStop incoming stopper entry notification; killed notification without usage.
      expect(notifications[0]).toContain('<summary>Agent "Stop me" was stopped by PixCode</summary>');
      expect(notifications[0]).not.toContain("<usage>");
      // The final state is issued with the originMeta structure; killed does not have an error.
      expect(notificationOriginMetas).toEqual([
        {
          backgroundSource: "subagent",
          title: "Stop me",
          workId: "agent_stop",
          subagentResult: { status: "killed" },
        },
      ]);
      expect(notificationArtifactStates).toEqual([
        expect.objectContaining({
          exists: true,
          content: expect.stringContaining("Background agent task stopped."),
        }),
      ]);
      expect(backgroundCompletedAbortStates).toEqual([true]);
      expect(
        emittedEvents.filter((event) => event.type === SessionEventType.BackgroundTaskCompleted),
      ).toHaveLength(1);
    } finally {
      await rm(outputRootDir, { force: true, recursive: true });
    }
  });

  // Stopper full link: stop entry → runtime.stopBackgroundTask → subagent stopTask → killed notification summary.
  it.each([
    { initiator: "model", summary: "was stopped by PixCode" },
    { initiator: "user", summary: "was stopped by user" },
  ])(
    "carries the $initiator stop initiator from the stop entry into the killed notification",
    async ({ initiator, summary }) => {
      const sessionId = createSessionId(`background-control-agent-initiator-${initiator}`);
      const turnId = createTurnId(`turn_background_control_agent_initiator_${initiator}`);
      const outputRootDir = await mkdtemp(
        join(tmpdir(), "pixcode-background-control-agent-initiator-"),
      );
      const aborted = deferred();
      const notifications: string[] = [];
      const registry = new InMemoryRuntimeTaskRegistry();
      const port = createExploreSubagentPort({
        createAgentId: () => "agent_initiator",
        emitParentEvent: async () => {},
        enqueueParentTaskNotification: (notification) => {
          notifications.push(notification.text);
        },
        outputRootDir,
        runtimeTaskRegistry: registry,
        async runExploreAgent(request, options) {
          await request.onSessionReady?.();
          return await new Promise((_, reject) => {
            options?.signal?.addEventListener(
              "abort",
              () => {
                aborted.resolve();
                reject(options.signal?.reason ?? new Error("aborted"));
              },
              { once: true },
            );
          });
        },
      });
      const runtime = createTestAgentRuntime(
        sessionId,
        { mode: "build" },
        {
          eventStore: createTestSessionEventStore(),
          runtimeTaskRegistry: registry,
          subagentPort: port,
        },
      );

      try {
        await port.start?.({
          agentType: "general-purpose",
          description: "Stop me",
          parentToolCallId: "tool_agent_initiator",
          prompt: "Wait until stopped",
          sessionId,
          trace: {
            traceId: "trace_background_control_agent_initiator",
            spanId: "span_background_control_agent_initiator",
            sessionId,
            turnId,
          },
          turnId,
          workingDirectory: outputRootDir,
          workspaceRoot: outputRootDir,
        });

        if (initiator === "model") {
          // Model entry: TaskStop uses the same binding that the runtime hands over to the tool execution context.
          await taskStopToolEntry.handler({ task_id: "agent_initiator" }, {
            backgroundTaskControlPort: {
              stopBackgroundTask: runtime.stopBackgroundTask.bind(runtime),
            },
            toolCallId: "tool_task_stop",
          } as never);
        } else {
          // App entrance: v4 cancelBackgroundWork calls cancelBackgroundTask.
          await runtime.cancelBackgroundTask("agent_initiator");
        }
        await aborted.promise;

        expect(registry.get("agent_initiator")).toMatchObject({ status: "killed" });
        expect(notifications).toHaveLength(1);
        expect(notifications[0]).toContain(`<summary>Agent "Stop me" ${summary}</summary>`);
      } finally {
        await rm(outputRootDir, { force: true, recursive: true });
      }
    },
  );

  it("cleans up a background subagent when startup event emission fails before run starts", async () => {
    const sessionId = createSessionId("background-control-agent-startup-failure");
    const turnId = createTurnId("turn_background_control_agent_startup_failure");
    const outputRootDir = await mkdtemp(
      join(tmpdir(), "pixcode-background-control-agent-startup-failure-"),
    );
    const registry = new InMemoryRuntimeTaskRegistry();
    let runCalled = false;
    const port = createExploreSubagentPort({
      createAgentId: () => "agent_startup_fail",
      emitParentEvent: async (event) => {
        if (event.type === SessionEventType.SubagentSpawned) {
          throw new Error("spawn event failed");
        }
      },
      enqueueParentTaskNotification: () => {},
      outputRootDir,
      runtimeTaskRegistry: registry,
      async runExploreAgent(request) {
        runCalled = true;
        await request.onSessionReady?.();
        throw new Error("run should not be called");
      },
    });

    try {
      await expect(
        port.start?.({
          agentType: "general-purpose",
          description: "Fail before run",
          parentToolCallId: "tool_agent_startup_fail",
          prompt: "This should not start",
          sessionId,
          trace: {
            traceId: "trace_background_control_agent_startup_failure",
            spanId: "span_background_control_agent_startup_failure",
            sessionId,
            turnId,
          },
          turnId,
          workingDirectory: outputRootDir,
          workspaceRoot: outputRootDir,
        }),
      ).rejects.toThrow("spawn event failed");

      expect(runCalled).toBe(true);
      expect(registry.get("agent_startup_fail")).toBeUndefined();
    } finally {
      await rm(outputRootDir, { force: true, recursive: true });
    }
  });

  it("keeps a stopped background subagent terminal even when notification enqueue fails", async () => {
    const sessionId = createSessionId("background-control-agent-stop-finalize-failure");
    const turnId = createTurnId("turn_background_control_agent_stop_final_failure");
    const outputRootDir = await mkdtemp(
      join(tmpdir(), "pixcode-background-control-agent-stop-finalize-failure-"),
    );
    const aborted = deferred();
    let abortObserved = false;
    const registry = new InMemoryRuntimeTaskRegistry();
    const events: SessionEvent[] = [];
    const port = createExploreSubagentPort({
      createAgentId: () => "agent_stop_finalize_fail",
      emitParentEvent: async (event) => {
        events.push(event);
      },
      enqueueParentTaskNotification: () => {
        throw new Error("enqueue failed");
      },
      outputRootDir,
      runtimeTaskRegistry: registry,
      async runExploreAgent(request, options) {
        await request.onSessionReady?.();
        return await new Promise((_, reject) => {
          options?.signal?.addEventListener(
            "abort",
            () => {
              abortObserved = true;
              aborted.resolve();
              reject(options.signal?.reason ?? new Error("aborted"));
            },
            { once: true },
          );
        });
      },
    });

    try {
      await port.start?.({
        agentType: "general-purpose",
        description: "Stop finalize failure",
        parentToolCallId: "tool_agent_stop_finalize_fail",
        prompt: "Wait until stopped",
        sessionId,
        trace: {
          traceId: "trace_background_control_agent_stop_final_failure",
          spanId: "span_background_control_agent_stop_final_failure",
          sessionId,
          turnId,
        },
        turnId,
        workingDirectory: outputRootDir,
        workspaceRoot: outputRootDir,
      });

      await expect(port.stopTask?.("agent_stop_finalize_fail")).rejects.toThrow(
        "stopped notification was not enqueued",
      );

      expect(abortObserved).toBe(true);
      expect(registry.get("agent_stop_finalize_fail")).toMatchObject({
        status: "killed",
      });
      expect(
        events.filter((event) => event.type === SessionEventType.BackgroundTaskCompleted),
      ).toHaveLength(1);
      expect(events.filter((event) => event.type === SessionEventType.SubagentStopped)).toEqual([
        expect.objectContaining({
          payload: expect.objectContaining({
            executionId: registry.get("agent_stop_finalize_fail")?.executionId,
            status: "stopped",
          }),
        }),
      ]);
    } finally {
      await rm(outputRootDir, { force: true, recursive: true });
    }
  });

  it.each([
    { background: false, blockedArtifact: "output.txt" },
    { background: false, blockedArtifact: "metadata.json" },
    { background: true, blockedArtifact: "output.txt" },
    { background: true, blockedArtifact: "metadata.json" },
  ])(
    "publishes stopped lifecycle after $blockedArtifact write failure (background=$background)",
    async ({ background, blockedArtifact }) => {
      const sessionId = createSessionId("agent-stop-artifact-failure");
      const turnId = createTurnId("turn_agent_stop_artifact_failure");
      const outputRootDir = await mkdtemp(join(tmpdir(), "pixcode-agent-stop-artifact-failure-"));
      const registry = new InMemoryRuntimeTaskRegistry();
      const events: SessionEvent[] = [];
      const notifications: string[] = [];
      let abortObserved = false;
      const port = createExploreSubagentPort({
        createAgentId: () => "agent_stop_artifact_failure",
        emitParentEvent: async (event) => {
          events.push(event);
        },
        enqueueParentTaskNotification: (notification) => {
          notifications.push(notification.text);
        },
        outputRootDir,
        runtimeTaskRegistry: registry,
        async runExploreAgent(request, options) {
          await request.onSessionReady?.();
          return await new Promise((_, reject) => {
            const onAbort = () => {
              abortObserved = true;
              reject(options?.signal?.reason);
            };
            if (options?.signal?.aborted) onAbort();
            else options?.signal?.addEventListener("abort", onAbort, { once: true });
          });
        },
      });
      try {
        const request = {
          agentType: "general-purpose",
          description: "Stop with failed artifact write",
          parentToolCallId: "tool_stop_artifact_failure",
          prompt: "Wait until stopped",
          sessionId,
          trace: {
            traceId: "trace_stop_artifact_failure",
            spanId: "span_stop_artifact_failure",
            sessionId,
            turnId,
          },
          turnId,
          workingDirectory: outputRootDir,
          workspaceRoot: outputRootDir,
        };
        const running = background ? undefined : port.run(request);
        const foregroundResult = running?.catch((error: unknown) => error);
        if (background) await port.start?.(request);
        else
          await waitForCondition(() =>
            events.some((event) => event.type === SessionEventType.SubagentSpawned),
          );
        const task = registry.get("agent_stop_artifact_failure")!;
        const blockedPath = join(dirname(task.outputFile!), blockedArtifact);
        await rm(blockedPath, { force: true });
        await mkdir(blockedPath);
        await expect(
          port.stopTask?.(task.taskId, {
            expectedExecutionId: task.executionId,
            initiator: "user",
          }),
        ).rejects.toMatchObject({ path: blockedPath });
        expect(abortObserved).toBe(true);
        expect(registry.get(task.taskId)?.status).toBe("killed");
        expect(events.filter((event) => event.type === SessionEventType.SubagentStopped)).toEqual([
          expect.objectContaining({
            payload: expect.objectContaining({
              childSessionId: task.childSessionId,
              executionId: task.executionId,
              status: "stopped",
            }),
          }),
        ]);
        expect(
          events.filter((event) => event.type === SessionEventType.BackgroundTaskCompleted),
        ).toHaveLength(background ? 1 : 0);
        expect(notifications).toHaveLength(background ? 1 : 0);
        if (foregroundResult)
          expect(await foregroundResult).toMatchObject({ type: CoreErrorType.ToolCancelled });
        const eventCount = events.length;
        await expect(
          port.stopTask?.(task.taskId, { expectedExecutionId: task.executionId }),
        ).resolves.toBeUndefined();
        expect(events).toHaveLength(eventCount);
      } finally {
        await port.close?.();
        await rm(outputRootDir, { force: true, recursive: true });
      }
    },
  );

  it("aborts a SendMessage-resumed background subagent when it is stopped", async () => {
    const sessionId = createSessionId("background-control-agent-resume");
    const turnId = createTurnId("turn_background_control_agent_resume");
    const childSessionId = createSessionId("subagent_agent_resume");
    const outputRootDir = await mkdtemp(join(tmpdir(), "pixcode-background-control-agent-resume-"));
    const agentOutputDir = join(outputRootDir, sessionId, "agent_resume");
    const aborted = deferred();
    const parentEvents: SessionEvent[] = [];
    const registry = new InMemoryRuntimeTaskRegistry();
    registry.register({
      agentId: "agent_resume",
      agentType: "general-purpose",
      childSessionId,
      description: "Resume me",
      isBackgrounded: true,
      parentSessionId: sessionId,
      parentToolCallId: "tool_agent_resume",
      prompt: "Original prompt",
      startedAt: new Date(0),
      status: "completed",
      taskId: "agent_resume",
      taskType: "local_agent",
      traceContext: {
        traceId: "trace_background_control_agent_resume",
        spanId: "span_background_control_agent_resume",
        sessionId,
        turnId,
      },
      turnId,
      type: "local_agent",
    } as never);
    const port = createExploreSubagentPort({
      createAgentId: () => "unused_agent_id",
      emitParentEvent: async (event) => {
        parentEvents.push(event);
      },
      enqueueParentTaskNotification: () => {},
      outputRootDir,
      runtimeTaskRegistry: registry,
      async runExploreAgent(request, options) {
        await request.onSessionReady?.();
        return await new Promise((_, reject) => {
          options?.signal?.addEventListener(
            "abort",
            () => {
              aborted.resolve();
              reject(options.signal?.reason ?? new Error("aborted"));
            },
            { once: true },
          );
        });
      },
    });

    try {
      const result = await port.sendMessage?.({
        message: "Continue in background",
        parentToolCallId: "tool_agent_resume_send",
        sessionId,
        summary: "Continue resumed work",
        to: "agent_resume",
        trace: {
          traceId: "trace_background_control_agent_resume_send",
          spanId: "span_background_control_agent_resume_send",
          sessionId,
          turnId,
        },
        turnId,
        workingDirectory: outputRootDir,
        workspaceRoot: outputRootDir,
      });

      expect(result).toMatchObject({
        agentId: "agent_resume",
        delivery: "resumed_background",
        message: `Agent "agent_resume" was stopped (completed); resumed it in the background with your message. You'll be notified when it finishes. Output: ${join(agentOutputDir, "output.txt")}`,
        outputFile: join(agentOutputDir, "output.txt"),
        status: "success",
        taskId: "agent_resume",
      });
      const resumedStartEvents = parentEvents.filter(
        (event) =>
          event.type === SessionEventType.SubagentSpawned ||
          event.type === SessionEventType.BackgroundTaskStarted,
      );
      expect(resumedStartEvents.map((event) => event.type)).toEqual([
        SessionEventType.SubagentSpawned,
      ]);
      expect(resumedStartEvents[0]?.payload).toMatchObject({
        agentId: "agent_resume",
        background: true,
        childSessionId,
        resumed: true,
        status: "running",
      });

      const stopped = await port.stopTask?.("agent_resume");
      await Promise.race([
        aborted.promise,
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("resumed subagent was not aborted")), 100),
        ),
      ]);

      expect(stopped).toMatchObject({
        status: "killed",
        taskId: "agent_resume",
      });
      expect(registry.get("agent_resume")).toMatchObject({
        status: "killed",
      });
    } finally {
      await rm(outputRootDir, { force: true, recursive: true });
    }
  });

  it("rejects a stale execution token after SendMessage resumes the same taskId", async () => {
    const sessionId = createSessionId("background-control-agent-stale-stop");
    const turnId = createTurnId("turn_background_control_agent_stale_stop");
    const outputRootDir = await mkdtemp(join(tmpdir(), "pixcode-agent-stale-stop-"));
    const registry = new InMemoryRuntimeTaskRegistry();
    const notifications: string[] = [];
    const events: SessionEvent[] = [];
    const port = createExploreSubagentPort({
      createAgentId: () => "agent_stale_stop",
      emitParentEvent: async (event) => {
        events.push(event);
      },
      enqueueParentTaskNotification: (notification) => {
        notifications.push(notification.text);
      },
      outputRootDir,
      runtimeTaskRegistry: registry,
      async runExploreAgent(request, options) {
        await request.onSessionReady?.();
        return await new Promise((_, reject) => {
          options?.signal?.addEventListener("abort", () => reject(options.signal?.reason), {
            once: true,
          });
        });
      },
    });
    const trace = {
      traceId: "trace_agent_stale_stop",
      spanId: "span_agent_stale_stop",
      sessionId,
      turnId,
    };
    try {
      await port.start?.({
        agentType: "general-purpose",
        description: "Stop old generation",
        parentToolCallId: "tool_stale",
        prompt: "Wait",
        sessionId,
        trace,
        turnId,
        workingDirectory: outputRootDir,
        workspaceRoot: outputRootDir,
      });
      const firstExecutionId = (
        registry.get("agent_stale_stop") as { executionId?: string } | undefined
      )?.executionId;
      expect(firstExecutionId).toBeTruthy();
      await port.stopTask?.("agent_stale_stop", { expectedExecutionId: firstExecutionId });
      await waitForCondition(() => registry.get("agent_stale_stop")?.status === "killed");
      const sent = await port.sendMessage?.({
        to: "agent_stale_stop",
        message: "Continue",
        parentToolCallId: "tool_resume",
        sessionId,
        trace,
        turnId,
        workingDirectory: outputRootDir,
        workspaceRoot: outputRootDir,
      });
      expect(sent?.delivery).toBe("resumed_background");
      const secondExecutionId = (
        registry.get("agent_stale_stop") as { executionId?: string } | undefined
      )?.executionId;
      expect(secondExecutionId).toBeTruthy();
      expect(secondExecutionId).not.toBe(firstExecutionId);
      const oldStop = await port.stopTask?.("agent_stale_stop", {
        expectedExecutionId: firstExecutionId,
      });
      expect(oldStop).toBeUndefined();
      expect(registry.get("agent_stale_stop")?.status).toBe("running");
      expect(notifications).toHaveLength(1);
      await port.stopTask?.("agent_stale_stop", { expectedExecutionId: secondExecutionId });
      await waitForCondition(() => registry.get("agent_stale_stop")?.status === "killed");
      expect(notifications).toHaveLength(2);
      expect(
        events.filter((event) => event.type === SessionEventType.SubagentSpawned),
      ).toHaveLength(2);
    } finally {
      await port.close?.();
      await rm(outputRootDir, { force: true, recursive: true });
    }
  });

  it("stops a foreground child without a background notification or failed overwrite", async () => {
    const sessionId = createSessionId("foreground-control-agent-stop");
    const turnId = createTurnId("turn_foreground_control_agent_stop");
    const outputRootDir = await mkdtemp(join(tmpdir(), "pixcode-foreground-control-agent-"));
    const registry = new InMemoryRuntimeTaskRegistry();
    const notifications: string[] = [];
    const events: SessionEvent[] = [];
    const port = createExploreSubagentPort({
      createAgentId: () => "agent_foreground_stop",
      emitParentEvent: async (event) => {
        events.push(event);
      },
      enqueueParentTaskNotification: (notification) => {
        notifications.push(notification.text);
      },
      outputRootDir,
      runtimeTaskRegistry: registry,
      async runExploreAgent(request, options) {
        await request.onSessionReady?.();
        return await new Promise((_, reject) => {
          options?.signal?.addEventListener("abort", () => reject(options.signal?.reason), {
            once: true,
          });
        });
      },
    });
    const trace = {
      traceId: "trace_foreground_stop",
      spanId: "span_foreground_stop",
      sessionId,
      turnId,
    };
    try {
      const running = port.run({
        agentType: "general-purpose",
        description: "Stop foreground",
        parentToolCallId: "tool_foreground",
        prompt: "Wait",
        sessionId,
        trace,
        turnId,
        workingDirectory: outputRootDir,
        workspaceRoot: outputRootDir,
      });
      await waitForCondition(() =>
        events.some((event) => event.type === SessionEventType.SubagentSpawned),
      );
      const executionId = (
        registry.get("agent_foreground_stop") as { executionId?: string } | undefined
      )?.executionId;
      expect(executionId).toBeTruthy();
      await port.stopTask?.("agent_foreground_stop", { expectedExecutionId: executionId });
      await expect(running).rejects.toMatchObject({ type: CoreErrorType.ToolCancelled });
      expect(registry.get("agent_foreground_stop")?.status).toBe("killed");
      expect(notifications).toEqual([]);
      expect(
        events.filter((event) => event.type === SessionEventType.SubagentStopped),
      ).toHaveLength(1);
    } finally {
      await port.close?.();
      await rm(outputRootDir, { force: true, recursive: true });
    }
  });

  it("lets the parent turn continue after a foreground Agent tool is stopped", async () => {
    const sessionId = createSessionId("foreground-stop-parent-continues");
    const outputRootDir = await mkdtemp(join(tmpdir(), "pixcode-foreground-stop-turn-"));
    const registry = new InMemoryRuntimeTaskRegistry();
    const events: SessionEvent[] = [];
    let parentRequests = 0;
    const port = createExploreSubagentPort({
      createAgentId: () => "agent_parent_continues",
      emitParentEvent: async (event) => {
        events.push(event);
      },
      outputRootDir,
      runtimeTaskRegistry: registry,
      async runExploreAgent(request, options) {
        await request.onSessionReady?.();
        return await new Promise((_, reject) => {
          options?.signal?.addEventListener("abort", () => reject(options.signal?.reason), {
            once: true,
          });
        });
      },
    });
    const runtime = createTestAgentRuntime(
      sessionId,
      {
        mode: "yolo",
        modelSelection: {
          providerId: createModelProviderId("provider-test"),
          modelId: createModelId("parent-model"),
        },
        workingDirectory: outputRootDir,
        // This use case stops the foreground Agent and turns off the "Agent is always in the background" switch (07-subagent.md "PixCode Current Implementation").
        subagents: { alwaysBackground: false },
      },
      {
        eventStore: createTestSessionEventStore(),
        runtimeTaskRegistry: registry,
        subagentPort: port,
        modelFactory: createTestModelFactory({
          async generateText() {
            parentRequests++;
            return parentRequests === 1
              ? {
                  finishReason: "tool-calls",
                  text: "",
                  toolCalls: [
                    {
                      id: "call_parent_agent_stop",
                      name: "Agent",
                      input: {
                        description: "Stop child only",
                        prompt: "Wait for stop",
                        subagent_type: "general-purpose",
                      },
                    },
                  ],
                  usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
                }
              : {
                  finishReason: "stop",
                  text: "Parent continued",
                  usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
                };
          },
        } as never),
      },
    );
    try {
      const turn = runtime.executeTurn("Stop this child, then continue");
      await waitForCondition(() =>
        events.some((event) => event.type === SessionEventType.SubagentSpawned),
      );
      const executionId = registry.get("agent_parent_continues")?.executionId;
      expect(executionId).toBeTruthy();
      await runtime.stopBackgroundTask("agent_parent_continues", {
        expectedExecutionId: executionId,
        initiator: "user",
        strict: true,
      });
      const result = await turn;
      expect(result).toMatchObject({ response: "Parent continued" });
      expect(parentRequests).toBe(2);
      expect(registry.get("agent_parent_continues")?.status).toBe("killed");
      expect(
        events.filter((event) => event.type === SessionEventType.SubagentStopped),
      ).toHaveLength(1);
    } finally {
      await port.close?.();
      await rm(outputRootDir, { force: true, recursive: true });
    }
  });

  it("keeps the first terminal decision when background completion races with stop", async () => {
    const sessionId = createSessionId("background-stop-completion-race");
    const turnId = createTurnId("turn_background_stop_completion_race");
    const outputRootDir = await mkdtemp(join(tmpdir(), "pixcode-stop-completion-race-"));
    const releaseCompletion = deferred<{
      response: string;
      traceId: string;
      events: SessionEvent[];
    }>();
    const registry = new InMemoryRuntimeTaskRegistry();
    const notifications: string[] = [];
    const events: SessionEvent[] = [];
    const port = createExploreSubagentPort({
      createAgentId: () => "agent_completion_race",
      emitParentEvent: async (event) => {
        events.push(event);
      },
      enqueueParentTaskNotification: (notification) => {
        notifications.push(notification.text);
      },
      outputRootDir,
      runtimeTaskRegistry: registry,
      async runExploreAgent(request) {
        await request.onSessionReady?.();
        return releaseCompletion.promise;
      },
    });
    try {
      await port.start?.({
        agentType: "general-purpose",
        description: "Stop completion race",
        parentToolCallId: "tool_completion_race",
        prompt: "Wait",
        sessionId,
        trace: {
          traceId: "trace_completion_race",
          spanId: "span_completion_race",
          sessionId,
          turnId,
        },
        turnId,
        workingDirectory: outputRootDir,
        workspaceRoot: outputRootDir,
      });
      const executionId = registry.get("agent_completion_race")?.executionId;
      await port.stopTask?.("agent_completion_race", { expectedExecutionId: executionId });
      releaseCompletion.resolve({
        response: "late success",
        traceId: "trace_completion_race",
        events: [],
      });
      await port.close?.();
      expect(registry.get("agent_completion_race")?.status).toBe("killed");
      expect(notifications).toHaveLength(1);
      expect(
        events.filter((event) => event.type === SessionEventType.SubagentStopped),
      ).toHaveLength(1);
    } finally {
      releaseCompletion.resolve({
        response: "late success",
        traceId: "trace_completion_race",
        events: [],
      });
      await port.close?.();
      await rm(outputRootDir, { force: true, recursive: true });
    }
  });

  it("does not overwrite a terminal runtime task when a late tracker snapshot arrives", () => {
    const runtimeTaskRegistry = new InMemoryRuntimeTaskRegistry();
    runtimeTaskRegistry.register({
      agentId: "bash_race",
      agentType: "local_bash",
      description: "sleep 30",
      isBackgrounded: true,
      startedAt: new Date(0),
      status: "killed",
      taskId: "bash_race",
      taskType: "local_bash",
      type: "local_bash",
    } as never);

    updateRuntimeBackgroundTask(
      { runtimeTaskRegistry } as never,
      {
        id: "tool_bash_race",
        input: { command: "sleep 30" },
        name: "Bash",
      } as never,
      "bash_race",
      "completed",
      {
        taskId: "bash_race",
        status: "completed",
        startedAt: new Date(0),
        completedAt: new Date(1),
        stdoutTail: "done",
      },
    );

    expect(runtimeTaskRegistry.get("bash_race")).toMatchObject({
      status: "killed",
    });
    expect(runtimeTaskRegistry.get("bash_race")).not.toHaveProperty("stdoutTail");
  });

  /**
   * The projection of TaskOutput only reads the registry entry (dwf never writes outputFile), so the product must be in the final state
   * When updating, it falls on the entry. The following points pinpoint "what to save, when to save, and never use undefined to clear existing values."
   */
  describe("The dwf run product falls on the registry entry", () => {
    const CREATE_WORKFLOW_CALL = {
      id: "tool_dwf_result",
      input: { script: "return 1;" },
      name: "CreateWorkflow",
    };

    function registryWithDwfRun(): InMemoryRuntimeTaskRegistry {
      const registry = new InMemoryRuntimeTaskRegistry();
      registry.register({
        agentId: "dwfrun-result",
        agentType: "local_dynamic_workflow",
        description: "Dynamic workflow run",
        isBackgrounded: true,
        startedAt: new Date(0),
        status: "running",
        taskId: "dwfrun-result",
        taskType: "local_dynamic_workflow",
        type: "local_dynamic_workflow",
      } as never);
      return registry;
    }

    function update(
      registry: InMemoryRuntimeTaskRegistry,
      status: string,
      snapshot: Record<string, unknown>,
    ): void {
      updateRuntimeBackgroundTask(
        { runtimeTaskRegistry: registry } as never,
        CREATE_WORKFLOW_CALL as never,
        "dwfrun-result",
        status,
        snapshot as never,
      );
    }

    it("The final string product is stored as resultText", () => {
      const registry = registryWithDwfRun();
      update(registry, "completed", {
        taskId: "dwfrun-result",
        status: "completed",
        output: "the final answer",
      });

      expect(registry.get("dwfrun-result")?.resultText).toBe("the final answer");
    });

    it("The final object product is stored as pretty JSON", () => {
      const registry = registryWithDwfRun();
      update(registry, "completed", {
        taskId: "dwfrun-result",
        status: "completed",
        output: { report: "done" },
      });

      expect(registry.get("dwfrun-result")?.resultText).toBe(
        JSON.stringify({ report: "done" }, null, 2),
      );
    });

    it("The snapshot in the middle of running does not write resultText", () => {
      const registry = registryWithDwfRun();
      update(registry, "running", {
        taskId: "dwfrun-result",
        status: "running",
        output: "not settled yet",
      });

      expect(registry.get("dwfrun-result")?.resultText).toBeUndefined();
    });

    it("If the final state of the product is absent, do not write resultText", () => {
      const registry = registryWithDwfRun();
      update(registry, "completed", { taskId: "dwfrun-result", status: "completed" });

      expect(registry.get("dwfrun-result")?.resultText).toBeUndefined();
    });

    // undefined Never clear existing values: an update without a product should not erase previously saved products.
    it("Existing resultText will not be cleared by product-absent updates", () => {
      const registry = registryWithDwfRun();
      registry.update("dwfrun-result", (current) => ({
        ...current,
        resultText: "already captured",
      }));
      update(registry, "running", { taskId: "dwfrun-result", status: "running" });

      expect(registry.get("dwfrun-result")?.resultText).toBe("already captured");
    });

    it("The final state of legacy Workflow does not write resultText (its contract is not changed)", () => {
      const registry = new InMemoryRuntimeTaskRegistry();
      registry.register({
        agentId: "wfrun-legacy",
        agentType: "local_workflow",
        description: "Workflow background task",
        isBackgrounded: true,
        startedAt: new Date(0),
        status: "running",
        taskId: "wfrun-legacy",
        taskType: "local_workflow",
        type: "local_workflow",
      } as never);

      updateRuntimeBackgroundTask(
        { runtimeTaskRegistry: registry } as never,
        { id: "tool_wf_legacy", input: { scriptPath: "w.ts" }, name: "Workflow" } as never,
        "wfrun-legacy",
        "completed",
        { runId: "wfrun-legacy", status: "completed", output: { response: "legacy" } } as never,
      );

      expect(registry.get("wfrun-legacy")?.resultText).toBeUndefined();
    });
  });

  it("emits non-cancellable terminal background task events", async () => {
    const sessionId = createSessionId("background-control-terminal-cancellable");
    const turnId = createTurnId("turn_background_control_terminal_cancellable");
    const events: Array<{ type: SessionEventType; payload: unknown }> = [];
    const tracker = new BackgroundTaskTracker({
      emitEvent: async (event) => {
        events.push({ type: event.type, payload: event.payload });
      },
      executionPort: {
        async run() {
          throw new Error("run should not be called");
        },
        async cancelBackgroundTask() {
          throw new Error("cancelBackgroundTask should not be called");
        },
        async waitForBackgroundTask() {
          return {
            taskId: "bash_terminal_cancellable",
            status: "completed",
            startedAt: new Date(0),
            completedAt: new Date(1),
            stdoutTail: "done",
          };
        },
      },
      getWorkingDirectory: () => "/tmp",
      getWorkspaceRoot: () => "/tmp",
      readFileState: new Map(),
      runtimeScope: "main",
      sessionId,
    } as never);

    await tracker.trackBackgroundTask(
      {
        id: "tool_bash_terminal_cancellable",
        input: { command: "echo done" },
        name: "Bash",
      } as never,
      {
        backgroundTaskId: "bash_terminal_cancellable",
        status: "backgrounded",
      },
      {
        traceId: "trace_background_control_terminal_cancellable",
        spanId: "span_background_control_terminal_cancellable",
        sessionId,
        turnId,
      },
      turnId,
    );

    await waitForCondition(() =>
      events.some((event) => event.type === SessionEventType.BackgroundTaskCompleted),
    );

    const completed = events.find(
      (event) => event.type === SessionEventType.BackgroundTaskCompleted,
    );
    expect(completed?.payload).toMatchObject({
      cancellable: false,
      status: "completed",
      taskId: "bash_terminal_cancellable",
    });
  });

  it("logs pid, exit code and duration of a background Bash process with its toolCallId", async () => {
    const sessionId = createSessionId("background-control-terminal-log");
    const turnId = createTurnId("turn_background_control_terminal_log");
    const logs: Array<{ message: string; context: Record<string, unknown> }> = [];
    const tracker = new BackgroundTaskTracker({
      emitEvent: async () => {},
      executionPort: {
        async run() {
          throw new Error("run should not be called");
        },
        async waitForBackgroundTask() {
          return {
            taskId: "bash_terminal_log",
            status: "failed",
            startedAt: new Date(0),
            completedAt: new Date(2_000),
            pid: 5824,
            result: {
              status: "failed",
              exitCode: 137,
              signal: "SIGKILL",
              durationMs: 2_000,
              pid: 5824,
            },
          };
        },
      },
      getWorkingDirectory: () => "/tmp",
      getWorkspaceRoot: () => "/tmp",
      logger: {
        info: (message: string, context?: Record<string, unknown>) =>
          logs.push({ message, context: context ?? {} }),
      },
      readFileState: new Map(),
      runtimeScope: "main",
      sessionId,
    } as never);

    await tracker.trackBackgroundTask(
      { id: "tool_bash_terminal_log", input: { command: "python big.py" }, name: "Bash" } as never,
      { backgroundTaskId: "bash_terminal_log", status: "backgrounded" },
      { traceId: "trace_terminal_log", spanId: "span_terminal_log", sessionId, turnId },
      turnId,
    );

    await waitForCondition(() =>
      logs.some((entry) => entry.context.event === "background_task.tracking.terminal"),
    );
    expect(
      logs.find((entry) => entry.context.event === "background_task.tracking.terminal")?.context,
    ).toMatchObject({
      durationMs: 2_000,
      exitCode: 137,
      pid: 5824,
      signal: "SIGKILL",
      taskId: "bash_terminal_log",
      toolCallId: "tool_bash_terminal_log",
    });
  });

  it.each([
    { settledBeforeTracking: true, expected: [] },
    { settledBeforeTracking: false, expected: [SessionEventType.BackgroundTaskStarted] },
  ])(
    "writes BackgroundTaskStarted for an Agent launch only while the runner has not settled it (settled first: $settledBeforeTracking)",
    async ({ settledBeforeTracking, expected }) => {
      const sessionId = createSessionId(
        `background-control-agent-settled-${settledBeforeTracking}`,
      );
      const turnId = createTurnId(`turn_background_control_agent_settled_${settledBeforeTracking}`);
      const runtimeTaskRegistry = new InMemoryRuntimeTaskRegistry();
      runtimeTaskRegistry.register({
        agentId: "agent_settled",
        agentType: "general-purpose",
        description: "research",
        isBackgrounded: true,
        outputFile: "/tmp/agent_settled/output.txt",
        parentToolCallId: "tool_agent_settled",
        startedAt: new Date(0),
        status: "running",
        taskId: "agent_settled",
        taskType: "local_agent",
        type: "local_agent",
      } as never);
      // The runner closes: changes to the final state and sends a notification (its own BackgroundTaskCompleted does not go through the tracker).
      const settle = () =>
        runtimeTaskRegistry.update("agent_settled", (task) => ({
          ...task,
          completedAt: new Date(1),
          notified: true,
          status: "completed",
        }));
      // The transition to the background occurs almost simultaneously with the end of the child: the runner has closed before the tracker starts tracking.
      if (settledBeforeTracking) settle();
      const events: SessionEventType[] = [];
      const tracker = new BackgroundTaskTracker({
        emitEvent: async (event) => {
          events.push(event.type);
          // Normal sequence: runner stops after Started writes.
          if (event.type === SessionEventType.BackgroundTaskStarted) settle();
        },
        getWorkingDirectory: () => "/tmp",
        getWorkspaceRoot: () => "/tmp",
        readFileState: new Map(),
        runtimeScope: "main",
        runtimeTaskRegistry,
        sessionId,
        subagentPort: {
          getTask: async (taskId: string) => runtimeTaskRegistry.get(taskId),
        },
      } as never);

      await tracker.trackBackgroundTask(
        {
          id: "tool_agent_settled",
          input: { description: "research", prompt: "research" },
          name: "Agent",
        } as never,
        { agentId: "agent_settled", status: "async_launched" },
        {
          traceId: "trace_background_control_agent_settled",
          spanId: "span_background_control_agent_settled",
          sessionId,
          turnId,
        },
        turnId,
      );

      // In both sequences, completion events and notifications are only sent by the runner; the tracker stops when it reads the notified final state and does not write any events.
      expect(events).toEqual(expected);
    },
  );

  it("does not write BackgroundTaskStarted after a run_in_background Agent whose child already finished", async () => {
    const sessionId = createSessionId("background-control-agent-finished-before-tracking");
    const eventStore = createTestSessionEventStore();
    const settled = deferred();
    // The Agent's ToolCallResult writing waits until the runner finishes writing BackgroundTaskCompleted before returning: the child ends before the tracker starts tracking.
    const gatedEventStore = new Proxy(eventStore, {
      get(target, property, receiver) {
        if (property === "append") {
          return async (event: SessionEvent) => {
            const stored = await target.append(event);
            if (event.type === SessionEventType.BackgroundTaskCompleted) settled.resolve();
            if (
              event.type === SessionEventType.ToolCallResult &&
              (event.payload as { toolCallId?: string }).toolCallId === "call_background_agent"
            )
              await settled.promise;
            return stored;
          };
        }
        const value = Reflect.get(target, property, receiver);
        return typeof value === "function" ? value.bind(target) : value;
      },
    }) as typeof eventStore;
    let parentCalls = 0;
    const runtime = createTestAgentRuntime(
      sessionId,
      {
        mode: "yolo",
        modelSelection: {
          providerId: createModelProviderId("provider-test"),
          modelId: createModelId("parent-model"),
        },
        titleGeneration: { enabled: false },
        workingDirectory: "/workspace/project",
      },
      {
        eventStore: gatedEventStore,
        modelFactory: createTestModelFactory({
          async generateText(request: any) {
            const usage = { inputTokens: 1, outputTokens: 1, totalTokens: 2 };
            if (!(request.tools ?? []).some((tool: any) => tool.name === "Agent"))
              return { finishReason: "stop", text: "child finished fast", usage };
            parentCalls += 1;
            if (parentCalls > 1) return { finishReason: "stop", text: "parent reply", usage };
            return {
              finishReason: "tool-calls",
              text: "",
              toolCalls: [
                {
                  id: "call_background_agent",
                  name: "Agent",
                  input: {
                    description: "Fast background child",
                    prompt: "Finish at once.",
                    run_in_background: true,
                    subagent_type: "general-purpose",
                  },
                },
              ],
              usage,
            };
          },
        } as never),
      },
    );
    try {
      await runtime.executeTurn("Launch one background agent.");
      await waitForCondition(async () =>
        (await eventStore.getEvents(sessionId)).some(
          (event) => event.type === SessionEventType.BackgroundTaskCompleted,
        ),
      );
      const lifecycle = (await eventStore.getEvents(sessionId))
        .filter(
          (event) =>
            event.type === SessionEventType.BackgroundTaskStarted ||
            event.type === SessionEventType.BackgroundTaskCompleted,
        )
        .map((event) => event.type);
      // The last life cycle event of the background job is completion, and the panel will not stop running.
      expect(lifecycle).toEqual([SessionEventType.BackgroundTaskCompleted]);
    } finally {
      await runtime.close();
    }
  });
});

/**
 * The hard dispatch by tool name of the background life cycle has been changed to table lookup by tool (see docs/dynamic-workflow/presentation.md
 * "Backend life cycle generalization"). This group tests two things: CreateWorkflow is obtained through dynamicWorkflowRunPort
 * Full snapshot/wait/cancel capabilities, and the semantics of existing tools remain unchanged verbatim.
 */
describe("background task per-tool provider lookup", () => {
  interface TrackedRun {
    events: { payload: Record<string, unknown>; type: string }[];
    notifications: { taskId?: string; text: string; toolName?: string; originMeta?: unknown }[];
  }

  async function trackDynamicWorkflowRun(options: {
    getTask?: () => Promise<unknown>;
    input?: Record<string, unknown>;
    launchOutput?: Record<string, unknown>;
    name?: string;
    port?: Record<string, unknown>;
    waitForTask?: () => Promise<unknown>;
  }): Promise<TrackedRun> {
    const sessionId = createSessionId(options.name ?? "dwf-tracker");
    const turnId = createTurnId(options.name ?? "dwf-tracker");
    const events: TrackedRun["events"] = [];
    const notifications: TrackedRun["notifications"] = [];

    const tracker = new BackgroundTaskTracker({
      emitEvent: async (event) => {
        events.push({ payload: event.payload as Record<string, unknown>, type: event.type });
      },
      enqueueBackgroundTaskNotification: (notification) => {
        notifications.push(notification);
        return undefined;
      },
      dynamicWorkflowRunPort:
        options.port ??
        ({
          async submit() {
            throw new Error("submit should not be called by the tracker");
          },
          getTask: options.getTask ?? (async () => ({ status: "running", taskId: "dwfrun-1" })),
          waitForTask:
            options.waitForTask ??
            (async () => ({
              status: "completed",
              taskId: "dwfrun-1",
              output: { response: "workflow answer" },
            })),
          async cancel() {
            return true;
          },
          async listEvents() {
            return [];
          },
        } as never),
      getWorkingDirectory: () => "/tmp",
      getWorkspaceRoot: () => "/tmp",
      readFileState: new Map(),
      runtimeScope: "main",
      sessionId,
    } as never);

    await tracker.trackBackgroundTask(
      {
        id: "tool_create_workflow_1",
        input: options.input ?? { script: 'const r = await agent("a").ask("x");' },
        name: "CreateWorkflow",
      } as never,
      { backgroundTaskId: "dwfrun-1", status: "backgrounded", ...options.launchOutput },
      {
        traceId: `trace_${options.name ?? "dwf-tracker"}`,
        spanId: `span_${options.name ?? "dwf-tracker"}`,
        sessionId,
        turnId,
      },
      turnId,
    );

    return { events, notifications };
  }

  // The fifth dispatch (canCancelBackgroundTask): It determines the cancelability of the started payload.
  // If you don't fix it, the Cancel button on the details page and background panel won't work - the entire cancellation path will be inaccessible.
  it("CreateWorkflow's started payload can be canceled", async () => {
    const { events } = await trackDynamicWorkflowRun({ name: "dwf-cancellable" });

    const started = events.find((event) => event.type === SessionEventType.BackgroundTaskStarted);
    expect(started?.payload).toMatchObject({
      cancellable: true,
      status: "running",
      taskId: "dwfrun-1",
      toolName: "CreateWorkflow",
    });
  });

  // taskKind is the display category (panel grouping and icon). dwf run previously fell into "bash" - a mislabeling of which we are aware.
  // Lifecycle semantics are not affected by it (has been dispatched by per-tool lifecycleProvider), but panels are grouped by it,
  // A run that can be clicked to open the details page and can be canceled is not the same thing as a background shell command.
  it("CreateWorkflow's taskKind is workflow, no longer mislabeled as bash", async () => {
    const { events } = await trackDynamicWorkflowRun({ name: "dwf-task-kind" });

    const started = events.find((event) => event.type === SessionEventType.BackgroundTaskStarted);
    expect((started?.payload as { taskKind?: string }).taskKind).toBe("workflow");
  });

  /**
   * The `description` of the payload is the title of the row in the Workflows partition of the task island (via backgroundWorks.title).
   * The original implementation only recognizes `input.description`, but there is no such key in the input schema of CreateWorkflow.
   * (Only `{name?, script}`, contracts/src/tools/create-workflow.ts), so the panel line returns to toolName
   * Shown as "CreateWorkflow" - each run has the same name. Change to the existing workflowTaskSubject backend chain.
   */
  it("The display name of CreateWorkflow is input.name", async () => {
    const { events } = await trackDynamicWorkflowRun({
      input: { name: "Nightly release audit", script: "" },
      name: "dwf-description-name",
    });

    const started = events.find((event) => event.type === SessionEventType.BackgroundTaskStarted);
    expect(started?.payload).toMatchObject({ description: "Nightly release audit" });
  });

  // When the name is absent, the chain goes to the last link taskId: not undefined, nor toolName.
  // Projection handles the two in the same way (both fallbackName on the UI side), so taskId is acceptable.
  it("When CreateWorkflow has no name, the display name is the taskId instead of the tool name.", async () => {
    const { events } = await trackDynamicWorkflowRun({ name: "dwf-description-fallback" });

    const started = events.find((event) => event.type === SessionEventType.BackgroundTaskStarted);
    expect((started?.payload as { description?: string }).description).toBe("dwfrun-1");
  });

  // Both the snapshot provider and the direct waiter come from the same port: the final state arrives via waitForTask and is closed as completed.
  it("The run is resolved to the final state via the port's snapshot provider and waiter.", async () => {
    const { events } = await trackDynamicWorkflowRun({ name: "dwf-terminal" });

    await waitForCondition(() =>
      events.some((event) => event.type === SessionEventType.BackgroundTaskCompleted),
    );
    const completed = events.find(
      (event) => event.type === SessionEventType.BackgroundTaskCompleted,
    );
    expect(completed?.payload).toMatchObject({ status: "completed", taskId: "dwfrun-1" });
  });

  // Complete notification reuse formatWorkflowTaskNotification with backgroundSource "workflow",
  // This way the main agent's new turn is rendered as a background result header instead of degenerating into a bare model-only message.
  it("The final notification takes the workflow notification format and is marked with backgroundSource", async () => {
    const { events, notifications } = await trackDynamicWorkflowRun({ name: "dwf-notify" });

    await waitForCondition(() =>
      events.some((event) => event.type === SessionEventType.BackgroundTaskCompleted),
    );
    expect(notifications).toHaveLength(1);
    const notification = notifications[0]!;
    expect(notification.taskId).toBe("dwfrun-1");
    expect(notification.toolName).toBe("CreateWorkflow");
    // The shape of formatWorkflowTaskNotification (not the Bash one): summary of workflow wording
    // Add the truncated result.
    expect(notification.text).toContain('<summary>Workflow &quot;dwfrun-1&quot; completed.</summary>');
    expect(notification.text).toContain("workflow answer");
    expect(notification.originMeta).toMatchObject({
      backgroundSource: "workflow",
      workId: "dwfrun-1",
    });
  });

  /**
   * Run product back-posting (desktop actual test bug). The original implementation takes `output.response` according to the output shape of legacy `Workflow`:
   * The dwf product is any top-level return value of the script, recorded without the `response` key → `<result>` is entirely absent;
   * When it is not a record, the `isRecord` doorknob output returns to **launch output**, and its `response` is "run is already in the background.
   * Initiation” stale prose—worse than absence. The following items pin the serialization rules to the "never fallback prose".
   *
   * launchOutput is notified only on the two paths of `lost` (the final path does not transmit it at all), so "no fallback"
   * The only place it can really fail is in the lost use case.
   */
  const LAUNCH_PROSE =
    "The workflow script compiled cleanly and the run started in the background with ID: dwfrun-1.";

  async function notificationFor(name: string, artifact: unknown): Promise<string> {
    const { events, notifications } = await trackDynamicWorkflowRun({
      name,
      waitForTask: async () => ({
        status: "completed",
        taskId: "dwfrun-1",
        ...(artifact === undefined ? {} : { output: artifact }),
      }),
    });
    await waitForCondition(() =>
      events.some((event) => event.type === SessionEventType.BackgroundTaskCompleted),
    );
    return notifications[0]!.text;
  }

  it("Enter the string product as is into <result> (without adding JSON quotes)", async () => {
    const text = await notificationFor("dwf-artifact-string", "the final answer");

    expect(text).toContain("<result>the final answer</result>");
    expect(text).not.toContain('"the final answer"');
  });

  it("The object product is entered as pretty JSON <result>", async () => {
    const text = await notificationFor("dwf-artifact-object", {
      report: "done",
      steps: [1, 2],
    });

    // JSON.stringify(v, null, 2), followed by escapeXml (quotes changed to ").
    expect(text).toContain("&quot;report&quot;: &quot;done&quot;");
    expect(text).toContain("&quot;steps&quot;");
    expect(text).toContain("<result>{\n");
  });

  it("Non-record array products also go to pretty JSON", async () => {
    const text = await notificationFor("dwf-artifact-array", ["one", "two"]);

    expect(text).toContain("&quot;one&quot;");
    expect(text).toContain("<result>[\n");
  });

  // When the product is missing, the entire `<result>` field is missing.
  it("undefined product has no <result>", async () => {
    const text = await notificationFor("dwf-artifact-absent", undefined);

    expect(text).not.toContain("<result>");
  });

  it("failed run with <error> without <result>", async () => {
    const { events, notifications } = await trackDynamicWorkflowRun({
      name: "dwf-artifact-failed",
      waitForTask: async () => ({
        status: "failed",
        taskId: "dwfrun-1",
        error: "script threw TypeError",
      }),
    });
    await waitForCondition(() =>
      events.some((event) => event.type === SessionEventType.BackgroundTaskCompleted),
    );

    const text = notifications[0]!.text;
    expect(text).toContain("<error>script threw TypeError</error>");
    expect(text).not.toContain("<result>");
  });

  // This is the "worse than absent" kind: the lost path forwards the launch output notification, so the original implementation
  // The old prose "run has been started in the background" is returned to the model as the result of run. dwf must have all fields absent.
  it("The lost dwf run will never return the launch prose as a result.", async () => {
    const { events, notifications } = await trackDynamicWorkflowRun({
      launchOutput: { response: LAUNCH_PROSE },
      name: "dwf-artifact-lost",
      waitForTask: async () => undefined,
    });
    await waitForCondition(() =>
      events.some((event) => event.type === SessionEventType.BackgroundTaskCompleted),
    );

    const text = notifications[0]!.text;
    expect(text).toContain("its in-process state was lost");
    expect(text).not.toContain("<result>");
    expect(text).not.toContain(LAUNCH_PROSE);
  });

  // ── The progressive product (report) will be submitted back with the completion notification (docs/dynamic-workflow/transcript-and-notifications.md "Notifications")──
  //
  // All three final states are carried, because a run that dies in the middle still completes the previous work - retrieving it is the existence of report
  // reason, and the word "failure" throws it all away. The entry comes from the journal's kind="report" line (run service puts it
  // They are placed on the snapshot's `reports`), not the memory-only workflowRuns projection.

  async function notificationWithReports(
    name: string,
    snapshot: Record<string, unknown>,
  ): Promise<string> {
    const { events, notifications } = await trackDynamicWorkflowRun({
      name,
      waitForTask: async () => ({ taskId: "dwfrun-1", ...snapshot }),
    });
    await waitForCondition(() =>
      events.some((event) => event.type === SessionEventType.BackgroundTaskCompleted),
    );
    return notifications[0]!.text;
  }

  it("Completed notification with <reports>: real total + item-by-item preview (string as is/object pretty JSON)", async () => {
    const text = await notificationWithReports("dwf-reports-completed", {
      status: "completed",
      output: "final answer",
      reports: ["3 stale imports", { file: "a.ts", severity: "warn" }],
    });

    expect(text).toContain('<reports count="2">');
    expect(text).toContain("[1] 3 stale imports");
    // The serialization rules have the same origin as <result>: object goes pretty JSON (after escapeXml, the quotes change to ").
    expect(text).toContain("[2] {");
    expect(text).toContain("&quot;file&quot;: &quot;a.ts&quot;");
    // All items are previewed, so there is no shown attribute (the very existence of shown means "the preview is partial").
    expect(text).not.toContain("shown=");
    // The product and the result of run are two different things, both present at the same time.
    expect(text).toContain("<result>final answer</result>");
  });

  it("The notifications of failed and canceled have the same reports (this is the purpose of the report feature)", async () => {
    const failed = await notificationWithReports("dwf-reports-failed", {
      status: "failed",
      error: "script threw TypeError",
      reports: ["finding before the crash"],
    });
    expect(failed).toContain('<reports count="1">');
    expect(failed).toContain("[1] finding before the crash");
    expect(failed).toContain("<error>script threw TypeError</error>");
    // A failed run has no output but a report - the two must be distinguished.
    expect(failed).not.toContain("<result>");

    const cancelled = await notificationWithReports("dwf-reports-cancelled", {
      status: "cancelled",
      reports: ["finding before the cancel"],
    });
    expect(cancelled).toContain('<reports count="1">');
    expect(cancelled).toContain("[1] finding before the cancel");
  });

  // ── Presentation guidelines (docs/dynamic-workflow/authoring.md "What the main agent is told when a run ends")──
  //
  // Append a piece of prose after the XML to tell the master agent to present the results of the run as a deliverable. One paragraph each for completed and non-completed;
  // Prose is ranked after reports, so it is always truncated first.
  it("Completed notifications follow the XML with deliverable rendering instructions", async () => {
    const text = await notificationWithReports("dwf-guidance-completed", {
      status: "completed",
      output: "final answer",
      reports: ["one finding"],
    });
    const close = text.indexOf("</task-notification>");
    const guidance = text.indexOf("Present its outcome to the user as a deliverable");
    expect(close).toBeGreaterThanOrEqual(0);
    expect(guidance).toBeGreaterThan(close);
    expect(text).toContain("which findings were confirmed by a deterministic check or an independent subagent");
    expect(text).toContain("Do not restate the phase graph or the script.");
    expect(text).not.toContain("Present what it salvaged first");
  });

  it("Failed/cancelled notification with rescue priority guidance", async () => {
    const failed = await notificationWithReports("dwf-guidance-failed", {
      status: "failed",
      error: "script threw TypeError",
      reports: ["finding before the crash"],
    });
    expect(failed.indexOf("Present what it salvaged first")).toBeGreaterThan(
      failed.indexOf("</task-notification>"),
    );
    expect(failed).toContain("AmendWorkflow");
    expect(failed).not.toContain("Present its outcome to the user as a deliverable");

    const cancelled = await notificationWithReports("dwf-guidance-cancelled", {
      status: "cancelled",
      reports: ["finding before the cancel"],
    });
    expect(cancelled).toContain("Present what it salvaged first");
  });

  it("When there are zero reports, the entire section is absent and an empty section <reports> will not be sent.", async () => {
    const noKey = await notificationWithReports("dwf-reports-absent", {
      status: "completed",
      output: "done",
    });
    expect(noKey).not.toContain("<reports");

    const emptyList = await notificationWithReports("dwf-reports-empty", {
      status: "completed",
      output: "done",
      reports: [],
    });
    expect(emptyList).not.toContain("<reports");
  });

  /**
   * Truncation and counting **both are important**: counting is what lets the main agent know that "the preview is partial and the full amount can be retrieved through run id"
   * of that signal. Giving only a preview will make the model think it has seen everything.
   */
  it("Previews are truncated by budget, but count is the real total and shown tells how many previews there are", async () => {
    const reports = Array.from({ length: 300 }, (_, index) => `finding ${index + 1} `.repeat(20));
    const text = await notificationWithReports("dwf-reports-truncated", {
      status: "completed",
      reports,
    });

    expect(text).toContain('count="300"');
    const shown = /shown="(\d+)"/u.exec(text);
    expect(shown).not.toBeNull();
    const shownCount = Number(shown![1]);
    expect(shownCount).toBeGreaterThan(0);
    expect(shownCount).toBeLessThan(300);
    // Previews are given starting with the first entry (the earliest discovery is most likely a prerequisite for other entries).
    expect(text).toContain("[1] finding 1");
  });

  // The snapshot only takes the first 256 items, and the real total is in `reportCount` (docs/execution-engine.md "Reading the
  // journal"): count must refer to the total number of runs, not the number of entries in the snapshot - otherwise a run reporting 65,536 entries
  // He would claim in the notice that he had only reported 256 items, and the model would not pick up the rest.
  it("count reads the reportCount of the snapshot: the true total is still reported when the snapshot is cut to 256 items.", async () => {
    const reports = Array.from({ length: 256 }, (_, index) => `f${index + 1}`);
    const text = await notificationWithReports("dwf-reports-count-from-snapshot", {
      status: "completed",
      reports,
      reportCount: 65_536,
    });
    expect(text).toContain('count="65536"');
    const shown = /shown="(\d+)"/u.exec(text);
    expect(Number(shown?.[1])).toBeLessThanOrEqual(256);
    expect(text).toContain("[1] f1");
  });

  it("Number of entries returned from old snapshots without reportCount", async () => {
    const text = await notificationWithReports("dwf-reports-count-legacy", {
      status: "completed",
      reports: ["a", "b", "c"],
    });
    expect(text).toContain('<reports count="3">');
  });

  // ── run script files (docs/dynamic-workflow/launch.md "Script files")──
  //
  // The port is given an absolute path on the snapshot (part of the run identity), and the tracker is given a guideline as **workspace relative** written:
  // The master agent then edits the file, which is the path it uses when reading and writing files elsewhere.
  it("The errored guide takes the script file in the snapshot and writes it as a relative path to the workspace.", async () => {
    const text = await notificationWithReports("dwf-script-path-errored", {
      status: "failed",
      runStatus: "errored",
      error: "script threw TypeError",
      scriptPath: "/tmp/.pixcode/workflow-drafts/audit.dwf.ts",
    });

    expect(text).toContain(
      'The run\'s script is at .pixcode/workflow-drafts/audit.dwf.ts. Edit that file in place, then call AmendWorkflow (run_id="dwfrun-1", path=".pixcode/workflow-drafts/audit.dwf.ts")',
    );
    expect(text).not.toContain("Fix the script and submit it with AmendWorkflow");
    // The path only goes into the guide, not the XML block: the user interface does not show it at all (spec's "What the user sees").
    expect(text.indexOf(".pixcode/workflow-drafts")).toBeGreaterThan(
      text.indexOf("</task-notification>"),
    );
  });

  it("Script files outside the working directory are given absolute paths as they are.", async () => {
    const text = await notificationWithReports("dwf-script-path-outside", {
      status: "failed",
      runStatus: "errored",
      error: "script threw TypeError",
      scriptPath: "/elsewhere/shared/audit.dwf.ts",
    });

    expect(text).toContain("The run's script is at /elsewhere/shared/audit.dwf.ts.");
  });

  it("The stopped(model) instruction adds a sentence \"Edit it and pass path\" when the snapshot has files.", async () => {
    const text = await notificationWithReports("dwf-script-path-stopped", {
      status: "cancelled",
      runStatus: "stopped",
      stopReason: "model",
      scriptPath: "/tmp/.pixcode/workflow-drafts/audit.dwf.ts",
    });

    expect(text).toContain(
      "Its script is at .pixcode/workflow-drafts/audit.dwf.ts: edit that file and pass `path`.",
    );
  });

  it("When there is no script file in the snapshot, guide to return the old words byte by byte (old port/project that cannot be written in draft)", async () => {
    const text = await notificationWithReports("dwf-script-path-absent", {
      status: "failed",
      runStatus: "errored",
      error: "script threw TypeError",
    });

    expect(text).toContain(
      'Fix the script and submit it with AmendWorkflow (run_id="dwfrun-1") so finished work is reused.',
    );
    expect(text).not.toContain("Edit that file in place");
  });

  // ── User interface product (docs/dynamic-workflow/authoring.md "How the user sees them")──
  //
  // ⚠ Terminology: artifact in this describe has two meanings. `<result>` That family is the **top-level return value** of the script
  // (`RunSettlement.artifact` inside the engine), `<artifacts>` This section is the script file `artifact.*`
  // **Output published for users to see**. The two appear side by side in the same notice, and the wording must be distinguishable.

  it("Completed notifications include <artifacts>, ranked after <reports>, one per line", async () => {
    const text = await notificationWithReports("dwf-artifacts-completed", {
      status: "completed",
      output: "final answer",
      reports: ["a finding"],
      artifacts: [
        {
          id: "audit",
          kind: "file",
          title: "audit report",
          version: 2,
          contentType: "application/pdf",
          itemCount: 0,
          versions: [{ version: 1, publishedAt: 1, bytes: 10 }, { version: 2, publishedAt: 2, bytes: 4096 }],
        },
        {
          id: "perf",
          kind: "chart",
          version: 1,
          itemCount: 12,
          versions: [{ version: 1, publishedAt: 3 }],
        },
      ],
    });

    expect(text).toContain('<artifacts count="2">');
    // Content product: contentType + the number of bytes of the latest version.
    expect(text).toContain("- audit (file, v2, application/pdf, 4096 bytes): audit report");
    // Preset Kanban: no bytes, the data amount is the number of tags report; no colon when there is no title.
    expect(text).toContain("- perf (chart, v1, 12 items)");
    expect(text).not.toContain("- perf (chart, v1, 12 items):");
    // Order: <reports> first, <artifacts> last (120k total truncated, the latter will be cut first).
    expect(text.indexOf("<reports")).toBeGreaterThan(-1);
    expect(text.indexOf("<artifacts")).toBeGreaterThan(text.indexOf("</reports>"));
    // The presentation guide appender only appears when the product is present.
    expect(text).toContain("already in front of the user as cards");
  });

  it("The notifications of failed and canceled contain <artifacts> and give a shorter instruction.", async () => {
    const artifacts = [
      { id: "notes", kind: "markdown", version: 1, contentType: "text/markdown", itemCount: 0, versions: [{ version: 1, publishedAt: 1, bytes: 128 }] },
    ];
    const failed = await notificationWithReports("dwf-artifacts-failed", {
      status: "failed",
      error: "ask #12 threw",
      artifacts,
    });
    expect(failed).toContain('<artifacts count="1">');
    expect(failed).toContain("- notes (markdown, v1, text/markdown, 128 bytes)");
    expect(failed).toContain("Artifacts listed above are already in front of the user.");
    expect(failed).not.toContain("already in front of the user as cards");

    const cancelled = await notificationWithReports("dwf-artifacts-cancelled", {
      status: "cancelled",
      artifacts,
    });
    expect(cancelled).toContain('<artifacts count="1">');
  });

  it("Parts are missing from the entire section, and the guide doesn't include that sentence (no list to quote)", async () => {
    const noKey = await notificationWithReports("dwf-artifacts-absent", { status: "completed" });
    expect(noKey).not.toContain("<artifacts");
    expect(noKey).not.toContain("already in front of the user");

    const emptyList = await notificationWithReports("dwf-artifacts-empty", {
      status: "completed",
      artifacts: [],
    });
    expect(emptyList).not.toContain("<artifacts");
  });

  it("When there are more than 8 items shown is present and count is still the true total", async () => {
    const artifacts = Array.from({ length: 11 }, (_, index) => ({
      id: `a${index + 1}`,
      kind: "markdown",
      version: 1,
      itemCount: 0,
      versions: [{ version: 1, publishedAt: 1, bytes: 8 }],
    }));
    const text = await notificationWithReports("dwf-artifacts-truncated", {
      status: "completed",
      artifacts,
    });

    expect(text).toContain('<artifacts count="11" shown="8">');
    expect(text).toContain("- a1 (markdown, v1, 8 bytes)");
    expect(text).toContain("- a8 (markdown, v1, 8 bytes)");
    expect(text).not.toContain("- a9 (");
  });

  it("Unshaped items are skipped instead of making the entire section disappear", async () => {
    const text = await notificationWithReports("dwf-artifacts-malformed", {
      status: "completed",
      artifacts: [
        null,
        "not an object",
        { id: "ok", kind: "file", version: 1, itemCount: 0, versions: [] },
        // version is absent ⇒ The version cannot be located and the entire article is lost.
        { id: "broken", kind: "file", itemCount: 0, versions: [] },
      ],
    });
    expect(text).toContain('<artifacts count="1">');
    expect(text).toContain("- ok (file, v1)");
    expect(text).not.toContain("broken");
  });

  // The notifications of legacy `Workflow` are unchanged byte by byte: its `output.response` really exists, and the one on the lost path
  // launchOutput fallback is its own contract. Revisions of the dwf must not overflow onto this path.
  it("Legacy Workflow notifications still take output.response and retain launchOutput fallback", async () => {
    async function legacyNotification(getTask?: () => Promise<unknown>): Promise<string> {
      const sessionId = createSessionId("legacy-workflow-result");
      const turnId = createTurnId("legacy-workflow-result");
      const events: { payload: Record<string, unknown>; type: string }[] = [];
      const notifications: { text: string }[] = [];
      const tracker = new BackgroundTaskTracker({
        emitEvent: async (event) => {
          events.push({ payload: event.payload as Record<string, unknown>, type: event.type });
        },
        enqueueBackgroundTaskNotification: (notification) => {
          notifications.push(notification);
          return undefined;
        },
        ...(getTask ? { workflowPort: { getTask } } : {}),
        getWorkingDirectory: () => "/tmp",
        getWorkspaceRoot: () => "/tmp",
        readFileState: new Map(),
        runtimeScope: "main",
        sessionId,
      } as never);

      await tracker.trackBackgroundTask(
        { id: "tool_workflow_result", input: { scriptPath: "w.ts" }, name: "Workflow" } as never,
        { backgroundTaskId: "wfrun-1", response: "legacy launch prose", status: "backgrounded" },
        { traceId: "trace_legacy_result", spanId: "span_legacy_result", sessionId, turnId },
        turnId,
      );
      await waitForCondition(() =>
        events.some((event) => event.type === SessionEventType.BackgroundTaskCompleted),
      );
      return notifications[0]!.text;
    }

    const withResponse = await legacyNotification(async () => ({
      status: "completed",
      runId: "wfrun-1",
      output: { response: "legacy workflow answer" },
      // Even if the port is forced to have a reports field, legacy notifications will not grow out of the <reports> section: Progressive products are
      // A concept unique to DWF, the two workflow mechanisms do not share notification shapes.
      reports: ["should not surface"],
      // The same applies to user interface products (docs/dynamic-workflow/authoring.md: legacy `Workflow` notification is unchanged byte by byte).
      artifacts: [
        {
          id: "should-not-surface",
          kind: "file",
          version: 1,
          itemCount: 0,
          versions: [{ version: 1, publishedAt: 1, bytes: 4 }],
        },
      ],
    }));
    expect(withResponse).toContain("<result>legacy workflow answer</result>");
    expect(withResponse).not.toContain("<reports");
    expect(withResponse).not.toContain("should not surface");
    expect(withResponse).not.toContain("<artifacts");
    expect(withResponse).not.toContain("should-not-surface");
    // The entire rendering guide is also not part of legacy: its notification does not have this paragraph.
    expect(withResponse).not.toContain("already in front of the user");

    // Fallback to the launch output response when the port is lost—legacy's existing contract is preserved verbatim.
    const fallback = await legacyNotification();
    expect(fallback).toContain("<result>legacy launch prose</result>");
  });

  // CreateWorkflow with missing port: If there is no snapshot source, it will be marked lost according to the existing semantics, instead of always hanging for polling.
  it("When a port is absent, CreateWorkflow immediately marks it as lost.", async () => {
    const sessionId = createSessionId("dwf-no-port");
    const turnId = createTurnId("dwf-no-port");
    const events: { payload: Record<string, unknown>; type: string }[] = [];
    const tracker = new BackgroundTaskTracker({
      emitEvent: async (event) => {
        events.push({ payload: event.payload as Record<string, unknown>, type: event.type });
      },
      getWorkingDirectory: () => "/tmp",
      getWorkspaceRoot: () => "/tmp",
      readFileState: new Map(),
      runtimeScope: "main",
      sessionId,
    } as never);

    await tracker.trackBackgroundTask(
      { id: "tool_cw_lost", input: { script: "" }, name: "CreateWorkflow" } as never,
      { backgroundTaskId: "dwfrun-lost", status: "backgrounded" },
      { traceId: "trace_dwf_lost", spanId: "span_dwf_lost", sessionId, turnId },
      turnId,
    );

    const completed = events.find(
      (event) => event.type === SessionEventType.BackgroundTaskCompleted,
    );
    expect(completed?.payload).toMatchObject({ status: "lost", taskId: "dwfrun-lost" });
  });

  // Regression guardrails: Legacy Workflow's semantics cannot be generalized - it has no cancellation capabilities outside of the snapshot provider,
  // started payload's cancelable must still be false.
  it("legacy Workflow's cancelable is still false", async () => {
    const sessionId = createSessionId("legacy-workflow-cancellable");
    const turnId = createTurnId("legacy-workflow-cancellable");
    const events: { payload: Record<string, unknown>; type: string }[] = [];
    const tracker = new BackgroundTaskTracker({
      emitEvent: async (event) => {
        events.push({ payload: event.payload as Record<string, unknown>, type: event.type });
      },
      workflowPort: {
        async getTask() {
          return { status: "running", runId: "wfrun-1" };
        },
      },
      getWorkingDirectory: () => "/tmp",
      getWorkspaceRoot: () => "/tmp",
      readFileState: new Map(),
      runtimeScope: "main",
      sessionId,
    } as never);

    await tracker.trackBackgroundTask(
      { id: "tool_workflow_1", input: { scriptPath: "w.ts" }, name: "Workflow" } as never,
      { backgroundTaskId: "wfrun-1", status: "backgrounded" },
      { traceId: "trace_legacy_wf", spanId: "span_legacy_wf", sessionId, turnId },
      turnId,
    );

    const started = events.find((event) => event.type === SessionEventType.BackgroundTaskStarted);
    expect(started?.payload).toMatchObject({ cancellable: false, taskId: "wfrun-1" });
  });

  /**
   * Return guardrail: The revision of the display name only takes effect for CreateWorkflow, and the `description` of other tools remains unchanged byte by byte.
   * The existing priority of Bash is `input.description` before `snapshot.description`, if both are missing, the entire field will be absent.
   * (The panel retreats to the command line text accordingly) - Three situations are pinned at once.
   */
  it("Bash's display name is still input.description, which takes precedence over snapshots, and is undefined in its absence.", async () => {
    async function trackBash(input: Record<string, unknown>): Promise<
      { payload: Record<string, unknown>; type: string }[]
    > {
      const sessionId = createSessionId("bash-description-pin");
      const turnId = createTurnId("bash-description-pin");
      const events: { payload: Record<string, unknown>; type: string }[] = [];
      const tracker = new BackgroundTaskTracker({
        emitEvent: async (event) => {
          events.push({ payload: event.payload as Record<string, unknown>, type: event.type });
        },
        executionPort: {
          async run() {
            throw new Error("run should not be called");
          },
          async waitForBackgroundTask() {
            return {
              taskId: "bash_description",
              status: "completed",
              description: "snapshot description",
              startedAt: new Date(0),
              completedAt: new Date(1),
              stdoutTail: "done",
            };
          },
        },
        getWorkingDirectory: () => "/tmp",
        getWorkspaceRoot: () => "/tmp",
        readFileState: new Map(),
        runtimeScope: "main",
        sessionId,
      } as never);

      await tracker.trackBackgroundTask(
        { id: "tool_bash_description", input, name: "Bash" } as never,
        { backgroundTaskId: "bash_description", status: "backgrounded" },
        { traceId: "trace_bash_description", spanId: "span_bash_description", sessionId, turnId },
        turnId,
      );
      await waitForCondition(() =>
        events.some((event) => event.type === SessionEventType.BackgroundTaskCompleted),
      );
      return events;
    }

    const withDescription = await trackBash({ command: "npm run dev", description: "dev server" });
    // started has no snapshot and can only come from input; completed has a snapshot and input still takes priority.
    expect(
      withDescription.find((event) => event.type === SessionEventType.BackgroundTaskStarted)
        ?.payload.description,
    ).toBe("dev server");
    expect(
      withDescription.find((event) => event.type === SessionEventType.BackgroundTaskCompleted)
        ?.payload.description,
    ).toBe("dev server");

    const withoutDescription = await trackBash({ command: "npm run dev" });
    expect(
      withoutDescription.find((event) => event.type === SessionEventType.BackgroundTaskStarted)
        ?.payload.description,
    ).toBeUndefined();
    expect(
      withoutDescription.find((event) => event.type === SessionEventType.BackgroundTaskCompleted)
        ?.payload.description,
    ).toBe("snapshot description");
  });
});

/**
 * The only path to cancel: `cancelBackgroundWork {workId}` → `app.cancelBackgroundTask` →
 * `runtime.cancelBackgroundTask` → `runtime.stopBackgroundTask` → `cancel(runId)` of the port.
 *
 * This chain is dispatched by RuntimeTaskType (runtime/methods/background.ts), and the tracker's lookup table by tool name
 * They are two independent distributions. spec only clicked on the five points of the tracker; this group tested the second half of the link - without connecting it,
 * `cancellable: true` will only give a button that will not respond when clicked.
 */
describe("dynamic workflow run cancellation", () => {
  it("cancelBackgroundTask is dispatched to the port via runtime cancel", async () => {
    const sessionId = createSessionId("dwf-cancel-dispatch");
    const eventStore = createTestSessionEventStore();
    const runtimeTaskRegistry = new InMemoryRuntimeTaskRegistry();
    const cancelled: string[] = [];
    const startedAt = new Date(0);

    runtimeTaskRegistry.register({
      agentId: "dwfrun-cancel",
      agentType: "local_dynamic_workflow",
      description: "workflow run",
      isBackgrounded: true,
      startedAt,
      status: "running",
      taskId: "dwfrun-cancel",
      taskType: "local_dynamic_workflow",
      type: "local_dynamic_workflow",
    } as never);
    await eventStore.append(
      createSessionEvent(SessionEventType.BackgroundTaskStarted, sessionId, {
        cancellable: true,
        startedAt,
        status: "running",
        taskId: "dwfrun-cancel",
        terminalId: "dwfrun-cancel",
        toolCallId: "tool_create_workflow",
        toolName: "CreateWorkflow",
      }),
    );

    const runtime = createTestAgentRuntime(
      sessionId,
      { mode: "build" },
      {
        dynamicWorkflowRunPort: {
          async submit() {
            throw new Error("submit should not be called");
          },
          async getTask(taskId: string) {
            return { taskId, status: cancelled.includes(taskId) ? "cancelled" : "running" };
          },
          async waitForTask(taskId: string) {
            return { taskId, status: "cancelled" };
          },
          async cancel(runId: string) {
            cancelled.push(runId);
            return true;
          },
          async listEvents() {
            return [];
          },
        },
        eventStore,
        runtimeTaskRegistry,
      } as never,
    );

    const result = await runtime.cancelBackgroundTask("dwfrun-cancel");

    // The port received runId (workId ≡ taskId ≡ runId, no identity mapping table).
    expect(cancelled).toEqual(["dwfrun-cancel"]);
    expect(result).toMatchObject({ cancelled: true, status: "cancelled", taskId: "dwfrun-cancel" });
  });

  it("When the port returns false for an unknown run, it is normalized to not_found instead of silently succeeding.", async () => {
    const sessionId = createSessionId("dwf-cancel-unknown");
    const eventStore = createTestSessionEventStore();
    const runtimeTaskRegistry = new InMemoryRuntimeTaskRegistry();
    runtimeTaskRegistry.register({
      agentId: "dwfrun-gone",
      agentType: "local_dynamic_workflow",
      description: "workflow run",
      isBackgrounded: true,
      startedAt: new Date(0),
      status: "running",
      taskId: "dwfrun-gone",
      taskType: "local_dynamic_workflow",
      type: "local_dynamic_workflow",
    } as never);

    const runtime = createTestAgentRuntime(
      sessionId,
      { mode: "build" },
      {
        dynamicWorkflowRunPort: {
          async submit() {
            throw new Error("submit should not be called");
          },
          async getTask() {
            return undefined;
          },
          async waitForTask() {
            return undefined;
          },
          async cancel() {
            return false;
          },
          async listEvents() {
            return [];
          },
        },
        eventStore,
        runtimeTaskRegistry,
      } as never,
    );

    const result = await runtime.cancelBackgroundTask("dwfrun-gone");
    expect(result.cancelled).toBe(false);
    expect(result.reason).toBe("background_task_not_found");
  });

  // Complete absence of the port (unwired host): Got a structured "capability not supported" and cannot pretend the cancellation was successful.
  it("Port absence reporting capability is not supported", async () => {
    const sessionId = createSessionId("dwf-cancel-no-port");
    const eventStore = createTestSessionEventStore();
    const runtimeTaskRegistry = new InMemoryRuntimeTaskRegistry();
    runtimeTaskRegistry.register({
      agentId: "dwfrun-noport",
      agentType: "local_dynamic_workflow",
      description: "workflow run",
      isBackgrounded: true,
      startedAt: new Date(0),
      status: "running",
      taskId: "dwfrun-noport",
      taskType: "local_dynamic_workflow",
      type: "local_dynamic_workflow",
    } as never);

    const runtime = createTestAgentRuntime(
      sessionId,
      { mode: "build" },
      { eventStore, runtimeTaskRegistry } as never,
    );

    const result = await runtime.cancelBackgroundTask("dwfrun-noport");
    expect(result.cancelled).toBe(false);
    expect(result.reason).toBe("background_task_cancel_not_supported");
  });
});

/**
 * The two consequences of FORK-1 are each nailed to a test.
 *
 * 1. **Recycling Guardrail**: runtime task registry is the data source of `hasRunningBackgroundRuntimeTask`,
 *    And that predicate determines whether the resident session will be recycled. CreateWorkflow previously in
 *    There is no mapping in `runtimeTaskTypeForToolCall`, registerRuntimeBackgroundTask therefore leaves early——
 *    A running run will make the session appear idle, and after it is recycled, completion notifications will have nowhere to be delivered. This is better than the "cancel button"
 *    "Can't click" is more difficult to check, so it is tested separately.
 * 2. **Two entrances and one implementation**: GUI's cancelBackgroundWork and model's TaskStop both fall into
 *    runtime.stopBackgroundTask (via backgroundTaskControlPort, runtime-tools.ts:144
 *    It is the same method that is bound), only different in strict.
 */
describe("dynamic workflow background task registration", () => {
  async function trackWithRegistry(runtimeTaskRegistry: InMemoryRuntimeTaskRegistry) {
    const sessionId = createSessionId("dwf-registry");
    const turnId = createTurnId("dwf-registry");
    const tracker = new BackgroundTaskTracker({
      emitEvent: async () => {},
      dynamicWorkflowRunPort: {
        async submit() {
          throw new Error("submit should not be called");
        },
        async getTask(taskId: string) {
          return { taskId, runId: taskId, startedAt: new Date(0), status: "running" };
        },
        // Never settle: run remains on the fly during testing.
        waitForTask: () => new Promise(() => {}),
        async cancel() {
          return true;
        },
        async listEvents() {
          return [];
        },
      },
      getWorkingDirectory: () => "/tmp",
      getWorkspaceRoot: () => "/tmp",
      readFileState: new Map(),
      runtimeScope: "main",
      runtimeTaskRegistry,
      sessionId,
    } as never);

    await tracker.trackBackgroundTask(
      { id: "tool_cw_registry", input: { script: "" }, name: "CreateWorkflow" } as never,
      { backgroundTaskId: "dwfrun-live", status: "backgrounded" },
      { traceId: "trace_dwf_registry", spanId: "span_dwf_registry", sessionId, turnId },
      turnId,
    );
  }

  it("The run on the fly is registered in the registry, so the recycling guardrail is true.", async () => {
    const runtimeTaskRegistry = new InMemoryRuntimeTaskRegistry();
    // Prerequisite: There is no guardrail that is false when flying in the background mission.
    expect(hasRunningBackgroundRuntimeTask(runtimeTaskRegistry)).toBe(false);

    await trackWithRegistry(runtimeTaskRegistry);

    // Registration occurs, and the type is the one specific to dwf (not legacy local_workflow, nor undefined).
    expect(runtimeTaskRegistry.get("dwfrun-live")).toMatchObject({
      isBackgrounded: true,
      status: "running",
      taskId: "dwfrun-live",
      type: "local_dynamic_workflow",
    });
    // Guardrail is true → Sessions running on the fly will not be recycled as idle.
    expect(hasRunningBackgroundRuntimeTask(runtimeTaskRegistry)).toBe(true);
  });

  it("TaskStop on the model side and runtime.stopBackgroundTask on the GUI side are cancelled, and port.cancel is also hit.", async () => {
    const sessionId = createSessionId("dwf-taskstop");
    const eventStore = createTestSessionEventStore();
    const runtimeTaskRegistry = new InMemoryRuntimeTaskRegistry();
    const cancelled: string[] = [];
    runtimeTaskRegistry.register({
      agentId: "dwfrun-taskstop",
      agentType: "local_dynamic_workflow",
      description: "workflow run",
      isBackgrounded: true,
      startedAt: new Date(0),
      status: "running",
      taskId: "dwfrun-taskstop",
      taskType: "local_dynamic_workflow",
      type: "local_dynamic_workflow",
    } as never);

    const runtime = createTestAgentRuntime(
      sessionId,
      { mode: "build" },
      {
        dynamicWorkflowRunPort: {
          async submit() {
            throw new Error("submit should not be called");
          },
          async getTask(taskId: string) {
            return { taskId, runId: taskId, startedAt: new Date(0), status: "running" };
          },
          async waitForTask(taskId: string) {
            return { taskId, runId: taskId, startedAt: new Date(0), status: "cancelled" };
          },
          async cancel(runId: string) {
            cancelled.push(runId);
            return true;
          },
          async listEvents() {
            return [];
          },
        },
        eventStore,
        runtimeTaskRegistry,
      } as never,
    );

    // This is the binding that runtime-tools.ts:144 gives to the tool execution context.
    const backgroundTaskControlPort = {
      stopBackgroundTask: runtime.stopBackgroundTask.bind(runtime),
    };
    const output = (await taskStopToolEntry.handler(
      { task_id: "dwfrun-taskstop" },
      { backgroundTaskControlPort, toolCallId: "tool_task_stop" } as never,
    )) as { task_id?: string; task_type?: string };

    // Key assertion: The model-side entry also sends the runId directly to the port's cancel.
    expect(cancelled).toEqual(["dwfrun-taskstop"]);
    // And what the tool reports to the model is the DWF-specific type, which is not classified into the bash/legacy workflow.
    expect(output.task_id).toBe("dwfrun-taskstop");
    expect(output.task_type).toBe("local_dynamic_workflow");
  });
});

// Stop the branch and record "who stopped it" (apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Cancel and resume" 2026-09-09): only in dwf branch,
// Only written when the caller provides an initiator; written before port.cancel.
describe("dwf stop branch recording stopInitiator", () => {
  function dwfRuntime(
    name: string,
    cancelled: string[],
  ): {
    runtime: AgentRuntime;
    registry: InMemoryRuntimeTaskRegistry;
  } {
    const registry = new InMemoryRuntimeTaskRegistry();
    registry.register({
      agentId: "dwfrun-stop",
      agentType: "local_dynamic_workflow",
      description: "Dynamic workflow run",
      isBackgrounded: true,
      startedAt: new Date(0),
      status: "running",
      taskId: "dwfrun-stop",
      taskType: "local_dynamic_workflow",
      type: "local_dynamic_workflow",
    } as never);
    const runtime = createTestAgentRuntime(
      createSessionId(name),
      { mode: "build" },
      {
        eventStore: createTestSessionEventStore(),
        runtimeTaskRegistry: registry,
        dynamicWorkflowRunPort: {
          async submit() {
            throw new Error("submit should not be called");
          },
          async getTask() {
            return {
              runId: "dwfrun-stop",
              taskId: "dwfrun-stop",
              startedAt: new Date(),
              status: "running",
            };
          },
          async waitForTask() {
            return new Promise(() => undefined);
          },
          async cancel(runId: string) {
            // Assertion order: abort when the initiator is already on the entry.
            cancelled.push(`${runId}:${registry.get(runId)?.stopInitiator ?? "none"}`);
            return true;
          },
          async listEvents() {
            return [];
          },
        } as never,
      },
    );
    return { runtime, registry };
  }

  it("stopBackgroundTask({initiator}) writes the initiator into the entry before abort", async () => {
    const cancelled: string[] = [];
    const { runtime, registry } = dwfRuntime("dwf-stop-model", cancelled);
    await expect(
      (runtime as any).stopBackgroundTask("dwfrun-stop", { initiator: "model", strict: true }),
    ).resolves.toMatchObject({ ok: true, status: "cancelled", type: "local_dynamic_workflow" });
    expect(cancelled).toEqual(["dwfrun-stop:model"]);
    expect(registry.get("dwfrun-stop")?.stopInitiator).toBe("model");
  });

  it("cancelBackgroundTask (GUI entry) writes user; stop without initiator does not write", async () => {
    const viaGui: string[] = [];
    const gui = dwfRuntime("dwf-stop-user", viaGui);
    await gui.runtime.cancelBackgroundTask("dwfrun-stop");
    expect(viaGui).toEqual(["dwfrun-stop:user"]);
    expect(gui.registry.get("dwfrun-stop")?.stopInitiator).toBe("user");

    const plain: string[] = [];
    const system = dwfRuntime("dwf-stop-system", plain);
    await (system.runtime as any).stopBackgroundTask("dwfrun-stop", {});
    expect(plain).toEqual(["dwfrun-stop:none"]);
    expect(system.registry.get("dwfrun-stop")?.stopInitiator).toBeUndefined();
  });
});
