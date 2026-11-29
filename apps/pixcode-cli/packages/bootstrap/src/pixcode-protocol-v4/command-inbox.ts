// Command inbox: unified command admission and query entrance.
// Three types of facts are strictly separated: in-flight / live input is always pinned; only settled enters 512/session LRU.
import { createHash } from "node:crypto";
import type {
  CommandAck,
  CommandEnvelope,
  CommandKey,
  ConversationInputIntent,
} from "@pixcode/shared/pixcode-protocol-v4";
import {
  COMMAND_QUERY_UNAVAILABLE_REASON,
  COMMANDS_REQUIRING_BASE_REVISION,
  PROTOCOL_V4_LIMITS,
  ROW_TARGETING_COMMANDS,
  parseCommandEnvelope,
} from "@pixcode/shared/pixcode-protocol-v4";

/** guard ruling result: reject (withdraw optimistic) or noop (latecomer silently closes, §6.3). */
export type GuardDecision =
  | { verdict: "allow" }
  | { verdict: "stale"; reasonCode: string; message?: string }
  | { verdict: "reject"; reasonCode: string; message?: string }
  | { verdict: "noop"; reasonCode: string; result?: CommandAck["result"] };

type PersistentLookup = (key: CommandKey) => Promise<CommandAck | null> | CommandAck | null;

export interface CommandInboxHost {
  /** After the idempotent query is completed and session admission is held, a cold session is prepared and no separate acceptance queue is set up. */
  prepareDecision?(envelope: CommandEnvelope): Promise<void>;

  /** Current revision of the session; unknown session returns null (createSession uses null sessionId). */
  getRevision(sessionId: string): number | null;
  /** The current projection generation of the session; CAS must verify the epoch first and then the revision. */
  getLogEpoch(sessionId: string): string | null;
  /** row-targeting command of entity/action Homology resolver ruling. */
  validateRowTarget?(envelope: CommandEnvelope): GuardDecision;
  /** Business guard (product-protocol guard id). By default, all requests are allowed. */
  guard?(envelope: CommandEnvelope): GuardDecision;
  /** The following order of callbacks is the persistence fact priority; implementations must match sourceCommandId exactly. */
  lookupTranscriptCommand?: PersistentLookup;
  lookupTimelineCommand?: PersistentLookup;
  lookupChildCommand?: PersistentLookup;
  lookupDiscardedCommand?: PersistentLookup;
  now?(): number;
}

interface CommandEntry {
  ack: CommandAck;
  requestIdentity?: string;
}

interface InFlightEntry extends CommandEntry {
  final: Promise<CommandAck>;
  resolveFinal: (ack: CommandAck) => void;
}

type CommandFinal = Pick<
  CommandAck,
  "status" | "reasonCode" | "message" | "result" | "memoryEnabled"
>;

interface LiveInputEntry extends CommandEntry {
  intent: ConversationInputIntent;
}

export type CommandInboxOutcome =
  | { kind: "ack"; ack: CommandAck }
  | {
      kind: "execute";
      envelope: CommandEnvelope;
      ack: CommandAck;
      /** Authoritative order of CLI serial admission allocations; use this to construct ConversationInputIntent. */
      admissionSeq: number;
      admittedAt: number;
      queueItemId: string;
      /** Backfill the final state after execution is completed. Must be called once to release the per-session admission gate. */
      settle: (final: CommandFinal) => void;
    };

// createSession and null sessionId query are returned to the global bucket.
const GLOBAL_BUCKET = "@global";
const APP_CONTROL_COMMAND_PREFIX = "app-control-";
// Each time the Host dispatches createSession, it is filled in according to the current project roots and grayscale switches (pixcodeAgentService
// buildConversationCommandEnvelope), is not part of the caller request.
const HOST_DERIVED_CREATE_SESSION_FIELDS = new Set([
  "additionalDirectories",
  "dynamicWorkflowEnabled",
  "dynamicWorkflowMode",
  "offPeakToolEnabled",
]);

