import type { IPixCodeTaskService } from "#src/index.js";
import type { IModelSelectionService } from "#src/model-provider/providerFacadeServices.js";
import type {
  IPixCodeAgentService,
  PixCodeAgentAppRuntimePreferences,
} from "#src/pixcode-agent/pixcodeAgent.js";
import type { IRemoteProjectService } from "#src/remote-projects/contract.js";
export type { IPixCodeTaskService, PixCodeAgentAppRuntimePreferences };
export type BotRemoteTarget = { workspacePath: string; workspaceIdentity: string; hostId?: string };
export type BotRuntimeSubscription = { dispose(): void };
export interface BotProjectConnection {
  /** Generational identification of the physical connection; the router does not own or close the connection. */
  owner: object;
  taskService: IPixCodeTaskService;
  modelSelectionService: Pick<IModelSelectionService, "getView">;
  agentService: Pick<IPixCodeAgentService, "syncAppRuntimePreferences">;
  bindWorkspace(target: BotRemoteTarget): Promise<void>;
}
export interface BotProjectRuntimePort {
  remoteProjectService: Pick<IRemoteProjectService, "readDirectory" | "connectHost">;
  resolveOnline(hostId: string): BotProjectConnection | undefined;
  onConnectionsChanged(listener: () => void): BotRuntimeSubscription;
  readBoundTargets(): Promise<readonly BotRemoteTarget[]>;
  readRuntimePreferences(): Promise<PixCodeAgentAppRuntimePreferences>;
  warn(message: string): void;
}
/** Only route existing Sources; do not create workspace/session/Agent, do not own accepted queue. */
export interface BotRemoteRuntimeService {
  isConnected(target: BotRemoteTarget): Promise<boolean>;
  ensureConnected(target: BotRemoteTarget): Promise<{ ok: boolean; message?: string }>;
  getPixCodeTaskService(target: BotRemoteTarget): Promise<IPixCodeTaskService | null>;
  getModelSelectionService(
    target: BotRemoteTarget,
  ): Promise<Pick<IModelSelectionService, "getView"> | null>;
  syncAppRuntimePreferences(preferences: PixCodeAgentAppRuntimePreferences): Promise<void>;
}
