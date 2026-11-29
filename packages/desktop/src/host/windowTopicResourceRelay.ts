import { IPixCodeAgentService, type IBotsService, type ServiceCollection } from "@pixcode/services";
import { createTopicResourceRelayChannel } from "@pixcode/services/node";
import type { WindowHostAttachmentScope, PixCodeTopicResourceRelayRequest } from "@pixcode/shared";

/** The reverse request must belong to the physical connection that initiated it and still be bound to the current logical session. It cannot just compare file paths. */
export function createWindowTopicResourceRelay(deps: {
  getPeerAgentService(): IPixCodeAgentService | undefined;
  resolveServices(scope: WindowHostAttachmentScope): ServiceCollection;
  getBots(): IBotsService | undefined;
}) {
  const resolve = (
    request: Pick<
      PixCodeTopicResourceRelayRequest,
      "remoteSessionId" | "workspaceIdentity" | "workspacePath"
    >,
  ) => {
    const peer = deps.getPeerAgentService();
    if (
      !peer ||
      deps
        .resolveServices({
          kind: "remote",
          remoteSessionId: request.remoteSessionId,
          workspaceIdentity: request.workspaceIdentity,
          workspacePath: request.workspacePath,
        })
        .get(IPixCodeAgentService) !== peer
    )
      throw new Error("Topic resource source connection mismatch");
    const bots = deps.getBots();
    if (!bots?.readTopicResource || !bots.validateTopicResource)
      throw new Error("Desktop topic resource service unavailable");
    return bots;
  };
  return createTopicResourceRelayChannel({
    // The channel tool waits for the plug-in entrance to be accessed, only the default sending wiring is disabled, and the complete implementation is retained.
    // reply: (request) => {
    //   if (!request.remoteSessionId || !request.workspaceIdentity)
    //     throw new Error("Remote channel reply scope missing");
    //   const bots = resolve({
    //     ...request,
    //     remoteSessionId: request.remoteSessionId,
    //     workspaceIdentity: request.workspaceIdentity,
    //   });
    //   if (!bots.replyToChannel) throw new Error("Bot channel reply unavailable");
    //   return bots.replyToChannel(request);
    // },
    validate: (request, signal) => resolve(request).validateTopicResource!({ ...request, signal }),
    read: (request, signal) => resolve(request).readTopicResource!({ ...request, signal }),
  });
}
