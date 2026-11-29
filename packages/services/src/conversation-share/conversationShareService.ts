/* oxlint-disable eslint(max-lines) -- Publishing, remote staging, safe polling, and atomic import share the same attempt lifecycle. Splitting will cause cleanup and progress status to lose a single owner. */
import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import type { Dirent } from "node:fs";
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";

import { z } from "zod";

import type {
  ConversationShareArtifactDescriptor,
  ConversationShareCapabilities,
  ConversationShareConfirmRequest,
  ConversationShareContinuation,
  ConversationShareRecord,
  Locale,
} from "@pixcode/shared";
import {
  projectShareToolDisplay,
  decodeConversationShareRows,
  supportsConversationShareContent,
  buildConversationPreviewArtifactCandidates,
  CONVERSATION_PREVIEW_CARD_VISIBLE_LIMIT,
  extractConversationPreviewFileReferences,
  type ConversationPreviewArtifactCandidate,
  localizeConversationShareUrl,
  resolveConversationShareTtlOptions,
  resolveRuntimePixCodeEndpointOrigin,
  toZhOrEnLocale,
} from "@pixcode/shared";
import {
  isWireConversationRow,
  type ConversationArtifactType,
  type ConversationRow,
  type WireConversationRow,
} from "@pixcode/shared/pixcode-protocol-v4";
import {
  PROTOCOL_V4_LIMITS,
  PIXCODE_ATTACHMENT_FAULT_CODES,
  readPixCodeAttachmentFaultCode,
} from "@pixcode/shared/pixcode-protocol-v4";
import { Emitter } from "@pixcode/rpc";

import type { IPixCodeAgentService } from "../pixcode-agent/pixcodeAgent.js";
import type { IPixCodeSessionService } from "#src/pixcode-session/pixcodeSession.js";
import { getConversationWorkspaceDir } from "#src/paths.js";
import { createServiceLogger, type ServiceLogger } from "#src/logger/serviceLogger.js";
import {
  ConversationShareServiceError,
  sanitizeConversationShareIssues,
  type IConversationShareService,
  type PublishTextConversationInput,
  type ConversationSharePublishProgress,
  type ConversationShareImportProgress,
  type ConversationShareFailureIssue,
  type ConversationShareFailureIssueCode,
  type ConversationSharePreflightInput,
  type ConversationSharePreflightResult,
  type ConversationShareAllowedArtifact,
  type ConversationShareTurnPreflightResult,
  type ImportConversationShareInput,
  type ImportConversationShareResult,
  type ImportedConversationShare,
} from "./conversationShare.js";
import {
  ConversationShareClientError,
  type ConversationShareHttpClient,
} from "./conversationShareHttpClient.js";
import {
  buildConversationShareArtifactSnapshot,
  getConversationSharePreviewCandidateFingerprint,
  matchAllowedArtifact,
  matchShareFileArtifact,
  normalizeShareMimeType,
  shareFileExtension,
  type ConversationSharePreviewPreflightSnapshot,
} from "./conversationShareArtifactDiscovery.js";
import {
  buildConversationShareConfirmRequest,
  sha256ConversationShareJson,
} from "./conversationShareIntegrity.js";
import { materializeConversationShareInlineImages } from "./conversationShareInlineImages.js";
import { buildConversationSharePublicProjection } from "./conversationSharePublicProjection.js";
import type { ConversationShareArtifactSource } from "./conversationShareArtifactSource.js";
import { formatSharedContextV1 } from "./sharedContextFormatter.js";

import {
  collectConversationShareWorkflowSnapshot,
  isWorkflowShareFallbackRow,
  type ShareWorkflowReader,
} from "./conversationShareWorkflowSnapshot.js";

const DEFAULT_CONFIRM_POLL_INTERVAL_MS = 5_000;
const DEFAULT_CONFIRM_POLL_TIMEOUT_MS = 120_000;
// download cannot be a bare fetch (no AbortSignal/timeout): the import will stop at when the object storage connection hangs
// The downloading stage until undici defaults to ~300s, which is equivalent to a stuck experience. 120s covers large artifacts on slow downlinks.
const DOWNLOAD_TIMEOUT_MS = 120_000;
const MISSING_ARTIFACT_ERRNOS = new Set(["ENOENT", "ENOTDIR", "EISDIR"]);
// The upper limit of the preflight snapshot: the maximum number of entries in the selected round can be written in a single share, and 200 is enough to cover a normal session.
// It also ensures that the permanent host will not grow indefinitely due to "always pre-checking and never publishing".
const PREVIEW_PREFLIGHT_SNAPSHOT_MAX_ENTRIES = 200;
// The concurrency upper limit of pre-check stat: there is almost no difference locally, and every stat is performed once under SSH/remote workspace
// Network round-trip, serial will make the "next step" stop at checking for a long time. The upper limit ensures that the remote host will not be overwhelmed.
const SHARE_PREFLIGHT_STAT_CONCURRENCY = 6;

function wait(delayMs: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, delayMs));
}

/**
 * Bounded concurrent map keeps output in the same order as input.
 *
 * Each stat of the precheck is a network round trip under SSH/remote workspace, and serialization will make the "next step"
 * Long stop at checking. The purpose of the concurrency upper limit is not to overwhelm the remote host; the result is backfilled by clicking the button.
 * Therefore, the order in which issues are generated is still determined (completely consistent with the serial implementation).
 */
const SOURCE_SESSION_ID_MAX_LENGTH = 128;

function sourceSessionIdOf(sessionId: string): { source_session_id: string } | undefined {
  const trimmed = sessionId.trim();
  return trimmed && trimmed.length <= SOURCE_SESSION_ID_MAX_LENGTH
    ? { source_session_id: trimmed }
    : undefined;
}

async function mapWithConcurrency<Input, Output>(
  items: readonly Input[],
  limit: number,
  run: (item: Input, index: number) => Promise<Output>,
): Promise<Output[]> {
  if (items.length === 0) return [];
  const results = new Array<Output>(items.length);
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const index = nextIndex++;
      if (index >= items.length) return;
      results[index] = await run(items[index]!, index);
    }
  });
  await Promise.all(workers);
  return results;
}

/** The result or failure reason of stat; only collection is done in the concurrent phase, and classification is still done in the second round of the same sequence. */
type SettledResult<Value> = { ok: true; value: Value } | { ok: false; error: unknown };

async function settle<Value>(run: () => Promise<Value>): Promise<SettledResult<Value>> {
  try {
    return { ok: true, value: await run() };
  } catch (error) {
    return { ok: false, error };
  }
}

function isMissingArtifactReadError(error: unknown): boolean {
  return (
    error instanceof ConversationShareServiceError &&
    error.reasonCode === "artifact_read_failed" &&
    typeof error.diagnostics?.errno === "string" &&
    MISSING_ARTIFACT_ERRNOS.has(error.diagnostics.errno)
  );
}

function sanitizeFileSegment(value: string): string {
  const forbidden = new Set(["<", ">", ":", '"', "/", "\\", "|", "?", "*"]);
  return [...value.normalize("NFKC")]
    .map((character) =>
      character.codePointAt(0)! < 32 || forbidden.has(character) ? "-" : character,
    )
    .join("");
}

/**
 * Import the placement type boundary of shared products (spec: docs/conversation-share-v1.md "Type boundary of product placement").
 *
 * Root cause of the bug: When importing, the name of the downloaded file directly takes the publisher-controllable display_name, but the UI label takes artifact_type/mime_type.
 * Products declared as TXT and display_name=proof.terminal will be written as .terminal files, and the UI will still display "Text · TXT".
 * The user clicks "Open in Terminal" to execute the command. The server whitelist only looks at the declared extension, size/SHA-256 only proves
 * The bytes are consistent with the manifest and cannot be blocked.
 * Fix: The extension only takes the declared extension that has been reviewed by the local whitelist, and display_name only contributes the readable main name; press the declaration type before placing the order.
 * Review content signatures and write download source tags.
 */

/** Consistent with the default allowed_artifacts of server V1; new types on the server need to be updated with the client version. */
const IMPORTABLE_ARTIFACT_FORMATS: Record<
  ConversationArtifactType,
  { extensions: readonly string[]; mimeTypes: readonly string[] }
> = {
  pdf: { extensions: ["pdf"], mimeTypes: ["application/pdf"] },
  pptx: {
    extensions: ["pptx"],
    mimeTypes: ["application/vnd.openxmlformats-officedocument.presentationml.presentation"],
  },
  docx: {
    extensions: ["docx"],
    mimeTypes: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  },
  xlsx: {
    extensions: ["xlsx"],
    mimeTypes: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  },
  image: {
    extensions: ["png", "jpg", "jpeg", "webp"],
    mimeTypes: ["image/png", "image/jpeg", "image/webp"],
  },
  html: { extensions: ["html", "htm"], mimeTypes: ["text/html"] },
  md: { extensions: ["md", "markdown"], mimeTypes: ["text/markdown", "text/x-markdown"] },
  text: { extensions: ["txt"], mimeTypes: ["text/plain"] },
};

/** When the declared type/extension/MIME are both in the local whitelist, the lowercase extension used for disk placement is returned. */
function importableArtifactExtension(artifact: {
  artifact_type: ConversationArtifactType;
  extension: string;
  mime_type: string;
}): string | undefined {
  const format = IMPORTABLE_ARTIFACT_FORMATS[artifact.artifact_type];
  const extension = artifact.extension.trim().replace(/^\./u, "").toLowerCase();
  const mimeType = artifact.mime_type.split(";", 1)[0]!.trim().toLowerCase();
  return format.extensions.includes(extension) && format.mimeTypes.includes(mimeType)
    ? extension
    : undefined;
}

function startsWith(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  return signature.every((value, index) => bytes[offset + index] === value);
}

const ASCII = (value: string) => [...value].map((character) => character.charCodeAt(0));
const utf8Decoder = new TextDecoder("utf-8", { fatal: true });

/** Review the content signature according to the declaration type, which is the same caliber as the server upload verification (ZIP for Office, UTF-8 for text). */
function importedArtifactContentMatches(
  artifactType: ConversationArtifactType,
  extension: string,
  bytes: Uint8Array,
): boolean {
  switch (artifactType) {
    case "pdf":
      return startsWith(bytes, ASCII("%PDF-"));
    case "pptx":
    case "docx":
    case "xlsx":
      return startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]);
    case "image":
      if (extension === "png")
        return startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      if (extension === "jpg" || extension === "jpeg") return startsWith(bytes, [0xff, 0xd8, 0xff]);
      return startsWith(bytes, ASCII("RIFF")) && startsWith(bytes, ASCII("WEBP"), 8);
    case "html":
    case "md":
    case "text":
      try {
        utf8Decoder.decode(bytes);
        return true;
      } catch {
        return false;
      }
  }
}

/** The main name must be cleaned by the caller first (removing paths, illegal characters and leading and trailing dots/spaces); the extension is determined by the local end. */
function importedArtifactFileName(sanitizedStem: string, extension: string): string {
  const suffix = `.${extension}`;
  // If it ends with the same extension, remove it to avoid a.txt.txt; other suffixes (such as .terminal) remain in the main name and lose the type meaning.
  const stem = sanitizedStem.toLowerCase().endsWith(suffix)
    ? sanitizedStem.slice(0, -suffix.length).replace(/[. ]+$/u, "")
    : sanitizedStem;
  return `${stem || "artifact"}${suffix}`;
}

const execFileAsync = (file: string, args: string[]) =>
  new Promise<void>((resolve, reject) => {
    execFile(file, args, (error) => (error ? reject(error) : resolve()));
  });

/**
 * Write download source tags for imported products so that the system treats them as "files from the Internet": macOS quarantine, Windows MOTW.
 * There is no universal mechanism for Linux. The caller decides whether to block on failure.
 */
async function markImportedArtifactFromInternet(
  path: string,
  platform: NodeJS.Platform = process.platform,
): Promise<void> {
  if (platform === "darwin") {
    // Format: flags; hex timestamp; agent name; event UUID. 0081 = Downloaded, not yet released by the user.
    const timestamp = Math.floor(Date.now() / 1000).toString(16);
    const value = `0081;${timestamp};PixCode;${randomUUID().toUpperCase()}`;
    await execFileAsync("/usr/bin/xattr", ["-w", "com.apple.quarantine", value, path]);
    return;
  }
  if (platform === "win32") {
    await writeFile(`${path}:Zone.Identifier`, "[ZoneTransfer]\r\nZoneId=3\r\n", "utf8");
  }
}

