import type {
  MessageId,
  MessagePart,
  MessageWithParts,
  ToolPart,
} from "@pixcode/contracts";
import {
  parseReadFileStateMetadata,
  type PersistedReadFileStateTool,
  type RestorableReadFileStateMetadata,
} from "../tool/read-file-state-metadata.js";
import { READ_FILE_UNCHANGED_STUB } from "../tool/handlers/read-text.js";
import {
  normalizeReadFileStateMtimeMs,
  requestedPathField,
  setReadFileStateEntry,
} from "../tool/read-file-state.js";
import type { ReadFileStateMap } from "../tool/types.js";
import { activeSessionMessages } from "./session-history-hydrator.js";

export interface ReadFileStateHydrationResult {
  restoredCount: number;
  skippedUnreadableEditCount: number;
}

type CompletedToolPart = ToolPart & {
  state: ToolPart["state"] & {
    output: unknown;
    status: "completed";
  };
};

export async function hydrateReadFileStateFromSession(input: {
  branchCutAfterMessageId?: MessageId;
  messages: MessageWithParts[];
  /**
   * resume passes true: the recovered records are with restoredFromSession, and compaction is sorted by reading time.
   * rewind rebuilds in the same process, does not transfer, and is sorted by mtime like live records.
   */
  markRestoredFromSession?: boolean;
  readFileState: ReadFileStateMap;
  /** rewind passes true: retain the records written by context at the beginning of the session; resume is rewritten by context initialization. */
  retainContextSeeds?: boolean;
  rewindCreatedMessageId?: MessageId;
  rewindKeptMessageIds?: readonly MessageId[];
  rewindTargetMessageId?: MessageId;
  workingDirectory: string;
  workspaceRoot: string;
}): Promise<ReadFileStateHydrationResult> {
  // Reason for repair: Clearing the entire table during rewind will lose the context record of MEMORY.md, but rewind will not reload it.
  // context, and then Write MEMORY.md reports as unread. When it is read or written by the rollback part, the record has been overwritten by the tool record and is cleared as usual.
  for (const [key, entry] of input.readFileState) {
    if (!(input.retainContextSeeds && entry.seededFromContext)) input.readFileState.delete(key);
  }
  const activeMessages = activeSessionMessages(input.messages, {
    branchCutAfterMessageId: input.branchCutAfterMessageId,
    includeCompactPreservedSegment: false,
    rewindCreatedMessageId: input.rewindCreatedMessageId,
    rewindKeptMessageIds: input.rewindKeptMessageIds,
    rewindTargetMessageId: input.rewindTargetMessageId,
  });

  const result: ReadFileStateHydrationResult = {
    restoredCount: 0,
    skippedUnreadableEditCount: 0,
  };

  for (const message of activeMessages) {
    if (message.info.role !== "assistant") continue;

    for (const snapshot of inSnapshotOrder(dedupeParts(message.parts))) {
      if (restoreSnapshot(input.readFileState, snapshot, input.markRestoredFromSession)) {
        result.restoredCount++;
      }
    }
  }

  return result;
}

// Range Read recovers the same as same-runtime: it is overwritten in live update order, leaving the latest view for each file.
// Reason for fix: When restoring only full Read, "Full → Range → Restart → Full" will hit the old full view return
// Wasted call, and live returns the text; the same history has different results before and after restarting.
// Write/Edit and inline drafts (bytes written by the model) only restore the full snapshot persisted on success: cannot be read on resume
// The current disk is in the "complete" state, and external manual saves will be mistakenly certified as read by the agent.
function restoreSnapshot(
  readFileState: ReadFileStateMap,
  { requestedPath, snapshot }: RestorableSnapshot,
  markRestoredFromSession: boolean | undefined,
): boolean {
  const fullWindow = isHistoricalFullReadWindow(snapshot);
  if (snapshot.tool !== "Read" && !fullWindow) return false;
  // The new snapshot only has the text hash, and the old snapshot before the upgrade has the text; both are brought into the live record as is, see readFileStateContentMatches for pre-write comparison.
  const body =
    snapshot.content === undefined
      ? { contentSha256: snapshot.contentSha256 }
      : { content: snapshot.content };
  setReadState(readFileState, snapshot.path, body, {
    isPartialView: snapshot.isPartialView,
    ...requestedPathField(requestedPath, snapshot.path),
    ...(fullWindow ? {} : { offset: snapshot.offset, limit: snapshot.limit }),
    mtimeMs: normalizeReadFileStateMtimeMs(snapshot.mtimeMs),
    readAt: new Date(snapshot.readAtMs),
    ...(markRestoredFromSession ? { restoredFromSession: true as const } : {}),
    revisionId: snapshot.revisionId,
    sizeBytes: snapshot.sizeBytes,
    sourceTool: snapshot.tool,
  });
  return true;
}