function requestIdentity(envelope: CommandEnvelope): string | undefined {
  if (!envelope.commandId.startsWith(APP_CONTROL_COMMAND_PREFIX)) return undefined;
  // The correction text with the same requestId was regarded as a legal retry and the old ACK was played back directly. The digest survives the original owner entry,
  // Do not create another ledger, nor save the credential text; the CAS water level obtained by issuedAt and reread is not the business request identity.
  let payload = envelope.payload;
  if (envelope.type === "createSession" && payload && typeof payload === "object") {
    // Bug root cause: When the project roots change between two retries, the additional directory added by the Host changes accordingly (E2E actual test [] → [new root]),
    // The same create request is declared proto.commandConflict. The execution context added during dispatch does not participate in the request identity.
    payload = Object.fromEntries(
      Object.entries(payload).filter(([name]) => !HOST_DERIVED_CREATE_SESSION_FIELDS.has(name)),
    );
  }
  if (payload && typeof payload === "object" && "source" in payload) {
    const source = payload.source;
    if (source && typeof source === "object" && "kind" in source && source.kind === "session") {
      // Source titles may be automatically updated before retrying; only display titles are excluded, source identity is preserved and accepted source facts are not changed.
      const { title: _title, ...identity } = source as Record<string, unknown>;
      payload = { ...payload, source: identity };
    }
  }
  if (payload && typeof payload === "object" && "modelExecution" in payload) {
    const execution = payload.modelExecution;
    if (execution && typeof execution === "object") {
      // Temporary authentication is rotated, but the explicit model, permissions, and execution policy must still belong to the same business request.
      const { requestAuth: _requestAuth, ...policy } = execution as Record<string, unknown>;
      payload = { ...payload, modelExecution: policy };
    }
  }
  const content = JSON.stringify(
    [envelope.clientId, envelope.type, payload],
    (_key, value: unknown) =>
      value && typeof value === "object" && !Array.isArray(value)
        ? Object.fromEntries(
            Object.entries(value).sort(([left], [right]) => left.localeCompare(right)),
          )
        : value,
  );
  return createHash("sha256").update(content).digest("hex");
}

export function queueItemIdForCommand(commandId: string): string {
  return `queue_${commandId}`;
}

type GateRelease = () => void;

/**
 * FIFO async gate. Explicit release is returned because the per-session gate needs to cross the gateway execute.
 * It is not released until settled; ordinary with-lock will prematurely release the next admission when handle returns.
 */
class AsyncGateRegistry {
  private readonly tails = new Map<string, Promise<void>>();

  async acquire(key: string): Promise<GateRelease> {
    const previous = this.tails.get(key) ?? Promise.resolve();
    let releaseCurrent!: () => void;
    const current = new Promise<void>((resolve) => {
      releaseCurrent = resolve;
    });
    const tail = previous.then(() => current);
    this.tails.set(key, tail);
    await previous;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      releaseCurrent();
      if (this.tails.get(key) === tail) this.tails.delete(key);
    };
  }
}

export class CommandInbox {
  private readonly inFlight = new Map<string, Map<string, InFlightEntry>>();
  private readonly liveInputs = new Map<string, Map<string, LiveInputEntry>>();
  private readonly settled = new Map<string, Map<string, CommandEntry>>();
  private readonly admissionSeq = new Map<string, number>();
  private readonly keyGates = new AsyncGateRegistry();
  private readonly sessionGates = new AsyncGateRegistry();

  constructor(private readonly host: CommandInboxHost) {}

