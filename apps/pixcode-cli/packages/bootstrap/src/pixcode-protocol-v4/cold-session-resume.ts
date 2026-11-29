// Cold recovery coordinator: when the subscription falls on a session that is "not in the in-memory registry, but may have been persisted"
// (Open the historical session after the CLI restarts), pull up the record through the host hook, and then return to the existing session.
// gateway READY hydration path. Split out of v4-gateway (single responsibility + max-lines).
//
// Semantic points:
// - runtime activation returns to the host life cycle owner for solo flight; the complete READY water level is handled by the gateway;
// - Error typing (project specifications: do not rely on error text for triage):
//   fault.subscribe.sessionNotFound (not in the store/the host does not support recovery)
//   vs fault.subscribe.resumeFailed (resume failed midway, original cause retained).
//   The message comes with reasonCode - the renderer subscribes to the error block and displays lastError directly without any UI changes.

import type { MessageWithParts } from "@pixcode/contracts";
import type { PixCodeWorkspaceRef } from "@pixcode/shared";

export type ColdSessionResumeOutcome =
  | {
      status: "resumed";
      persistedMessages?: MessageWithParts[];
      disposeOnFailure?: () => Promise<void>;
    }
  | { status: "notFound" };

/** The host capabilities required by the coordinator are narrow (same shape as V4GatewayHost to avoid circular import). */
export interface ColdSessionResumeHost {
  resumePersistedSession?(
    sessionId: string,
    resumeThoughtLevel?: string,
    workspace?: PixCodeWorkspaceRef,
    additionalDirectories?: string[],
    persistedMessages?: MessageWithParts[],
  ): Promise<ColdSessionResumeOutcome>;
  onDebug?(message: string): void;
  onError?(scope: string, error: unknown, context?: Record<string, unknown>): void;
}

/** Structured errors for subscription unavailable sessions (see header for reasonCode). */
export class V4SubscribeSessionUnavailableError extends Error {
  constructor(
    readonly sessionId: string,
    readonly reasonCode: "fault.subscribe.sessionNotFound" | "fault.subscribe.resumeFailed",
    detail: string,
    options?: ErrorOptions,
  ) {
    super(`${detail} (${reasonCode})`, options);
    this.name = "V4SubscribeSessionUnavailableError";
  }
}

/** rowsRange `residency: "resident-only"` hits cold session: caller of read-only hot session (mobile preload) skips accordingly. */
export class V4SessionNotResidentError extends Error {
  readonly reasonCode = "proto.sessionNotResident";

  constructor(readonly sessionId: string) {
    super(`session is not resident: ${sessionId} (proto.sessionNotResident)`);
    this.name = "V4SessionNotResidentError";
  }
}

export class ColdSessionResumeCoordinator {
  constructor(private readonly host: ColdSessionResumeHost) {}

  ensureResumed(
    sessionId: string,
    resumeThoughtLevel?: string,
    workspace?: PixCodeWorkspaceRef,
    additionalDirectories?: string[],
    persistedMessages?: MessageWithParts[],
    onActivated?: (outcome: Extract<ColdSessionResumeOutcome, { status: "resumed" }>) => void,
  ): Promise<MessageWithParts[] | undefined> {
    return this.resume(
      sessionId,
      resumeThoughtLevel,
      workspace,
      additionalDirectories,
      persistedMessages,
      onActivated,
    );
  }

  private async resume(
    sessionId: string,
    resumeThoughtLevel?: string,
    workspace?: PixCodeWorkspaceRef,
    additionalDirectories?: string[],
    persistedMessages?: MessageWithParts[],
    onActivated?: (outcome: Extract<ColdSessionResumeOutcome, { status: "resumed" }>) => void,
  ): Promise<MessageWithParts[] | undefined> {
    const resume = this.host.resumePersistedSession;
    if (!resume) {
      throw new V4SubscribeSessionUnavailableError(
        sessionId,
        "fault.subscribe.sessionNotFound",
        `Session is not active: ${sessionId}`,
      );
    }
    let outcome: ColdSessionResumeOutcome;
    try {
      outcome = await resume.call(
        this.host,
        sessionId,
        resumeThoughtLevel,
        workspace,
        additionalDirectories,
        persistedMessages,
      );
    } catch (error) {
      this.host.onError?.("v4.subscribe.resume", error, {
        phase: "resumePersistedSession",
        sessionId,
      });
      throw new V4SubscribeSessionUnavailableError(
        sessionId,
        "fault.subscribe.resumeFailed",
        `Failed to resume persisted session ${sessionId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
        { cause: error },
      );
    }
    if (outcome.status === "notFound") {
      throw new V4SubscribeSessionUnavailableError(
        sessionId,
        "fault.subscribe.sessionNotFound",
        `Session is not active and not persisted: ${sessionId}`,
      );
    }
    onActivated?.(outcome);
    // Reason for fix: Cold recovery completion is only observable on the agent side. The unified reconstruction of the life cycle combines the flight table with this
    // After deleting the diagnosis together, rely on it to determine the caller of "sub-session resubscription has been cold restored" (desktop E2E BGV04)
    // No more waiting for any completion signal. Keep the onDebug completion fact and do not restore the abandoned flight deduplication.
    this.host.onDebug?.(`cold resume completed session=${sessionId}`);
    return outcome.persistedMessages;
  }
}
