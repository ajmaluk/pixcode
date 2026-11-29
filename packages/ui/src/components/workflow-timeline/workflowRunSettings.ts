// ============================================================
// "Configuration" pure rules of elastic layer
// ============================================================
// The elastic layer component is only responsible for drawing and wiring. Here are all its judgments: which runs can be matched, where the form starts, what is sent by Apply,
// What does a rejected ACK say? Pure functions, without touching the store, can be enumerated one by one.

import {
  WORKFLOW_RUN_SETTINGS_REJECTED_FAULT_PREFIX,
  workflowRunSettingsRejectionReasonSchema,
  type AmendWorkflowRunSettingsPayload,
  type CommandAck,
  type WorkflowRunState,
} from "@pixcode/shared/pixcode-protocol-v4";
import { formatModelPickerValue, parseModelPickerValue } from "@/lib/pixcodeSessionProjection.js";

/**
 * Session current model (from which the name of the "session model" item comes): Sparse selection that prioritizes session persistence and falls back to UI effective
 * provider / model projection; neither is readable or absent.
 */
export function workflowSessionModelOf(
  config:
    | { modelSelection?: { providerId: string; modelId: string }; provider: string; model: string }
    | null
    | undefined,
): { providerId: string; modelId: string } | undefined {
  if (config === null || config === undefined) return undefined;
  const selection = config.modelSelection;
  if (selection !== undefined)
    return { providerId: selection.providerId, modelId: selection.modelId };
  const providerId = config.provider.trim();
  const modelId = config.model.trim();
  return providerId && modelId ? { providerId, modelId } : undefined;
}

/** Subagent model in the form: session model, or a specific model (can bring thinking file). */
export type WorkflowRunSettingsModel =
  | { kind: "session" }
  | { kind: "model"; providerId: string; modelId: string; level?: string };

/** Two settings for the form. `bound` is null, which means "this run does not have its own bounds" (running on the default concurrency). */
export interface WorkflowRunSettingsDraft {
  model: WorkflowRunSettingsModel;
  bound: number | null;
}

/** The part of the payload sent by Apply (workId is filled in by the host). */
export type WorkflowRunSettingsChange = Omit<AmendWorkflowRunSettingsPayload, "workId">;

/**
 * Which runs can be configured:
 * pending / running can (throttle or change the main scene of the model); stopped can, unless it is replaced by a revision (live is its
 * subsequent); errored can (retrying with another model is the most common fix); completed cannot (each ask will be replayed from the cache, no
 * Things will run under the new settings); runs that are not in the projection have no settings to display. Host callbacks and grayscale gates are stacked by the caller.
 */
export function isWorkflowRunConfigurable(run: WorkflowRunState | undefined): boolean {
  if (run === undefined) return false;
  switch (run.status) {
    case "pending":
    case "running":
    case "errored":
      return true;
    case "stopped":
      return run.supersededBy === undefined && run.stopReason !== "superseded";
    case "completed":
      return false;
  }
}

/**
 * Default concurrency D (docs/dynamic-workflow/concurrency.md "Protocol state"): read-only `run.concurrencyCeiling`
 * (`run-started` comes with, persists; key name is earlier than "default concurrency"). It is the starting point, not the upper limit: the stepper writes "default N" according to it,
 * The judgment is "equal to the default = not setting its own boundaries", and there is no upper bound.
 *
 * The root cause of the bug (the user reported "local upper limit 2"): the old CLI returned the water level of the reading chip `concurrency.ceiling` when it did not send it.
 * And that water level is the "largest cap I have ever seen" - when the shared bucket is lowered by the current limit before this run is started, it is a learned cap.
 * It was read out as the upper limit of this machine. It's better to say that you don't know what the default value is than to pretend to be a learned number.
 */
export function workflowRunDefaultConcurrency(run: WorkflowRunState): number | undefined {
  return run.concurrencyCeiling;
}

