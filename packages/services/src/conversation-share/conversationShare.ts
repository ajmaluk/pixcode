/* oxlint-disable eslint(max-lines) -- Share's error/preflight public contract and cross-RPC desensitization rules must be kept at the same boundary to avoid UI, Host and API drifting separately. */
import type {
  ConversationShareAccessMode,
  ConversationShareCapabilities,
  ConversationShareContinuation,
  ConversationShareManagedItem,
  ConversationShareManagedList,
  ConversationSharePreview,
  ConversationShareRecord,
  ConversationShareRejection,
  ConversationShareTtlOptions,
  Locale,
} from "@pixcode/shared";
import { conversationShareRejectionSchema, ServiceChannels } from "@pixcode/shared";
import type { WireConversationRow } from "@pixcode/shared/pixcode-protocol-v4";
import { Event as RpcEvent, type Event } from "@pixcode/rpc";

import { createServiceDescriptor } from "../descriptors.js";
import type { ConversationShareClientErrorKind } from "./conversationShareHttpClient.js";

export type ConversationShareSelection =
  | { kind: "all" }
  | { kind: "productTurns"; productTurnIds: string[] }
  | { kind: "rowAnchors"; rowIds: number[] };

export interface PublishTextConversationInput {
  workspacePath: string;
  workspaceIdentity?: string;
  remoteSessionId?: string;
  sessionId: string;
  title: string;
  accessMode: ConversationShareAccessMode;
  /** The sharing validity period; when omitted, the server default value is used. Must fall within the range of ttlOptions returned by preflight. */
  ttlMs?: number;
  selection: ConversationShareSelection;
  clientRequestId: string;
  disclosureAcceptedAt: number;
  /** Interface language; determines whether the returned share_url falls on the Chinese or English site. By default, the link issued by the server is not rewritten. */
  locale?: Locale;
}

export interface ConversationSharePreflightInput {
  workspacePath: string;
  workspaceIdentity?: string;
  remoteSessionId?: string;
  sessionId: string;
  selection: ConversationShareSelection;
}

export interface ConversationShareAllowedArtifact {
  type: string;
  extensions: readonly string[];
  mimeTypes: readonly string[];
  displayName?: string;
}

export interface ConversationShareTurnPreflightResult {
  /** Number of public rows converted; can be re-aggregated on a per-round basis when selections change, capacity error without caching the entire set of selected items. */
  rowBudget?: { count: number; limit: number };
  /**
   * Files to be uploaded in this round (opaque deduplication key + number of bytes). The maximum number and total size are constraints for the entire set of selected items.
   * The UI will deduplicate the currently selected key and then recalculate it, and will not be cached as a blocking item for a certain round.
   */
  artifactBudget?: {
    items: readonly { key: string; bytes: number }[];
    countLimit: number;
    bytesLimit: number;
  };
  productTurnId: string;
  turnFingerprint?: string;
  blockingIssues: readonly ConversationShareFailureIssue[];
  skippableWarnings: readonly ConversationShareFailureIssue[];
  deferredIssues: readonly ConversationShareFailureIssue[];
}

export interface ConversationSharePreflightResult {
  revision: number;
  logEpoch: string;
  capabilitiesFingerprint: string;
  blockingIssues: readonly ConversationShareFailureIssue[];
  skippableWarnings: readonly ConversationShareFailureIssue[];
  deferredIssues: readonly ConversationShareFailureIssue[];
  supportedArtifactTypes: readonly ConversationShareAllowedArtifact[];
  /** The validity period declared by the publisher's server; if omitted if not declared, the UI will not display the validity period selection. */
  ttlOptions?: ConversationShareTtlOptions;
  turnResults: readonly ConversationShareTurnPreflightResult[];
}

export type ConversationShareServiceErrorKind =
  | ConversationShareClientErrorKind
  | "artifact_protocol_not_ready"
  | "connection_unavailable"
  | "invalid_selection"
  | "safety_check_timeout";