  async handle(raw: unknown): Promise<CommandInboxOutcome> {
    const parsed = parseCommandEnvelope(raw);
    if (!parsed.ok) {
      return this.ackOnly({
        commandId: this.extractCommandId(raw),
        status: "rejected",
        reasonCode: "proto.invalidPayload",
        message: parsed.error.message,
        revisionAtDecision: 0,
      });
    }
    const envelope = parsed.envelope;
    const identity = requestIdentity(envelope);
    const key = { sessionId: envelope.sessionId, commandId: envelope.commandId };
    const bucketKey = this.bucketKey(envelope.sessionId);
    const releaseKey = await this.keyGates.acquire(this.keyGateKey(key));

    try {
      const conflict = this.requestConflict(key, identity);
      if (conflict) return this.ackOnly(conflict);
      const existing = await this.lookupExact(key);
      if (existing) return this.ackOnly(this.retryAck(existing));

      // Fixed lock order: key gate → per-session admission gate. session gate holds until settle,
      // Therefore, different commandIds for the same session are serialized in the order in which the CLI actually executes admission.
      const releaseSession = await this.sessionGates.acquire(bucketKey);
      try {
        // While waiting for the session gate, the previous command may have incrementally written the persistence fact of this key.
        const afterWaitConflict = this.requestConflict(key, identity);
        if (afterWaitConflict) {
          releaseSession();
          return this.ackOnly(afterWaitConflict);
        }
        const afterWait = await this.lookupExact(key);
        if (afterWait) {
          releaseSession();
          return this.ackOnly(this.retryAck(afterWait));
        }

        await this.host.prepareDecision?.(envelope);
        const decision = this.decide(envelope);
        if (decision.kind === "ack") {
          if (decision.remember)
            this.rememberSettled(bucketKey, envelope.commandId, {
              ack: decision.ack,
              requestIdentity: identity,
            });
          releaseSession();
          return this.ackOnly(decision.ack);
        }

        const nextAdmissionSeq = (this.admissionSeq.get(bucketKey) ?? 0) + 1;
        const admittedAt = this.host.now?.() ?? Date.now();
        this.admissionSeq.set(bucketKey, nextAdmissionSeq);
        let resolveFinal!: (ack: CommandAck) => void;
        const final = new Promise<CommandAck>((resolve) => {
          resolveFinal = resolve;
        });
        const entry: InFlightEntry = {
          ack: decision.ack,
          requestIdentity: identity,
          final,
          resolveFinal,
        };
        this.mapFor(this.inFlight, bucketKey).set(envelope.commandId, entry);

        // The old single-table LRU will eliminate commands that are still executing/queued when there are >512 churns, and then
        // query returns unknown, retry execution again. The new command pins first and then releases the key gate.
        releaseKey();
        let settled = false;
        return {
          kind: "execute",
          envelope,
          ack: decision.ack,
          admissionSeq: nextAdmissionSeq,
          admittedAt,
          queueItemId: queueItemIdForCommand(envelope.commandId),
          settle: (final) => {
            if (settled) return;
            settled = true;
            const live = this.liveInputs.get(bucketKey)?.get(envelope.commandId);
            const ack = {
              ...decision.ack,
              ...final,
            };
            this.inFlight.get(bucketKey)?.delete(envelope.commandId);
            if (live) {
              live.ack = ack;
            } else {
              this.rememberSettled(bucketKey, envelope.commandId, {
                ack,
                requestIdentity: identity,
              });
            }
            // Duplicate in transit, get admission ACK directly in the past, fork/create has no child yet
            // It will be returned when the result is returned. If the ACK is lost and retrying, the navigation will fail. All requests with the same key must share this one
            // final promise and see the same final state before releasing the session FIFO.
            entry.resolveFinal(ack);
            releaseSession();
          },
        };
      } catch (error) {
        releaseSession();
        throw error;
      }
    } catch (error) {
      return this.ackOnly(this.queryUnavailableAck(key, error));
    } finally {
      // The execute path has been released in advance after pin; release is idempotent, and other paths are released here.
      releaseKey();
    }
  }

  /** The upper schema of 1..64 is verified by the gateway; here the query is performed in parallel and the Promise.all input order is maintained. */
  async query(
    keys: readonly CommandKey[],
  ): Promise<Array<{ key: CommandKey; result: CommandAck | "unknown" }>> {
    return Promise.all(keys.map((key) => this.queryOne(key)));
  }

  /** The queue/guide admission pin has the same complete intent; the settled churn must not touch it. */
  pinLiveInput(sessionId: string, intent: ConversationInputIntent, ack?: CommandAck): void {
    const bucketKey = this.bucketKey(sessionId);
    const previous =
      this.inFlight.get(bucketKey)?.get(intent.sourceCommandId) ??
      this.liveInputs.get(bucketKey)?.get(intent.sourceCommandId) ??
      this.settled.get(bucketKey)?.get(intent.sourceCommandId);
    this.mapFor(this.liveInputs, bucketKey).set(intent.sourceCommandId, {
      intent,
      requestIdentity: previous?.requestIdentity,
      ack: ack ??
        previous?.ack ?? {
          commandId: intent.sourceCommandId,
          status: "accepted",
          revisionAtDecision: 0,
        },
    });
    this.settled.get(bucketKey)?.delete(intent.sourceCommandId);
  }

  /** queue/guide Enter transcript, cancel or cancel on failure pin, and can transfer the final state to settled LRU. */
  releaseLiveInput(key: CommandKey, finalAck?: CommandAck): void {
    const bucketKey = this.bucketKey(key.sessionId);
    const live = this.liveInputs.get(bucketKey)?.get(key.commandId);
    this.liveInputs.get(bucketKey)?.delete(key.commandId);
    if (finalAck ?? live?.ack) {
      this.rememberSettled(bucketKey, key.commandId, {
        ack: finalAck ?? live!.ack,
        requestIdentity: live?.requestIdentity,
      });
    }
  }

  hasPinnedSessionState(sessionId: string): boolean {
    const bucketKey = this.bucketKey(sessionId);
    return (
      (this.inFlight.get(bucketKey)?.size ?? 0) > 0 ||
      (this.liveInputs.get(bucketKey)?.size ?? 0) > 0
    );
  }

