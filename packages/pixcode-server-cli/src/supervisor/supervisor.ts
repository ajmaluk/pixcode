import type { SourceServerRunningTask } from "@pixcode/shared";
/* oxlint-disable eslint(max-lines) -- Supervisor centralizes lifecycle, Core generations, and update rollback state machine; startup recovery lock-boundary fixes should not split its atomic flow. */

import { type ChildProcess } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { createServiceLogger } from "@pixcode/services/node";
import { SOURCE_SERVER_UPDATE_RUNNING_TASKS_ERROR_CODE } from "@pixcode/shared";
import {
  CORE_HEARTBEAT_INTERVAL_MS,
  CORE_KILL_TIMEOUT_MS,
  CORE_READY_TIMEOUT_MS,
  CORE_STOP_GRACE_TIMEOUT_MS,
  CORE_UNRESPONSIVE_HEARTBEAT_PERIODS,
  coreMessageSchema,
  SERVER_CLI_PROTOCOL_VERSION,
  type ControlRequest,
  type LifecycleState,
  type ReleaseManifest,
  type RuntimeIdentity,
  type ServerStatus,
} from "../contracts.js";
import { createControlServer, type ControlHandler } from "../ipc/controlServer.js";
import { ControlRequestError } from "../ipc/controlError.js";
import { DataRootLock, type DataRootLockLoss } from "../runtime/lock.js";
import { resolveServerLayout, type ServerLayout } from "../runtime/paths.js";
import { ReleaseManager } from "../runtime/releaseManager.js";
import { createStatusPersister } from "../runtime/statusSnapshot.js";
import { recoverSupervisorStartup } from "../runtime/startupRecovery.js";
import { waitForUpdateReady } from "../runtime/updateReadiness.js";
import { createRollbackFailure, updateErrorMessage } from "../runtime/updateErrors.js";
import { CrashBudget } from "./crashBudget.js";

// Lifecycle events use info/warn/error for ops troubleshooting (operators must see them in logs when things go wrong);
// high-frequency heartbeat/task-activity details go to debug to avoid bloating production logs.
const log = createServiceLogger("server-supervisor");

export interface CoreLauncher {
  launch(generation: number, release?: ReleaseManifest | null): ChildProcess;
}

export interface SupervisorOptions {
  layout?: ServerLayout;
  launcher: CoreLauncher;
  version: string;
  /** Immutable release that the current Supervisor bundle belongs to; optional for dev entrypoints. */
  supervisorReleaseId?: string;
  serviceRegistered?: boolean;
  /** Tests and diagnostics may shorten the ready wait; production defaults to CORE_READY_TIMEOUT_MS. */
  coreReadyTimeoutMs?: number;
  /** Tests may shorten Core graceful exit and post-SIGKILL waits; production defaults to the stop budgets in contracts. */
  coreStopGraceTimeoutMs?: number;
  coreKillTimeoutMs?: number;
  now?: () => number;
  onStopped?: () => void;
  /**
   * The data-root lock on path no longer belongs to this instance; Core is stopped, caller exits by reason:
   * `missing` exits non-zero so the service manager respawns the new owner; `taken` exits 0 as the new owner is already running.
   */
  onServerRootLost?: (loss: DataRootLockLoss) => void;
}

// Control `restart` that only restarted Core was removed (R2 §8.1): full process-tree restart is coordinated by the invoking CLI.
type LifecycleOperationKind = "stop" | "update" | "uninstall";