function uniqueImportedFileName(
  displayName: string,
  extension: string,
  artifactId: string,
  usedNames: Set<string>,
): string {
  // display_name only contributes the readable primary name, the extension is determined by the caller according to the local whitelist (see importedArtifactFileName).
  const stem = sanitizeFileSegment(basename(displayName.replace(/\\/gu, "/")))
    .replace(/^[. ]+|[. ]+$/gu, "")
    .slice(0, 180);
  const base = importedArtifactFileName(stem, extension);
  let candidate = base;
  if (usedNames.has(candidate.toLowerCase())) {
    const dot = base.lastIndexOf(".");
    const suffix = artifactId.replace(/[^A-Za-z0-9]/gu, "").slice(-8) || "artifact";
    candidate = `${base.slice(0, dot)}-${suffix}${base.slice(dot)}`;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

export interface ConversationShareServiceOptions {
  pixcodeAgentService: ConversationShareAgentService;
  client: ConversationShareHttpClient;
  artifactSource: ConversationShareArtifactSource;
  confirmPollIntervalMs?: number;
  confirmPollTimeoutMs?: number;
  now?: () => number;
  sleep?: (delayMs: number) => Promise<void>;
  pixcodeSessionService?: Pick<IPixCodeSessionService, "createSession" | "listSessions">;
  download?: (url: string, init?: { signal?: AbortSignal }) => Promise<Response>;
  /** Timeout for downloading a single artifact (including reading body); default 120s. */
  downloadTimeoutMs?: number;
  conversationWorkspaceRoot?: string;
  /** Canonical share page root address injected only by Desktop Host. */
  shareWebUrl?: string;
  logger?: ServiceLogger;
}

type ConversationShareAgentService = ShareWorkflowReader &
  Pick<
    IPixCodeAgentService,
    | "conversationRowsRangeV4"
    | "conversationFileChangesV4"
    | "conversationAttachmentReadV4"
    | "conversationAttachmentStatV4"
  >;

/** Symbol method is not callable by string-command ProxyChannel and is only mounted by Desktop Host attachment. */
export const conversationShareConnectionScopeFactory = Symbol(
  "conversationShareConnectionScopeFactory",
);

const CONNECTION_UNAVAILABLE_ERRORS = new Set([
  "fault.conversation.rowsRangeConnectionUntrusted",
  "fault.connection.handshakeRequired",
  "fault.connection.closed",
]);

function normalizeConversationShareConnectionError(error: unknown): unknown {
  if (error instanceof Error && CONNECTION_UNAVAILABLE_ERRORS.has(error.message)) {
    return new ConversationShareServiceError(
      "connection_unavailable",
      "Conversation share connection is not ready",
    );
  }
  return error;
}

function workspaceKeyOf(path: string | undefined, identity: string | undefined): string {
  return identity?.trim() || path?.trim() || "__default_conversation_workspace__";
}

function importDedupeKey(shareCode: string, workspaceKey: string): string {
  return `${shareCode}\u0000${workspaceKey}`;
}

function previewPreflightKey(
  input: Pick<
    PublishTextConversationInput | ConversationSharePreflightInput,
    "workspacePath" | "workspaceIdentity" | "remoteSessionId" | "sessionId"
  >,
  productTurnId: string,
): string {
  return [
    workspaceKeyOf(input.workspacePath, input.workspaceIdentity),
    input.remoteSessionId ?? "",
    input.sessionId,
    productTurnId,
  ].join("\u0000");
}

/**
 * Title prefix for the import session. The services layer does not have intl, and only a minimum mapping is maintained here;
 * The prefix is ​​finalized and persisted as session.title (titleSource: "custom") when imported, and will not be rewritten later when changing the interface language.
 */
const IMPORTED_SHARE_TITLE_PREFIX: Readonly<Record<"zh-CN" | "en-US", string>> = {
  // PixCode only releases English interface copy with the package; the zh-CN alias is English prefixed.
  "zh-CN": "From Share: ",
  "en-US": "From Share: ",
};

function formatImportedShareSessionTitle(shareTitle: string, locale: Locale | undefined): string {
  // Only built-in Chinese and English prefixes: unknown languages ​​default to English, and other languages ​​such as ja-JP use English.
  const prefixLocale = locale === undefined ? "en-US" : toZhOrEnLocale(locale);
  return `${IMPORTED_SHARE_TITLE_PREFIX[prefixLocale]}${shareTitle.trim()}`;
}

function localizePublishedShare(
  share: ConversationShareRecord,
  locale: Locale | undefined,
): ConversationShareRecord {
  if (!locale) return share;
  const shareUrl = localizeConversationShareUrl(share.share_url, locale);
  return shareUrl === share.share_url ? share : { ...share, share_url: shareUrl };
}

/** The read-only copy format version produced by this end; evolves independently from the wire's schema_version. */
const IMPORTED_CONVERSATION_SHARE_FORMAT_VERSION = 1;

/**
 * The shape of the read-only copy dropped to disk; comes from disk and must be verified before rendering.
 *
 * Both formatVersion and rows are deliberately tolerant: when users roll back to an old version after importing a session in the new version, read-only blocks should be
 * Displayed (unrecognized lines skipped + soft tip at the top) instead of the whole block disappearing silently, making people think the content is lost.
 */
const importedConversationShareFileSchema = z
  .object({
    formatVersion: z.number().int().positive(),
    shareId: z.string().trim().min(1),
    contextId: z.string().trim().min(1),
    title: z.string(),
    rows: z.array(z.unknown()),
    content_blocks: z.array(z.unknown()).optional(),
    artifacts: z.array(
      z.object({
        artifactId: z.string().trim().min(1),
        displayName: z.string(),
        mimeType: z.string().optional(),
        workspaceRelativePath: z.string().optional(),
      }),
    ),
  })
  .strip();

interface ConversationRowsRead {
  rows: WireConversationRow[];
  revision: number;
  logEpoch: string;
}

function turnOrdinalByProductTurn(rows: readonly WireConversationRow[]): Map<string, number> {
  const result = new Map<string, number>();
  for (const row of rows) {
    if (row.kind !== "turnHeader" || !row.productTurnId || result.has(row.productTurnId)) continue;
    result.set(row.productTurnId, result.size + 1);
  }
  return result;
}

function rowTurnOrdinal(
  row: WireConversationRow,
  ordinals: Map<string, number>,
): number | undefined {
  return row.productTurnId ? ordinals.get(row.productTurnId) : undefined;
}

function hasUnsupportedArtifactReference(value: unknown): boolean {
  if (typeof value === "string") return /^pixcode-artifact:\/\//iu.test(value);
  if (Array.isArray(value)) return value.some(hasUnsupportedArtifactReference);
  if (!value || typeof value !== "object") return false;
  return Object.entries(value as Record<string, unknown>).some(([key, entry]) =>
    key === "ref" ? false : hasUnsupportedArtifactReference(entry),
  );
}

/**
 * The finalized internal structure that cannot be carried by V1 public projection is silently removed: delete the fields or entire rows that cannot be made public, and keep the rest of the round.
 * Content, so that the release is no longer overwhelmed by the whole, nor does it expose the internal rendering structure to user error.
 *
 * Only "Finalized but Unable to Host" content is downgraded; running rounds/rows/tools/subagents are still managed by
 * collectShareStructureIssues Block - those contents have not yet been finalized, skipping them is equivalent to sharing half-finished products.
 */
function sanitizeUnsupportedShareStructures(
  rows: readonly WireConversationRow[],
): WireConversationRow[] {
  const sanitized: WireConversationRow[] = [];
  for (const row of rows) {
    if (row.kind === "timelineMarker") {
      // The running marker remains, allowing collectShareStructureIssues to block as usual - the content is not yet finalized.
      // Blocked releases will not enter the projection, leaving this marker without side effects.
      const markerRunning =
        (row.marker.type === "compact" && row.marker.status === "running") ||
        (row.marker.type === "goalVerify" && row.marker.outcome === "running");
      if (markerRunning) {
        sanitized.push(row);
        continue;
      }
      if (
        row.marker.type === "forkNotice" ||
        row.marker.type === "forkCreated" ||
        row.marker.type === "checkpointRestored"
      ) {
        // The branch/rollback marker only carries the local session relationship, and the public page is not rendered; it cannot be removed directly and cannot be
        // Internal timeline structure counts as "file skipped" or bothers users.
        continue;
      }
      // The remaining markers are peeled off silently without disturbing the sharer:
      // - compact (context is compressed) pure runtime accounting, no value to read-only readers; and its lane is
      //   assistantWork, staying at the end of the flow will push out the "final text" collapse anchor, allowing the entire process to expand by default.
      //   (assistantHistoryDefaultOpen of conversationTurnWorkSegments.ts) - This is the main reason why it has to go.
      // - goalVerify / goalSet / retryNotice are not rendered on the shared page, and they only occupy the max_rows quota.
      // - modelChange can only display a generalized "model has been switched", which has low information content and exposes internal model-changing behavior.
      continue;
    }
    if (row.kind === "toolCall" && row.toolName === "EnterPlanMode") {
      // EnterPlanMode is only the internal mode switching boundary, and the rendering layer (isVisibleAssistantWorkRow) is originally filtered out.
      // But it will still enter the payload max_rows / max_payload_bytes quota and never be displayed.
      continue;
    }
    sanitized.push(row);
  }
  return sanitized;
}

function sanitizeUnsupportedShareArtifacts(
  rows: readonly WireConversationRow[],
  capabilities: ConversationShareCapabilities,
  ordinalRows: readonly WireConversationRow[],
): { rows: WireConversationRow[]; warnings: ConversationShareFailureIssue[] } {
  const ordinals = turnOrdinalByProductTurn(ordinalRows);
  const warnings: ConversationShareFailureIssue[] = [];
  const retained = rows.filter((row) => {
    if (row.kind !== "artifact") return true;
    const extension = shareFileExtension(row.displayName);
    const mimeType = normalizeShareMimeType(row.mimeType);
    const allowed = capabilities.allowed_artifacts.find(
      (candidate) =>
        candidate.type === row.artifactType &&
        candidate.extensions.some(
          (value) => value.replace(/^\./u, "").toLowerCase() === extension,
        ) &&
        candidate.mime_types.some((value) => value.toLowerCase() === mimeType),
    );
    if (allowed) return true;
    warnings.push({
      code: "artifact_type_not_allowed",
      scope: "artifact",
      rowId: row.rowId,
      ...(row.productTurnId && ordinals.has(row.productTurnId)
        ? { turnOrdinal: ordinals.get(row.productTurnId) }
        : {}),
      ...(row.productTurnId ? { productTurnId: row.productTurnId } : {}),
      artifactDisplayName: row.displayName,
      artifactType: row.artifactType,
      ...(extension ? { extension } : {}),
      mimeType,
      allowedFormats: allowedFormatLabels(capabilities),
      allowedArtifacts: allowedArtifactSummaries(capabilities),
    });
    return false;
  });
  return { rows: retained, warnings };
}

function collectShareStructureIssues(
  rows: readonly WireConversationRow[],
  ordinalRows: readonly WireConversationRow[] = rows,
): ConversationShareFailureIssue[] {
  const issues: ConversationShareFailureIssue[] = [];
  const ordinals = turnOrdinalByProductTurn(ordinalRows);
  const add = (row: WireConversationRow, code: ConversationShareFailureIssue["code"]) => {
    issues.push({
      code,
      scope: code === "missing_product_turn" ? "conversation" : "turn",
      ...(row.rowId === undefined ? {} : { rowId: row.rowId }),
      ...(rowTurnOrdinal(row, ordinals) === undefined
        ? {}
        : { turnOrdinal: rowTurnOrdinal(row, ordinals) }),
      ...(row.productTurnId ? { productTurnId: row.productTurnId } : {}),
    });
  };
  for (const row of rows) {
    if (!row.productTurnId) add(row, "missing_product_turn");
    if (row.kind === "turnHeader" && row.state === "running") add(row, "running_turn");
    if ((row.kind === "assistantText" || row.kind === "reasoning") && row.state === "streaming") {
      add(row, "streaming_row");
    }
    if (
      row.kind === "toolCall" &&
      (row.status === "inputStreaming" ||
        row.status === "pendingApproval" ||
        row.status === "running")
    ) {
      add(row, "active_tool_call");
    }
    if (row.kind === "subagent" && row.status === "running") add(row, "active_subagent");
    if (row.kind === "timelineMarker") {
      // Only "running" timeline operations are still blocked; fork/checkpoint/compact summaryRef has been
      // sanitizeUnsupportedShareStructures downgraded to skipped.
      if (
        (row.marker.type === "compact" && row.marker.status === "running") ||
        (row.marker.type === "goalVerify" && row.marker.outcome === "running")
      ) {
        add(row, "unsupported_timeline");
      }
    }
    if (hasUnsupportedArtifactReference(row)) add(row, "artifact_protocol_not_ready");
  }
  return issues;
}

function allowedFormatLabels(capabilities: ConversationShareCapabilities): string[] {
  return capabilities.allowed_artifacts.flatMap((allowed) =>
    allowed.extensions.map(
      (extension) => `${allowed.type.toUpperCase()} (.${extension.replace(/^\./u, "")})`,
    ),
  );
}

function allowedArtifactSummaries(
  capabilities: ConversationShareCapabilities,
): ConversationShareAllowedArtifact[] {
  return capabilities.allowed_artifacts.map((allowed) => ({
    type: allowed.type,
    extensions: [...allowed.extensions],
    mimeTypes: [...allowed.mime_types],
  }));
}

function capabilitiesFingerprint(capabilities: ConversationShareCapabilities): string {
  return createHash("sha256").update(JSON.stringify(capabilities)).digest("hex");
}

function attachmentDisplayName(fileName: string): string {
  return basename(fileName.replace(/\\/gu, "/")) || "attachment";
}

/**
 * Attachment error classification uses the protocol-side stable fault code (see attachment-faults.ts).
 *
 * Cannot be classified according to `error.message` regular rules: RPC packaging/schema verification will become invalid once it changes——
 * The ZodError of oversized attachments was misjudged as "unknown" and downgraded to deferred, causing the content to be lost silently.
 * Only keep an errno text when the fault code is absent, for old pixcode-cli that does not have structured code.
 */
function isDefiniteMissingAttachment(error: unknown): boolean {
  const faultCode = readPixCodeAttachmentFaultCode(error);
  if (faultCode) {
    return (
      faultCode === PIXCODE_ATTACHMENT_FAULT_CODES.shareStatNotFound ||
      faultCode === PIXCODE_ATTACHMENT_FAULT_CODES.statNotFile
    );
  }
  const message = error instanceof Error ? error.message : String(error);
  return /ENOENT|not found|not_found|statNotFile|is_directory/iu.test(message);
}

function isAttachmentAuthorizationError(error: unknown): boolean {
  const faultCode = readPixCodeAttachmentFaultCode(error);
  if (faultCode) {
    return (
      faultCode === PIXCODE_ATTACHMENT_FAULT_CODES.shareStatNotAuthorized ||
      faultCode === PIXCODE_ATTACHMENT_FAULT_CODES.shareReadNotAuthorized ||
      faultCode === PIXCODE_ATTACHMENT_FAULT_CODES.shareStatConnectionUntrusted ||
      faultCode === PIXCODE_ATTACHMENT_FAULT_CODES.shareReadConnectionUntrusted
    );
  }
  const message = error instanceof Error ? error.message : String(error);
  return /shareStatNotAuthorized|shareReadNotAuthorized|connectionUntrusted/iu.test(message);
}

/** The size of the attachment exceeds the protocol/channel capacity: it should be presented as a confirmed block during the selection phase. */
function isAttachmentTooLargeError(error: unknown): boolean {
  const faultCode = readPixCodeAttachmentFaultCode(error);
  return (
    faultCode === PIXCODE_ATTACHMENT_FAULT_CODES.shareStatTooLarge ||
    faultCode === PIXCODE_ATTACHMENT_FAULT_CODES.previewTooLarge
  );
}

function buildTurnPreflightResults(
  productTurnIds: readonly string[],
  turnOrdinalByProductTurnId: ReadonlyMap<string, number>,
  blockingIssues: readonly ConversationShareFailureIssue[],
  skippableWarnings: readonly ConversationShareFailureIssue[],
  deferredIssues: readonly ConversationShareFailureIssue[],
): ConversationShareTurnPreflightResult[] {
  return productTurnIds.map((productTurnId) => {
    const turnOrdinal = turnOrdinalByProductTurnId.get(productTurnId);
    const forTurn = (issues: readonly ConversationShareFailureIssue[]) =>
      issues.filter(
        (issue) =>
          issue.turnOrdinal === turnOrdinal ||
          (issue.turnOrdinal === undefined &&
            issue.rowId === undefined &&
            issue.artifactDisplayName === undefined &&
            (issue.scope === "conversation" || issue.scope === "transport")),
      );
    return {
      productTurnId,
      blockingIssues: forTurn(blockingIssues),
      skippableWarnings: forTurn(skippableWarnings),
      deferredIssues: forTurn(deferredIssues),
    };
  });
}

function removeIndependentArtifactRows(
  rows: readonly WireConversationRow[],
): WireConversationRow[] {
  // File candidates come from user input attachments and the final visible Assistant preview card; embedded images are then converted independently. History artifact row
  // If there is no corresponding preview card, it will no longer enter the public projection as the third independent discovery source.
  return rows.filter((row) => row.kind !== "artifact");
}

/**
 * Server rule → client issue code. The rule vocabulary is subject to the server `rejection.go`;
 * The same type of "operations that users can do" are merged into the same issue, and separate copywriting is not written for each rule.
 */
const ISSUE_CODE_BY_RULE: Readonly<Record<string, ConversationShareFailureIssueCode>> = {
  // The content cannot be published: just cancel the round.
  base64_key: "unsafe_url",
  nonshare_artifact_uri: "unsafe_url",
  nonshare_artifact_reference: "unsafe_url",
  node_repl_images_display: "inline_tool_image",
  // The client and server protocol versions are inconsistent.
  unknown_row_key: "unsupported_content",
  unknown_object_key: "unsupported_content",
  unknown_row_kind: "unsupported_content",
  unknown_marker_type: "unsupported_content",
  unknown_display_kind: "unsupported_content",
  field_type: "unsupported_content",
  // The session or selection changes during preparation for sharing.
  row_turn_not_selected: "stale_conversation",
  turn_header_count_mismatch: "stale_conversation",
  row_id_not_increasing: "stale_conversation",
  integrity_mismatch: "stale_conversation",
  artifact_row_descriptor_mismatch: "stale_conversation",
  // The shared data generated by the client is abnormal.
  field_invalid: "invalid_conversation",
  explicit_null: "invalid_conversation",
  duplicate: "invalid_conversation",
  row_decode_failed: "invalid_conversation",
  integrity_compute_failed: "invalid_conversation",
  non_visible_row: "invalid_conversation",
  invalid_entity_id: "invalid_conversation",
  artifact_ref_mismatch: "invalid_conversation",
  // 3208 File content.
  artifact_type_not_allowed: "artifact_type_rejected",
  image_format_mismatch: "artifact_format_mismatch",
  image_dimensions_exceeded: "artifact_dimensions_exceeded",
  image_corrupted: "artifact_corrupted",
  office_structure_invalid: "artifact_corrupted",
  pdf_structure_invalid: "artifact_corrupted",
  text_encoding_invalid: "artifact_encoding_invalid",
  // 3209 limit exceeded.
  artifact_size_limit: "artifact_size_limit",
  artifact_count_limit: "artifact_count_limit",
  artifact_total_size_limit: "artifact_total_size_limit",
  payload_size_limit: "payload_size_limit",
  rows_limit: "rows_limit",
  content_blocks_limit: "content_blocks_limit",
  // 3210 Upload status.
  artifact_size_mismatch: "artifact_changed",
  artifact_sha256_mismatch: "artifact_changed",
  artifact_descriptor_conflict: "artifact_changed",
  preparation_state_invalid: "preparation_stale",
  artifact_upload_missing: "artifact_upload_missing",
  // 3216 security audit.
  safety_rejected_conversation: "conversation_safety_rejected",
  safety_rejected_artifact: "artifact_safety_rejected",
};

/** When the rule is missing or not recognized by the local end, it will fall back according to the error type; it will fall back only when the file can be located, otherwise the original kind copy will be used. */
const ARTIFACT_FALLBACK_BY_KIND: Readonly<Record<string, ConversationShareFailureIssueCode>> = {
  invalid_conversation: "artifact_upload_rejected",
  unsafe_structure: "artifact_upload_rejected",
  artifact_not_allowed: "artifact_type_rejected",
  limit_exceeded: "artifact_size_limit",
  upload_incomplete: "artifact_upload_missing",
  safety_check_rejected: "artifact_safety_rejected",
};

const ROW_FALLBACK_BY_KIND: Readonly<Record<string, ConversationShareFailureIssueCode>> = {
  invalid_conversation: "invalid_conversation",
  unsafe_structure: "invalid_conversation",
};

/**
 * Issue copywriting needs positioning. Reason for repair: Previously, rule generated an issue in the vocabulary, regardless of whether the file or round was located;
 * When the old server does not return the artifact_id during the confirm phase, the interface displays "The -th round - failed the security check".
 * There is no "Deselect this round" entry, which is worse than the single-sentence prompt of pressing the error code. No issue is generated when the positioning is not satisfied.
 */
const ISSUE_CODES_REQUIRING_ARTIFACT: ReadonlySet<ConversationShareFailureIssueCode> = new Set([
  "artifact_type_rejected",
  "artifact_format_mismatch",
  "artifact_dimensions_exceeded",
  "artifact_corrupted",
  "artifact_encoding_invalid",
  "artifact_upload_rejected",
  "artifact_safety_rejected",
  "artifact_size_limit",
  "artifact_changed",
]);
const ISSUE_CODES_REQUIRING_TURN: ReadonlySet<ConversationShareFailureIssueCode> = new Set([
  "unsafe_url",
  "inline_tool_image",
  "unsupported_content",
]);

interface ConversationShareRejectionContext {
  /** Publish the product in the payload; check the file name and the round it belongs to according to artifact_id. */
  artifacts: readonly ConversationShareArtifactDescriptor[];
  /** Rows sent to confirm; row_index points here. */
  rows?: readonly { productTurnId?: string }[];
  /**
   * Public projection rewrites productTurnId to `share-product-turn-N`, and the descriptor and rows are public IDs;
   * The "Deselect this round" and round number in the UI only recognize the local ID, and must be changed back to the local ID first.
   */
  localProductTurnIdByPublicId: ReadonlyMap<string, string>;
  turnOrdinalByProductTurnId: ReadonlyMap<string, number>;
  phase: "uploading" | "checking";
  /** Upload stage: When the old version of the server does not return artifact_id, the product currently being uploaded is used to locate it. */
  uploadingArtifactId?: string;
}

/**
 * The server-side business rejection is supplemented with the local-side known positioning information (file name, round), and converted into a service error with an issue.
 *
 * Reason for repair: When the upload or confirm is rejected by the server, the error bubbles up to the UI as it is, and the interface can only display one sentence.
 * "Please review the specific issue and adjust and try again" but there is no specific issue nor "Deselect this round".
 * The client actually knows which file and which round it is, so it will be completed here. Transmission errors (network, 5xx, current limiting, login) are returned unchanged.
 */
function attachServerRejectionContext(
  error: unknown,
  context: ConversationShareRejectionContext,
): unknown {
  if (!(error instanceof ConversationShareClientError) || error.code === undefined) return error;
  const rejection = error.details?.rejection;
  // rule is only constrained by ^[a-z][a-z0-9_]*$, `constructor` and the like are also legal; the table must be looked up according to its own attributes, and the prototype chain cannot be hit.
  const ruleCode =
    rejection && Object.hasOwn(ISSUE_CODE_BY_RULE, rejection.rule)
      ? ISSUE_CODE_BY_RULE[rejection.rule]
      : undefined;
  // Currently, uploaded product details are only used for file type rule or rule is missing/unknown. Reason for repair: Unconditional disclosure before.
  // Rejections such as preparation_state_invalid and artifact_count_limit that are not related to a single file are also pinned to the current file.
  // and displays "Deselect this round".
  const uploadingFallback =
    ruleCode === undefined || ISSUE_CODES_REQUIRING_ARTIFACT.has(ruleCode)
      ? context.uploadingArtifactId
      : undefined;
  const artifactId = rejection?.artifact_id ?? uploadingFallback;
  const artifact =
    artifactId === undefined
      ? undefined
      : context.artifacts.find((descriptor) => descriptor.artifact_id === artifactId);
  const row = rejection?.row_index === undefined ? undefined : context.rows?.[rejection.row_index];
  const code =
    ruleCode ??
    (artifact
      ? ARTIFACT_FALLBACK_BY_KIND[error.kind]
      : row
        ? ROW_FALLBACK_BY_KIND[error.kind]
        : undefined);
  if (code === undefined) return error;
  const publicProductTurnId = artifact?.producer_product_turn_id ?? row?.productTurnId;
  const productTurnId =
    publicProductTurnId === undefined
      ? undefined
      : context.localProductTurnIdByPublicId.get(publicProductTurnId);
  const turnOrdinal =
    productTurnId === undefined ? undefined : context.turnOrdinalByProductTurnId.get(productTurnId);
  // When the positioning required by the copywriting is missing, the single-sentence prompt based on the error code will be used, and issues with "-" placeholders will not be generated.
  if (ISSUE_CODES_REQUIRING_ARTIFACT.has(code) && (!artifact || turnOrdinal === undefined)) {
    return error;
  }
  if (ISSUE_CODES_REQUIRING_TURN.has(code) && turnOrdinal === undefined) return error;
  const issue: ConversationShareFailureIssue = {
    code,
    scope: artifact ? "artifact" : productTurnId ? "turn" : "conversation",
    phase: context.phase,
    ...(productTurnId === undefined ? {} : { productTurnId }),
    ...(turnOrdinal === undefined ? {} : { turnOrdinal }),
    ...(artifact
      ? {
          artifactDisplayName: artifact.display_name,
          artifactType: artifact.artifact_type,
          extension: artifact.extension,
          mimeType: artifact.mime_type,
        }
      : {}),
    // When the server does not provide a value, a single file exceeding the limit can still use the file size known by the local end to indicate the "actual value".
    ...(rejection?.actual !== undefined
      ? { actual: rejection.actual }
      : code === "artifact_size_limit" && artifact
        ? { actual: artifact.size_bytes }
        : {}),
    ...(rejection?.limit === undefined ? {} : { limit: rejection.limit }),
  };
  return new ConversationShareServiceError(error.kind, error.message, {
    ...(error.requestId === undefined ? {} : { requestId: error.requestId }),
    ...(error.details?.clientRequestId === undefined
      ? {}
      : { clientRequestId: error.details.clientRequestId }),
    ...(error.status === undefined ? {} : { status: error.status }),
    code: error.code,
    ...(rejection === undefined ? {} : { rejection }),
    issues: [issue],
    cause: error,
  });
}

function throwServiceError(
  kind: ConstructorParameters<typeof ConversationShareServiceError>[0],
  message: string,
): never {
  throw new ConversationShareServiceError(kind, message);
}

function selectRows(
  rows: WireConversationRow[],
  selection: PublishTextConversationInput["selection"],
): { rows: WireConversationRow[]; productTurnIds: string[] } {
  let selectedProductTurnIds: Set<string>;
  if (selection.kind === "all") {
    selectedProductTurnIds = new Set(
      rows
        .filter((row) => row.kind === "turnHeader")
        .map((row) => row.productTurnId)
        .filter((value): value is string => value !== undefined),
    );
  } else if (selection.kind === "productTurns") {
    if (selection.productTurnIds.length === 0) {
      throwServiceError("invalid_selection", "At least one product turn must be selected");
    }
    selectedProductTurnIds = new Set(selection.productTurnIds);
  } else {
    if (selection.rowIds.length === 0) {
      throwServiceError("invalid_selection", "At least one conversation row must be selected");
    }
    const rowsById = new Map(rows.map((row) => [row.rowId, row]));
    selectedProductTurnIds = new Set<string>();
    for (const rowId of new Set(selection.rowIds)) {
      const row = rowsById.get(rowId);
      if (!row?.productTurnId) {
        throwServiceError("invalid_selection", "A selected row no longer exists");
      }
      selectedProductTurnIds.add(row.productTurnId);
    }
  }

  const orderedProductTurnIds: string[] = [];
  const headerCounts = new Map<string, number>();
  for (const row of rows) {
    if (row.kind !== "turnHeader" || !row.productTurnId) continue;
    headerCounts.set(row.productTurnId, (headerCounts.get(row.productTurnId) ?? 0) + 1);
    if (selectedProductTurnIds.has(row.productTurnId)) {
      orderedProductTurnIds.push(row.productTurnId);
    }
  }
  if (
    orderedProductTurnIds.length === 0 ||
    orderedProductTurnIds.length !== selectedProductTurnIds.size ||
    orderedProductTurnIds.some((productTurnId) => headerCounts.get(productTurnId) !== 1)
  ) {
    throwServiceError("invalid_selection", "Selected product turns are incomplete or ambiguous");
  }

  const selectedTurnIds = new Set(
    rows
      .filter(
        (row) =>
          row.kind === "turnHeader" &&
          row.productTurnId !== undefined &&
          selectedProductTurnIds.has(row.productTurnId),
      )
      .map((row) => row.turnId),
  );

  return {
    productTurnIds: orderedProductTurnIds,
    // The old projection may be missing productTurnId; as long as the turnId falls in the selected round, it must be retained so that the verification can be explicitly rejected.
    // You cannot publish an incomplete session after silently dropping lines during filtering.
    rows: rows.filter(
      (row) =>
        (row.productTurnId !== undefined && selectedProductTurnIds.has(row.productTurnId)) ||
        (row.productTurnId === undefined && selectedTurnIds.has(row.turnId)),
    ),
  };
}

export class ConversationShareService implements IConversationShareService {
  private readonly pixcodeAgentService: ConversationShareAgentService;
  private readonly client: ConversationShareHttpClient;
  private readonly artifactSource: ConversationShareArtifactSource;
  private readonly confirmPollIntervalMs: number;
  private readonly confirmPollTimeoutMs: number;
  private readonly now: () => number;
  private readonly sleep: (delayMs: number) => Promise<void>;
  private readonly progressEmitters = new Map<string, Emitter<ConversationSharePublishProgress>>();
  private readonly importProgressEmitters = new Map<
    string,
    Emitter<ConversationShareImportProgress>
  >();
  private readonly pixcodeSessionService?: Pick<
    IPixCodeSessionService,
    "createSession" | "listSessions"
  >;
  private readonly download: (url: string, init?: { signal?: AbortSignal }) => Promise<Response>;
  private readonly downloadTimeoutMs: number;
  private readonly conversationWorkspaceRoot: string;
  private readonly shareWebUrl: string;
  private readonly importIndexPath: string;
  private readonly logger: ServiceLogger;
  private readonly publishPhases = new Map<string, ConversationSharePublishProgress["phase"]>();
  // The selection phase shares the "final visible card" boundary with the publish phase; publish will still re-stat/read, but not
  // Include candidates that have been hidden by the UI due to missingness during the selection phase.
  //
  // Life cycle: desktop host is a permanent process. This table originally only deleted a single entry when the stat was not settled.
  // It will increase monotonically with the time of use. There are now two recycling processes: publishing the final state and cleaning it according to the session prefix;
  // And the FIFO upper limit during set (covering the path where users give up sharing midway and never publish).
  private readonly previewPreflightSnapshots = new Map<
    string,
    ConversationSharePreviewPreflightSnapshot
  >();
  private readonly completedImports = new Map<string, ImportConversationShareResult>();
  private readonly completedImportsByWorkspace = new Map<string, ImportConversationShareResult>();
  private readonly inFlightImports = new Map<string, Promise<ImportConversationShareResult>>();
  private readonly inFlightImportsByWorkspace = new Map<
    string,
    Promise<ImportConversationShareResult>
  >();
  private completedImportsLoaded!: Promise<void>;
  private importIndexWriteChain: Promise<void> = Promise.resolve();

  constructor(options: ConversationShareServiceOptions) {
    this.pixcodeAgentService = options.pixcodeAgentService;
    this.client = options.client;
    this.artifactSource = options.artifactSource;
    this.confirmPollIntervalMs = options.confirmPollIntervalMs ?? DEFAULT_CONFIRM_POLL_INTERVAL_MS;
    this.confirmPollTimeoutMs = options.confirmPollTimeoutMs ?? DEFAULT_CONFIRM_POLL_TIMEOUT_MS;
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? wait;
    this.pixcodeSessionService = options.pixcodeSessionService;
    this.download = options.download ?? ((url, init) => fetch(url, { signal: init?.signal }));
    this.downloadTimeoutMs = options.downloadTimeoutMs ?? DOWNLOAD_TIMEOUT_MS;
    this.conversationWorkspaceRoot =
      options.conversationWorkspaceRoot ?? getConversationWorkspaceDir();
    // Write down everything about the production station https://pixcode.uthakkan.in/cn/share, so the test environment (API base Walk
    // After the configured PixCode origin) is imported, the backlink still points to the production site, and the dotted dividing line opens the sharing of another environment.
    // Use the same environment parser as the API base instead (buildRuntimePixCodeApiUrl also uses it) to ensure the same environment.
    // Priority unchanged: explicit option > PIXCODE_CONVERSATION_SHARE_WEB_URL > deduced by environment.
    this.shareWebUrl = (
      options.shareWebUrl ??
      process.env.PIXCODE_CONVERSATION_SHARE_WEB_URL ??
      `${resolveRuntimePixCodeEndpointOrigin(process.env)}/cn/share`
    ).replace(/\/+$/u, "");
    this.importIndexPath = join(this.conversationWorkspaceRoot, ".pixcode-share-imports.json");
    this.logger = options.logger ?? createServiceLogger("conversation-share");
    this.completedImportsLoaded = this.loadCompletedImportIndex();
    if (this.pixcodeSessionService) {
      void this.cleanupAbandonedImports().catch(() => undefined);
    }
  }

  getCapabilities() {
    return this.client.getCapabilities();
  }

  /** Write a preflight snapshot and evict the oldest entries in insertion order when the upper limit is exceeded (Map maintains insertion order). */
  private setPreviewPreflightSnapshot(
    key: string,
    snapshot: ConversationSharePreviewPreflightSnapshot,
  ): void {
    // When rewriting the same key, delete it first and then insert it, so that it returns to the end of the insertion order. Elimination is the real "most recently updated" key.
    this.previewPreflightSnapshots.delete(key);
    this.previewPreflightSnapshots.set(key, snapshot);
    while (this.previewPreflightSnapshots.size > PREVIEW_PREFLIGHT_SNAPSHOT_MAX_ENTRIES) {
      const oldestKey = this.previewPreflightSnapshots.keys().next().value;
      if (oldestKey === undefined) break;
      this.previewPreflightSnapshots.delete(oldestKey);
    }
  }

  /** Recycle all preflight snapshots of the workspace+session after sharing. */
  private clearPreviewPreflightSnapshots(
    input: Pick<
      PublishTextConversationInput | ConversationSharePreflightInput,
      "workspacePath" | "workspaceIdentity" | "remoteSessionId" | "sessionId"
    >,
  ): void {
    const prefix = previewPreflightKey(input, "");
    for (const key of this.previewPreflightSnapshots.keys()) {
      if (key.startsWith(prefix)) this.previewPreflightSnapshots.delete(key);
    }
  }

  async preflight(
    input: ConversationSharePreflightInput,
  ): Promise<ConversationSharePreflightResult> {
    try {
      return await this.preflightWithAgent(input, this.pixcodeAgentService);
    } catch (error) {
      throw normalizeConversationShareConnectionError(error);
    }
  }

  private async preflightWithAgent(
    input: ConversationSharePreflightInput,
    agentService: ConversationShareAgentService,
  ): Promise<ConversationSharePreflightResult> {
    const capabilities = await this.client.getCapabilities();
    const supportedArtifactTypes = allowedArtifactSummaries(capabilities);
    const ttlOptions = resolveConversationShareTtlOptions(capabilities);
    const conversation = await this.loadAllRows(input, agentService);
    const blockingIssues: ConversationShareFailureIssue[] = [];
    const skippableWarnings: ConversationShareFailureIssue[] = [];
    const deferredIssues: ConversationShareFailureIssue[] = [];

    let selected: { rows: WireConversationRow[]; productTurnIds: string[] };
    try {
      selected = selectRows(conversation.rows, input.selection);
    } catch (error) {
      if (error instanceof ConversationShareServiceError) {
        blockingIssues.push({
          code: "invalid_selection",
          scope: "conversation",
        });
      } else {
        throw error;
      }
      return {
        revision: conversation.revision,
        logEpoch: conversation.logEpoch,
        capabilitiesFingerprint: capabilitiesFingerprint(capabilities),
        blockingIssues,
        skippableWarnings,
        deferredIssues,
        supportedArtifactTypes,
        ...(ttlOptions ? { ttlOptions } : {}),
        turnResults: [],
      };
    }

    const inlineImages = materializeConversationShareInlineImages(
      removeIndependentArtifactRows(sanitizeUnsupportedShareStructures(selected.rows)),
      capabilities,
      turnOrdinalByProductTurn(conversation.rows),
    );
    const artifactSanitized = sanitizeUnsupportedShareArtifacts(
      inlineImages.rows,
      capabilities,
      conversation.rows,
    );
    const workflowSnapshot = await collectConversationShareWorkflowSnapshot({
      agent: agentService,
      input,
      rows: artifactSanitized.rows,
      allRows: conversation.rows,
      capabilities,
      capturedAt: this.now(),
      preflight: true,
    });
    if (!supportsConversationShareContent(capabilities, "tool-presentation")) {
      for (const row of selected.rows) {
        if (
          row.kind === "toolCall" &&
          (projectShareToolDisplay(row.output?.display) || row.display?.kind === "node_repl_images")
        )
          inlineImages.warnings.push({
            code: "content_unavailable",
            scope: "turn",
            productTurnId: row.productTurnId,
            rowId: row.rowId,
          });
      }
    }
    const selectedRows = workflowSnapshot.rows;
    const contentWarnings: ConversationShareFailureIssue[] = workflowSnapshot.drafts.flatMap(
      (draft) =>
        draft.payload.unavailable ||
        draft.payload.artifacts.some((artifact) => artifact.unavailable) ||
        !supportsConversationShareContent(capabilities)
          ? [
              {
                code: "content_unavailable",
                scope: "turn",
                productTurnId: draft.productTurnId,
                turnOrdinal: turnOrdinalByProductTurn(conversation.rows).get(draft.productTurnId),
              },
            ]
          : [],
    );
    skippableWarnings.push(
      ...inlineImages.warnings,
      ...artifactSanitized.warnings,
      ...contentWarnings,
    );
    blockingIssues.push(...collectShareStructureIssues(selectedRows, conversation.rows));
    let hasShareableContent = selectedRows.some((row) => {
      if (row.kind === "turnHeader" || row.kind === "timelineMarker") return false;
      if (row.kind === "assistantText" || row.kind === "reasoning")
        return row.text.trim().length > 0;
      if (row.kind === "userInput") return row.text.trim().length > 0;
      if (row.kind === "toolCall") {
        return Boolean(
          row.inputText?.trim() || row.output?.text?.trim() || row.error?.message?.trim(),
        );
      }
      return true;
    });

    const turnOrdinalByProductTurnId = turnOrdinalByProductTurn(conversation.rows);
    // The preflight phase determines the number and total size of files (user attachments, embedded images, visible preview files) that will be uploaded.
    // Reason for fix: Previously, the maximum number/total size limit was only checked based on embedded images. Attachments and preview files were not included until publishing.
    // The user clicked to generate before it failed. Workflow resources have separate budgets when released and are not included here, so they will only be undercounted and will not be blocked by mistake.
    //
    // The number and total size are functions of the "currently selected round", not properties of a particular round. Reason for repair: The over-limit items that were previously totaled in this batch
    // Hanging to each round without positioning, after the UI is cached by round, the preflight will not be re-checked if the round is canceled, and the old over-limit items are always blocked from being generated;
    // When checking round by round, each batch is only counted as a new round, and it will never exceed the limit. Now press the wheel to record "deduplication key → number of bytes", and press the current
    // Select aggregation (same as rowBudget). The deduplication key is consistent with the publishing standard, and the same preview file referenced across rounds is only counted once.
    const artifactBudgetByTurn = new Map<string, Map<string, number>>();
    const addArtifactBudgetItem = (
      productTurnId: string | undefined,
      rawKey: string,
      bytes: number,
    ) => {
      if (!productTurnId) return;
      const items = artifactBudgetByTurn.get(productTurnId) ?? new Map<string, number>();
      // The key is only used for deduplication; the summary is obtained and the local path is not brought into the UI cache.
      items.set(createHash("sha256").update(rawKey).digest("hex").slice(0, 24), bytes);
      artifactBudgetByTurn.set(productTurnId, items);
    };
    // First collect the attachments that require stat, then run them in bounded parallel, and finally sort them in the original order.
    // The purpose of splitting it into two rounds is to obtain the benefits of remote concurrency while making the order of issue generation consistent with serial implementation.
    const attachmentChecks: {
      row: Extract<WireConversationRow, { kind: "userInput" }> & {
        entityId: string;
      };
      attachmentIndex: number;
      attachment: NonNullable<
        Extract<WireConversationRow, { kind: "userInput" }>["attachments"]
      >[number];
      allowed: ReturnType<typeof matchShareFileArtifact>;
      baseIssue: Omit<ConversationShareFailureIssue, "code">;
    }[] = [];
    for (const row of selectedRows) {
      if (row.kind !== "userInput" || !row.attachments) continue;
      for (const [attachmentIndex, attachment] of row.attachments.entries()) {
        const extension = shareFileExtension(attachment.fileName);
        const mimeType = normalizeShareMimeType(attachment.mime);
        const allowed = matchShareFileArtifact(capabilities, attachment.fileName, attachment.mime);
        const baseIssue = {
          scope: "artifact" as const,
          rowId: row.rowId,
          ...(row.productTurnId && turnOrdinalByProductTurnId.has(row.productTurnId)
            ? { turnOrdinal: turnOrdinalByProductTurnId.get(row.productTurnId) }
            : {}),
          ...(row.productTurnId ? { productTurnId: row.productTurnId } : {}),
          artifactDisplayName: attachmentDisplayName(attachment.fileName),
          ...(extension ? { extension } : {}),
          mimeType,
          ...(allowed
            ? { artifactType: allowed.artifactType }
            : { artifactType: extension ?? "unknown" }),
          allowedArtifacts: supportedArtifactTypes,
        } satisfies Partial<ConversationShareFailureIssue>;
        if (!row.entityId) {
          blockingIssues.push({
            code: "input_attachment",
            scope: "artifact",
            rowId: row.rowId,
            ...(baseIssue.turnOrdinal === undefined ? {} : { turnOrdinal: baseIssue.turnOrdinal }),
            ...(baseIssue.productTurnId === undefined
              ? {}
              : { productTurnId: baseIssue.productTurnId }),
            artifactDisplayName: attachmentDisplayName(attachment.fileName),
          });
          continue;
        }
        attachmentChecks.push({
          row: { ...row, entityId: row.entityId },
          attachmentIndex,
          attachment,
          allowed,
          baseIssue,
        });
      }
    }
    const attachmentStats = await mapWithConcurrency(
      attachmentChecks,
      SHARE_PREFLIGHT_STAT_CONCURRENCY,
      (check) =>
        settle(() =>
          agentService.conversationAttachmentStatV4({
            workspacePath: input.workspacePath,
            ...(input.workspaceIdentity ? { workspaceIdentity: input.workspaceIdentity } : {}),
            ...(input.remoteSessionId ? { remoteSessionId: input.remoteSessionId } : {}),
            sessionId: input.sessionId,
            target: { rowId: check.row.rowId, entityId: check.row.entityId },
            attachmentIndex: check.attachmentIndex,
            ref: check.attachment.ref,
          }),
        ),
    );
    for (const [checkIndex, check] of attachmentChecks.entries()) {
      const { row, attachment, allowed, baseIssue } = check;
      const settled = attachmentStats[checkIndex]!;
      if (settled.ok) {
        const stat = settled.value;
        if (!allowed) {
          // Even if the type is not supported, the selection phase existence check must be completed first; only existing attachments are displayed.
          // artifact_type_not_allowed, to avoid falsely reporting cleaned attachments as capability issues.
          //
          // Type determination must precede volume determination: unsupported types will not be uploaded at all, and their size
          // It’s not about sharing. In turn, "Format not supported (can be skipped)" will be upgraded to "Volume exceeds limit (blocked)".
          // Users are stuck with errors that even a single compression can't fix.
          skippableWarnings.push({
            code: "artifact_type_not_allowed",
            ...baseIssue,
          });
        } else if (stat.totalBytes > capabilities.max_artifact_bytes) {
          blockingIssues.push({
            code: "artifact_size_limit",
            ...baseIssue,
            actual: stat.totalBytes,
            limit: capabilities.max_artifact_bytes,
          });
        } else if (attachment.bytes > 0 && stat.totalBytes !== attachment.bytes) {
          skippableWarnings.push({
            code: "artifact_changed",
            ...baseIssue,
            availability: "changed",
          });
        } else {
          hasShareableContent = true;
          // The same caliber as sourceRef (input:<rowId>:<index>) in the publishing phase: each attachment is uploaded separately.
          addArtifactBudgetItem(
            row.productTurnId,
            `input:${row.rowId}:${check.attachmentIndex}`,
            stat.totalBytes,
          );
        }
      } else {
        const error = settled.error;
        if (isAttachmentAuthorizationError(error)) {
          blockingIssues.push({
            code: "artifact_protocol_not_ready",
            scope: "artifact",
            rowId: row.rowId,
            ...(baseIssue.turnOrdinal === undefined ? {} : { turnOrdinal: baseIssue.turnOrdinal }),
            ...(baseIssue.productTurnId === undefined
              ? {}
              : { productTurnId: baseIssue.productTurnId }),
            artifactDisplayName: attachmentDisplayName(attachment.fileName),
          });
        } else if (isAttachmentTooLargeError(error)) {
          // When the attachment is so large that it cannot even be expressed in stat, it is still blocked by the "known capacity exceeded".
          // Never downgrade to a deferred - that will cause the release to silently drop the attachment.
          blockingIssues.push({
            code: "artifact_size_limit",
            ...baseIssue,
            limit: capabilities.max_artifact_bytes,
          });
        } else if (isDefiniteMissingAttachment(error)) {
          skippableWarnings.push({
            code: "input_attachment_unavailable",
            ...baseIssue,
            availability: "not_found",
          });
        } else {
          hasShareableContent = true;
          deferredIssues.push({
            code: "artifact_read_failed",
            ...baseIssue,
            availability: "unknown",
          });
        }
      }
    }

    if (!hasShareableContent) {
      blockingIssues.push({
        code: "no_shareable_content",
        scope: "conversation",
      });
    }

    if (blockingIssues.length > 0) {
      const sanitizedBlockingIssues = sanitizeConversationShareIssues(blockingIssues);
      const sanitizedWarnings = sanitizeConversationShareIssues(skippableWarnings);
      const sanitizedDeferred = sanitizeConversationShareIssues(deferredIssues);
      return {
        revision: conversation.revision,
        logEpoch: conversation.logEpoch,
        capabilitiesFingerprint: capabilitiesFingerprint(capabilities),
        blockingIssues: sanitizedBlockingIssues.issues,
        skippableWarnings: sanitizedWarnings.issues,
        deferredIssues: sanitizedDeferred.issues,
        supportedArtifactTypes,
        ...(ttlOptions ? { ttlOptions } : {}),
        turnResults: buildTurnPreflightResults(
          selected.productTurnIds,
          turnOrdinalByProductTurnId,
          sanitizedBlockingIssues.issues,
          sanitizedWarnings.issues,
          sanitizedDeferred.issues,
        ),
      };
    }

    const registeredProjection = buildConversationSharePublicProjection({
      rows: selectedRows,
      selectedProductTurnIds: selected.productTurnIds,
      toolPresentation: supportsConversationShareContent(capabilities, "tool-presentation"),
      toolImages: inlineImages.toolImages,
      sourceRows: conversation.rows,
    });
    if (registeredProjection.rows.length > capabilities.max_rows) {
      blockingIssues.push({
        code: "rows_limit",
        scope: "conversation",
        actual: registeredProjection.rows.length,
        limit: capabilities.max_rows,
      });
    }
    const manifestIssues = this.collectArtifactManifestIssues(
      capabilities,
      registeredProjection.artifacts,
    ).map((issue) => {
      // The capacity issue of embedded images must be addressed with turn positioning, otherwise file-level blocking will be missed when splitting the turn cache.
      const row = selectedRows.find(
        (candidate) =>
          candidate.kind === "artifact" && candidate.displayName === issue.artifactDisplayName,
      );
      return row
        ? {
            ...issue,
            rowId: row.rowId,
            productTurnId: row.productTurnId,
            turnOrdinal: rowTurnOrdinal(row, turnOrdinalByProductTurnId),
          }
        : issue;
    });
    blockingIssues.push(
      ...manifestIssues.filter(
        (issue) =>
          issue.code !== "artifact_type_not_allowed" &&
          issue.code !== "artifact_count_limit" &&
          issue.code !== "artifact_total_size_limit",
      ),
    );
    // The public projection assigns public round IDs in the order of selected.productTurnIds, and the two sets of subscripts correspond one to one.
    const localProductTurnIdByPublicId = new Map(
      registeredProjection.selectedProductTurnIds.map((publicId, index) => [
        publicId,
        selected.productTurnIds[index]!,
      ]),
    );
    for (const artifact of registeredProjection.artifacts) {
      addArtifactBudgetItem(
        localProductTurnIdByPublicId.get(artifact.descriptor.producer_product_turn_id),
        `registered:${artifact.sourceRef}`,
        artifact.descriptor.size_bytes,
      );
    }
    skippableWarnings.push(
      ...manifestIssues.filter((issue) => issue.code === "artifact_type_not_allowed"),
    );

    const headersByProductTurnId = new Map<
      string,
      Extract<WireConversationRow, { kind: "turnHeader" }>
    >();
    const assistantTextByProductTurnId = new Map<string, string[]>();
    for (const row of selectedRows) {
      if (row.kind === "turnHeader" && row.productTurnId) {
        headersByProductTurnId.set(row.productTurnId, row);
      }
      if (row.kind === "assistantText" && row.productTurnId && !isWorkflowShareFallbackRow(row)) {
        const texts = assistantTextByProductTurnId.get(row.productTurnId) ?? [];
        texts.push(row.text);
        assistantTextByProductTurnId.set(row.productTurnId, texts);
      }
    }

    for (const [productTurnId, textParts] of assistantTextByProductTurnId) {
      const header = headersByProductTurnId.get(productTurnId);
      if (!header) continue;
      const assistantText = textParts.join("\n\n");
      const references = extractConversationPreviewFileReferences(
        assistantText,
        input.workspacePath,
      );
      const needsFileChanges = references.some(
        (reference) => reference.kind === "markdown" || reference.kind === "html",
      );
      let fileChanges: Array<{ path: string; state: "active" | "reverted" }> | undefined;
      if (needsFileChanges && header.fileChanges?.state !== "reverted") {
        if (!header.entityId) {
          deferredIssues.push({
            code: "artifact_read_failed",
            scope: "artifact",
            rowId: header.rowId,
            turnOrdinal: turnOrdinalByProductTurnId.get(productTurnId),
            productTurnId,
            availability: "unknown",
          });
          continue;
        }
        const result = await agentService.conversationFileChangesV4({
          workspacePath: input.workspacePath,
          ...(input.workspaceIdentity ? { workspaceIdentity: input.workspaceIdentity } : {}),
          ...(input.remoteSessionId ? { remoteSessionId: input.remoteSessionId } : {}),
          sessionId: input.sessionId,
          target: { rowId: header.rowId, entityId: header.entityId },
          baseRevision: conversation.revision,
          baseLogEpoch: conversation.logEpoch,
        });
        fileChanges = result.items.map((item) => ({
          path: item.path,
          state: result.state === "reverted" ? ("reverted" as const) : ("active" as const),
        }));
      }

      const candidates = buildConversationPreviewArtifactCandidates({
        assistantText,
        productTurnId,
        workspacePath: input.workspacePath,
        fileChanges,
      });
      const visibleCandidates: ConversationPreviewArtifactCandidate[] = [];
      const visibleCandidateStats = new Map<string, { size: number; canonicalPath: string }>();
      const previewCanonicalPaths = new Set<string>();
      let previewStatSettled = this.artifactSource.stat !== undefined;
      // stat is initiated concurrently, and the judgment is still performed in the original order of candidates: deduplication and the upper limit of visible cards both depend on the order.
      // Each stat is a round trip in the remote workspace.
      const artifactSourceStat = this.artifactSource.stat;
      const candidateStats = artifactSourceStat
        ? await mapWithConcurrency(candidates, SHARE_PREFLIGHT_STAT_CONCURRENCY, (candidate) =>
            settle(() =>
              artifactSourceStat({
                workspacePath: input.workspacePath,
                ref: candidate.sourceRef,
              }),
            ),
          )
        : [];
      for (const [candidateIndex, candidate] of candidates.entries()) {
        const issue = {
          scope: "artifact" as const,
          rowId: header.rowId,
          turnOrdinal: turnOrdinalByProductTurnId.get(productTurnId),
          productTurnId,
          artifactDisplayName: candidate.displayName,
          artifactType: candidate.artifactType,
          extension: shareFileExtension(candidate.displayName),
          mimeType: candidate.mimeType,
          allowedArtifacts: supportedArtifactTypes,
        } satisfies Omit<ConversationShareFailureIssue, "code">;

        // First check all paths within the candidate limit, and then get the same visible card limit for the UI from the existing paths.
        // In this way, the existence check of subsequent candidates will not be missed just because the first few files exist.
        const settled = candidateStats[candidateIndex];
        if (!settled) {
          previewStatSettled = false;
          deferredIssues.push({
            code: "artifact_read_failed",
            ...issue,
            availability: "unknown",
          });
          continue;
        }
        if (settled.ok) {
          if (previewCanonicalPaths.has(settled.value.canonicalPath)) continue;
          previewCanonicalPaths.add(settled.value.canonicalPath);
        } else {
          if (isMissingArtifactReadError(settled.error)) {
            // When the Assistant preview file no longer exists, the UI will not display this card, so no Share warning will be generated.
            continue;
          }
          previewStatSettled = false;
          deferredIssues.push({
            code: "artifact_read_failed",
            ...issue,
            availability: "unknown",
          });
          continue;
        }
        if (visibleCandidates.length < CONVERSATION_PREVIEW_CARD_VISIBLE_LIMIT) {
          visibleCandidates.push(candidate);
          visibleCandidateStats.set(candidate.sourceRef, settled.value);
        }
      }

      for (const candidate of visibleCandidates) {
        const issue = {
          scope: "artifact" as const,
          rowId: header.rowId,
          turnOrdinal: turnOrdinalByProductTurnId.get(productTurnId),
          productTurnId,
          artifactDisplayName: candidate.displayName,
          artifactType: candidate.artifactType,
          extension: shareFileExtension(candidate.displayName),
          mimeType: candidate.mimeType,
          allowedArtifacts: supportedArtifactTypes,
        } satisfies Omit<ConversationShareFailureIssue, "code">;
        // The same judgment as in the publishing stage: match the extension of sourceRef, and the video/audio does not enter the uploadable manifest.
        const allowed = matchAllowedArtifact(capabilities, candidate);
        const candidateStat = visibleCandidateStats.get(candidate.sourceRef);
        if (!allowed) {
          skippableWarnings.push({ code: "artifact_type_not_allowed", ...issue });
          continue;
        }
        // The wheel has been deduplicated according to the real path. When the same file is referenced across rounds, the judgment is made in each round: only canceling one of the rounds, the release will still read it;
        // The quantity/total size is aggregated in the UI according to the deduplication key of the canonical path, and is only counted once across rounds.
        if (!candidateStat) continue;
        if (candidateStat.size > capabilities.max_artifact_bytes) {
          // Reason for repair: The preflight only checks the existence and type of the preview file, not the size; the over-limit file will not be read until it is published.
          // limit_exceeded without file information makes the entire publish fail. stat has given the size, which is the same as the user attachment.
          // Confirm blocking is reported in advance, and specify the file and upper limit.
          blockingIssues.push({
            code: "artifact_size_limit",
            ...issue,
            actual: candidateStat.size,
            limit: capabilities.max_artifact_bytes,
          });
          continue;
        }
        addArtifactBudgetItem(
          productTurnId,
          `preview:${candidateStat.canonicalPath}`,
          candidateStat.size,
        );
      }
      const snapshotKey = previewPreflightKey(input, productTurnId);
      if (previewStatSettled) {
        this.setPreviewPreflightSnapshot(snapshotKey, {
          revision: conversation.revision,
          logEpoch: conversation.logEpoch,
          capabilitiesFingerprint: capabilitiesFingerprint(capabilities),
          candidateFingerprint: getConversationSharePreviewCandidateFingerprint(candidates),
          visibleSourceRefs: visibleCandidates.map((candidate) => candidate.sourceRef),
        });
      } else {
        this.previewPreflightSnapshots.delete(snapshotKey);
      }
    }

    // Batch totals are only used for top-level results (old UI and downgrade when turnResults is missing); turn-by-turn results do not have these two items.
    // Recalculated by the UI using artifactBudget based on the current selection.
    const batchArtifactItems = new Map(
      [...artifactBudgetByTurn.values()].flatMap((items) => [...items]),
    );
    const batchArtifactBytes = [...batchArtifactItems.values()].reduce(
      (total, bytes) => total + bytes,
      0,
    );
    if (batchArtifactItems.size > capabilities.max_artifact_count) {
      blockingIssues.push({
        code: "artifact_count_limit",
        scope: "conversation",
        actual: batchArtifactItems.size,
        limit: capabilities.max_artifact_count,
      });
    }
    if (batchArtifactBytes > capabilities.max_total_artifact_bytes) {
      blockingIssues.push({
        code: "artifact_total_size_limit",
        scope: "conversation",
        actual: batchArtifactBytes,
        limit: capabilities.max_total_artifact_bytes,
      });
    }

    const sanitizedBlockingIssues = sanitizeConversationShareIssues(blockingIssues);
    const sanitizedWarnings = sanitizeConversationShareIssues(skippableWarnings);
    const sanitizedDeferred = sanitizeConversationShareIssues(deferredIssues);
    return {
      revision: conversation.revision,
      logEpoch: conversation.logEpoch,
      capabilitiesFingerprint: capabilitiesFingerprint(capabilities),
      blockingIssues: sanitizedBlockingIssues.issues,
      skippableWarnings: sanitizedWarnings.issues,
      deferredIssues: sanitizedDeferred.issues,
      supportedArtifactTypes,
      ...(ttlOptions ? { ttlOptions } : {}),
      turnResults: buildTurnPreflightResults(
        selected.productTurnIds,
        turnOrdinalByProductTurnId,
        sanitizedBlockingIssues.issues.filter(
          (issue) =>
            issue.code !== "artifact_count_limit" && issue.code !== "artifact_total_size_limit",
        ),
        sanitizedWarnings.issues,
        sanitizedDeferred.issues,
      ).map((result) => ({
        ...result,
        rowBudget: {
          count: registeredProjection.rows.filter(
            (row) =>
              row.productTurnId ===
              registeredProjection.selectedProductTurnIds[
                selected.productTurnIds.indexOf(result.productTurnId)
              ],
          ).length,
          limit: capabilities.max_rows,
        },
        artifactBudget: {
          items: [...(artifactBudgetByTurn.get(result.productTurnId) ?? [])].map(
            ([key, bytes]) => ({ key, bytes }),
          ),
          countLimit: capabilities.max_artifact_count,
          bytesLimit: capabilities.max_total_artifact_bytes,
        },
      })),
    };
  }

  getPreview(shareCode: string) {
    return this.client.getPreview(shareCode);
  }

  getContinuation(input: { shareCode: string; clientRequestId: string }) {
    return this.client.getContinuation(input.shareCode, {
      schema_version: 1,
      client_request_id: input.clientRequestId,
    });
  }

  listManagedShares(input: { cursor?: string }) {
    return this.client.listManagedShares(input.cursor);
  }

  revokeManagedShare(shareId: string) {
    return this.client.revokeManagedShare(shareId);
  }

  restoreManagedShare(shareId: string) {
    return this.client.restoreManagedShare(shareId);
  }

  deleteManagedShare(shareId: string) {
    return this.client.deleteManagedShare(shareId);
  }

  /** Host attachment internal facade: reuse the same business service and only replace the trusted Agent scope of V4 Rows/File query. */
  [conversationShareConnectionScopeFactory](
    agentService: ConversationShareAgentService,
  ): IConversationShareService {
    return {
      getCapabilities: () => this.getCapabilities(),
      preflight: async (input) => {
        try {
          return await this.preflightWithAgent(input, agentService);
        } catch (error) {
          throw normalizeConversationShareConnectionError(error);
        }
      },
      publish: (input, operationId) => this.publishWithAgent(input, operationId, agentService),
      onDynamicPublishProgress: (operationId) => this.onDynamicPublishProgress(operationId),
      importShare: (input, operationId) => this.importShare(input, operationId),
      onDynamicImportProgress: (operationId) => this.onDynamicImportProgress(operationId),
      getImportedConversation: (input) => this.getImportedConversation(input),
      getPreview: (shareCode) => this.getPreview(shareCode),
      getContinuation: (input) => this.getContinuation(input),
      listManagedShares: (input) => this.listManagedShares(input),
      revokeManagedShare: (shareId) => this.revokeManagedShare(shareId),
      restoreManagedShare: (shareId) => this.restoreManagedShare(shareId),
      deleteManagedShare: (shareId) => this.deleteManagedShare(shareId),
    };
  }

  onDynamicPublishProgress(operationId: string) {
    return this.getProgressEmitter(operationId).event;
  }

  onDynamicImportProgress(operationId: string) {
    return this.getImportProgressEmitter(operationId).event;
  }

  /**
   * Download bytes of a single artifact: with single request timeout (including read body) and Content-Length preflight.
   *
   * The download cannot be a naked fetch (without AbortSignal), and the size/SHA-256 verification cannot be in
   * ArrayBuffer() is executed only after - a hung connection will cause the import to stop indefinitely in the downloading phase (undici default
   * ~300s, the experience is equivalent to freezing); the tampered storage can also allow the client to read the entire large payload into the memory first
   * Discrepancies were found again. Timeout fails by network; Content-Length declaration exceeds size_bytes of manifest
   * Directly determine the integrity failure before reading the body and interrupt the connection - the integrity check is only guaranteed after the unbounded download
   * Correctness, client resources are not protected.
   */
  private async downloadArtifactBytes(
    artifact: ConversationShareContinuation["artifacts"][number],
  ): Promise<{ bytes: Uint8Array; responseMimeType?: string }> {
    const artifactIssue = (
      code: ConversationShareFailureIssue["code"],
      extra?: { actual?: number; limit?: number },
    ): ConversationShareFailureIssue => ({
      code,
      scope: "artifact",
      artifactDisplayName: artifact.display_name,
      artifactType: artifact.artifact_type,
      extension: artifact.extension,
      mimeType: artifact.mime_type,
      phase: "downloading",
      ...(extra?.actual === undefined ? {} : { actual: extra.actual }),
      ...(extra?.limit === undefined ? {} : { limit: extra.limit }),
    });
    const controller = new AbortController();
    const abortTimer = setTimeout(() => controller.abort(), this.downloadTimeoutMs);
    try {
      const response = await this.download(artifact.download_url, { signal: controller.signal });
      if (!response.ok) {
        throw new ConversationShareServiceError(
          "network",
          "Conversation artifact download failed",
          { issues: [artifactIssue("unknown")] },
        );
      }
      const declaredBytes = Number(response.headers.get("content-length"));
      if (Number.isFinite(declaredBytes) && declaredBytes > artifact.size_bytes) {
        // The body has been determined not to pass the verification: interrupt the connection first and then throw an error, and do not read the large response into the memory.
        controller.abort();
        throw new ConversationShareServiceError(
          "invalid_contract",
          "Conversation artifact integrity check failed",
          {
            issues: [
              artifactIssue("artifact_changed", {
                actual: declaredBytes,
                limit: artifact.size_bytes,
              }),
            ],
          },
        );
      }
      const bytes = new Uint8Array(await response.arrayBuffer());
      const responseMimeType = response.headers.get("content-type")?.split(";", 1)[0]?.trim();
      return { bytes, responseMimeType };
    } catch (error) {
      if (controller.signal.aborted && !(error instanceof ConversationShareServiceError)) {
        throw new ConversationShareServiceError(
          "network",
          "Conversation artifact download timed out",
          {
            issues: [artifactIssue("unknown")],
          },
        );
      }
      throw error;
    } finally {
      clearTimeout(abortTimer);
    }
  }

  async importShare(
    input: ImportConversationShareInput,
    operationId: string,
  ): Promise<ImportConversationShareResult> {
    await this.completedImportsLoaded;
    const workspaceKey = workspaceKeyOf(input.targetWorkspacePath, input.targetWorkspaceIdentity);
    const workspaceKeyedShare = importDedupeKey(input.shareCode, workspaceKey);
    const key = `${workspaceKeyedShare}\u0000${input.clientRequestId}`;
    const completed =
      this.completedImports.get(key) ?? this.completedImportsByWorkspace.get(workspaceKeyedShare);
    if (completed) {
      this.logger.info(undefined, "conversation share import reused", {
        operationId,
        phase: "complete",
      });
      return { ...completed, reused: true };
    }
    const inFlight =
      this.inFlightImports.get(key) ?? this.inFlightImportsByWorkspace.get(workspaceKeyedShare);
    if (inFlight) {
      return inFlight;
    }
    const promise = this.importShareInternal(input, operationId)
      .then((result) => {
        this.completedImports.set(key, result);
        this.completedImportsByWorkspace.set(workspaceKeyedShare, result);
        return this.persistCompletedImportIndex()
          .catch(() => undefined)
          .then(() => result);
      })
      .finally(() => {
        this.inFlightImports.delete(key);
      });
    this.inFlightImports.set(key, promise);
    this.inFlightImportsByWorkspace.set(workspaceKeyedShare, promise);
    void promise.then(
      () => {
        if (this.inFlightImportsByWorkspace.get(workspaceKeyedShare) === promise) {
          this.inFlightImportsByWorkspace.delete(workspaceKeyedShare);
        }
      },
      () => {
        if (this.inFlightImportsByWorkspace.get(workspaceKeyedShare) === promise) {
          this.inFlightImportsByWorkspace.delete(workspaceKeyedShare);
        }
      },
    );
    return promise;
  }

  private async importShareInternal(
    input: ImportConversationShareInput,
    operationId: string,
  ): Promise<ImportConversationShareResult> {
    if (!this.pixcodeSessionService) {
      throwServiceError("feature_disabled", "Conversation share import is unavailable");
    }
    // Both digests have been reviewed in ConversationShareHttpClient.getContinuation against the value sent as-is from the server.
    // You cannot recalculate the parsed product here: zod strips off unknown fields by default, so adding an optional field on the publishing side will make
    // All old clients calculated different hashes and misreported purely additive evolutions as "shared file verification failed".
    const continuation = await this.getContinuation(input);

    const remoteTarget =
      input.targetWorkspaceKind === "remote" || Boolean(input.targetWorkspaceIdentity);
    const workspacePath =
      input.targetWorkspacePath && !remoteTarget
        ? input.targetWorkspacePath
        : this.conversationWorkspaceRoot;
    const workspaceIdentity =
      input.targetWorkspaceIdentity && !remoteTarget ? input.targetWorkspaceIdentity : undefined;
    const shareRoot = join(workspacePath, ".pixcode-share");
    const importRoot = join(shareRoot, sanitizeFileSegment(continuation.share.share_id));
    const markerPath = join(importRoot, ".pixcode-share-import.json");
    const stagingPath = join(importRoot, ".share-import-staging");
    const finalArtifactsPath = join(importRoot, "shared-artifacts");
    const conversationPath = join(importRoot, "shared-conversation.json");
    const importId = randomUUID();
    const contextId = `shared-context-${randomUUID()}`;
    const sessionId = `share-import-${randomUUID()}`;
    // This URL will take a persistent provenance and sharedContextImport snapshot, and
    // sharedContextImportV2StateSchema only accepts the canonical /cn/share/<code>; durable records should not be
    // Store values ​​that change with the interface language (if the user switches languages ​​later, the wrong value will be saved). Localization is only done at presentation time.
    const shareUrl = `${this.shareWebUrl}/${encodeURIComponent(input.shareCode)}`;
    await mkdir(shareRoot, { recursive: true });
    try {
      const existingMarker = JSON.parse(await readFile(markerPath, "utf8")) as Record<
        string,
        unknown
      >;
      if (
        existingMarker.shareCode === input.shareCode &&
        typeof existingMarker.sessionId === "string" &&
        existingMarker.sessionId.startsWith("share-import-")
      ) {
        const sessions = await this.pixcodeSessionService.listSessions({
          workspacePath,
          limit: 100,
        });
        const existingSession = sessions.find(
          (item) => item.sessionId === existingMarker.sessionId,
        );
        if (
          existingSession &&
          typeof existingMarker.contextId === "string" &&
          typeof existingMarker.shareUrl === "string"
        ) {
          return {
            workspacePath,
            ...(workspaceIdentity ? { workspaceIdentity } : {}),
            sessionId: existingSession.sessionId,
            contextId: existingMarker.contextId,
            shareUrl: existingMarker.shareUrl,
            title: existingSession.title,
            reused: true,
          };
        }
        await rm(importRoot, { recursive: true, force: true });
      }
    } catch {
      // Continue creation when there is no marker or the marker is incomplete; directories other than this share will not be deleted.
    }
    // The semantics is "whether importRoot is still allowed to be deleted when it fails", not "I created it": once the session is submitted
    // It must be disarmed (see below after createSession).
    let importRootCleanupArmed = false;
    try {
      await mkdir(importRoot);
      importRootCleanupArmed = true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") {
        throwServiceError("unknown", "Conversation share import is already in progress");
      }
      throw error;
    }
    try {
      await writeFile(
        markerPath,
        JSON.stringify({
          importId,
          shareCode: input.shareCode,
          clientRequestId: input.clientRequestId,
          sessionId,
          shareId: continuation.share.share_id,
          contextId,
          shareUrl,
          workspaceKey: workspaceKeyOf(workspacePath, workspaceIdentity),
          phase: "preparing",
          createdAt: this.now(),
        }),
        "utf8",
      );
    } catch (error) {
      await rm(importRoot, { recursive: true, force: true }).catch(() => undefined);
      throw error;
    }
    try {
      await mkdir(stagingPath);
      const installedArtifacts: Array<{
        artifactId: string;
        workspaceRelativePath: string;
        displayName: string;
        mimeType: string;
        sha256: string;
      }> = [];
      const usedNames = new Set<string>();
      let completedArtifacts = 0;
      this.reportImportProgress(operationId, "downloading", 0, continuation.artifacts.length);
      await writeFile(
        markerPath,
        JSON.stringify({
          importId,
          shareCode: input.shareCode,
          clientRequestId: input.clientRequestId,
          sessionId,
          shareId: continuation.share.share_id,
          contextId,
          shareUrl,
          workspaceKey: workspaceKeyOf(workspacePath, workspaceIdentity),
          phase: "downloading",
          createdAt: this.now(),
        }),
        "utf8",
      );
      for (const artifact of continuation.artifacts) {
        const typeIssue = (code: ConversationShareFailureIssue["code"]) => ({
          code,
          scope: "artifact" as const,
          artifactDisplayName: artifact.display_name,
          artifactType: artifact.artifact_type,
          extension: artifact.extension,
          mimeType: artifact.mime_type,
          phase: "downloading" as const,
        });
        // The manifest is provided by the publisher, and the server only releases it according to the declaration field; the placement type must be determined by the local whitelist.
        const extension = importableArtifactExtension(artifact);
        if (!extension) {
          throw new ConversationShareServiceError(
            "invalid_contract",
            "Conversation artifact type is not importable",
            { issues: [typeIssue("artifact_type_not_allowed")] },
          );
        }
        const { bytes, responseMimeType } = await this.downloadArtifactBytes(artifact);
        const sha256 = createHash("sha256").update(bytes).digest("hex");
        if (bytes.byteLength !== artifact.size_bytes || sha256 !== artifact.sha256) {
          throw new ConversationShareServiceError(
            "invalid_contract",
            "Conversation artifact integrity check failed",
            {
              issues: [
                {
                  code: "artifact_changed",
                  scope: "artifact",
                  artifactDisplayName: artifact.display_name,
                  artifactType: artifact.artifact_type,
                  extension: artifact.extension,
                  mimeType: artifact.mime_type,
                  actual: bytes.byteLength,
                  limit: artifact.size_bytes,
                  phase: "downloading",
                },
              ],
            },
          );
        }
        // If the content-type is inconsistent, invalid_contract cannot be directly determined, otherwise the .md import will fail——
        // Object storage/CDN labels downloads according to their own rules (.md is often labeled text/plain or
        // application/octet-stream), regardless of the mime_type when published.
        //
        // The bytes up to this line have passed size + SHA-256 verification, and the manifest itself is covered by artifact_set_sha256,
        // So artifact.mime_type is the authoritative value, and the response header does not provide any additional integrity guarantee——
        // Using it as an access control will only cause false rejections. This is downgraded to recording and no longer blocked.
        if (
          responseMimeType &&
          responseMimeType.toLowerCase() !== artifact.mime_type.toLowerCase()
        ) {
          this.logger.info(undefined, "conversation share artifact content-type differs", {
            artifactType: artifact.artifact_type,
            extension: artifact.extension,
            expectedMimeType: artifact.mime_type,
            responseMimeType,
          });
        }
        if (!importedArtifactContentMatches(artifact.artifact_type, extension, bytes)) {
          throw new ConversationShareServiceError(
            "invalid_contract",
            "Conversation artifact content does not match its declared type",
            { issues: [typeIssue("artifact_format_mismatch")] },
          );
        }
        const fileName = uniqueImportedFileName(
          artifact.display_name,
          extension,
          artifact.artifact_id,
          usedNames,
        );
        const filePath = join(stagingPath, fileName);
        await writeFile(filePath, bytes);
        // Marking is only the second line of defense (the file extension is controlled). If you cannot write it, it will not block the import, but it will leave traces.
        await markImportedArtifactFromInternet(filePath).catch((error: unknown) => {
          this.logger.warn(undefined, "conversation share artifact download mark failed", {
            artifactType: artifact.artifact_type,
            extension,
            error: error instanceof Error ? error.message : String(error),
          });
        });
        installedArtifacts.push({
          artifactId: artifact.artifact_id,
          workspaceRelativePath: `.pixcode-share/${sanitizeFileSegment(continuation.share.share_id)}/shared-artifacts/${fileName}`,
          displayName: artifact.display_name,
          mimeType: artifact.mime_type,
          sha256: artifact.sha256,
        });
        completedArtifacts += 1;
        this.reportImportProgress(
          operationId,
          "downloading",
          completedArtifacts,
          continuation.artifacts.length,
        );
      }
      this.reportImportProgress(
        operationId,
        "installing",
        completedArtifacts,
        continuation.artifacts.length,
      );
      await writeFile(
        markerPath,
        JSON.stringify({
          importId,
          shareCode: input.shareCode,
          clientRequestId: input.clientRequestId,
          sessionId,
          shareId: continuation.share.share_id,
          contextId,
          shareUrl,
          workspaceKey: workspaceKeyOf(workspacePath, workspaceIdentity),
          phase: "installing",
          createdAt: this.now(),
        }),
        "utf8",
      );
      await rename(stagingPath, finalArtifactsPath);
      // Read-only blocks must be able to be opened permanently offline: the share may have expired or not yet been online, and the source cannot be returned during rendering.
      // Therefore, the public rows and the result object metadata are placed in the importRoot and deleted together with the failure cleanup.
      //
      // Write rawRows instead of parsing the product: rows and fields that are not recognized by the local end are still saved, and users can see them after upgrading.
      // It will not be permanently erased because the version on the day of import is older.
      await writeFile(
        conversationPath,
        JSON.stringify({
          formatVersion: IMPORTED_CONVERSATION_SHARE_FORMAT_VERSION,
          shareId: continuation.share.share_id,
          contextId,
          title: continuation.share.title,
          rows: continuation.rawRows,
          ...(continuation.content_blocks ? { content_blocks: continuation.content_blocks } : {}),
          artifacts: continuation.artifacts.map((artifact) => ({
            artifactId: artifact.artifact_id,
            displayName: artifact.display_name,
            mimeType: artifact.mime_type,
            workspaceRelativePath: installedArtifacts.find(
              (installed) => installed.artifactId === artifact.artifact_id,
            )?.workspaceRelativePath,
          })),
        }),
        "utf8",
      );
      const context = formatSharedContextV1({
        share: { shareId: continuation.share.share_id, title: continuation.share.title },
        rows: continuation.rows,
        installedArtifacts,
      });
      if (context.unsupportedKinds.length > 0) {
        // Shared_context on the model side is missing content: import is not blocked, but traces must be left.
        this.logger.info(undefined, "shared context skipped row kinds this build cannot format", {
          kinds: context.unsupportedKinds,
        });
      }
      this.reportImportProgress(
        operationId,
        "committing",
        completedArtifacts,
        continuation.artifacts.length,
      );
      await writeFile(
        markerPath,
        JSON.stringify({
          importId,
          shareCode: input.shareCode,
          clientRequestId: input.clientRequestId,
          sessionId,
          shareId: continuation.share.share_id,
          contextId,
          shareUrl,
          workspaceKey: workspaceKeyOf(workspacePath, workspaceIdentity),
          phase: "committing",
          createdAt: this.now(),
        }),
        "utf8",
      );
      const snapshot = await this.pixcodeSessionService.createSession({
        workspacePath,
        ...(workspaceIdentity ? { workspaceIdentity } : {}),
        sessionId,
        persistence: "immediate",
        importedHistory: {
          source: "sharedContext",
          // Prefix the session title to make the imported session easily identifiable in the task list.
          // Note that sharedContextImport.title is not read anywhere on the UI side (read only contextId/status/shareUrl),
          // So the prefix doesn't pollute the display; the CLI already writes session.title directly with importedHistory.title.
          title: formatImportedShareSessionTitle(continuation.share.title, input.locale),
          markdown: context.markdown,
          provenance: {
            shareId: continuation.share.share_id,
            contextId,
            shareUrl,
            status: "pending",
            projectionSha256: continuation.integrity.projection_sha256,
            artifactSetSha256: continuation.integrity.artifact_set_sha256,
            formatterVersion: 1,
            markdownSha256: context.markdownSha256,
            installedArtifacts: installedArtifacts.map((artifact) => ({
              artifactId: artifact.artifactId,
              workspaceRelativePath: artifact.workspaceRelativePath,
            })),
          },
        },
      });
      // The session has been submitted and its provenance refers to the one installed in importRoot
      // artifacts. Once an error is thrown during marker cleaning or progress reporting, the old catch will be rm -rf importRoot.
      // The user then gets a session that references the missing file. The failure radius must end before createSession,
      // Therefore, we should immediately disarm the cleanup here; markers are pure trace files, and the import should not fail if they cannot be deleted.
      importRootCleanupArmed = false;
      await rm(markerPath, { force: true }).catch(() => undefined);
      this.reportImportProgress(
        operationId,
        "complete",
        completedArtifacts,
        continuation.artifacts.length,
      );
      return {
        workspacePath,
        workspaceIdentity,
        sessionId: snapshot.session.sessionId,
        contextId,
        shareUrl,
        title: continuation.share.title,
        reused: false,
        ...(remoteTarget
          ? { fallbackReason: "remote_workspace" as const }
          : input.targetWorkspacePath
            ? {}
            : { fallbackReason: "default_workspace" as const }),
      };
    } catch (error) {
      // After the import is changed to fall into the existing workspace, deleting the workspace root directory will damage the user project;
      // Failed cleanup can only touch this import-owned subdirectory.
      if (importRootCleanupArmed) {
        await rm(importRoot, { recursive: true, force: true }).catch(() => undefined);
      }
      throw error;
    }
  }

  /**
   * Retrieve the public rows placed during import by contextId.
   *
   * The directory name uses share_id instead of contextId (the two are not equivalent), so scan .pixcode-share/ and download each
   * importRoot and compare the contextId in the file - no additional index maintenance is required, historical imports can also be read.
   * The content comes from the disk and crosses storage boundaries. It must pass through the schema and then be handed over to the rendering layer.
   */
  async getImportedConversation(input: {
    workspacePath: string;
    contextId: string;
  }): Promise<ImportedConversationShare | null> {
    const shareRoot = join(input.workspacePath, ".pixcode-share");
    let entries: Dirent[];
    try {
      entries = await readdir(shareRoot, { withFileTypes: true });
    } catch {
      return null;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      let parsed: unknown;
      try {
        parsed = JSON.parse(
          await readFile(join(shareRoot, entry.name, "shared-conversation.json"), "utf8"),
        );
      } catch {
        continue;
      }
      const validated = importedConversationShareFileSchema.safeParse(parsed);
      if (!validated.success || validated.data.contextId !== input.contextId) continue;
      const decoded = decodeConversationShareRows(validated.data.rows);
      // When the formatVersion is newer than the current version (the user reverts to the old version after importing the new version), unrecognizable lines will still be included.
      // unsupportedRowCount, let the UI issue a soft prompt - the content cannot be silently deleted.
      const unsupportedRowCount =
        decoded.unsupportedCount +
        (validated.data.formatVersion > IMPORTED_CONVERSATION_SHARE_FORMAT_VERSION ? 1 : 0);
      if (unsupportedRowCount > 0) {
        this.logger.info(
          undefined,
          "imported conversation share has content this build can't read",
          {
            formatVersion: validated.data.formatVersion,
            kinds: decoded.unsupportedKinds,
            droppedCount: decoded.unsupportedCount,
            keptCount: decoded.rows.length,
          },
        );
      }
      return {
        shareId: validated.data.shareId,
        contextId: validated.data.contextId,
        title: validated.data.title,
        rows: decoded.rows,
        contentBlocks: validated.data.content_blocks,
        artifacts: validated.data.artifacts,
        unsupportedRowCount,
      };
    }
    return null;
  }

  private async loadCompletedImportIndex(): Promise<void> {
    let raw: unknown;
    try {
      raw = JSON.parse(await readFile(this.importIndexPath, "utf8"));
    } catch {
      return;
    }
    if (!raw || typeof raw !== "object") return;
    for (const [key, value] of Object.entries(raw)) {
      if (!value || typeof value !== "object") continue;
      const record = value as Partial<ImportConversationShareResult>;
      if (
        typeof record.workspacePath !== "string" ||
        typeof record.sessionId !== "string" ||
        typeof record.title !== "string" ||
        typeof record.contextId !== "string" ||
        typeof record.shareUrl !== "string"
      ) {
        continue;
      }
      try {
        if (!(await stat(record.workspacePath)).isDirectory()) continue;
      } catch {
        continue;
      }
      const keyParts = key.split("\u0000");
      const shareCode = keyParts[0]!;
      const workspaceKey =
        keyParts[1] ?? workspaceKeyOf(record.workspacePath, record.workspaceIdentity);
      const workspaceKeyedShare = importDedupeKey(shareCode, workspaceKey);
      const result: ImportConversationShareResult = {
        workspacePath: record.workspacePath,
        ...(record.workspaceIdentity ? { workspaceIdentity: record.workspaceIdentity } : {}),
        sessionId: record.sessionId,
        contextId: record.contextId,
        shareUrl: record.shareUrl,
        title: record.title,
        reused: true,
      };
      this.completedImports.set(key, result);
      this.completedImportsByWorkspace.set(workspaceKeyedShare, result);
    }
  }

  private async writeCompletedImportIndexOnce(): Promise<void> {
    const data = Object.fromEntries(this.completedImports.entries());
    const temporaryPath = `${this.importIndexPath}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporaryPath, JSON.stringify(data), "utf8");
      await rename(temporaryPath, this.importIndexPath);
    } finally {
      await rm(temporaryPath, { force: true }).catch(() => undefined);
    }
  }

  private persistCompletedImportIndex(): Promise<void> {
    // The chain originally did not catch, and after the first write failed, importIndexWriteChain was permanently rejected.
    // After that, every persist becomes a silent no-op (the call point is also swallowed by .catch(() => undefined)).
    // Once the index is lost, there is no recovery source (the marker has been deleted when successful), and importing the same share again will hit mkdir EEXIST.
    // And it will always report "already in progress". Correction: The stored chain is always resolved and is only used for serialization;
    // The return value remains observable, allowing the caller to decide whether to swallow this failure.
    const run = this.importIndexWriteChain
      .catch(() => undefined)
      .then(() => this.writeCompletedImportIndexOnce());
    this.importIndexWriteChain = run.catch(() => undefined);
    return run;
  }

  async publish(input: PublishTextConversationInput, operationId: string) {
    return this.publishWithAgent(input, operationId, this.pixcodeAgentService);
  }

  private async publishWithAgent(
    input: PublishTextConversationInput,
    operationId: string,
    agentService: ConversationShareAgentService,
  ) {
    this.logger.info(undefined, "conversation share publish started", {
      operationId,
      accessMode: input.accessMode,
      selectionKind: input.selection.kind,
      remoteWorkspace: Boolean(input.workspaceIdentity || input.remoteSessionId),
    });
    try {
      const result = await this.publishInternal(input, operationId, agentService);
      this.logger.info(undefined, "conversation share publish completed", {
        operationId,
        phase: "complete",
      });
      // Once the release is successful, this sharing ends. The preflight snapshot of this session no longer has consumers: it will be recycled immediately.
      // Otherwise, a long-lived desktop host will accumulate workspace+session+turn entries indefinitely.
      this.clearPreviewPreflightSnapshots(input);
      return result;
    } catch (rawError) {
      const error = normalizeConversationShareConnectionError(rawError);
      const record =
        error !== null && typeof error === "object" ? (error as Record<string, unknown>) : null;
      this.logger.warn(undefined, "conversation share publish failed", {
        operationId,
        phase: this.publishPhases.get(operationId) ?? "collecting",
        kind: typeof record?.kind === "string" ? record.kind : "unknown",
        ...(typeof record?.reasonCode === "string" ? { reasonCode: record.reasonCode } : {}),
        ...(record?.diagnostics && typeof record.diagnostics === "object"
          ? { diagnostics: record.diagnostics }
          : {}),
        ...(typeof record?.status === "number" ? { status: record.status } : {}),
        ...(typeof record?.code === "number" ? { code: record.code } : {}),
        ...(typeof record?.requestId === "string" ? { requestId: record.requestId } : {}),
        ...(error instanceof ConversationShareClientError && error.details?.clientRequestId
          ? { clientRequestId: error.details.clientRequestId }
          : {}),
        errorName:
          typeof record?.name === "string"
            ? record.name
            : error instanceof Error
              ? error.name
              : "UnknownError",
      });
      throw error;
    } finally {
      this.publishPhases.delete(operationId);
    }
  }

  private async publishInternal(
    input: PublishTextConversationInput,
    operationId?: string,
    agentService: ConversationShareAgentService = this.pixcodeAgentService,
  ): Promise<ConversationShareRecord> {
    const report = (
      phase: ConversationSharePublishProgress["phase"],
      completedArtifacts = 0,
      totalArtifacts = 0,
      warnings?: {
        issues: readonly ConversationShareFailureIssue[];
        issueCount: number;
        omittedIssueCount: number;
      },
    ) => {
      if (!operationId) return;
      this.publishPhases.set(operationId, phase);
      this.logger.info(undefined, "conversation share publish phase changed", {
        operationId,
        phase,
        completedArtifacts,
        totalArtifacts,
        ...(warnings ? { warningCount: warnings.issueCount } : {}),
      });
      this.getProgressEmitter(operationId).fire({
        operationId,
        phase,
        completedArtifacts,
        totalArtifacts,
        ...(warnings
          ? { warnings: warnings.issues, omittedWarningCount: warnings.omittedIssueCount }
          : {}),
      });
    };
    report("collecting");
    if (!input.title.trim() || !input.clientRequestId.trim()) {
      throwServiceError("invalid_contract", "Share title and request identity are required");
    }
    if (!Number.isSafeInteger(input.disclosureAcceptedAt) || input.disclosureAcceptedAt <= 0) {
      throwServiceError("disclosure_required", "Explicit disclosure confirmation is required");
    }
    if (input.selection.kind === "rowAnchors" && input.selection.rowIds.length === 0) {
      throwServiceError("invalid_selection", "At least one conversation row must be selected");
    }

    const capabilities = await this.client.getCapabilities();
    if (!capabilities.access_modes.includes(input.accessMode)) {
      throwServiceError("feature_disabled", "Requested share access mode is unavailable");
    }
    // The server may roll back or change the configuration between preflight and release; if the validity period is unavailable, it will fail explicitly and cannot be silently changed to the default value.
    const ttlOptions = resolveConversationShareTtlOptions(capabilities);
    if (
      input.ttlMs !== undefined &&
      (!ttlOptions || input.ttlMs < ttlOptions.minMs || input.ttlMs > ttlOptions.maxMs)
    ) {
      throwServiceError("feature_disabled", "Requested share expiry is unavailable");
    }

    const conversation = await this.loadAllRows(input, agentService);
    const selected = selectRows(conversation.rows, input.selection);
    // Finalized structures that cannot be publicly hosted are downgraded first: delete fields or lose entire lines, and replace them with non-blocking prompts.
    // All subsequent projections and product discoveries are based on these sanitized rows.
    const inlineImages = materializeConversationShareInlineImages(
      removeIndependentArtifactRows(sanitizeUnsupportedShareStructures(selected.rows)),
      capabilities,
      turnOrdinalByProductTurn(conversation.rows),
    );
    const artifactSanitized = sanitizeUnsupportedShareArtifacts(
      inlineImages.rows,
      capabilities,
      conversation.rows,
    );
    const workflowSnapshot = await collectConversationShareWorkflowSnapshot({
      agent: agentService,
      input,
      rows: artifactSanitized.rows,
      allRows: conversation.rows,
      capabilities,
      capturedAt: this.now(),
    });
    if (!supportsConversationShareContent(capabilities, "tool-presentation")) {
      for (const row of selected.rows) {
        if (
          row.kind === "toolCall" &&
          (projectShareToolDisplay(row.output?.display) || row.display?.kind === "node_repl_images")
        )
          inlineImages.warnings.push({
            code: "content_unavailable",
            scope: "turn",
            productTurnId: row.productTurnId,
            rowId: row.rowId,
          });
      }
    }
    const selectedRows = workflowSnapshot.rows;
    const contentWarnings: ConversationShareFailureIssue[] = workflowSnapshot.drafts.flatMap(
      (draft) =>
        draft.payload.unavailable ||
        draft.payload.artifacts.some((artifact) => artifact.unavailable) ||
        !supportsConversationShareContent(capabilities)
          ? [
              {
                code: "content_unavailable",
                scope: "turn",
                productTurnId: draft.productTurnId,
                turnOrdinal: turnOrdinalByProductTurn(conversation.rows).get(draft.productTurnId),
              },
            ]
          : [],
    );
    const publishWarnings: ConversationShareFailureIssue[] = [
      ...inlineImages.warnings,
      ...artifactSanitized.warnings,
      ...contentWarnings,
    ];
    // Reason for repair: Previously, public projection exited directly when encountering the first unsupported structure, so users had no way of knowing which rounds needed to be canceled;
    // Now complete the structural pre-inspection of the entire set of selected content, return to the desensitized issues and let the UI give actionable suggestions one by one.
    const structureIssues = collectShareStructureIssues(selectedRows, conversation.rows);
    if (structureIssues.length > 0) {
      const structureKind = structureIssues.some(
        (issue) => issue.code === "artifact_protocol_not_ready",
      )
        ? "artifact_protocol_not_ready"
        : "invalid_conversation";
      throw new ConversationShareServiceError(
        structureKind,
        "Selected conversation contains unsupported structure",
        { issues: structureIssues },
      );
    }
    // The local running projection contains subagent details and write state ID, and the backend V1 will reject with 3205;
    // An independent public projection must be generated before confirm, and the selected local rows cannot be sent directly.
    const registeredProjection = buildConversationSharePublicProjection({
      rows: selectedRows,
      selectedProductTurnIds: selected.productTurnIds,
      toolPresentation: supportsConversationShareContent(capabilities, "tool-presentation"),
      toolImages: inlineImages.toolImages,
      sourceRows: conversation.rows,
    });
    this.validateArtifactManifest(capabilities, registeredProjection.artifacts);
    const preflightPreviewSnapshots = new Map<string, ConversationSharePreviewPreflightSnapshot>();
    for (const productTurnId of selected.productTurnIds) {
      const snapshot = this.previewPreflightSnapshots.get(
        previewPreflightKey(input, productTurnId),
      );
      if (snapshot) preflightPreviewSnapshots.set(productTurnId, snapshot);
    }
    const artifactSnapshot = await buildConversationShareArtifactSnapshot({
      pixcodeAgentService: agentService,
      artifactSource: this.artifactSource,
      input,
      selectedRows,
      registeredArtifacts: registeredProjection.artifacts,
      inlineBytesBySourceRef: new Map([
        ...inlineImages.bytesBySourceRef,
        ...workflowSnapshot.bytes,
      ]),
      capabilities,
      revision: conversation.revision,
      logEpoch: conversation.logEpoch,
      turnOrdinalByProductTurnId: turnOrdinalByProductTurn(conversation.rows),
      preflightPreviewSnapshots,
      currentCapabilitiesFingerprint: capabilitiesFingerprint(capabilities),
    });
    if (artifactSnapshot.issues.length > 0) {
      throw new ConversationShareServiceError(
        "artifact_not_allowed",
        "Conversation result artifacts are not allowed by server capabilities",
        { issues: artifactSnapshot.issues },
      );
    }
    if (artifactSnapshot.warnings.length > 0) {
      publishWarnings.push(...artifactSnapshot.warnings);
    }
    if (publishWarnings.length > 0) {
      // Non-blocking: When the file referenced in the text or the user input attachment cannot be materialized, publishing will continue as usual, but the sharer must
      // Know which real files are not linked; internal markers have been removed and inline images have been converted to artifacts.
      report("collecting", 0, 0, sanitizeConversationShareIssues(publishWarnings));
    }
    const publicProjection = buildConversationSharePublicProjection({
      rows: artifactSnapshot.rows,
      selectedProductTurnIds: selected.productTurnIds,
      additionalArtifacts: artifactSnapshot.additionalArtifacts,
      toolPresentation: supportsConversationShareContent(capabilities, "tool-presentation"),
      toolImages: inlineImages.toolImages,
      sourceRows: conversation.rows,
      ...(supportsConversationShareContent(capabilities)
        ? { contentDrafts: workflowSnapshot.drafts }
        : {}),
    });
    this.validateArtifactManifest(capabilities, publicProjection.artifacts);
    if (publicProjection.rows.length > capabilities.max_rows) {
      throw new ConversationShareServiceError(
        "limit_exceeded",
        "Conversation contains too many rows to share",
        {
          issues: [
            {
              code: "rows_limit",
              scope: "conversation",
              actual: publicProjection.rows.length,
              limit: capabilities.max_rows,
            },
          ],
        },
      );
    }

    const confirmRequest = buildConversationShareConfirmRequest({
      selected_product_turn_ids: publicProjection.selectedProductTurnIds,
      projection: {
        rows: publicProjection.rows,
        ...(publicProjection.contentBlocks
          ? { content_blocks: publicProjection.contentBlocks }
          : {}),
      },
      artifacts: publicProjection.artifacts.map((artifact) => artifact.descriptor),
      disclosure_confirmation: {
        version: 1,
        accepted_at: input.disclosureAcceptedAt,
        acknowledged_no_secret_detection: true,
      },
    });
    if (
      Buffer.byteLength(JSON.stringify(confirmRequest), "utf8") > capabilities.max_payload_bytes
    ) {
      const actualBytes = Buffer.byteLength(JSON.stringify(confirmRequest), "utf8");
      throw new ConversationShareServiceError(
        "limit_exceeded",
        "Conversation share payload is too large",
        {
          issues: [
            {
              code: "payload_size_limit",
              scope: "conversation",
              actual: actualBytes,
              limit: capabilities.max_payload_bytes,
            },
          ],
        },
      );
    }

    const payloadSha256 = sha256ConversationShareJson(confirmRequest);
    const preparation = await this.client.createPreparation({
      client_request_id: input.clientRequestId,
      title: input.title.trim(),
      schema_version: 1,
      access_mode: input.accessMode,
      ...(input.ttlMs === undefined ? {} : { ttl_ms: input.ttlMs }),
      // The source session is only used for the "jump conversation" of the owner management list; it is not sent when the server column width is exceeded, and it cannot be allowed to block publication.
      ...sourceSessionIdOf(input.sessionId),
      payload_sha256: payloadSha256,
      artifact_count: publicProjection.artifacts.length,
    });
    if (preparation.status === "confirmed") {
      report("complete", publicProjection.artifacts.length, publicProjection.artifacts.length);
      return localizePublishedShare(preparation.share, input.locale);
    }
    report("uploading", 0, publicProjection.artifacts.length);
    const rejectionContext = {
      artifacts: publicProjection.artifacts.map((artifact) => artifact.descriptor),
      rows: publicProjection.rows,
      // Public IDs are assigned in the order of selected.productTurnIds, and the two sets of subscripts correspond one to one.
      localProductTurnIdByPublicId: new Map(
        publicProjection.selectedProductTurnIds.map((publicId, index) => [
          publicId,
          selected.productTurnIds[index]!,
        ]),
      ),
      turnOrdinalByProductTurnId: turnOrdinalByProductTurn(conversation.rows),
    };
    let uploadedArtifacts = 0;
    for (const artifact of publicProjection.artifacts) {
      const bytes = artifactSnapshot.bytesBySourceRef.get(artifact.sourceRef);
      if (!bytes) {
        throwServiceError(
          "invalid_conversation",
          "Conversation artifact bytes are missing from the publication snapshot",
        );
      }
      const upload = await this.client
        .uploadArtifact(
          preparation.preparation_id,
          artifact.descriptor,
          new Blob([Uint8Array.from(bytes).buffer], {
            type: artifact.descriptor.mime_type,
          }),
        )
        .catch((error: unknown) => {
          throw attachServerRejectionContext(error, {
            ...rejectionContext,
            phase: "uploading",
            uploadingArtifactId: artifact.descriptor.artifact_id,
          });
        });
      if (
        upload.artifact_id !== artifact.descriptor.artifact_id ||
        upload.size_bytes !== artifact.descriptor.size_bytes ||
        upload.sha256 !== artifact.descriptor.sha256
      ) {
        throw new ConversationShareServiceError(
          "upload_incomplete",
          "Conversation artifact upload acknowledgement does not match the manifest",
          {
            issues: [
              {
                code: "upload_incomplete",
                scope: "artifact",
                artifactDisplayName: artifact.descriptor.display_name,
                artifactType: artifact.descriptor.artifact_type,
                extension: artifact.descriptor.extension,
                mimeType: artifact.descriptor.mime_type,
                actual: upload.size_bytes,
                limit: artifact.descriptor.size_bytes,
              },
            ],
          },
        );
      }
      uploadedArtifacts += 1;
      report("uploading", uploadedArtifacts, publicProjection.artifacts.length);
    }
    report("checking", uploadedArtifacts, publicProjection.artifacts.length);
    const share = await this.confirmUntilReady(preparation.preparation_id, confirmRequest).catch(
      (error: unknown) => {
        throw attachServerRejectionContext(error, { ...rejectionContext, phase: "checking" });
      },
    );
    report("complete", uploadedArtifacts, publicProjection.artifacts.length);
    // The server currently does not accept the locale and can only rewrite the delivered links to the site corresponding to the interface language;
    // localizeConversationShareUrl only recognizes known share path shapes, leaving other shapes as is.
    return localizePublishedShare(share, input.locale);
  }

  private getProgressEmitter(operationId: string): Emitter<ConversationSharePublishProgress> {
    const existing = this.progressEmitters.get(operationId);
    if (existing) return existing;
    const emitter = new Emitter<ConversationSharePublishProgress>({
      onDidRemoveLastListener: () => {
        this.progressEmitters.delete(operationId);
        emitter.dispose();
      },
    });
    this.progressEmitters.set(operationId, emitter);
    return emitter;
  }

  private getImportProgressEmitter(operationId: string): Emitter<ConversationShareImportProgress> {
    const existing = this.importProgressEmitters.get(operationId);
    if (existing) return existing;
    const emitter = new Emitter<ConversationShareImportProgress>({
      onDidRemoveLastListener: () => {
        this.importProgressEmitters.delete(operationId);
        emitter.dispose();
      },
    });
    this.importProgressEmitters.set(operationId, emitter);
    return emitter;
  }

  private reportImportProgress(
    operationId: string,
    phase: ConversationShareImportProgress["phase"],
    completedArtifacts: number,
    totalArtifacts: number,
  ) {
    this.getImportProgressEmitter(operationId).fire({
      operationId,
      phase,
      completedArtifacts,
      totalArtifacts,
    });
  }

  private async cleanupAbandonedImports(): Promise<void> {
    if (!this.pixcodeSessionService) return;
    await this.completedImportsLoaded;
    // Only scan import-owned subdirectories of the default conversation workspace; markers of other workspaces
    // Handled in the next import request with target to avoid boot-time enumeration and touching the user project directory.
    const shareRoot = join(this.conversationWorkspaceRoot, ".pixcode-share");
    const imports = await readdir(shareRoot, { withFileTypes: true }).catch(() => []);
    for (const entry of imports) {
      if (!entry.isDirectory()) continue;
      const importRoot = join(shareRoot, entry.name);
      const markerPath = join(importRoot, ".pixcode-share-import.json");
      let marker: {
        sessionId?: unknown;
        shareCode?: unknown;
        clientRequestId?: unknown;
        workspaceKey?: unknown;
        contextId?: unknown;
        shareUrl?: unknown;
      };
      try {
        marker = JSON.parse(await readFile(markerPath, "utf8")) as typeof marker;
      } catch {
        continue;
      }
      if (typeof marker.sessionId !== "string" || !marker.sessionId.startsWith("share-import-"))
        continue;
      try {
        const sessions = await this.pixcodeSessionService.listSessions({
          workspacePath: this.conversationWorkspaceRoot,
          limit: 100,
        });
        const session = sessions.find((item) => item.sessionId === marker.sessionId);
        if (session) {
          if (
            typeof marker.shareCode === "string" &&
            typeof marker.clientRequestId === "string" &&
            typeof marker.contextId === "string" &&
            typeof marker.shareUrl === "string"
          ) {
            const workspaceKeyedShare = importDedupeKey(
              marker.shareCode,
              typeof marker.workspaceKey === "string"
                ? marker.workspaceKey
                : this.conversationWorkspaceRoot,
            );
            const result: ImportConversationShareResult = {
              workspacePath: this.conversationWorkspaceRoot,
              sessionId: session.sessionId,
              contextId: marker.contextId,
              shareUrl: marker.shareUrl,
              title: session.title,
              reused: true,
            };
            this.completedImports.set(
              `${workspaceKeyedShare}\u0000${marker.clientRequestId}`,
              result,
            );
            this.completedImportsByWorkspace.set(workspaceKeyedShare, result);
            await this.persistCompletedImportIndex().catch(() => undefined);
          }
          await rm(markerPath, { force: true });
        } else {
          // Only delete this importRoot with legal markers and no matching session.
          await rm(importRoot, { recursive: true, force: true });
        }
      } catch {
        // ImportRoot is retained when the session status cannot be proven, and temporary errors are prohibited from being upgraded to data deletion.
      }
    }
  }

  private collectArtifactManifestIssues(
    capabilities: ConversationShareCapabilities,
    artifacts: Array<{
      sourceRef: string;
      descriptor: ConversationShareArtifactDescriptor;
    }>,
  ): ConversationShareFailureIssue[] {
    const artifactIds = new Set<string>();
    const issues: ConversationShareFailureIssue[] = [];
    if (artifacts.length > capabilities.max_artifact_count) {
      issues.push({
        code: "artifact_count_limit",
        scope: "conversation",
        actual: artifacts.length,
        limit: capabilities.max_artifact_count,
      });
    }
    let declaredTotalBytes = 0;
    for (const { descriptor } of artifacts) {
      if (artifactIds.has(descriptor.artifact_id)) {
        issues.push({
          code: "artifact_manifest",
          scope: "artifact",
          artifactDisplayName: descriptor.display_name,
        });
        continue;
      }
      artifactIds.add(descriptor.artifact_id);
      declaredTotalBytes += descriptor.size_bytes;
      if (descriptor.size_bytes > capabilities.max_artifact_bytes) {
        issues.push({
          code: "artifact_size_limit",
          scope: "artifact",
          artifactDisplayName: descriptor.display_name,
          artifactType: descriptor.artifact_type,
          extension: descriptor.extension,
          mimeType: descriptor.mime_type,
          actual: descriptor.size_bytes,
          limit: capabilities.max_artifact_bytes,
        });
      }
      const allowed = capabilities.allowed_artifacts.some(
        (candidate) =>
          candidate.type === descriptor.artifact_type &&
          candidate.extensions.some(
            (extension) => extension.replace(/^\./u, "").toLowerCase() === descriptor.extension,
          ) &&
          candidate.mime_types.some(
            (mimeType) => mimeType.toLowerCase() === descriptor.mime_type.toLowerCase(),
          ),
      );
      if (!allowed) {
        issues.push({
          code: "artifact_type_not_allowed",
          scope: "artifact",
          artifactDisplayName: descriptor.display_name,
          artifactType: descriptor.artifact_type,
          extension: descriptor.extension,
          mimeType: descriptor.mime_type,
          allowedFormats: allowedFormatLabels(capabilities),
          allowedArtifacts: allowedArtifactSummaries(capabilities),
        });
      }
    }
    if (declaredTotalBytes > capabilities.max_total_artifact_bytes) {
      issues.push({
        code: "artifact_total_size_limit",
        scope: "conversation",
        actual: declaredTotalBytes,
        limit: capabilities.max_total_artifact_bytes,
      });
    }
    return issues;
  }

  private validateArtifactManifest(
    capabilities: ConversationShareCapabilities,
    artifacts: Array<{
      sourceRef: string;
      descriptor: ConversationShareArtifactDescriptor;
    }>,
  ): void {
    const issues = this.collectArtifactManifestIssues(capabilities, artifacts);
    if (issues.length > 0) {
      const hasTypeIssue = issues.some((issue) => issue.code === "artifact_type_not_allowed");
      throw new ConversationShareServiceError(
        hasTypeIssue ? "artifact_not_allowed" : "limit_exceeded",
        "Conversation artifacts cannot be shared",
        { issues },
      );
    }
  }

  private async confirmUntilReady(
    preparationId: string,
    request: ConversationShareConfirmRequest,
  ): Promise<ConversationShareRecord> {
    let deadline: number | undefined;
    let lastRequestId: string | undefined;
    let lastStatus: number | undefined;
    let lastCode: number | undefined;
    while (true) {
      try {
        return await this.client.confirm(preparationId, request);
      } catch (error) {
        if (
          !(error instanceof ConversationShareClientError) ||
          error.kind !== "safety_check_pending"
        ) {
          throw error;
        }
        lastRequestId = error.requestId ?? lastRequestId;
        lastStatus = error.status ?? lastStatus;
        lastCode = error.code ?? lastCode;

        // 3215 is a non-final state of the backend security check, and the same preparation/DTO must be retried serially;
        // It cannot be prepared again, nor can it wait indefinitely.
        const currentTime = this.now();
        deadline ??= currentTime + this.confirmPollTimeoutMs;
        const remainingMs = deadline - currentTime;
        if (remainingMs <= 0) {
          throw new ConversationShareServiceError(
            "safety_check_timeout",
            "Conversation share safety check timed out",
            {
              ...(lastRequestId === undefined ? {} : { requestId: lastRequestId }),
              ...(lastStatus === undefined ? {} : { status: lastStatus }),
              ...(lastCode === undefined ? {} : { code: lastCode }),
            },
          );
        }
        const requestedDelayMs = error.retryAfterMs ?? this.confirmPollIntervalMs;
        await this.sleep(Math.min(requestedDelayMs, remainingMs));
        if (this.now() >= deadline) {
          throw new ConversationShareServiceError(
            "safety_check_timeout",
            "Conversation share safety check timed out",
            {
              ...(lastRequestId === undefined ? {} : { requestId: lastRequestId }),
              ...(lastStatus === undefined ? {} : { status: lastStatus }),
              ...(lastCode === undefined ? {} : { code: lastCode }),
            },
          );
        }
      }
    }
  }

  private async loadAllRows(
    input: Pick<
      PublishTextConversationInput,
      "workspacePath" | "workspaceIdentity" | "remoteSessionId" | "sessionId"
    >,
    agentService: ConversationShareAgentService,
  ): Promise<ConversationRowsRead> {
    // The lines read are of wide type (may contain unreadable placeholder lines), and are narrowed into wire lines only after passing the rejection check.
    const pages: ConversationRow[][] = [];
    let beforeRowId: number | undefined;
    let logEpoch: string | undefined;
    let revision: number | undefined;

    while (true) {
      const result = await agentService.conversationRowsRangeV4({
        workspacePath: input.workspacePath,
        ...(input.workspaceIdentity ? { workspaceIdentity: input.workspaceIdentity } : {}),
        ...(input.remoteSessionId ? { remoteSessionId: input.remoteSessionId } : {}),
        sessionId: input.sessionId,
        ...(beforeRowId === undefined ? {} : { beforeRowId }),
        limit: PROTOCOL_V4_LIMITS.rowsRangeMaxLimit,
      });
      if (
        (logEpoch !== undefined && result.atLogEpoch !== logEpoch) ||
        (revision !== undefined && result.atRevision !== revision)
      ) {
        throwServiceError("invalid_conversation", "Conversation changed while preparing share");
      }
      logEpoch = result.atLogEpoch;
      revision = result.atRevision;
      pages.unshift(result.rows);
      if (!result.hasMore) break;
      const firstRowId = result.rows[0]?.rowId;
      if (firstRowId === undefined || firstRowId === beforeRowId) {
        throwServiceError("invalid_contract", "Conversation row pagination did not advance");
      }
      beforeRowId = firstRowId;
    }

    // rows/range is now downgraded row by row (04-sync-and-recovery closure rule 13), so unreadable may be received here
    // Placeholder row. Sharing must be **rejected** and cannot be omitted silently: sharing with a few missing lines will cause people who read the link to see a distorted conversation.
    // That's worse than not being able to send it out. If the local terminal cannot read the message, it means that the sending terminal is newer than the local terminal. The user is prompted to try again after upgrading.
    const rows = pages.flat().filter(isWireConversationRow);
    if (rows.length !== pages.reduce((total, page) => total + page.length, 0)) {
      throwServiceError(
        "invalid_conversation",
        "Conversation contains rows this version cannot read; update PixCode and try again",
      );
    }
    for (let index = 1; index < rows.length; index += 1) {
      const previous = rows[index - 1]!;
      const current = rows[index]!;
      if (previous.rowId >= current.rowId) {
        throwServiceError("invalid_contract", "Conversation rows are not globally ordered");
      }
    }
    if (logEpoch === undefined || revision === undefined) {
      throwServiceError("invalid_contract", "Conversation rows are missing a read watermark");
    }
    return { rows, revision, logEpoch };
  }
}
