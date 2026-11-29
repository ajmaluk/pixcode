import type { PixCodeTaskMode } from "./pixcode-task-types-core.js";
import type { ModelSelection } from "./model-selection.js";
import type { ProviderFamilyDomain } from "./model-provider-family.js";

// ---- Off-Peak Task field type ----
// off_peak_tasks save tasks-index.sqlite.
// It shares the scheduler process and dispatch pipeline with automation, but the data table, message type, and state machine are all independent.
// It is forbidden to add fields to PixCodeAutomation. sqlite column name snake_case, here is the cross-domain camelCase domain type.

/**
 * Six states of client execution state (server access state queued/ready/active/expired/settled is another axis):
 * queued=queued and waiting for the server to be ready; paused=user Pause stops dispatching; running=executing;
 * permission/elicitation waits in a normal session and the aggregate state remains running; completed/failed/cancelled=final state.
 */
export type PixCodeOffPeakTaskStatus =
  | "queued"
  | "paused"
  | "running"
  | "completed"
  | "failed"
  | "cancelled";

/** Final state set: irreversible exit (state machine invariant). */
export const OFF_PEAK_TERMINAL_STATUSES = ["completed", "failed", "cancelled"] as const;

export function isOffPeakTerminalStatus(
  status: PixCodeOffPeakTaskStatus,
): status is "completed" | "failed" | "cancelled" {
  return (OFF_PEAK_TERMINAL_STATUSES as readonly string[]).includes(status);
}

/** Expiration flags are consistent across App/CLI; specific ready/active reasons remain in the original business error code. */
export const OFF_PEAK_TICKET_EXPIRED_MARKER = "off-peak-ticket-expired";

/** The server will decode inactive accounts and running timeouts; both need to be closed by the Host, and the active timeout cannot be missed. */
export function isOffPeakTicketExpiredCode(code: string | number | undefined): boolean {
  return code === "3102" || code === 3102 || code === "3106" || code === 3106;
}

/** Off-Peak Provider has the same identity as the current account Family; tasks are saved with precise selection and will not be silently migrated across families. */
export const OFF_PEAK_PROVIDER_IDS: Readonly<Record<string, string>> = {};

export function resolveOffPeakProviderId(family: ProviderFamilyDomain): string {
  return OFF_PEAK_PROVIDER_IDS[family] ?? `account:${family}-offpeak-idle-plan`;
}

/** The actual Coding Plan form currently available to Off-Peak for the selected connection. */
export type OffPeakCodingPlanKind = "personal" | "team";

/**
 * Desensitized Coding Plan supports boundaries. The renderer only consumes the result and does not read the JWT/API Key.
 * `connection_unavailable` also covers provider missing, disabled, expired and Team runtime key invalidation;
 * In these cases there is no fallback to other cached connections.
 */
export type OffPeakCodingPlanUnsupportedReason =
  | "provider_family_unselected"
  | "provider_family_api_key_mode"
  | "provider_identity_mismatch"
  | "connection_unselected"
  | "start_plan_not_supported"
  | "connection_unavailable"
  | "selection_changed"
  | "jwt_missing";

export type OffPeakCodingPlanSupport =
  | {
      supported: true;
      kind: OffPeakCodingPlanKind;
      providerFamily: ProviderFamilyDomain;
      providerId: string;
    }
  | {
      supported: false;
      reason: OffPeakCodingPlanUnsupportedReason;
    };

/**
 * An instant snapshot of the server's account quota.
 * It is only used to determine whether a new ticket can be created; the actual POST /ticket is still the final admission authority.
 */
export interface OffPeakTakeNumberAvailability {
  canTakeNumber: boolean;
  /** The earliest recovery time given by the server when the number is currently unavailable, in Unix milliseconds. */
  nextTakeAt?: number;
}

export function isOffPeakTicketExpiredError(message: string | undefined): boolean {
  return Boolean(message?.includes(OFF_PEAK_TICKET_EXPIRED_MARKER));
}

