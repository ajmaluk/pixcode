/* eslint-disable max-lines -- subagent runner centrally maintains the foreground/background life cycle, registry and notification order. The life cycle boundaries need to be stabilized before splitting. */
// ============================================================
// Subagent Runner
// ============================================================

import type { GetAgentDefinitions } from "./definitions.js";
import {
  AgentErrorCode,
  CoreErrorType,
  DEFAULT_MODEL_STREAM_IDLE_TIMEOUT_MS,
  INPUT_PREEMPTION_ABORT_REASON_KIND,
  SessionEventType,
  createChildTraceContext,
  createCoreError,
  createSessionEvent,
  createSessionId,
  createTraceId,
  getModelUsageTotalTokens,
  hasModelUsage,
  isCoreError,
  isInputPreemptionAbortReason,
  traceContextToLogContext,
  withAgentFailureHandback,
  type AgentBackgroundedOutput,
  type BackgroundResultOriginMeta,
  type AgentCompletedOutput,
  type AgentOutput,
  type CoreError,
  type InputPreemptionHandling,
  type Logger,
  type ModelUsage,
  type SessionEvent,
  type SessionId,
  type SubagentLaunchOptions,
  type SubagentLaunchRequest,
  type SubagentPort,
  type SubagentRunOptions,
  type SubagentRunRequest,
  type SubagentSendMessageOptions,
  type SubagentSendMessageRequest,
  type SubagentSendMessageResult,
  type SubagentStartOptions,
  type SubagentStartRequest,
  type SubagentStopOptions,
  type SubagentTaskSnapshot,
  type SubagentWaitOptions,
  type TraceContext,
} from "@pixcode/contracts";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  isBuiltInExploreAgentProfile,
  normalizeAgentProfiles,
  type AgentProfile,
} from "./profile.js";
import { EXPLORE_AGENT_ALLOWED_TOOLS } from "./explore-tools.js";
import {
  formatLocalAgentTaskNotification,
  localAgentSubagentResult,
  type LocalAgentTaskNotificationInput,
} from "./completion-notification.js";
import { filterSubagentChildToolNames } from "./tool-policy.js";
import {
  ErrorPayloadRole,
  selectExecutionErrorMessage,
  withErrorPayloadRole,
} from "../errors/error-payload.js";
import {
  InMemoryRuntimeTaskRegistry,
  isTerminalRuntimeTask,
  type RuntimeTaskMessageSink,
  type RuntimeTaskPendingMessage,
  type RuntimeTaskRegistry,
  type RuntimeTaskSnapshot,
} from "../runtime-task/registry.js";

/** The querySource of the subagent main loop model step; the querySourceForTask of the runtime shares this share with the report rollback. */
export const SUBAGENT_QUERY_SOURCE = "subagent";

export interface ExploreSubagentRuntimeRequest {
  agentId: string;
  /** This execution; the child event belongs to it. After SendMessage is restored to the new execution, the late events of the old execution will no longer be counted. */
  executionId?: string;
  agentType: string;
  allowedTools: readonly string[];
  /** Each read returns the current foreground/background status of the runtime task registry. */
  background: boolean;
  disallowedTools?: readonly string[];
  sessionId: SessionId;
  description: string;
  maxTurns?: number;
  /** Called after the child session has been persisted and can be read by projection/query and before the first model execution. */
  onSessionReady?: () => Promise<void>;
  /** Child runtime bypass notification for each dropped event; runner only uses it to collect model usage events for this run. */
  onEvent?: (event: SessionEvent) => void;
  permissionMode?: AgentProfile["permissionMode"];
  prompt: string;
  profile: AgentProfile;
  registerMessageSink?: (sink: RuntimeTaskMessageSink) => void;
  reportActivity?: () => void;
  resumeFromStore?: boolean;
  systemPrompt?: string;
  workingDirectory: string;
  workspaceRoot: string;
  traceContext: TraceContext;
}

export interface ExploreSubagentRuntimeResult {
  response: string;
  traceId: TraceContext["traceId"];
  events: SessionEvent[];
}

export interface ParentTaskNotificationCommand {
  originMeta: BackgroundResultOriginMeta;
  text: string;
  traceContext: TraceContext;
  taskId: string;
}

export type EnqueueParentTaskNotification = (
  notification: ParentTaskNotificationCommand,
) => undefined;

export interface ExploreSubagentPortOptions {
  /** The sub-instances retained by the runtime factory (including the turn that has ended but still has auxiliary work) are released by the same owner. */
  closeOwnedRuntimes?: () => Promise<void>;
  runExploreAgent: (
    request: ExploreSubagentRuntimeRequest,
    options?: SubagentRunOptions,
  ) => Promise<ExploreSubagentRuntimeResult>;
  emitParentEvent: (event: SessionEvent, traceContext: TraceContext) => Promise<void>;
  // Background completion must be written to the parent runtime command queue synchronously;
  // return undefined Allowable TypeScript reject async enqueue,avoid fake-notified.
  enqueueParentTaskNotification?: EnqueueParentTaskNotification;
  outputRootDir?: string;
  /**
   * The time (milliseconds) when the child session was last placed. If the session does not exist, undefined is returned. SendMessage when retrieving the subagent after cold recovery
   * Use it to determine whether the child is still alive and whether the last run was interrupted by process exit; by default, only the child agent that has written the final state is restored.
   */
  readChildSessionUpdatedAt?: (childSessionId: SessionId) => Promise<number | undefined>;
  /**
   * The child agent output file recorded by the Agent part of the parent transcript (the memory index built when the parent session resumes). After cold restore SendMessage just press it
   * When looking for metadata.json, it is not calculated based on the current storage configuration; when there is no record (the old transcript and to are written incorrectly), undefined is returned.
   */
  findTranscriptAgentOutputFile?: (agentId: string) => string | undefined;
  profiles?: readonly AgentProfile[];
  getAgentDefinitions?: GetAgentDefinitions;
  builtInModelSelectionOverrides?: Partial<
    Record<"general-purpose" | "Explore", import("@pixcode/shared").ModelSelection>
  >;
  runtimeTaskRegistry?: RuntimeTaskRegistry;
  createAgentId?: () => string;
  getAllowedTools?: (profile: AgentProfile) => readonly string[];
  inactivityTimeoutMs?: number;
  autoBackgroundMs?: number;
  logger?: Logger;
}

