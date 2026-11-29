// ============================================================
// Read File State Helpers
// ============================================================

import { createHash } from "node:crypto";
import { platform as currentPlatform } from "node:process";
import { normalizeToolPathForComparison } from "./path-normalization.js";
import type { ReadFileStateEntry, ReadFileStateMap } from "./types.js";

type ReadFileStatePlatform = NodeJS.Platform;

export function createReadFileStatePathKey(
  filePath: string,
  platform: ReadFileStatePlatform = currentPlatform,
): string {
  return normalizeToolPathForComparison(filePath, platform);
}

/**
 * One per file: Read, Write, Edit and workflow drafts overwrite old records of the same file; Bash backfill and Recall injection
 * Only add one if there is no record in this file. Delete first and then write. The traversal order of the Map is the order of recent writes.
 *
 * Reason for repair: When pressing path+offset+limit to save multiple entries, searching for "latest view" can only traverse the entire table; cold recovery requires another set of
 * Rule selection, the same piece of history will get different deduplication results before and after restarting.
 */
export function setReadFileStateEntry(
  readFileState: ReadFileStateMap,
  entry: ReadFileStateEntry,
  platform: ReadFileStatePlatform = currentPlatform,
): void {
  const key = createReadFileStatePathKey(entry.path, platform);
  readFileState.delete(key);
  readFileState.set(key, entry);
}

/** The original writing method of tool input; if it is the same as the normalized path, it will not be recorded. */
export function requestedPathField(
  requestedPath: string | undefined,
  path: string,
): Pick<ReadFileStateEntry, "requestedPath"> {
  return requestedPath === undefined || requestedPath === path ? {} : { requestedPath };
}

export function findLatestReadFileState(
  readFileState: ReadFileStateMap | undefined,
  filePath: string,
  platform: ReadFileStatePlatform = currentPlatform,
): ReadFileStateEntry | undefined {
  return readFileState?.get(createReadFileStatePathKey(filePath, platform));
}

export function normalizeReadFileStateMtimeMs(mtimeMs: number | undefined): number | undefined {
  if (mtimeMs === undefined) return undefined;
  return Math.floor(mtimeMs);
}

/**
 * Read the body hash in the status snapshot: sha256, lowercase hex. Calculated according to UTF-16LE encoding, that is, the code elements of the JS string participate in the hash as they are.
 * Identical hashes are equivalent to identical strings. No need for UTF-8: it replaces all the orphan surrogate characters with U+FFFD, leaving only one orphan surrogate character.
 * The two texts will get the same hash, which is different from the original comparison of the texts.
 */
export function hashReadFileStateContent(content: string): string {
  return createHash("sha256").update(content, "utf16le").digest("hex");
}

/**
 * Check whether the text of the read status record is the same as the current content (stale verification is used when mtime advances before writing).
 * Records with text compare the text; cold recovery or rewind records reconstructed from a new snapshot have only contentSha256, compare the hash of the current content,
 * The result is the same.
 */
export function readFileStateContentMatches(entry: ReadFileStateEntry, content: string): boolean {
  if (entry.content !== undefined) return entry.content === content;
  return entry.contentSha256 === hashReadFileStateContent(content);
}