export type ConversationShareFailureReasonCode =
  | "running_turn"
  | "streaming_row"
  | "active_tool_call"
  | "active_subagent"
  | "input_attachment"
  | "input_attachment_unavailable"
  | "inline_tool_image"
  | "unsupported_timeline"
  | "unsafe_url"
  | "missing_product_turn"
  | "invalid_selection"
  | "artifact_type_not_allowed"
  | "artifact_extension_missing"
  | "artifact_outside_workspace"
  | "artifact_changed"
  | "content_unavailable"
  | "artifact_read_failed"
  // Known capacity exceeds limit: The actual size of the attachment exceeds the server's max_artifact_bytes or the channel's transport limit.
  // Unlike artifact_read_failed (indeterminate), it blocks definitely during the selection phase.
  | "artifact_size_limit"
  | "artifact_manifest"
  | "payload_limit"
  | "no_shareable_content"
  | "stale_conversation"
  | "artifact_protocol_not_ready"
  | "invalid_conversation";

export type ConversationShareFailureIssueCode =
  | "authentication_required"
  | "network"
  | "service_unavailable"
  | "rate_limited"
  | "feature_disabled"
  | "connection_unavailable"
  | "invalid_contract"
  | "disclosure_required"
  | ConversationShareFailureReasonCode
  | "rows_limit"
  | "artifact_count_limit"
  | "artifact_total_size_limit"
  | "payload_size_limit"
  | "upload_incomplete"
  // The following is mapped from the server-side rejected rules (see conversationShareServerRejection.ts).
  | "unsupported_content"
  | "artifact_type_rejected"
  | "artifact_format_mismatch"
  | "artifact_dimensions_exceeded"
  | "artifact_corrupted"
  | "artifact_encoding_invalid"
  | "artifact_upload_rejected"
  | "artifact_upload_missing"
  | "content_blocks_limit"
  | "preparation_stale"
  | "conversation_safety_rejected"
  | "artifact_safety_rejected"
  | "unknown";

export interface ConversationShareFailureIssue {
  code: ConversationShareFailureIssueCode;
  scope: "conversation" | "turn" | "artifact" | "transport";
  rowId?: number;
  turnOrdinal?: number;
  /**
   * The product turn identity to which the problem belongs.
   *
   * The UI's "Deselect this turn" used turnOrdinal to index its own per-query list.
   * And turnOrdinal is the sequence number of the service according to all turnHeader numbers. The two sets of numbers include the system context wheel.
   * Or multiple steer queries must be misaligned in the session, resulting in cancellation to other rounds. Round positioning must be based on identity,
   * turnOrdinal is only used to display copy.
   */
  productTurnId?: string;
  artifactDisplayName?: string;
  artifactType?: string;
  extension?: string;
  mimeType?: string;
  actual?: number;
  limit?: number;
  retryAfterMs?: number;
  phase?: ConversationSharePublishProgress["phase"] | "downloading" | "installing" | "committing";
  allowedFormats?: readonly string[];
  allowedArtifacts?: readonly ConversationShareAllowedArtifact[];
  availability?:
    | "not_found"
    | "permission_denied"
    | "connection_unavailable"
    | "changed"
    | "unknown";
}

export type ConversationShareFailureDiagnosticValue = string | number | boolean;
export type ConversationShareFailureDiagnostics = Readonly<
  Record<string, ConversationShareFailureDiagnosticValue>
>;

