/**
 * The serialization rules of workflow run products are shared by two places in core: `<result>` (background-tasks.ts) of completion notification
 * with `resultText` on the runtime task entry (background-task-registry.ts, the only source of TaskOutput).
 *
 * Implementation** moved to `@pixcode/contracts`** (`interfaces/dynamic-workflow-run.port.ts`, with
 * `boundDynamicWorkflowRunEventPayload` the same seam), because it has a third consumer: bootstrap v4
 * Projection should be calculated using the same rule `workflowRuns.reports[].preview` (Results area of ​​the details page). bootstrap cannot
 * Import core's internal module, and copying a serialization rule means "the same value looks different in the notification and on the panel"
 * source. Keep one here and export it, so that the two import sites on the core side will not move.
 */
import {
  serializeWorkflowArtifact,
  type BackgroundResultOriginMeta,
  type DynamicWorkflowRunError,
  type DynamicWorkflowRunStopReason,
  type DynamicWorkflowRunSnapshot,
  type ExecutionPort,
  type SubagentTaskSnapshot,
  type WorkflowTaskSnapshot,
  type WorkflowNotificationMeta,
} from "@pixcode/contracts";
import type { ExecutableToolCall } from "../types.js";
import { isRecord } from "./utils.js";
import {
  buildWorkflowArtifactsManifestSection,
  toPublishedArtifactSummaries,
} from "./workflow-published-artifacts.js";

export { serializeWorkflowArtifact };

/**
 * The budget for the `<reports>` section in the completion notice: the maximum number of characters in the entire section.
 *
 * The notification side originally had a total truncation of 120k, but that was the **last** gate: it cut the fields at the end first. brought by snapshot
 * Progressive products can have 256 items (`DYNAMIC_WORKFLOW_SNAPSHOT_MAX_REPORTS`), allowing it to be spread out will `<result>` and
 * `<error>` squeezes out notifications - and those two are the first things the model looks at. So bring your own budget for this section.
 */
const WORKFLOW_REPORTS_PREVIEW_MAX_CHARS = 8_000;
/** Single boundary. A 32KB product should not eat up the entire section budget, making it impossible for the next ten products to enter. */
const WORKFLOW_REPORT_ITEM_MAX_CHARS = 2_000;

interface WorkflowReportsNotificationSection {
  /** **Real total number of items** (not the number in the preview). */
  count: number;
  /** The number of items actually given in the preview; less than count means the preview is partial. */
  shown: number;
  preview: string;
}

/**
 * Report entry in journal → `<reports>` section of completion notification (common to completed / failed / canceled).
 *
 * Truncation and counting **both are important**: counting is what lets the main agent know that "the preview is partial and the full amount can be retrieved through run id"
 * That signal. Giving only a preview will make the model think it has seen everything; giving only a count means returning no product at all.
 *
 * `total` is the real total number of run items (the `reportCount` of the snapshot); `items` is just its first few items (the snapshot is taken at
 * 256). Fallback `items.length` in absence - old snapshots did not have this field, and `items` was all there was then.
 *
 * Returns `undefined` when there are zero, and the caller accordingly leaves the entire section absent - does not send an empty `<reports>`.
 */
export function buildWorkflowReportsNotificationSection(
  items: readonly unknown[] | undefined,
  total?: number,
): WorkflowReportsNotificationSection | undefined {
  if (items === undefined || items.length === 0) return undefined;

  const lines: string[] = [];
  let used = 0;
  for (const [index, item] of items.entries()) {
    const text = clip(serializeWorkflowArtifact(item) ?? "", WORKFLOW_REPORT_ITEM_MAX_CHARS);
    const line = `[${index + 1}] ${text}`;
    // Give at least one: A very long product is more useful than "reported 11 but can't see any of them".
    if (lines.length > 0 && used + line.length + 1 > WORKFLOW_REPORTS_PREVIEW_MAX_CHARS) break;
    lines.push(line);
    used += line.length + 1;
  }

  return {
    count: Math.max(total ?? 0, items.length),
    shown: lines.length,
    preview: lines.join("\n"),
  };
}

