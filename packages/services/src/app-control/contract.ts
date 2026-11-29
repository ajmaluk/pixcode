import type {
  AppSessionControl,
  AppScope,
  AppSessionRef,
  AppTrustedContext,
} from "@pixcode/session-control/contracts";
import type { ConversationInputSource } from "@pixcode/shared/pixcode-protocol-v4";
import type { IProjectService, ProjectTree } from "#src/project/contract.js";
import type { IPixCodeTaskService } from "#src/index.js";
import type {
  IPixCodeAgentService,
  PixCodeAgentWorkspaceTarget,
} from "#src/pixcode-agent/pixcodeAgent.js";
import type { IModelSelectionService } from "#src/model-provider/providerFacadeServices.js";
import type { IWindowControllerService } from "#src/window-controller/windowController.js";

/** Connection facts common to both types of callers: fence, host, cancellation and generation verification. */
export interface AppControlCallerConnection {
  /** Authorization fence: only verifies connection generation, not project version. */
  connectionId: string;
  sourceServerId: string;
  signal: AbortSignal;
  /** Throw an error when the connection generation has changed, been released, or the authorization has been revoked. */
  assertCurrent(): void;
}

/** Constructed only by the Host's active CLI connection; model parameters cannot provide identity, permissions, or bypass. */
export interface AppControlBinding extends PixCodeAgentWorkspaceTarget, AppControlCallerConnection {
  callerSessionId: string;
  uiTarget?: string;
  turnId?: string;
  callId?: string;
  trace?: import("@pixcode/shared").PixCodeProtocolTrace;
}

/**
 * Trusted non-session client (docs/plugins/extension-host.md §17.2): Constructed only from trusted components within the Host process
 * (Extended Gateway) without any RPC. The business layer only knows the "client" and not the plug-in. There is no root session, so there is no self_wait.
 */
export interface AppControlClientBinding extends AppControlCallerConnection {
  kind: "client";
  /** Invariant across connection generations (e.g. `extension:<pluginId>`), part of an idempotent key. */
  clientId: string;
  /**
   * The source of input emitted by this client (§17.8), injected by a trusted component that constructs the binding (the extension gateway injects `extension`).
   * The first input of createSession and sendToSession must carry it; if it is not reported as unavailable, no message without source will be sent.
   */
  inputSource?: ConversationInputSource;
}

/** The navigation owner can return to opened only after completing the actual opening; the open/resume verification is not regarded as navigation. */
export interface AppControlNavigationPort {
  openSession(input: {
    session: AppSessionRef;
    uiTarget?: string;
    binding: AppControlCallerConnection & { uiTarget?: string };
  }): Promise<{ status: "opened" | "unavailable"; uiTarget?: string; reason?: string }>;
}

/** Read-only source captured for each trusted call; no connection is established, no Agent is created, and no cross-call directory is saved. */
export interface AppControlDiscoverySource {
  sourceServerId: string;
  scopes: readonly AppScope[];
  unavailableReason?: string;
  readTree(): Promise<ProjectTree>;
  /** Synchronous recheck caller and actual connection generation; after all asynchronous verification is completed, it must be executed again without await. */
  assertCurrent(): void;
}

export interface AppControlDiscoveryFailure {
  sourceServerId: string;
  reason: string;
}

export interface AppControlDiscoveryBatch {
  sources: readonly AppControlDiscoverySource[];
  /** Read the owner directory snapshot once and return synchronization verification; this snapshot is the entry authorization time point and does not guarantee distributed atomicity. */
  prepareValidation(): Promise<() => readonly AppControlDiscoveryFailure[]>;
}

export interface AppControlDiscoveryPort {
  listSources(binding: AppControlCallerConnection): Promise<AppControlDiscoveryBatch>;
}

export interface AppControlServiceDependencies {
  sourceServerId: string;
  projects: IProjectService;
  discovery?: AppControlDiscoveryPort;
  /** Only the canonical identity resolution is injected by the owning Source Server, and the remote identity is not inferred from the path. */
  resolveWorkspaceIdentity?: (workspacePath: string) => Promise<string>;
  tasks: Pick<
    IPixCodeTaskService,
    | "getTaskMeta"
    | "listTaskList"
    | "renameTask"
    | "setTaskPinned"
    | "archiveTask"
    | "unarchiveTask"
  >;
  agent: IPixCodeAgentService;
  models: Pick<IModelSelectionService, "getView">;
  controller?: Pick<IWindowControllerService, "getTaskMeta" | "listTaskList" | "mutateTask">;
  navigation?: AppControlNavigationPort;
  reserveFork?: (input: {
    workspacePath: string;
    workspaceIdentity?: string;
    taskId: string;
    projectId: string | null;
    /** Parent task ID: The child task shares the cwd with the parent task, and inherits the worktree location from the parent row when reserved. */
    forkedFromTaskId: string;
  }) => Promise<void>;
  /** Only the project directory created this time is parsed; the session identity is assigned by the creation command when reserved by the Host. */
  prepareCreation?: (input: {
    projectId: string;
  }) => Promise<import("#src/project/contract.js").ProjectDirectories>;
  /**
   * Press the create command to read-only the receipt, without workspace; the home directory may have changed when retrying, and the receipt and its task directory are the only source of truth.
   * No receipt returns an empty array; no reservation or identity is assigned.
   */
  findCreationReceipts?: (input: { clientId: string; commandId: string }) => Promise<
    Array<{
      sessionId: string;
      directories: import("#src/project/contract.js").ProjectDirectories;
    }>
  >;
}

export interface AppControlService {
  control: AppSessionControl;
  /** The binding scope is only generated from the Host project ownership fact, and does not accept the caller's self-reported authorization. */
  bind(binding: AppControlBinding): Promise<AppTrustedContext>;
  /**
   * Client class caller (§17.2): callerId is `<sourceServerId>:client:<clientId>`, same scope as session class
   * (This Host can be read and written, and the connected source can be discovered). fence is binding.connectionId; assertCurrent is passed on each call.
   */
  bindClient(binding: AppControlClientBinding): Promise<AppTrustedContext>;
}

/**
 * createLocalServices hands over the session control facade of the in-process trusted component (extended gateway) and the Host id to which it belongs.
 * Only passed within the Host process, not registered in the ServiceCollection, not on any RPC channel (§17.2).
 */
export interface AppControlServiceHandle {
  service: AppControlService;
  sourceServerId: string;
}
