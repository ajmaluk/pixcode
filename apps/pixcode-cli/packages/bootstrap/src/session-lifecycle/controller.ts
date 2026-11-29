import type { PixCodeWorkspaceRef } from "@pixcode/shared";
import {
  SessionLifecycleError,
  type SessionLifecycle,
  type SessionLifecycleHost,
  type SessionLifecycleOperation,
  type SessionLifecycleSnapshot,
  type SessionLifecycleState,
} from "./contract.js";

interface Entry {
  snapshot: SessionLifecycleSnapshot;
  flight?: {
    operation: SessionLifecycleOperation;
    promise: Promise<void>;
    workspace?: PixCodeWorkspaceRef;
  };
  restartWorkspace?: PixCodeWorkspaceRef;
  restartAfterStartup?: Promise<void>;
  idleRestart?: Promise<void>;
}

/** One operation owner per session, covering initialization, partial failure cleanup and complete restart interval. */
export class SessionLifecycleController implements SessionLifecycle {
  private readonly entries = new Map<string, Entry>();

  constructor(private readonly host: SessionLifecycleHost) {}

  isStopping(sessionId: string): boolean {
    return this.entries.get(sessionId)?.snapshot.state === "stopping";
  }

  /** Synchronous admission fact; used only by protocol/recycling adapters, does not query or start persistent sessions. */
  isReady(sessionId: string): boolean {
    return (
      !this.entries.get(sessionId)?.idleRestart &&
      !this.entries.get(sessionId)?.restartAfterStartup &&
      (this.entries.get(sessionId)?.snapshot.state ?? this.initialSnapshot(sessionId).state) ===
        "ready"
    );
  }

  /** Automatic reloading only takes over instances that are still ready; there must be no await between the caller's last synchronization check and the reserved flight. */
  restartIdle(sessionId: string): Promise<void> | undefined {
    const entry = this.entry(sessionId);
    if (entry.flight || !this.isReady(sessionId)) return undefined;
    const flight = this.restart(sessionId).finally(() => { entry.idleRestart = undefined; });
    entry.idleRestart = flight;
    return flight;
  }

  idleRestartInProgress(sessionId: string): Promise<void> | undefined {
    return this.entries.get(sessionId)?.idleRestart;
  }

  async getState(sessionId: string): Promise<SessionLifecycleSnapshot> {
    await this.assertExists(sessionId);
    const snapshot = this.entries.get(sessionId)?.snapshot ?? this.initialSnapshot(sessionId);
    return { ...snapshot, lastError: snapshot.lastError ? { ...snapshot.lastError } : null };
  }

  ensureReady(sessionId: string, workspace?: PixCodeWorkspaceRef): Promise<void> {
    const entry = this.entry(sessionId);
    const conflict = this.workspaceConflict(entry, workspace);
    if (conflict) return Promise.reject(conflict);
    if (entry.restartAfterStartup)
      return this.join(sessionId, entry.restartAfterStartup, entry.restartWorkspace, workspace);
    if (entry.flight?.operation === "stop") {
      return entry.flight.promise.then(() => this.ensureReady(sessionId, workspace));
    }
    return this.run(
      sessionId,
      "ensureReady",
      async () => {
        await this.assertExists(sessionId);
        await this.host.validateActivation(sessionId, workspace);
        if (entry.snapshot.state !== "ready")
          await this.activate(sessionId, () => this.host.activate(sessionId, workspace));
      },
      workspace,
    );
  }

  /** Internal assembly entry for product create/fork/resume; the caller is responsible for its existence rules. */
  initialize(
    sessionId: string,
    activate: () => Promise<void>,
    workspace?: PixCodeWorkspaceRef,
    kind: "create" | "restore" = "restore",
  ): Promise<void> {
    const entry = this.entry(sessionId);
    if (entry.flight?.operation === "stop") {
      return entry.flight.promise.then(() => this.initialize(sessionId, activate, workspace, kind));
    }
    return this.run(
      sessionId,
      "ensureReady",
      async () => {
        // The newly created entry already occupies a non-existent ID; recovery verification cannot be used to query sessions that have not yet been placed on disk.
        if (workspace && kind === "restore")
          await this.host.validateActivation(sessionId, workspace);
        if (entry.snapshot.state === "ready") return;
        await this.activate(sessionId, activate);
      },
      workspace,
    );
  }