/**
 * The `<reports>` section of the manifest payload (`WorkflowNotificationMeta.reports`). with the one above
 * **Notification text** uses the same source as item-by-item serialization (`serializeWorkflowArtifact`), but outputs **string[]**
 * Instead of a spliced ​​piece of text - the manifest is rendered into a numbered preview one by one by the GUI, and splicing will cause it to be split again.
 *
 * The bounds are deliberately different from the notification text section: here each item is ≤500, with a maximum of 8 items (synchronized with the shared `workflowNotificationMetaSchema` - exceeding the bounds will cause zod to reject the turnHeader row when it is dropped).
 * `count` is always the **real total number**: `count ≠ shown` is the signal that "the preview is partial and the full amount is available via run id".
 *
 * `total` is synonymous with the notification section (`reportCount` of snapshot, `items.length` returned in absence).
 *
 * If there are zero fields, `undefined` is returned, and the caller accordingly leaves the entire field absent.
 */
export function buildWorkflowReportsManifestSection(
  items: readonly unknown[] | undefined,
  total?: number,
): { count: number; shown: number; preview: string[] } | undefined {
  if (items === undefined || items.length === 0) return undefined;

  const preview: string[] = [];
  for (const item of items) {
    if (preview.length >= WORKFLOW_NOTIFICATION_REPORTS_MAX_ITEMS) break;
    preview.push(
      clip(serializeWorkflowArtifact(item) ?? "", WORKFLOW_NOTIFICATION_REPORT_ITEM_MAX_CHARS),
    );
  }
  return { count: Math.max(total ?? 0, items.length), shown: preview.length, preview };
}

/** The boundaries of product previews in the manifest payload (shared schema: ≤500 characters). */
const WORKFLOW_NOTIFICATION_REPORT_ITEM_MAX_CHARS = 500;
/** The maximum number of preview items in the manifest payload (shared schema: ≤8 items). */
const WORKFLOW_NOTIFICATION_REPORTS_MAX_ITEMS = 8;

function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

// The notification payload and display summary are generated by the same module; the tracker is only responsible for observing and persisting life cycle events.
export type BackgroundTaskSnapshot =
  | NonNullable<Awaited<ReturnType<NonNullable<ExecutionPort["getBackgroundTask"]>>>>
  | SubagentTaskSnapshot
  | WorkflowTaskSnapshot
  // The snapshot of workflow run follows the shape of WorkflowTaskSnapshot but relaxes the output to unknown (the product is generated by the script
  // Determined by the top-level return value), so it is not a subtype of WorkflowTaskSnapshot and must be listed separately.
  | DynamicWorkflowRunSnapshot;

export function buildWorkflowTaskSummary(input: {
  lost?: boolean;
  status: "completed" | "failed" | "killed";
  runStatus?: WorkflowTerminalRunStatus;
  stopReason?: DynamicWorkflowRunStopReason | undefined;
  subject: string;
}): string {
  const prefix = `Workflow "${input.subject}"`;
  if (input.lost) return `${prefix} failed because its in-process state was lost.`;
  // One sentence should explain "how it ends": the model reads the summary earlier than the XML field. The third final state word of dwf takes precedence;
  // legacy `Workflow` without runStatus, falls back to generic word for tracker.
  if (input.runStatus === "errored") return `${prefix} errored: the script failed.`;
  if (input.runStatus === "stopped" || input.status === "killed") {
    switch (input.stopReason) {
      case "user":
        return `${prefix} was stopped by the user.`;
      case "model":
        return `${prefix} was stopped by you (TaskStop).`;
      case "provider":
        return `${prefix} was stopped on a provider error.`;
      case "interrupted":
        return `${prefix} was stopped: the process that owned it exited.`;
      case "superseded":
        return `${prefix} was stopped and superseded by an amended run.`;
      default:
        return `${prefix} was stopped.`;
    }
  }
  return input.status === "completed" ? `${prefix} completed.` : `${prefix} failed.`;
}

type WorkflowTerminalRunStatus = "completed" | "errored" | "stopped";

/**
 * Three final state facts on dwf snapshot. Only the dwf snapshot tape
 * `runStatus` / `stopReason` / `failure` (port contract `DynamicWorkflowRunSnapshot`); old port or
 * When stub does not send them, it is converted according to the common word of the tracker: `failed` → errored, `cancelled` → stopped (reason is absent,
 * It is up to the caller to get the details of the registry). Non-final state returns undefined.
 */