export class Supervisor {
  private readonly layout: ServerLayout;
  private readonly lock: DataRootLock;
  private readonly crashBudget: CrashBudget;
  private readonly releaseManager: ReleaseManager;
  private core: ChildProcess | undefined;
  private control: Awaited<ReturnType<typeof createControlServer>> | undefined;
  private state: LifecycleState = "stopped";
  private generation = 0;
  private host: string | null = null;
  private port: number | null = null;
  private startedAt: number | null = null;
  private runningTaskCount = 0;
  private runningTasks: SourceServerRunningTask[] | undefined;
  private lastExitReason: string | null = null;
  private readonly persistStatusSnapshot: () => Promise<void>;
  private lifecycleOperation:
    | { kind: LifecycleOperationKind; promise: Promise<unknown> }
    | undefined;
  private activeRelease: ReleaseManifest | null = null;
  private coreVersion: string | undefined;
  private coreReleaseId: string | undefined;
  /**
   * Fatal reason summary for the current Core: either a fatal message from Core or unresponsiveness detected by Supervisor;
   * cleared with Core scope and appended to lastExitReason when Core exits.
   */
  private coreFatalMessage: string | undefined;
  /** Number of consecutive heartbeat periods with no IPC message from the current ready Core; cleared with Core scope. */
  private coreSilentPeriods = 0;
  private coreLivenessTimer: NodeJS.Timeout | undefined;
  private serverRootLost = false;

  public constructor(private readonly options: SupervisorOptions) {
    this.layout = options.layout ?? resolveServerLayout();
    this.lock = new DataRootLock(this.layout.lockFile);
    this.crashBudget = new CrashBudget({ now: options.now });
    this.releaseManager = new ReleaseManager(this.layout);
    this.persistStatusSnapshot = createStatusPersister(
      this.layout.statusFile,
      () => this.status(),
      (error) => log.warn("failed to persist status snapshot", error),
      () => this.ownsServerRoot(),
    );
  }

  private async ownsServerRoot(): Promise<boolean> {
    // Bug reason (ZCT-2112854001415753728): after server root was deleted or replaced while the daemon was running, this instance's lock, control socket,
    // and Core's ingress-token disappeared with the old directory, yet Supervisor still wrote ready and the old port to the new root's status.json by path.
    // Both probe and `serve --daemon` treated that snapshot as the new root's daemon and then failed reading the token; the OS service unit stayed active,
    // so start never spawned a new instance and every reconnect failed the same way.
    // Fix: verify the lock on path is still ours before writing a snapshot; if not, stop writing, stop Core, and exit so the service manager or next
    // `serve --daemon` spawns the real owner.
    if (this.serverRootLost) return false;
    const loss = await this.lock.readLoss();
    if (!loss) return true;
    this.serverRootLost = true;
    void this.stepDownAfterServerRootLost(loss);
    return false;
  }

  private async stepDownAfterServerRootLost(loss: DataRootLockLoss): Promise<void> {
    log.error("data-root lock is gone or owned by another instance; stopping this supervisor", {
      serverRoot: this.layout.serverRoot,
      loss,
    });
    // Skip stopInternal: control.close() and lock release clean up by path, and the socket and lock on path may already belong to the new owner.
    await this.stopCore("server root lost").catch((error: unknown) => {
      log.error("failed to stop server core after server root was lost", error);
    });
    this.options.onServerRootLost?.(loss);
  }

