import {
  sourceServerRunningTasksSchema,
  type SourceServerRunningTask,
  type SourceServerRunningTasksResult,
} from "@pixcode/shared";
/* eslint-disable max-lines -- Source connection state machines, retries, updates, and single-join merges must share the same generational state. */
import { SourceServerOperationLogs } from "./sourceServerOperationLogs.js";
import { Emitter, type Event } from "@pixcode/rpc";
import type {
  ConnectionProfile,
  RemoteTarget,
  ServerRemoteInfo,
  CompatibilityManifest,
  SourceServerArtifactPolicy,
  SourceServerConnectionStateSnapshot,
} from "@pixcode/shared";
import {
  SOURCE_SERVER_INSTALL_REQUIRED_ERROR_CODE,
  SOURCE_SERVER_IDENTITY_CHANGE_PENDING_ERROR_CODE,
  SOURCE_SERVER_UPGRADE_REQUIRED_ERROR_CODE,
  SOURCE_SERVER_UPDATE_IN_PROGRESS_ERROR_CODE,
  REMOTE_RECOVERY_BUDGET_EXHAUSTED_ERROR_CODE,
  PIXCODE_COMPATIBILITY_MANIFEST,
  compareCompatibilityVersions,
  evaluateSourceServerCompatibility,
  isPublicPixCodeErrorCode,
  normalizeRemoteConnectionError,
  stripRemoteTargetSecrets,
} from "@pixcode/shared";
import type { IServiceAccessor } from "@pixcode/services";
import {
  createSourceServerTransportAdapter,
  readServerCommandResult,
  type ServerReleaseAsset,
  type SourceServerFileTransfer,
  type SourceServerIngressInfo,
  type SourceServerTransportAdapter,
  type TransportContext,
} from "@pixcode/server/source-server";
import {
  connectServerRemoteOverDuplex,
  type ServerRemoteConnection,
  type ServerRemoteDuplexConnectionOptions,
} from "./serverRemoteConnection.js";
import type { SourceServerDirectory } from "./sourceServerDirectory.js";
import { isSourceServerAutomaticRecoveryTerminalState } from "./sourceServerRecoveryPolicy.js";

export type {
  SourceServerConnectionState,
  SourceServerConnectionStateSnapshot,
} from "@pixcode/shared";

export interface ManagedSourceServerConnection {
  /** The actual desensitization target when reusing the physical connection in this call; the online owner is not written. */
  reusedConnectionTarget?: RemoteTarget;
  sourceServerId: string;
  profileId: string;
  serverInfo: ServerRemoteInfo;
  services: IServiceAccessor;
}

/** Device-level life cycle operations that will cause the remote end to actively disconnect. */
type LifecycleOperationKind = "update" | "stop" | "restart";

/**
 * Let the closing of the online connection with the Source become a life cycle operation of "anticipated disconnection": update and restart, and then replaced by reconnect after completion.
 * Stop, which deletes the recovery intent and releases the connection before executing the remote command, does not fall into this category.
 */
type ExpectedDisconnectOperationKind = Exclude<LifecycleOperationKind, "stop">;

export type SourceServerConnectionInvalidatedEvent =
  | {
      sourceServerId: string;
      /** Update or restart the remote service to invalidate the online connection; both can be restored and replaced by reconnect after completion. */
      reason: ExpectedDisconnectOperationKind;
    }
  | {
      sourceServerId: string;
      reason: "profile-removed";
      recoverable: false;
    };

export class SourceServerInstallRequiredError extends Error {
  public readonly code = SOURCE_SERVER_INSTALL_REQUIRED_ERROR_CODE;
  public readonly retryable = false;
  public constructor(public readonly profileId: string) {
    super("Source Server installation requires explicit user confirmation");
    this.name = "SourceServerInstallRequiredError";
  }
}

export class SourceServerUpgradeRequiredError extends Error {
  public readonly code = SOURCE_SERVER_UPGRADE_REQUIRED_ERROR_CODE;
  public readonly retryable = false;
  public constructor(
    public readonly profileId: string,
    public readonly upgradeTarget: "controller" | "server",
    public readonly currentVersion: string,
    public readonly minimumVersion: string,
    public readonly reason: "compatibility" | "development-archive" = "compatibility",
  ) {
    super(
      reason === "development-archive"
        ? `Source Server ${currentVersion} release archive differs from the current development build and must be updated`
        : upgradeTarget === "server"
          ? `Source Server ${currentVersion} must be upgraded to at least ${minimumVersion}`
          : `PixCode Desktop ${currentVersion} must be upgraded to at least ${minimumVersion}`,
    );
    this.name = "SourceServerUpgradeRequiredError";
  }
}

export class SourceServerIdentityChangePendingError extends Error {
  public readonly code = SOURCE_SERVER_IDENTITY_CHANGE_PENDING_ERROR_CODE;
  public readonly retryable = false;
  public constructor(
    public readonly profileId: string,
    public readonly pendingSourceServerId: string,
  ) {
    super("Source Server identity changed after reinstall and requires confirmation");
    this.name = "SourceServerIdentityChangePendingError";
  }
}

class SourceServerExplicitDisconnectError extends Error {
  public readonly code = "remote-connection-canceled";
  public constructor(public readonly sourceServerId: string) {
    super(`Source Server explicitly disconnected: ${sourceServerId}`);
    this.name = "SourceServerExplicitDisconnectError";
  }
}

class SourceServerProfileRemovedError extends Error {
  public constructor(public readonly profileId: string) {
    super(`Connection Profile removed: ${profileId}`);
    this.name = "SourceServerProfileRemovedError";
  }
}

/**
 * The same device has been stopped, restarted or updated, or the same Profile has been updated (R3 §8.4.5 Mutual Exclusion Matrix); not a public error code,
 * The UI is displayed according to the management error copy. `subject` is only used for logs, such as `Source Server <id>`, `Profile <id>`.
 */
class SourceServerLifecycleOperationInProgressError extends Error {
  public readonly code = "source-server-operation-in-progress";
  public readonly retryable = true;
  public constructor(subject: string) {
    super(`Another lifecycle operation is in progress for ${subject}`);
    this.name = "SourceServerLifecycleOperationInProgressError";
  }
}

/** The update of the same device is in progress, and the public connection entrance is rejected (R3 §6.3 "Connection during update"). */
class SourceServerUpdateInProgressError extends Error {
  public readonly code = SOURCE_SERVER_UPDATE_IN_PROGRESS_ERROR_CODE;
  public readonly retryable = true;
  public constructor(public readonly profileId: string) {
    super("Source Server update is in progress; connect after the update finishes");
    this.name = "SourceServerUpdateInProgressError";
  }
}

/** The user canceled the update during the native phase (R3 §6.3); cancellation is not a failure and is logged as info in the device operation log. */
class SourceServerUpdateCanceledError extends Error {
  public readonly code = "remote-connection-canceled";
  public readonly retryable = true;
  public constructor(public readonly profileId: string) {
    super("Source Server update canceled");
    this.name = "SourceServerUpdateCanceledError";
  }
}

class SourceServerHandshakeClosedError extends Error {
  public readonly retryable = true;
  public constructor(reason: string) {
    super(`Source Server connection closed during handshake: ${reason}`);
    this.name = "SourceServerHandshakeClosedError";
  }
}

export interface SourceServerConnectionManagerOptions {
  /** Membership belongs to the persistence port; the connection manager is only responsible for the timing of admission and handshake submission. */
  admitConnection?: (input: {
    profile: ConnectionProfile;
    intent: "add" | "retain";
    confirmIdentityChange: boolean;
  }) => Promise<(sourceServerId: string) => Promise<void>>;
  directory: {
    recordLastOnline?(sourceServerId: string, timestamp: number): Promise<void>;
    markSourceUninstalled?(profileId: string): Promise<void>;
    recordHandshake(
      profileId: string,
      handshake: Parameters<SourceServerDirectory["recordHandshake"]>[1],
      options?: Parameters<SourceServerDirectory["recordHandshake"]>[2],
    ): Promise<{
      identityChanged: boolean;
      effectiveProfile?: ConnectionProfile;
    }>;
  };
  createAdapter?: (kind: "ssh" | "wsl" | "docker") => SourceServerTransportAdapter;
  connectServer?: (options: ServerRemoteDuplexConnectionOptions) => Promise<ServerRemoteConnection>;
  now?: () => number;
  logWarn?: (message: string, error: Error) => void;
  onProjectChange?: (sourceServerId: string) => void;
  compatibilityManifest?: CompatibilityManifest;
  sourceServerArtifactPolicy?: SourceServerArtifactPolicy;
  resolveRelease?: (
    probe: Awaited<ReturnType<SourceServerTransportAdapter["probe"]>>,
    target: Exclude<RemoteTarget, { kind: "server" }>,
    options?: { metadataOnly?: boolean } & Pick<TransportContext, "signal" | "onLog">,
  ) => Promise<ServerReleaseAsset>;
}

export interface ConnectSourceServerOptions {
  membershipIntent?: "add" | "retain";
  profile: ConnectionProfile;
  target: RemoteTarget;
  release?: ServerReleaseAsset;
  allowInstall?: boolean;
  confirmIdentityChange?: boolean;
  resolveRelease?: SourceServerConnectionManagerOptions["resolveRelease"];
  context?: TransportContext;
  onDiagnosticPhase?: (phase: string) => void;
  /** Only the flight that actually performs the probe/handshake is called at the upgrade waiting point, the join request must not submit another set of credentials. */
  onAuthenticatedUpgradeRequired?: () => Promise<void>;
}

export interface StartupReconnectResult {
  profileId: string;
  status: "online" | "failed";
  error?: string;
}

interface OnlineConnection extends ManagedSourceServerConnection {
  connection: ServerRemoteConnection;
  profileIds: Set<string>;
  projectSubscription?: { dispose(): void };
}

interface ReconnectInput {
  profile: ConnectionProfile;
  target: Exclude<RemoteTarget, { kind: "server" }>;
  context: TransportContext;
}

interface ConnectFlight {
  promise: Promise<ManagedSourceServerConnection>;
  sourceServerId?: string;
  controller: AbortController;
}

/**
 * Life cycle operation flight: During the period of update and restart, the closure of the online connection with the Source is regarded as an expected disconnection, and only connection failure,
 * Retries are not scheduled; explicitly disconnecting, removing Profile, and dispose will abort it. The same Source only allows multiple update flights to coexist.
 * (Initiated by sibling Profile, at most one for the same Profile); stop, restart and any operation are mutually exclusive (R3 §8.4.5).
 */