export function createExploreSubagentPort(options: ExploreSubagentPortOptions): SubagentPort {
  const pending = new Set<Promise<unknown>>();
  const cleanupErrors: unknown[] = [];
  const shutdown = new AbortController();
  let closed = false;
  let closePromise: Promise<void> | undefined;
  const track = <T>(work: Promise<T>, critical = false): Promise<T> => {
    pending.add(work);
    void work.then(
      () => pending.delete(work),
      (error: unknown) => {
        pending.delete(work);
        if (critical) cleanupErrors.push(error);
      },
    );
    return work;
  };
  const runExploreAgent = options.runExploreAgent;
  // child session → the executing child runtime. When the task is recorded as final, the child may still be finishing (after the watchdog times out or stops),
  // SendMessage recovery only recognizes this: it is removed after executing promise settle, without registry status or timeout inference.
  const liveChildRuns = new Map<SessionId, Promise<ExploreSubagentRuntimeResult>>();
  options = {
    ...options,
    runExploreAgent: (request, runOptions) => {
      const work = runExploreAgent(request, {
        ...runOptions,
        signal: runOptions?.signal
          ? AbortSignal.any([runOptions.signal, shutdown.signal])
          : shutdown.signal,
      });
      liveChildRuns.set(request.sessionId, work);
      const release = (): void => {
        if (liveChildRuns.get(request.sessionId) === work) liveChildRuns.delete(request.sessionId);
      };
      void work.then(release, release);
      return track(work);
    },
  };
  const registry = options.runtimeTaskRegistry ?? new InMemoryRuntimeTaskRegistry();
  const abortControllers = new Map<string, AbortController>();
  const borrowedForegroundAgentIds = new Set<string>();
  const initialProfiles = normalizeAgentProfiles(options.profiles ?? [], {
    builtInModelSelectionOverrides: options.builtInModelSelectionOverrides,
  });
  const getProfiles = () => options.getAgentDefinitions?.().activeAgents ?? initialProfiles;
  const autoBackgroundMs = normalizeAutoBackgroundMs(options.autoBackgroundMs);

  const port: SubagentPort & { start: NonNullable<SubagentPort["start"]> } = {
    async launch(
      rawRequest: SubagentLaunchRequest,
      launchOptions?: SubagentLaunchOptions,
    ): Promise<AgentOutput> {
      const { profile, request } = resolveAgentProfileForRequest(getProfiles(), rawRequest);
      const executionRequest = toSubagentExecutionRequest(request);
      const startBackground = () =>
        port.start(executionRequest, {
          signal: launchOptions?.signal,
          ...(launchOptions?.model ? { model: launchOptions.model } : {}),
          ...(launchOptions?.modelOverride ? { modelOverride: launchOptions.modelOverride } : {}),
          ...(launchOptions?.onChildSessionReady
            ? { onChildSessionReady: launchOptions.onChildSessionReady }
            : {}),
        });
      // Agent always runs in the background (switch is on): When the background is disabled for this execution, it will run in the foreground without reporting an error (07-subagent.md "PixCode Current Implementation").
      // The following error reporting branch cannot be used: when always in the background, each Agent call "requests the background", and all executions in the background will fail.
      if (rawRequest.alwaysBackground === true) {
        return launchOptions?.modelOverride?.background === "deny"
          ? port.run(executionRequest, launchOptions)
          : startBackground();
      }
      const backgroundRequested =
        rawRequest.runInBackground === true || profile.background === true;
      if (backgroundRequested) {
        if (launchOptions?.modelOverride?.background === "deny") {
          // Single-execution models and dynamic authentication cannot break away from the parent loop life cycle and enter the background.
          throw createCoreError(
            CoreErrorType.ToolExecutionFailed,
            "Idle-time tasks do not support background agents. Run this agent in the foreground.",
            {
              context: {
                code: AgentErrorCode.BACKGROUND_UNAVAILABLE,
                agentType: rawRequest.agentType,
                parentToolCallId: rawRequest.parentToolCallId,
              },
              recoverable: true,
            },
          );
        }
        return startBackground();
      }
      return port.run(executionRequest, launchOptions);
    },

    async run(
      rawRequest: SubagentRunRequest,
      runOptions?: SubagentRunOptions,
    ): Promise<AgentOutput> {
      const { profile, request } = resolveAgentProfileForRequest(getProfiles(), rawRequest);
      const lifecycle = createSubagentLifecycle(options, request, profile);
      const startedAt = new Date(lifecycle.startedAt);

      registry.register(
        createRuntimeTaskSnapshot({
          isBackgrounded: false,
          lifecycle,
          request,
          startedAt,
          status: "running",
        }),
      );
      try {
        await writeAgentMetadataFile(lifecycle, request, "running");
      } catch (error) {
        // When the startup metadata writing fails, the child runtime has not yet started executing;
        // Keeping the running task will make the parent runtime mistakenly think that there is still a background task and continue to defer.
        registry.remove(lifecycle.agentId);
        throw error;
      }

      const hasForegroundModelOverride = runOptions?.modelOverride?.background === "deny";
      // The only judgment when sending preemption immediately: the executor calls it; the front-end wait Nakamoto run is also called in the same abort, and the two results are the same.
      // It can only be claimed while waiting in the foreground (during the race): after switching to the background, this run will return the startup result within several microtasks, and the executor can still cancel it in time.
      // It will still be canceled when the startup phase, the closing phase (child has completed, failed or idle timeout), the background is prohibited for this execution or the task has ended.
      let claimable = false;
      const decideInputPreemption = (): InputPreemptionHandling => {
        if (!claimable) return "cancel";
        if (registry.get(lifecycle.agentId)?.isBackgrounded === true) return "wait";
        if (!registry.requestBackground(lifecycle.agentId)) return "cancel";
        options.logger?.info("Foreground subagent moved to background", {
          ...traceContextToLogContext(lifecycle.runTraceContext),
          agentId: lifecycle.agentId,
          event: "subagent.foreground.backgrounded",
          module: "core.subagent",
          parentToolCallId: request.parentToolCallId,
          trigger: INPUT_PREEMPTION_ABORT_REASON_KIND,
        });
        return "wait";
      };
      runOptions?.inputPreemption?.register(decideInputPreemption);
      const taskAbort = createSubagentTaskAbortController(
        abortControllers,
        lifecycle.agentId,
        runOptions?.signal,
        // If the caller does not pass the takeover point, it will not take over: the parent's abort will always cancel the child.
        runOptions?.inputPreemption ? decideInputPreemption : undefined,
      );
      if (hasForegroundModelOverride) {
        borrowedForegroundAgentIds.add(lifecycle.agentId);
      }
      const activityWatchdog = createSubagentActivityWatchdog({
        abort: taskAbort.abort,
        lifecycle,
        logger: options.logger,
        request,
        signal: taskAbort.signal,
        timeoutMs: options.inactivityTimeoutMs ?? DEFAULT_MODEL_STREAM_IDLE_TIMEOUT_MS,
      });
      const readyGate = createSubagentSessionReadyGate();
      // Model usage events for this run (completed steps and failed requests). Success path reads childResult.events; child turn
      // When an error is reported, events will not be returned with the error. Failure notifications of failed handover (partial reports, usage) and transfer to the background can only be obtained from here.
      const runModelEvents: SessionEvent[] = [];
      // The SubagentSpawned write has been initiated; the catch in the startup phase determines whether to rewrite the final state based on this, and which write should be ranked after the rewrite.
      let spawnedWritten: Promise<void> | undefined;
      // child persistence/resume may hang permanently before onSessionReady; watchdog and
      // Abort guard must cover the complete setup, and Ready cannot be used as an installation boundary to cancel capabilities.
      activityWatchdog.start();
      const completionPromise = runAgentToCompletion(
        options,
        request,
        lifecycle,
        registry,
        {
          signal: taskAbort.signal,
          ...(runOptions?.model ? { model: runOptions.model } : {}),
          ...(runOptions?.modelOverride ? { modelOverride: runOptions.modelOverride } : {}),
        },
        {
          reportActivity: activityWatchdog.reportActivity,
          onEvent: collectRunModelEvents(lifecycle, runModelEvents),
        },
        {
          onSessionReady: async () => {
            // Reason for repair: After the startup phase is stopped, the persistence of the child is still completed and called here. It turns out that it only checks whether Spawned has started writing:
            // stopTask is submitted first. When killed and Spawned have not started writing, the foreground task will not be canceled until SubagentStopped(stopped) is finished.
            // child, during this period the Spawned sequence after the final state will still be written, and the projection will change the child agent back to running. Initiate a synchronous read before writing instead
            // registry: The task has been removed by the startup catch, changed execution, or is in the final state. Spawned will not be written, and the child will not be allowed to finish.
            // Rejected errors are used only to terminate the child; the result of the Agent is determined by the registry that started the catch.
            const current = registry.get(lifecycle.agentId);
            if (current?.executionId !== lifecycle.executionId || isTerminalRuntimeTask(current)) {
              taskAbort.signal.throwIfAborted();
              throw new Error(`${SUBAGENT_STOPPED_BEFORE_READY_MESSAGE}: ${lifecycle.agentId}`);
            }
            spawnedWritten = emitSubagentEvent(
              options,
              SessionEventType.SubagentSpawned,
              request,
              lifecycle.runTraceContext,
              {
                agentId: lifecycle.agentId,
                taskId: lifecycle.agentId,
                executionId: lifecycle.executionId,
                agentType: request.agentType,
                childSessionId: lifecycle.childSessionId,
                description: request.description,
                prompt: request.prompt,
                parentToolCallId: request.parentToolCallId,
                status: "running",
                allowedTools: [...resolveAllowedTools(profile, options)],
                model: profile.modelSelection
                  ? `${profile.modelSelection.providerId}/${profile.modelSelection.modelId}`
                  : undefined,
              },
            );
            await spawnedWritten;
            runOptions?.onChildSessionReady?.({
              agentId: lifecycle.agentId,
              childSessionId: lifecycle.childSessionId,
              outputFile: lifecycle.outputFile,
            });
            // This task has been canceled during writing (parent cancellation, timeout or stop entry has been abort): the startup wait has ended abnormally, and the child is refused to
            // Ending and no longer running; the final state is written by the start catch or stop entry according to the above rules.
            taskAbort.signal.throwIfAborted();
            readyGate.resolve();
          },
        },
      );
      void completionPromise.catch((error: unknown) => readyGate.reject(error));
      try {
        await guardSubagentPromiseWithAbort(
          readyGate.promise,
          request,
          lifecycle,
          taskAbort.signal,
        );
      } catch (error) {
        activityWatchdog.stop();
        taskAbort.abort(error);
        taskAbort.dispose();
        borrowedForegroundAgentIds.delete(lifecycle.agentId);
        // The parent session events and Agent results in the startup phase are only determined by the registry, and are the same as the main catch after being ready.
        const current = registry.get(lifecycle.agentId);
        const ownExecution = current?.executionId === lifecycle.executionId;
        // Reason for repair: stopTask (capsule single item stop, owner close) first changes this execution to killed, and is responsible for writing
        // SubagentStopped(stopped). It turns out that the record is still removed here: when stopTask finishes writing the product and then reads the registry, it cannot read it, so the final state is not written.
        // The subagent remains Spawned; the Agent results in a normal failure along with the first error. Now the record is kept and the result is the same as the main catch.
        if (ownExecution && current.status === "killed") {
          throw createSubagentStoppedByUserError(lifecycle, request);
        }
        // Remove the following synchronization code that reads spawnedWritten: the subsequent onSessionReady cannot read the task and no longer writes Spawned.
        // Do not touch the record when it already belongs to another execution.
        if (ownExecution) registry.remove(lifecycle.agentId);
        // Reason for repair: When the startup phase is stopped, times out, or fails to start, the persistence of the child is still completed and written out
        // SubagentSpawned, but SubagentStopped is never written here; V4 projection therefore leaves a running,
        // There is no subagent to stop the entry. If you haven't written Spawned, don't write it again; if you have written it, wait until it is finished before adding the final state.
        if (spawnedWritten) {
          const totalDurationMs = Date.now() - lifecycle.startedAt;
          const errorMessage =
            error instanceof Error ? selectExecutionErrorMessage(error) : String(error);
          // Do not wait for the final state to be written: the cancellation result is returned immediately as usual; owner close waits for it to land via track.
          void track(
            spawnedWritten
              .then(
                () =>
                  emitForegroundSubagentFailed(
                    options,
                    request,
                    lifecycle,
                    totalDurationMs,
                    errorMessage,
                  ),
                // SubagentSpawned itself is not written: the parent session does not have this line, so there is no need for a final state.
                () => undefined,
              )
              .catch((emitError: unknown) => {
                options.logger?.warn("Startup-stopped subagent terminal event failed", {
                  ...traceContextToLogContext(lifecycle.runTraceContext),
                  agentId: lifecycle.agentId,
                  errorMessage: emitError instanceof Error ? emitError.message : String(emitError),
                  event: "subagent.startup_stop.terminal_event_failed",
                  module: "core.subagent",
                  parentToolCallId: request.parentToolCallId,
                });
              }),
          );
        }
        throw error;
      }

      options.logger?.info("Explore subagent spawned", {
        ...traceContextToLogContext(lifecycle.runTraceContext),
        agentId: lifecycle.agentId,
        agentType: request.agentType,
        event: "subagent.spawned",
        module: "core.subagent",
        parentToolCallId: request.parentToolCallId,
        status: "started",
      });
      const guardedCompletionPromise = guardSubagentPromiseWithAbort(
        completionPromise,
        request,
        lifecycle,
        taskAbort.signal,
      );

      let autoBackgroundTimer: AutoBackgroundTimer | undefined;
      try {
        autoBackgroundTimer =
          !hasForegroundModelOverride && autoBackgroundMs !== undefined
            ? createAutoBackgroundTimer(
                registry,
                lifecycle.agentId,
                autoBackgroundMs,
                taskAbort.signal,
              )
            : undefined;
        const backgroundRequestPromise = !hasForegroundModelOverride
          ? registry
              .waitForBackgroundRequest(lifecycle.agentId, { signal: taskAbort.signal })
              .then((task) => ({
                kind: task ? ("backgrounded" as const) : ("ignored" as const),
              }))
          : undefined;
        claimable = !hasForegroundModelOverride;
        const foregroundWait = Promise.race([
          guardedCompletionPromise.then((completed) => ({
            completed,
            kind: "completed" as const,
          })),
          ...(backgroundRequestPromise ? [backgroundRequestPromise] : []),
          ...(autoBackgroundTimer ? [autoBackgroundTimer.promise] : []),
        ]);
        let winner: Awaited<typeof foregroundWait> | { error: unknown; kind: "failed" };
        // Reason for repair: Child failure or idle timeout causes the waiting to end abnormally. It turns out that it directly enters the following failure ending, and the claim is always open.
        // The registry is also not read: if it is sent immediately during the closing period, it will be claimed. The executor has to wait until the failed closing is completed, but the registry is marked as background.
        // Exceptions are also treated as waiting results, and all exits are closed to claim and read the registry in the same synchronization code.
        try {
          winner = await foregroundWait;
        } catch (error) {
          winner = { error, kind: "failed" };
        }
        claimable = false;
        // Reason for repair: When transferring to the background and child completion or failure occur almost at the same time, race may select the result of child first, and the result of registry
        // It has been marked as background, and the executor has also pressed wait; returning the result from the foreground is inconsistent with the registry. Subject to registry
        // Take the background branch and the result is sent back via task-notification.
        const movedToBackground =
          winner.kind === "backgrounded" ||
          (!hasForegroundModelOverride && registry.get(lifecycle.agentId)?.isBackgrounded === true);

        if (movedToBackground) {
          taskAbort.detachParent();
          activityWatchdog.stop();
          // When the failure is known, just end with this error: when waiting for the abort to end due to idle timeout, the child may never return.
          const childOutcome: typeof completionPromise =
            winner.kind === "failed" ? Promise.reject(winner.error) : completionPromise;
          void track(
            childOutcome
              .then((completed) =>
                finalizeBackgroundCompletion(options, request, lifecycle, registry, completed),
              )
              .catch((error) =>
                finalizeBackgroundFailure(
                  options,
                  request,
                  lifecycle,
                  registry,
                  error,
                  runModelEvents,
                ),
              )
              .finally(taskAbort.dispose),
            true,
          );
          return createAgentBackgroundedOutput(request, lifecycle);
        }
        if (winner.kind === "failed") throw winner.error;

        const completed =
          winner.kind === "completed" ? winner.completed : await guardedCompletionPromise;
        if (
          registry.get(lifecycle.agentId)?.executionId === lifecycle.executionId &&
          registry.get(lifecycle.agentId)?.status === "killed"
        ) {
          throw createSubagentStoppedByUserError(lifecycle, request);
        }
        autoBackgroundTimer?.cancel();
        activityWatchdog.stop();
        taskAbort.dispose();
        borrowedForegroundAgentIds.delete(lifecycle.agentId);

        let completedClaimed = false;
        registry.update(lifecycle.agentId, (task) => {
          if (task.executionId !== lifecycle.executionId || isTerminalRuntimeTask(task))
            return task;
          completedClaimed = true;
          return {
            ...withoutRuntimeMessageState(task),
            status: "completed",
            completedAt: new Date(),
            output: completed.output,
            usage: {
              durationMs: completed.output.totalDurationMs,
              modelUsage: completed.output.usage,
              toolUseCount: completed.output.totalToolUseCount,
              totalTokens: completed.output.totalTokens,
            },
          };
        });
        if (!completedClaimed) {
          throw createSubagentStoppedByUserError(lifecycle, request);
        }
        await writeCompletedAgentArtifacts(lifecycle, request, completed.output);

        await emitSubagentEvent(
          options,
          SessionEventType.SubagentStopped,
          request,
          lifecycle.runTraceContext,
          {
            agentId: lifecycle.agentId,
            executionId: lifecycle.executionId,
            agentType: request.agentType,
            childSessionId: lifecycle.childSessionId,
            parentToolCallId: request.parentToolCallId,
            status: "completed",
            totalDurationMs: completed.output.totalDurationMs,
            totalToolUseCount: completed.output.totalToolUseCount,
            totalTokens: completed.output.totalTokens,
          },
        );

        options.logger?.info("Explore subagent completed", {
          ...traceContextToLogContext(lifecycle.runTraceContext),
          agentId: lifecycle.agentId,
          durationMs: completed.output.totalDurationMs,
          event: "subagent.completed",
          module: "core.subagent",
          status: "completed",
          totalToolUseCount: completed.output.totalToolUseCount,
          totalTokens: completed.output.totalTokens,
        });

        return completed.output;
      } catch (error) {
        activityWatchdog.stop();
        taskAbort.dispose();
        borrowedForegroundAgentIds.delete(lifecycle.agentId);
        if (
          registry.get(lifecycle.agentId)?.executionId === lifecycle.executionId &&
          registry.get(lifecycle.agentId)?.status === "killed"
        ) {
          // Bug root cause: After a single stop has been committed and killed, the late rejection of abort guard will overwrite it as failed.
          // Only ends the original Agent tool without canceling the parent turn or pretending it is completed.
          throw createSubagentStoppedByUserError(lifecycle, request);
        }
        if (
          registry.get(lifecycle.agentId)?.executionId === lifecycle.executionId &&
          isTerminalRuntimeTask(registry.get(lifecycle.agentId)!)
        ) {
          throw error;
        }
        const totalDurationMs = Date.now() - lifecycle.startedAt;
        // Reason for repair (2026-11-09): error.message was originally read directly here. child turn throws Turn failure wrapper,
        // The message is "Turn execution failed", the original text of provider is in cause; task error (TaskOutput reads it),
        // metadata.json, output file, and SubagentStopped therefore all have wrapper literals. The root cause is the same as the background failure.
        const errorMessage =
          error instanceof Error ? selectExecutionErrorMessage(error) : String(error);
        let failedClaimed = false;
        registry.update(lifecycle.agentId, (task) => {
          if (task.executionId !== lifecycle.executionId || isTerminalRuntimeTask(task))
            return task;
          failedClaimed = true;
          return {
            ...withoutRuntimeMessageState(task),
            status: "failed",
            completedAt: new Date(),
            error: errorMessage,
            usage: { durationMs: totalDurationMs },
          };
        });
        if (!failedClaimed) throw error;
        await writeFailedAgentArtifacts(lifecycle, request, errorMessage);
        await emitForegroundSubagentFailed(
          options,
          request,
          lifecycle,
          totalDurationMs,
          errorMessage,
        );

        // Reason for repair (2026-11-09): The agentId was originally only written in the context of the wrapper below, and the executor did not write the context
        // To the model; when the error of the sub-turn itself is CoreError, it is directly transmitted transparently. The parent model therefore only gets the original text of the provider,
        // You cannot use SendMessage to continue a subagent that has run many steps. The task has been recorded as failed, and the handover data is linked to the error thrown.
        const usage = aggregateModelUsage(runModelEvents);
        const handback = {
          agentId: lifecycle.agentId,
          report: findLatestSubagentStepText(runModelEvents),
          // The handover schema is required to be non-negative; the time taken when the wall clock is dialed back is negative, and the entire handover (including agentId) cannot be discarded by verification.
          totalDurationMs: Math.max(0, totalDurationMs),
          totalToolUseCount: countSubagentStepToolCalls(runModelEvents),
          ...(usage?.totalTokens === undefined ? {} : { totalTokens: usage.totalTokens }),
        };
        if (isCoreError(error)) {
          throw withAgentFailureHandback(error, handback);
        }

        throw withAgentFailureHandback(
          createCoreError(CoreErrorType.ToolExecutionFailed, "Explore subagent failed", {
            cause: error instanceof Error ? error : undefined,
            // This layer only describes the life cycle failure of the parent Agent toolcall; the real provider/model
            // The error is in the cause chain and should be used as the main summary of the UI hover and parent model tool result.
            context: withErrorPayloadRole(
              {
                code: AgentErrorCode.CHILD_RUNTIME_FAILED,
                agentId: lifecycle.agentId,
                agentType: request.agentType,
                parentToolCallId: request.parentToolCallId,
              },
              ErrorPayloadRole.Wrapper,
            ),
            recoverable: true,
          }),
          handback,
        );
      } finally {
        activityWatchdog.stop();
        autoBackgroundTimer?.cancel();
      }
    },

    async start(
      rawRequest: SubagentStartRequest,
      startOptions?: SubagentStartOptions,
    ): Promise<AgentBackgroundedOutput> {
      const { profile, request } = resolveAgentProfileForRequest(getProfiles(), rawRequest);
      const lifecycle = createSubagentLifecycle(options, request, profile);
      const startedAt = new Date(lifecycle.startedAt);
      const output = createAgentBackgroundedOutput(request, lifecycle);

      registry.register(
        createRuntimeTaskSnapshot({
          isBackgrounded: true,
          lifecycle,
          request,
          startedAt,
          status: "running",
        }),
      );
      try {
        await writeAgentMetadataFile(lifecycle, request, "running");
      } catch (error) {
        // Remove registry records when setup fails to avoid fake running background tasks.
        registry.remove(lifecycle.agentId);
        throw error;
      }

      const taskAbort = createSubagentTaskAbortController(abortControllers, lifecycle.agentId);
      if (startOptions?.signal?.aborted) {
        taskAbort.abort(startOptions.signal.reason);
      }
      const readyGate = createSubagentSessionReadyGate();
      void track(
        runBackgroundAgent(
          options,
          request,
          lifecycle,
          registry,
          {
            signal: taskAbort.signal,
            ...(startOptions?.model ? { model: startOptions.model } : {}),
            ...(startOptions?.modelOverride ? { modelOverride: startOptions.modelOverride } : {}),
          },
          {
            onSessionReady: async () => {
              await emitSubagentEvent(
                options,
                SessionEventType.SubagentSpawned,
                request,
                lifecycle.runTraceContext,
                {
                  agentId: lifecycle.agentId,
                  taskId: lifecycle.agentId,
                  executionId: lifecycle.executionId,
                  agentType: request.agentType,
                  background: true,
                  childSessionId: lifecycle.childSessionId,
                  description: request.description,
                  prompt: request.prompt,
                  parentToolCallId: request.parentToolCallId,
                  status: "running",
                  allowedTools: [...resolveAllowedTools(profile, options)],
                  outputFile: lifecycle.outputFile,
                  model: profile.modelSelection
                    ? `${profile.modelSelection.providerId}/${profile.modelSelection.modelId}`
                    : undefined,
                },
              );
              startOptions?.onChildSessionReady?.({
                agentId: lifecycle.agentId,
                childSessionId: lifecycle.childSessionId,
                outputFile: lifecycle.outputFile,
              });
              readyGate.resolve();
            },
            onSessionStartFailed: readyGate.reject,
          },
          taskAbort.dispose,
        ),
        true,
      );
      try {
        await readyGate.promise;
      } catch (error) {
        taskAbort.abort(error);
        registry.remove(lifecycle.agentId);
        throw error;
      }

      options.logger?.info("Explore subagent background task started", {
        ...traceContextToLogContext(lifecycle.runTraceContext),
        agentId: lifecycle.agentId,
        agentType: request.agentType,
        event: "subagent.background.started",
        module: "core.subagent",
        parentToolCallId: request.parentToolCallId,
        status: "started",
      });
      return output;
    },

    async getTask(taskId: string): Promise<SubagentTaskSnapshot | undefined> {
      return registry.get(taskId);
    },

    async backgroundTask(taskId: string): Promise<SubagentTaskSnapshot | undefined> {
      if (borrowedForegroundAgentIds.has(taskId)) {
        return registry.get(taskId);
      }
      registry.requestBackground(taskId);
      return registry.get(taskId);
    },

    async waitForTask(
      taskId: string,
      waitOptions?: SubagentWaitOptions,
    ): Promise<SubagentTaskSnapshot | undefined> {
      return registry.waitForTerminal(taskId, { signal: waitOptions?.signal });
    },

    async stopTask(
      taskId: string,
      stopOptions?: SubagentStopOptions,
    ): Promise<SubagentTaskSnapshot | undefined> {
      if (stopOptions?.signal?.aborted) {
        throw stopOptions.signal.reason ?? new Error("Subagent stop aborted");
      }
      const task = registry.get(taskId);
      if (!task || task.type !== "local_agent") return undefined;
      if (
        stopOptions?.expectedExecutionId !== undefined &&
        task.executionId !== stopOptions.expectedExecutionId
      )
        return undefined;
      if (isTerminalRuntimeTask(task)) return undefined;

      const stopped = createBackgroundStoppedTask(registry, task, stopOptions?.initiator);
      if (!stopped) return undefined;
      // The final state update will wake up the waiter and clean up the map. You must first hold the controller reference for this execution.
      const controller = abortControllers.get(taskId);
      let claimed = false;
      registry.update(taskId, (current) => {
        if (current !== stopped.previousTask || isTerminalRuntimeTask(current)) return current;
        claimed = true;
        return stopped.task;
      });
      if (!claimed) return undefined;
      const abortTask = (): void => {
        controller?.abort(new Error(`${BACKGROUND_AGENT_STOPPED_STATE.message}: ${taskId}`));
        if (abortControllers.get(taskId) === controller) abortControllers.delete(taskId);
      };
      try {
        return await finalizeBackgroundStopped(options, registry, stopped, abortTask);
      } finally {
        abortTask();
      }
    },

    async sendMessage(
      request: SubagentSendMessageRequest,
      sendOptions?: SubagentSendMessageOptions,
    ): Promise<SubagentSendMessageResult> {
      return sendMessageToLocalAgent(
        options,
        getProfiles,
        registry,
        abortControllers,
        request,
        sendOptions,
        track,
        (childSessionId) => liveChildRuns.has(childSessionId),
      );
    },
  };

  // The background only breaks away from the parent turn; the owner always holds the real execution and closing chain, and cannot treat the abort guard return as closing completion.
  const admit =
    <A extends unknown[], R>(operation: (...args: A) => Promise<R>) =>
    (...args: A): Promise<R> => {
      if (closed) return Promise.reject(new Error("Subagent owner is closed"));
      return track(operation(...args));
    };
  return {
    ...port,
    launch: admit(port.launch),
    run: admit(port.run),
    start: admit(port.start),
    sendMessage: admit(port.sendMessage!),
    close: () => {
      closed = true;
      closePromise ??= (async () => {
        // Submit the final state first and then cancel along the single-task stop chain to avoid abort guard competing with the stop entry to release the final state.
        // All stops are initiated in parallel; if a certain final state fails to be written, it must continue to broadcast owner cancellation.
        const stopped = await Promise.allSettled(
          Object.values(registry.all())
            .filter((task) => task.type === "local_agent" && !isTerminalRuntimeTask(task))
            .map((task) => port.stopTask!(task.taskId)),
        );
        shutdown.abort(new Error("Session runtime closed"));
        for (const controller of abortControllers.values())
          controller.abort(shutdown.signal.reason);
        while (pending.size > 0) await Promise.allSettled(pending);
        // The release failure belongs to this attempt; it cannot be written to the permanent event error account, otherwise it cannot be closed even if the retry is successful.
        const errors = [...cleanupErrors];
        try {
          await options.closeOwnedRuntimes?.();
        } catch (error) {
          errors.push(error);
        }
        for (const result of stopped) if (result.status === "rejected") errors.push(result.reason);
        if (errors.length > 0) throw new AggregateError(errors, "Subagent cleanup failed");
      })().catch((error) => {
        closePromise = undefined;
        throw error;
      });
      return closePromise;
    },
  };
}

