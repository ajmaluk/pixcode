import { SOURCE_SERVER_STOP_FAILED_ERROR_CODE } from "@pixcode/shared";
import { SERVER_STOP_WAIT_TIMEOUT_MS, type ServerStatus } from "../contracts.js";
import { isControlEndpointUnavailable, requestControl } from "../ipc/controlClient.js";
import { DataRootLock } from "./lock.js";
import type { ServerLayout } from "./paths.js";
import { readPersistedStatusDetailed } from "./statusSnapshot.js";
import { describeLockInspection } from "./uninstallGuard.js";

/**
 * `stop-failed` written to the status snapshot: Supervisor failed to stop Core and continues holding the lock without stopping on its own.
 * The failure fact comes from the status file rather than a control reply, so it does not borrow `ControlRequestError`;
 * `code` is still the public error code, which the CLI top level reads structurally and outputs as-is to Desktop.
 */
class ServerStopFailedError extends Error {
  public readonly code = SOURCE_SERVER_STOP_FAILED_ERROR_CODE;

  public constructor(lastExitReason: string | null) {
    super(`Server stop failed${lastExitReason ? `: ${lastExitReason}` : ""}`);
    this.name = "ServerStopFailedError";
  }
}

/** Whether the snapshot indicates Supervisor has finished stopping; `uninstalled` is the stopped state during uninstall. */
export function isStoppedServerStatus(status: ServerStatus | null | undefined): boolean {
  return status?.state === "stopped" || status?.state === "uninstalled";
}

export async function waitForServerStopped(
  layout: ServerLayout,
  minUpdatedAt = 0,
  requireFreshSnapshot = false,
): Promise<void> {
  // Bug reason: the old 6s limit was shorter than Supervisor's 5s grace + kill wait; when Core took the SIGKILL path,
  // Supervisor still reached `stopped` normally, yet the waiter timed out first and update handoff falsely reported failure.
  const deadline = Date.now() + SERVER_STOP_WAIT_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const persisted = await readPersistedStatusDetailed(layout);
    if (persisted.state === "invalid" || persisted.state === "unreadable") {
      throw new Error("Cannot verify Server shutdown status");
    }
    const lockInspection = await new DataRootLock(layout.lockFile).inspect();
    if (lockInspection.state === "invalid" || lockInspection.state === "unreadable") {
      throw new Error(`Cannot verify Server shutdown (${describeLockInspection(lockInspection)})`);
    }
    const lockReleased = lockInspection.state === "missing" || lockInspection.state === "stale";
    const stopped = isStoppedServerStatus(persisted.status);
    const freshSnapshot = persisted.status !== null && persisted.status.updatedAt > minUpdatedAt;
    // A `stop-failed` written after this stop began is terminal: Supervisor continues holding the lock and will not stop on its own;
    // continuing to poll would only drag an explicit failure into a 20s timeout.
    if (requireFreshSnapshot && freshSnapshot && persisted.status?.state === "stop-failed") {
      throw new ServerStopFailedError(persisted.status.lastExitReason);
    }
    // `stopped` is persisted before `lock.release()`, so a stale `stopped` snapshot cannot authorize registering a new service immediately.
    // Migrations must confirm both a fresh snapshot and lock release; only offline uninstall with no snapshot may proceed on missing lock alone.
    if (
      lockReleased &&
      ((stopped && (!requireFreshSnapshot || freshSnapshot)) ||
        (!requireFreshSnapshot && persisted.state === "missing"))
    )
      return;
    await new Promise<void>((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for Server shutdown (${layout.statusFile})`);
}

/**
 * Duplicate-stop fallback when control is unreachable; single implementation in CLI (shared by ack-style `stop` and stop-wait).
 *
 * Supervisor teardown order is "persist stopped -> close control -> release lock". When control is unreachable and the snapshot is already
 * stopped/uninstalled, another stop has finished or is finishing, so a missing socket must not report a duplicate stop as a failure.
 * Returns the current snapshot, or null if missing (status was never written). Rethrows the control error in all other cases.
 */
export async function readStatusForStopWithoutControl(
  layout: ServerLayout,
  controlError: unknown,
): Promise<ServerStatus | null> {
  if (!isControlEndpointUnavailable(controlError)) throw controlError;
  const persisted = await readPersistedStatusDetailed(layout);
  if (persisted.state === "invalid" || persisted.state === "unreadable") throw controlError;
  if (persisted.status !== null && !isStoppedServerStatus(persisted.status)) throw controlError;
  return persisted.status;
}

/**
 * Stops an existing Supervisor and waits for shutdown to complete; the single "stop and wait" implementation in CLI.
 *
 * Reads pre-stop status as baseline -> missing or stale lock means already stopped -> sends `stop` over control ->
 * waits until the data-root lock is released and status is a `stopped` snapshot newer than baseline. `operation` is only for error messages.
 */
export async function stopSupervisorAndWait(
  layout: ServerLayout,
  operation: string,
): Promise<void> {
  const persisted = await readPersistedStatusDetailed(layout);
  if (persisted.state === "invalid" || persisted.state === "unreadable") {
    throw new Error(`Cannot verify Server status before ${operation}`);
  }
  const baselineUpdatedAt = persisted.status?.updatedAt ?? 0;
  const lockInspection = await new DataRootLock(layout.lockFile).inspect();
  if (lockInspection.state === "invalid" || lockInspection.state === "unreadable") {
    throw new Error(
      `Cannot verify Server lock before ${operation} (${describeLockInspection(lockInspection)})`,
    );
  }
  // Without a live lock holder there is no Supervisor to stop; any leftover control socket will be cleaned up by the next Supervisor.
  if (lockInspection.state === "missing" || lockInspection.state === "stale") return;
  try {
    await requestControl(layout.controlEndpoint, { command: "stop" });
  } catch (error) {
    // Lock held by a live process with no snapshot means Supervisor is still in initial startup (acquires lock, then listens control, then writes status),
    // not a finishing stop; fail with the original control error. When another stop is finishing, just wait for lock release.
    if ((await readStatusForStopWithoutControl(layout, error)) === null) throw error;
    await waitForServerStopped(layout);
    return;
  }
  await waitForServerStopped(layout, baselineUpdatedAt, true);
}
