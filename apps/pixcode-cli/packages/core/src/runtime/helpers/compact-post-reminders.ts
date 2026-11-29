import { join, resolve } from "node:path";
import { traceContextToLogContext, type TraceContext } from "@pixcode/contracts";
import type { ReadFileStateEntry, ReadFileStateMap } from "../deps.js";
import type { AgentRuntimeInternal } from "../internal.js";
import {
  systemReminderAttachmentEntry,
  type RuntimeAttachmentEntry,
  type RuntimeMessageEntry,
} from "../../agent/message-history.js";
import { normalizedInstructionSources } from "../../context/sections/request-user-context.js";
import { estimateTokens } from "../../context/utils.js";
import { MEMORY_INDEX_FILE_NAME } from "../../memory/index-content.js";
import {
  formatReadTextToolResult,
  readFileForCompactRestore,
  type PostCompactFileRead,
} from "../../tool/handlers/read.js";
import { READ_FILE_UNCHANGED_STUB } from "../../tool/handlers/read-text.js";
import {
  createReadFileStatePathKey,
  requestedPathField,
  setReadFileStateEntry,
} from "../../tool/read-file-state.js";
import { resolveApprovedPlanFilePath } from "./plan-file-continuity.js";

export type { PostCompactFileRead } from "../../tool/handlers/read.js";

const POST_COMPACT_MAX_FILES = 5;
const POST_COMPACT_MAX_FILE_TOKENS = 5_000;
const POST_COMPACT_MAX_TOTAL_TOKENS = 50_000;
const POST_COMPACT_RESTORE_SOURCE_TOOLS = new Set(["Read", "Write", "Edit"]);
const SKIPPED_FILE_READ: PostCompactFileRead = { type: "skipped" };

export interface PostCompactFileRestore {
  /** compaction attachment: supplemented file content or reference prompts, in the order of selection. */
  entries: RuntimeMessageEntry[];
  /** Records written to the live table after compaction persistence is successful, in selection order (newest first). */
  readFileStateEntries: ReadFileStateEntry[];
}

/**
 * compaction: Compensate files: select files from newest to oldest in time, and reread the current content on the disk.
 * See "File Recovery" in docs/design/v2/rewind-compact.md for rules.
 */
export async function buildPostCompactFileRestore(input: {
  excludedPaths?: readonly string[];
  maxFileTokens?: number;
  maxFiles?: number;
  maxTotalTokens?: number;
  preservedEntries?: readonly RuntimeMessageEntry[];
  /** Get all candidates at once (normalized path and original writing of tool input), and return the reading results in the same order. */
  readFiles: (
    filePaths: readonly string[],
    requestedPaths: readonly (string | undefined)[],
  ) => Promise<PostCompactFileRead[]>;
  readFileState?: ReadFileStateMap;
  /** Read will parse the relative path in the reserved section according to it, which is consistent with the Read tool. */
  workingDirectory?: string;
}): Promise<PostCompactFileRestore> {
  const maxFileTokens = input.maxFileTokens ?? POST_COMPACT_MAX_FILE_TOKENS;
  const maxTotalTokens = input.maxTotalTokens ?? POST_COMPACT_MAX_TOTAL_TOKENS;
  const excludedKeys = new Set(
    [
      ...(input.excludedPaths ?? []),
      ...collectPreservedReadFilePaths(input.preservedEntries ?? [], input.workingDirectory),
    ].map((filePath) => createReadFileStatePathKey(filePath)),
  );
  // Select first and then read: Files that failed to be read or were skipped still occupy the quota.
  const candidates = Array.from(input.readFileState?.values() ?? [])
    .filter((entry) => entry.sourceTool && POST_COMPACT_RESTORE_SOURCE_TOOLS.has(entry.sourceTool))
    .filter((entry) => !shouldSkipPostCompactReadStatePath(entry.path))
    .filter((entry) => !excludedKeys.has(createReadFileStatePathKey(entry.path)))
    .sort((left, right) => restoreRecency(right) - restoreRecency(left))
    .slice(0, input.maxFiles ?? POST_COMPACT_MAX_FILES);
  const restore: PostCompactFileRestore = { entries: [], readFileStateEntries: [] };
  if (candidates.length === 0) return restore;
  const reads = await input.readFiles(
    candidates.map((entry) => entry.path),
    candidates.map((entry) => entry.requestedPath),
  );

  let totalTokens = 0;
  candidates.forEach((candidate, index) => {
    const restored = toRestoredFile(candidate.path, reads[index]!, maxFileTokens);
    if (!restored) return;
    const tokens = restored.entries.reduce((sum, entry) => sum + estimateTokens(entry.content), 0);
    // Files whose total amount exceeds the limit will be discarded without prompts or records; smaller files can still be added later.
    if (totalTokens + tokens > maxTotalTokens) return;
    totalTokens += tokens;
    restore.entries.push(...restored.entries);
    // The record written back retains the original writing method, and the next compaction will still use it to determine deny.
    if (restored.readFileStateEntry) {
      restore.readFileStateEntries.push({
        ...restored.readFileStateEntry,
        ...requestedPathField(candidate.requestedPath, restored.readFileStateEntry.path),
      });
    }
  });
  return restore;
}

