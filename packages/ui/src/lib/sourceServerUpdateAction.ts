import {
  compareSemverVersions,
  SOURCE_SERVER_LIFECYCLE_CONTROL_MIN_VERSION,
  SOURCE_SERVER_UPDATE_RUNNING_TASKS_ERROR_CODE,
} from "@pixcode/shared";
import type {
  SourceServerConnectionStateSnapshot,
  SourceServerManagementSnapshot,
  SourceServerRunningTask,
  SourceServerRunningTasksResult,
  SourceServerUpdateTarget,
} from "@pixcode/shared";
import type { ISourceServerManagementService } from "@pixcode/services";
import type { RemoteConnectionStatus } from "@/lib/remoteConnectionPresentation.js";
import { logger } from "@/logger.js";

function getErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== "object" || !("code" in error)) return undefined;
  return typeof error.code === "string" ? error.code : undefined;
}

/** Management error code when the Host cannot silently obtain connection credentials (for example, the SSH password is not saved and the device is offline). */
export function isSourceServerCredentialsRequiredError(error: unknown): boolean {
  return getErrorCode(error) === "credentials-required";
}

export type SourceServerLifecycleActionAvailability =
  | { visible: false }
  | { visible: true; enabled: boolean; requiresRemoteUpdate: boolean };

/**
 * Available states (RDLC-01) shared by remote service life cycle operations (restart and stop) in the device card "More":
 * Hide when processing (five-state pending) is required; disable and prompt for update when the remote version of the latest handshake is lower than the first supported version or is unknown;
 * Disabled when connecting, updating, or the device is performing other operations; available when connected, not connected, or failed to connect.
 */
export function resolveSourceServerLifecycleActionAvailability(input: {
  status: RemoteConnectionStatus;
  deviceBusy: boolean;
  lastSeenVersion?: string;
}): SourceServerLifecycleActionAvailability {
  if (input.status === "pending") return { visible: false };
  // Testing capabilities without issuing commands: The old CLI will transfer unknown commands to the TUI and get stuck, or treat `stop --wait` as an ack-type stop.
  const comparison = input.lastSeenVersion
    ? compareSemverVersions(input.lastSeenVersion, SOURCE_SERVER_LIFECYCLE_CONTROL_MIN_VERSION)
    : null;
  const requiresRemoteUpdate = comparison === null || comparison < 0;
  return {
    visible: true,
    requiresRemoteUpdate,
    enabled: !requiresRemoteUpdate && !input.deviceBusy && input.status !== "connecting",
  };
}

export type SourceServerReinstallAvailability =
  | { visible: false }
  | { visible: true; enabled: boolean };

/**
 * The available status of "Reinstall Remote Service" (RDRI-01), the device card "More", the device card error bar and the connection wizard failure page are shared.
 * Reinstallation is performed by the CLI in the local archive and does not rely on remote control commands, so there is no minimum remote version threshold.
 * Needs to be processed (five states pending) and hidden when uninstalled: the former has its own main operation, and the main operation of the latter is "reinstall and connect".
 * Hide when the remote version of the latest handshake is higher than the local version: the same entry is actually downgraded, and downgrade only requires existing confirmation; the real interception is still responsible for the downgrade guard of the remote CLI.
 */
export function resolveSourceServerReinstallAvailability(input: {
  status: RemoteConnectionStatus;
  deviceBusy: boolean;
  installState?: "installed" | "uninstalled";
  lastSeenVersion?: string;
  localVersion: string;
}): SourceServerReinstallAvailability {
  if (input.status === "pending" || input.installState === "uninstalled") return { visible: false };
  const comparison = input.lastSeenVersion
    ? compareSemverVersions(input.lastSeenVersion, input.localVersion)
    : null;
  if (comparison !== null && comparison > 0) return { visible: false };
  return { visible: true, enabled: !input.deviceBusy && input.status !== "connecting" };
}

/** The reinstallation confirmation shared by the device card and the connection wizard; it is not a destructive operation, and running tasks are handled separately by the mandatory confirmation of the update chain. */
export function getSourceServerReinstallConfirmation(input: {
  source: string;
  version: string;
  formatMessage: (descriptor: { id: string }, values?: Record<string, string>) => string;
}) {
  return {
    title: input.formatMessage({ id: "settings.source.reinstallRemoteServiceTitle" }),
    description: input.formatMessage(
      { id: "settings.source.reinstallRemoteServiceDescription" },
      { source: input.source, version: input.version.replace(/^v/iu, "") },
    ),
    confirmLabel: input.formatMessage({ id: "settings.source.reinstallRemoteServiceConfirm" }),
    intent: "source-server-reinstall",
  };
}