interface SubagentLifecycle {
  agentId: string;
  executionId: string;
  childSessionId: SessionId;
  metadataFile: string;
  outputFile: string;
  taskOutputFile: string;
  profile: AgentProfile;
  startedAt: number;
  runTraceContext: TraceContext;
  childTraceContext: TraceContext;
}

type AgentProfileResolution =
  | { kind: "matched"; profile: AgentProfile }
  | { availableAgentTypes: readonly string[]; kind: "not_found" }
  | {
      availableAgentTypes: readonly string[];
      kind: "ambiguous";
      matches: readonly string[];
    };

interface AutoBackgroundTimer {
  cancel(): void;
  promise: Promise<{ kind: "backgrounded" | "ignored" }>;
}

interface SubagentTaskAbortHandle {
  abort(reason?: unknown): void;
  detachParent(): void;
  dispose(): void;
  signal: AbortSignal;
}

function createSubagentTaskAbortController(
  abortControllers: Map<string, AbortController>,
  agentId: string,
  parentSignal?: AbortSignal,
  decideInputPreemption?: () => InputPreemptionHandling,
): SubagentTaskAbortHandle {
  const controller = new AbortController();
  abortControllers.set(agentId, controller);
  const onParentAbort = (): void => {
    const reason = parentSignal?.reason;
    // Send preemption immediately and judge it as wait: the child has been transferred to the background and will not be canceled with the parent.
    if (isInputPreemptionAbortReason(reason) && decideInputPreemption?.() === "wait") return;
    controller.abort(reason ?? new Error(`Subagent task aborted: ${agentId}`));
  };
  if (parentSignal?.aborted) {
    onParentAbort();
  } else {
    parentSignal?.addEventListener("abort", onParentAbort, { once: true });
  }

  const detachParent = (): void => {
    parentSignal?.removeEventListener("abort", onParentAbort);
  };
  const dispose = (): void => {
    detachParent();
    if (abortControllers.get(agentId) === controller) {
      abortControllers.delete(agentId);
    }
  };

  return {
    abort: (reason?: unknown) => controller.abort(reason),
    detachParent,
    dispose,
    signal: controller.signal,
  };
}

function normalizeAutoBackgroundMs(value: number | undefined): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return undefined;
  }
  return Math.trunc(value);
}

function createAutoBackgroundTimer(
  registry: RuntimeTaskRegistry,
  agentId: string,
  timeoutMs: number,
  signal?: AbortSignal,
): AutoBackgroundTimer {
  let finished = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let resolvePromise!: (value: { kind: "backgrounded" | "ignored" }) => void;

  const complete = (value: { kind: "backgrounded" | "ignored" }): void => {
    if (finished) return;
    finished = true;
    if (timer) clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
    resolvePromise(value);
  };
  const onAbort = (): void => {
    complete({ kind: "ignored" });
  };
  const promise = new Promise<{ kind: "backgrounded" | "ignored" }>((resolve) => {
    resolvePromise = resolve;
    if (signal?.aborted) {
      complete({ kind: "ignored" });
      return;
    }

    timer = setTimeout(() => {
      complete({
        kind: registry.requestBackground(agentId) ? "backgrounded" : "ignored",
      });
    }, timeoutMs);
    signal?.addEventListener("abort", onAbort, { once: true });
  });

  return {
    cancel: () => complete({ kind: "ignored" }),
    promise,
  };
}

