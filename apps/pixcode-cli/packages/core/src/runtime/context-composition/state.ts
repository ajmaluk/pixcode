// The context composition state of each runtime: the composition of the most recent request and the change listener. The query entry is in query.ts.
// Specifications: apps/pixcode-cli/docs/design/v2/model/context-composition.md §3.3–§3.4.
//
// The revision number is not here: the only owner is bootstrap's ContextCompositionRevisionTracker.
// The runtime only calls the listener synchronously at the change point, and the tracker is responsible for merging and counting.
// This file does not rely on preview (preview.ts → context-refresh.ts → this file) and avoids import loops.
import {
  getModelUsageContextTokens,
  getModelUsageInputWindowTokens,
  type ModelUsage,
} from "@pixcode/contracts";
import type { ContextComposition } from "@pixcode/shared/pixcode-protocol-v4";
import { traceContextToLogContext } from "../deps.js";
import type { Model } from "../deps.js";
import type { AgentRuntimeInternal } from "../internal.js";
import type { ContextCompositionBreakdown } from "./classifier.js";

/** The query results remove sessionId and revision (both are filled in by bootstrap). */
export type ContextCompositionMeasurement = Omit<ContextComposition, "sessionId" | "revision">;

export interface RecordedRequestComposition {
  model: ContextCompositionMeasurement["model"];
  measuredAt: number;
  breakdown: ContextCompositionBreakdown;
  providerInputTokens?: number;
  /** The same value as the input box measurement ring (spec §3.2). */
  providerContextTokens?: number;
  /**
   * Then compact, tool changes, prefix rebuilds, or model changes occur: the composition of the next request must be different,
   * Returning this will be misleading, and the query will be changed to a preview until the next request is decomposed.
   */
  superseded: boolean;
}

/** Reason for change, corresponding to the trigger event of spec §3.4. */
export type ContextCompositionChangeReason =
  | "request"
  | "request_usage"
  | "compact"
  | "tools"
  | "context_prefix"
  | "model";

export type ContextCompositionChangeListener = (change: {
  reason: ContextCompositionChangeReason;
}) => void;

interface RuntimeContextCompositionState {
  listeners: Set<ContextCompositionChangeListener>;
  request?: RecordedRequestComposition;
}

// Hang on the runtime instance according to the writing method of turn-model.ts, without expanding the fields of AgentRuntime (agent-runtime.ts has exceeded 800 lines).
const states = new WeakMap<AgentRuntimeInternal, RuntimeContextCompositionState>();

/** Composed of the latest request; if not, it is undefined. Read-only: Changes only go through the record/supersede of this file. */
export function recordedRequestComposition(
  runtime: AgentRuntimeInternal,
): Readonly<RecordedRequestComposition> | undefined {
  return stateOf(runtime).request;
}

function stateOf(runtime: AgentRuntimeInternal): RuntimeContextCompositionState {
  let state = states.get(runtime);
  if (!state) {
    state = { listeners: new Set() };
    states.set(runtime, state);
  }
  return state;
}

function notifyListeners(
  runtime: AgentRuntimeInternal,
  reason: ContextCompositionChangeReason,
): void {
  for (const listener of stateOf(runtime).listeners) {
    try {
      listener({ reason });
    } catch (error) {
      // The listener only observes the bypass, and failure cannot interrupt model request, compact or change models.
      runtime.logger?.warn("Context composition listener failed", {
        ...traceContextToLogContext(runtime.rootTraceContext),
        error: error instanceof Error ? error.message : String(error),
        event: "context_composition.listener.failed",
        module: "core.runtime",
        reason,
      });
    }
  }
}

/** Public method: Subscription composition change; returns unsubscription function. */
export function subscribeContextCompositionChanged(
  this: AgentRuntimeInternal,
  listener: ContextCompositionChangeListener,
): () => void {
  const { listeners } = stateOf(this);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Public method: Changes outside the session will affect the composition state (change model). The latest request is invalidated and notified. */
export function markContextCompositionChanged(this: AgentRuntimeInternal): void {
  supersedeContextComposition(this, "model");
}

/** Completion of compact, tool cache invalidation, prefix reconstruction: the latest request composition is invalidated and notified. */
export function supersedeContextComposition(
  runtime: AgentRuntimeInternal,
  reason: Exclude<ContextCompositionChangeReason, "request" | "request_usage">,
): void {
  const request = stateOf(runtime).request;
  if (request) request.superseded = true;
  notifyListeners(runtime, reason);
}

/** Request decomposition is calculated: recorded as the latest request composition and notified. */
export function recordRequestContextComposition(
  runtime: AgentRuntimeInternal,
  input: { model: Model; breakdown: ContextCompositionBreakdown },
): void {
  stateOf(runtime).request = {
    model: compositionModelOf(input.model),
    measuredAt: runtime.now().getTime(),
    breakdown: input.breakdown,
    superseded: false,
  };
  notifyListeners(runtime, "request");
}

/** When the request is completed and the service provider usage arrives: add providerInputTokens, providerContextTokens and notify. */
export function recordRequestContextCompositionUsage(
  runtime: AgentRuntimeInternal,
  breakdown: ContextCompositionBreakdown,
  usage: ModelUsage | undefined,
): void {
  const request = stateOf(runtime).request;
  const providerInputTokens = getModelUsageInputWindowTokens(usage);
  // Only agree on one decomposition: use object identity pairing, usage will not hang on later requests.
  if (!request || request.breakdown !== breakdown || providerInputTokens === undefined) return;
  request.providerInputTokens = providerInputTokens;
  // The ring (usedTokens of product-projection) calls the same function for the same usage; input + output are not counted here.
  // The two sides will not be incompatible due to different calibers (user feedback: the context occupied by the plug-in and the App are inconsistent).
  const providerContextTokens = getModelUsageContextTokens(usage);
  if (providerContextTokens !== undefined) request.providerContextTokens = providerContextTokens;
  notifyListeners(runtime, "request_usage");
}

export function compositionModelOf(model: Model): ContextCompositionMeasurement["model"] {
  const contextWindow = model.properties.contextWindow;
  return {
    providerId: String(model.providerId),
    modelId: String(model.modelId),
    contextWindow:
      typeof contextWindow === "number" && Number.isInteger(contextWindow) && contextWindow > 0
        ? contextWindow
        : null,
  };
}
