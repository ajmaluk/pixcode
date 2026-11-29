// App side context composition: query, change notification and model request indicator notification (context-composition module).
// Specifications: apps/pixcode-cli/docs/design/v2/model/context-composition.md §3.6;
// For model request indicators, see docs/monitoring/conversation-telemetry-v4.md "Model Request Indicators".
//
// Do not create a logger at the top level of the module: this file can be reached through pixcodeAgent to Renderer, and createServiceLogger will produce a white screen when reading process.pid.
import { Emitter, type Event } from "@pixcode/rpc";
import {
  V4_METHODS,
  V4_NOTIFICATIONS,
  modelRequestMetricsFactSchema,
  v4ConversationContextCompositionChangedSchema,
  v4ConversationContextCompositionParamsSchema,
  v4ConversationContextCompositionResultSchema,
  type ContextComposition,
  type ContextCompositionChangedEvent,
  type ModelRequestMetricsFact,
} from "@pixcode/shared/pixcode-protocol-v4";
import type { ModelSelection } from "@pixcode/shared";
import type { ServiceLogger } from "#src/logger/serviceLogger.js";
import type { PixCodeAgentWorkspaceTarget } from "#src/pixcode-agent/pixcodeAgentPluginParams.js";
import type { PixCodeProtocolClient } from "#src/pixcode-agent/pixcodeProtocolClient.js";

/** JSON-RPC method-not-found: The old CLI does not recognize the query method. */
const METHOD_NOT_FOUND_CODE = -32601;

export interface PixCodeAgentContextCompositionParams extends PixCodeAgentWorkspaceTarget {
  sessionId: string;
  /** Complete model selection (including think gear); when omitted, the CLI uses the session's current model. Drafts are passed as per the selected model reported by the Renderer. */
  modelSelection?: ModelSelection;
}

export interface ContextCompositionClientDeps {
  /** existing-only: If the workspace does not have a running CLI, a runtime-unavailable error will be thrown and the process will not be started. */
  getExistingClient(target: PixCodeAgentWorkspaceTarget): Promise<PixCodeProtocolClient>;
  isRuntimeUnavailableError(error: unknown): boolean;
  resolveWorkspaceKey(target: PixCodeAgentWorkspaceTarget): string;
  logger: Pick<ServiceLogger, "debug">;
  /** Same-origin notifications are given to the session telemetry owner; extension subscriptions are not changed. */
  onModelRequestMetrics?(target: PixCodeAgentWorkspaceTarget, fact: ModelRequestMetricsFact): void;
}

export interface ContextCompositionClient {
  getContextComposition(
    params: PixCodeAgentContextCompositionParams,
  ): Promise<ContextComposition | null>;
  onDidChange(target: PixCodeAgentWorkspaceTarget): Event<ContextCompositionChangedEvent>;
  onModelRequestMetrics(target: PixCodeAgentWorkspaceTarget): Event<ModelRequestMetricsFact>;
  /** Notification routing: The known method returns true (processed, the caller returns directly). */
  handleNotification(
    workspace: PixCodeAgentWorkspaceTarget,
    message: { method: string; params?: unknown },
  ): boolean;
  dispose(): void;
}

export function createContextCompositionClient(
  deps: ContextCompositionClientDeps,
): ContextCompositionClient {
  const changedEmitters = new Map<string, Emitter<ContextCompositionChangedEvent>>();
  const metricsEmitters = new Map<string, Emitter<ModelRequestMetricsFact>>();
  const emitterFor = <T>(map: Map<string, Emitter<T>>, target: PixCodeAgentWorkspaceTarget) => {
    const key = deps.resolveWorkspaceKey(target);
    let emitter = map.get(key);
    if (!emitter) {
      emitter = new Emitter<T>();
      map.set(key, emitter);
    }
    return emitter;
  };

  return {
    async getContextComposition(params) {
      const wire = v4ConversationContextCompositionParamsSchema.parse({
        sessionId: params.sessionId,
        ...(params.modelSelection ? { modelSelection: params.modelSelection } : {}),
      });
      let client: PixCodeProtocolClient;
      try {
        client = await deps.getExistingClient(params);
      } catch (error) {
        // existing-only: If there is no running CLI, there is no session in memory, so it is handled as "session is not in memory".
        if (deps.isRuntimeUnavailableError(error)) return null;
        throw error;
      }
      try {
        const result = await client.request(
          V4_METHODS.conversationContextComposition,
          wire,
          v4ConversationContextCompositionResultSchema,
        );
        return result.composition;
      } catch (error) {
        // The old CLI does not recognize the method: the interface displays "Not supported by the current version" and is not treated as an error.
        if (isMethodNotFoundError(error)) return null;
        throw error;
      }
    },
    onDidChange(target) {
      return emitterFor(changedEmitters, target).event;
    },
    onModelRequestMetrics(target) {
      return emitterFor(metricsEmitters, target).event;
    },
    handleNotification(workspace, message) {
      if (message.method === V4_NOTIFICATIONS.conversationContextCompositionChanged) {
        const parsed = v4ConversationContextCompositionChangedSchema.safeParse(message.params);
        if (parsed.success) emitterFor(changedEmitters, workspace).fire(parsed.data);
        // Each time one change is made, it is of the same order of magnitude as the message flow, and only debug is recorded.
        else
          deps.logger.debug(undefined, "Discard invalid context composition change notification");
        return true;
      }
      if (message.method === V4_NOTIFICATIONS.modelRequestMetrics) {
        const parsed = modelRequestMetricsFactSchema.safeParse(message.params);
        if (parsed.success) {
          deps.onModelRequestMetrics?.(workspace, parsed.data);
          emitterFor(metricsEmitters, workspace).fire(parsed.data);
        } else deps.logger.debug(undefined, "Discard invalid model request metrics");
        return true;
      }
      return false;
    },
    dispose() {
      for (const emitter of changedEmitters.values()) emitter.dispose();
      changedEmitters.clear();
      for (const emitter of metricsEmitters.values()) emitter.dispose();
      metricsEmitters.clear();
    },
  };
}

function isMethodNotFoundError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === METHOD_NOT_FOUND_CODE
  );
}