  stop(sessionId: string): Promise<void> {
    return this.run(sessionId, "stop", async () => {
      await this.assertExists(sessionId);
      this.host.assertCanStop(sessionId);
      await this.release(sessionId, () => this.host.release(sessionId));
    });
  }

  restart(sessionId: string, workspace?: PixCodeWorkspaceRef): Promise<void> {
    const entry = this.entry(sessionId);
    const conflict = this.workspaceConflict(entry, workspace);
    if (conflict) return Promise.reject(conflict);
    if (entry.restartAfterStartup)
      return this.join(sessionId, entry.restartAfterStartup, entry.restartWorkspace, workspace);
    if (entry.flight?.operation === "ensureReady") {
      // When the initialization does not support hard cancellation, wait for its safe closing; at the same time, the ready access is turned off, and instances cannot be created in parallel.
      const afterStartup = () => {
        entry.restartAfterStartup = undefined;
        entry.restartWorkspace = undefined;
        return this.restart(sessionId, workspace);
      };
      entry.restartWorkspace = workspace;
      entry.restartAfterStartup = entry.flight.promise.then(afterStartup, afterStartup);
      return entry.restartAfterStartup;
    }
    return this.run(
      sessionId,
      "restart",
      async () => {
        await this.assertExists(sessionId);
        await this.host.validateActivation(sessionId, workspace);
        this.host.assertCanStop(sessionId);
        // history-first can only have publisher and no instance; restarting must still completely invalidate the old publishing link.
        await this.release(sessionId, () => this.host.release(sessionId));
        await this.activate(sessionId, () => this.host.activate(sessionId, workspace));
      },
      workspace,
    );
  }

  /** There is an internal entry for shutdown/deletion/process exit policy usage; policy preflight must be completed by the caller first. */
  dispose(sessionId: string, release = () => this.host.release(sessionId)): Promise<void> {
    return this.run(sessionId, "stop", async () => {
      if (this.entry(sessionId).snapshot.state === "unloaded") return;
      await this.release(sessionId, release);
    });
  }

  private run(
    sessionId: string,
    operation: SessionLifecycleOperation,
    work: () => Promise<void>,
    workspace?: PixCodeWorkspaceRef,
  ): Promise<void> {
    const entry = this.entry(sessionId);
    const conflict = this.workspaceConflict(entry, workspace);
    if (conflict) return Promise.reject(conflict);
    // The operation qualification is reserved when restarting and waiting for the old startup; the old startup's first registration callback cannot be stopped first.
    if (entry.restartAfterStartup && operation === "stop") {
      return Promise.reject(
        new SessionLifecycleError("conflict", "Session lifecycle restart is pending"),
      );
    }
    if (entry.flight) {
      if (
        entry.flight.operation === operation ||
        (operation === "ensureReady" && entry.flight.operation === "restart")
      ) {
        return this.join(sessionId, entry.flight.promise, entry.flight.workspace, workspace);
      }
      return Promise.reject(
        new SessionLifecycleError(
          "conflict",
          `Session lifecycle ${entry.flight.operation} is in progress`,
        ),
      );
    }
    if (entry.snapshot.state === "faulted") {
      return Promise.reject(
        new SessionLifecycleError(
          "recoveryRequired",
          "Session runtime requires workspace process recovery",
        ),
      );
    }
    const deferred = Promise.withResolvers<void>();
    const flight = { operation, promise: deferred.promise, workspace };
    // Register first, then call the host: the unloaded gap of synchronous reentry and restart cannot preempt this operation.
    entry.flight = flight;
    entry.snapshot.lastError = null;
    void work().then(
      () => {
        entry.flight = undefined;
        // Preserve lightweight version facts to avoid late states having larger revisions after stop/reopen.
        deferred.resolve();
        this.host.onOperationSettled?.(sessionId);
      },
      (error: unknown) => {
        entry.snapshot.lastError = {
          operation,
          code:
            error instanceof SessionLifecycleError
              ? error.code
              : entry.snapshot.state === "faulted"
                ? "resourceReleaseFailed"
                : "operationFailed",
          message: error instanceof Error ? error.message : String(error),
        };
        entry.flight = undefined;
        this.publish(entry);
        deferred.reject(error);
        this.host.onOperationSettled?.(sessionId);
      },
    );
    return deferred.promise;
  }