function resolveAgentProfileForRequest(
  profiles: readonly AgentProfile[],
  request: SubagentRunRequest,
): { profile: AgentProfile; request: SubagentRunRequest } {
  const resolution = resolveAgentProfileByType(profiles, request.agentType);
  if (resolution.kind === "matched") {
    const { profile } = resolution;
    return {
      profile,
      request:
        profile.name === request.agentType
          ? request
          : {
              ...request,
              // Models may be approximated by case/delimiter subagent_type; follow-up
              // Toolset, events and metadata all depend on canonical agentType and must be uniformly converged at the entrance.
              agentType: profile.name,
            },
    };
  }

  if (resolution.kind === "ambiguous") {
    throw createCoreError(
      CoreErrorType.ToolExecutionFailed,
      [
        `Agent type '${request.agentType}' is ambiguous`,
        `matches ${resolution.matches.join(", ")}`,
        `Use the exact name: ${resolution.matches.join(" or ")}`,
      ].join(" — "),
      {
        context: {
          code: AgentErrorCode.UNKNOWN_AGENT_TYPE,
          agentType: request.agentType,
          matches: resolution.matches,
          parentToolCallId: request.parentToolCallId,
        },
        recoverable: true,
      },
    );
  }

  throw createCoreError(
    CoreErrorType.ToolExecutionFailed,
    `Agent type '${request.agentType}' not found. Available agents: ${resolution.availableAgentTypes.join(", ")}`,
    {
      context: {
        code: AgentErrorCode.UNKNOWN_AGENT_TYPE,
        agentType: request.agentType,
        availableAgentTypes: resolution.availableAgentTypes,
        parentToolCallId: request.parentToolCallId,
      },
      recoverable: true,
    },
  );
}

function resolveAgentProfileByType(
  profiles: readonly AgentProfile[],
  requestedAgentType: string,
): AgentProfileResolution {
  const exact = profiles.find((candidate) => candidate.name === requestedAgentType);
  if (exact) return { kind: "matched", profile: exact };

  const availableAgentTypes = profiles.map((profile) => profile.name);

  const requestedNormalized = normalizeAgentTypeForMatch(requestedAgentType);
  if (!requestedNormalized) return { availableAgentTypes, kind: "not_found" };

  const normalizedMatches = profiles.filter(
    (candidate) => normalizeAgentTypeForMatch(candidate.name) === requestedNormalized,
  );
  if (normalizedMatches.length === 1) {
    return { kind: "matched", profile: normalizedMatches[0] };
  }
  if (normalizedMatches.length > 1) {
    return {
      availableAgentTypes,
      kind: "ambiguous",
      matches: normalizedMatches.map((profile) => profile.name),
    };
  }

  return { availableAgentTypes, kind: "not_found" };
}

function normalizeAgentTypeForMatch(agentType: string): string | undefined {
  const normalized = agentType
    .trim()
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{White_Space}\p{Pd}_]+/gu, "");
  return normalized.length > 0 ? normalized : undefined;
}

function toSubagentExecutionRequest(request: SubagentLaunchRequest): SubagentRunRequest {
  const {
    alwaysBackground: _alwaysBackground,
    runInBackground: _runInBackground,
    ...executionRequest
  } = request;
  return executionRequest;
}

function createSubagentLifecycle(
  options: ExploreSubagentPortOptions,
  request: SubagentRunRequest,
  profile: AgentProfile,
): SubagentLifecycle {
  const agentId = options.createAgentId?.() ?? `agent_${crypto.randomUUID()}`;
  const childSessionId = createSessionId(`subagent_${agentId}`);
  const startedAt = Date.now();
  const agentOutputDir = join(
    resolveAgentOutputRootDir(options.outputRootDir),
    request.sessionId,
    agentId,
  );
  const metadataFile = join(agentOutputDir, "metadata.json");
  const outputFile = join(agentOutputDir, "output.txt");
  const taskOutputFile = join(agentOutputDir, "task.output");
  const runTraceContext = createChildTraceContext(request.trace, {
    sessionId: request.sessionId,
    turnId: request.turnId,
    attributes: {
      agentId,
      agentType: request.agentType,
      parentToolCallId: request.parentToolCallId,
    },
  });
  const childTraceContext = createChildTraceContext(runTraceContext, {
    sessionId: childSessionId,
    rootSessionId: runTraceContext.rootSessionId ?? request.sessionId,
    turnId: request.turnId,
    attributes: {
      agentId,
      agentType: request.agentType,
      parentSessionId: request.sessionId,
      parentToolCallId: request.parentToolCallId,
    },
  });

  return {
    agentId,
    executionId: crypto.randomUUID(),
    childSessionId,
    metadataFile,
    outputFile,
    taskOutputFile,
    profile,
    startedAt,
    runTraceContext,
    childTraceContext,
  };
}

function createSubagentLifecycleFromTask(
  options: ExploreSubagentPortOptions,
  request: SubagentRunRequest,
  profile: AgentProfile,
  task: RuntimeTaskSnapshot,
): SubagentLifecycle | undefined {
  if (!task.childSessionId) return undefined;
  const agentId = task.agentId;
  const childSessionId = task.childSessionId;
  const startedAt = Date.now();
  // The output directory set for this run will continue to be used; when the snapshot does not have an outputFile, it will be calculated according to the original rules (maintaining the behavior before the introduction of structured fields).
  const agentOutputDir = task.outputFile
    ? dirname(task.outputFile)
    : join(resolveAgentOutputRootDir(options.outputRootDir), request.sessionId, agentId);
  const metadataFile = join(agentOutputDir, "metadata.json");
  const outputFile = join(agentOutputDir, "output.txt");
  const taskOutputFile = join(agentOutputDir, "task.output");
  const runTraceContext = createChildTraceContext(request.trace, {
    sessionId: request.sessionId,
    turnId: request.turnId,
    attributes: {
      agentId,
      agentType: request.agentType,
      parentToolCallId: request.parentToolCallId,
      resumed: true,
    },
  });
  const childTraceContext = createChildTraceContext(runTraceContext, {
    sessionId: childSessionId,
    rootSessionId: runTraceContext.rootSessionId ?? request.sessionId,
    turnId: request.turnId,
    attributes: {
      agentId,
      agentType: request.agentType,
      parentSessionId: request.sessionId,
      parentToolCallId: request.parentToolCallId,
      resumed: true,
    },
  });

  return {
    agentId,
    executionId: crypto.randomUUID(),
    childSessionId,
    metadataFile,
    outputFile,
    taskOutputFile,
    profile,
    startedAt,
    runTraceContext,
    childTraceContext,
  };
}

async function sendMessageToLocalAgent(
  options: ExploreSubagentPortOptions,
  getProfiles: () => readonly AgentProfile[],
  registry: RuntimeTaskRegistry,
  abortControllers: Map<string, AbortController>,
  request: SubagentSendMessageRequest,
  sendOptions: SubagentSendMessageOptions | undefined,
  track: <T>(work: Promise<T>, critical?: boolean) => Promise<T>,
  hasLiveChildRun: (childSessionId: SessionId) => boolean,
): Promise<SubagentSendMessageResult> {
  if (sendOptions?.signal?.aborted) {
    return createSendMessageFailure(request, `SendMessage was aborted for ${request.to}.`);
  }

  let task = registry.get(request.to);
  if (!task) {
    // Reason for repair (2026-11-10): The registry is only in the process memory. After cold recovery, the previous subagents are not in it. The original direct return cannot be found.
    // Even if the parent model holds the agentId in the transcript, it cannot be continued. Rebuild the final state snapshot according to metadata.json and follow the same recovery path below.
    const restored = await restoreLocalAgentTaskFromRunMetadata(options, request);
    // Another SendMessage while reading the file may have restored the same target: subject to the registry, no second runtime will be started.
    // This only coordinates calls within this process. When two processes open the same parent session at the same time, both parties may restore the same metadata.json from the same
    // child; The current product does not support multiple processes opening the same session at the same time, so no cross-process lock is added (07-subagent.md "SendMessage current scope").
    task = registry.get(request.to) ?? restored;
  }
  if (!task || task.type !== "local_agent") {
    // Text (2026-11-14, 07-subagent.md): PixCode does not list tools for contactable objects, and the second line points to the agentId in the Agent results.
    return createSendMessageFailure(
      request,
      `No agent named '${request.to}' is reachable.\nUse the agentId returned in the Agent result to message a local agent.`,
    );
  }

  const message = createRuntimeTaskPendingMessage(request);
  if (!isTerminalRuntimeTask(task)) {
    return deliverMessageToRunningAgent(registry, task, message);
  }

  // Reason for repair (2026-11-10): It turns out that only whether the registry is finalized here. When the watchdog times out and stops, the runner submits first.
  // failed/killed, the child runtime is still finishing after receiving the abort; at this time, recovery will start again on the same child session
  // runtime, two runs are staggered to write this child session. Refuse to restore before the end of the old run, and the final state of the registry remains unchanged.
  if (task.childSessionId !== undefined && hasLiveChildRun(task.childSessionId)) {
    options.logger?.info("Refused to resume a local agent whose previous run is still stopping", {
      ...traceContextToLogContext(request.trace),
      agentId: task.agentId,
      childSessionId: task.childSessionId,
      event: "subagent.send_message.resume_refused",
      module: "core.subagent",
      parentToolCallId: request.parentToolCallId,
      reason: "previous_run_stopping",
    });
    return createSendMessageFailure(
      request,
      `Cannot resume local agent ${task.agentId}: its previous run is still stopping. Wait a moment, then send the message again. If this keeps failing, start a new Agent instead.`,
    );
  }

  return resumeTerminalAgentInBackground(
    options,
    getProfiles(),
    registry,
    abortControllers,
    task,
    request,
    message,
    sendOptions,
    track,
  );
}

async function deliverMessageToRunningAgent(
  registry: RuntimeTaskRegistry,
  task: RuntimeTaskSnapshot,
  message: RuntimeTaskPendingMessage,
): Promise<SubagentSendMessageResult> {
  if (task.messageSink) {
    try {
      const delivery = await task.messageSink.send(message);
      return createSendMessageSuccess(task, message, delivery);
    } catch {
      registry.queueMessage(task.taskId, message);
      return createSendMessageSuccess(task, message, "queued");
    }
  }

  registry.queueMessage(task.taskId, message);
  return createSendMessageSuccess(task, message, "queued");
}

async function resumeTerminalAgentInBackground(
  options: ExploreSubagentPortOptions,
  profiles: readonly AgentProfile[],
  registry: RuntimeTaskRegistry,
  abortControllers: Map<string, AbortController>,
  task: RuntimeTaskSnapshot,
  request: SubagentSendMessageRequest,
  message: RuntimeTaskPendingMessage,
  sendOptions: SubagentSendMessageOptions | undefined,
  track: <T>(work: Promise<T>, critical?: boolean) => Promise<T>,
): Promise<SubagentSendMessageResult> {
  const profile = profiles.find((candidate) => candidate.name === task.agentType);
  if (!profile) {
    return createSendMessageFailure(
      request,
      `Cannot resume local agent ${task.agentId}: profile ${task.agentType} is unavailable.`,
    );
  }

  const resumeRequest: SubagentRunRequest = {
    sessionId: request.sessionId,
    turnId: request.turnId,
    parentToolCallId: request.parentToolCallId,
    agentType: task.agentType,
    // summary is only used for preview and does not change the task description.
    // Reason for fix: Use summary as description when restoring. The completion notification and card title will become the summary of this message.
    description: task.description,
    prompt: request.message,
    workingDirectory: request.workingDirectory,
    workspaceRoot: request.workspaceRoot,
    trace: request.trace,
  };
  const lifecycle = createSubagentLifecycleFromTask(options, resumeRequest, profile, task);
  if (!lifecycle) {
    return createSendMessageFailure(
      request,
      `Cannot resume local agent ${task.agentId}: missing child session id.`,
    );
  }
  const startedAt = new Date(lifecycle.startedAt);
  const previousTask = task;
  registry.register(
    createRuntimeTaskSnapshot({
      isBackgrounded: true,
      lifecycle,
      request: resumeRequest,
      startedAt,
      status: "running",
    }),
  );
  try {
    await writeAgentMetadataFile(lifecycle, resumeRequest, "running", {
      resumedAt: new Date().toISOString(),
      resumedFromMessageId: message.id,
    });
  } catch (error) {
    // If SendMessage resume setup fails, the original terminal task cannot be overwritten;
    // Restore the old snapshot to prevent a new unstarted turn from being stuck running.
    registry.register(previousTask);
    throw error;
  }

  const taskAbort = createSubagentTaskAbortController(abortControllers, lifecycle.agentId);
  const readyGate = createSubagentSessionReadyGate();
  void track(
    runBackgroundAgent(
      options,
      resumeRequest,
      lifecycle,
      registry,
      {
        signal: taskAbort.signal,
        model: sendOptions?.model,
        modelOverride: sendOptions?.modelOverride,
      },
      {
        resumeFromStore: true,
        onSessionReady: async () => {
          await emitSubagentEvent(
            options,
            SessionEventType.SubagentSpawned,
            resumeRequest,
            lifecycle.runTraceContext,
            {
              agentId: lifecycle.agentId,
              taskId: lifecycle.agentId,
              executionId: lifecycle.executionId,
              agentType: resumeRequest.agentType,
              background: true,
              childSessionId: lifecycle.childSessionId,
              description: resumeRequest.description,
              outputFile: lifecycle.outputFile,
              parentToolCallId: resumeRequest.parentToolCallId,
              prompt: resumeRequest.prompt,
              resumed: true,
              status: "running",
            },
          );
          readyGate.resolve();
        },
        onSessionStartFailed: readyGate.reject,
      },
      taskAbort.dispose,
    ),
    true,
  );
  try {
    await readyGate.promise;
  } catch (error) {
    taskAbort.abort(error);
    registry.register(previousTask);
    throw error;
  }
  // The terminal state belongs to the old snapshot, but the resume output path belongs to the new lifecycle;
  // The optional outputFile of the old snapshot cannot be used for this provider-visible result.
  return createSendMessageSuccess(
    { ...task, outputFile: lifecycle.outputFile },
    message,
    "resumed_background",
  );
}

