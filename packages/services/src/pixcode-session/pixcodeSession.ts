import { ServiceChannels } from "@pixcode/shared";
import type {
  TraceId,
  PixCodeAgentMcpServer,
  PixCodeDeliveryKind,
  PixCodeMessageWithParts,
  ModelSelection,
  PixCodePermissionRequestParams,
  PixCodeProviderRuntimeHeadersRequestParams,
  PixCodeUserInputRequestParams,
  PixCodeUserInputResponse,
  PixCodeSessionInfo,
  PixCodeSessionImportHistory,
  PixCodeSessionEvent,
  PixCodeSessionMode,
  PixCodeSessionPersistence,
  PixCodeSessionStateSnapshot,
  PixCodeStateUpdatedNotification,
  PixCodeWorkspacePresentation,
} from "@pixcode/shared";
import { createServiceDescriptor } from "#src/descriptors.js";
import type { ProviderRuntimeHeadersUiResponse } from "#src/pixcode-agent/pixcodeAgent.js";

export interface PixCodeSessionWorkspaceTarget {
  workspacePath: string;
  workspaceIdentity?: string;
  remoteSessionId?: string;
}

export type PixCodeSessionReadWorkspacePresentationParams = PixCodeSessionWorkspaceTarget;

export interface PixCodeTaskTarget extends PixCodeSessionWorkspaceTarget {
  sessionId: string;
}

export interface PixCodeSessionCreateParams extends PixCodeSessionWorkspaceTarget {
  /** Only pre-assigned IDs used by transactions are imported; normal new sessions continue to be assigned by the Agent. */
  sessionId?: string;
  sessionTraceId?: TraceId;
  parentSessionId?: string;
  mode?: PixCodeSessionMode;
  model?: ModelSelection;
  persistence?: PixCodeSessionPersistence;
  thoughtLevel?: string;
  mcpServers?: PixCodeAgentMcpServer[];
  importedHistory?: PixCodeSessionImportHistory;
}

export interface PixCodeSessionResumeParams extends PixCodeTaskTarget {
  model?: ModelSelection;
  thoughtLevel?: string;
  mcpServers?: PixCodeAgentMcpServer[];
  /**
   * By default, the historical snapshot obtained by resume is broadcast, and shadow is subscribed to request the initial snapshot.
   * The runtime pre-recovery before continuing the chat will close it to prevent the old final state snapshot from overwriting the new input running state that has been started locally.
   */
  broadcastSnapshot?: boolean;
}

export interface PixCodeSessionListParams extends PixCodeSessionWorkspaceTarget {
  limit?: number;
}

export interface PixCodeSessionReadParams extends PixCodeTaskTarget {
  deliveryKind?: PixCodeDeliveryKind;
  messageLimit?: number;
  afterSeq?: number;
}

export interface PixCodeSessionMessagesParams extends PixCodeTaskTarget {
  afterMessageId?: string;
  limit?: number;
}

export interface PixCodeSessionEventsParams extends PixCodeTaskTarget {
  afterSeq?: number;
  limit?: number;
}

export interface PixCodeSessionSetModelParams extends PixCodeTaskTarget {
  model: ModelSelection;
  expectedRevision?: number;
  persistAsWorkspaceLastUsed?: boolean;
}

export interface PixCodeSessionSetThoughtLevelParams extends PixCodeTaskTarget {
  thoughtLevel?: string;
  expectedRevision?: number;
  persistAsWorkspaceLastUsed?: boolean;
}

export interface PixCodeSessionSetModeParams extends PixCodeTaskTarget {
  mode: PixCodeSessionMode;
  expectedRevision?: number;
}

export interface PixCodeSessionRespondProviderRuntimeHeadersParams extends PixCodeTaskTarget {
  requestId: string;
  response: ProviderRuntimeHeadersUiResponse;
}

export interface PixCodeSessionSubscribeParams extends PixCodeTaskTarget {
  deliveryKind: PixCodeDeliveryKind;
  afterSeq?: number;
  includeSnapshot?: boolean;
  eventCoalescing?: {
    mode: "background-summary";
    intervalMs?: number;
  };
}

export type PixCodeSessionServiceEvent =
  | { type: "session.event"; event: PixCodeSessionEvent }
  | { type: "state.updated"; notification: PixCodeStateUpdatedNotification }
  | { type: "permission.request"; request: PixCodePermissionRequestParams }
  | { type: "userInput.request"; request: PixCodeUserInputRequestParams }
  | {
      type: "userInput.response";
      requestId: string;
      response: PixCodeUserInputResponse;
    }
  | { type: "providerRuntimeHeaders.request"; request: PixCodeProviderRuntimeHeadersRequestParams }
  | { type: "snapshot"; snapshot: PixCodeSessionStateSnapshot };

export interface PixCodeSessionInitializeResult {
  available: boolean;
  workspaceKey: string;
  protocolName?: string;
  protocolVersion?: number;
  transportKind?: "stdio" | "websocket";
  reason?: string;
  reasonCode?: "provider_not_ready";
}

export interface PixCodeSessionWorkspaceRuntimeIdentity {
  generation: number;
  identity: string;
  processId?: number;
  workspaceKey: string;
}

export interface IPixCodeSessionService {
  initializeWorkspace(
    params: PixCodeSessionWorkspaceTarget,
  ): Promise<PixCodeSessionInitializeResult>;
  getWorkspaceRuntimeIdentity(
    params: PixCodeSessionWorkspaceTarget,
  ): Promise<PixCodeSessionWorkspaceRuntimeIdentity>;
  readWorkspacePresentation(
    params: PixCodeSessionReadWorkspacePresentationParams,
  ): Promise<PixCodeWorkspacePresentation>;
  createSession(params: PixCodeSessionCreateParams): Promise<PixCodeSessionStateSnapshot>;
  resumeSession(params: PixCodeSessionResumeParams): Promise<PixCodeSessionStateSnapshot>;
  listSessions(params: PixCodeSessionListParams): Promise<PixCodeSessionInfo[]>;
  readSession(params: PixCodeSessionReadParams): Promise<PixCodeSessionStateSnapshot>;
  readSessionMessages(params: PixCodeSessionMessagesParams): Promise<PixCodeMessageWithParts[]>;
  readSessionEvents(params: PixCodeSessionEventsParams): Promise<PixCodeSessionEvent[]>;
  promoteDeferredDraftSession(params: PixCodeTaskTarget): Promise<void>;
  closeSession(params: PixCodeTaskTarget): Promise<void>;
  closeDeferredDraftSession(params: PixCodeTaskTarget): Promise<boolean>;
  setModel(params: PixCodeSessionSetModelParams): Promise<PixCodeSessionStateSnapshot>;
  setThoughtLevel(
    params: PixCodeSessionSetThoughtLevelParams,
  ): Promise<PixCodeSessionStateSnapshot>;
  setMode(params: PixCodeSessionSetModeParams): Promise<PixCodeSessionStateSnapshot>;
  respondProviderRuntimeHeaders(
    params: PixCodeSessionRespondProviderRuntimeHeadersParams,
  ): Promise<void>;
  // M5 delete wave 2: onDynamicSessionEvent (renderer subscription surface of the old session/subscribe vocabulary)
  // Deleted - v4 UI takes the conversation/sessions-index frame channel of agentService,
  // This method no longer has any callers on the renderer side (grep packages/ui packages/desktop is nil).
}

export const IPixCodeSessionService = createServiceDescriptor<IPixCodeSessionService>(
  ServiceChannels.PixCodeSession,
);
