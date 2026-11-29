import type { SessionLifecycleSnapshot, PixCodeWorkspaceRef } from "@pixcode/shared";
export type {
  SessionLifecycleState,
  SessionLifecycleOperation,
  SessionLifecycleFailure,
  SessionLifecycleSnapshot,
} from "@pixcode/shared";

/** Only manages running instances within the current process, does not create/delete persistent sessions, and does not replace stop generation interfaces. */
export interface SessionLifecycle {
  /** Read-only; missing or deleted sessions will report an error and will not be started implicitly. */
  getState(sessionId: string): Promise<SessionLifecycleSnapshot>;
  /** Idempotent recovery of existing sessions; the instance is ready when completed, and no long-term keepalive lease is provided. */
  ensureReady(sessionId: string, workspace?: PixCodeWorkspaceRef): Promise<void>;
  /** Idempotent release; preflight rejection has no side effects and is unloaded on completion. */
  stop(sessionId: string): Promise<void>;
  /** The atom occupies the entire stop → ensureReady; ready when completed. */
  restart(sessionId: string, workspace?: PixCodeWorkspaceRef): Promise<void>;
}

/** Lifecycle side effects are injected by the host; stop preflight synchronization, activate preflight and can read asynchronously but cannot modify the ownership. */
export interface SessionLifecycleHost {
  exists(sessionId: string): Promise<boolean>;
  hasRuntime(sessionId: string): boolean;
  validateActivation(sessionId: string, workspace?: PixCodeWorkspaceRef): Promise<void>;
  activate(sessionId: string, workspace?: PixCodeWorkspaceRef): Promise<void>;
  assertCanStop(sessionId: string): void;
  release(sessionId: string, initializationFailed?: boolean): Promise<void>;
  onOperationSettled?(sessionId: string): void;
  onChange?(snapshot: SessionLifecycleSnapshot): void;
}

export class SessionLifecycleError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "SessionLifecycleError";
  }
}
