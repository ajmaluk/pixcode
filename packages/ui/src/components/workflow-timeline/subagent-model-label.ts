import { thoughtLevelLabelId } from "@/chat-input-toolbar/thoughtLevelLabels.js";
import { parseModelPickerValue } from "@/lib/pixcodeSessionProjection.js";
import { formatProviderModelLabel } from "@/v4/composer/modelTriggerDisplay.js";

/**
 * The **word** of the subagent model: the specification string stored on run
 * `providerId/modelId[$reasoningLevel]` - That is for backfilling by the machine, not for human reading. Team package
 * providerId is a UUID, which is posted on the screen as it is. The first thing the user sees is a string of hexadecimal numbers.
 *
 * Therefore, the three surfaces (confirmation window, run card, details side panel) share this pure function: the spelling rule directly reuses the model menu item
 * (`formatProviderModelLabel`: The built-in family only displays the model name, and the custom provider only displays "name/model"),
 * Thought Intensity Reuse Vocabulary for the Thought Control. The specification string itself only lives in the tooltip.
 *
 * Pure function + injected formatMessage / providerName: The same discipline as timeline-summary, this file does not touch the store.
 */
type FormatMessage = (
  descriptor: { id: string },
  values?: Record<string, string | number>,
) => string;

export interface WorkflowSubagentModelLabel {
  /** The name of the model on screen; **never without providerId**. */
  name: string;
  /** Localized thought intensity word; absent when canonical string does not have `$level`. */
  level?: string;
  /** The original text of the specification string (trim passed), only the tooltip is entered. */
  canonical: string;
}

export interface WorkflowSubagentModelDeps {
  formatMessage: FormatMessage;
  /**
   * providerId → provider name in session model list. Return bare modelId when absent (or cannot be found)——
   * This is a **deliberate** cover: if the name cannot be parsed, the providerId will never be displayed.
   */
  providerName?: (providerId: string) => string | undefined;
}

/** A trick to name when the structure cannot be parsed: cut off the `providerId/` prefix and `$level` suffix, and the rest is human-readable. */
function fallbackName(canonical: string): string {
  const separatorIndex = canonical.indexOf("/");
  const rest = separatorIndex > 0 ? canonical.slice(separatorIndex + 1) : canonical;
  const levelIndex = rest.indexOf("$");
  const name = levelIndex > 0 ? rest.slice(0, levelIndex) : rest;
  return name.length > 0 ? name : canonical;
}

/**
 * canonical string → word on screen. Parsing failure (the string is missing the provider segment, or the shape does not conform to the schema) does not throw: UI is not the second one
 * The parser returns the bare modelId if it is unsure.
 */
export function describeWorkflowSubagentModel(
  canonical: string,
  deps: WorkflowSubagentModelDeps,
): WorkflowSubagentModelLabel {
  const trimmed = canonical.trim();
  let parsed: ReturnType<typeof parseModelPickerValue> | undefined;
  try {
    parsed = parseModelPickerValue(trimmed);
  } catch {
    parsed = undefined;
  }
  if (parsed === undefined) {
    return { canonical: trimmed, name: fallbackName(trimmed) };
  }

  // If providerName cannot be found in the session list, providerId itself will be returned (see pixcodeSessionSettingsToConfigOptions);
  // That kind of "name" is exactly what we want to block and treat it as if it has not been found.
  const resolvedName = deps.providerName?.(parsed.providerId)?.trim();
  const providerName =
    resolvedName === undefined || resolvedName === parsed.providerId ? undefined : resolvedName;
  const name = formatProviderModelLabel(parsed.providerId, providerName, parsed.modelId);

  const rawLevel = parsed.options?.reasoningLevel;
  if (rawLevel === undefined) {
    return { canonical: trimmed, name };
  }
  // The gear words are in the same table as the thinking control; values ​​not in the table are displayed as they are (provider's customized gear name).
  const labelId = thoughtLevelLabelId(rawLevel);
  return {
    canonical: trimmed,
    level: labelId === undefined ? rawLevel : deps.formatMessage({ id: labelId }),
    name,
  };
}

/** Explain the model and strength in one sentence: when there is no gear, it is the model name itself (the confirmation window is shared with the tooltip). */
export function workflowSubagentModelText(
  formatMessage: FormatMessage,
  label: WorkflowSubagentModelLabel,
): string {
  return label.level === undefined
    ? label.name
    : formatMessage(
        { id: "chat.toolCall.workflow.subagentModel.withLevel" },
        { level: label.level, model: label.name },
      );
}

/**
 * The tooltip shared by the three sides: one sentence explanation (where the subagent runs, the main agent has not changed) + newline + specification string.
 * The specification string is for backfilling by the machine, and it should only appear here.
 */
export function workflowSubagentModelTooltip(
  formatMessage: FormatMessage,
  label: WorkflowSubagentModelLabel,
): string {
  const explained = formatMessage(
    { id: "chat.toolCall.workflow.subagentModel.tooltip" },
    { model: workflowSubagentModelText(formatMessage, label) },
  );
  return `${explained}\n${label.canonical}`;
}

/**
 * The card and the side panel need two things: the name on the screen (only the name, the gear is left to the tooltip) and the tooltip.
 * Run is absent when no model is specified - following the session model is the norm and there is nothing to say.
 */
export function workflowSubagentModelCardLabel(
  canonical: string | undefined,
  deps: WorkflowSubagentModelDeps,
): { name: string; title: string } | undefined {
  if (canonical === undefined) {
    return undefined;
  }
  const label = describeWorkflowSubagentModel(canonical, deps);
  return { name: label.name, title: workflowSubagentModelTooltip(deps.formatMessage, label) };
}

/**
 * The model word for the sub-agent line on the spine (docs/dynamic-workflow/presentation.md "The spine"): persona named
 * The subagent of the model, the end-of-line count followed by the model name, and the tooltip of the line has one more line of specification string. By instance key `siteId@ordinal`
 * Indexing is done only once, and rows are only looked up. Subagents running on the run model are not listed - the summary row already says that model.
 */
export function workflowActorModelLabels(
  actors: readonly { siteId: string; ordinal: number; model?: string }[] | undefined,
  deps: WorkflowSubagentModelDeps,
): ReadonlyMap<string, { name: string; canonical: string }> {
  const labels = new Map<string, { name: string; canonical: string }>();
  for (const actor of actors ?? []) {
    if (actor.model === undefined) continue;
    const label = describeWorkflowSubagentModel(actor.model, deps);
    labels.set(`${actor.siteId}@${actor.ordinal}`, {
      name: label.name,
      canonical: label.canonical,
    });
  }
  return labels;
}