  /**
   * After the Resident is deactivated, the inbox must also return to the CLI cold boot state. in-flight/live facts cannot be cleared,
   * Callers must treat these as recycling protection conditions; settled can still be sourced back from durable transcript/timeline.
   */
  clearSession(sessionId: string): boolean {
    const bucketKey = this.bucketKey(sessionId);
    if (this.hasPinnedSessionState(sessionId)) return false;
    this.inFlight.delete(bucketKey);
    this.liveInputs.delete(bucketKey);
    this.settled.delete(bucketKey);
    this.admissionSeq.delete(bucketKey);
    return true;
  }

  /** Only for replacement paths that have closed execution access and released old instances; final facts are still sourced from the persistent ledger. */
  async resetReleasedSession(sessionId: string): Promise<void> {
    const bucketKey = this.bucketKey(sessionId);
    await Promise.all(
      [...(this.inFlight.get(bucketKey)?.values() ?? [])].map((entry) => entry.final),
    );
    this.liveInputs.delete(bucketKey);
    this.clearSession(sessionId);
  }

  private async queryOne(
    key: CommandKey,
  ): Promise<{ key: CommandKey; result: CommandAck | "unknown" }> {
    const releaseKey = await this.keyGates.acquire(this.keyGateKey(key));
    try {
      return { key, result: (await this.lookupExact(key)) ?? "unknown" };
    } catch (error) {
      return { key, result: this.queryUnavailableAck(key, error) };
    } finally {
      releaseKey();
    }
  }

  private async lookupExact(key: CommandKey): Promise<CommandAck | null> {
    const bucketKey = this.bucketKey(key.sessionId);
    const inflight = this.inFlight.get(bucketKey)?.get(key.commandId);
    if (inflight) return await inflight.final;
    const live = this.liveInputs.get(bucketKey)?.get(key.commandId);
    if (live) return live.ack;
    const settled = this.settled.get(bucketKey)?.get(key.commandId);
    if (settled) {
      this.touchSettled(bucketKey, key.commandId, settled);
      return settled.ack;
    }

    for (const lookup of [
      this.host.lookupTranscriptCommand,
      this.host.lookupTimelineCommand,
      this.host.lookupChildCommand,
      this.host.lookupDiscardedCommand,
    ]) {
      const found = await lookup?.(key);
      if (found) return found;
    }
    return null;
  }

  private decide(
    envelope: CommandEnvelope,
  ): { kind: "execute"; ack: CommandAck } | { kind: "ack"; ack: CommandAck; remember: boolean } {
    const revision = envelope.sessionId === null ? 0 : this.host.getRevision(envelope.sessionId);
    if (revision === null || (envelope.type !== "createSession" && envelope.sessionId === null)) {
      return {
        kind: "ack",
        remember: false,
        ack: {
          commandId: envelope.commandId,
          status: "rejected",
          reasonCode: "proto.sessionNotFound",
          revisionAtDecision: 0,
        },
      };
    }

    if (COMMANDS_REQUIRING_BASE_REVISION.has(envelope.type)) {
      if (envelope.baseRevision === undefined) {
        return {
          kind: "ack",
          remember: false,
          ack: {
            commandId: envelope.commandId,
            status: "rejected",
            reasonCode: "proto.missingBaseRevision",
            revisionAtDecision: revision,
          },
        };
      }
      const logEpoch =
        envelope.sessionId === null ? null : this.host.getLogEpoch(envelope.sessionId);
      if (ROW_TARGETING_COMMANDS.has(envelope.type) && envelope.baseLogEpoch !== logEpoch) {
        return {
          kind: "ack",
          remember: false,
          ack: {
            commandId: envelope.commandId,
            status: "stale",
            reasonCode: "proto.staleLogEpoch",
            revisionAtDecision: revision,
          },
        };
      }
      if (envelope.baseRevision !== revision) {
        return {
          kind: "ack",
          remember: false,
          ack: {
            commandId: envelope.commandId,
            status: "stale",
            reasonCode: "proto.staleRevision",
            revisionAtDecision: revision,
          },
        };
      }
    }

    const targetDecision = this.host.validateRowTarget?.(envelope);
    if (targetDecision?.verdict === "stale") {
      return {
        kind: "ack",
        remember: false,
        ack: {
          commandId: envelope.commandId,
          status: "stale",
          reasonCode: targetDecision.reasonCode,
          message: targetDecision.message,
          revisionAtDecision: revision,
        },
      };
    }
    if (targetDecision?.verdict === "reject") {
      return {
        kind: "ack",
        remember: false,
        ack: {
          commandId: envelope.commandId,
          status: "rejected",
          reasonCode: targetDecision.reasonCode,
          message: targetDecision.message,
          revisionAtDecision: revision,
        },
      };
    }

    const decision = this.host.guard?.(envelope) ?? {
      verdict: "allow" as const,
    };
    if (decision.verdict === "stale") {
      return {
        kind: "ack",
        remember: false,
        ack: {
          commandId: envelope.commandId,
          status: "stale",
          reasonCode: decision.reasonCode,
          message: decision.message,
          revisionAtDecision: revision,
        },
      };
    }
    if (decision.verdict === "reject") {
      return {
        kind: "ack",
        remember: false,
        ack: {
          commandId: envelope.commandId,
          status: "rejected",
          reasonCode: decision.reasonCode,
          message: decision.message,
          revisionAtDecision: revision,
        },
      };
    }
    if (decision.verdict === "noop") {
      return {
        kind: "ack",
        remember: true,
        ack: {
          commandId: envelope.commandId,
          status: "noop",
          reasonCode: decision.reasonCode,
          revisionAtDecision: revision,
          result: decision.result,
        },
      };
    }
    return {
      kind: "execute",
      ack: {
        commandId: envelope.commandId,
        status: "accepted",
        revisionAtDecision: revision,
      },
    };
  }