/** Runtime correction: Exclude plan files, command files in context prefixes and MEMORY.md, and skip files with read permission deny. */
export function restorePostCompactFiles(
  runtime: AgentRuntimeInternal,
  input: {
    abortSignal?: AbortSignal;
    preservedEntries: readonly RuntimeMessageEntry[];
    traceContext: TraceContext;
  },
): Promise<PostCompactFileRestore> {
  const instructions = runtime.contextSourceSnapshot?.userInstructions;
  return buildPostCompactFileRestore({
    excludedPaths: [
      resolveApprovedPlanFilePath({
        sessionId: runtime.sessionId,
        workspaceRoot: runtime.workspaceRoot,
      }),
      ...(runtime.memoryRoot ? [join(runtime.memoryRoot, MEMORY_INDEX_FILE_NAME)] : []),
      ...(instructions
        ? normalizedInstructionSources(instructions).map((source) => source.filePath)
        : []),
    ],
    preservedEntries: input.preservedEntries,
    readFiles: (filePaths, requestedPaths) =>
      readPostCompactFiles(runtime, filePaths, requestedPaths, input),
    readFileState: runtime.readFileState,
    workingDirectory: runtime.workingDirectory,
  });
}

/**
 * Called after successful persistence: clear the same Map shared by the executor in place, and then write the supplementary record.
 * Map order is the most recent write order, so writing is from oldest to newest, with the newest file at the end, consistent with other writers.
 */
export function replaceReadFileStateAfterCompact(
  readFileState: ReadFileStateMap,
  entries: readonly ReadFileStateEntry[],
): void {
  readFileState.clear();
  for (const entry of [...entries].reverse()) setReadFileStateEntry(readFileState, entry);
}

async function readPostCompactFiles(
  runtime: AgentRuntimeInternal,
  filePaths: readonly string[],
  requestedPaths: readonly (string | undefined)[],
  input: { abortSignal?: AbortSignal; traceContext: TraceContext },
): Promise<PostCompactFileRead[]> {
  const fileSystemPort = runtime.fileSystemPort;
  if (!fileSystemPort) return filePaths.map(() => SKIPPED_FILE_READ);
  let denied: boolean[];
  try {
    // Only deny is skipped; ask rules are read as usual without confirmation. When the rules fail to load, none are read.
    // Reason for repair: The rules are matched according to the original string, and only the normalized absolute path is used to determine the relative writing method such as `Read(.env)`.
    // The deny rule cannot prevent the file from being filled back, and the files that are rejected by the same wording as Read in the model will be filled back in. The original writing method and the normalized path are determined once each.
    // If any one hits deny, it will be skipped.
    const forms = filePaths.map((filePath, index) => {
      const requestedPath = requestedPaths[index];
      return requestedPath === undefined ? [filePath] : [filePath, requestedPath];
    });
    const verdicts = await runtime.executor.areReadsDeniedWithoutPrompt(
      forms.flat(),
      input.traceContext,
    );
    let cursor = 0;
    denied = forms.map((paths) => {
      const hit = verdicts.slice(cursor, cursor + paths.length).includes(true);
      cursor += paths.length;
      return hit;
    });
  } catch (error) {
    if (input.abortSignal?.aborted) throw error;
    logSkippedFileRestore(runtime, input.traceContext, error);
    return filePaths.map(() => SKIPPED_FILE_READ);
  }
  return Promise.all(
    filePaths.map(async (filePath, index) => {
      if (denied[index]) {
        runtime.logger?.info("Post-compact file restore skipped a denied file", {
          ...traceContextToLogContext(input.traceContext),
          event: "compact.file_restore.denied",
          filePath,
          module: "core.runtime",
          status: "completed",
        });
        return SKIPPED_FILE_READ;
      }
      try {
        return await readFileForCompactRestore({
          abortSignal: input.abortSignal,
          filePath,
          fileSystemPort,
          trace: input.traceContext,
          workingDirectory: runtime.workingDirectory,
          workspaceRoot: runtime.workspaceRoot,
        });
      } catch (error) {
        // When cancelled, the entire compact is cancelled; if other reads fail, only this file is skipped, and it still occupies the quota.
        if (input.abortSignal?.aborted) throw error;
        logSkippedFileRestore(runtime, input.traceContext, error, filePath);
        return SKIPPED_FILE_READ;
      }
    }),
  );
}

