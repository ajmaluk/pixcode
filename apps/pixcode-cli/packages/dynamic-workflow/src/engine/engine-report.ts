/**
 * engine.ts reaches the upper limit of oxlint max-lines (400 lines), and changes the release path of `report()` (serialization probe,
 * replay deduplication, tag verification, two upper limits, write once) is split into this file; the public side is still exported from engine.ts.
 *
 * Free functions read and write engine state via the {@link EngineState} seam; WorkflowEngine.report is just a thin delegate.
 */

import { inputHash } from "./hash.js";
import { REPORT_CAPS } from "../facade/report-caps.js";
import { declaredPresetIds, isDeclaredPreset } from "./engine-artifacts.js";
import { hashMismatch } from "./hash-mismatch.js";
import type { EngineState } from "./engine-state.js";
import type { InstanceRef } from "./types.js";
import { refToString, WorkflowError } from "./types.js";

/**
 * Publish an intermediate result (Boundary A's `report`). Synchronous, no return value, no driver round trip:
 * Drop a line journal + send an event and end.
 *
 * The order of these four things is important:
 *
 * 1. **Serialization probe goes first**. Use `JSON.stringify` to get two things at once: whether item can be JSON
 *    representation, and its number of bytes (a measure of upper bound). Must precede canonicalJson - a ringed item will make
 *    canonicalJson recursively explodes the stack, which is a crash rather than a readable failure.
 * 2. **replay skips when hit**: no event is sent, no record is rewritten. Compare inputHash before skipping, if inconsistent, press
 *    Purity default makes run fail loudly. This comparison is **defensive** (a report derived from one that the journal has pinned
 *    value), but it's free, and the offset here means that the entire replay is unreliable - readers of the Results panel never
 *    That kind of thing should be seen without knowing it.
 * 3. **The upper limit precedes the drop-in**: If any of the number of bytes in a single item, the number of items, or the total number of run-level bytes exceeds `ReportCapExceeded`
 *    Fails the entire run.
 *    run level instead of node level, because `report` returns `void`, there is no place to reject it.
 * 4. **Write once**: `completed`, no actor field.
 */
export function publishReport(
  state: EngineState,
  siteId: string,
  item: unknown,
  artifactId?: string,
): void {
  if (state.isRunSettled()) return; // Same as log: no longer accepted after settlement
  const ordinal = state.nextOrdinal(siteId);
  const instance: InstanceRef = { siteId, ordinal };

  const serialized = probeReportItem(state, instance, item);
  if (serialized === undefined) return; // Probe failedRun
  // inputHash deliberately only covers item, and labels are not hashed: labels are compile-time literals on the site, and resume
  // The script is required to be the same byte by byte (script_hash), so tags with the same (siteId, ordinal) cannot change. add it to
  // The only effect of hash input is to make **each** unlabeled report in the existing journal appear when resume
  // InputHashMismatch - A destructive load deformation with no gain.
  const hash = inputHash(item);

  // Only compare hashes, do not read items (docs/execution-engine.md "Reading the journal"): resume replay one
  // When reporting 65,536 scripts, each hit requires decoding an item of ≤1 MiB and then throwing it away. The payment is based on the total number of bytes.
  const recorded = state.journal.getNode(state.runId, siteId, ordinal, { withResult: false });
  if (recorded !== undefined) {
    if (recorded.inputHash !== hash) {
      state.failRun(hashMismatch(instance, recorded.inputHash, hash));
      return;
    }
    return; // Replay deduplication: skip silently (no events, no repeated append)
  }

  // Tag present: it must have been declared as a **preset** artifact. Check before the upper limit - a label pointing to a non-existent board
  // The script is written incorrectly, not the capacity event. Mixing the two together will make the error code deceptive.
  // failRun instead of reject for exactly the same reason as report 's two caps: void returns no reject channel.
  if (artifactId !== undefined && !isDeclaredPreset(state, artifactId)) {
    state.failRun(
      new WorkflowError(
        "ArtifactUndeclared",
        `report() tag "${artifactId}" is not a declared preset artifact ` +
          `(at ${refToString(instance)}). Declare it once at the top of the script, e.g. ` +
          `artifact.chart("${artifactId}", …), before tagging reports with it. Declared presets: ` +
          `${declaredPresetIds(state).join(", ") || "(none)"}.`,
      ),
    );
    return;
  }

  if (!reserveReport(state, instance, serialized)) return;
  state.journal.putNode({
    runId: state.runId,
    siteId,
    ordinal,
    kind: "report",
    inputHash: hash,
    status: "completed",
    result: item,
    // The labeled report line is the landing point of the invariant "Kanban = projection of journal": each point of a kanban board
    // Just a line kind = report ∧ artifact_id = the id.
    ...(artifactId === undefined ? {} : { artifactId }),
  });
  state.record({
    type: "report",
    instance,
    item,
    ...(artifactId === undefined ? {} : { artifactId }),
  });
}

