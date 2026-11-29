import { Emitter } from "@pixcode/rpc";
import {
  getRemoteTransferProgressKey,
  normalizeRemoteConnectionError,
  remoteConnectionFailureLogLevel,
  sanitizeRemoteConnectionLog,
  sourceServerOperationLogSchema,
  type ConnectionProfile,
  type RemoteTarget,
  type SourceServerOperationLog,
} from "@pixcode/shared";
import type { TransportContext } from "@pixcode/server/source-server";

type Operation = { sequence: number; logs: SourceServerOperationLog[] };

/** Start and success text for each type of equipment operation; failure text comes from normalized errors. */
const OPERATION_MESSAGES: Record<
  SourceServerOperationLog["operation"],
  { phase: string; start: string; ready: string }
> = {
  connect: {
    phase: "probe",
    start: "Checking the remote device",
    ready: "Remote connection ready",
  },
  update: {
    phase: "probe",
    start: "Checking the remote device",
    ready: "Source Server update completed",
  },
  stop: { phase: "stop", start: "Stopping the remote service", ready: "Remote service stopped" },
  // Coupling point: The stage name is also the stage key for error normalization. `restart` is occupied by the installation progress (CLI
  // The stage of `source-server-install-progress`, indicating restarting the daemon after update installation): `connectionErrors.ts`
  // The phaseCodes label it as `remote-install-failed`, and the update progress UI also displays "Restarting" according to it. Restart the remote service
  // If you continue to use `restart`, unrecognized failures will be mistakenly reported as installation failures, so use the independent stage name `service-restart`.
  // Before renaming or adding a phase, you must also check the phase mapping of phaseCodes and SourceServerUpdateActivity.
  restart: {
    phase: "service-restart",
    start: "Restarting the remote service",
    ready: "Remote service restarted and reconnected",
  },
};

/** The only log history within the Host; shared by connection/update/stop/restart, Renderer's subscription only serves as query invalidation notification. */
export class SourceServerOperationLogs {
  private sequence = 0;
  private readonly profileKeys = new Map<string, string>();
  private readonly operations = new Map<string, Operation>();
  private readonly emitter = new Emitter<SourceServerOperationLog>();
  readonly onDidAppend = this.emitter.event;

  constructor(private readonly now: () => number) {}

  read(
    profile: Pick<ConnectionProfile, "profileId" | "sourceServerId">,
  ): SourceServerOperationLog[] {
    const key = profile.sourceServerId
      ? `source:${profile.sourceServerId}`
      : this.profileKeys.get(profile.profileId);
    const operation = key ? this.operations.get(key) : undefined;
    return operation?.logs.map((entry) => ({ ...entry })) ?? [];
  }

  removeProfile(profileId: string): void {
    const key = this.profileKeys.get(profileId);
    this.profileKeys.delete(profileId);
    if (key && ![...this.profileKeys.values()].includes(key)) this.operations.delete(key);
  }

  async run<T extends { sourceServerId: string; profileId: string }>(
    operation: SourceServerOperationLog["operation"],
    profile: ConnectionProfile,
    target: RemoteTarget,
    context: TransportContext | undefined,
    task: (context: TransportContext) => Promise<T>,
  ): Promise<T> {
    const current: Operation = { sequence: ++this.sequence, logs: [] };
    let key = profile.sourceServerId
      ? `source:${profile.sourceServerId}`
      : `profile:${profile.profileId}`;
    let ownerProfileId = profile.profileId;
    const previous = this.operations.get(key);
    this.profileKeys.set(ownerProfileId, key);
    this.operations.set(key, current);
    const secrets =
      target.kind === "ssh"
        ? [target.password, target.privateKeyPassphrase, target.privateKeyPath].filter(
            (value): value is string => typeof value === "string",
          )
        : [];
    const messages = OPERATION_MESSAGES[operation];
    let phase = messages.phase;
    let active = true;
    const emit = (
      event: { phase: string; message: string; progress?: number },
      level: SourceServerOperationLog["level"] = "info",
    ) => {
      if (!active || this.operations.get(key) !== current) return;
      phase = event.phase;
      const message = sanitizeRemoteConnectionLog(event.message, secrets);
      if (!message) return;
      const entry = sourceServerOperationLogSchema.parse({
        ...event,
        message,
        level,
        profileId: ownerProfileId,
        operation,
        timestamp: this.now(),
      });
      if (entry.progress !== undefined) {
        current.logs = current.logs.filter(
          (previous) => previous.phase !== entry.phase || previous.progress === undefined,
        );
      }
      // Reason for the bug: The progress of the remote download is the plain text line output by the wget/curl bypass script every second without progress. The above rules cannot be merged.
      // Samples are added one by one: the device log is refreshed, and if the slow network download exceeds about 100 seconds, the start, pre-check, and warning of the same operation will be squeezed out of the window.
      // When writing this unique history, press the transfer key to retain only the latest line of text progress. The UI directly displays the query results without merging them twice.
      const transferKey = getRemoteTransferProgressKey(entry.message);
      if (transferKey) {
        current.logs = current.logs.filter(
          (previous) => getRemoteTransferProgressKey(previous.message) !== transferKey,
        );
      }
      current.logs = [...current.logs, entry].slice(-100);
      this.emitter.fire(entry);
      context?.onLog?.({ ...event, message, level });
    };
    emit({ phase, message: messages.start });
    try {
      // The original default info overrides the warn of environment detection, causing the risk prompt to lose the warning style; the producer level is retained.
      const result = await task({ ...context, onLog: (event) => emit(event, event.level) });
      const nextKey = `source:${result.sourceServerId}`;
      if (nextKey !== key && this.operations.get(key) === current) {
        // Identity replacement generates a new Source/Profile; the old device only retains its own history before the replacement.
        if (profile.sourceServerId && previous) this.operations.set(key, previous);
        else this.operations.delete(key);
      }
      key = nextKey;
      ownerProfileId = result.profileId;
      this.profileKeys.set(ownerProfileId, key);
      const latest = this.operations.get(key);
      if (!latest || latest.sequence <= current.sequence) this.operations.set(key, current);
      emit({ phase: "ready", message: messages.ready, progress: 1 });
      return result;
    } catch (error) {
      const failure = normalizeRemoteConnectionError(error, phase);
      emit({ phase, message: failure.message }, remoteConnectionFailureLogLevel(failure.code));
      // Preserves the instanceof semantics of the existing domain Error while providing RPC with recognizable codes and non-null messages.
      throw Object.assign(error instanceof Error ? error : new Error(failure.message), {
        ...failure,
        message:
          sanitizeRemoteConnectionLog(failure.message, secrets) || "Remote connection failed",
      });
    } finally {
      active = false;
    }
  }

  dispose(): void {
    this.profileKeys.clear();
    this.operations.clear();
    this.emitter.dispose();
  }
}