export function workflowSnapshotTerminal(
  status: string,
  snapshot: BackgroundTaskSnapshot | undefined,
):
  | {
      runStatus: WorkflowTerminalRunStatus;
      stopReason?: DynamicWorkflowRunStopReason;
      failure?: DynamicWorkflowRunError;
    }
  | undefined {
  const record = snapshot === undefined ? undefined : (snapshot as Record<string, unknown>);
  const declared = record?.runStatus;
  const runStatus: WorkflowTerminalRunStatus | undefined =
    declared === "completed" || declared === "errored" || declared === "stopped"
      ? declared
      : status === "completed"
        ? "completed"
        : status === "failed"
          ? "errored"
          : status === "cancelled"
            ? "stopped"
            : undefined;
  if (runStatus === undefined) return undefined;
  const reason = record?.stopReason;
  const stopReason =
    runStatus === "stopped" &&
    (reason === "user" ||
      reason === "model" ||
      reason === "provider" ||
      reason === "interrupted" ||
      reason === "superseded")
      ? reason
      : undefined;
  const failure = isRecord(record?.failure)
    ? (record?.failure as unknown as DynamicWorkflowRunError)
    : undefined;
  return {
    runStatus,
    ...(stopReason === undefined ? {} : { stopReason }),
    ...(failure === undefined ? {} : { failure }),
  };
}

export function workflowTaskSubject(
  toolCall: ExecutableToolCall,
  taskId: string,
  snapshot: BackgroundTaskSnapshot | undefined,
  output: Record<string, unknown> | undefined,
): string {
  const input = isRecord(toolCall.input) ? toolCall.input : {};
  return (
    stringField(input, "description") ??
    (snapshot && "description" in snapshot ? runtimeString(snapshot.description) : undefined) ??
    (snapshot && "name" in snapshot ? runtimeString(snapshot.name) : undefined) ??
    stringField(output, "name") ??
    stringField(input, "name") ??
    stringField(input, "scriptPath") ??
    taskId
  );
}

export function runtimeString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/** The bounds of each field in the manifest payload (`WorkflowNotificationMeta`). The launch side is cut off in place - the payload changes with turnHeader
 *  row adopts protocol + snapshot, shared `workflowNotificationMetaSchema` uses the same group of `.max()` to check,
 *  Out of bounds will cause zod to reject the entire row when it is dropped into the library. Therefore, truncation is the rule before **structuring, not an optional ending. */
const WORKFLOW_NOTIFICATION_SUMMARY_MAX_CHARS = 500;
const WORKFLOW_NOTIFICATION_RESULT_MAX_CHARS = 4_000;
const WORKFLOW_NOTIFICATION_ERROR_MAX_CHARS = 2_000;

/**
 * workflow originMeta of workflow run final notification (including manifest payload). CreateWorkflow/ResumeWorkflowRun
 * The two entrances are isomorphic and are both cast here: title and summary have the same origin (`workflowTaskSubject`), and the load is only in the final state and
 * Snapshot is carried when present** (non-final state/lost no snapshot → whole field is absent, GUI returns to bare header row).
 */
export function buildWorkflowNotificationOriginMeta(
  toolCall: ExecutableToolCall,
  taskId: string,
  status: string,
  snapshot: BackgroundTaskSnapshot | undefined,
  output: Record<string, unknown> | undefined,
): BackgroundResultOriginMeta {
  const subject = workflowTaskSubject(toolCall, taskId, snapshot, output);
  const workflowNotification = buildWorkflowTerminalNotification(status, subject, snapshot);
  return {
    backgroundSource: "workflow",
    title: subject,
    workId: taskId,
    ...(workflowNotification ? { workflowNotification } : {}),
  };
}

/**
 * Snapshot-level facts → terminal determines the manifest payload of the branch.
 *
 * Only cast when the three final states (completed / failed / canceled) and the snapshot is present. `lost` (snapshot missing) and non-final states
 * Always returns `undefined` - the absence of a payload means that the GUI returns the current header line, rather than falsely reporting an empty shell. **usage/tokens launch
 * Time is unknown** (only in the memory state projection), so only durationMs is taken, and tokens are left to be checked by runId during the GUI rendering period.
 */
