import { z } from "zod";

export const SOURCE_SERVER_INSTALL_REQUIRED_ERROR_CODE = "source-server-install-required" as const;
export const SOURCE_SERVER_UPGRADE_REQUIRED_ERROR_CODE = "source-server-upgrade-required" as const;
export const SOURCE_SERVER_UPDATE_RUNNING_TASKS_ERROR_CODE =
  "source-server-update-running-tasks" as const;
export const SOURCE_SERVER_DOWNGRADE_UNCONFIRMED_ERROR_CODE =
  "source-server-downgrade-unconfirmed" as const;
/** Update in progress on the same device; this connection is rejected before writing state or logs and can be retried after update completes (R3 §6.3). */
export const SOURCE_SERVER_UPDATE_IN_PROGRESS_ERROR_CODE =
  "source-server-update-in-progress" as const;
export const WORKSPACE_TASK_IDENTITY_CONFLICT_ERROR_CODE =
  "workspace-task-identity-conflict" as const;
export const WORKSPACE_CONFIG_FILE_CONFLICT_ERROR_CODE = "workspace-config-file-conflict" as const;
export const WORKSPACE_MIGRATION_PLAN_DIVERGED_ERROR_CODE =
  "workspace-migration-plan-diverged" as const;
export const WORKSPACE_SESSION_GENERATION_CHANGED_ERROR_CODE =
  "workspace-session-generation-changed" as const;
export const REMOTE_BIND_CANCELED_ERROR_CODE = "remote-bind-canceled" as const;
export const REMOTE_WORKSPACE_BIND_SESSION_MISSING_ERROR_CODE =
  "remote-workspace-bind-session-missing" as const;
export const REMOTE_WORKSPACE_DIRECTORY_UNAVAILABLE_ERROR_CODE =
  "remote-workspace-directory-unavailable" as const;
/** Remote project directory read timed out without a response; the directory itself is not necessarily unavailable and can be retried. */
export const REMOTE_WORKSPACE_DIRECTORY_UNRESPONSIVE_ERROR_CODE =
  "remote-workspace-directory-unresponsive" as const;
/**
 * Deadline for opening a remote project directory (listing + identity registration); timeout reports
 * REMOTE_WORKSPACE_DIRECTORY_UNRESPONSIVE_ERROR_CODE. Main's bind fallback must be later than this.
 */
export const REMOTE_WORKSPACE_PREPARATION_TIMEOUT_MS = 30_000;
export const REMOTE_RECOVERY_BUDGET_EXHAUSTED_ERROR_CODE =
  "remote-recovery-budget-exhausted" as const;
export const SOURCE_SERVER_IDENTITY_CHANGE_PENDING_ERROR_CODE =
  "source-server-identity-change-pending" as const;
export const SOURCE_SERVER_REMOVE_CALLBACK_MISSING_ERROR_CODE =
  "source-server-remove-callback-missing" as const;
export const SOURCE_SERVER_REMOVE_CALLBACK_FAILED_ERROR_CODE =
  "source-server-remove-callback-failed" as const;
export const SOURCE_SERVER_REMOVE_PERSIST_FAILED_ERROR_CODE =
  "source-server-remove-persist-failed" as const;
/** Remote Supervisor failed to stop Core and entered stop-failed while still holding the data-root lock (R2 §8.1). */
export const SOURCE_SERVER_STOP_FAILED_ERROR_CODE = "source-server-stop-failed" as const;
/** Remote Supervisor did not respond within the control timeout; CLI does not force-kill it (R2 §8.1). */
export const SOURCE_SERVER_CONTROL_UNRESPONSIVE_ERROR_CODE =
  "source-server-control-unresponsive" as const;

export const PUBLIC_PIXCODE_ERROR_CODES = [
  "remote-authentication-failed",
  // Server requires interactive verification after password (e.g., OTP); currently only password, private key, and SSH agent are supported.
  "remote-authentication-unsupported",
  "remote-host-unreachable",
  "remote-connection-timeout",
  "remote-host-not-found",
  "remote-host-key-changed",
  "remote-download-failed",
  "remote-upload-failed",
  "remote-preflight-failed",
  "remote-install-failed",
  "remote-space-insufficient",
  "remote-permission-denied",
  // Remote OS or architecture is unsupported (Windows native host, non-x64/arm64); neither retry nor direct download will help.
  "remote-platform-unsupported",
  "remote-connection-canceled",
  "remote-connection-unknown",
  SOURCE_SERVER_INSTALL_REQUIRED_ERROR_CODE,
  SOURCE_SERVER_UPGRADE_REQUIRED_ERROR_CODE,
  SOURCE_SERVER_UPDATE_RUNNING_TASKS_ERROR_CODE,
  SOURCE_SERVER_DOWNGRADE_UNCONFIRMED_ERROR_CODE,
  SOURCE_SERVER_UPDATE_IN_PROGRESS_ERROR_CODE,
  WORKSPACE_TASK_IDENTITY_CONFLICT_ERROR_CODE,
  WORKSPACE_CONFIG_FILE_CONFLICT_ERROR_CODE,
  WORKSPACE_MIGRATION_PLAN_DIVERGED_ERROR_CODE,
  WORKSPACE_SESSION_GENERATION_CHANGED_ERROR_CODE,
  REMOTE_BIND_CANCELED_ERROR_CODE,
  REMOTE_WORKSPACE_BIND_SESSION_MISSING_ERROR_CODE,
  REMOTE_WORKSPACE_DIRECTORY_UNAVAILABLE_ERROR_CODE,
  REMOTE_WORKSPACE_DIRECTORY_UNRESPONSIVE_ERROR_CODE,
  REMOTE_RECOVERY_BUDGET_EXHAUSTED_ERROR_CODE,
  SOURCE_SERVER_IDENTITY_CHANGE_PENDING_ERROR_CODE,
  SOURCE_SERVER_REMOVE_CALLBACK_MISSING_ERROR_CODE,
  SOURCE_SERVER_REMOVE_CALLBACK_FAILED_ERROR_CODE,
  SOURCE_SERVER_REMOVE_PERSIST_FAILED_ERROR_CODE,
  SOURCE_SERVER_STOP_FAILED_ERROR_CODE,
  SOURCE_SERVER_CONTROL_UNRESPONSIVE_ERROR_CODE,
] as const;

export type PublicPixCodeErrorCode = (typeof PUBLIC_PIXCODE_ERROR_CODES)[number];

export const publicPixCodeErrorCodeSchema = z.enum(PUBLIC_PIXCODE_ERROR_CODES);

const publicPixCodeErrorCodeSet = new Set<string>(PUBLIC_PIXCODE_ERROR_CODES);

export function isPublicPixCodeErrorCode(value: unknown): value is PublicPixCodeErrorCode {
  return typeof value === "string" && publicPixCodeErrorCodeSet.has(value);
}