function setReadState(
  readFileState: ReadFileStateMap,
  filePath: string,
  body: { content: string } | { contentSha256: string },
  metadata: {
    isPartialView?: boolean;
    limit?: number;
    mtimeMs?: number;
    offset?: number;
    readAt: Date;
    requestedPath?: string;
    restoredFromSession?: true;
    revisionId?: string;
    sizeBytes: number;
    sourceTool?: PersistedReadFileStateTool;
  },
): void {
  setReadFileStateEntry(readFileState, {
    path: filePath,
    ...(metadata.requestedPath === undefined ? {} : { requestedPath: metadata.requestedPath }),
    ...body,
    offset: metadata.offset,
    limit: metadata.limit,
    isPartialView: metadata.isPartialView ?? false,
    readAt: metadata.readAt,
    sourceTool: metadata.sourceTool,
    revisionId: metadata.revisionId,
    mtimeMs: metadata.mtimeMs,
    sizeBytes: metadata.sizeBytes,
    ...(metadata.restoredFromSession ? { restoredFromSession: true } : {}),
  });
}

interface HistoricalReadWindow {
  limit?: number;
  offset?: number;
}

function isHistoricalFullReadWindow({ offset, limit }: HistoricalReadWindow): boolean {
  return (offset ?? 1) <= 1 && limit === undefined;
}

function dedupeParts(parts: MessagePart[]): MessagePart[] {
  const byId = new Map<string, MessagePart>();
  for (const part of parts) {
    byId.set(part.id, part);
  }
  return [...byId.values()];
}

/**
 * Snapshots within the same assistant are ordered by `snapshotIndex`, which is the order in which live writes and reads state.
 *
 * Reason for repair: parts are placed in the order of declaration before the tool starts and updated in place when completed; the order in which the tool results are returned is not equal to the order in which they are written.
 * When parallel complete read is followed by writing, the live end is the complete view, and the range view is left after replaying in part order. After restarting, the same view is complete.
 * Read returns text instead of file_unchanged. If a snapshot is missing `snapshotIndex` (old data), the original order of parts will be maintained.
 *
 * Only structured snapshots recorded by the tool of the same name on the completed tool part are recognized. resume does not start from provider-visible cat-n text
 * Recovery; only snapshots with mtimeMs / revisionId / sizeBytes can support subsequent stale guard.
 *
 * Reason for fix: Read that returns file_unchanged in old data also saves a snapshot (a copy of the latest record at that time). Pressing it to replay will read
 * The time is changed to the time of this call; when the previous real read is not in the active history, the view in which the model cannot see the original text will be restored.
 * Skip such results and restore from the previous real read.
 */
function inSnapshotOrder(parts: MessagePart[]): RestorableSnapshot[] {
  const snapshots = parts.flatMap((part) => {
    if (!isCompletedToolPart(part)) return [];
    if (part.tool === "Read" && part.state.output === READ_FILE_UNCHANGED_STUB) return [];
    const snapshot = parseReadFileStateMetadata(part.state.metadata);
    return snapshot?.tool === part.tool ? [{ requestedPath: inputFilePath(part), snapshot }] : [];
  });
  if (snapshots.some(({ snapshot }) => snapshot.snapshotIndex === undefined)) return snapshots;
  return snapshots.toSorted(
    (left, right) => (left.snapshot.snapshotIndex ?? 0) - (right.snapshot.snapshotIndex ?? 0),
  );
}

interface RestorableSnapshot {
  snapshot: RestorableReadFileStateMetadata;
  /** The original writing method of `file_path` in the tool input; compaction is used to replenish and press it to determine deny again. */
  requestedPath?: string;
}

// Reason for repair: The original writing method was originally persisted with the snapshot. The records written before this field appeared did not have it. After the upgrade, it was cold restored and compacted.
// Deny is determined only according to the standardized path, and the rules of relative writing cannot stop it. The tool part always stores the input and takes it from here. The old and new records are the same.
function inputFilePath(part: CompletedToolPart): string | undefined {
  const filePath = part.state.input.file_path;
  return typeof filePath === "string" ? filePath : undefined;
}

function isCompletedToolPart(part: MessagePart): part is CompletedToolPart {
  return part.type === "tool" && part.state.status === "completed" && "output" in part.state;
}