/** Canonical string → form model; parsing does not work (bad string) and is not handled according to the session model, so it is left as it is as a specific model that cannot be found. */
export function workflowRunSettingsModelOf(
  canonical: string | undefined,
): WorkflowRunSettingsModel {
  const text = canonical?.trim();
  if (!text) return { kind: "session" };
  try {
    const parsed = parseModelPickerValue(text);
    const level = parsed.options?.reasoningLevel;
    return {
      kind: "model",
      providerId: parsed.providerId,
      modelId: parsed.modelId,
      ...(level === undefined ? {} : { level }),
    };
  } catch {
    return { kind: "model", providerId: "", modelId: text };
  }
}

/** Form model → specification string `providerId/modelId[$level]`; session model has no string (undefined). */
export function workflowRunSettingsModelCanonical(
  model: WorkflowRunSettingsModel,
): string | undefined {
  if (model.kind === "session") return undefined;
  if (model.providerId === "") return model.modelId;
  return formatModelPickerValue({
    providerId: model.providerId,
    modelId: model.modelId,
    ...(model.level === undefined ? {} : { options: { reasoningLevel: model.level } }),
  });
}

/** Starting point when opening the pop-up layer: Both items take run's own current settings. Stops at the default if the boundary is absent (null if the default is also unknown). */
export function initialWorkflowRunSettingsDraft(run: WorkflowRunState): WorkflowRunSettingsDraft {
  const limit = run.concurrency?.limit;
  return {
    model: workflowRunSettingsModelOf(run.subagentModel),
    bound: limit ?? workflowRunDefaultConcurrency(run) ?? null,
  };
}

/** Normalization of bounds: **equal to** The default is "no bounds of its own"; higher than the default is a true number (the default is not an upper limit). */
function normalizedBound(
  bound: number | null,
  defaultConcurrency: number | undefined,
): number | null {
  if (bound === null) return null;
  return bound === defaultConcurrency ? null : bound;
}

/**
 * What does Apply send: Only the **changed** items are sent (the same three states of the tool: omitted = used). Models are compared according to specification string——
 * Just changing the thinking file counts as changing the model; return to the session model and send `null`. The bounds are equal to `null` by default (unlocking this run's own bounds).
 * Neither change → undefined (Apply disables).
 */
export function workflowRunSettingsChange(
  initial: WorkflowRunSettingsDraft,
  draft: WorkflowRunSettingsDraft,
  defaultConcurrency: number | undefined,
): WorkflowRunSettingsChange | undefined {
  const change: WorkflowRunSettingsChange = {};
  const fromModel = workflowRunSettingsModelCanonical(initial.model);
  const toModel = workflowRunSettingsModelCanonical(draft.model);
  if (fromModel !== toModel) change.subagentModel = toModel ?? null;
  const fromBound = normalizedBound(initial.bound, defaultConcurrency);
  const toBound = normalizedBound(draft.bound, defaultConcurrency);
  if (fromBound !== toBound) change.maxConcurrency = toBound;
  return Object.keys(change).length === 0 ? undefined : change;
}

/** Stepper boundary: only lower limit 1, rounded down, no upper limit (default concurrency is the starting point, not the ceiling). */
export function clampWorkflowRunSettingsBound(value: number): number {
  return Math.max(1, Math.floor(value));
}

/**
 * Only the concurrency upper limit is changed (`null` = unblocking this run's own bounds, it counts). The criterion is that there is only one key in the payload——
 * The same route as the agent side: only this kind of payload is recognized there, and if there is one more field, the original revision will be used.
 */
function isConcurrencyOnlyChange(change: WorkflowRunSettingsChange | undefined): boolean {
  if (change === undefined) return false;
  return Object.keys(change).length === 1 && change.maxConcurrency !== undefined;
}