  public async start(): Promise<ServerStatus> {
    if (this.state === "ready" || this.state === "starting") return this.status();
    await this.releaseManager.ensure();
    await this.lock.acquire();
    try {
      // Startup recovery rewrites current.json and deletes update-transaction.json, so we must acquire the single-instance data-root lock first;
      // otherwise a live Supervisor's apply-update races with the second starter, leaving memory running the new release while disk's current pointer rolls back to the old one.
      await recoverSupervisorStartup(
        this.releaseManager,
        this.layout.uninstalledFile,
        this.layout.serverRoot,
        async (error) => {
          this.state = "stop-failed";
          this.lastExitReason = `update rollback recovery failed: ${updateErrorMessage(error)}`;
          await this.persistStatusSnapshot();
        },
      );
      // Recovery may have restored the current pointer; read after recovery to avoid launching a rolled-back candidate.
      this.activeRelease = await this.releaseManager.readCurrentForExecution();
      await mkdir(this.layout.runDir, { recursive: true, mode: 0o700 });
      const handler: ControlHandler = (request) => this.handleControl(request);
      this.control = await createControlServer(this.layout.controlEndpoint, handler);
      this.state = "starting";
      log.info("supervisor started", {
        serverRoot: this.layout.serverRoot,
        version: this.options.version,
      });
      this.launchCore();
      await this.persistStatusSnapshot();
      return this.status();
    } catch (error) {
      // Releasing the lock only on recovery failure is not enough: failures in mkdir, control server, Core launch, or initial status persistence
      // leave the lock (and possibly a started Core) behind, so a retry by the same Supervisor sees itself as another instance.
      // The startup critical section must not release the lock until both Core and control are confirmed closed out.
      const recoveryFailed = this.state === "stop-failed";
      let coreStopped = this.core === undefined;
      if (this.core) {
        try {
          await this.stopCore("startup-failed");
          coreStopped = true;
        } catch (stopError) {
          log.error("failed to stop Core after supervisor startup failure", stopError);
        }
      }

      let controlClosed = this.control === undefined;
      if (this.control) {
        try {
          await this.control.close();
          this.control = undefined;
          controlClosed = true;
        } catch (closeError) {
          log.error("failed to close control server after supervisor startup failure", closeError);
        }
      }

      if (coreStopped && controlClosed) {
        // Recovery failure itself already wrote stop-failed; even if no Core/control needed closing, preserve that state
        // so status continues exposing the pending manual transaction while releasing the lock to allow the same instance to retry later.
        this.state = recoveryFailed ? "stop-failed" : "stopped";
        await this.persistStatusSnapshot().catch((snapshotError) => {
          log.warn(
            "failed to persist stopped state after supervisor startup failure",
            snapshotError,
          );
        });
        await this.lock.release();
      } else {
        this.state = "stop-failed";
        await this.persistStatusSnapshot().catch((snapshotError) => {
          log.warn(
            "failed to persist stop-failed state after supervisor startup failure",
            snapshotError,
          );
        });
      }
      throw error;
    }
  }

  public async stop(reason = "requested"): Promise<ServerStatus> {
    return await this.runLifecycleOperation("stop", () => this.stopInternal(reason));
  }

  private async stopInternal(reason: string): Promise<ServerStatus> {
    if (!this.core) {
      this.state = "stopped";
      await this.persistStatusSnapshot();
      await this.control?.close();
      this.control = undefined;
      await this.lock.release();
      this.options.onStopped?.();
      return this.status();
    }
    await this.stopCore(reason);
    this.state = "stopped";
    await this.persistStatusSnapshot();
    await this.control?.close();
    this.control = undefined;
    await this.lock.release();
    log.info("supervisor stopped", { reason });
    this.options.onStopped?.();
    return this.status();
  }

