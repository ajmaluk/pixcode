// ============================================================
// The setting wheel of GUI "Configuration": how to remember it and what words to remember it in
// ============================================================
// docs/dynamic-workflow/launch.md "The settings turn". Unpack from dynamic-workflow-run-settings.ts
// (400 lines of discipline): Over there is the order of decisions and side effects, here is "how to tell the model and session about this" - joining the team,
// Two settings of from/to, and two standard sentences (revised with new run/local effect or the same run).

import type { TraceContext, WorkflowSettingsAmendMeta } from "@pixcode/contracts";
import type { DynamicWorkflowRunSnapshot } from "@pixcode/contracts";
import { uuidv7 } from "@pixcode/shared";
import { createRuntimeCommandId } from "../command-queue.js";
import type { AgentRuntimeInternal } from "../internal.js";
import type { boundWorkflowLaunchMeta } from "@pixcode/contracts";

/** The normalization of two settings for this run: absence is default (session model / default concurrency). */
export interface RunSettings {
  subagentModel?: string;
  maxConcurrency?: number;
}

/**
 * The setting wheel is not dropped directly in the command processing: the main agent may be in a round and the user message cannot be inserted. Queued into the runtime queue, when idle
 * Run immediately, when busy, etc. when the current round ends; have the same priority as the notification, so it precedes any notification of the new run (docs/dynamic-workflow/
 * launch.md "The settings turn").
 */
export function enqueueSettingsTurn(
  this: AgentRuntimeInternal,
  turn: {
    text: string;
    meta: ReturnType<typeof boundWorkflowLaunchMeta>;
    titleInput: string;
    traceContext: TraceContext;
  },
): void {
  this.enqueueRuntimeCommand({
    branchGeneration: this.branchGeneration,
    createdAt: new Date(),
    id: createRuntimeCommandId(),
    inputId: uuidv7(),
    mode: "control-only-turn",
    priority: "next",
    text: turn.text,
    titleInput: turn.titleInput,
    traceContext: turn.traceContext,
    workflowLaunch: turn.meta,
  });
}

export function fromTo<T>(from: T | undefined, to: T | undefined): { from?: T; to?: T } {
  return { ...(from === undefined ? {} : { from }), ...(to === undefined ? {} : { to }) };
}

/**
 * Model surface canonical sentence for setting the wheel (English, not localized - it goes into provider transcript). Only the changed settings are mentioned; two `null`
 * Each has a sentence. The last sentence dissuades the model from running this run again: it is already running, and the progress will be reported back.
 *
 * The two endings diverge here, and the criterion is whether `amend.predecessorRunId` is present (absence means local effect, the same as metadata)
 * One way to read it): A new run has been revised, but if the in-place concurrency is adjusted, it is still the same run - write down the revised sentence, and the model will find it
 * A non-existent run B.
 */
export function buildSettingsMessageText(input: {
  name?: string;
  previous: string;
  runId: string;
  superseded: boolean;
  amend: WorkflowSettingsAmendMeta;
}): string {
  const inPlace = input.amend.predecessorRunId === undefined;
  const lead = `Changed the settings of workflow run ${input.previous}${input.name === undefined ? "" : ` ("${input.name}")`} from the GUI: ${settingsChangeClauses(input.amend, inPlace).join("; ")}.`;
  const closing =
    "Progress and results arrive as background notifications; do not amend, resume or restart it.";
  if (inPlace) {
    const kept =
      input.amend.maxConcurrency?.to === undefined
        ? `Run ${input.previous} keeps running with no limit`
        : `Run ${input.previous} keeps running under the new limit`;
    return [lead, `${kept}; nothing was stopped and no new run was started.`, closing].join(" ");
  }
  const relation = input.superseded ? "supersedes" : "takes over from";
  return [
    lead,
    `The same script continues as run ${input.runId}, which ${relation} run ${input.previous} and imports everything run ${input.previous} finished as cache.`,
    closing,
  ].join(" ");
}

/**
 * "What has been changed" clause. Which one takes effect locally requires saying all the subjects ("at most n of **its subagents**"): on that road
 * Without the model clause in front, the sentence "at most n of them" would have no referent object.
 */
function settingsChangeClauses(amend: WorkflowSettingsAmendMeta, inPlace: boolean): string[] {
  const changes: string[] = [];
  const model = amend.subagentModel;
  if (model !== undefined) {
    changes.push(
      model.to === undefined
        ? "its subagents are back on the session model"
        : `its subagents now run on ${model.to}`,
    );
  }
  const bound = amend.maxConcurrency;
  if (bound !== undefined) {
    changes.push(
      bound.to === undefined
        ? "the limit on subagents at once is back to the default"
        : inPlace
          ? `at most ${bound.to} of its subagents run at once`
          : `at most ${bound.to} of them run at once`,
    );
  }
  return changes;
}

/**
 * Two settings on the snapshot. Both are "absent": no model specified = session model, bounds equal to default concurrency = no bounds of its own,
 * So absence is the default, which is the same as {@link RunSettings}.
 */
export function runSettingsOfSnapshot(snapshot: DynamicWorkflowRunSnapshot): RunSettings {
  return {
    ...(snapshot.subagentModel === undefined ? {} : { subagentModel: snapshot.subagentModel }),
    ...(snapshot.maxConcurrency === undefined ? {} : { maxConcurrency: snapshot.maxConcurrency }),
  };
}