/**
 * After cold recovery, there is no such sub-agent in the registry: According to the output file recorded by the parent transcript, read the metadata.json in the same directory to reconstruct the final state snapshot.
 * For SendMessage to continue. metadata.json is the only final state retained across processes (see readSubagentRunMetadata); the index is only from this session
 * transcript, so only subagents of this session can be retrieved.
 * The snapshot is not written into the registry first: the recovery path will register the running file synchronously, and when it fails, it will be written back as an old snapshot.
 */
async function restoreLocalAgentTaskFromRunMetadata(
  options: ExploreSubagentPortOptions,
  request: SubagentSendMessageRequest,
): Promise<RuntimeTaskSnapshot | undefined> {
  // Only write one piece of info for each retrieval: the result or the reason for not recovering. Only when there is no target in the registry (after cold recovery, to is written incorrectly) do we get here, and the frequency is very low.
  const log = (outcome: string, context: Record<string, unknown> = {}) =>
    options.logger?.info("Local agent cold restore from run metadata", {
      ...traceContextToLogContext(request.trace),
      agentId: request.to,
      event: "subagent.send_message.cold_restore",
      module: "core.subagent",
      outcome,
      parentToolCallId: request.parentToolCallId,
      ...context,
    });
  // Reason for repair (2026-11-10): Originally, <outputRootDir>/<parent session>/<agentId> was calculated based on the current configuration, but could not be found after the user changed the storage configuration;
  // Now only the output file noted in the parent transcript is used, and the path has only one source.
  const outputFile = options.findTranscriptAgentOutputFile?.(request.to);
  if (!outputFile) {
    log("not_in_transcript");
    return undefined;
  }
  const run = await readSubagentRunMetadata({ agentId: request.to, outputFile });
  if (!run) {
    log("no_metadata");
    return undefined;
  }
  if (!run.childSessionId || !run.profileId || run.parentSessionId !== request.sessionId) {
    // Note the mismatched field names: distinguish whether metadata.json has a missing field or whether it belongs to another parent session.
    const mismatch = Object.entries({
      childSessionId: !run.childSessionId,
      parentSessionId: run.parentSessionId !== request.sessionId,
      profileId: !run.profileId,
    }).flatMap(([field, wrong]) => (wrong ? [field] : []));
    log("metadata_mismatch", { mismatch });
    return undefined;
  }
  const childUpdatedAt = await options.readChildSessionUpdatedAt?.(run.childSessionId);
  // Unable to continue from history when child session does not exist.
  if (options.readChildSessionUpdatedAt && childUpdatedAt === undefined) {
    log("child_session_missing", { childSessionId: run.childSessionId });
    return undefined;
  }
  const status = restoredTaskStatus(run.status, childUpdatedAt);
  if (!status) {
    log("may_be_running_elsewhere", { childSessionId: run.childSessionId, childUpdatedAt });
    return undefined;
  }
  // The snapshot is just rebuilt here: subsequent recovery may still fail (for example, the profile is no longer available), so it is not called restored.
  log("snapshot_rebuilt", {
    childSessionId: run.childSessionId,
    metadataStatus: run.status,
    restoredStatus: status,
  });
  // Only fill in the fields that can be read by the recovery path: a new running snapshot will be registered simultaneously during recovery, and this will only be written back to the registry when recovery fails.
  // outputFile must be brought: the restored run writes metadata.json according to its directory, otherwise it will be written to the currently configured directory, as noted in the transcript
  // That copy is stuck in the old state, and the next cold recovery will read the expired final state.
  return {
    taskId: request.to,
    agentId: request.to,
    agentType: run.profileId,
    childSessionId: run.childSessionId,
    description: run.description ?? "",
    isBackgrounded: true,
    notified: true,
    outputFile,
    parentSessionId: request.sessionId,
    startedAt: new Date(),
    status,
    taskType: "local_agent",
    type: "local_agent",
  };
}

function restoredTaskStatus(
  status: SubagentRunMetadataStatus,
  childUpdatedAt: number | undefined,
): RuntimeTaskSnapshot["status"] | undefined {
  switch (status) {
    case "completed":
      return "completed";
    case "failed":
      return "failed";
    case "stopped":
      return "killed";
    case "running":
      // No final state was written down for that run. If the child stops writing before the process starts, it will be interrupted by the process exit (reconciled with the interruption during recovery).
      // Use the same writing time to judge, see collectPreviousRuntimeAgentInterruptions); otherwise, there may be other processes running it and it will not be restored.
      // Reconciliation also requires that the child has no final state, which is not required here: when the child has the final result, it will still be restored by failed, and the continuation will not be affected.
      // Just successful copywriting stopped (failed).
      return childUpdatedAt !== undefined && childUpdatedAt < performance.timeOrigin
        ? "failed"
        : undefined;
  }
}

function createRuntimeTaskPendingMessage(
  request: SubagentSendMessageRequest,
): RuntimeTaskPendingMessage {
  return {
    id: `msg_${crypto.randomUUID()}`,
    isMeta: true,
    message: request.message,
    origin: {
      kind: "coordinator",
      toolCallId: String(request.parentToolCallId),
    },
    queuedAt: new Date(),
    summary: request.summary,
    traceContext: request.trace,
  };
}

function createSendMessageSuccess(
  task: Pick<RuntimeTaskSnapshot, "agentId" | "outputFile" | "status" | "taskId">,
  message: RuntimeTaskPendingMessage,
  delivery: NonNullable<SubagentSendMessageResult["delivery"]>,
): SubagentSendMessageResult {
  const providerMessage =
    delivery === "queued"
      ? `Message queued for delivery to ${task.agentId} at its next tool round.`
      : delivery === "resumed_background"
        ? `Agent "${task.agentId}" was stopped (${task.status}); resumed it in the background with your message. You'll be notified when it finishes. Output: ${task.outputFile}`
        : `Message ${message.id} was sent to its active turn for local agent ${task.agentId}.`;
  return {
    status: "success",
    messageId: message.id,
    delivery,
    agentId: task.agentId,
    taskId: task.taskId,
    outputFile: task.outputFile,
    message: providerMessage,
  };
}

function createSendMessageFailure(
  request: SubagentSendMessageRequest,
  error: string,
): SubagentSendMessageResult {
  return {
    status: "failed",
    messageId: `msg_${crypto.randomUUID()}`,
    agentId: request.to,
    error,
    message: error,
  };
}

async function runAgentToCompletion(
  options: ExploreSubagentPortOptions,
  request: SubagentRunRequest,
  lifecycle: SubagentLifecycle,
  registry: RuntimeTaskRegistry,
  runOptions?: SubagentRunOptions,
  monitorOptions: { onEvent?: (event: SessionEvent) => void; reportActivity?: () => void } = {},
  executionOptions: SubagentExecutionOptions = {},
): Promise<{ events: SessionEvent[]; output: AgentCompletedOutput }> {
  let sessionReady = false;
  const notifySessionReady = async () => {
    if (sessionReady) return;
    await executionOptions.onSessionReady?.();
    sessionReady = true;
  };
  const childResult = await options.runExploreAgent(
    {
      agentId: lifecycle.agentId,
      executionId: lifecycle.executionId,
      agentType: request.agentType,
      allowedTools: resolveAllowedTools(lifecycle.profile, options),
      // Explicit background Agent's child tool will be mirrored to the parent session;
      // In the past, losing this source would cause the parent to accidentally close the still-running child tool as a foreground orphan. Must here
      // Keep the getter, and when the foreground is subsequently transferred to the background, each mirror event will read the current value of the registry.
      // Instead of continuing to carry the false snapshot when the child was started.
      get background() {
        return registry.get(lifecycle.agentId)?.isBackgrounded === true;
      },
      disallowedTools: lifecycle.profile.disallowedTools,
      sessionId: lifecycle.childSessionId,
      description: request.description,
      maxTurns: lifecycle.profile.maxTurns,
      onEvent: monitorOptions.onEvent,
      onSessionReady: notifySessionReady,
      permissionMode: lifecycle.profile.permissionMode,
      prompt: request.prompt,
      profile: lifecycle.profile,
      registerMessageSink: createMessageSinkRegistration(options, lifecycle, registry),
      reportActivity: monitorOptions.reportActivity,
      resumeFromStore: executionOptions.resumeFromStore,
      systemPrompt: lifecycle.profile.systemPrompt,
      workingDirectory: request.workingDirectory,
      workspaceRoot: request.workspaceRoot,
      traceContext: lifecycle.childTraceContext,
    },
    runOptions,
  );
  // Test stubs and old injection implementations may not yet actively call the readiness hook; the real AgentRuntime will
  // Called after persist. Fallback only ensures compatibility and does not change the persist-before-spawn order of production links.
  await notifySessionReady();

  const usage = aggregateModelUsage(childResult.events);
  const totalTokens = usage?.totalTokens;
  const totalToolUseCount = resolveSubagentToolUseCount(childResult.events);
  const totalDurationMs = Date.now() - lifecycle.startedAt;

  const output: AgentCompletedOutput = {
    status: "completed",
    agentId: lifecycle.agentId,
    agentType: request.agentType,
    description: request.description,
    prompt: request.prompt,
    content: [
      {
        type: "text",
        text: resolveSubagentReport(childResult),
      },
    ],
    totalToolUseCount,
    totalDurationMs,
    ...(totalTokens === undefined ? {} : { totalTokens }),
    ...(usage === undefined ? {} : { usage }),
  };

  return { events: childResult.events, output };
}

function createSubagentActivityWatchdog(options: {
  abort: (reason?: unknown) => void;
  lifecycle: SubagentLifecycle;
  logger?: Logger;
  request: SubagentRunRequest;
  signal: AbortSignal;
  timeoutMs: number;
}): {
  reportActivity: () => void;
  start: () => void;
  stop: () => void;
} {
  if (!Number.isFinite(options.timeoutMs) || options.timeoutMs <= 0) {
    return {
      reportActivity: () => {},
      start: () => {},
      stop: () => {},
    };
  }

  let lastActivityAt = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  const clear = () => {
    if (timer) {
      clearTimeout(timer);
      timer = undefined;
    }
  };

  // Bug root cause: stop() only clears the current timer. After going to the background, the child still holds reportActivity and the next child event
  // The idle suspension in the foreground will be remounted; the background Agent will be killed as a failure after silencing a window. It becomes permanently invalid after stop.
  // No progress in the background is only reported to the parent session by background-stall and is not aborted.
  const stop = () => {
    stopped = true;
    clear();
  };

  const schedule = () => {
    clear();
    if (stopped || options.signal.aborted) return;
    timer = setTimeout(() => {
      const idleMs = Date.now() - lastActivityAt;
      const error = createCoreError(
        CoreErrorType.ToolTimeout,
        `Subagent was inactive for ${options.timeoutMs}ms`,
        {
          context: {
            code: AgentErrorCode.CHILD_RUNTIME_FAILED,
            agentId: options.lifecycle.agentId,
            agentType: options.request.agentType,
            idleMs,
            parentToolCallId: options.request.parentToolCallId,
            timeoutMs: options.timeoutMs,
          },
          recoverable: true,
          retryable: true,
        },
      );
      options.logger?.warn("Explore subagent activity watchdog fired", {
        ...traceContextToLogContext(options.lifecycle.runTraceContext),
        agentId: options.lifecycle.agentId,
        agentType: options.request.agentType,
        event: "subagent.activity_timeout",
        idleMs,
        module: "core.subagent",
        parentToolCallId: options.request.parentToolCallId,
        status: "failed",
        timeoutMs: options.timeoutMs,
      });
      options.abort(error);
    }, options.timeoutMs);
  };

  const reportActivity = () => {
    lastActivityAt = Date.now();
    schedule();
  };

  return {
    reportActivity,
    start: reportActivity,
    stop,
  };
}

function guardSubagentPromiseWithAbort<T>(
  promise: Promise<T>,
  request: SubagentRunRequest,
  lifecycle: SubagentLifecycle,
  signal?: AbortSignal,
): Promise<T> {
  if (!signal) return promise;

  // A child runtime or model adapter may never settle after abort; the outer agent must listen on its own
  // Parent signal, otherwise the `Agent` tool will stop running until the user manually stops it.
  return new Promise<T>((resolve, reject) => {
    let settled = false;

    const settle = (callback: () => void) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", abortHandler);
      callback();
    };

    const abortHandler = () => {
      if (isCoreError(signal.reason)) {
        settle(() => reject(signal.reason));
        return;
      }
      settle(() =>
        reject(
          createCoreError(
            CoreErrorType.ToolCancelled,
            "Agent was cancelled before the subagent returned findings or background launch completed",
            {
              cause: signal.reason instanceof Error ? signal.reason : undefined,
              context: {
                code: AgentErrorCode.CHILD_RUNTIME_FAILED,
                agentId: lifecycle.agentId,
                taskId: lifecycle.agentId,
                executionId: lifecycle.executionId,
                agentType: request.agentType,
                parentToolCallId: request.parentToolCallId,
              },
              recoverable: true,
            },
          ),
        ),
      );
    };

    promise.then(
      (completed) => settle(() => resolve(completed)),
      (error: unknown) => settle(() => reject(error)),
    );

    if (signal.aborted) {
      abortHandler();
      return;
    }
    signal.addEventListener("abort", abortHandler, { once: true });
  });
}