function inferFailureReasonCode(message: string): ConversationShareFailureReasonCode {
  if (/Running turns/iu.test(message)) return "running_turn";
  if (/Streaming rows/iu.test(message)) return "streaming_row";
  if (/Active tool calls/iu.test(message)) return "active_tool_call";
  if (/Active subagents|subagent detail/iu.test(message)) return "active_subagent";
  if (/attachments?|public input contains local write identity/iu.test(message)) {
    return "input_attachment";
  }
  if (/Inline tool images/iu.test(message)) return "inline_tool_image";
  if (/Timeline|fork|checkpoint|summary references/iu.test(message)) {
    return "unsupported_timeline";
  }
  if (/Local and inline URLs/iu.test(message)) return "unsafe_url";
  if (/missing its product turn|product turn identity/iu.test(message)) {
    return "missing_product_turn";
  }
  if (/Selected product turns|selected row|selection/iu.test(message)) {
    return "invalid_selection";
  }
  if (/not allowed by server capabilities/iu.test(message)) return "artifact_type_not_allowed";
  if (/extension is missing/iu.test(message)) return "artifact_extension_missing";
  if (/outside the workspace/iu.test(message)) return "artifact_outside_workspace";
  if (/changed after|file changed|size\/mtime/iu.test(message)) return "artifact_changed";
  // The bottom line for local/remote artifact sources is "artifact cannot be read",
  // The old regular expression only covers ended|source|chunk|readable, and read failure is therefore misjudged as invalid_conversation.
  if (/artifact (?:ended|source|chunk|readable|cannot be read)/iu.test(message)) {
    return "artifact_read_failed";
  }
  if (/artifact (?:identifiers|manifest|acknowledgement|missing)/iu.test(message)) {
    return "artifact_manifest";
  }
  if (/payload|too many rows|too many artifacts/iu.test(message)) return "payload_limit";
  return "invalid_conversation";
}

export interface ConversationShareFailureDetails {
  requestId?: string;
  clientRequestId?: string;
  status?: number;
  code?: number;
  reasonCode?: ConversationShareFailureReasonCode;
  diagnostics?: ConversationShareFailureDiagnostics;
  issues?: readonly ConversationShareFailureIssue[];
  issueCount?: number;
  omittedIssueCount?: number;
  /** The structured coordinates rejected by the server have been verified by the shared schema length limit; enter the error details popup as is. */
  rejection?: ConversationShareRejection;
  /** Low-level errors used only for host-side diagnostics; never enter details sent to the Renderer. */
  cause?: unknown;
}

const SAFE_FAILURE_DIAGNOSTIC_KEYS = new Set([
  "rowKind",
  "rowId",
  "field",
  "artifactType",
  "extension",
  "phase",
  "expectedBytes",
  "actualBytes",
  "errno",
]);

const MAX_FAILURE_ISSUES = 5;