  private requestConflict(key: CommandKey, identity: string | undefined): CommandAck | null {
    if (!identity) return null;
    const bucketKey = this.bucketKey(key.sessionId);
    const entry =
      this.inFlight.get(bucketKey)?.get(key.commandId) ??
      this.liveInputs.get(bucketKey)?.get(key.commandId) ??
      this.settled.get(bucketKey)?.get(key.commandId);
    // The cold return source only has ACK, and the complete request cannot be deduced from the derived intent or result; the original replay semantics are maintained.
    if (!entry?.requestIdentity || entry.requestIdentity === identity) return null;
    return {
      commandId: key.commandId,
      status: "rejected",
      reasonCode: "proto.commandConflict",
      message: "Command ID was already used for a different request.",
      revisionAtDecision: entry.ack.revisionAtDecision,
    };
  }

  private retryAck(ack: CommandAck): CommandAck {
    // failed is a final state fact and must not be overwritten by the duplicate state to cause the UI/service to misjudge it as acceptable.
    return ack.status === "failed" ? ack : { ...ack, status: "duplicate" };
  }

  private queryUnavailableAck(key: CommandKey, _error: unknown): CommandAck {
    return {
      commandId: key.commandId,
      status: "failed",
      reasonCode: COMMAND_QUERY_UNAVAILABLE_REASON,
      revisionAtDecision: key.sessionId === null ? 0 : (this.host.getRevision(key.sessionId) ?? 0),
    };
  }

  private ackOnly(ack: CommandAck): CommandInboxOutcome {
    return { kind: "ack", ack };
  }

  private bucketKey(sessionId: string | null): string {
    return sessionId ?? GLOBAL_BUCKET;
  }

  private keyGateKey(key: CommandKey): string {
    return `${this.bucketKey(key.sessionId)}\0${key.commandId}`;
  }

  private mapFor<T>(store: Map<string, Map<string, T>>, bucketKey: string): Map<string, T> {
    let bucket = store.get(bucketKey);
    if (!bucket) {
      bucket = new Map();
      store.set(bucketKey, bucket);
    }
    return bucket;
  }

  private touchSettled(bucketKey: string, commandId: string, entry: CommandEntry): void {
    const bucket = this.mapFor(this.settled, bucketKey);
    bucket.delete(commandId);
    bucket.set(commandId, entry);
  }

  private rememberSettled(bucketKey: string, commandId: string, entry: CommandEntry): void {
    const bucket = this.mapFor(this.settled, bucketKey);
    bucket.delete(commandId);
    bucket.set(commandId, entry);
    while (bucket.size > PROTOCOL_V4_LIMITS.idempotencyTablePerSession) {
      const oldest = bucket.keys().next().value;
      if (oldest === undefined) break;
      bucket.delete(oldest);
    }
  }

  private extractCommandId(raw: unknown): string {
    if (typeof raw === "object" && raw !== null && "commandId" in raw) {
      const id = (raw as { commandId: unknown }).commandId;
      if (typeof id === "string") return id;
    }
    return "";
  }
}
