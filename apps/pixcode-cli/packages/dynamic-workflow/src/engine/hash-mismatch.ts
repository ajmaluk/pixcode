/**
 * Run-level error when replay hits but inputHash is inconsistent. The four replay paths of ask, world reading, report, and product share it.
 *
 * Originally lived in scheduler.ts; after merging dwf-report-limit and dwf-model-selection, scheduler.ts reached line 402
 * (The upper limit of oxlint max-lines is 400), and this constructor does not belong to ask scheduling, so it was removed.
 */

import { refToString, WorkflowError, type InstanceRef } from "./types.js";

/** replay hits but inputHash is inconsistent - purity contract broken, run fails loudly. */
export function hashMismatch(instance: InstanceRef, expected: string, got: string): WorkflowError {
  return new WorkflowError(
    "InputHashMismatch",
    `Replay hit at ${refToString(instance)} but inputHash differs (expected ${expected}, got ` +
      `${got}): the script is not deterministic, so the journal cannot be replayed.`,
    // Structured mismatch aligns with ScriptHashMismatch: two hash mismatch errors share the same field,
    // The reader no longer has to extract the hash from the message text.
    { mismatch: { expected, got } },
  );
}