async function runBackgroundAgent(
  options: ExploreSubagentPortOptions,
  request: SubagentRunRequest,
  lifecycle: SubagentLifecycle,
  registry: RuntimeTaskRegistry,
  runOptions?: SubagentRunOptions,
  executionOptions: SubagentExecutionOptions = {},
  onSettled?: () => void,
): Promise<void> {
  let sessionReady = false;
  const runModelEvents: SessionEvent[] = [];
  try {
    if (isTerminalRuntimeTask(registry.get(lifecycle.agentId) ?? { status: "lost" })) {
      executionOptions.onSessionStartFailed?.(new Error("Subagent stopped during startup"));
      return;
    }
    runOptions?.signal?.throwIfAborted();
    const completed = await runAgentToCompletion(
      options,
      request,
      lifecycle,
      registry,
      runOptions,
      { onEvent: collectRunModelEvents(lifecycle, runModelEvents) },
      {
        ...executionOptions,
        onSessionReady: async () => {
          await executionOptions.onSessionReady?.();
          sessionReady = true;
        },
      },
    );
    await finalizeBackgroundCompletion(options, request, lifecycle, registry, completed);
  } catch (error) {
    if (!sessionReady) {
      executionOptions.onSessionStartFailed?.(error);
      return;
    }
    await finalizeBackgroundFailure(options, request, lifecycle, registry, error, runModelEvents);
  } finally {
    onSettled?.();
  }
}

interface SubagentExecutionOptions {
  resumeFromStore?: boolean;
  onSessionReady?: () => Promise<void>;
  onSessionStartFailed?: (error: unknown) => void;
}

function createSubagentSessionReadyGate(): {
  promise: Promise<void>;
  reject(error: unknown): void;
  resolve(): void;
} {
  let resolvePromise!: () => void;
  let rejectPromise!: (error: unknown) => void;
  const promise = new Promise<void>((resolve, reject) => {
    resolvePromise = resolve;
    rejectPromise = reject;
  });
  let settled = false;
  return {
    promise,
    reject: (error) => {
      if (settled) return;
      settled = true;
      rejectPromise(error);
    },
    resolve: () => {
      if (settled) return;
      settled = true;
      resolvePromise();
    },
  };
}

function createMessageSinkRegistration(
  options: ExploreSubagentPortOptions,
  lifecycle: SubagentLifecycle,
  registry: RuntimeTaskRegistry,
): (sink: RuntimeTaskMessageSink) => void {
  return (sink) => {
    registry.update(lifecycle.agentId, (task) => ({
      ...task,
      messageSink: sink,
    }));
    void flushPendingMessages(options, lifecycle, registry, sink);
  };
}

async function flushPendingMessages(
  options: ExploreSubagentPortOptions,
  lifecycle: SubagentLifecycle,
  registry: RuntimeTaskRegistry,
  sink: RuntimeTaskMessageSink,
): Promise<void> {
  const pending = registry.drainMessages(lifecycle.agentId);
  for (let index = 0; index < pending.length; index++) {
    const message = pending[index];
    if (!message) continue;
    try {
      await sink.send(message);
    } catch (error) {
      for (const undelivered of pending.slice(index)) {
        registry.queueMessage(lifecycle.agentId, undelivered);
      }
      options.logger?.warn("Failed to flush pending subagent message", {
        ...traceContextToLogContext(lifecycle.runTraceContext),
        agentId: lifecycle.agentId,
        errorMessage: error instanceof Error ? error.message : String(error),
        event: "subagent.message.flush.failed",
        module: "core.subagent",
        status: "failed",
      });
      return;
    }
  }
}

function createRuntimeTaskSnapshot(input: {
  isBackgrounded: boolean;
  lifecycle: SubagentLifecycle;
  request: SubagentRunRequest;
  startedAt: Date;
  status: RuntimeTaskSnapshot["status"];
}): RuntimeTaskSnapshot {
  return {
    taskId: input.lifecycle.agentId,
    executionId: input.lifecycle.executionId,
    agentId: input.lifecycle.agentId,
    agentType: input.request.agentType,
    childSessionId: input.lifecycle.childSessionId,
    description: input.request.description,
    isBackgrounded: input.isBackgrounded,
    outputFile: input.lifecycle.outputFile,
    parentToolCallId: input.request.parentToolCallId,
    parentSessionId: input.request.sessionId,
    prompt: input.request.prompt,
    startedAt: input.startedAt,
    status: input.status,
    taskType: "local_agent",
    traceContext: input.lifecycle.runTraceContext,
    type: "local_agent",
    turnId: input.request.turnId,
  };
}

function withoutRuntimeMessageState(task: RuntimeTaskSnapshot): RuntimeTaskSnapshot {
  const { messageSink: _messageSink, pendingMessages: _pendingMessages, ...snapshot } = task;
  return snapshot;
}

function createAgentBackgroundedOutput(
  request: SubagentRunRequest,
  lifecycle: SubagentLifecycle,
): AgentBackgroundedOutput {
  return {
    status: "async_launched",
    isAsync: true,
    agentId: lifecycle.agentId,
    agentType: request.agentType,
    description: request.description,
    prompt: request.prompt,
    childSessionId: lifecycle.childSessionId,
    backgroundTaskId: lifecycle.agentId,
    outputFile: lifecycle.outputFile,
    canReadOutputFile: request.callerCanReadOutputFile === true,
  };
}

async function finalizeBackgroundCompletion(
  options: ExploreSubagentPortOptions,
  request: SubagentRunRequest,
  lifecycle: SubagentLifecycle,
  registry: RuntimeTaskRegistry,
  completed: { output: AgentCompletedOutput },
): Promise<void> {
  const current = registry.get(lifecycle.agentId);
  if (!current || current.executionId !== lifecycle.executionId || isTerminalRuntimeTask(current))
    return;

  await writeCompletedAgentArtifacts(lifecycle, request, completed.output);
  const notification: LocalAgentTaskNotificationInput = {
    agentId: completed.output.agentId,
    description: completed.output.description,
    outputFile: lifecycle.outputFile,
    parentToolCallId: String(request.parentToolCallId),
    result: completed.output.content.map((block) => block.text).join("\n\n"),
    status: "completed",
    totalDurationMs: completed.output.totalDurationMs,
    totalTokens: completed.output.totalTokens,
    totalToolUseCount: completed.output.totalToolUseCount,
    usage: completed.output.usage,
  };
  const completedAt = new Date();
  let claimed = false;
  const task = registry.update(lifecycle.agentId, (current) => {
    if (current.executionId !== lifecycle.executionId || isTerminalRuntimeTask(current))
      return current;
    claimed = true;
    return {
      ...withoutRuntimeMessageState(current),
      status: "completed",
      completedAt,
      output: completed.output,
      usage: {
        durationMs: completed.output.totalDurationMs,
        modelUsage: completed.output.usage,
        toolUseCount: completed.output.totalToolUseCount,
        totalTokens: completed.output.totalTokens,
      },
    };
  });
  if (!claimed) return;
  enqueueBackgroundNotification(
    options,
    registry,
    lifecycle.agentId,
    notification,
    lifecycle.runTraceContext,
  );
  if (task) {
    await emitBackgroundTaskCompletedEvent(options, request, lifecycle.runTraceContext, task);
  }

  await emitSubagentEvent(
    options,
    SessionEventType.SubagentStopped,
    request,
    lifecycle.runTraceContext,
    {
      agentId: lifecycle.agentId,
      executionId: lifecycle.executionId,
      agentType: request.agentType,
      background: true,
      childSessionId: lifecycle.childSessionId,
      parentToolCallId: request.parentToolCallId,
      status: "completed",
      outputFile: lifecycle.outputFile,
      totalDurationMs: completed.output.totalDurationMs,
      totalToolUseCount: completed.output.totalToolUseCount,
      totalTokens: completed.output.totalTokens,
    },
  );

  options.logger?.info("Subagent background task completed", {
    ...traceContextToLogContext(lifecycle.runTraceContext),
    agentId: lifecycle.agentId,
    durationMs: completed.output.totalDurationMs,
    event: "subagent.background.completed",
    module: "core.subagent",
    status: "completed",
    totalToolUseCount: completed.output.totalToolUseCount,
    totalTokens: completed.output.totalTokens,
  });
}

async function finalizeBackgroundFailure(
  options: ExploreSubagentPortOptions,
  request: SubagentRunRequest,
  lifecycle: SubagentLifecycle,
  registry: RuntimeTaskRegistry,
  error: unknown,
  runModelEvents: readonly SessionEvent[],
): Promise<void> {
  const current = registry.get(lifecycle.agentId);
  if (!current || current.executionId !== lifecycle.executionId || isTerminalRuntimeTask(current))
    return;

  // The background runner usually receives the Turn failure wrapper and reads the message directly.
  // Will replace provider's 429 original text with the generic "Turn execution failed"; only select here
  // The root message under wrapper does not compress whitespace or truncate the provider original text.
  const errorMessage = error instanceof Error ? selectExecutionErrorMessage(error) : String(error);
  const completedAt = new Date();
  const totalDurationMs = Date.now() - lifecycle.startedAt;
  await writeFailedAgentArtifacts(lifecycle, request, errorMessage);
  const notification: LocalAgentTaskNotificationInput = {
    agentId: lifecycle.agentId,
    description: request.description,
    error: errorMessage,
    outputFile: lifecycle.outputFile,
    parentToolCallId: String(request.parentToolCallId),
    // Reason for repair (2026-11-09): The failure notification originally did not contain <result>, the background sub-agent failed after running for many steps, and the parent model could not be obtained.
    // The text that has been written can only be re-run from the beginning. The same section of the report as the synchronization failure will be taken; if there is no text, it will not be included.
    result: findLatestSubagentStepText(runModelEvents),
    status: "failed",
    totalDurationMs,
  };
  let claimed = false;
  const task = registry.update(lifecycle.agentId, (current) => {
    if (current.executionId !== lifecycle.executionId || isTerminalRuntimeTask(current))
      return current;
    claimed = true;
    return {
      ...withoutRuntimeMessageState(current),
      status: "failed",
      completedAt,
      error: errorMessage,
      usage: { durationMs: totalDurationMs },
    };
  });
  if (!claimed) return;
  enqueueBackgroundNotification(
    options,
    registry,
    lifecycle.agentId,
    notification,
    lifecycle.runTraceContext,
  );
  if (task) {
    await emitBackgroundTaskCompletedEvent(options, request, lifecycle.runTraceContext, task);
  }

  await emitSubagentEvent(
    options,
    SessionEventType.SubagentStopped,
    request,
    lifecycle.runTraceContext,
    {
      agentId: lifecycle.agentId,
      executionId: lifecycle.executionId,
      agentType: request.agentType,
      background: true,
      childSessionId: lifecycle.childSessionId,
      parentToolCallId: request.parentToolCallId,
      status: "failed",
      outputFile: lifecycle.outputFile,
      totalDurationMs,
      error: errorMessage,
    },
  );

  options.logger?.warn("Subagent background task failed", {
    ...traceContextToLogContext(lifecycle.runTraceContext),
    agentId: lifecycle.agentId,
    errorMessage,
    event: "subagent.background.failed",
    module: "core.subagent",
    status: "failed",
  });
}

interface StoppedBackgroundAgentTask {
  initiator: SubagentStopOptions["initiator"];
  previousTask: RuntimeTaskSnapshot;
  task: RuntimeTaskSnapshot;
  totalDurationMs: number;
  traceContext: TraceContext;
}

const BACKGROUND_AGENT_STOPPED_STATE = {
  backgroundEventStatus: "cancelled",
  message: "Background agent task stopped.",
  notificationStatus: "killed",
  registryStatus: "killed",
  subagentEventStatus: "stopped",
} as const;

const SUBAGENT_STOPPED_BEFORE_READY_MESSAGE = "Subagent stopped before its session was ready";

function createBackgroundStoppedTask(
  registry: RuntimeTaskRegistry,
  task: RuntimeTaskSnapshot,
  initiator: SubagentStopOptions["initiator"],
): StoppedBackgroundAgentTask | undefined {
  const current = registry.get(task.taskId);
  if (!current || isTerminalRuntimeTask(current)) return undefined;

  const completedAt = new Date();
  const totalDurationMs = Math.max(0, completedAt.getTime() - current.startedAt.getTime());
  const stopped: RuntimeTaskSnapshot = {
    ...withoutRuntimeMessageState(current),
    status: BACKGROUND_AGENT_STOPPED_STATE.registryStatus,
    completedAt,
    error: BACKGROUND_AGENT_STOPPED_STATE.message,
    usage: {
      durationMs: totalDurationMs,
    },
  };

  const traceContext = traceContextFromRuntimeTask(stopped);
  return { initiator, previousTask: current, task: stopped, totalDurationMs, traceContext };
}