function buildWorkflowTerminalNotification(
  status: string,
  summary: string,
  snapshot: BackgroundTaskSnapshot | undefined,
): WorkflowNotificationMeta | undefined {
  const terminalStatus = workflowTerminalNotificationStatus(status);
  if (terminalStatus === undefined || snapshot === undefined) return undefined;

  const terminal = workflowSnapshotTerminal(status, snapshot);
  const meta: Extract<WorkflowNotificationMeta, { kind: "terminal" }> = {
    kind: "terminal",
    status: terminal?.runStatus ?? terminalStatus,
    ...(terminal?.stopReason === undefined ? {} : { stopReason: terminal.stopReason }),
    summary: summary.slice(0, WORKFLOW_NOTIFICATION_SUMMARY_MAX_CHARS),
  };

  // Product: any top-level return value of the script, uniformly serialized. Truncated honesty - `resultTruncated` Preview is partial when present,
  // The full amount is available via run id / GetWorkflowRun. Fork alignment of resultForm and serializeWorkflowArtifact:
  // string as is (prose), the rest JSON.stringify (json).
  const outputValue = snapshot && "output" in snapshot ? snapshot.output : undefined;
  const serialized = serializeWorkflowArtifact(outputValue);
  if (serialized !== undefined) {
    if (serialized.length > WORKFLOW_NOTIFICATION_RESULT_MAX_CHARS) {
      meta.result = serialized.slice(0, WORKFLOW_NOTIFICATION_RESULT_MAX_CHARS);
      meta.resultTruncated = true;
    } else {
      meta.result = serialized;
    }
    meta.resultForm = typeof outputValue === "string" ? "prose" : "json";
  }

  const error = snapshot && "error" in snapshot ? runtimeString(snapshot.error) : undefined;
  if (error !== undefined) meta.error = error.slice(0, WORKFLOW_NOTIFICATION_ERROR_MAX_CHARS);

  // The asymptotic product carries all three final states: a run that dies on the 12th ask still completes the work of the 11th ask.
  const reports = buildWorkflowReportsManifestSection(
    workflowSnapshotReports(snapshot),
    workflowSnapshotReportCount(snapshot),
  );
  if (reports !== undefined) meta.reports = reports;

  // The chips load of the user interface product. This is the notification line chips
  // **The only** data source: hydration cold recovery reads it back as it is according to the shared zod. If a key is missing, it equals chips permanently.
  // disappear. All three final states are carried for the same reason as reports.
  const artifactsSection = buildWorkflowArtifactsManifestSection(
    workflowSnapshotArtifacts(snapshot),
  );
  if (artifactsSection !== undefined) {
    meta.artifacts = artifactsSection.artifacts;
    if (artifactsSection.artifactsTruncated) meta.artifactsTruncated = true;
  }

  const durationMs = workflowNotificationDurationMs(snapshot);
  if (durationMs !== undefined) meta.durationMs = durationMs;

  return meta;
}

/**
 * Tracker final state status → manifest's three final state literals (`failed` → errored, `cancelled` → stopped); non-final states (running / lost, etc.) return undefined (not carried
 * load). When the snapshot comes with `runStatus`, it shall prevail (see workflowSnapshotTerminal).
 */
function workflowTerminalNotificationStatus(
  status: string,
): "completed" | "errored" | "stopped" | undefined {
  switch (status) {
    case "completed":
      return "completed";
    case "failed":
      return "errored";
    case "cancelled":
      return "stopped";
    default:
      return undefined;
  }
}

