/**
 * Read rules for CreateWorkflow tool input parameters.
 *
 * Unpacked from `create-workflow.tsx`: these are pure functions, while the card components themselves grow linearly with run state/diagnostic/diagram interactions,
 * After the two are stacked together, the file exceeds oxlint max-lines(400) (`rows.ts → toolDisplay.ts`,
 * `ToolCallBlocks.tsx → resolveRenderer.ts` is the same precedent). This file contains no JSX and does not touch rendering.
 *
 * One place to define, three places to consume - chat card, run confirmation window, run details page - so the same input can be used on any page
 * Neither will be parsed to produce different results.
 */

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readTrimmedString(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Kind copywriting in progress (when run is not yet connected). "Verification" is only true when `running` is present - the script is
 * The `prepareApproval` has been analyzed before the confirmation pop-up window, while the `inputStreaming` used to write model scripts is quite acceptable.
 * Lasts for tens of seconds. Phase only recognizes the v4 state when the adapter is hung on raw; if it is absent, it will not guess.
 *
 * When `amend` is true, replace it with the revision vocabulary:
 * Same renderer, same set of phases, just different words - the model isn't activating something, it's changing what the user is looking at.
 */
export function readWorkflowKindMessageId(
  raw: unknown,
  isRunning: boolean,
  amend: WorkflowKindVocabulary = false,
  /**
   * This call is only adjusting the concurrency upper limit (`isWorkflowRetuneInput`): no scripts are written, and no compilation is done, so there is not a word in transit.
   * Can provide "verification" (docs/dynamic-workflow/concurrency.md). Revising the `writing` of the glossary "Adjusting the workflow"
   * It is always true - whether it ends up taking effect in place or (when the run has resolved) falling back to a true revision - so it is used throughout the in-transit period,
   * Not to coin a new word for a phase that only lives a few hundred milliseconds. To be confirmed, another comment will be made: When that phase is present, its own words are more informative.
   */
  retuning = false,
): string {
  const ids = workflowKindIds(amend);
  if (!isRunning) {
    return ids.ran;
  }

  const v4Status = isPlainRecord(raw) ? raw.v4Status : undefined;
  if (v4Status === "pendingApproval") {
    return ids.awaitingConfirmation;
  }
  if (v4Status === "inputStreaming" || retuning) {
    return ids.writing;
  }

  return ids.running;
}

/**
 * Kind word for ToolLayout line before starting:
 * - Can't edit (with display and `ok === false`) it says "workflow draft (adjustment draft)" - nothing is run, this is a draft to be revised;
 * - Failed but no display (rejected, tool error) still says "Workflow (Adjustment)";
 * - It says "Writing (Adjustment)" during writing, and "Modifying..." from the second draft onwards - the model is responding to feedback, rather than starting from scratch;
 * - The rest are pending confirmation.
 * The same word list as `readWorkflowKindMessageId`, except that the phase is calculated and passed in by the renderer.
 */
export function readWorkflowPrelaunchKindMessageId(
  phase: { compileErrors: boolean; failed: boolean; writing: boolean; revising: boolean },
  amend: WorkflowKindVocabulary,
): string {
  const ids = workflowKindIds(amend);
  if (phase.compileErrors) return ids.draft;
  if (phase.failed) return ids.ran;
  if (phase.writing) return phase.revising ? ids.revising : ids.writing;
  return ids.awaitingConfirmation;
}

interface WorkflowKindIds {
  writing: string;
  revising: string;
  awaitingConfirmation: string;
  running: string;
  ran: string;
  draft: string;
}

const CREATE_KIND_IDS: WorkflowKindIds = {
  writing: "chat.toolCall.workflow.writing",
  revising: "chat.toolCall.workflow.revising",
  awaitingConfirmation: "chat.toolCall.workflow.awaitingConfirmation",
  running: "chat.toolCall.workflow.running",
  ran: "chat.toolCall.workflow.ran",
  draft: "chat.toolCall.workflow.draft",
};

/** Revised vocabulary. There is no special word for `running` (checking): checking is the same thing as creating, so we use it. */
const AMEND_KIND_IDS: WorkflowKindIds = {
  writing: "chat.toolCall.workflow.amend.writing",
  revising: "chat.toolCall.workflow.amend.revising",
  awaitingConfirmation: "chat.toolCall.workflow.amend.awaitingConfirmation",
  running: "chat.toolCall.workflow.running",
  ran: "chat.toolCall.workflow.amend.ran",
  draft: "chat.toolCall.workflow.amend.draft",
};

/** Leave blanks to complete vocabulary (docs/dynamic-workflow/presentation.md "The fill row"); the created words will also be used in verification. */
const HOLE_KIND_IDS: WorkflowKindIds = {
  writing: "chat.toolCall.workflow.hole.writing",
  revising: "chat.toolCall.workflow.hole.revising",
  awaitingConfirmation: "chat.toolCall.workflow.hole.awaitingConfirmation",
  running: "chat.toolCall.workflow.running",
  ran: "chat.toolCall.workflow.hole.ran",
  draft: "chat.toolCall.workflow.hole.draft",
};

/** Three sets of vocabulary options: `true` is a revision (a Boolean parameter in history), `"hole"` is a blank completion, and the rest are creations. */
export type WorkflowKindVocabulary = boolean | "hole";

function workflowKindIds(vocabulary: WorkflowKindVocabulary): WorkflowKindIds {
  if (vocabulary === "hole") return HOLE_KIND_IDS;
  return vocabulary ? AMEND_KIND_IDS : CREATE_KIND_IDS;
}

/** Optional display name in the CreateWorkflow tool input parameter; the chat card and the run confirmation window share the same reading rule. */
export function readWorkflowName(input: unknown): string | undefined {
  if (isPlainRecord(input) && typeof input.name === "string") {
    const trimmed = input.name.trim();
    if (trimmed.length > 0) {
      return trimmed;
    }
  }

  return undefined;
}

/** The original text of the script in the CreateWorkflow tool input parameter; the chat card and the run confirmation window share the same reading rules. */
export function readWorkflowScript(input: unknown): string | undefined {
  if (isPlainRecord(input) && typeof input.script === "string" && input.script.length > 0) {
    return input.script;
  }

  return undefined;
}

/**
 * The revised predecessor run (`run_id`) in the AmendWorkflow input parameter. This time it's supersede: cast a new run with a new script, import the cache from this predecessor,
 * Stop the front wheel drive while it's still running.
 *
 * The same discipline as `readWorkflowScript`: use the **input parameter channel** instead of display, so the lineage fact is zero new
 * load. Only meaningful for AmendWorkflow lines - there is no `run_id` in the input parameter of CreateWorkflow.
 */
export function readWorkflowAmendTarget(input: unknown): string | undefined {
  return isPlainRecord(input) ? readTrimmedString(input.run_id) : undefined;
}

/**
 * The AmendWorkflow input parameter is the predecessor fact block backfilled by the CLI `resolveInput`: the confirmation window `status` decides whether to say "still running, will be stopped". Read-only confirmation window
 * Two fields will be used; `owned_by_this_session` for permission determination is on the CLI side, and the UI does not look at it.
 */
interface WorkflowAmendPredecessor {
  status: string | undefined;
  name: string | undefined;
}

export function readWorkflowAmendPredecessor(input: unknown): WorkflowAmendPredecessor | undefined {
  if (!isPlainRecord(input) || !isPlainRecord(input.predecessor)) {
    return undefined;
  }
  const predecessor = input.predecessor;
  return {
    status: readTrimmedString(predecessor.status),
    name: readTrimmedString(predecessor.name),
  };
}

/**
 * `max_concurrency`: The user requires that this run run at most several subagents at the same time. Create and Amend have the same field name, so there is only one copy of the reading rule.
 *
 * Only recognize positive integers: Amend's `null` (removing the upper limit) is the same thing as absence in the confirmation window - there is no upper limit to say, don't put this line.
 * The value here is already the one that will take effect: the `resolveInput` of the two tools exceeds the ceiling before opening the confirmation window.
 * Request for clamp passed. So I won't redo the clamp here - it neither reaches the ceiling nor does it need to be reached. (run After running
 * The concurrent chip in the run header shows min (this boundary, shared cap), which is another matter. )
 */
export function readWorkflowMaxConcurrency(input: unknown): number | undefined {
  if (!isPlainRecord(input)) {
    return undefined;
  }
  const value = input.max_concurrency;
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : undefined;
}

/**
 * This time `AmendWorkflow` is called **only to adjust the concurrency upper limit**: `run_id` + `max_concurrency`, without any script source.
 * Neither the model nor the name is changed. Such a call takes effect when run is still in flight (docs/dynamic-workflow/concurrency.md):
 * If you don’t stop this run, don’t run a new one, or don’t compile, the result is only one sentence, not even a display.
 *
 * **Input parameters are the only place where this fact falls on the line**: the structured output of the tool is no more than v4 (only `text` and `display`), and
 * The three `create_workflow` display schema are all frozen field sets of `.strict()` - one more key will make the old end put the entire
 * Tools are thrown away. Therefore, it appears that the parameters are cut according to the shape, and there is no protocol change.
 *
 * Only look at the **shape** and do not predict the result: when the run has been resolved, the same call will return a true revision (bring the predecessor script to compile).
 * That path will leave a display and create a run that can be connected by toolCallId. Both are criteria for the wiring layer.
 * This shape will be temporarily established when the input parameters are only halfway through the flow (the script has not flowed yet), so just use it to choose one of the two endings.
 * They are all real words and do not change the form of the lines according to them.
 */
export interface WorkflowRetuneCall {
  runId: string;
  /**
   * The upper limit required by the user; `null` = release this run's own bounds (return to the default concurrency).
   *
   * ⚠ **Unrounded**: The CLI's `resolveInput` just rounds it down to at least 1 (no upper limit), while here the model is read
   * The number sent. The number equal to the default concurrency is pronounced as "return to default" like `null`, so the presenter must compare with the default concurrency.
   */
  requested: number | null;
}

export function readWorkflowRetuneCall(input: unknown): WorkflowRetuneCall | undefined {
  if (!isPlainRecord(input)) return undefined;
  const runId = readWorkflowAmendTarget(input);
  if (runId === undefined) return undefined;
  const bound = input.max_concurrency;
  const requested = bound === null ? null : readWorkflowMaxConcurrency(input);
  if (requested === undefined) return undefined;
  // Any other intention is not to "just adjust the concurrency limit": the script and path need to be compiled, and the model and name need to be changed to a run.
  if (readWorkflowScript(input) !== undefined || readTrimmedString(input.path) !== undefined) {
    return undefined;
  }
  if (input.subagent_model !== undefined || input.name !== undefined) return undefined;
  return { runId, requested };
}

/**
 * `subagent_model`: On which model the **subagent** of this run runs (docs/dynamic-workflow/launch.md).
 * The same discipline as `max_concurrency`: Create and Amend have the same field name, and there is only one read rule.
 *
 * Only recognize non-empty strings: Amend's `null` (fallback session model) and absence in the confirmation window are the same thing - subagents follow
 * Conversation model, there is no second model to speak of, so this line of work is not included. The value here is already the one that will take effect: the two tools
 * `resolveInput` resolves the name given by the user into the specification string `providerId/modelId[$level]` before opening the confirmation window.
 * Calls that cannot be parsed cannot reach the window at all. So no shape checking is done here - the UI is not a second parser.
 */
export function readWorkflowSubagentModel(input: unknown): string | undefined {
  return isPlainRecord(input) ? readTrimmedString(input.subagent_model) : undefined;
}

/**
 * The script named models for some subagents (CLI `resolveInput` backfilled `model_bindings` is not empty, docs/dynamic-workflow/
 * launch.md "Models the script names"). The confirmation window does not list them by name - that is the choice of the author's model - only the model is
 * That sentence was changed to "subagents run by default in": it no longer speaks for each subagent.
 */
export function workflowScriptNamesModels(input: unknown): boolean {
  return (
    isPlainRecord(input) &&
    isPlainRecord(input.model_bindings) &&
    Object.keys(input.model_bindings).length > 0
  );
}

/** CLI `resolveInput` backfills the "Confirm window is adjustable" fact (`adjustable_settings`). */
export interface WorkflowAdjustableSettings {
  /** The host can parse the model selected in the window; when false, the model line is just one sentence. */
  subagentModel: boolean;
  /**
   * Default concurrency D (online key `concurrency_ceiling`, name earlier than "default concurrency"); unknown in absence. It is not an upper limit:
   * The stepper has no upper bound starting from 1. Just use it to write "default N" and judge "equal to default = do not set its own bound".
   */
  defaultConcurrency?: number;
}

/**
 * There are two adjustable settings in the confirmation window (docs/dynamic-workflow/launch.md "Adjusting the settings in the window").
 * Enter the parameter instead of display: the field set of display is frozen, and the old end of one more key will be lost entirely. Block absence is the old agent - it will not
 * Using the changed value in the window, the confirmation window still draws only plain text conditional lines.
 */
export function readWorkflowAdjustableSettings(
  input: unknown,
): WorkflowAdjustableSettings | undefined {
  if (!isPlainRecord(input) || !isPlainRecord(input.adjustable_settings)) {
    return undefined;
  }
  const block = input.adjustable_settings;
  // The online key name `concurrency_ceiling` predates the concept of "default concurrency" and is reserved for compatibility with the old end; it is now installed with D.
  const defaultConcurrency = block.concurrency_ceiling;
  return {
    subagentModel: block.subagent_model === true,
    ...(typeof defaultConcurrency === "number" &&
    Number.isInteger(defaultConcurrency) &&
    defaultConcurrency > 0
      ? { defaultConcurrency }
      : {}),
  };
}

/**
 * This revision follows the predecessor's script.
 * There is one piece of evidence on each side, and the only way to read it is this:
 *
 *   - The confirmation window reads the backfilled input parameters of CLI `resolveInput`: the script is already in it, `predecessor.script_inherited`
 *     Say it is inherited;
 *   - The chat card reads the input parameters sent by the model (the input of the row comes from the streaming parameters, and the backfill occurs after that): two script sources
 *     `script` and `path` are both missing, so the script is omitted. Only missing `script` does not count - `path` revision ("Script
 *     files") also does not contain `script`, and what it hands over is a modified script.
 *
 * The second clause is only true after the input parameters are written - the script may not have arrived yet during streaming, and the caller is responsible for asking only when it is not `inputStreaming`.
 * Nothing is asserted when the input parameter is not a record (snapshot cropped to preview, shape unknown).
 */
export function readWorkflowAmendScriptInherited(input: unknown): boolean {
  if (!isPlainRecord(input)) {
    return false;
  }
  if (isPlainRecord(input.predecessor) && input.predecessor.script_inherited === true) {
    return true;
  }
  return readWorkflowScript(input) === undefined && readTrimmedString(input.path) === undefined;
}

/**
 * Judgment on the chat card: The entry in this line said "Follow the predecessor
 * script". It is not mentioned when the input parameters are cropped from the snapshot to the preview - what is missing then is the bytes, not the script. The caller is also responsible for only asking for revised lines after ** has been written
 * (The streaming script may not have arrived yet).
 */
export function readWorkflowCardKeptScript(toolCall: {
  input: unknown;
  snapshotRefs?: readonly { field: string }[];
}): boolean {
  const trimmed = (toolCall.snapshotRefs ?? []).some((ref) => ref.field === "input");
  return !trimmed && readWorkflowAmendScriptInherited(toolCall.input);
}

/** The precursor is still flying (pending/running): revision will stop it first. */
export function isWorkflowAmendPredecessorLive(
  predecessor: WorkflowAmendPredecessor | undefined,
): boolean {
  return predecessor?.status === "running" || predecessor?.status === "pending";
}

/**
 * The saved source in the CreateWorkflow normalized input parameter (the "normalized shape" of the workflow spec can be reused:
 * `{name, script, saved: {name, args, path, scope}}`).
 *
 * The same discipline as `readWorkflowScript`: these fields go through the **input parameter channel** instead of display.
 * Therefore, the chat card and the run confirmation window share the same reading rule, and they are not analyzed separately. The absence of `saved` means inline submission,
 * Not a downgrade - the inline path remains verbatim as it is today.
 */
export interface WorkflowSavedSource {
  name: string;
  path: string | undefined;
  scope: string | undefined;
  /** Verify the backfilled actual parameter bag. Empty object when absent or mismatched, never undefined. */
  args: Record<string, unknown>;
}

export function readWorkflowSaved(input: unknown): WorkflowSavedSource | undefined {
  if (!isPlainRecord(input) || !isPlainRecord(input.saved)) {
    return undefined;
  }

  const saved = input.saved;
  // The name is the source's identity: an unpronounceable name is treated as if there is no source, rather than rendering an empty logo.
  const name = typeof saved.name === "string" ? saved.name.trim() : "";
  if (name.length === 0) {
    return undefined;
  }

  return {
    name,
    path: readTrimmedString(saved.path),
    scope: readTrimmedString(saved.scope),
    args: isPlainRecord(saved.args) ? saved.args : {},
  };
}

/**
 * Display form of actual parameters/default values: Strings as they are (quotes will only add noise to Chinese actual parameters), and the rest in JSON
 * ——The four declared types (string/number/boolean/json) are all readable here.
 */
export function formatWorkflowArgValue(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }

  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    // Non-serializable values ​​such as circular references should not cause the entire confirmation window to collapse.
    return String(value);
  }
}