interface LifecycleOperationFlight {
  kind: LifecycleOperationKind;
  profileId: string;
  sourceServerId?: string;
  controller: AbortController;
  /**
   * Cancellation of the update local phase (R3 §6.3); enter the remote phase with a null value, and cancelUpdate will no longer take effect after that.
   * The snapshot's `updateCancelable` is only deduced from it (see setState).
   */
  localStageCancel?: AbortController;
}

/** Connection and credentials used for device-level operations (stop, restart, read running tasks) to execute remote commands. */
type SourceOperationRoute = Pick<ReconnectInput, "profile" | "target">;

const ONLINE_RETRY_DELAYS_MS = [2_000, 4_000, 8_000] as const;
const OFFLINE_PROBE_INTERVAL_MS = 2 * 60_000;

/**
 * Failures in lifecycle operations (update, stop, restart) are written to the error field of the connection status. errorCode and retryable are taken from the same normalization
 * Result (sole source): When the error code comes from an inner cause, the retryable can no longer read the outer wrapper. Uniform when the remote end does not declare retryable
 * Process as retryable (confirmed on 2026-10-21, including stop failure).
 */
function describeLifecycleOperationFailure(
  error: unknown,
): Pick<SourceServerConnectionStateSnapshot, "error" | "errorCode" | "retryable"> {
  const normalized = normalizeRemoteConnectionError(error);
  return {
    error: normalized.message,
    ...(isPublicPixCodeErrorCode(normalized.code) ? { errorCode: normalized.code } : {}),
    retryable: normalized.retryable ?? true,
  };
}

/** The status projection of the expected disconnection operation on the failed connection: restart only displays "Connecting" and cannot display updating (RDLC-01). */
function expectedDisconnectProjection(
  kind: ExpectedDisconnectOperationKind,
): "updating" | "bootstrapping" {
  return kind === "restart" ? "bootstrapping" : "updating";
}

function readErrorRetryable(error: unknown): boolean | undefined {
  if (!error || typeof error !== "object" || !("retryable" in error)) {
    return undefined;
  }
  return typeof error.retryable === "boolean" ? error.retryable : undefined;
}

function isAutomaticRecoveryUserActionCode(code: unknown): boolean {
  return (
    code === SOURCE_SERVER_INSTALL_REQUIRED_ERROR_CODE ||
    code === SOURCE_SERVER_UPGRADE_REQUIRED_ERROR_CODE ||
    code === SOURCE_SERVER_IDENTITY_CHANGE_PENDING_ERROR_CODE
  );
}

function buildCompatibilityState(
  controller: CompatibilityManifest,
  server: CompatibilityManifest,
): Pick<
  SourceServerConnectionStateSnapshot,
  "updateAvailability" | "currentVersion" | "availableVersion" | "minimumVersion" | "upgradeTarget"
> {
  const result = evaluateSourceServerCompatibility(controller, server);
  if (!result.compatible && result.upgradeTarget) {
    return {
      updateAvailability: "required",
      currentVersion: result.olderVersion,
      availableVersion: result.newerVersion,
      minimumVersion: result.requiredMinimumVersion,
      upgradeTarget: result.upgradeTarget,
    };
  }
  if (result.updateAvailable) {
    return {
      updateAvailability: "available",
      currentVersion: result.olderVersion,
      availableVersion: result.newerVersion,
      minimumVersion: result.requiredMinimumVersion,
      upgradeTarget: result.newerEndpoint === "controller" ? "server" : "controller",
    };
  }
  return {
    updateAvailability: "none",
    currentVersion: server.productVersion,
    availableVersion: server.productVersion,
    minimumVersion: result.requiredMinimumVersion,
  };
}

function preserveCompatibilityState(
  snapshot: SourceServerConnectionStateSnapshot,
): Pick<
  SourceServerConnectionStateSnapshot,
  | "updateAvailability"
  | "currentVersion"
  | "availableVersion"
  | "minimumVersion"
  | "upgradeTarget"
  | "downgradedFrom"
> {
  return {
    ...(snapshot.updateAvailability ? { updateAvailability: snapshot.updateAvailability } : {}),
    ...(snapshot.currentVersion ? { currentVersion: snapshot.currentVersion } : {}),
    ...(snapshot.availableVersion ? { availableVersion: snapshot.availableVersion } : {}),
    ...(snapshot.minimumVersion ? { minimumVersion: snapshot.minimumVersion } : {}),
    ...(snapshot.upgradeTarget ? { upgradeTarget: snapshot.upgradeTarget } : {}),
    ...(snapshot.downgradedFrom ? { downgradedFrom: snapshot.downgradedFrom } : {}),
  };
}

function createConcurrencyGate(limit: number): {
  acquire(): Promise<() => void>;
} {
  let active = 0;
  const waiting: Array<() => void> = [];
  return {
    acquire: async () =>
      await new Promise<() => void>((resolve) => {
        const grant = () => {
          active += 1;
          let released = false;
          resolve(() => {
            if (released) return;
            released = true;
            active -= 1;
            waiting.shift()?.();
          });
        };
        if (active < limit) grant();
        else waiting.push(grant);
      }),
  };
}

export class SourceServerConnectionManager {
  private readonly adapters = new Map<string, SourceServerTransportAdapter>();
  private readonly states = new Map<string, SourceServerConnectionStateSnapshot>();
  private readonly compatibilityByProfileId = new Map<
    string,
    ReturnType<typeof preserveCompatibilityState>
  >();
  private readonly onlineBySourceServerId = new Map<string, OnlineConnection>();
  private readonly connectFlights = new Map<string, ConnectFlight>();
  private readonly stateEmitter = new Emitter<SourceServerConnectionStateSnapshot>();
  private readonly reconnectEmitter = new Emitter<ManagedSourceServerConnection>();
  private readonly connectionInvalidatedEmitter =
    new Emitter<SourceServerConnectionInvalidatedEvent>();
  private readonly reconnectInputs = new Map<string, ReconnectInput>();
  private readonly profileIdsBySourceServerId = new Map<string, Set<string>>();
  private readonly retryTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly offlineProbeTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly lifecycleOperationFlights = new Set<LifecycleOperationFlight>();
  public readonly onDidChangeState: Event<SourceServerConnectionStateSnapshot> =
    this.stateEmitter.event;
  public readonly onDidReconnect: Event<ManagedSourceServerConnection> =
    this.reconnectEmitter.event;
  public readonly onDidInvalidateConnection: Event<SourceServerConnectionInvalidatedEvent> =
    this.connectionInvalidatedEmitter.event;
  private readonly createAdapter: NonNullable<
    SourceServerConnectionManagerOptions["createAdapter"]
  >;
  private readonly connectServer: NonNullable<
    SourceServerConnectionManagerOptions["connectServer"]
  >;
  private readonly now: () => number;
  private readonly compatibilityManifest: CompatibilityManifest;

  private readonly operationLogs = new SourceServerOperationLogs(() => this.now());
  public readonly onDidAppendOperationLog = this.operationLogs.onDidAppend;
  public getRecentOperationLogs(profile: Pick<ConnectionProfile, "profileId" | "sourceServerId">) {
    return this.operationLogs.read(profile);
  }

  public constructor(private readonly options: SourceServerConnectionManagerOptions) {
    this.createAdapter =
      options.createAdapter ?? ((kind) => createSourceServerTransportAdapter(kind));
    this.connectServer = options.connectServer ?? connectServerRemoteOverDuplex;
    this.now = options.now ?? Date.now;
    this.compatibilityManifest = options.compatibilityManifest ?? PIXCODE_COMPATIBILITY_MANIFEST;
  }

  public async connect(
    options: ConnectSourceServerOptions,
  ): Promise<ManagedSourceServerConnection> {
    // Bug reason (ZCT-2116085848489570304): During the update upload, the same wizard connected to the same device again.
    // Connect the probe to the old version as usual, change updating to needs-upgrade, and replace the device operation log; the update is still in the background
    // to proceed, but the user only sees "Must upgrade". The updated internal reconnection goes through connectForSource and does not go through here; other entrances are here
    // Rejected before writing status, writing logs, and establishing transport, the original connection intention is continued by the party that initiated the update.
    const { profile } = options;
    for (const flight of this.lifecycleOperationFlights) {
      if (
        flight.kind === "update" &&
        (flight.profileId === profile.profileId ||
          (profile.sourceServerId !== undefined &&
            flight.sourceServerId === profile.sourceServerId))
      ) {
        throw new SourceServerUpdateInProgressError(profile.profileId);
      }
    }
    try {
      return await this.connectForSource(
        { ...options, membershipIntent: options.membershipIntent ?? "add" },
        options.profile.sourceServerId,
      );
    } finally {
      // When the connection fails, is rejected, or an existing connection is reused, the target does not become a recovery intention and no idle session can be left.
      this.releaseTargetTransport(options.target);
    }
  }

  private reusedConnection(
    connection: ManagedSourceServerConnection,
  ): ManagedSourceServerConnection {
    const target = this.reconnectInputs.get(connection.sourceServerId)?.target;
    return {
      sourceServerId: connection.sourceServerId,
      profileId: connection.profileId,
      serverInfo: connection.serverInfo,
      services: connection.services,
      ...(target ? { reusedConnectionTarget: stripRemoteTargetSecrets(target) } : {}),
    };
  }

  private async connectForSource(
    options: ConnectSourceServerOptions,
    sourceServerId: string | undefined,
    recordOperation = true,
  ): Promise<ManagedSourceServerConnection> {
    const existingFlight = this.connectFlights.get(options.profile.profileId);
    if (existingFlight) return this.reusedConnection(await existingFlight.promise);
    const controller = new AbortController();
    const flightOptions = sourceServerId
      ? {
          ...options,
          context: {
            ...options.context,
            signal: options.context?.signal
              ? AbortSignal.any([options.context.signal, controller.signal])
              : controller.signal,
          },
        }
      : options;
    let flight!: ConnectFlight;
    const connect = (context: TransportContext) =>
      this.connectOnce({ ...flightOptions, context }, controller.signal);
    const promise = (
      recordOperation
        ? this.operationLogs.run(
            "connect",
            options.profile,
            options.target,
            flightOptions.context,
            connect,
          )
        : connect(flightOptions.context ?? {})
    ).finally(() => {
      if (this.connectFlights.get(options.profile.profileId) === flight) {
        this.connectFlights.delete(options.profile.profileId);
      }
    });
    flight = {
      promise,
      ...(sourceServerId ? { sourceServerId } : {}),
      controller,
    };
    this.connectFlights.set(options.profile.profileId, flight);
    return await promise;
  }

  public getStateByProfile(profileId: string): SourceServerConnectionStateSnapshot {
    return (
      this.states.get(profileId) ?? {
        profileId,
        state: "absent",
        updatedAt: this.now(),
      }
    );
  }

  public listStates(): SourceServerConnectionStateSnapshot[] {
    return [...this.states.values()];
  }

