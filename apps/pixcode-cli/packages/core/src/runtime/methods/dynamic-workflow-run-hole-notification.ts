// ============================================================
// `hole-reached` → a run notification visible to the model (leave blank)
// ============================================================
// `hole` payload and "What the model reads" in docs/dynamic-workflow/transcript-and-notifications.md; engine side
// apps/pixcode-cli/packages/dynamic-workflow/docs/execution-engine.md "Holes".
//
// Detached from dynamic-workflow-run-progress.ts (line 400), it is on the same layer as the upgrade/stall launcher there and has the same three disciplines:
// **Each `hole-reached` is exactly one notification** (This one will not be resent; no one has made up for it by dynamic-workflow-blocked-reminder.ts
// The status-based reminder takes over, and the bottom line that can be checked at any time is the `holes` of GetWorkflowRun);
// **`hole-filled` does not send notification** (the completion party is the main agent itself, and the receipt is the result of that tool call); **never throw exception**
// (This is the observation side, the truth about run is in the journal).
//
// One difference from the other two: the event payload only contains the site, name and prompt, while the notification also needs the type, draft path and line number, before and after
// Stages - those are compilation artifacts that live in the snapshot's `holes[]` and `scriptPath`. So here reads a port snapshot (bounded:
// Leave one space blank once), and when the port is absent or cannot be read, the fields that the payload itself can tell are returned, and the notification is sent as usual, with just a few fewer sentences.

import type { DynamicWorkflowRunHole } from "@pixcode/contracts";
import type { DynamicWorkflowRunProgressPayload, TraceContext } from "../deps.js";
import { formatWorkflowHoleNotification } from "../../runtime-task/workflow-notification-copy.js";
import type { AgentRuntimeInternal } from "../internal.js";

/** Leave blank the event type that arrives (the engine's `RunEvent.type`). */
export const HOLE_REACHED_EVENT_TYPE = "hole-reached";

/** manifest Payloads and notifications prompt boundary (spec:4000 characters, truncated to `…` Ending, same as upgrade notification). */
const WORKFLOW_HOLE_PROMPT_MAX_CHARS = 4_000;
const PROMPT_ELLIPSIS = "…";

export async function notifyHoleReached(
  this: AgentRuntimeInternal,
  payload: DynamicWorkflowRunProgressPayload,
  traceContext: TraceContext,
): Promise<void> {
  if (payload.eventType !== HOLE_REACHED_EVENT_TYPE) return;
  const instance = payload.payload.instance as Record<string, unknown> | undefined;
  const siteId = stringField(instance, "siteId");
  const ordinal = numberField(instance, "ordinal");
  const name = stringField(payload.payload, "name");
  if (siteId === undefined || ordinal === undefined || name === undefined) {
    this.logger?.warn?.("Dynamic workflow hole notification skipped: malformed payload", {
      event: "dynamic_workflow.hole.notification_skipped",
      module: "core.runtime",
      runId: payload.runId,
      sequence: payload.sequence,
    });
    return;
  }

  const snapshot = await readHoleSnapshot(this, payload.runId, siteId, ordinal);
  // The backend link of the display name has the same origin as the other two notifications: description → runId of the registry entry.
  const runLabel = this.runtimeTaskRegistry.get(payload.runId)?.description ?? payload.runId;
  const prompt = boundPrompt(stringField(payload.payload, "prompt"));
  // The type, line number and before and after stages are blank entries from the snapshot; if they are also included in the payload (future engine version), the payload shall prevail.
  const type = stringField(payload.payload, "type") ?? snapshot.hole?.type ?? "unknown";
  const line = numberField(payload.payload, "line") ?? snapshot.hole?.line;
  const before = stringField(payload.payload, "before") ?? snapshot.hole?.before;
  const after = stringField(payload.payload, "after") ?? snapshot.hole?.after;
  const draftPath = stringField(payload.payload, "draftPath") ?? snapshot.scriptPath;
  const reachedAt = numberField(payload.payload, "reachedAt") ?? snapshot.hole?.since;

  const facts = {
    ...(prompt === undefined ? {} : { prompt }),
    ...(draftPath === undefined ? {} : { draftPath }),
    ...(line === undefined ? {} : { line }),
    ...(before === undefined ? {} : { before }),
    ...(after === undefined ? {} : { after }),
  };
  this.enqueueBackgroundTaskNotification({
    originMeta: {
      backgroundSource: "workflow",
      title: runLabel,
      // workId ≡ runId: the same presentation anchor as the rest of the notifications for this run.
      workId: payload.runId,
      // Manifest load (hole judgment branch): The blank line of the GUI switches to the three active states according to the `holes` projected by run.
      workflowNotification: {
        kind: "hole",
        siteId,
        ordinal,
        name,
        type,
        ...facts,
        ...(reachedAt === undefined ? {} : { reachedAt }),
      },
    },
    // taskId allows the notification to inherit the branchGeneration of the run (fencing of late notifications); the bottom line after discarding is the snapshot query.
    taskId: payload.runId,
    text: formatWorkflowHoleNotification({
      runLabel,
      runId: payload.runId,
      holeId: siteId,
      name,
      type,
      ...facts,
    }),
    traceContext,
  });
}

/** Read the snapshot once and get the blank entries and draft paths here; if the port is absent/failed to read/has no entries, it will just be "none". */
async function readHoleSnapshot(
  runtime: AgentRuntimeInternal,
  runId: string,
  siteId: string,
  ordinal: number,
): Promise<{ hole?: DynamicWorkflowRunHole; scriptPath?: string }> {
  const port = runtime.dynamicWorkflowRunPort;
  if (port === undefined) return {};
  try {
    const snapshot = await port.getTask(runId);
    if (snapshot === undefined) return {};
    const holes = snapshot.holes ?? [];
    const hole =
      holes.find((entry) => entry.siteId === siteId && entry.ordinal === ordinal) ??
      holes.find((entry) => entry.siteId === siteId);
    return {
      ...(hole === undefined ? {} : { hole }),
      ...(snapshot.scriptPath === undefined ? {} : { scriptPath: snapshot.scriptPath }),
    };
  } catch (error) {
    runtime.logger?.warn?.("Dynamic workflow hole notification: snapshot read failed", {
      event: "dynamic_workflow.hole.snapshot_failed",
      module: "core.runtime",
      runId,
      error: error instanceof Error ? error.message : String(error),
    });
    return {};
  }
}

/** prompt Boundary: If it exceeds the limit, it will be cut off to the upper limit and `…` Ending (when the last character falls in the middle of the surrogate pair, one code element is returned). */
function boundPrompt(prompt: string | undefined): string | undefined {
  if (prompt === undefined) return undefined;
  if (prompt.length <= WORKFLOW_HOLE_PROMPT_MAX_CHARS) return prompt;
  let head = prompt.slice(0, WORKFLOW_HOLE_PROMPT_MAX_CHARS - PROMPT_ELLIPSIS.length);
  const last = head.charCodeAt(head.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) head = head.slice(0, -1);
  return `${head}${PROMPT_ELLIPSIS}`;
}

function stringField(record: Record<string, unknown> | undefined, key: string): string | undefined {
  const value = record?.[key];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function numberField(record: Record<string, unknown> | undefined, key: string): number | undefined {
  const value = record?.[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}
