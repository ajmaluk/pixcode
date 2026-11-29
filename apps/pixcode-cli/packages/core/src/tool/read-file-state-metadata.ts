import { ReadOutputSchema } from "@pixcode/contracts";
import { findLatestReadFileState, hashReadFileStateContent } from "./read-file-state.js";
import type { ReadFileStateEntry, ReadFileStateMap } from "./types.js";

export const READ_FILE_STATE_METADATA_SCHEMA_VERSION = 1;
// `CreateWorkflow` / `AmendWorkflow` / `FillWorkflowHole`: The bytes of the inline draft (or fill file) are that of the model
// The `script` input parameter of the call is recorded as the complete view (handlers/workflow-draft-read-state.ts) in the same way as Write.
export type PersistedReadFileStateTool =
  | "Read"
  | "Write"
  | "Edit"
  | "CreateWorkflow"
  | "AmendWorkflow"
  | "FillWorkflowHole";

export interface PersistedReadFileStateMetadata {
  schemaVersion: typeof READ_FILE_STATE_METADATA_SCHEMA_VERSION;
  tool: PersistedReadFileStateTool;
  path: string;
  /**
   * Live records the sha256 of the text, and the snapshot does not save the text itself.
   * Reason for repair: Originally, the full text of the main text was saved, but Edit saved a modified copy of the entire file every time. When a long session was opened, all parts were read out.
   * Parsing, the JS heap is full. After recovery, the text is only used to determine "whether the content is the same", and the hash is enough.
   * (17-read-file-state-resume.md "The snapshot does not save the text").
   */
  contentSha256: string;
  offset?: number;
  limit?: number;
  isPartialView: boolean;
  readAtMs: number;
  revisionId: string;
  mtimeMs: number;
  sizeBytes: number;
  /**
   * The serial number taken by the executor when the tool records the snapshot (in the same synchronization step as writing the live state), that is, the writing order of live;
   * Only compare within the same assistant. Old records do not have this field.
   */
  snapshotIndex?: number;
}

/** Snapshots read by cold recovery or rewind: the new snapshot only has contentSha256; the old snapshot before the upgrade only has the text content and is not migrated. It is still compared according to the text. */
export type RestorableReadFileStateMetadata = Omit<
  PersistedReadFileStateMetadata,
  "contentSha256"
> &
  ({ content: string; contentSha256?: undefined } | { content?: undefined; contentSha256: string });

export function createReadFileStateMetadata(input: {
  completedAt: Date;
  output: unknown;
  readFileState?: ReadFileStateMap;
  toolInput: unknown;
  toolName: string;
}): PersistedReadFileStateMetadata | undefined {
  if (input.toolName !== "Read") return undefined;

  const parsedOutput = ReadOutputSchema.safeParse(input.output);
  if (!parsedOutput.success) return undefined;
  const output = parsedOutput.data;
  // Only the results of the actual read content are recorded as snapshots; file_unchanged is not recorded (see handlers/read.ts).
  if (output.type !== "text") return undefined;

  const toolInput = asRecord(input.toolInput);
  const offset = toolInput ? numberField(toolInput, "offset") : undefined;
  const limit = toolInput ? numberField(toolInput, "limit") : undefined;
  const latest = findLatestReadFileState(input.readFileState, output.filePath);
  // There is only one entry for each file; it is recorded only if it is the view requested this time, to avoid writing other views into this metadata.
  const entry =
    latest && (latest.offset ?? 1) === (offset ?? 1) && latest.limit === limit ? latest : undefined;
  return createReadFileStateMetadataFromEntry({
    completedAt: input.completedAt,
    entry,
    toolName: "Read",
  });
}

export function createReadFileStateMetadataFromEntry(input: {
  completedAt: Date;
  entry?: ReadFileStateEntry;
  toolName: PersistedReadFileStateTool;
}): PersistedReadFileStateMetadata | undefined {
  const entry = input.entry;
  if (!entry) return undefined;
  if (entry.mtimeMs === undefined || entry.sizeBytes === undefined || !entry.revisionId) {
    // resume stale guard must restore file timestamps and adapter revision;
    // The status of historical files lacking freshness metadata cannot be pretended to be read, otherwise stale writes will be missed.
    return undefined;
  }
  // Snapshots only come from live records that have just been written and have text; records with only hashes reconstructed by cold recovery or rewind will not generate snapshots.
  if (entry.content === undefined) return undefined;

  return {
    schemaVersion: READ_FILE_STATE_METADATA_SCHEMA_VERSION,
    tool: input.toolName,
    path: entry.path,
    contentSha256: hashReadFileStateContent(entry.content),
    ...(entry.offset === undefined ? {} : { offset: entry.offset }),
    ...(entry.limit === undefined ? {} : { limit: entry.limit }),
    isPartialView: entry.isPartialView,
    readAtMs: input.completedAt.getTime(),
    revisionId: entry.revisionId,
    mtimeMs: entry.mtimeMs,
    sizeBytes: entry.sizeBytes,
  };
}

export function parseReadFileStateMetadata(
  metadata: unknown,
): RestorableReadFileStateMetadata | undefined {
  const record = asRecord(metadata);
  if (!record) return undefined;
  const readState = asRecord(record.readFileState);
  if (!readState) return undefined;

  if (readState.schemaVersion !== READ_FILE_STATE_METADATA_SCHEMA_VERSION) return undefined;
  const tool = stringField(readState, "tool");
  if (!isPersistedReadFileStateTool(tool)) return undefined;

  const path = stringField(readState, "path");
  // Distinguish old and new snapshots by fields, do not upgrade schemaVersion: content is required when restoring the old version, and snapshots with only hashes will be skipped.
  const contentSha256 = stringField(readState, "contentSha256");
  const content = stringField(readState, "content");
  const body = contentSha256 ? { contentSha256 } : content === undefined ? undefined : { content };
  const readAtMs = numberField(readState, "readAtMs");
  const isPartialView = booleanField(readState, "isPartialView");
  const revisionId = stringField(readState, "revisionId");
  const mtimeMs = numberField(readState, "mtimeMs");
  const sizeBytes = numberField(readState, "sizeBytes");
  if (
    !path ||
    body === undefined ||
    readAtMs === undefined ||
    isPartialView === undefined ||
    !revisionId ||
    mtimeMs === undefined ||
    sizeBytes === undefined
  ) {
    return undefined;
  }
  const offset = numberField(readState, "offset");
  const limit = numberField(readState, "limit");
  const snapshotIndex = numberField(readState, "snapshotIndex");

  return {
    schemaVersion: READ_FILE_STATE_METADATA_SCHEMA_VERSION,
    tool,
    path,
    ...body,
    ...(offset === undefined ? {} : { offset }),
    ...(limit === undefined ? {} : { limit }),
    isPartialView,
    readAtMs,
    revisionId,
    mtimeMs,
    sizeBytes,
    ...(snapshotIndex === undefined ? {} : { snapshotIndex }),
  };
}

function isPersistedReadFileStateTool(value: unknown): value is PersistedReadFileStateTool {
  return (
    value === "Read" ||
    value === "Write" ||
    value === "Edit" ||
    value === "CreateWorkflow" ||
    value === "AmendWorkflow"
  );
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  return value as Record<string, unknown>;
}

function stringField(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === "string" ? value : undefined;
}

function numberField(record: Record<string, unknown>, key: string): number | undefined {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function booleanField(record: Record<string, unknown>, key: string): boolean | undefined {
  const value = record[key];
  return typeof value === "boolean" ? value : undefined;
}