  public async reconnectOnStartup(
    candidates: Array<{
      profile: ConnectionProfile;
      target: Exclude<RemoteTarget, { kind: "server" }>;
    }>,
    options: { maxConcurrency?: number; timeoutMs?: number } = {},
  ): Promise<StartupReconnectResult[]> {
    if (candidates.length === 0) return [];
    const timeoutMs = options.timeoutMs ?? 10_000;
    const globalGate = createConcurrencyGate(Math.max(1, options.maxConcurrency ?? 3));
    // Cause of the bug: Multiple Docker Sources share the local Docker daemon, disk and CPU. Three cold start probes
    // When verifying a large release at the same time, a single manual connection only takes about 4.6 seconds, but three concurrent connections will take 10 seconds together.
    // upper limit. Docker cold starts are serialized within the transport, and SSH can still occupy the remaining global slots.
    const dockerGate = createConcurrencyGate(1);
    const reconnectCandidate = async (
      candidate: (typeof candidates)[number],
    ): Promise<StartupReconnectResult> => {
      const releaseTransport =
        candidate.target.kind === "docker" ? await dockerGate.acquire() : undefined;
      const releaseGlobal = await globalGate.acquire();
      const abortController = new AbortController();
      const startedAt = Date.now();
      let diagnosticPhase = "queued";
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          this.connect({
            profile: candidate.profile,
            target: candidate.target,
            membershipIntent: "retain",
            context: { signal: abortController.signal },
            onDiagnosticPhase: (phase) => {
              diagnosticPhase = phase;
            },
          }),
          new Promise<never>((_resolve, reject) => {
            timer = setTimeout(() => {
              reject(new Error(`Source Server startup reconnect timed out after ${timeoutMs}ms`));
              abortController.abort();
            }, timeoutMs);
          }),
        ]);
        return { profileId: candidate.profile.profileId, status: "online" };
      } catch (error) {
        if (error instanceof Error && error.message.includes("startup reconnect timed out")) {
          this.options.logWarn?.(
            `Source Server startup reconnect timeout diagnostic profile=${
              candidate.profile.profileId
            } transport=${candidate.target.kind} phase=${diagnosticPhase} elapsedMs=${Date.now() - startedAt}`,
            error,
          );
        }
        return {
          profileId: candidate.profile.profileId,
          status: "failed",
          error: error instanceof Error ? error.message : String(error),
        };
      } finally {
        if (timer) clearTimeout(timer);
        releaseGlobal();
        releaseTransport?.();
      }
    };
    // The most recently online Source corresponds to the workspace that the user is most likely still using. The first candidate exclusive launch window,
    // Avoid probing/handshaking with other sources at the same time and using up the 10 second budget during the application cold start peak; after completion, the remaining
    // Source then presses global 3 concurrency to continue without changing the single Source timeout and try-only-once contract.
    const [firstCandidate, ...remainingCandidates] = candidates;
    const firstResult = await reconnectCandidate(firstCandidate!);
    return [firstResult, ...(await Promise.all(remainingCandidates.map(reconnectCandidate)))];
  }

  public getOnlineConnection(sourceServerId: string): ManagedSourceServerConnection | undefined {
    return this.onlineBySourceServerId.get(sourceServerId);
  }

  public getFileTransfer(sourceServerId: string): SourceServerFileTransfer {
    const online = this.onlineBySourceServerId.get(sourceServerId);
    const input = this.reconnectInputs.get(sourceServerId);
    if (!online || !input) throw new Error("Source Server file transfer is unavailable");
    const backend = this.getAdapter(input.profile.transport).createFileTransfer(input.target);
    const assertCurrent = () => {
      // The temporary cache belongs to the current attachment generation; old capabilities cannot silently use a new line or reestablish the connection after reconnection.
      if (this.onlineBySourceServerId.get(sourceServerId) !== online) {
        throw new Error("Source Server file transfer generation is unavailable");
      }
    };
    return {
      exec: async (command) => {
        assertCurrent();
        return backend.exec(command);
      },
      upload: async (localPath, remotePath, options) => {
        assertCurrent();
        await backend.upload(localPath, remotePath, options);
        assertCurrent();
      },
    };
  }

  public async updateServer(options: {
    profile: ConnectionProfile;
    target: Exclude<RemoteTarget, { kind: "server" }>;
    force?: boolean;
    allowDowngrade?: boolean;
    context?: TransportContext;
    release?: ServerReleaseAsset;
    resolveRelease?: SourceServerConnectionManagerOptions["resolveRelease"];
  }): Promise<ManagedSourceServerConnection> {
    const { profile } = options;
    // Must be rejected before writing the operation log: the log owner only retains the most recent operation by device, and rejected updates cannot overwrite stopped logs.
    if (profile.sourceServerId) {
      this.assertLifecycleOperationCanStart(profile.sourceServerId, "update");
    }
    // Bug reason (CR-01): The same Profile allowed two updates to coexist. The later update records the updating written in the previous one as the pre-update state.
    // It is written back when the closure is canceled or failed. After all updates are completed, the device will still display "Updating"; after cancellation, the late closure of the old update will also overwrite the status of the new update.
    // Only one update is allowed for the same profile: the flight is removed after closing, and the new update must read the stable pre-update state.
    for (const flight of this.lifecycleOperationFlights) {
      if (flight.kind === "update" && flight.profileId === profile.profileId) {
        throw new SourceServerLifecycleOperationInProgressError(`Profile ${profile.profileId}`);
      }
    }
    // Bug Cause: Updates are not in connectFlights and late results installed after disconnecting can still re-issue the connection.
    // According to the operation identity registration, the Profile that has not yet been handshaked can also be canceled; when canceling, remove the owner first, and the old update will no longer suppress the recovery of the new connection.
    const flight = this.registerLifecycleOperation(
      "update",
      profile.profileId,
      profile.sourceServerId,
    );
    flight.localStageCancel = new AbortController();
    const signal = AbortSignal.any([
      ...(options.context?.signal ? [options.context.signal] : []),
      flight.controller.signal,
      flight.localStageCancel.signal,
    ]);
    try {
      return await this.operationLogs.run(
        "update",
        profile,
        options.target,
        { ...options.context, signal },
        (context) => this.updateServerOnce({ ...options, context }, flight),
      );
    } finally {
      this.lifecycleOperationFlights.delete(flight);
      this.releaseTargetTransport(options.target);
    }
  }

  /**
   * Cancel updates (R3 §6.3) that are in the local stage (probe, release analysis and local download) of this line and return whether the update has been canceled.
   * It is a no-op and returns false when there is no update in the remote phase. Cancel is not disconnect: recovery intent is not deleted, by updateServerOnce
   * Close according to the failed path and do not write the error field.
   */
  public cancelUpdate(profileId: string): boolean {
    let canceled = false;
    for (const flight of this.lifecycleOperationFlights) {
      if (flight.kind !== "update" || flight.profileId !== profileId || !flight.localStageCancel)
        continue;
      flight.localStageCancel.abort(new SourceServerUpdateCanceledError(profileId));
      canceled = true;
    }
    return canceled;
  }

  private async updateServerOnce(
    options: Parameters<SourceServerConnectionManager["updateServer"]>[0] & {
      context: TransportContext;
    },
    flight: LifecycleOperationFlight,
  ): Promise<ManagedSourceServerConnection> {
    const { context } = options;
    const { controller } = flight;
    const localStageSignal = flight.localStageCancel?.signal;
    const sourceServerId = options.profile.sourceServerId;
    const previousState = this.getStateByProfile(options.profile.profileId);
    const previousCompatibility = preserveCompatibilityState(previousState);
    if (sourceServerId) {
      this.clearRecoveryTimers(sourceServerId);
    }
    this.setState(options.profile.profileId, {
      state: "updating",
      ...(sourceServerId ? { sourceServerId } : {}),
      ...previousCompatibility,
    });
    let runningTasks: SourceServerRunningTask[] | undefined;
    try {
      context.signal?.throwIfAborted();
      const adapter = this.getAdapter(options.profile.transport);
      // Bug reason: The handshake branch has been changed to the remote `pixcode update`, but the normal installation chain does not configure the remote release
      // manifest URL, production updates will inevitably fail. All Profiles are parsed by the Desktop from the same archive and applied by the Adapter.
      const probe = await adapter.probe(options.target, context);
      context.signal?.throwIfAborted();
      const releaseResolver = options.resolveRelease ?? this.options.resolveRelease;
      // Bug reason (ZCT-2117527614209818624): The resolver downloads about 90MB archive on this machine. In the past, it did not receive the cancellation signal and did not write
      // progress, the update is stuck at "Checking the remote device" for a few minutes and cannot be canceled. The download now aborts immediately as the update is canceled and the progress is written.
      const release =
        options.release ??
        (releaseResolver
          ? await releaseResolver(probe, options.target, {
              signal: context.signal,
              onLog: context.onLog,
            })
          : null);
      context.signal?.throwIfAborted();
      if (!release) throw new Error("Source Server update release is unavailable");
      // The remote phase starts with installOrUpdate, after which cancellation will leave a half-written remote; the cancelable mark is removed synchronously (R3 §6.3).
      flight.localStageCancel = undefined;
      this.setState(options.profile.profileId, {
        state: "updating",
        ...(sourceServerId ? { sourceServerId } : {}),
        ...previousCompatibility,
      });
      await adapter.installOrUpdate(options.target, release, context, {
        force: options.force === true,
        ...(options.allowDowngrade ? { allowDowngrade: true } : {}),
      });
      context.signal?.throwIfAborted();
      const online = sourceServerId ? this.onlineBySourceServerId.get(sourceServerId) : undefined;
      if (sourceServerId && online) {
        this.invalidateOnlineConnectionForLifecycleOperation(sourceServerId, online, "update");
      }
      // Synchronous subscribers of invalid events may also commit to disconnection and cannot enter bootstrapping after this final state.
      context.signal?.throwIfAborted();
      // The reconnection event is unified by the publishing point of connectOnce, and will not be published repeatedly here.
      return await this.connectForSource(
        {
          profile: options.profile,
          target: options.target,
          context,
        },
        sourceServerId,
        false,
      );
    } catch (error) {
      // Final state is published by disconnect/delete/release operations; neither success nor failure of old updates can write back the captured old state.
      controller.signal.throwIfAborted();
      if (localStageSignal?.aborted) {
        // The local phase was canceled: there were no writes to the remote end. Press the failure closure to restore the state before the update, but do not write the error field (R3 §6.3).
        const canceled: unknown = localStageSignal.reason;
        this.settleFailedLifecycleOperation({
          kind: "update",
          profileId: options.profile.profileId,
          sourceServerId,
          previousState,
          error: canceled,
          canceled: true,
        });
        throw canceled;
      }
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "source-server-update-running-tasks"
      ) {
        // The unavailable manifest cannot bypass the run task guard with force=false, just keep it unknown.
        runningTasks = await this.readRunningTasks(
          options.profile.transport,
          options.target,
          context,
        );
      }
      // running-tasks Reads also yield execution rights, and disconnects may occur during error closure.
      controller.signal.throwIfAborted();
      this.settleFailedLifecycleOperation({
        kind: "update",
        profileId: options.profile.profileId,
        sourceServerId,
        previousState,
        runningTasks,
        error,
      });
      throw error;
    }
  }

  /**
   * Execute read-only `running-tasks --json` via transport. The list uses control commands and does not extend the persistent status format;
   * If the remote output is null (Core has not reported it yet), the command fails, or the output does not match the schema, undefined is returned, that is, "the manifest is not available".
   */
  private async readRunningTasks(
    transport: ConnectionProfile["transport"],
    target: Exclude<RemoteTarget, { kind: "server" }>,
    context: TransportContext,
  ): Promise<SourceServerRunningTask[] | undefined> {
    try {
      const result = await this.getAdapter(transport).exec(
        target,
        ["running-tasks", "--json"],
        context,
      );
      if (result.exitCode !== 0) return undefined;
      const parsed = sourceServerRunningTasksSchema.safeParse(JSON.parse(result.stdout.trim()));
      return parsed.success ? parsed.data : undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * Read running tasks by device before stop/restart confirmation (RDLC-01, R3 §8.4.5). Routing and credential rules are the same as stop and restart:
   * When there is a recovery intention, the credentials in its connection and memory are used; otherwise, the caller resolves the offline route that can silently obtain the credentials.
   * (Throw `credentials-required` when it cannot be obtained). Read-only: does not register life cycle operations, does not change the connection status, and does not write to the device
   * Operation log (the log only retains the most recent operation by device, and reading cannot overwrite it).
   */
  public async getSourceRunningTasks(input: {
    sourceServerId: string;
    resolveOfflineRoute: () => Promise<SourceOperationRoute>;
  }): Promise<SourceServerRunningTasksResult> {
    const route = await this.resolveSourceOperationRoute(input);
    try {
      const tasks = await this.readRunningTasks(route.profile.transport, route.target, {});
      return tasks ? { available: true, tasks } : { available: false };
    } finally {
      this.releaseTargetTransport(route.target);
    }
  }

  /**
   * Unique route resolution for device-level operations (stop, restart, read running tasks): Source has recovery intent (online, retrying, or offline probing)
   * The credentials in its connection and memory will be used; otherwise, the caller will resolve the offline route to silently obtain the credentials based on the default connection and the most recent connection.
   * Reading the credentials will give up execution rights, during which a manual connection may have issued a recovery intention: the connection of the recovery intention is given priority, and the Profile of the operation is guaranteed
   * It is the connection that will be restored later. Mutex review after yielding execution rights is the caller's responsibility.
   */
  private async resolveSourceOperationRoute(input: {
    sourceServerId: string;
    resolveOfflineRoute: () => Promise<SourceOperationRoute>;
  }): Promise<SourceOperationRoute> {
    const current = this.reconnectInputs.get(input.sourceServerId);
    if (current) return current;
    const offlineRoute = await input.resolveOfflineRoute();
    return this.reconnectInputs.get(input.sourceServerId) ?? offlineRoute;
  }

  /**
   * Unified handling of update and restart failures (R3 §8.4.5). When the physical connection is no longer there: there is recovery intention and the non-final state automatically recovers from the first gear;
   * When there is no intention to restore, the update remains offline with errors, and restarting shows that the connection failed (`failed`). Restore the pre-operation state while the connection is still there.
   */
  private settleFailedLifecycleOperation(input: {
    kind: ExpectedDisconnectOperationKind;
    profileId: string;
    sourceServerId?: string;
    previousState: SourceServerConnectionStateSnapshot;
    runningTasks?: SourceServerRunningTask[];
    error: unknown;
    /** User cancels update: It is not a failure fact, no error field is written, and devices that still need to be upgraded continue to display "Update Required". */
    canceled?: boolean;
  }): void {
    const { profileId, sourceServerId, previousState, runningTasks, error } = input;
    const failure = {
      ...preserveCompatibilityState(previousState),
      ...(runningTasks ? { runningTasks } : {}),
      ...(input.canceled ? {} : describeLifecycleOperationFailure(error)),
    };
    if (sourceServerId && !this.onlineBySourceServerId.has(sourceServerId)) {
      // The captured online snapshot cannot be restored when the transport is disconnected during operation, otherwise a false online state without connection and timer will occur.
      if (this.reconnectInputs.has(sourceServerId)) {
        if (!this.stopAutomaticRecoveryForTerminalFailure(sourceServerId, error)) {
          this.scheduleOnlineRetry(sourceServerId, 0);
        }
      } else {
        this.setState(profileId, {
          // Restarting from an unconnected state is "making the device available again". Failure must indicate a connection failure rather than a neutral unconnected state.
          state: input.kind === "restart" ? "failed" : "offline",
          sourceServerId,
          ...failure,
        });
      }
      return;
    }
    this.setState(profileId, {
      // The failure is not a new compatibility fact; the pre-operation state is restored while the real connection is still there. Cancellation did not fail and was restored as is.
      state: previousState.state === "absent" && !input.canceled ? "failed" : previousState.state,
      ...(sourceServerId ? { sourceServerId } : {}),
      ...failure,
    });
  }

  /**
   * Restart the remote service on the device (RDLC-01, R3 §8.4.5). Register the `restart` life cycle operation flight and clear the recovery timer,
   * The device displays "Connecting"; after the transport executes `restart --json`, the closure of the online connection caused by the exit of the old remote process is regarded as an expected disconnection.
   * After the remote end confirms that the new daemon is ready, it goes through the existing connection process and issues reconnect, and the Registry replaces the opened workspace.
   *
   * Routing is the same as stopping: when Source has the intention to resume, its connection and credentials in memory will be used; otherwise, the caller will use the default connection and the most recent connection.
   * Resolve connections that silently obtain credentials.
   */
  public async restartSource(input: {
    sourceServerId: string;
    resolveOfflineRoute: () => Promise<SourceOperationRoute>;
  }): Promise<ManagedSourceServerConnection> {
    const { sourceServerId } = input;
    // Must be rejected before writing the operation log: a rejected restart cannot overwrite the log of the operation in progress.
    this.assertLifecycleOperationCanStart(sourceServerId, "restart");
    const { profile, target } = await this.resolveSourceOperationRoute(input);
    // Offline routing to read credentials will yield execution rights, and other lifecycle operations may have been registered during this period.
    this.assertLifecycleOperationCanStart(sourceServerId, "restart");
    const flight = this.registerLifecycleOperation("restart", profile.profileId, sourceServerId);
    const { controller } = flight;
    try {
      return await this.operationLogs.run(
        "restart",
        profile,
        target,
        { signal: controller.signal },
        async (context) => {
          const previousState = this.getStateByProfile(profile.profileId);
          this.clearRecoveryTimers(sourceServerId);
          // No new host status is added: During the restart, it is projected as "Connecting", updating is not displayed, and there is no automatic retry count.
          this.setState(profile.profileId, { state: "bootstrapping", sourceServerId });
          try {
            const status = readServerCommandResult(
              await this.getAdapter(profile.transport).exec(target, ["restart", "--json"], context),
              "Remote service failed to restart",
            );
            // The old remote end will treat restart as an ack that only changes the Core; only the new daemon is ready to start the connection.
            if (status.state !== "ready") {
              throw new Error("Remote service did not confirm that it restarted");
            }
            controller.signal.throwIfAborted();
            // Bug reason: After the old remote process exits, WS close may return later than the command; the connection process will register the process as still online.
            // The old connection is regarded as reusable and returned directly, and then the late close is retried according to the normal disconnection sequence. Actively invalidate before connecting.
            const online = this.onlineBySourceServerId.get(sourceServerId);
            if (online) {
              this.invalidateOnlineConnectionForLifecycleOperation(
                sourceServerId,
                online,
                "restart",
              );
            }
            // Synchronous subscribers of invalid events may also submit for disconnection and cannot enter the connection process after this final state.
            controller.signal.throwIfAborted();
            // Reconnect events are unified by connectOnce's publishing point fire.
            return await this.connectForSource({ profile, target, context }, sourceServerId, false);
          } catch (error) {
            // Disconnect, remove, or release has released the final state; an aborted restart cannot write back the state.
            controller.signal.throwIfAborted();
            this.settleFailedLifecycleOperation({
              kind: "restart",
              profileId: profile.profileId,
              sourceServerId,
              previousState,
              error,
            });
            throw error;
          }
        },
      );
    } finally {
      this.lifecycleOperationFlights.delete(flight);
      this.releaseTargetTransport(target);
    }
  }

  /**
   * Stop the remote service on the device (RDLC-01, R3 §8.4.5). First complete the explicit disconnection (clear the timer, terminate the connection in transit,
   * Delete the recovery intention, release the connection, and set offline), and then execute `stop --wait --json` through transport. Recovery intent deleted,
   * Connection closures caused by remote exits do not queue retries or offline probes; both successes and failures remain offline.
   *
   * Routing: Source retains its connection and in-memory credentials while it still has recovery intent (online, retrying, or offline probing);
   * Otherwise, the caller will resolve the connection that can obtain credentials silently according to the default connection and the latest connection.
   */
  public async stopSource(input: {
    sourceServerId: string;
    resolveOfflineRoute: () => Promise<SourceOperationRoute>;
  }): Promise<void> {
    const { sourceServerId } = input;
    // Must be rejected before writing the operation log: a rejected stop cannot overwrite the log of an ongoing operation.
    this.assertLifecycleOperationCanStart(sourceServerId, "stop");
    const route = await this.resolveSourceOperationRoute(input);
    // Offline routing to read credentials will give up execution rights, and other life cycle operations may have been registered during this period; it must be explicitly disconnected (will abort
    // All flights with the same Source), otherwise the disconnection will first abort the ongoing operation.
    this.assertLifecycleOperationCanStart(sourceServerId, "stop");
    // When the route is taken from the recovery intention, the route.target is disconnected and returned: the remote command inherits its session without re-authentication, and then releases it after the end.
    this.disconnectSource(sourceServerId);
    const profileId = route.profile.profileId;
    const flight = this.registerLifecycleOperation("stop", profileId, sourceServerId);
    const { controller } = flight;
    // Clear the reason why the last stop failed and left this connection on; the device remains unconnected throughout the stop process.
    this.setState(profileId, { state: "offline", sourceServerId });
    try {
      await this.operationLogs.run(
        "stop",
        route.profile,
        route.target,
        { signal: controller.signal },
        async (context) => {
          const status = readServerCommandResult(
            await this.getAdapter(route.profile.transport).exec(
              route.target,
              ["stop", "--wait", "--json"],
              context,
            ),
            "Remote service failed to stop",
          );
          // Older remotes that do not support --wait will only return ack; only the final stopped will report "stopped".
          if (status.state !== "stopped" && status.state !== "uninstalled") {
            throw new Error("Remote service did not confirm that it stopped");
          }
          return { sourceServerId, profileId };
        },
      );
      controller.signal.throwIfAborted();
    } catch (error) {
      // Disconnect, remove, or release has released the final state; an aborted stop cannot write back the state.
      controller.signal.throwIfAborted();
      // The device remains unconnected; the failure reason remains in the status of this connection for failure details to be displayed in categories.
      this.setState(profileId, {
        state: "offline",
        sourceServerId,
        ...describeLifecycleOperationFailure(error),
      });
      throw error;
    } finally {
      this.lifecycleOperationFlights.delete(flight);
      this.releaseTargetTransport(route.target);
    }
  }

  public disconnect(sourceServerId: string): void {
    const droppedTarget = this.disconnectSource(sourceServerId);
    if (droppedTarget) this.releaseTargetTransport(droppedTarget);
  }

  public removeProfile(profileId: string): void {
    this.operationLogs.removeProfile(profileId);
    // Make a note of the canceled expected disconnection operation and its type. At the end, directly judge the projection it leaves on the recovery owner based on the type.
    const canceledExpectedDisconnects = new Map<string, ExpectedDisconnectOperationKind>();
    for (const flight of this.lifecycleOperationFlights) {
      if (flight.profileId !== profileId) continue;
      if (flight.sourceServerId && flight.kind !== "stop") {
        canceledExpectedDisconnects.set(flight.sourceServerId, flight.kind);
      }
      this.lifecycleOperationFlights.delete(flight);
      flight.controller.abort(new SourceServerProfileRemovedError(profileId));
    }
    const connectingSourceServerId = this.connectFlights.get(profileId)?.sourceServerId;
    const sourceOwnedOnlyByConnectingProfile =
      connectingSourceServerId &&
      !this.reconnectInputs.has(connectingSourceServerId) &&
      !this.onlineBySourceServerId.has(connectingSourceServerId)
        ? connectingSourceServerId
        : undefined;
    const currentSourceServerId =
      [...this.reconnectInputs].find(([, input]) => input.profile.profileId === profileId)?.[0] ??
      [...this.onlineBySourceServerId].find(([, online]) => online.profileId === profileId)?.[0] ??
      sourceOwnedOnlyByConnectingProfile;
    if (currentSourceServerId) {
      // Bug reason: After deleting the current line in Directory, the old implementation only deletes the display status and restores owner, timer and
      // The resolved secret is still alive and the deleted line will continue to be used after disconnection. Deleting the current line is equivalent to explicitly
      // Disconnect the entire Source; other lines can only be manually selected by the user later and cannot be taken over silently here.
      const droppedTarget = this.disconnectSource(currentSourceServerId, profileId);
      if (droppedTarget) this.releaseTargetTransport(droppedTarget);
      return;
    }

    const flight = this.connectFlights.get(profileId);
    if (flight) {
      this.connectFlights.delete(profileId);
      flight.controller.abort(new SourceServerProfileRemovedError(profileId));
    }
    for (const online of this.onlineBySourceServerId.values()) {
      online.profileIds.delete(profileId);
    }
    this.states.delete(profileId);
    this.compatibilityByProfileId.delete(profileId);
    for (const [sourceServerId, profileIds] of this.profileIdsBySourceServerId) {
      if (!profileIds.delete(profileId)) continue;
      if (profileIds.size === 0) this.profileIdsBySourceServerId.delete(sourceServerId);
    }
    // Bug reason: The update or restart of a non-current line may have removed the old physical connection; after cancellation, the operation is skipped and the original owner
    // Will permanently stop at the projection of this operation (updating is updating, restarting is bootstrapping). The deletion operation retrieves the remaining
    // Restore intents without relying on late results from canceled operations. The projection is judged based on the type of canceled flight and is not deduced from the status.
    for (const [sourceServerId, kind] of canceledExpectedDisconnects) {
      const input = this.reconnectInputs.get(sourceServerId);
      if (
        input &&
        !this.onlineBySourceServerId.has(sourceServerId) &&
        this.getStateByProfile(input.profile.profileId).state ===
          expectedDisconnectProjection(kind) &&
        // When the owner has a connection in transit, the connection will be closed and cannot be retried.
        !this.connectFlights.has(input.profile.profileId) &&
        !this.expectedDisconnectOperation(sourceServerId)
      )
        this.scheduleOnlineRetry(sourceServerId, 0);
    }
  }

  /**
   * Explicitly disconnect the closure. Returns the deleted recovery intent target: its transport session was released by the caller (stopping must first use it to execute remote commands).
   */
  private disconnectSource(
    sourceServerId: string,
    removedProfileId?: string,
  ): Exclude<RemoteTarget, { kind: "server" }> | undefined {
    const online = this.onlineBySourceServerId.get(sourceServerId);
    const reconnectInput = this.reconnectInputs.get(sourceServerId);
    const profileIds = new Set(this.profileIdsBySourceServerId.get(sourceServerId) ?? []);
    for (const profileId of online?.profileIds ?? []) profileIds.add(profileId);
    if (reconnectInput) profileIds.add(reconnectInput.profile.profileId);
    for (const flight of this.lifecycleOperationFlights) {
      if (flight.sourceServerId !== sourceServerId) continue;
      this.lifecycleOperationFlights.delete(flight);
      flight.controller.abort(new SourceServerExplicitDisconnectError(sourceServerId));
      profileIds.add(flight.profileId);
    }

    // Reason for the bug: Accidental disconnection will first remove the online owner; if you explicitly disconnect and then use online to determine whether the life cycle exists,
    // It will only clear the timer and leave retrying permanently. All Profiles of the Source must be captured before deleting the recovery index.
    // Abort the still-executing Source flight and publish the offline final state regardless of whether there is currently a physical connection; otherwise
    // Late successes that have entered bootstrapping will also overwrite the offline intent that the user just submitted.
    this.clearRecoveryTimers(sourceServerId);
    for (const [profileId, flight] of this.connectFlights) {
      if (flight.sourceServerId !== sourceServerId) continue;
      if (this.connectFlights.get(profileId) === flight) {
        this.connectFlights.delete(profileId);
      }
      flight.controller.abort(
        profileId === removedProfileId
          ? new SourceServerProfileRemovedError(profileId)
          : new SourceServerExplicitDisconnectError(sourceServerId),
      );
      profileIds.add(profileId);
    }
    if (removedProfileId) profileIds.delete(removedProfileId);
    this.reconnectInputs.delete(sourceServerId);
    this.profileIdsBySourceServerId.delete(sourceServerId);
    if (online) this.onlineBySourceServerId.delete(sourceServerId);
    if (removedProfileId) {
      this.connectionInvalidatedEmitter.fire({
        sourceServerId,
        reason: "profile-removed",
        recoverable: false,
      });
    }
    online?.projectSubscription?.dispose();
    online?.connection.dispose();
    for (const profileId of profileIds) {
      this.setState(profileId, { state: "offline", sourceServerId });
    }
    if (removedProfileId) {
      this.states.delete(removedProfileId);
      this.compatibilityByProfileId.delete(removedProfileId);
    }
    return reconnectInput?.target;
  }

  public dispose(): void {
    const reason = Object.assign(new Error("Source Server manager disposed"), {
      code: "remote-connection-canceled",
    });
    for (const flight of this.lifecycleOperationFlights) flight.controller.abort(reason);
    this.lifecycleOperationFlights.clear();
    // The updated rehandshake may not yet have an online owner and cannot just traverse the online table to recycle connections in transit.
    for (const flight of this.connectFlights.values()) flight.controller.abort(reason);
    this.connectFlights.clear();
    for (const sourceServerId of this.retryTimers.keys()) this.clearRecoveryTimers(sourceServerId);
    for (const sourceServerId of this.offlineProbeTimers.keys())
      this.clearRecoveryTimers(sourceServerId);
    // Offline recovery also holds connection intent; clearing only online will cause the late catch of the aborted flight to be rescheduled and retried.
    for (const sourceServerId of new Set([
      ...this.reconnectInputs.keys(),
      ...this.onlineBySourceServerId.keys(),
    ])) {
      this.disconnect(sourceServerId);
    }
    for (const adapter of this.adapters.values()) adapter.dispose?.();
    this.adapters.clear();
    this.stateEmitter.dispose();
    this.reconnectEmitter.dispose();
    this.connectionInvalidatedEmitter.dispose();
    this.operationLogs.dispose();
  }

  private async connectOnce(
    options: ConnectSourceServerOptions,
    explicitDisconnectSignal?: AbortSignal,
  ): Promise<ManagedSourceServerConnection> {
    const { profile, target } = options;
    if (target.kind === "server" || profile.transport !== target.kind) {
      throw new Error(
        `Connection Profile ${profile.profileId} transport does not match target ${target.kind}`,
      );
    }
    const signal = options.context?.signal;
    let unpublishedConnection: ServerRemoteConnection | undefined;
    const throwIfAborted = () => {
      explicitDisconnectSignal?.throwIfAborted();
      signal?.throwIfAborted();
    };
    throwIfAborted();
    let commitMembership: ((sourceServerId: string) => Promise<void>) | undefined;
    if (this.options.admitConnection) {
      try {
        commitMembership = await this.options.admitConnection({
          profile,
          intent: options.membershipIntent ?? "retain",
          confirmIdentityChange: options.confirmIdentityChange === true,
        });
      } catch (error) {
        // Late admission errors no longer have the authority to rebuild failed presentation lines when the line has been removed.
        throwIfAborted();
        this.setState(profile.profileId, {
          state: "failed",
          error: error instanceof Error ? error.message : String(error),
          retryable: false,
        });
        throw error;
      }
    }
    throwIfAborted();
    if (profile.sourceServerId) {
      const existing = this.onlineBySourceServerId.get(profile.sourceServerId);
      if (existing) {
        await commitMembership?.(profile.sourceServerId);
        // Reuse is also submitted via asynchronous members; this wait may have been disconnected by the user and cannot return to the old socket.
        throwIfAborted();
        if (this.onlineBySourceServerId.get(profile.sourceServerId) !== existing)
          throw new Error("Source Server connection changed during admission");
        existing.profileIds.add(profile.profileId);
        this.rememberSourceProfiles(profile.sourceServerId, existing.profileIds);
        this.setState(profile.profileId, {
          state: "online",
          sourceServerId: profile.sourceServerId,
        });
        return this.reusedConnection(existing);
      }
    }
    this.setState(profile.profileId, { state: "bootstrapping" });
    const adapter = this.getAdapter(profile.transport);
    let targetTransportCancelled = false;
    const cancelTargetTransport = () => {
      if (targetTransportCancelled) return;
      targetTransportCancelled = true;
      adapter.cancel?.(target);
    };
    if (signal?.aborted || explicitDisconnectSignal?.aborted) {
      cancelTargetTransport();
      throwIfAborted();
    }
    signal?.addEventListener("abort", cancelTargetTransport, { once: true });
    explicitDisconnectSignal?.addEventListener("abort", cancelTargetTransport, { once: true });
    let ignoreConnectionClose = false;
    try {
      options.onDiagnosticPhase?.("probe");
      const shouldRefreshDevelopmentArtifact =
        this.options.sourceServerArtifactPolicy === "development-content-addressed" &&
        target.kind === "ssh";
      const probe = await adapter.probe(
        target,
        options.context ?? {},
        shouldRefreshDevelopmentArtifact ? { includeReleaseIdentity: true } : undefined,
      );
      throwIfAborted();
      if (probe.installed) {
        const installedVersion = probe.installedVersion?.trim() || "unknown";
        let compatibleInstalledVersion = false;
        try {
          compatibleInstalledVersion =
            compareCompatibilityVersions(
              installedVersion,
              this.compatibilityManifest.minCompatibleVersion,
            ) >= 0;
        } catch {
          // Bug reason:pre-R3 Or a damaged installation may return a null value./unknown. Continue with the new version ensureDaemon
          // It will only become a general failed at the ingress-token contract, and the user will also lose the upgrade entry.
          compatibleInstalledVersion = false;
        }
        if (!compatibleInstalledVersion) {
          this.setState(profile.profileId, {
            state: "needs-upgrade",
            updateAvailability: "required",
            currentVersion: installedVersion,
            availableVersion: this.compatibilityManifest.productVersion,
            minimumVersion: this.compatibilityManifest.minCompatibleVersion,
            upgradeTarget: "server",
            // When the remote end is explicitly switched back from an old version of Desktop, the wizard must wait for the user's confirmation before upgrading, and cannot automatically overwrite the other party's selection.
            ...(probe.downgradedFrom ? { downgradedFrom: probe.downgradedFrom } : {}),
            errorCode: SOURCE_SERVER_UPGRADE_REQUIRED_ERROR_CODE,
            retryable: false,
          });
          throw new SourceServerUpgradeRequiredError(
            profile.profileId,
            "server",
            installedVersion,
            this.compatibilityManifest.minCompatibleVersion,
          );
        }
        if (
          shouldRefreshDevelopmentArtifact &&
          installedVersion === this.compatibilityManifest.productVersion
        ) {
          const releaseResolver = options.resolveRelease ?? this.options.resolveRelease;
          if (!releaseResolver) {
            throw new Error("Development Source Server release is unavailable");
          }
          const release = await releaseResolver(probe, target);
          throwIfAborted();
          if (
            release.version === installedVersion &&
            release.sha256.toLowerCase() !== probe.installedArchiveSha256?.toLowerCase()
          ) {
            // Bug reason (R3A-B-06): If you refresh the development state with the same version, you can directly installOrUpdate here, bypassing it.
            // updateServer's updating status, operation log and force guard confirmation; guard when there are running tasks on the remote end
            // It can only appear as a normal connection failure. The UI has neither a "forced update" entry nor will it retry after the task is completed.
            // The only difference between the development state and the production state is the determination of "whether an update is required" (SHA vs version compatibility). After the determination, it must
            // Follow the same needs-upgrade → updateSource/updateServer link, and the connection process itself does not perform updates.
            this.setState(profile.profileId, {
              state: "needs-upgrade",
              updateAvailability: "required",
              currentVersion: installedVersion,
              availableVersion: release.version,
              minimumVersion: this.compatibilityManifest.minCompatibleVersion,
              upgradeTarget: "server",
              errorCode: SOURCE_SERVER_UPGRADE_REQUIRED_ERROR_CODE,
              retryable: false,
            });
            throw new SourceServerUpgradeRequiredError(
              profile.profileId,
              "server",
              installedVersion,
              this.compatibilityManifest.minCompatibleVersion,
              "development-archive",
            );
          }
        }
      }
      if (!probe.installed) {
        if (profile.sourceServerId) {
          await this.options.directory.markSourceUninstalled?.(profile.profileId);
          throwIfAborted();
        }
        const releaseResolver = options.resolveRelease ?? this.options.resolveRelease;
        // The first installation also downloads the archive locally: "Cancel connection" and explicit disconnection must immediately stop the download and write the download progress (R3 §6.3).
        const releaseSignals = [signal, explicitDisconnectSignal].filter(
          (item): item is AbortSignal => item !== undefined,
        );
        const release =
          options.release ??
          (options.allowInstall && releaseResolver
            ? await releaseResolver(probe, target, {
                signal: AbortSignal.any(releaseSignals),
                onLog: options.context?.onLog,
              })
            : undefined);
        throwIfAborted();
        if (!release) {
          // Previews are additional information; installation wait points remain when CDN/cache metadata is unavailable. Actual installation resolution continues to fail strictly.
          const previewRelease = releaseResolver
            ? await releaseResolver(probe, target, { metadataOnly: true }).catch(() => undefined)
            : undefined;
          throwIfAborted();
          this.setState(profile.profileId, {
            ...(previewRelease
              ? {
                  installPreview: {
                    version: previewRelease.version,
                    sizeBytes: previewRelease.sizeBytes,
                    ...(probe.installPath ? { installPath: probe.installPath } : {}),
                  },
                }
              : {}),
            state: "needs-install",
            ...(profile.sourceServerId ? { sourceServerId: profile.sourceServerId } : {}),
            errorCode: SOURCE_SERVER_INSTALL_REQUIRED_ERROR_CODE,
            retryable: false,
          });
          throw new SourceServerInstallRequiredError(profile.profileId);
        }
        await adapter.installOrUpdate(target, release, options.context ?? {});
        throwIfAborted();
      }
      options.onDiagnosticPhase?.("daemon");
      const ingress = await adapter.ensureDaemon(target, options.context ?? {}, {
        observedStatus: probe.daemonStatus,
      });
      throwIfAborted();
      let published: { sourceServerId: string; connection: ServerRemoteConnection } | undefined;
      let closedBeforePublish: string | undefined;
      // Only the closing events of the current handshake are recognized: the connection with the failed handshake is closed late and cannot be counted in the handshake after rollback.
      let liveHandshake: object | undefined;
      const onHandshakeClose = (attempt: object, reason: string) => {
        if (ignoreConnectionClose || liveHandshake !== attempt) return;
        // Bug reason (RV-P1-1): The close event used to be routed only by sourceServerId, and was guarded by whether the online table existed.
        // When the connection is closed during recordHandshake, the online table is either empty (the event is discarded, and the closed
        // The connection is published as online), or points to another healthy connection on the same Source (closing sibling will tear down the online
        // owner and clear its retry). Only the closing fact is recorded before publishing, and the connection fails when the publishing click is closed; it is processed after publishing.
        // And it must carry the identity of this connection. close only acts on the connection to which it belongs.
        if (!published) {
          closedBeforePublish = reason || "connection closed";
          return;
        }
        this.handleUnexpectedClose(published.sourceServerId, reason, published.connection);
      };
      const handshake = async (daemon: SourceServerIngressInfo) => {
        const attempt = {};
        liveHandshake = attempt;
        // Bug reason: When upgrade fails, ws sends error first and then close in the same tick. The close callback is earlier than the following catch.
        // liveHandshake can't stop it; the closing record left by the last handshake will make the healthy connection after the fallback be judged as closed at the publishing point.
        // The closing record only belongs to the current handshake and is cleared at the beginning.
        closedBeforePublish = undefined;
        try {
          return await this.connectServer({
            ingressToken: daemon.ingressToken,
            createConnection: async () =>
              await adapter.openChannel(target, daemon, options.context ?? {}),
            onClose: ({ reason }) => onHandshakeClose(attempt, reason),
          });
        } catch (error) {
          liveHandshake = undefined;
          throw error;
        }
      };
      options.onDiagnosticPhase?.("protocol-handshake");
      let connection: ServerRemoteConnection;
      try {
        connection = await handshake(ingress);
      } catch (error) {
        throwIfAborted();
        if (!ingress.reusedProbeStatus) throw error;
        // Reason for the bug: The probe reuses the port only if status.json is ready and Core PID can kill -0. Snapshots remain after remote restart.
        // The PID is reused by other processes of the same user, the port is no longer monitored, the handshake reports socket hang up, and the daemon is never pulled up.
        // The snapshot only saves the optimization of serve --daemon once; when the handshake fails, it rolls back once and is controlled by serve --daemon.
        // Read the real-time status of the Supervisor, take over the remaining locks and pull them up again if necessary.
        this.options.logWarn?.(
          "reused Source Server did not answer the handshake; running serve --daemon",
          error instanceof Error ? error : new Error(String(error)),
        );
        options.context?.onLog?.({
          phase: "daemon",
          message: "Reused Source Server did not respond; checking it with serve --daemon",
        });
        options.onDiagnosticPhase?.("daemon");
        const restarted = await adapter.ensureDaemon(target, options.context ?? {});
        throwIfAborted();
        options.onDiagnosticPhase?.("protocol-handshake");
        connection = await handshake(restarted);
      }
      unpublishedConnection = connection;
      throwIfAborted();
      const compatibility = connection.serverInfo.compatibility;
      if (!compatibility) {
        this.setState(profile.profileId, {
          state: "needs-upgrade",
          updateAvailability: "required",
          currentVersion: connection.serverInfo.version,
          availableVersion: this.compatibilityManifest.productVersion,
          minimumVersion: this.compatibilityManifest.minCompatibleVersion,
          upgradeTarget: "server",
          errorCode: SOURCE_SERVER_UPGRADE_REQUIRED_ERROR_CODE,
          retryable: false,
        });
        throw new SourceServerUpgradeRequiredError(
          profile.profileId,
          "server",
          connection.serverInfo.version,
          this.compatibilityManifest.minCompatibleVersion,
        );
      }
      const compatibilityResult = evaluateSourceServerCompatibility(
        this.compatibilityManifest,
        compatibility,
      );
      const compatibilityState = buildCompatibilityState(this.compatibilityManifest, compatibility);
      if (!compatibilityResult.compatible && compatibilityResult.upgradeTarget) {
        this.setState(profile.profileId, {
          state: "needs-upgrade",
          ...compatibilityState,
          errorCode: SOURCE_SERVER_UPGRADE_REQUIRED_ERROR_CODE,
          retryable: false,
        });
        throw new SourceServerUpgradeRequiredError(
          profile.profileId,
          compatibilityResult.upgradeTarget,
          compatibilityResult.olderVersion,
          compatibilityResult.requiredMinimumVersion,
        );
      }
      const sourceServerId = connection.serverInfo.serverId;
      const connectedAt = this.now();
      options.onDiagnosticPhase?.("directory-record");
      const handshakeResult = await this.options.directory.recordHandshake(
        profile.profileId,
        {
          sourceServerId,
          osUser: connection.serverInfo.identity?.osUser,
          hostname: connection.serverInfo.identity?.hostname,
          version:
            connection.serverInfo.compatibility?.productVersion ?? connection.serverInfo.version,
          connectedAt,
          workspaces: connection.serverInfo.workspaces,
        },
        ...(options.confirmIdentityChange ? [{ confirmIdentityChange: true }] : []),
      );
      throwIfAborted();
      if (handshakeResult.identityChanged && options.confirmIdentityChange !== true) {
        this.setState(profile.profileId, {
          state: "identity-change-pending",
          sourceServerId: profile.sourceServerId,
          pendingSourceServerId: sourceServerId,
          errorCode: SOURCE_SERVER_IDENTITY_CHANGE_PENDING_ERROR_CODE,
          retryable: false,
        });
        throw new SourceServerIdentityChangePendingError(profile.profileId, sourceServerId);
      }
      const effectiveProfile = handshakeResult.effectiveProfile ?? profile;
      // The closure occurs when the directory is placed and no more members can be submitted; the healthy sibling owner can continue to accept this admission.
      if (closedBeforePublish !== undefined && !this.onlineBySourceServerId.has(sourceServerId))
        throw new SourceServerHandshakeClosedError(closedBeforePublish);
      await commitMembership?.(sourceServerId);
      throwIfAborted();
      options.onDiagnosticPhase?.("publish-online");
      if (effectiveProfile.profileId !== profile.profileId) {
        this.setState(profile.profileId, {
          state: "offline",
          ...(profile.sourceServerId ? { sourceServerId: profile.sourceServerId } : {}),
        });
      }

      const existing = this.onlineBySourceServerId.get(sourceServerId);
      if (existing) {
        existing.profileIds.add(effectiveProfile.profileId);
        this.rememberSourceProfiles(sourceServerId, existing.profileIds);
        this.setState(effectiveProfile.profileId, {
          state: "online",
          sourceServerId,
          ...compatibilityState,
        });
        return this.reusedConnection(existing);
      }
      if (closedBeforePublish !== undefined) {
        // The connection died during the handshake: it cannot be published. It will be thrown as a normal connection failure, so that the manual connection will show a retryable failure.
        // The automatic recovery path continues to the next level and tries again. Place it after sibling join: the correct result of join is when the owner is healthy.
        throw new SourceServerHandshakeClosedError(closedBeforePublish);
      }
      const managed: OnlineConnection = {
        sourceServerId,
        profileId: effectiveProfile.profileId,
        serverInfo: connection.serverInfo,
        services: connection.services,
        connection,
        profileIds: new Set([effectiveProfile.profileId]),
      };
      if (this.options.onProjectChange) {
        managed.projectSubscription = connection.services.broadcastService.onMessage((event) => {
          // Late broadcast after generation change/disconnection cannot represent the current Source; the notification only triggers reading without project data.
          if (
            event.channel === "state:projects" &&
            this.onlineBySourceServerId.get(sourceServerId) === managed
          )
            this.options.onProjectChange?.(sourceServerId);
        });
      }
      // Reason for the bug: onDidReconnect used to only hang on the retry/probe timer callback and updateServer;
      // Manual connection is successful by connect() (connectProfile / confirmIdentityChange) during retrying/offline,
      // The Manager will clear the retry timer to be triggered and issue online, but will not issue reconnect. Host wrapper only in
      // When reconnecting, services are changed, and the recoveryReady of the Registry entry is therefore unresolved, which is the same as the new route.
      // connect waits forever. reconnectInputs is only written when first published and deleted when explicitly disconnected.
      // Source" is the only reconnection source: no matter who triggers the connection, offline -> online, fire will be unified here.
      const isRepublish = this.reconnectInputs.has(sourceServerId);
      const replacedTarget = this.reconnectInputs.get(sourceServerId)?.target;
      this.onlineBySourceServerId.set(sourceServerId, managed);
      published = { sourceServerId, connection };
      unpublishedConnection = undefined;
      this.rememberSourceProfiles(sourceServerId, managed.profileIds);
      this.clearRecoveryTimers(sourceServerId);
      this.reconnectInputs.set(sourceServerId, {
        profile: effectiveProfile,
        target,
        // Operation-level onLog captures this log and credentials; recovery must not hold the old closure, and the next operation will re-establish the log context.
        context: {},
      });
      // Reason for the bug: When updating, identity confirmation, etc., when re-publishing with a new target, the session of the old target no longer has an owner, and it has been retained until
      // The Host exits, leaving an extra free SSH connection to the device for each update. Release the old session when restoring the intent to change target.
      if (replacedTarget) this.releaseTargetTransport(replacedTarget);
      this.setState(effectiveProfile.profileId, {
        state: "online",
        sourceServerId,
        ...compatibilityState,
      });
      if (isRepublish) this.reconnectEmitter.fire(managed);
      return managed;
    } catch (error) {
      if (
        error instanceof SourceServerUpgradeRequiredError &&
        !signal?.aborted &&
        !explicitDisconnectSignal?.aborted
      ) {
        await options.onAuthenticatedUpgradeRequired?.();
      }
      if (explicitDisconnectSignal?.aborted) {
        throw explicitDisconnectSignal.reason;
      }
      if (
        error instanceof SourceServerInstallRequiredError ||
        error instanceof SourceServerUpgradeRequiredError ||
        error instanceof SourceServerIdentityChangePendingError
      )
        throw error;
      const normalized = normalizeRemoteConnectionError(error);
      const errorCode = isPublicPixCodeErrorCode(normalized.code) ? normalized.code : undefined;
      const retryable =
        error && typeof error === "object" && "retryable" in error
          ? (error as { retryable?: unknown }).retryable
          : undefined;
      this.setState(profile.profileId, {
        state: "failed",
        error: normalized.message,
        ...(errorCode ? { errorCode } : {}),
        ...(typeof retryable === "boolean" ? { retryable } : {}),
      });
      throw error;
    } finally {
      signal?.removeEventListener("abort", cancelTargetTransport);
      explicitDisconnectSignal?.removeEventListener("abort", cancelTargetTransport);
      // Bug reason: The release within the branch omits the handshake drop rejection and compatible version parsing exception, and recovery retries will accumulate connections.
      // Handshakes, directory writing, identity confirmation, and member submission share this unpublished resource exit; before the online table takes over, this is always the
      // Try to hold the connection, release it uniformly and ignore its closing event to avoid affecting subsequent owners.
      if (unpublishedConnection) {
        ignoreConnectionClose = true;
        unpublishedConnection.dispose();
      }
    }
  }

  private getAdapter(kind: "ssh" | "wsl" | "docker"): SourceServerTransportAdapter {
    let adapter = this.adapters.get(kind);
    if (!adapter) {
      adapter = this.createAdapter(kind);
      this.adapters.set(kind, adapter);
    }
    return adapter;
  }

  /**
   * Release the target's transport session (SSH connection, WSL child process, etc., including the credentials). Restored when the intent still holds the same target,
   * For reuse for retries, offline detection and device operations.
   *
   * Bug reason: Adapter caches sessions by target object and only closes when the connection is terminated or the Host is released; explicitly disconnect, stop, and resume the intention to change the target
   * And it is not released after the one-time operation, and the machine is still connected to the device after stopping the remote service. The holder of target will be released here when finished.
   */
  private releaseTargetTransport(target: RemoteTarget): void {
    for (const input of this.reconnectInputs.values()) {
      if (input.target === target) return;
    }
    this.adapters.get(target.kind)?.cancel?.(target);
  }

  private handleUnexpectedClose(
    sourceServerId: string,
    reason: string,
    connection: ServerRemoteConnection,
  ): void {
    const online = this.onlineBySourceServerId.get(sourceServerId);
    // Only closes belonging to the current online owner are processed; late closes from connections that have been replaced or never released must not tear down successors.
    if (!online || online.connection !== connection) return;
    // The life cycle operation will cause the remote end to actively disconnect: only the connection will fail, no recovery intention will be retrieved, and no retry will be arranged.
    const expectedDisconnect = this.expectedDisconnectOperation(sourceServerId);
    if (expectedDisconnect) {
      this.invalidateOnlineConnectionForLifecycleOperation(
        sourceServerId,
        online,
        expectedDisconnect,
      );
      return;
    }
    this.onlineBySourceServerId.delete(sourceServerId);
    // Bug reason: After unexpected disconnection, the old RPC generation is only removed from the online table, but the protocol/socket is not explicitly released;
    // Multiple reconnections will make the pending state of the old generation dependent on GC. Remove the owner first and then dispose. Repeat the close callback.
    // Because the online table no longer has the Source, it is returned idempotently.
    online.projectSubscription?.dispose();
    online.connection.dispose();
    for (const profileId of online.profileIds) {
      this.setState(profileId, {
        state: "retrying",
        sourceServerId,
        ...(reason ? { error: reason } : {}),
        recoveryAttempt: 1,
        recoveryLimit: ONLINE_RETRY_DELAYS_MS.length,
      });
    }
    this.scheduleOnlineRetry(sourceServerId, 0);
  }

  /**
   * Make online connection closing an "expected disconnection" operation (update or restart; the two will not coexist according to the mutual exclusion matrix). Stop before executing remote command
   * The recovery intention has been deleted and the connection has been released. During this period, new connections established by the user will be restored as normal disconnections and cannot be swallowed as a generation change.
   */
  private expectedDisconnectOperation(
    sourceServerId: string,
  ): ExpectedDisconnectOperationKind | undefined {
    for (const flight of this.lifecycleOperationFlights) {
      if (flight.sourceServerId === sourceServerId && flight.kind !== "stop") return flight.kind;
    }
    return undefined;
  }

  /**
   * Mutually exclusive with Source: stop, restart and any operation are mutually exclusive; multiple updates can coexist through sibling Profile to maintain the status quo.
   * Only one update is allowed for the same Profile, checked separately by updateServer by profileId (this also applies to lines without sourceServerId yet).
   */
  private assertLifecycleOperationCanStart(
    sourceServerId: string,
    kind: LifecycleOperationKind,
  ): void {
    const conflict = [...this.lifecycleOperationFlights].some(
      (flight) =>
        flight.sourceServerId === sourceServerId && (kind !== "update" || flight.kind !== "update"),
    );
    if (conflict) {
      throw new SourceServerLifecycleOperationInProgressError(`Source Server ${sourceServerId}`);
    }
  }

  /**
   * The only entrance to register the life cycle operation flight. The caller must first complete the mutual exclusion check (recheck after giving up execution rights), and perform the write operation
   * Registered before logging; flight is removed by the same caller after the operation log ends.
   */
  private registerLifecycleOperation(
    kind: LifecycleOperationKind,
    profileId: string,
    sourceServerId: string | undefined,
  ): LifecycleOperationFlight {
    const flight: LifecycleOperationFlight = {
      kind,
      profileId,
      sourceServerId,
      controller: new AbortController(),
    };
    this.lifecycleOperationFlights.add(flight);
    return flight;
  }

  private invalidateOnlineConnectionForLifecycleOperation(
    sourceServerId: string,
    online: OnlineConnection,
    operation: ExpectedDisconnectOperationKind,
  ): void {
    if (this.onlineBySourceServerId.get(sourceServerId) !== online) return;
    // Reason for the bug: Explicit update only replaced the physical connection in the Manager in the past, and it still pointed to the old services without first invalidating it.
    // logical workspace; after the update is successful, the UI will see online, but the scoped RPC still hits the closed generation.
    // First remove the physical owner and issue a Source-level failure, and then release the connection, so that the Registry can fail-closed and replaced.
    this.onlineBySourceServerId.delete(sourceServerId);
    for (const profileId of online.profileIds) {
      this.setState(profileId, { state: expectedDisconnectProjection(operation), sourceServerId });
    }
    this.connectionInvalidatedEmitter.fire({ sourceServerId, reason: operation });
    online.projectSubscription?.dispose();
    online.connection.dispose();
  }

  private scheduleOnlineRetry(sourceServerId: string, attempt: number): void {
    const input = this.reconnectInputs.get(sourceServerId);
    const delay = ONLINE_RETRY_DELAYS_MS[attempt];
    if (!input || delay === undefined) {
      this.enterOfflineProbe(sourceServerId);
      return;
    }
    const existing = this.retryTimers.get(sourceServerId);
    if (existing) clearTimeout(existing);
    for (const profileId of this.profileIdsForSource(sourceServerId, input.profile.profileId)) {
      this.setState(profileId, {
        state: "retrying",
        sourceServerId,
        recoveryAttempt: attempt + 1,
        recoveryLimit: ONLINE_RETRY_DELAYS_MS.length,
      });
    }
    const timer = setTimeout(() => {
      this.retryTimers.delete(sourceServerId);
      void this.connectForSource(
        {
          profile: input.profile,
          target: input.target,
          context: input.context,
        },
        sourceServerId,
      ).catch((error) => {
        if (
          error instanceof SourceServerExplicitDisconnectError ||
          error instanceof SourceServerProfileRemovedError ||
          this.stopAutomaticRecoveryForTerminalFailure(sourceServerId, error)
        ) {
          return;
        }
        if (attempt + 1 < ONLINE_RETRY_DELAYS_MS.length) {
          this.scheduleOnlineRetry(sourceServerId, attempt + 1);
        } else {
          this.enterOfflineProbe(sourceServerId, error);
        }
      });
    }, delay);
    this.retryTimers.set(sourceServerId, timer);
  }

  private enterOfflineProbe(sourceServerId: string, error?: unknown): void {
    const input = this.reconnectInputs.get(sourceServerId);
    if (!input) return;
    const normalized = error === undefined ? undefined : normalizeRemoteConnectionError(error);
    if (normalized) {
      // Bug reason: The final cause after the budget is exhausted only stays in state.error, and the UI does not display the bare Host according to the contract
      // Original text, resulting in no stable export of diagnostic information. In the final state, only one warn is recorded in each round, and the disk is not flushed according to the heartbeat detection.
      this.options.logWarn?.(
        `[source-server] recovery budget exhausted source=${sourceServerId}`,
        error instanceof Error ? error : new Error(normalized.message),
      );
    }
    const errorCode =
      normalized?.code &&
      normalized.code !== "remote-connection-unknown" &&
      isPublicPixCodeErrorCode(normalized.code)
        ? normalized.code
        : REMOTE_RECOVERY_BUDGET_EXHAUSTED_ERROR_CODE;
    for (const profileId of this.profileIdsForSource(sourceServerId, input.profile.profileId)) {
      this.setState(profileId, {
        state: "offline",
        sourceServerId,
        recoveryAttempt: ONLINE_RETRY_DELAYS_MS.length,
        recoveryLimit: ONLINE_RETRY_DELAYS_MS.length,
        recoveryBudgetExhausted: true,
        retryable: true,
        ...(normalized ? { error: normalized.message } : {}),
        ...(errorCode ? { errorCode } : {}),
      });
    }
    const existing = this.offlineProbeTimers.get(sourceServerId);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      this.offlineProbeTimers.delete(sourceServerId);
      void this.connectForSource(
        {
          profile: input.profile,
          target: input.target,
          context: input.context,
        },
        sourceServerId,
      ).catch((error) => {
        if (
          error instanceof SourceServerExplicitDisconnectError ||
          error instanceof SourceServerProfileRemovedError ||
          this.stopAutomaticRecoveryForTerminalFailure(sourceServerId, error)
        ) {
          return;
        }
        this.enterOfflineProbe(sourceServerId, error);
      });
    }, OFFLINE_PROBE_INTERVAL_MS);
    this.offlineProbeTimers.set(sourceServerId, timer);
  }

  private stopAutomaticRecoveryForTerminalFailure(sourceServerId: string, error: unknown): boolean {
    const input = this.reconnectInputs.get(sourceServerId);
    const ownerState = input ? this.states.get(input.profile.profileId) : undefined;
    const normalized = normalizeRemoteConnectionError(error);
    if (
      readErrorRetryable(error) !== false &&
      !isAutomaticRecoveryUserActionCode(normalized.code) &&
      !isSourceServerAutomaticRecoveryTerminalState(ownerState)
    ) {
      return false;
    }
    // Bug reason: Old recovery schedule only recognizes UpgradeRequired, other user actions and retryable:false
    // It will be overwritten by the next retry/offline probe. The final state must truncate the automatic path before creating subsequent timers.
    this.clearRecoveryTimers(sourceServerId);
    if (input && !isSourceServerAutomaticRecoveryTerminalState(ownerState)) {
      this.setState(input.profile.profileId, {
        state: "failed",
        sourceServerId,
        ...this.compatibilityByProfileId.get(input.profile.profileId),
        error: normalized.message,
        ...(isPublicPixCodeErrorCode(normalized.code) ? { errorCode: normalized.code } : {}),
        retryable: false,
      });
    }
    if (input) {
      for (const profileId of this.profileIdsForSource(sourceServerId, input.profile.profileId)) {
        if (profileId === input.profile.profileId) continue;
        // Bug reason: After source level recovery is stopped, if retrying is left in the sibling Profile, the aggregation status will still be displayed.
        // The connection is in progress and its logical wrapper does not receive final status. Only the real owner remains in operational pending state.
        this.setState(profileId, {
          state: "offline",
          sourceServerId,
          error: normalized.message,
          ...(isPublicPixCodeErrorCode(normalized.code) ? { errorCode: normalized.code } : {}),
          retryable: false,
        });
      }
    }
    return true;
  }

  private profileIdsForSource(sourceServerId: string, fallbackProfileId: string): string[] {
    const remembered = this.profileIdsBySourceServerId.get(sourceServerId);
    return remembered && remembered.size > 0 ? [...remembered] : [fallbackProfileId];
  }

  private rememberSourceProfiles(sourceServerId: string, profileIds: Iterable<string>): void {
    const remembered = this.profileIdsBySourceServerId.get(sourceServerId) ?? new Set<string>();
    for (const profileId of profileIds) remembered.add(profileId);
    this.profileIdsBySourceServerId.set(sourceServerId, remembered);
  }

  private clearRecoveryTimers(sourceServerId: string): void {
    const retryTimer = this.retryTimers.get(sourceServerId);
    if (retryTimer) clearTimeout(retryTimer);
    this.retryTimers.delete(sourceServerId);
    const probeTimer = this.offlineProbeTimers.get(sourceServerId);
    if (probeTimer) clearTimeout(probeTimer);
    this.offlineProbeTimers.delete(sourceServerId);
  }

  private setState(
    profileId: string,
    patch: Omit<
      SourceServerConnectionStateSnapshot,
      "profileId" | "updatedAt" | "updateCancelable"
    >,
  ): void {
    const previous = this.states.get(profileId);
    const inheritedCompatibility =
      patch.state === "retrying" || patch.state === "offline" || patch.state === "updating"
        ? (this.compatibilityByProfileId.get(profileId) ??
          (previous ? preserveCompatibilityState(previous) : {}))
        : {};
    // Bug Cause (CR-02): updateCancelable was written only once at the start of an update. When the old online connection is closed during native download,
    // If the connection failure projection rewrites updating without this field, the Host can still be canceled, but the snapshot can no longer be canceled.
    // Instead, press update flight every time you write updating. Derivation: Only updates that are in the local stage and have not been canceled are brought in (R3 §6.3).
    const updateCancelable =
      patch.state === "updating" &&
      [...this.lifecycleOperationFlights].some(
        (flight) =>
          flight.kind === "update" &&
          flight.profileId === profileId &&
          flight.localStageCancel?.signal.aborted === false,
      );
    const snapshot: SourceServerConnectionStateSnapshot = {
      profileId,
      // Recovery/offline/update are connection life cycle states and will not generate new version compatibility facts; retain the last
      // Host handshake determination to prevent the UI from losing the current/available/minimum version fields during state transitions.
      ...inheritedCompatibility,
      ...patch,
      ...(updateCancelable ? { updateCancelable: true } : {}),
      updatedAt: this.now(),
    };
    if (snapshot.currentVersion || snapshot.updateAvailability) {
      this.compatibilityByProfileId.set(profileId, preserveCompatibilityState(snapshot));
    }
    this.states.set(profileId, snapshot);
    if (previous?.state === "online" && snapshot.state !== "online" && previous.sourceServerId) {
      // The last online moment is the last online moment, not the handshake start time; failed retries cannot disguise offline devices as just online.
      void this.options.directory
        .recordLastOnline?.(previous.sourceServerId, snapshot.updatedAt)
        .catch((error: unknown) =>
          this.options.logWarn?.(
            "Failed to persist Source Server last online time",
            error instanceof Error ? error : new Error(String(error)),
          ),
        );
    }
    this.stateEmitter.fire(snapshot);
  }
}
