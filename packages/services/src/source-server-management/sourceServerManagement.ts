import type { Event } from "@pixcode/rpc";
import type {
  RemoteTarget,
  SourceServerUpdateRequest,
  SourceServerMigrationReport,
  SourceServerManagementSnapshot,
  SourceServerManagementSnapshotRequest,
  SourceServerManagementDirectoryDelta,
  SourceServerManagementStateDelta,
  SourceServerOperationLog,
  SourceServerRunningTasksResult,
} from "@pixcode/shared";
import { ServiceChannels } from "@pixcode/shared";
import { createServiceDescriptor } from "../descriptors.js";

export interface UpdateConnectionProfileInput {
  profileId: string;
  profileDisplayName: string;
  sourceDisplayName?: string;
  target: Exclude<RemoteTarget, { kind: "server" }>;
  sshAuthMethod?: "password" | "privateKey";
}

export interface ISourceServerManagementService {
  readonly onDidChangeState: Event<SourceServerManagementStateDelta>;
  readonly onDidChangeDirectory: Event<SourceServerManagementDirectoryDelta>;
  /** Desktop Host's connection/update log change notifications; history retained by Host memory owner. */
  readonly onDidAppendOperationLog?: Event<SourceServerOperationLog>;
  /** Request updated statistics when explicitly entering/refreshing the page; event refresh only reads existing projections to avoid feedback polling. */
  getSnapshot(
    options?: SourceServerManagementSnapshotRequest,
  ): Promise<SourceServerManagementSnapshot>;
  getRecentOperationLogs(profileId: string): Promise<SourceServerOperationLog[]>;
  connectProfile(
    profileId: string,
    options?: { retainedOnly?: boolean },
  ): Promise<SourceServerManagementSnapshot>;
  confirmIdentityChange(profileId: string): Promise<SourceServerManagementSnapshot>;
  disconnectSource(sourceServerId: string): Promise<SourceServerManagementSnapshot>;
  ensureConversationWorkspace(sourceServerId: string): Promise<{
    path: string;
    created: boolean;
    workspacePurpose: "conversation";
  }>;
  updateSource(input: SourceServerUpdateRequest): Promise<SourceServerManagementSnapshot>;
  /**
   * Cancel the update of the line in the local phase (snapshot with `updateCancelable`), `canceled` indicates whether the Host canceled the update;
   * It is a no-op and returns false when the remote phase has been entered or there is no update (R3 §6.3). The canceled `updateSource` ends with
   * `remote-connection-canceled` rejected. Only available to desktop Renderers.
   */
  cancelSourceUpdate(profileId: string): Promise<{ canceled: boolean }>;
  /**
   * Stop the remote service on the device (RDLC-01): The Host first disconnects and deletes the recovery intention, and then executes `stop --wait` on the remote end.
   * The device remains unconnected on both success and failure; an error with code is thrown on failure. Only available to desktop Renderers.
   */
  stopSource(sourceServerId: string): Promise<SourceServerManagementSnapshot>;
  /**
   * Restart the remote service on the device (RDLC-01): Host registers the life cycle operation flight (during which the connection is displayed) and is executed remotely
   * `restart`, after success, go through the existing connection process and issue a reconnection. Failure throws an error with code. Only available to desktop Renderers.
   */
  restartSource(sourceServerId: string): Promise<SourceServerManagementSnapshot>;
  /**
   * Read running tasks on the device (RDLC-01) before stopping/restarting confirmation. Routing and credential rules are the same as above. The device does not provide a trusted list
   * Returns `{ available: false }` when there is no task; throws `credentials-required` when credentials cannot be obtained silently.
   * Only available to desktop Renderers.
   */
  getSourceRunningTasks(sourceServerId: string): Promise<SourceServerRunningTasksResult>;
  renameSource(
    sourceServerId: string,
    displayName: string,
  ): Promise<SourceServerManagementSnapshot>;
  renameProfile(profileId: string, displayName: string): Promise<SourceServerManagementSnapshot>;
  updateProfile(input: UpdateConnectionProfileInput): Promise<SourceServerManagementSnapshot>;
  setPreferredProfile(
    sourceServerId: string,
    profileId: string,
  ): Promise<SourceServerManagementSnapshot>;
  removeProfile(profileId: string): Promise<SourceServerManagementSnapshot>;
  removeSourceServer(sourceServerId: string): Promise<SourceServerManagementSnapshot>;
  getMigrationReport(sourceServerId: string): Promise<SourceServerMigrationReport>;
  exportMigrationReport(sourceServerId: string): Promise<string>;
  abandonWorkspaceMigration(
    sourceServerId: string,
    workspacePath: string,
    migrationId: string,
  ): Promise<SourceServerMigrationReport>;
  retryWorkspaceMigration(
    sourceServerId: string,
    workspacePath: string,
    migrationId: string,
  ): Promise<SourceServerMigrationReport>;
}

export const ISourceServerManagementService =
  createServiceDescriptor<ISourceServerManagementService>(ServiceChannels.SourceServerManagement);