export async function runSourceServerUpdate(options: {
  management: ISourceServerManagementService;
  profileId: string;
  expectedTarget?: SourceServerUpdateTarget;
  /** Users have confirmed switching newer remotes to the native Desktop version. */
  allowDowngrade?: boolean;
  confirmForce: () => Promise<boolean>;
}): Promise<SourceServerManagementSnapshot | null> {
  const request = {
    profileId: options.profileId,
    ...(options.expectedTarget ? { expectedTarget: options.expectedTarget } : {}),
  };
  const intent = options.allowDowngrade ? { allowDowngrade: true } : {};
  try {
    return await options.management.updateSource({ ...request, force: false, ...intent });
  } catch (error) {
    if (getErrorCode(error) !== SOURCE_SERVER_UPDATE_RUNNING_TASKS_ERROR_CODE) {
      throw error;
    }
    // Bug reason: The version required used to be directly equivalent to force update, which would bypass the running Task guard.
    // Force=true can only be sent after being rejected by guard first and then explicitly confirmed by the user to interrupt.
    if (!(await options.confirmForce())) return null;
    return await options.management.updateSource({ ...request, force: true, ...intent });
  }
}

/** Secondary confirmation of downgrade shared by wizard and device card; version is taken from Host snapshot, Renderer does not compare by itself. */
export function getSourceServerDowngradeConfirmation(
  state: Pick<SourceServerConnectionStateSnapshot, "currentVersion" | "availableVersion">,
  formatMessage: (descriptor: { id: string }, values?: Record<string, string>) => string,
) {
  const values = {
    version: state.currentVersion?.replace(/^v/iu, "") ?? "",
    current: state.availableVersion?.replace(/^v/iu, "") ?? "",
  };
  return {
    title: formatMessage({ id: "remote.downgradeConfirmTitle" }, values),
    description: formatMessage({ id: "remote.downgradeConfirmDescription" }, values),
    confirmLabel: formatMessage({ id: "remote.downgradeConfirm" }),
    cancelLabel: formatMessage({ id: "common.cancel" }),
  };
}

/** Guard reads Host's active projection after rejection; explicitly informs the list that the list is unavailable when the old remote does not support it. */
export async function getSourceServerForceUpdateDescription(
  management: ISourceServerManagementService,
  profileId: string,
  formatMessage: (id: string) => string,
): Promise<string> {
  const snapshot = await management.getSnapshot();
  const tasks = snapshot.states.find((state) => state.profileId === profileId)?.runningTasks;
  return (
    formatMessage("settings.source.forceUpdateDescription") +
    "\n\n" +
    (tasks?.length
      ? formatSourceServerRunningTasks(tasks)
      : formatMessage("remote.runningTasksUnavailable"))
  );
}

/** Display of the running task list (commonly used for forced updates and stopping/restarting remote services): each line `sessionId — workspacePath`. */
export function formatSourceServerRunningTasks(tasks: readonly SourceServerRunningTask[]): string {
  return tasks.map((task) => `${task.sessionId} — ${task.workspacePath}`).join("\n");
}

/**
 * Read running tasks on device before stopping/restarting confirmation (RDLC-01). If the credentials cannot be obtained silently, it is thrown as is, and will be supplemented by the caller.
 * Credentials are prompted and confirmation is not opened; other read failures cannot be regarded as "no tasks", and the list is unavailable to continue confirmation.
 */
export async function readSourceServerRunningTasksForConfirmation(
  management: ISourceServerManagementService,
  sourceServerId: string,
): Promise<SourceServerRunningTasksResult> {
  try {
    return await management.getSourceRunningTasks(sourceServerId);
  } catch (error) {
    if (isSourceServerCredentialsRequiredError(error)) throw error;
    logger.warn(
      "[SourceServerLifecycle] running tasks read failed; showing the list as unavailable",
      {
        sourceServerId,
        error: error instanceof Error ? error.message : String(error),
      },
    );
    return { available: false };
  }
}

/**
 * Danger confirmation instructions (RDLC-01) for stopping/restarting remote services, in order: interruption instructions; task list (when unavailable, the device is not provided,
 * When empty, it means there is no running task); PixCode on other computers may restart the remote service; only stop and "automatically reconnect on startup"
 * When enabled, the remote service will be restarted next time PixCode is opened.
 */
export function getRemoteServiceLifecycleDescription(input: {
  action: "restart" | "stop";
  runningTasks: SourceServerRunningTasksResult;
  startupAutoReconnect: boolean;
  formatMessage: (id: string) => string;
}): string {
  const { runningTasks, formatMessage } = input;
  const taskSection = !runningTasks.available
    ? formatMessage("settings.source.remoteServiceRunningTasksUnavailable")
    : runningTasks.tasks.length > 0
      ? formatSourceServerRunningTasks(runningTasks.tasks)
      : formatMessage("settings.source.remoteServiceNoRunningTasks");
  return [
    formatMessage("settings.source.remoteServiceInterruptionDescription"),
    taskSection,
    formatMessage("settings.source.remoteServiceOtherClientsNotice"),
    ...(input.action === "stop" && input.startupAutoReconnect
      ? [formatMessage("settings.source.stopRemoteServiceStartupReconnectNotice")]
      : []),
  ].join("\n\n");
}
