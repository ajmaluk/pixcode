export const SKILL_SYNC_SIZE_LIMIT_ERROR_CODE = "SKILL_SYNC_SIZE_LIMIT_EXCEEDED" as const;

export type SkillSyncSizeLimitPhase = "selected-content" | "archive" | "extracted-content";

export interface SkillSyncSizeLimitErrorData {
  actualBytes: number;
  maxBytes: number;
  phase: SkillSyncSizeLimitPhase;
}

/** Data sync: max size limit for a single skill directory; items exceeding this are marked un-syncable without hashing. */
export const SKILL_DATA_SYNC_MAX_ITEM_BYTES = 20 * 1024 * 1024;

/** Data sync: result of skill export, also the input of import. */
export interface SkillDataSyncPayload {
  archive: Uint8Array;
  sourceHomeDir: string;
  items: Array<{
    key: string;
    name: string;
    /** Relative directory within the archive, i.e., the directory relative to the source skill root. */
    directoryName: string;
    enabled: boolean;
  }>;
}