function logSkippedFileRestore(
  runtime: AgentRuntimeInternal,
  traceContext: TraceContext,
  error: unknown,
  filePath?: string,
): void {
  runtime.logger?.warn("Post-compact file restore skipped a file", {
    ...traceContextToLogContext(traceContext),
    // The value thrown is not necessarily an object (may be null), and taking the code cannot make the entire compaction fail.
    errorCode: (error as { code?: unknown } | null)?.code,
    event: "compact.file_restore.skipped",
    filePath,
    module: "core.runtime",
    status: "failed",
  });
}

// The text is two pieces (call description, result), source resume_referenced_session_context, on the user side; the reference prompt is one,
// Source compact_file_reference, projected like other compaction attachments (docs/design/v2/rewind-compact.md "File Recovery").
// Reason for repair: The text used to be a system attachment connected by `\n`, which was combined with the Agent list; the model saw different shapes of the results of complementing and reading files.
function toRestoredFile(
  filePath: string,
  read: PostCompactFileRead,
  maxFileTokens: number,
): { entries: RuntimeAttachmentEntry[]; readFileStateEntry?: ReadFileStateEntry } | undefined {
  if (read.type === "skipped") return undefined;
  if (read.type === "too_large") return { entries: [compactFileReferenceEntry(filePath)] };
  if (read.output.truncatedByTokenCap || estimateTokens(read.output.content) > maxFileTokens) {
    // The model only sees reference hints and is recorded as a partial view: after that, Read returns to the text, and Edit/Write requires a complete read first.
    return {
      entries: [compactFileReferenceEntry(filePath)],
      readFileStateEntry: { ...read.readFileStateEntry, isPartialView: true },
    };
  }
  return {
    entries: [
      systemReminderAttachmentEntry(
        "resume_referenced_session_context",
        `Called the Read tool with the following input: ${JSON.stringify({ file_path: filePath })}`,
      ),
      systemReminderAttachmentEntry(
        "resume_referenced_session_context",
        `Result of calling the Read tool:\n${formatReadTextToolResult(read.output)}`,
      ),
    ],
    readFileStateEntry: read.readFileStateEntry,
  };
}

// Records written by this process are sorted by file mtime; records recovered from cold recovery are sorted by read time. If mtime is missing, the read time is used.
function restoreRecency(entry: ReadFileStateEntry): number {
  if (entry.restoredFromSession) return entry.readAt.getTime();
  return entry.mtimeMs ?? entry.readAt.getTime();
}

function compactFileReferenceEntry(filePath: string): RuntimeAttachmentEntry {
  return systemReminderAttachmentEntry(
    "compact_file_reference",
    `Note: ${filePath} was read before the last conversation was summarized, but the contents are too large to include. Use Read tool if you need to access it.`,
  );
}

// The read file in the reserved section is already in the context and will not be supplemented; the Read that returns file_unchanged only points to the old result that has been digested, and does not count.
function collectPreservedReadFilePaths(
  entries: readonly RuntimeMessageEntry[],
  workingDirectory: string | undefined,
): string[] {
  const unchangedToolCallIds = new Set<string>();
  for (const entry of entries) {
    if (!("message" in entry) || entry.message.role !== "tool") continue;
    const { content, toolCallId } = entry.message;
    if (toolCallId && content === READ_FILE_UNCHANGED_STUB) unchangedToolCallIds.add(toolCallId);
  }
  const paths: string[] = [];
  for (const entry of entries) {
    if (!("message" in entry)) continue;
    if (entry.message.role !== "assistant" || !entry.message.toolCalls) continue;
    for (const toolCall of entry.message.toolCalls) {
      if (toolCall.name !== "Read" || unchangedToolCallIds.has(toolCall.id)) continue;
      const filePath = readToolCallFilePath(toolCall.input);
      // Reason for repair: The read-state record uses the parsed absolute path. Read of the relative path cannot be excluded without parsing.
      if (filePath) paths.push(workingDirectory ? resolve(workingDirectory, filePath) : filePath);
    }
  }
  return paths;
}

function readToolCallFilePath(input: unknown): string | undefined {
  if (input === null || typeof input !== "object") return undefined;
  const filePath = (input as { file_path?: unknown }).file_path;
  return typeof filePath === "string" && filePath.length > 0 ? filePath : undefined;
}

function shouldSkipPostCompactReadStatePath(filePath: string): boolean {
  const normalized = filePath.replace(/\\/g, "/");
  return (
    normalized.includes("/.codex/memories/") ||
    normalized.includes("/docs/superpowers/plans/") ||
    normalized.includes("/.git/")
  );
}