  private join(
    sessionId: string,
    promise: Promise<void>,
    ownerWorkspace?: PixCodeWorkspaceRef,
    workspace?: PixCodeWorkspaceRef,
  ): Promise<void> {
    // When the old entrance is not registered and owned, shared startup cannot replace the verification of participants; it will be verified after creation and placement, and will no longer be activated.
    return workspace && !ownerWorkspace
      ? promise.then(() => this.host.validateActivation(sessionId, workspace))
      : promise;
  }

  private workspaceConflict(
    entry: Entry,
    workspace?: PixCodeWorkspaceRef,
  ): SessionLifecycleError | undefined {
    // The ownership of the startup and the queued restart must match, and subsequent registration requests cannot obscure the identity of the original startup.
    if (
      workspace &&
      [entry.flight?.workspace, entry.restartWorkspace].some(
        (active) =>
          active &&
          (workspace.workspaceKey !== active.workspaceKey ||
            workspace.workspacePath !== active.workspacePath ||
            workspace.workspaceIdentity !== active.workspaceIdentity ||
            workspace.remoteSessionId !== active.remoteSessionId),
      )
    )
      return new SessionLifecycleError(
        "conflict",
        "Session activation workspace conflicts with the current operation",
      );
    return undefined;
  }

  private async activate(sessionId: string, activate: () => Promise<void>): Promise<void> {
    this.entry(sessionId).snapshot.generation += 1;
    this.transition(sessionId, "starting");
    try {
      await activate();
      this.transition(sessionId, "ready");
    } catch (error) {
      try {
        await this.release(sessionId, () => this.host.release(sessionId, true));
      } catch (cleanupError) {
        throw new AggregateError(
          [error, cleanupError],
          "Session initialization and cleanup failed",
        );
      }
      throw error;
    }
  }

  private async release(sessionId: string, release: () => Promise<void>): Promise<void> {
    this.transition(sessionId, "stopping");
    try {
      await release();
      this.transition(sessionId, "unloaded");
    } catch (error) {
      // Failure/timeout is not a successful release. The isolation state is retained, and late callbacks cannot revive the next instance.
      this.transition(sessionId, "faulted");
      throw error;
    }
  }

  private transition(sessionId: string, state: SessionLifecycleState): void {
    const entry = this.entry(sessionId);
    entry.snapshot.state = state;
    this.publish(entry);
  }

  private publish(entry: Entry): void {
    entry.snapshot.revision += 1;
    this.host.onChange?.({ ...entry.snapshot });
  }

  private initialSnapshot(sessionId: string): SessionLifecycleSnapshot {
    return {
      sessionId,
      state: this.host.hasRuntime(sessionId) ? "ready" : "unloaded",
      generation: 0,
      revision: 0,
      lastError: null,
    };
  }

  private entry(sessionId: string): Entry {
    let entry = this.entries.get(sessionId);
    if (!entry) {
      entry = { snapshot: this.initialSnapshot(sessionId) };
      this.entries.set(sessionId, entry);
    }
    return entry;
  }

  private async assertExists(sessionId: string): Promise<void> {
    if (!(await this.host.exists(sessionId))) {
      throw new SessionLifecycleError("sessionNotFound", `Session not found: ${sessionId}`);
    }
  }
}