/**
 * The copy key of the consequence sentence: change the last sentence according to the run status (completed will not go here).
 *
 * Nothing has been changed → undefined (do not read the consequence sentence): Apply is disabled, there is no consequence to say. Originally, here is a sentence based on the run state:
 * Running means "will stop the current running" - but just changing the concurrency will not stop it. There is always one mistake in drawing a conclusion about it before changing it.
 *
 * Exception: When the run currently running only changes the concurrency limit, this revision will take effect locally - this run will not be stopped or another run will be started.
 * (docs/dynamic-workflow/concurrency.md). This is the only scenario where the original sentence "will stop the current operation" is wrong.
 * So only change words in this box. `pending` does not count: its engine may not have been built yet, and it will be returned once if it cannot be installed on site.
 * True revision, when the original sentence is still correct.
 */
export function workflowRunSettingsConsequenceId(
  status: WorkflowRunState["status"],
  change: WorkflowRunSettingsChange | undefined,
): string | undefined {
  if (change === undefined) return undefined;
  if (status === "running" && isConcurrencyOnlyChange(change))
    return "chat.toolCall.workflow.run.settings.consequence.concurrencyLive";
  switch (status) {
    case "pending":
      return "chat.toolCall.workflow.run.settings.consequence.pending";
    case "stopped":
      return "chat.toolCall.workflow.run.settings.consequence.stopped";
    case "errored":
      return "chat.toolCall.workflow.run.settings.consequence.errored";
    default:
      return "chat.toolCall.workflow.run.settings.consequence.running";
  }
}

/** Same capability absence fault as Stop / Resume (gateway's reasonCode for V4CapabilityUnsupportedError). */
const CAPABILITY_UNSUPPORTED_FAULT = "fault.command.capabilityUnsupported";
const KNOWN_REASONS: ReadonlySet<string> = new Set(
  workflowRunSettingsRejectionReasonSchema.options,
);

export interface WorkflowRunSettingsRejection {
  /** reason in the vocabulary, or `unsupported` (absent ability) / `generic` (outside the vocabulary, copywriting with code). */
  reason: string;
  /** Original reasonCode (ack.status when absent). */
  code: string;
  /** Human-readable details carried by ACK (bounded diagnostic for compile_failed, reason for start_failed). */
  message?: string;
}

/** accepted / noop is not rejection → undefined; for the rest, use the fault prefix to look up the vocabulary. */
export function describeWorkflowRunSettingsRejection(
  ack: Pick<CommandAck, "status" | "reasonCode" | "message">,
): WorkflowRunSettingsRejection | undefined {
  if (ack.status === "accepted" || ack.status === "noop") return undefined;
  const code = ack.reasonCode ?? ack.status;
  let reason = "generic";
  if (ack.reasonCode === CAPABILITY_UNSUPPORTED_FAULT) reason = "unsupported";
  else if (ack.reasonCode?.startsWith(WORKFLOW_RUN_SETTINGS_REJECTED_FAULT_PREFIX)) {
    const suffix = ack.reasonCode.slice(WORKFLOW_RUN_SETTINGS_REJECTED_FAULT_PREFIX.length);
    if (KNOWN_REASONS.has(suffix)) reason = suffix;
  }
  return { reason, code, ...(ack.message ? { message: ack.message } : {}) };
}

/** Copy key: `chat.toolCall.workflow.run.settings.rejection.<reason>`. */
export function workflowRunSettingsRejectionMessageId(
  rejection: WorkflowRunSettingsRejection,
): string {
  return `chat.toolCall.workflow.run.settings.rejection.${rejection.reason}`;
}

/**
 * Whether to give the details block: the reason for start_failed has been embedded in that sentence (`{message}`), and will not be repeated; the rest with message
 * Reject (diagnostic of compile_failed) into bounded equal-width blocks.
 */
export function workflowRunSettingsRejectionDetail(
  rejection: WorkflowRunSettingsRejection,
): string | undefined {
  return rejection.reason === "start_failed" ? undefined : rejection.message;
}