async function finalizeBackgroundStopped(
  options: ExploreSubagentPortOptions,
  registry: RuntimeTaskRegistry,
  stopped: StoppedBackgroundAgentTask,
  abortTask: () => void,
): Promise<RuntimeTaskSnapshot | undefined> {
  const notification: LocalAgentTaskNotificationInput = {
    agentId: stopped.task.agentId,
    description: stopped.task.description,
    outputFile: stopped.task.outputFile ?? "",
    parentToolCallId: String(stopped.task.parentToolCallId ?? stopped.task.taskId),
    status: BACKGROUND_AGENT_STOPPED_STATE.notificationStatus,
    stoppedBy: stopped.initiator,
    totalDurationMs: stopped.totalDurationMs,
  };
  let notificationFailed = false;
  let artifactFailure: { error: unknown } | undefined;
  try {
    await writeStoppedAgentArtifacts(stopped.task);
  } catch (error) {
    // killed has been submitted; failure to write the product cannot block the end event, otherwise the capsule will remain permanently after the subsequent Stop is rejected.
    // Complete cancellation and final state release first, and then report the original file error to the caller.
    artifactFailure = { error };
    options.logger?.warn("Failed to write stopped subagent artifacts", {
      ...traceContextToLogContext(stopped.traceContext),
      event: "subagent.stop.artifacts.failed",
      module: "core.subagent",
      taskId: stopped.task.taskId,
      errorMessage: error instanceof Error ? error.message : String(error),
    });
  }
  if (stopped.previousTask.isBackgrounded) {
    // The background follows the order of canceling execution first, then notifying the parent session and publishing completion events.
    abortTask();
    const enqueued = enqueueBackgroundNotification(
      options,
      registry,
      stopped.task.taskId,
      notification,
      stopped.traceContext,
    );
    // killed has been submitted. Failure to notify cannot block the final state projection, otherwise the capsule will remain with unstoppable running lines.
    notificationFailed = !enqueued;
  }

  const committed = registry.get(stopped.task.taskId);
  if (
    !committed ||
    committed.executionId !== stopped.task.executionId ||
    committed.status !== "killed"
  ) {
    if (artifactFailure) throw artifactFailure.error;
    return stopped.task;
  }
  if (stopped.previousTask.isBackgrounded) {
    await emitRuntimeTaskBackgroundCompletedEvent(options, committed, stopped.traceContext);
  }
  await emitRuntimeTaskSubagentStoppedEvent(
    options,
    committed,
    stopped.traceContext,
    stopped.totalDurationMs,
  );
  options.logger?.info("Subagent background task stopped", {
    ...traceContextToLogContext(stopped.traceContext),
    agentId: stopped.task.agentId,
    event: "subagent.background.stopped",
    module: "core.subagent",
    status: BACKGROUND_AGENT_STOPPED_STATE.backgroundEventStatus,
  });
  if (artifactFailure) throw artifactFailure.error;
  if (notificationFailed) {
    throw new Error(
      `Background agent task stopped notification was not enqueued: ${stopped.task.taskId}`,
    );
  }
  return committed;
}

async function emitBackgroundTaskCompletedEvent(
  options: ExploreSubagentPortOptions,
  request: SubagentRunRequest,
  traceContext: TraceContext,
  task: RuntimeTaskSnapshot,
): Promise<void> {
  if (!isTerminalRuntimeTask(task)) return;
  await emitSubagentEvent(
    options,
    SessionEventType.BackgroundTaskCompleted,
    request,
    traceContext,
    {
      taskId: task.taskId,
      toolCallId: String(request.parentToolCallId),
      toolName: "Agent",
      taskKind: "subagent",
      childSessionId: task.childSessionId,
      cancellable: false,
      description: task.description,
      status: task.status,
      startedAt: task.startedAt,
      completedAt: task.completedAt ?? new Date(),
      outputPath: task.outputFile,
      terminalId: task.taskId,
    },
  );
}

async function emitRuntimeTaskBackgroundCompletedEvent(
  options: ExploreSubagentPortOptions,
  task: RuntimeTaskSnapshot,
  traceContext: TraceContext,
): Promise<void> {
  if (!task.parentSessionId) return;
  const event = createSessionEvent(
    SessionEventType.BackgroundTaskCompleted,
    task.parentSessionId,
    {
      taskId: task.taskId,
      toolCallId: String(task.parentToolCallId ?? task.taskId),
      toolName: "Agent",
      taskKind: "subagent",
      childSessionId: task.childSessionId,
      cancellable: false,
      description: task.description,
      status: BACKGROUND_AGENT_STOPPED_STATE.backgroundEventStatus,
      startedAt: task.startedAt,
      completedAt: task.completedAt ?? new Date(),
      outputPath: task.outputFile,
      terminalId: task.taskId,
    },
    {
      turnId: task.turnId,
      traceId: traceContext.traceId,
    },
  );
  await options.emitParentEvent(event, traceContext);
}

async function emitRuntimeTaskSubagentStoppedEvent(
  options: ExploreSubagentPortOptions,
  task: RuntimeTaskSnapshot,
  traceContext: TraceContext,
  totalDurationMs: number,
): Promise<void> {
  if (!task.parentSessionId) return;
  const event = createSessionEvent(
    SessionEventType.SubagentStopped,
    task.parentSessionId,
    {
      agentId: task.agentId,
      executionId: task.executionId,
      agentType: task.agentType,
      background: task.isBackgrounded === true,
      childSessionId: task.childSessionId,
      parentToolCallId: task.parentToolCallId,
      status: BACKGROUND_AGENT_STOPPED_STATE.subagentEventStatus,
      outputFile: task.outputFile,
      totalDurationMs,
      error: task.error,
    },
    {
      turnId: task.turnId,
      traceId: traceContext.traceId,
    },
  );
  await options.emitParentEvent(event, traceContext);
}

function enqueueBackgroundNotification(
  options: ExploreSubagentPortOptions,
  registry: RuntimeTaskRegistry,
  taskId: string,
  notification: LocalAgentTaskNotificationInput,
  traceContext: TraceContext,
): boolean {
  if (!options.enqueueParentTaskNotification) {
    options.logger?.warn("Skipped subagent background notification without parent queue", {
      ...traceContextToLogContext(traceContext),
      event: "subagent.background.notification.skipped",
      module: "core.subagent",
      taskId,
    });
    return false;
  }

  const task = registry.get(taskId);
  if (!task || task.notified) {
    options.logger?.debug("Skipped duplicate subagent background notification", {
      ...traceContextToLogContext(traceContext),
      event: "subagent.background.notification.duplicate",
      module: "core.subagent",
      reason: task ? "already_notified" : "task_missing",
      taskId,
    });
    return false;
  }

  try {
    options.enqueueParentTaskNotification({
      originMeta: {
        backgroundSource: "subagent",
        title: task.description.trim() || taskId,
        workId: taskId,
        // The notification text and the structured final state come from the same input, and the App does not parse the text.
        subagentResult: localAgentSubagentResult(notification),
      },
      taskId,
      text: formatLocalAgentTaskNotification(notification),
      traceContext,
    });
  } catch (error) {
    options.logger?.warn("Failed to enqueue subagent background notification", {
      ...traceContextToLogContext(traceContext),
      errorMessage: error instanceof Error ? error.message : String(error),
      event: "subagent.background.notification.failed",
      module: "core.subagent",
      taskId,
    });
    return false;
  }

  registry.update(taskId, (current) =>
    current.notified
      ? current
      : {
          ...current,
          notified: true,
        },
  );
  options.logger?.info?.("Subagent background notification enqueued", {
    ...traceContextToLogContext(traceContext),
    event: "subagent.background.notification.enqueued",
    module: "core.subagent",
    taskId,
  });
  return true;
}

function traceContextFromRuntimeTask(task: RuntimeTaskSnapshot): TraceContext {
  return (
    task.traceContext ?? {
      traceId: createTraceId(),
      spanId: `span_${task.taskId}`,
      sessionId: task.parentSessionId,
      turnId: task.turnId,
    }
  );
}

async function emitSubagentEvent(
  options: ExploreSubagentPortOptions,
  type: SessionEventType,
  request: SubagentRunRequest,
  traceContext: TraceContext,
  payload: Record<string, unknown>,
): Promise<void> {
  const event = createSessionEvent(type, request.sessionId, payload, {
    turnId: request.turnId,
    traceId: traceContext.traceId,
  });
  await options.emitParentEvent(event, traceContext);
}

/** Final state event of foreground Agent failure; failure after readiness and rewriting during startup phase share this load. */
function emitForegroundSubagentFailed(
  options: ExploreSubagentPortOptions,
  request: SubagentRunRequest,
  lifecycle: SubagentLifecycle,
  totalDurationMs: number,
  errorMessage: string,
): Promise<void> {
  return emitSubagentEvent(
    options,
    SessionEventType.SubagentStopped,
    request,
    lifecycle.runTraceContext,
    {
      agentId: lifecycle.agentId,
      executionId: lifecycle.executionId,
      agentType: request.agentType,
      childSessionId: lifecycle.childSessionId,
      parentToolCallId: request.parentToolCallId,
      status: "failed",
      totalDurationMs,
      error: errorMessage,
    },
  );
}

/** When this execution has been stopped as killed by stopTask, the unified result of the front-end Agent tool. */
function createSubagentStoppedByUserError(
  lifecycle: SubagentLifecycle,
  request: SubagentRunRequest,
): CoreError {
  return createCoreError(CoreErrorType.ToolCancelled, "Subagent was stopped by user", {
    context: { agentId: lifecycle.agentId, parentToolCallId: request.parentToolCallId },
    recoverable: true,
  });
}

async function writeCompletedAgentArtifacts(
  lifecycle: SubagentLifecycle,
  request: SubagentRunRequest,
  output: AgentCompletedOutput,
): Promise<void> {
  const text = output.content.map((block) => block.text).join("\n\n");
  await writeAgentOutputFiles(lifecycle, text);
  // Sub-agent events have been persisted by the session event store and are no longer written to the transcript sidecar repeatedly.
  await writeAgentMetadataFile(lifecycle, request, "completed", {
    completedAt: new Date().toISOString(),
    totalDurationMs: output.totalDurationMs,
    totalTokens: output.totalTokens,
    totalToolUseCount: output.totalToolUseCount,
    usage: output.usage,
  });
}

async function writeFailedAgentArtifacts(
  lifecycle: SubagentLifecycle,
  request: SubagentRunRequest,
  errorMessage: string,
): Promise<void> {
  await writeAgentOutputFiles(lifecycle, errorMessage);
  await writeAgentMetadataFile(lifecycle, request, "failed", {
    completedAt: new Date().toISOString(),
    error: errorMessage,
  });
}

async function writeStoppedAgentArtifacts(task: RuntimeTaskSnapshot): Promise<void> {
  if (!task.outputFile) return;
  const outputDir = dirname(task.outputFile);
  const content = `${BACKGROUND_AGENT_STOPPED_STATE.message}\n`;
  await writeTextFile(task.outputFile, content);
  await writeTextFile(join(outputDir, "task.output"), content);
  await writeTextFile(
    join(outputDir, "metadata.json"),
    `${JSON.stringify(
      {
        agentId: task.agentId,
        childSessionId: task.childSessionId,
        completedAt: new Date().toISOString(),
        description: task.description,
        outputFile: task.outputFile,
        parentSessionId: task.parentSessionId,
        parentToolUseId: task.parentToolCallId,
        profileId: task.agentType,
        prompt: task.prompt,
        status: BACKGROUND_AGENT_STOPPED_STATE.subagentEventStatus,
        taskOutputFile: join(outputDir, "task.output"),
        updatedAt: new Date().toISOString(),
      },
      null,
      2,
    )}\n`,
  );
}

async function writeAgentOutputFiles(
  lifecycle: Pick<SubagentLifecycle, "outputFile" | "taskOutputFile">,
  content: string,
): Promise<void> {
  await writeTextFile(lifecycle.outputFile, content);
  await writeTextFile(lifecycle.taskOutputFile, content);
}

function resolveAgentOutputRootDir(outputRootDir: string | undefined): string {
  return outputRootDir ?? join(tmpdir(), "pixcode-agents");
}

export type SubagentRunMetadataStatus = "running" | "completed" | "failed" | "stopped";
const SUBAGENT_RUN_METADATA_STATUSES = new Set<string>([
  "running",
  "completed",
  "failed",
  "stopped",
]);

export interface SubagentRunMetadata {
  status: SubagentRunMetadataStatus;
  /** The time (in milliseconds) when the last SendMessage was resumed; the previous run of the notification for the same agentId preceded it. */
  resumedAt?: number;
  /** Time (milliseconds) when the final state is written. */
  completedAt?: number;
  /** The following fields are provided for the SendMessage reconstruction task snapshot after cold recovery; they are defaulted when the old file or format is incorrect. */
  childSessionId?: SessionId;
  description?: string;
  parentSessionId?: string;
  profileId?: string;
}

