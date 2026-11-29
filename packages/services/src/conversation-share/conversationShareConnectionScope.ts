import { Event as RpcEvent } from "@pixcode/rpc";
import type { IConversationShareService } from "#src/conversation-share/conversationShare.js";
import type { IPixCodeAgentService } from "#src/pixcode-agent/pixcodeAgent.js";
import {
  readTrustedPixCodeAgentV4Connection,
  withTrustedPixCodeAgentV4Connection,
  type PixCodeAgentV4ConnectionContext,
} from "#src/pixcode-agent/pixcodeAgentConnectionScope.js";
import { conversationShareConnectionScopeFactory } from "#src/conversation-share/conversationShareService.js";

type ConversationShareAgentService = Pick<
  IPixCodeAgentService,
  | "conversationRowsRangeV4"
  | "conversationFileChangesV4"
  | "conversationAttachmentReadV4"
  | "conversationAttachmentStatV4"
>;

type ConnectionScopableConversationShareService = IConversationShareService & {
  [conversationShareConnectionScopeFactory](
    agentService: ConversationShareAgentService,
  ): IConversationShareService;
};

function isConnectionScopableConversationShareService(
  service: IConversationShareService,
): service is ConnectionScopableConversationShareService {
  return (
    conversationShareConnectionScopeFactory in service &&
    typeof service[conversationShareConnectionScopeFactory] === "function"
  );
}

type ConversationShareManagedMethods = Pick<
  IConversationShareService,
  "listManagedShares" | "revokeManagedShare" | "restoreManagedShare" | "deleteManagedShare"
>;

// The management API only reads and writes the current Host account's own shares and does not rely on session rows, so all branches of the desktop are transparently transmitted as they are.
function managedShareMethods(service: IConversationShareService): ConversationShareManagedMethods {
  return {
    listManagedShares: (input) => service.listManagedShares(input),
    revokeManagedShare: (shareId) => service.revokeManagedShare(shareId),
    restoreManagedShare: (shareId) => service.restoreManagedShare(shareId),
    deleteManagedShare: (shareId) => service.deleteManagedShare(shareId),
  };
}

export function scopeConversationShareServiceForAttachment(
  service: IConversationShareService,
  clientMode: "desktop-continuous" | "web-remote-replayable",
  agentService?: ConversationShareAgentService,
  connection?: PixCodeAgentV4ConnectionContext,
): IConversationShareService {
  if (clientMode === "desktop-continuous") {
    // R3 Share runs on Source: Passes the Desktop attachment identity along the same trusted transport,
    // Does not read the control JWT and does not create another hello/connection/subscription for Share.
    if (connection?.role === "trusted-host-relay") {
      const forInput = (input: unknown) => {
        const downstream = readTrustedPixCodeAgentV4Connection(input);
        if (
          !downstream ||
          downstream.clientMode !== "desktop-continuous" ||
          !agentService ||
          !isConnectionScopableConversationShareService(service)
        ) {
          throw Object.assign(new Error("Conversation sharing connection is not trusted"), {
            kind: "connection_unavailable" as const,
          });
        }
        const scopedAgent: ConversationShareAgentService = {
          conversationRowsRangeV4: (params) =>
            agentService.conversationRowsRangeV4(
              withTrustedPixCodeAgentV4Connection(params, downstream),
            ),
          conversationFileChangesV4: (params) =>
            agentService.conversationFileChangesV4(
              withTrustedPixCodeAgentV4Connection(params, downstream),
            ),
          conversationAttachmentReadV4: (params) =>
            agentService.conversationAttachmentReadV4(
              withTrustedPixCodeAgentV4Connection(params, downstream),
            ),
          conversationAttachmentStatV4: (params) =>
            agentService.conversationAttachmentStatV4(
              withTrustedPixCodeAgentV4Connection(params, downstream),
            ),
        };
        return service[conversationShareConnectionScopeFactory](scopedAgent);
      };
      return {
        getCapabilities: () => service.getCapabilities(),
        preflight: async (input) => forInput(input).preflight(input),
        publish: async (input, operationId) => forInput(input).publish(input, operationId),
        onDynamicPublishProgress: (id) => service.onDynamicPublishProgress(id),
        importShare: async (input, id) => forInput(input).importShare(input, id),
        onDynamicImportProgress: (id) => service.onDynamicImportProgress(id),
        getImportedConversation: (input) => service.getImportedConversation(input),
        getPreview: (code) => service.getPreview(code),
        getContinuation: async (input) => forInput(input).getContinuation(input),
        ...managedShareMethods(service),
      };
    }
    if (!isConnectionScopableConversationShareService(service)) {
      if (!connection) return service;
      return {
        getCapabilities: () => service.getCapabilities(),
        preflight: (input) =>
          service.preflight(withTrustedPixCodeAgentV4Connection(input, connection)),
        publish: (input, id) =>
          service.publish(withTrustedPixCodeAgentV4Connection(input, connection), id),
        onDynamicPublishProgress: (id) => service.onDynamicPublishProgress(id),
        importShare: (input, id) =>
          service.importShare(withTrustedPixCodeAgentV4Connection(input, connection), id),
        onDynamicImportProgress: (id) => service.onDynamicImportProgress(id),
        getImportedConversation: (input) => service.getImportedConversation(input),
        getPreview: (code) => service.getPreview(code),
        getContinuation: (input) =>
          service.getContinuation(withTrustedPixCodeAgentV4Connection(input, connection)),
        ...managedShareMethods(service),
      };
    }
    if (agentService) return service[conversationShareConnectionScopeFactory](agentService);
    const rejectUnavailable = async (): Promise<never> => {
      throw Object.assign(new Error("Conversation sharing connection is not ready"), {
        kind: "connection_unavailable" as const,
      });
    };
    return {
      getCapabilities: () => service.getCapabilities(),
      preflight: (input) => service.preflight(input),
      publish: rejectUnavailable,
      onDynamicPublishProgress: (operationId) => service.onDynamicPublishProgress(operationId),
      importShare: (input, operationId) => service.importShare(input, operationId),
      onDynamicImportProgress: (operationId) => service.onDynamicImportProgress(operationId),
      getImportedConversation: (input) => service.getImportedConversation(input),
      getPreview: (shareCode) => service.getPreview(shareCode),
      getContinuation: (input) => service.getContinuation(input),
      ...managedShareMethods(service),
    };
  }
  const rejectMobileShare = async (): Promise<never> => {
    throw Object.assign(new Error("Conversation sharing is only available from Desktop"), {
      kind: "feature_disabled" as const,
    });
  };
  return {
    getCapabilities: () => service.getCapabilities(),
    preflight: rejectMobileShare,
    publish: rejectMobileShare,
    onDynamicPublishProgress: () => RpcEvent.None,
    importShare: rejectMobileShare,
    onDynamicImportProgress: () => RpcEvent.None,
    // Mobile phone remote control does not have a local workspace copy, so just return null directly (read-only blocks will not be rendered).
    getImportedConversation: async () => null,
    getPreview: (shareCode: string) => service.getPreview(shareCode),
    getContinuation: rejectMobileShare,
    // Share management is only provided on the desktop settings page; mobile phone remote control continues to use Web /share/manage.
    listManagedShares: rejectMobileShare,
    revokeManagedShare: rejectMobileShare,
    restoreManagedShare: rejectMobileShare,
    deleteManagedShare: rejectMobileShare,
  };
}