/**
 * Report's **runtime JSON guardrails** (compile-time serializable diagnostics are suspenders, here belt).
 * Returns the serialized text of item; failRun and returns undefined if not representable.
 *
 * Why use `JSON.stringify` instead of `canonicalJson`: canonicalJson is **full function** (put
 * undefined/function silently folds into `"null"`, and recursively explodes the stack when encountering a loop). This is exactly what it should look like as a hash input.
 * But as a guardrail, it will quietly drop a damaged item into the journal. `JSON.stringify` opposite: ring vs. bigint
 * Throwing an error, undefined/function/symbol returning undefined - both situations can be caught as a loud failure.
 *
 * Choose `DriverError` instead of `ReportCapExceeded` for the error code: this is not an upper limit (the upper limit is the number), but
 * The contract "item is not JSON" is broken, and the main gate of that contract is compile-time diagnostics. Coming here means there is something
 * bypasses the main gate (typically a ring created by `any`), so it is a contract break rather than a capacity event -
 * Let `ReportCapExceeded` only represent the upper limit so readers can act accordingly.
 */
function probeReportItem(
  state: EngineState,
  instance: InstanceRef,
  item: unknown,
): string | undefined {
  let serialized: string | undefined;
  try {
    serialized = JSON.stringify(item);
  } catch (cause) {
    state.failRun(
      new WorkflowError(
        "DriverError",
        `report() item cannot be serialized to JSON (a cycle or a bigint) at ` +
          `${refToString(instance)}. Report a plain JSON value.`,
        { cause },
      ),
    );
    return undefined;
  }
  if (serialized === undefined) {
    // JSON.stringify returns undefined for undefined / function / symbol.
    state.failRun(
      new WorkflowError(
        "DriverError",
        `report() item is not a JSON value (undefined, a function or a symbol) at ` +
          `${refToString(instance)}. Report a plain JSON value.`,
      ),
    );
    return undefined;
  }
  return serialized;
}

/**
 * Three upper limits for report (number of bytes in a single entry, number of entries, and total number of run-level bytes). Any exceedance failsRun and returns false.
 *
 * In order, "Which item is wrong?": If a single item is too large, it is a problem with this item, and has nothing to do with how much money has been saved in the run, so it is judged first; two
 * The upper limit of the run level comes after, and before counting - the rejected item is not included in the count, and the number in the failure message is the real one.
 */
function reserveReport(state: EngineState, instance: InstanceRef, serialized: string): boolean {
  const bytes = utf8ByteLength(serialized);
  if (bytes > REPORT_CAPS.maxItemSerializedBytes) {
    state.failRun(
      new WorkflowError(
        "ReportCapExceeded",
        `report() item at ${refToString(instance)} is ${bytes} bytes, over the ` +
          `${REPORT_CAPS.maxItemSerializedBytes}-byte limit. Report a summary instead.`,
      ),
    );
    return false;
  }
  const tally = state.reportTally();
  if (tally.count >= REPORT_CAPS.maxItemsPerRun) {
    state.failRun(
      new WorkflowError(
        "ReportCapExceeded",
        `This run already reported ${REPORT_CAPS.maxItemsPerRun} items, the maximum. ` +
          `Report findings, not chatter.`,
      ),
    );
    return false;
  }
  if (tally.bytes + bytes > REPORT_CAPS.maxBytesPerRun) {
    state.failRun(
      new WorkflowError(
        "ReportCapExceeded",
        `report() item at ${refToString(instance)} would take this run's reports to ` +
          `${tally.bytes + bytes} bytes, over the ${REPORT_CAPS.maxBytesPerRun}-byte limit per run. ` +
          `Report summaries, and publish large results with artifact.file.`,
      ),
    );
    return false;
  }
  state.countReport(bytes);
  return true;
}

/**
 * The number of UTF-8 bytes in a string (a measure of the report's single upper limit). Use `TextEncoder` (ECMAScript/WHATWG
 * standard global) instead of `Buffer.byteLength`: This package maintains zero node built-in dependencies. The upper limit is about bytes, not
 * Characters - The number of characters in a Chinese finding is only one-third of the number of bytes, which makes the upper limit useless in terms of characters.
 */
function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}