/**
 * Wall clock duration in notifications (Complete the "Time" grid of the card, see
 * docs/dynamic-workflow/transcript-and-notifications.md "How long it took").
 *
 * Two sources, whichever is greater:
 *   - This life: `completedAt - startedAt`, the segment that the process of settling it sees;
 *   - The active duration of the entire lineage: `activeDurationMs`, summed from the journal by the port (each life of resume +
 *     along each predecessor of `resumedFrom`), which is not read when absent.
 *
 * Reason for the defect (2026-09-21): Only the run that "ran for four hours and was revised once" in this session is reported as 12 seconds - revision and
 * resume each restarts the in-process clock once, and most of that time is cache replay. Taking the larger value instead of taking the lineage directly is to keep the
 * "Never report what this process has seen with your own eyes": The events of the old run are earlier than this accounting, and the journal reader is not present `activeDurationMs`
 * Absent, return to this life; and the lineage value is always larger than this life (it includes this life).
 *
 * Neither source reads the time field absent (written `—` on the card), and does not write 0.
 */
function workflowNotificationDurationMs(snapshot: BackgroundTaskSnapshot): number | undefined {
  const startedAt =
    "startedAt" in snapshot && snapshot.startedAt instanceof Date
      ? snapshot.startedAt.getTime()
      : undefined;
  const completedAt =
    "completedAt" in snapshot && snapshot.completedAt instanceof Date
      ? snapshot.completedAt.getTime()
      : undefined;
  const ownLifeMs =
    startedAt === undefined || completedAt === undefined
      ? undefined
      : nonNegativeFinite(completedAt - startedAt);
  const lineageMs =
    "activeDurationMs" in snapshot ? nonNegativeFinite(snapshot.activeDurationMs) : undefined;
  if (ownLifeMs === undefined) return lineageMs;
  return lineageMs === undefined ? ownLifeMs : Math.max(ownLifeMs, lineageMs);
}

/** Only non-negative finite numbers count as a duration; the rest (NaN / Infinity / negative numbers / non-numbers) are all read as "unspeakable". */
function nonNegativeFinite(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
}

/**
 * DWF progressive product on snapshot. `BackgroundTaskSnapshot` is a union type (bash/subagent/legacy
 * workflow/dwf), only the dwf one has `reports`, so press `in` to narrow rather than assert.
 * The form is still defensive checking: the input to this path comes from the port implementation, and the snapshot is a cross-package contract.
 */
/**
 * dwf script file on the snapshot (absolute path). The narrowing method is the same as {@link workflowSnapshotReports}
 * (`in` instead of assertion: `BackgroundTaskSnapshot` is a union of four, only the dwf one has this key), the shape then
 * Again typeof - snapshot is a cross-package contract, old ports/stubs may not have it at all.
 */
export function workflowSnapshotScriptPath(
  snapshot: BackgroundTaskSnapshot | undefined,
): string | undefined {
  if (snapshot === undefined || !("scriptPath" in snapshot)) return undefined;
  return typeof snapshot.scriptPath === "string" && snapshot.scriptPath.length > 0
    ? snapshot.scriptPath
    : undefined;
}

export function workflowSnapshotReports(
  snapshot: BackgroundTaskSnapshot | undefined,
): readonly unknown[] | undefined {
  if (snapshot === undefined || !("reports" in snapshot)) return undefined;
  return Array.isArray(snapshot.reports) ? snapshot.reports : undefined;
}

/** The real total number of reports on the snapshot (`reports` only takes the first 256 entries); if it is absent, it means the old snapshot, and the read side returns the number of entries. */
export function workflowSnapshotReportCount(
  snapshot: BackgroundTaskSnapshot | undefined,
): number | undefined {
  if (snapshot === undefined || !("reportCount" in snapshot)) return undefined;
  return typeof snapshot.reportCount === "number" ? snapshot.reportCount : undefined;
}

/**
 * The dwf **user surface artifact** on the snapshot (the output published by `artifact.*`, not the return value of `output`). narrow way
 * Same as {@link workflowSnapshotReports} (`in` instead of asserting: `BackgroundTaskSnapshot` is four
 * Union, only the dwf one has this key), the shape goes through defensive parsing again - the snapshot is a cross-package contract.
 */
export function workflowSnapshotArtifacts(
  snapshot: BackgroundTaskSnapshot | undefined,
): ReturnType<typeof toPublishedArtifactSummaries> {
  if (snapshot === undefined || !("artifacts" in snapshot)) return undefined;
  return toPublishedArtifactSummaries(snapshot.artifacts);
}

function stringField(record: Record<string, unknown> | undefined, key: string): string | undefined {
  return runtimeString(record?.[key]);
}
