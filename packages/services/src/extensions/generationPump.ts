import { Emitter, type Event } from "@pixcode/rpc";
import { ESTIMATED_TOKEN_CHAR_DIVISOR, calculateOutputTps } from "@pixcode/shared";
import {
  GENERATION_STREAMING_PUSH_INTERVAL_MS,
  type GenerationMetrics,
  type WorkspaceRef,
} from "@pixcode/shared/extension-host";
import type {
  ConversationTelemetryInput,
  ModelRequestMetricsFact,
} from "@pixcode/shared/pixcode-protocol-v4";
import type { IPixCodeAgentService } from "#src/pixcode-agent/pixcodeAgent.js";
import type { ServiceLogger } from "#src/logger/serviceLogger.js";
import {
  createWorkspaceSubscriptions,
  type WorkbenchState,
} from "#src/extensions/workbenchState.js";

// Generation rate (docs/plugins/extension-host.md §10): The Window Host is the only aggregation point.
// - Streaming estimation: the number of characters in stream.chunk ÷ the divisor constant ÷ the time since the first chunk of this request. Each request can be pushed at most once every 500ms.
// - Exact value: provider output tokens ÷ (durationMs − timeToFirstContentMs) of model.request.metrics.
// - Only main round requests are counted; no aggregation is performed when there are no extended subscriptions.

/** The querySource of the main round request; bypass requests such as title generation, compact, sub-agent, etc. are not counted. */
const MAIN_TURN_QUERY_SOURCE = "main_turn";

interface StreamState {
  requestId: string;
  workspace: WorkspaceRef;
  model: { providerId: string; modelId: string };
  /** The time of the first chunk of this request (occurredAt recorded by CLI). The firstChunk of stream.chunk is determined by part and cannot be used. */
  firstChunkAt?: number;
  chars: number;
  /** Local clock: The time of the last push, used for 500ms per request throttling. */
  lastPushAt: number;
}

export interface GenerationPump {
  readonly onDidGenerate: Event<GenerationMetrics>;
  dispose(): void;
}