/** The structured facts written into part.metadata when the Agent tool is settled (there is a background for background startup). */
export type StructuredSubagentFacts = Record<string, unknown> & {
  agentId: string;
  childSessionId: string;
  outputFile: string;
};

/**
 * Whether the Agent part contains the structured facts written by the Agent tool: agentId, childSessionId, and outputFile are all new parts.
 * Only these fields are read; otherwise, it is an old part written before the upgrade, and the startup receipt text is read according to the original logic. Subsession directory query (bootstrap) and recovery
 * Crash reconciliation shares this criterion. The same part will not be displayed as new or old in the interface projection and reminder to the model.
 */
export function hasStructuredSubagentFacts(
  partMetadata: unknown,
): partMetadata is StructuredSubagentFacts {
  if (!partMetadata || typeof partMetadata !== "object") return false;
  const metadata = partMetadata as Record<string, unknown>;
  return (
    typeof metadata.agentId === "string" &&
    typeof metadata.childSessionId === "string" &&
    typeof metadata.outputFile === "string"
  );
}

/**
 * Read the latest execution status recorded in metadata.json in the Agent output directory. It is the only final state that is retained across processes: startup and
 * SendMessage is written as running when it is restored, and rewritten when it is completed, failed, or stopped (including unified stop when the runtime is shut down normally);
 * The process stops running when it exits unexpectedly. Events such as SubagentStopped are only in the event store of the process memory and cannot be read by new processes.
 * The reading entry of the new part (the Agent part has a structured outputFile): reconciliation during recovery (core), subagent projection (bootstrap's
 * sessions query, TUI observation) and SendMessage after cold recovery share it. The path just uses the output file noted on part (metadata.json in
 * same directory), it is not calculated based on the current storage configuration: it can be found even if the user changes the storage configuration later. Used for old parts without structured fields
 * readLegacySubagentRunMetadata.
 * If it cannot be read, has an incorrect format, or does not belong to this Agent, undefined will be returned, and the caller will judge based on other facts.
 */
export async function readSubagentRunMetadata(input: {
  agentId: string;
  outputFile: string;
}): Promise<SubagentRunMetadata | undefined> {
  return readMetadataIn(dirname(input.outputFile), input.agentId);
}

/**
 * The reading entry used by the old Agent part (written before the upgrade) without structured fields is exactly the same as before the introduction of structured fields:
 * Start the receipt output_file Prioritize, press again if you cannot read runner directory layout `<outputRootDir>/<parent session>/<agentId>` try to find.
 * Reason for repair (2026-11-11, !3624 review CR-01): When reading only by structured outputFile, the background Agent before the upgrade cannot read
 * metadata.json, old Agents that were stopped normally in cold queries are no longer displayed as canceled. The new part does not go here.
 */
export async function readLegacySubagentRunMetadata(input: {
  agentId: string;
  outputFile?: string;
  outputRootDir?: string;
  parentSessionId: string;
}): Promise<SubagentRunMetadata | undefined> {
  const conventionalDir = join(
    resolveAgentOutputRootDir(input.outputRootDir),
    input.parentSessionId,
    input.agentId,
  );
  const outputDirs = input.outputFile
    ? [dirname(input.outputFile), conventionalDir]
    : [conventionalDir];
  for (const outputDir of new Set(outputDirs)) {
    const metadata = await readMetadataIn(outputDir, input.agentId);
    if (metadata) return metadata;
  }
  return undefined;
}

async function readMetadataIn(
  outputDir: string,
  agentId: string,
): Promise<SubagentRunMetadata | undefined> {
  try {
    const metadata = JSON.parse(await readFile(join(outputDir, "metadata.json"), "utf8")) as Record<
      string,
      unknown
    >;
    if (metadata.agentId !== agentId || typeof metadata.status !== "string") {
      return undefined;
    }
    if (!SUBAGENT_RUN_METADATA_STATUSES.has(metadata.status)) return undefined;
    const resumedAt = isoTimeMs(metadata.resumedAt);
    const completedAt = isoTimeMs(metadata.completedAt);
    const childSessionId = nonEmptyString(metadata.childSessionId);
    const description = nonEmptyString(metadata.description);
    const parentSessionId = nonEmptyString(metadata.parentSessionId);
    const profileId = nonEmptyString(metadata.profileId);
    return {
      status: metadata.status as SubagentRunMetadataStatus,
      ...(resumedAt !== undefined ? { resumedAt } : {}),
      ...(completedAt !== undefined ? { completedAt } : {}),
      ...(childSessionId ? { childSessionId: childSessionId as SessionId } : {}),
      ...(description ? { description } : {}),
      ...(parentSessionId ? { parentSessionId } : {}),
      ...(profileId ? { profileId } : {}),
    };
  } catch {
    return undefined;
  }
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function isoTimeMs(value: unknown): number | undefined {
  if (typeof value !== "string") return undefined;
  const time = Date.parse(value);
  return Number.isNaN(time) ? undefined : time;
}

async function writeAgentMetadataFile(
  lifecycle: SubagentLifecycle,
  request: SubagentRunRequest,
  status: "running" | "completed" | "failed" | "stopped",
  extra: Record<string, unknown> = {},
): Promise<void> {
  await writeTextFile(
    lifecycle.metadataFile,
    `${JSON.stringify(
      {
        agentId: lifecycle.agentId,
        childSessionId: lifecycle.childSessionId,
        createdAt: new Date(lifecycle.startedAt).toISOString(),
        cwd: request.workingDirectory,
        description: request.description,
        metadataFile: lifecycle.metadataFile,
        outputFile: lifecycle.outputFile,
        parentSessionId: request.sessionId,
        parentToolUseId: request.parentToolCallId,
        profileId: request.agentType,
        profileSnapshot: lifecycle.profile,
        prompt: request.prompt,
        status,
        taskOutputFile: lifecycle.taskOutputFile,
        updatedAt: new Date().toISOString(),
        workspaceRoot: request.workspaceRoot,
        ...extra,
      },
      null,
      2,
    )}\n`,
  );
}

function aggregateModelUsage(events: SessionEvent[]): ModelUsage | undefined {
  let usage: ModelUsage | undefined;

  for (const event of events) {
    if (!isModelUsageEvent(event)) continue;
    const payload = event.payload;
    if (!isRecord(payload) || !isRecord(payload.usage)) {
      continue;
    }

    const modelUsage = payload.usage as ModelUsage;
    if (!hasModelUsage(modelUsage)) continue;
    usage ??= {};
    addUsage(usage, modelUsage);
  }

  return usage;
}

// Shares the usage facts of failed events with the main turn and does not add independent summary status: completed steps and billed failed requests are both counted.
function isModelUsageEvent(event: SessionEvent): boolean {
  return (
    event.type === SessionEventType.ModelComplete ||
    (event.type === SessionEventType.ModelNetworkStatus &&
      isRecord(event.payload) &&
      event.payload.type === "model_request_failed")
  );
}

/**
 * Collect the model usage events of this run, and provide partial reports and usage for failed handover and background failure notifications.
 * The event sink also forwards events from other sessions and only receives events from this child session; it does not cache streaming increments.
 * The array only holds event references, the events themselves are still held by the event store.
 */
function collectRunModelEvents(
  lifecycle: SubagentLifecycle,
  events: SessionEvent[],
): (event: SessionEvent) => void {
  return (event) => {
    if (event.sessionId === lifecycle.childSessionId && isModelUsageEvent(event)) {
      events.push(event);
    }
  };
}

function resolveSubagentToolUseCount(events: SessionEvent[]): number {
  let turnCompleteToolCallCount = 0;
  let sawTurnCompleteToolCallCount = false;

  for (const event of events) {
    if (event.type !== SessionEventType.TurnComplete || !isRecord(event.payload)) {
      continue;
    }
    const toolCallCount = event.payload.toolCallCount;
    if (typeof toolCallCount !== "number" || !Number.isFinite(toolCallCount)) {
      continue;
    }
    sawTurnCompleteToolCallCount = true;
    turnCompleteToolCallCount += toolCallCount;
  }

  if (sawTurnCompleteToolCallCount) {
    return turnCompleteToolCallCount;
  }

  // ToolCallResult/ToolCallError will be appended directly to the event store.
  // Not necessarily backfilled into child TurnResult.events; toolCallCount in child TurnComplete
  // It is the number of authoritative sub-agent tool calls accumulated by loopState during runtime.
  return events.filter(
    (event) =>
      event.type === SessionEventType.ToolCallResult ||
      event.type === SessionEventType.ToolCallError,
  ).length;
}

// Reason for fix (ZCT-2119028473032097792): TurnResult.response is just the body of the last model step. subagents often report
// Written in the step with the tool call, the last step only returns an empty text. Therefore, the parent session receives an empty report and can only wake up and reissue it. When the last step is empty,
// Get the latest non-empty ModelComplete text of this run in reverse order; only get the text, not the reasoning.
// Only the steps of the main loop of the subagent are recognized: sidecar requests such as compression in the round also write ModelComplete to the events of this round.
// When not filtering by querySource, the compressed summary will be encountered first, and the entire session summary will be handed over to the parent session as a report.
function resolveSubagentReport(childResult: ExploreSubagentRuntimeResult): string {
  if (childResult.response.trim().length > 0) {
    return childResult.response;
  }
  return findLatestSubagentStepText(childResult.events) ?? childResult.response;
}

/** Get the most recent non-empty sub-agent step text of this run in reverse order; synchronization reports share this rule with partial reports of synchronization failure. */
function findLatestSubagentStepText(events: readonly SessionEvent[]): string | undefined {
  for (let index = events.length - 1; index >= 0; index--) {
    const event = events[index];
    if (!event || !isSubagentModelStep(event)) continue;
    const content = event.payload.content;
    if (typeof content === "string" && content.trim().length > 0) {
      return content;
    }
  }
  return undefined;
}

// The failed turn does not have TurnComplete.toolCallCount. The number of tool calls requested by each step in this run is added up.
function countSubagentStepToolCalls(events: readonly SessionEvent[]): number {
  let count = 0;
  for (const event of events) {
    if (!isSubagentModelStep(event)) continue;
    const toolCallCount = event.payload.toolCallCount;
    if (typeof toolCallCount === "number" && Number.isFinite(toolCallCount)) {
      count += toolCallCount;
    }
  }
  return count;
}

function isSubagentModelStep(
  event: SessionEvent,
): event is SessionEvent & { payload: Record<string, unknown> } {
  return (
    event.type === SessionEventType.ModelComplete &&
    isRecord(event.payload) &&
    event.payload.querySource === SUBAGENT_QUERY_SOURCE
  );
}

function addUsage(target: ModelUsage, next: ModelUsage): void {
  addOptionalUsageNumber(target, "inputTokens", next.inputTokens);
  addOptionalUsageNumber(target, "outputTokens", next.outputTokens);
  addOptionalUsageNumber(target, "totalTokens", resolveTotalTokens(next));
  addOptionalUsageNumber(target, "cacheReadTokens", next.cacheReadTokens);
  addOptionalUsageNumber(target, "cacheWriteTokens", next.cacheWriteTokens);
  addOptionalUsageNumber(target, "reasoningTokens", next.reasoningTokens);
  const webSearchRequests = next.serverToolUse?.webSearchRequests ?? 0;
  const webFetchRequests = next.serverToolUse?.webFetchRequests ?? 0;
  if (webSearchRequests > 0 || webFetchRequests > 0) {
    target.serverToolUse ??= {};
    target.serverToolUse.webSearchRequests =
      (target.serverToolUse.webSearchRequests ?? 0) + webSearchRequests;
    target.serverToolUse.webFetchRequests =
      (target.serverToolUse.webFetchRequests ?? 0) + webFetchRequests;
  }
}

function addOptionalUsageNumber(
  target: ModelUsage,
  key: keyof Pick<
    ModelUsage,
    | "inputTokens"
    | "outputTokens"
    | "totalTokens"
    | "cacheReadTokens"
    | "cacheWriteTokens"
    | "reasoningTokens"
  >,
  value: number | undefined,
): void {
  if (value === undefined) return;
  target[key] = (target[key] ?? 0) + value;
}

function resolveTotalTokens(usage: ModelUsage): number | undefined {
  if (usage.totalTokens !== undefined) return usage.totalTokens;
  if (
    usage.inputTokens === undefined &&
    usage.outputTokens === undefined &&
    usage.cacheReadTokens === undefined &&
    usage.cacheWriteTokens === undefined
  ) {
    return undefined;
  }
  return getModelUsageTotalTokens(usage);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function resolveAllowedTools(
  profile: AgentProfile,
  options: ExploreSubagentPortOptions,
): readonly string[] {
  const profileTools = isBuiltInExploreAgentProfile(profile)
    ? (options.getAllowedTools?.(profile) ?? EXPLORE_AGENT_ALLOWED_TOOLS)
    : profile.tools;
  const baseTools = [...(profileTools ?? [])];
  const disallowed = new Set(profile.disallowedTools ?? []);
  if (profile.skills && profile.skills.length > 0 && !disallowed.has("Skill")) {
    baseTools.push("Skill");
  }
  return filterSubagentChildToolNames(baseTools, profile.disallowedTools);
}

async function writeTextFile(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content, "utf8");
}