  private async stopCore(reason: string): Promise<void> {
    if (!this.core) return;
    this.state = "stopping";
    this.lastExitReason = reason;
    log.info("stopping server core", { reason, pid: this.core.pid });
    const core = this.core;
    try {
      await new Promise<void>((resolve, reject) => {
        // After sending SIGKILL, do not return unconditionally after a couple seconds: releasing the data-root lock without observing
        // the child's terminal state allows a second Core to start. Only exit/close proves the process has terminated;
        // if no terminal state arrives after SIGKILL, fail and keep the Core reference and lock.
        let killTimer: NodeJS.Timeout | undefined;
        let settled = false;
        const cleanup = (): void => {
          clearTimeout(graceTimer);
          if (killTimer) clearTimeout(killTimer);
          core.off("exit", finish);
          core.off("close", finish);
          core.off("error", handleError);
        };
        const finish = (): void => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve();
        };
        const fail = (): void => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(
            new Error(`Server Core pid ${core.pid ?? "unknown"} did not terminate after SIGKILL`),
          );
        };
        const handleError = (error: Error): void => {
          log.warn("server core emitted an error while stopping; awaiting exit or close", error);
        };
        const forceKill = (): void => {
          log.warn("server core did not exit within grace period, sending SIGKILL", {
            pid: core.pid,
          });
          core.kill("SIGKILL");
          if (!settled) {
            killTimer = setTimeout(fail, this.options.coreKillTimeoutMs ?? CORE_KILL_TIMEOUT_MS);
          }
        };
        const graceTimer = setTimeout(() => {
          forceKill();
        }, this.options.coreStopGraceTimeoutMs ?? CORE_STOP_GRACE_TIMEOUT_MS);
        core.once("exit", finish);
        core.once("close", finish);
        core.once("error", handleError);
        try {
          core.send({ command: "shutdown" });
        } catch {
          // IPC closed does not mean the OS process has exited; force-kill and still wait for exit/close terminal state.
          clearTimeout(graceTimer);
          forceKill();
        }
      });
    } catch (error) {
      if (this.core === core) {
        this.state = "stop-failed";
        this.lastExitReason = error instanceof Error ? error.message : String(error);
        await this.persistStatusSnapshot();
      }
      throw error;
    }
    if (this.core === core) {
      this.core = undefined;
      this.clearCoreScopedStatus();
    }
  }

  private async applyUpdate(force: boolean): Promise<unknown> {
    const pending = await this.releaseManager.readPending();
    if (!pending) throw new Error("No pending release is prepared");
    if (this.runningTaskCount > 0 && !force) {
      throw new ControlRequestError(
        SOURCE_SERVER_UPDATE_RUNNING_TASKS_ERROR_CODE,
        "Running tasks require --force for update",
        false,
      );
    }
    const previous = await this.releaseManager.readCurrent();
    log.info("applying pending release", { version: pending.version, force });
    await this.stopCore("update");
    this.state = "updating";
    await this.persistStatusSnapshot();
    try {
      await this.releaseManager.applyPendingWithTransaction(previous);
      this.activeRelease = pending;
      this.state = "starting";
      this.launchCore();
      await waitForUpdateReady(
        () => this.state,
        this.options.coreReadyTimeoutMs ?? CORE_READY_TIMEOUT_MS,
      );
      await this.releaseManager.completeUpdate();
      log.info("release applied", { version: pending.version });
      return { applied: true, version: pending.version };
    } catch (error) {
      this.enterUpdateRollback();
      // When the updated Core is not ready, stop the still-alive child process before restoring the current pointer.
      // Otherwise the timeout path overwrites `this.core`, leaving the new Core running alongside the rolled-back old Core.
      if (this.core) {
        try {
          await this.stopCore("update-rollback");
        } catch (stopError) {
          log.error("failed to stop unhealthy release during rollback", stopError);
          await this.persistStatusSnapshot();
          throw stopError;
        }
      }
      // Restore the current pointer so the next startup does not keep using the broken release.
      log.error("release apply failed, restoring previous current pointer", error);
      try {
        await this.releaseManager.restoreCurrent(previous);
        await this.releaseManager.completeUpdate();
      } catch (rollbackError: unknown) {
        this.state = "stop-failed";
        this.lastExitReason = `rollback pointer restore failed: ${updateErrorMessage(rollbackError)}`;
        await this.persistStatusSnapshot();
        throw createRollbackFailure(error, rollbackError);
      }
      this.activeRelease = previous;
      // Rollback must not only restore the pointer, it must also immediately launch the old release; otherwise the daemon stays
      // unavailable in `stopped` state until the user manually runs restart.
      this.state = "stopped";
      if (previous) {
        this.state = "starting";
        this.launchCore();
        try {
          await waitForUpdateReady(
            () => this.state,
            this.options.coreReadyTimeoutMs ?? CORE_READY_TIMEOUT_MS,
          );
        } catch (rollbackError) {
          log.error("previous release rollback failed", rollbackError);
          // Only changing state on old-release ready timeout leaves a live Core, PID, and lock out of sync with `stopped`; reuse stopCore to wait for exit/close, or stay stop-failed on failure.
          if (this.core) await this.stopCore("update-rollback");
          this.state = "stopped";
        }
      }
      await this.persistStatusSnapshot();
      throw error;
    }
  }

  public status(): ServerStatus {
    return {
      protocolVersion: SERVER_CLI_PROTOCOL_VERSION,
      state: this.state,
      pid: this.core?.pid ?? null,
      port: this.port,
      host: this.host,
      // Keep status.version compatible with Core/current release; Supervisor's own version and release
      // are returned by the separate runtime-identity control command to avoid breaking old rollbacks by adding fields to the strict persisted schema.
      version: this.activeRelease?.version ?? this.options.version,
      generation: this.generation,
      startedAt: this.startedAt,
      lastExitReason: this.lastExitReason,
      serviceRegistered: this.options.serviceRegistered ?? false,
      runningTaskCount: this.runningTaskCount,
      crashBudget: this.crashBudget.snapshot(),
      updatedAt: Date.now(),
    };
  }

  private runtimeIdentity(): RuntimeIdentity {
    return {
      supervisorVersion: this.options.version,
      ...(this.options.supervisorReleaseId
        ? { supervisorReleaseId: this.options.supervisorReleaseId }
        : {}),
      ...(this.activeRelease?.version ? { activeReleaseVersion: this.activeRelease.version } : {}),
      ...(this.activeRelease?.releaseId ? { activeReleaseId: this.activeRelease.releaseId } : {}),
      ...(this.coreVersion ? { coreVersion: this.coreVersion } : {}),
      ...(this.coreReleaseId ? { coreReleaseId: this.coreReleaseId } : {}),
    };
  }

  private launchCore(): void {
    const generation = ++this.generation;
    const child = this.options.launcher.launch(generation, this.activeRelease);
    this.core = child;
    this.clearCoreScopedStatus();
    log.info("launching server core", { generation, pid: child.pid });
    child.on("message", (raw: unknown) => this.handleCoreMessage(child, generation, raw));
    let terminalObserved = false;
    let spawnErrorReason: string | undefined;
    const handleTerminal = (reason: string): void => {
      if (terminalObserved) return;
      terminalObserved = true;
      if (this.core !== child || this.state === "stopping" || this.state === "stopped") return;
      // Bug reason: when Core failed to start, it sent fatal before exiting, and old logic overwrote fatal with the exit code,
      // leaving status with only "core exited code=1" so CLI and remote could not see why Core failed (3.16.2 remote timeout tickets).
      // Preserve fatal appended after the exit reason, bounded by the 500-char status schema limit.
      const exitReason = this.coreFatalMessage
        ? `${reason}: ${this.coreFatalMessage}`.slice(0, 500)
        : reason;
      if (this.state === "stop-failed") {
        // Keep the lock while stop-failed; a late terminal event only clears the dead child and must not count toward crash budget
        // or launch a replacement Core. Release the control socket and data-root lock only after the user retries stop.
        this.core = undefined;
        this.clearCoreScopedStatus();
        this.lastExitReason = exitReason;
        void this.persistStatusSnapshot();
        return;
      }
      this.core = undefined;
      this.clearCoreScopedStatus();
      this.state = "crashed";
      this.lastExitReason = exitReason;
      const decision = this.crashBudget.recordCrash();
      if (!decision.shouldRestart) {
        this.state = "crash-loop-stopped";
        log.error("server core crash budget exhausted, entering crash-loop-stopped", {
          lastExitReason: this.lastExitReason,
        });
        void this.persistStatusSnapshot();
        return;
      }
      log.warn("server core crashed, scheduling restart", {
        lastExitReason: this.lastExitReason,
        delayMs: decision.delayMs,
      });
      void this.persistStatusSnapshot();
      setTimeout(() => {
        if (this.state !== "crashed") return;
        this.state = "starting";
        this.launchCore();
      }, decision.delayMs).unref();
    };
    // When fork's execPath is missing or non-executable, Node emits only error + close without exit.
    // error and exit must share the one-shot terminal handler, otherwise an unhandled error kills Supervisor
    // and lets the newly written current pointer from an update bypass catch/rollback.
    child.once("error", (error: Error & { code?: string }) => {
      spawnErrorReason = `core spawn error code=${error.code ?? "unknown"}: ${error.message}`;
      this.lastExitReason = spawnErrorReason;
      log.error("server core process error", error);
      void this.persistStatusSnapshot();
    });
    child.once("exit", (code, signal) => {
      handleTerminal(
        spawnErrorReason ?? `core exited code=${code ?? "null"} signal=${signal ?? "none"}`,
      );
    });
    child.once("close", (code, signal) => {
      handleTerminal(
        spawnErrorReason ?? `core closed code=${code ?? "null"} signal=${signal ?? "none"}`,
      );
    });
  }

  private handleCoreMessage(child: ChildProcess, expectedGeneration: number, raw: unknown): void {
    // Old child message listeners can outlive generations, allowing delayed heartbeat/ready messages to overwrite the current Core's state.
    // Messages must match the current child, and `ready` must also match the launched generation.
    if (this.core !== child) return;
    // Any IPC message from the current Core proves its event loop is running.
    this.coreSilentPeriods = 0;
    const parsed = coreMessageSchema.safeParse(raw);
    if (!parsed.success) {
      return;
    }
    const message = parsed.data;
    if (message.type === "ready") {
      // `ready` is only valid for the currently starting Core; late messages during stopping/stopped/stop-failed
      // must not revive an already-closed or uncertain-state Supervisor.
      if (message.generation !== expectedGeneration || this.state !== "starting") return;
      this.state = "ready";
      this.host = message.host;
      this.port = message.port;
      this.generation = message.generation;
      this.startedAt = Date.now();
      this.coreVersion = message.version;
      this.coreReleaseId = message.releaseId;
      this.watchCoreLiveness(child);
      log.info("server core ready", {
        host: this.host,
        port: this.port,
        generation: this.generation,
      });
    } else if (message.type === "heartbeat" || message.type === "task-activity") {
      this.runningTaskCount = message.runningTaskCount;
      this.runningTasks = message.runningTasks;
      log.debug("core activity snapshot", {
        type: message.type,
        runningTaskCount: message.runningTaskCount,
      });
    } else if (message.type === "fatal") {
      this.coreFatalMessage = message.message;
      this.lastExitReason = message.message;
      log.error("server core reported fatal error", { message: message.message });
    } else if (message.type === "exit") {
      this.lastExitReason = message.reason;
      log.info("server core reported exit", { reason: message.reason });
    }
    void this.persistStatusSnapshot();
  }

  private enterUpdateRollback(): void {
    // After a candidate Core crashes, handleTerminal sets state to crashed and schedules auto-restart;
    // must leave crashed before rollback file operations, otherwise the timer will relaunch Core using the bad activeRelease.
    if (this.state === "crashed") this.state = "updating";
  }

  private watchCoreLiveness(child: ChildProcess): void {
    // Bug reason (ZCT-2113570821476302848): when Core's event loop is saturated by synchronous work, the process stays alive
    // without sending heartbeats, responding to handshakes, or running JS-level SIGTERM handlers. Supervisor only triggered crash budget on Core exit,
    // so status kept reporting ready and Desktop's fallback `serve --daemon` kept reusing the same port, requiring manual `kill -9`.
    // Fix: count heartbeat periods after ready, and SIGKILL after N consecutive periods with no IPC message so existing exit handling restarts it as a crash.
    // Count periods rather than wall-clock time: when Supervisor itself is suspended, the check does not run and suspend time is not counted as silence.
    if (this.coreLivenessTimer) clearInterval(this.coreLivenessTimer);
    const timer = setInterval(() => {
      if (this.core !== child || this.state !== "ready") return;
      this.coreSilentPeriods += 1;
      if (this.coreSilentPeriods < CORE_UNRESPONSIVE_HEARTBEAT_PERIODS) return;
      clearInterval(timer);
      this.coreLivenessTimer = undefined;
      const silentMs = this.coreSilentPeriods * CORE_HEARTBEAT_INTERVAL_MS;
      this.coreFatalMessage = `core unresponsive: no IPC message for ${silentMs}ms`;
      log.warn("server core unresponsive, sending SIGKILL", {
        pid: child.pid,
        generation: this.generation,
        silentMs,
      });
      child.kill("SIGKILL");
    }, CORE_HEARTBEAT_INTERVAL_MS);
    timer.unref();
    this.coreLivenessTimer = timer;
  }

  private clearCoreScopedStatus(): void {
    if (this.coreLivenessTimer) clearInterval(this.coreLivenessTimer);
    this.coreLivenessTimer = undefined;
    this.coreSilentPeriods = 0;
    this.host = null;
    this.port = null;
    this.startedAt = null;
    this.runningTaskCount = 0;
    this.runningTasks = undefined;
    this.coreVersion = undefined;
    this.coreReleaseId = undefined;
    this.coreFatalMessage = undefined;
  }

  private async handleControl(request: ControlRequest): Promise<unknown> {
    switch (request.command) {
      case "ping":
        return { protocolVersion: SERVER_CLI_PROTOCOL_VERSION };
      case "status":
        return this.status();
      case "running-tasks":
        return this.runningTasks ?? null;
      case "runtime-identity":
        return this.runtimeIdentity();
      case "stop":
        this.startAcknowledgedLifecycleOperation("stop", () =>
          this.stopInternal("control request"),
        );
        return { stopping: true };
      case "prepare-update":
        return {
          status: this.runningTaskCount ? "blocked" : "ready",
          runningTaskCount: this.runningTaskCount,
        };
      case "apply-update":
        return await this.runLifecycleOperation("update", () =>
          this.applyUpdate(request.force === true),
        );
      case "prepare-uninstall":
        return {
          status: this.runningTaskCount ? "blocked" : "ready",
          runningTaskCount: this.runningTaskCount,
        };
      case "confirm-uninstall":
        if (request.confirmation !== "DELETE")
          throw new Error("Uninstall confirmation must be DELETE");
        // Bug fix: spec requires checking running tasks before uninstall (R2-CLI-10). Previously only prepare-uninstall
        // returned blocked, which no caller consumed, so confirm-uninstall stopped Core and deleted data directly,
        // silently interrupting running tasks. Enforce the guard on the final line of defense and return a structured error while preserving state.
        if (this.runningTaskCount > 0) {
          throw new Error(
            `Cannot uninstall while ${this.runningTaskCount} task(s) are running; stop the server first`,
          );
        }
        log.info("uninstall confirmed, stopping server");
        this.startAcknowledgedLifecycleOperation("uninstall", () => this.stopInternal("uninstall"));
        return { uninstalled: true };
    }
  }

  private runLifecycleOperation<T>(
    kind: LifecycleOperationKind,
    operation: () => Promise<T>,
  ): Promise<T> {
    this.assertLifecycleOperationCanStart(kind);
    const active = this.lifecycleOperation;
    if (active) {
      return active.promise as Promise<T>;
    }
    const promise = Promise.resolve().then(operation);
    this.lifecycleOperation = { kind, promise };
    void promise.then(
      () => {
        if (this.lifecycleOperation?.promise === promise) this.lifecycleOperation = undefined;
      },
      () => {
        if (this.lifecycleOperation?.promise === promise) this.lifecycleOperation = undefined;
      },
    );
    return promise;
  }

  private startAcknowledgedLifecycleOperation(
    kind: LifecycleOperationKind,
    operation: () => Promise<unknown>,
  ): void {
    // Ack-style requests must also check the gate before replying; rejecting in a background Promise would mislead the client
    // into thinking stop/uninstall was accepted while only leaving a conflict in Supervisor logs.
    this.assertLifecycleOperationCanStart(kind);
    const started = this.runLifecycleOperation(kind, async () => {
      // The control response must be written back to the original socket first; closing the control server immediately would deadlock with dispatch.
      await new Promise<void>((resolve) => setImmediate(resolve));
      return await operation();
    });
    void started.catch((error: unknown) => {
      log.error(`lifecycle operation ${kind} failed`, error);
    });
  }

  private assertLifecycleOperationCanStart(kind: LifecycleOperationKind): void {
    const active = this.lifecycleOperation;
    if (!active || (kind === "stop" && active.kind === "stop")) return;
    throw new ControlRequestError(
      "operation-in-progress",
      `Lifecycle operation ${active.kind} is already in progress`,
      true,
    );
  }
}