export function createGenerationPump(deps: {
  agent: Pick<
    IPixCodeAgentService,
    "onDynamicConversationTelemetryFact" | "onDynamicModelRequestMetrics"
  >;
  workbench: WorkbenchState;
  logger: Pick<ServiceLogger, "debug" | "info">;
  now?: () => number;
}): GenerationPump {
  const now = deps.now ?? Date.now;
  /** stream.chunk without requestId: record the currently ongoing main round request by session (from model.request.status). */
  const streams = new Map<string, StreamState>();

  const handleFact = (workspace: WorkspaceRef, fact: ConversationTelemetryInput) => {
    if (fact.kind === "model.request.status") {
      const current = streams.get(fact.sessionId);
      if (fact.status === "model_request_started") {
        if (fact.querySource === MAIN_TURN_QUERY_SOURCE) {
          streams.set(fact.sessionId, {
            requestId: fact.requestId,
            workspace,
            model: { providerId: fact.providerId, modelId: fact.modelId },
            chars: 0,
            lastPushAt: Number.NEGATIVE_INFINITY,
          });
        }
        return;
      }
      if (current?.requestId !== fact.requestId) return;
      if (fact.status === "model_retry_scheduled") {
        // Retry streaming from the beginning: the first chunk time and number of characters are invalid.
        delete current.firstChunkAt;
        current.chars = 0;
        return;
      }
      if (fact.status === "model_request_completed" || fact.status === "model_request_failed") {
        streams.delete(fact.sessionId);
      }
      return;
    }
    if (fact.kind !== "stream.chunk" || fact.parentToolCallId) return;
    const stream = streams.get(fact.sessionId);
    if (!stream) return;
    stream.firstChunkAt ??= fact.occurredAt;
    stream.chars += fact.chunkLength;
    const elapsedMs = fact.occurredAt - stream.firstChunkAt;
    // Streams that are played back or batched may arrive at the same time: there is no rate without elapsed time.
    if (elapsedMs <= 0) return;
    const pushedAt = now();
    if (pushedAt - stream.lastPushAt < GENERATION_STREAMING_PUSH_INTERVAL_MS) return;
    stream.lastPushAt = pushedAt;
    const outputTokensPerSecond = (stream.chars / ESTIMATED_TOKEN_CHAR_DIVISOR / elapsedMs) * 1000;
    emitter.fire({
      sessionId: fact.sessionId,
      workspace: stream.workspace,
      requestId: stream.requestId,
      model: stream.model,
      phase: "streaming",
      outputTokensPerSecond,
    });
    // Up to 2 times per request per second, the same order of magnitude as the message flow: only debug is remembered.
    deps.logger.debug(
      undefined,
      `generation streaming sessionId=${fact.sessionId} requestId=${stream.requestId} tps=${outputTokensPerSecond.toFixed(2)}`,
    );
  };

  const handleMetrics = (workspace: WorkspaceRef, fact: ModelRequestMetricsFact) => {
    if (fact.querySource !== MAIN_TURN_QUERY_SOURCE) return;
    if (streams.get(fact.sessionId)?.requestId === fact.requestId) streams.delete(fact.sessionId);
    const firstContentMs = fact.timeToFirstContentMs;
    // The same definition as the developer tool panel: generation duration = durationMs − timeToFirstContentMs, both are present and the accurate value is obtained only when the former is greater.
    const generationMs =
      firstContentMs !== undefined && fact.durationMs > firstContentMs
        ? fact.durationMs - firstContentMs
        : null;
    const outputTokensPerSecond = calculateOutputTps(fact.outputTokens, generationMs);
    if (outputTokensPerSecond === null) return;
    emitter.fire({
      sessionId: fact.sessionId,
      workspace,
      requestId: fact.requestId,
      model: { providerId: fact.providerId, modelId: fact.modelId },
      phase: "final",
      outputTokensPerSecond,
      ...(fact.outputTokens !== undefined ? { outputTokens: fact.outputTokens } : {}),
      ...(firstContentMs !== undefined ? { timeToFirstTokenMs: firstContentMs } : {}),
    });
    deps.logger.debug(
      undefined,
      `generation final sessionId=${fact.sessionId} requestId=${fact.requestId} tps=${outputTokensPerSecond.toFixed(2)}`,
    );
  };

  const telemetry = createWorkspaceSubscriptions(
    (workspace) => deps.agent.onDynamicConversationTelemetryFact(workspace),
    handleFact,
    (workspaceKey) => deps.logger.info(undefined, `generation pump subscribed ${workspaceKey}`),
  );
  const metrics = createWorkspaceSubscriptions(
    (workspace) => deps.agent.onDynamicModelRequestMetrics?.(workspace),
    handleMetrics,
  );
  let active = false;
  const sync = () => {
    const workspaces = deps.workbench.workspaces();
    telemetry.sync(workspaces);
    metrics.sync(workspaces);
  };
  const emitter = new Emitter<GenerationMetrics>({
    // No aggregation is performed when there is no extended subscription to models.onDidGenerate.
    onWillAddFirstListener: () => {
      active = true;
      sync();
      deps.logger.info(undefined, `generation pump started workspaces=${telemetry.size()}`);
    },
    onDidRemoveLastListener: () => {
      active = false;
      telemetry.disposeAll();
      metrics.disposeAll();
      streams.clear();
      deps.logger.info(undefined, "generation pump stopped");
    },
  });
  const reportSubscription = deps.workbench.onDidChangeReport(() => {
    if (active) sync();
  });

  return {
    onDidGenerate: emitter.event,
    dispose() {
      reportSubscription.dispose();
      telemetry.disposeAll();
      metrics.disposeAll();
      streams.clear();
      emitter.dispose();
    },
  };
}
