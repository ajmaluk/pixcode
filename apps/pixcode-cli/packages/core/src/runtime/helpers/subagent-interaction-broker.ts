import type {
  PermissionBrokerPort,
  PermissionBrokerRequest,
  PermissionBrokerRequestOptions,
} from "../deps.js";
import {
  buildSubagentInteractionOrigin,
  type SubagentInteractionOriginContext,
} from "../../subagent/interaction-origin.js";

export interface SubagentInteractionBrokerContext extends SubagentInteractionOriginContext {
  parentToolCallId?: PermissionBrokerRequest["toolCallId"] | string;
}

type BrokerResponse = ReturnType<PermissionBrokerPort["requestPermission"]>;

export function createSubagentInteractionBroker(
  parentBroker: PermissionBrokerPort,
  context: SubagentInteractionBrokerContext,
): PermissionBrokerPort {
  return {
    requestPermission(
      request: PermissionBrokerRequest,
      options?: PermissionBrokerRequestOptions,
    ): BrokerResponse {
      // Reason for repair: The child agent's permission / AskUserQuestion / ExitPlanMode all require the UI response of the parent task;
      // The broker request is externally routed to the parent session, and the origin retains the child ownership, making it easier for the UI and logs to identify the source.
      // Contract (2026-09-17 review): registered is just an attribute hanging on the Promise; this function must return the parent broker’s as it is
      // The response object must not be changed to async or repackaged by adding .then, otherwise the signal will be lost silently and the executor will return to the synchronization registration assumption and
      // Reintroduced the "confirmation window is visible but deferred is not registered" race condition. subagent-interaction-broker.test.ts guards this identity.
      //
      // This package can be stacked. `sessionId` is determined by the **outer layer** (the layer closer to the client)
      // Finally rewritten, so any depth will eventually fall to the root session; `origin` in turn retains the existing values ​​​​in the inner layer,
      // The attribution is always the sub-agent that actually initiated the request, and will not be overwritten by the outer layer into an intermediate layer.
      return parentBroker.requestPermission(
        {
          ...request,
          sessionId: context.parentSessionId,
          origin: request.origin ?? buildSubagentInteractionOrigin(context, request.turnId),
        },
        options,
      );
    },
  };
}
