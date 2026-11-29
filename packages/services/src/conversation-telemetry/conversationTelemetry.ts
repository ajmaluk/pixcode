import type { Event } from "@pixcode/rpc";
import type { ConversationTelemetryInput } from "@pixcode/shared/pixcode-protocol-v4";
import type { IPixCodeAgentService } from "#src/pixcode-agent/pixcodeAgent.js";

export interface ConversationTelemetryWorkspaceTarget {
  workspacePath: string;
  workspaceIdentity?: string;
}

/**
 * A workspace-level read-only service surface where conversations are buried. It only wraps connection-scoped ones that have completed clientMode authentication
 * agent service, does not open another RPC channel, and does not allow Web/mobile to bypass desktop-continuous access control.
 */
export interface IConversationTelemetryService {
  onFact(target: ConversationTelemetryWorkspaceTarget): Event<ConversationTelemetryInput>;
}

export function createConversationTelemetryService(
  pixcodeAgentService: Pick<IPixCodeAgentService, "onDynamicConversationTelemetryFact">,
): IConversationTelemetryService {
  return {
    onFact: (target) =>
      // RPC Events with workspace parameters must be named onDynamic*.
      // Otherwise ProxyChannel will treat it as a normal Event and mistake the target as a listener.
      pixcodeAgentService.onDynamicConversationTelemetryFact(target),
  };
}