/** An idle task: the form is created and the number is queued, and createTask creates a new session when dispatched. */
export interface PixCodeOffPeakTask {
  projectId?: string | null;
  hostId?: string;
  /** The definition is solidified when it is created, and will not be edited later by the virtual project roots. */
  additionalDirectories?: string[];
  /** Local primary key, also used as server task_id (stable, across multiple tickets, D26). */
  offPeakTaskId: string;
  /** The Snowflake ticket_id returned by the server for retrieval; updated every time the number is retrieval (3h expiration/Continue retrieval). */
  serverTicketId?: string;
  /** Form Task title. */
  title: string;
  /** Host conversation taskId; backfilled after successful first dispatch (form: new session; creation within session: first run of bound session), non-empty = has been run. */
  conversationId?: string;
  /**
   * Run session. The form is created and backfilled after the first run; when created within a session, the current session id is written when it is created.
   * The first run resumes the session without creating a new one. Resume/interrupt recovery Resume is used for the same session.
   */
  sessionId?: string;
  /** Bind the current title of the session (when list is used, it is queried from tasks-index, read-only derived, not dropped into the library). */
  sessionTitle?: string;
  /** Form Instructions. */
  prompt: string;
  /** All four levels of permissions are open, mapping the existing PixCodeTaskMode, and the default is "default" (Ask for approval). */
  permissionMode: PixCodeTaskMode;
  /**
   * Create structured Submission selections that are fixed when accepted.
   *
   * Old database records may only have model/thought_level, which is temporarily empty when reading; such tasks must be reserved for users
   * Fixed, but cannot enter scheduling until complete Selection is replenished.
   */
  modelSelection?: ModelSelection;
  /** Read-only diagnostic fact when Selection cannot be reliably restored from old records. */
  modelSelectionIssue?: {
    code: "repair-required";
    legacyModelId?: string;
    legacyReasoningLevel?: string;
  };
  /** workspaceIdentity?.trim() || workspacePath */
  workspaceKey: string;
  workspacePath: string;
  workspaceIdentity?: string;
  status: PixCodeOffPeakTaskStatus;
  /** FIFO order basis (the authoritative order of the server is determined by the order of numbers, and is only used for local display/distribution ordering). */
  queuedAt: number;
  startedAt?: number;
  endedAt?: number;
  failureReason?: string;
  /** Complete notification and status bar display; reuse existing task diff backfill. */
  filesChanged?: number;
  /** Final write-off server ack time; undefined = not written off, outbox will be reported later. */
  settledAt?: number;
  /**
   * The time the user deleted the local History row.
   * only control History Visibility, no deletion task/session, nor clear any execution fields.
   */
  historyDeletedAt?: number;
  // -- Server-side synchronization snapshot (host offPeakTaskSync write / scheduler cross-process read) --
  /** Number pickup success time (POST /ticket ack); undefined = number not taken. */
  registeredAt?: number;
  /** Server ready (coarse valve): true = low-peak window open + queued, scheduler can claim and distribute. */
  schedulable?: boolean;
  /** Queuing position, UI "#N in queue". */
  queuePosition?: number;
  /** The next polling time (the interval is issued by the server next_poll_after). */
  nextPollAt?: number;
  createdAt: number;
  updatedAt: number;
}

/** Input parameters for creating idle tasks (the workspace is injected from the context by the caller; the number is taken first in the service layer, and it is dropped into the library after success). */
export interface PixCodeOffPeakTaskCreateParams {
  projectId?: string | null;
  hostId?: string;
  /** The definition is solidified when it is created, and will not be edited later by the virtual project roots. */
  additionalDirectories?: string[];
  title: string;
  prompt: string;
  permissionMode: PixCodeTaskMode;
  modelSelection: ModelSelection;
  workspacePath: string;
  workspaceIdentity?: string;
  /** In-session creation: Bind the session where it was created, and run the resume of the session first (aligned with CronCreate targetTaskId). Form creation is not transmitted. */
  boundSessionId?: string;
}

/** Create a stable ticket state returned by the boundary; the same value as the server ticket state, but does not expose the server ticket ID. */
export type OffPeakTaskTicketInitialState =
  | "queued"
  | "ready"
  | "active"
  | "expired"
  | "settled"
  | "not_found";

export type OffPeakTaskCreateFailureStage =
  | "client_validation"
  | "ticket_request"
  | "local_persist";

export type OffPeakTaskCreateErrorCategory =
  | "client_validation"
  | "eligibility_3101"
  | "quota_3103"
  | "network"
  | "invalid_response"
  | "local_persist"
  | "unknown";

/**
 * Create a discriminative union for RPC. In case of failure, only stable classification/business codes are retained, and raw errors or response bodies are prohibited from being passed through RPC.
 * providerName has been narrowed to an explicit safe hostname on the Host side, and the complete URL is not allowed to be passed.
 */
export type OffPeakTaskCreateResult =
  | {
      ok: true;
      task: PixCodeOffPeakTask;
      ticketInitialState: OffPeakTaskTicketInitialState;
      queuePosition?: number;
      providerName: string;
    }
  | {
      ok: false;
      failureStage: OffPeakTaskCreateFailureStage;
      errorCategory: OffPeakTaskCreateErrorCategory;
      errorCode: string;
      providerName: string;
    };