function sanitizeFailureIssue(
  issue: ConversationShareFailureIssue,
): ConversationShareFailureIssue | null {
  const safeString = (value: string | undefined): string | undefined =>
    value && value.length <= 128 && !/[\\/]|:\/\//u.test(value) ? value : undefined;
  const safeMimeType = (value: string | undefined): string | undefined =>
    value && value.length <= 128 && /^[A-Za-z0-9.+-]+\/[A-Za-z0-9.+-]+$/u.test(value)
      ? value
      : undefined;
  const artifactDisplayName = issue.artifactDisplayName?.trim();
  // When displayName contains path/URL or is too long, the entire issue returns null and will be filtered - the desensitization target is
  // Don't reveal the path, rather than throwing away the entire diagnostic information. Instead, only this field is stripped, and positioning information such as code/scope is retained.
  const safeArtifactDisplayName =
    artifactDisplayName &&
    artifactDisplayName.length <= 128 &&
    !/[\\/]|:\/\//u.test(artifactDisplayName)
      ? artifactDisplayName
      : undefined;
  const allowedFormats = issue.allowedFormats
    ?.map((value) => value.trim())
    .filter((value) => value.length > 0 && value.length <= 128 && !/[\\/]|:\/\//u.test(value));
  const allowedArtifacts = issue.allowedArtifacts
    ?.map((artifact) => ({
      type: artifact.type.trim(),
      extensions: artifact.extensions
        .map((extension) => extension.trim().replace(/^\./u, ""))
        .filter((extension) => extension.length > 0 && extension.length <= 32),
      mimeTypes: artifact.mimeTypes
        .map((mimeType) => mimeType.trim().toLowerCase())
        .filter((mimeType) => /^[A-Za-z0-9.+-]+\/[A-Za-z0-9.+-]+$/u.test(mimeType)),
      ...(artifact.displayName &&
      artifact.displayName.length <= 64 &&
      !/[\\/]|:\/\//u.test(artifact.displayName)
        ? { displayName: artifact.displayName.trim() }
        : {}),
    }))
    .filter(
      (artifact) =>
        artifact.type.length > 0 &&
        !/[\\/]|:\/\//u.test(artifact.type) &&
        artifact.extensions.length > 0,
    );
  return {
    code: issue.code,
    scope: issue.scope,
    ...(issue.rowId === undefined ? {} : { rowId: issue.rowId }),
    ...(issue.turnOrdinal === undefined ? {} : { turnOrdinal: issue.turnOrdinal }),
    ...(typeof issue.productTurnId === "string" && issue.productTurnId.length > 0
      ? { productTurnId: issue.productTurnId }
      : {}),
    ...(safeArtifactDisplayName ? { artifactDisplayName: safeArtifactDisplayName } : {}),
    ...(safeString(issue.artifactType) ? { artifactType: safeString(issue.artifactType) } : {}),
    ...(safeString(issue.extension) ? { extension: safeString(issue.extension) } : {}),
    ...(safeMimeType(issue.mimeType) ? { mimeType: safeMimeType(issue.mimeType) } : {}),
    ...(issue.actual === undefined ? {} : { actual: issue.actual }),
    ...(issue.limit === undefined ? {} : { limit: issue.limit }),
    ...(issue.retryAfterMs === undefined ? {} : { retryAfterMs: issue.retryAfterMs }),
    ...(issue.phase === undefined ? {} : { phase: issue.phase }),
    ...(allowedFormats && allowedFormats.length > 0 ? { allowedFormats } : {}),
    ...(allowedArtifacts && allowedArtifacts.length > 0 ? { allowedArtifacts } : {}),
    ...(issue.availability === undefined ? {} : { availability: issue.availability }),
  };
}

/**
 * Trim and clean the issue list into payloads that can safely cross RPC, and return the number of omitted items.
 * Non-blocking warnings and blocking issues share the same set of desensitization rules.
 */
export function sanitizeConversationShareIssues(issues: readonly ConversationShareFailureIssue[]): {
  issues: readonly ConversationShareFailureIssue[];
  issueCount: number;
  omittedIssueCount: number;
} {
  const sanitized = issues
    .slice(0, MAX_FAILURE_ISSUES)
    .map(sanitizeFailureIssue)
    .filter((issue): issue is ConversationShareFailureIssue => issue !== null);
  return {
    issues: sanitized,
    issueCount: issues.length,
    omittedIssueCount: Math.max(0, issues.length - sanitized.length),
  };
}

function sanitizeFailureDiagnostics(
  diagnostics: ConversationShareFailureDiagnostics | undefined,
): ConversationShareFailureDiagnostics | undefined {
  if (!diagnostics) return undefined;
  const safe: Record<string, ConversationShareFailureDiagnosticValue> = {};
  for (const [key, value] of Object.entries(diagnostics)) {
    if (!SAFE_FAILURE_DIAGNOSTIC_KEYS.has(key)) continue;
    if (typeof value === "string" && (/[\\/]|:\/\//u.test(value) || value.length > 128)) continue;
    safe[key] = value;
  }
  return Object.keys(safe).length > 0 ? safe : undefined;
}

export class ConversationShareServiceError extends Error {
  readonly kind: ConversationShareServiceErrorKind;
  readonly requestId?: string;
  readonly clientRequestId?: string;
  readonly rejection?: ConversationShareRejection;
  readonly status?: number;
  readonly code?: number;
  readonly reasonCode: ConversationShareFailureReasonCode;
  readonly diagnostics?: ConversationShareFailureDiagnostics;
  readonly issues?: readonly ConversationShareFailureIssue[];
  readonly issueCount: number;
  readonly omittedIssueCount: number;
  /** Security error payload passed to the Renderer via the existing RPC details field. */
  readonly details?: ConversationShareFailureDetails;

  constructor(
    kind: ConversationShareServiceErrorKind,
    message: string,
    details: ConversationShareFailureDetails = {},
  ) {
    super(message, ...(details.cause === undefined ? [] : [{ cause: details.cause }]));
    this.name = "ConversationShareServiceError";
    this.kind = kind;
    const requestId = details.requestId?.trim();
    if (requestId && /^[A-Za-z0-9._:-]{1,128}$/u.test(requestId)) {
      this.requestId = requestId;
    }
    const clientRequestId = details.clientRequestId?.trim();
    if (clientRequestId && /^[A-Za-z0-9._:-]{1,128}$/u.test(clientRequestId)) {
      this.clientRequestId = clientRequestId;
    }
    const rejection = conversationShareRejectionSchema.safeParse(details.rejection);
    if (rejection.success) this.rejection = rejection.data;
    if (Number.isSafeInteger(details.status)) this.status = details.status;
    if (Number.isSafeInteger(details.code)) this.code = details.code;
    this.reasonCode = details.reasonCode ?? inferFailureReasonCode(message);
    const diagnostics = sanitizeFailureDiagnostics(details.diagnostics);
    if (diagnostics) {
      this.diagnostics = diagnostics;
    }
    const sanitized = sanitizeConversationShareIssues(details.issues ?? []);
    this.issueCount = sanitized.issueCount;
    this.omittedIssueCount = sanitized.omittedIssueCount;
    if (sanitized.issues.length > 0) {
      this.issues = sanitized.issues;
    }
    const safeDetails: ConversationShareFailureDetails = {
      ...(this.requestId === undefined ? {} : { requestId: this.requestId }),
      ...(this.clientRequestId === undefined ? {} : { clientRequestId: this.clientRequestId }),
      ...(this.rejection === undefined ? {} : { rejection: this.rejection }),
      ...(this.status === undefined ? {} : { status: this.status }),
      ...(this.code === undefined ? {} : { code: this.code }),
      reasonCode: this.reasonCode,
      ...(this.diagnostics === undefined ? {} : { diagnostics: this.diagnostics }),
      ...(this.issues === undefined ? {} : { issues: this.issues }),
      ...(this.issueCount > 0 ? { issueCount: this.issueCount } : {}),
      ...(this.issueCount > 0 ? { omittedIssueCount: this.omittedIssueCount } : {}),
    };
    if (Object.keys(safeDetails).length > 0) {
      this.details = safeDetails;
    }
  }
}

export interface ConversationSharePublishProgress {
  operationId: string;
  phase: "collecting" | "uploading" | "checking" | "complete";
  completedArtifacts: number;
  totalArtifacts: number;
  /**
   * Non-blocking tip: Publishing continues as usual, but these results are skipped (e.g. the file referenced in the text no longer exists).
   * SanitizeConversationShareIssues has been sanitized and can be safely crossed RPC.
   */
  warnings?: readonly ConversationShareFailureIssue[];
  omittedWarningCount?: number;
}

export interface ConversationShareImportProgress {
  operationId: string;
  phase: "downloading" | "installing" | "committing" | "complete";
  completedArtifacts: number;
  totalArtifacts: number;
}

export interface ImportConversationShareInput {
  shareCode: string;
  clientRequestId: string;
  /** The target captured by the current renderer; the Deep Link itself must not carry a path or identity. */
  targetWorkspacePath?: string;
  targetWorkspaceIdentity?: string;
  targetWorkspaceKind?: "local" | "remote";
  /** Interface language; determines the title prefix for imported sessions. The backlink itself has a fixed canonical path. */
  locale?: Locale;
}

/** A public copy of rows dropped during import; read-only blocks in the session are rendered by it, without going back to the source. */
export interface ImportedConversationShare {
  contentBlocks?: unknown[];
  shareId: string;
  contextId: string;
  title: string;
  rows: WireConversationRow[];
  /**
   * The number of rows that cannot be rendered on this side or have been skipped (there is a new row kind in the copy, or the formatVersion is newer than this side).
   * When >0, a soft prompt must appear at the top of the read-only block, otherwise the user will think that the content is lost.
   */
  unsupportedRowCount: number;
  artifacts: Array<{
    artifactId: string;
    displayName: string;
    mimeType?: string;
    workspaceRelativePath?: string;
  }>;
}

export interface ImportConversationShareResult {
  workspacePath: string;
  workspaceIdentity?: string;
  sessionId: string;
  contextId: string;
  shareUrl: string;
  title: string;
  reused: boolean;
  fallbackReason?: "remote_workspace" | "default_workspace";
}

export interface IConversationShareService {
  getCapabilities(): Promise<ConversationShareCapabilities>;
  preflight(input: ConversationSharePreflightInput): Promise<ConversationSharePreflightResult>;
  publish(
    input: PublishTextConversationInput,
    operationId: string,
  ): Promise<ConversationShareRecord>;
  onDynamicPublishProgress(operationId: string): Event<ConversationSharePublishProgress>;
  importShare(
    input: ImportConversationShareInput,
    operationId: string,
  ): Promise<ImportConversationShareResult>;
  onDynamicImportProgress(operationId: string): Event<ConversationShareImportProgress>;
  /** Read the public rows dropped during import; return null if not found (read-only blocks will not be rendered in the session). */
  getImportedConversation(input: {
    workspacePath: string;
    contextId: string;
  }): Promise<ImportedConversationShare | null>;
  getPreview(shareCode: string): Promise<ConversationSharePreview>;
  getContinuation(input: {
    shareCode: string;
    clientRequestId: string;
  }): Promise<ConversationShareContinuation>;
  /** The shared management list of the current Host login account; the cursor returns the next_cursor of the previous page as it is. */
  listManagedShares(input: { cursor?: string }): Promise<ConversationShareManagedList>;
  /** Stop sharing (server revoke); call idempotent repeatedly. */
  revokeManagedShare(shareId: string): Promise<ConversationShareManagedItem>;
  restoreManagedShare(shareId: string): Promise<ConversationShareManagedItem>;
  /** Deleted sharing cannot be restored; call idempotence repeatedly. */
  deleteManagedShare(shareId: string): Promise<void>;
}

export const IConversationShareService = createServiceDescriptor<IConversationShareService>(
  ServiceChannels.ConversationShare,
);

/**
 * Unified access control implementation when sharing capabilities are unavailable.
 *
 * Each host that does not support sharing (desktop-attached remote, server remote, etc.) must reject all
 * Write operation and return an empty event stream. Handwriting will cause IConversationShareService to miss a certain host when adding methods.
 * So it is generated centrally here.
 */
export function createUnsupportedConversationShareService(options: {
  message: string;
  /** Optional audit hook: passed in when the host wants to record rejected action names. */
  onRejected?: (action: string) => void;
}): IConversationShareService {
  const reject = (action: string) => async (): Promise<never> => {
    options.onRejected?.(action);
    throw new ConversationShareServiceError("feature_disabled", options.message);
  };
  const noEvents = () => RpcEvent.None;
  return {
    getCapabilities: reject("getCapabilities"),
    preflight: reject("preflight"),
    publish: reject("publish"),
    onDynamicPublishProgress: noEvents,
    importShare: reject("importShare"),
    onDynamicImportProgress: noEvents,
    // Read-only query: Returns null instead of throwing an error in unavailable environments, and read-only blocks are not rendered in the session.
    getImportedConversation: async () => null,
    getPreview: reject("getPreview"),
    getContinuation: reject("getContinuation"),
    listManagedShares: reject("listManagedShares"),
    revokeManagedShare: reject("revokeManagedShare"),
    restoreManagedShare: reject("restoreManagedShare"),
    deleteManagedShare: reject("deleteManagedShare"),
  };
}
