// ============================================================
// Set the two text of the wheel
// ============================================================
// A "configuration" leaves a record on both sides: the line above the run card in the transcription "Settings adjusted · Subagents changed to use X · Up to N
// Run simultaneously", and the two lines from → to under the context block "Adjust settings by you" on the details page. Reading the same piece of `amend` metadata from two places,
// Wording rules are written here only once. Pure function + injected formatMessage / providerName, the same as subagent-model-label.

import type { WorkflowSettingsAmendMeta } from "@pixcode/shared/pixcode-protocol-v4";
import {
  describeWorkflowSubagentModel,
  type WorkflowSubagentModelDeps,
} from "./subagent-model-label.js";

/** Screen name of the model: As long as the name (the setting is left to the tooltip), it is the same word as the model segment on the run card. */
function modelName(canonical: string, deps: WorkflowSubagentModelDeps): string {
  return describeWorkflowSubagentModel(canonical, deps).name;
}

/**
 * Each segment of the transcribed line (excluding the "adjusted settings" at the beginning and the end time): only the modified settings are present, with the model in front and the upper limit in the back.
 * If the `to` of the upper limit is absent or equal to the default concurrency (`ceiling`, the key name is earlier than "default concurrency"), it is read as "the upper limit is restored to default";
 * The rest of the numbers - above the default as well - read themselves.
 */
export function workflowSettingsChangeSegments(
  amend: WorkflowSettingsAmendMeta,
  deps: WorkflowSubagentModelDeps,
): string[] {
  const { formatMessage } = deps;
  const segments: string[] = [];
  if (amend.subagentModel !== undefined) {
    const to = amend.subagentModel.to;
    segments.push(
      to === undefined
        ? formatMessage({ id: "chat.toolCall.workflow.settingsChange.modelSession" })
        : formatMessage(
            { id: "chat.toolCall.workflow.settingsChange.model" },
            { model: modelName(to, deps) },
          ),
    );
  }
  if (amend.maxConcurrency !== undefined) {
    const to = amend.maxConcurrency.to;
    const atDefault = to === undefined || to === amend.ceiling;
    segments.push(
      atDefault
        ? formatMessage({ id: "chat.toolCall.workflow.settingsChange.limitDefault" })
        : formatMessage({ id: "chat.toolCall.workflow.settingsChange.limit" }, { n: to }),
    );
  }
  return segments;
}

export interface WorkflowSettingsProvenanceRow {
  key: "model" | "limit";
  label: string;
  /** "{from} → {to}". */
  value: string;
}

/**
 * The from → to line of the context block of the details page. Write the default on the absent end: write "session model" for the model, and write the default for the upper limit (know the default
 * Bring a number when concurrency, "default 13 → 4"). The end that is equal to the default is also written as default; the end that is higher than the default reads the number.
 */
export function workflowSettingsProvenanceRows(
  amend: WorkflowSettingsAmendMeta,
  deps: WorkflowSubagentModelDeps,
): WorkflowSettingsProvenanceRow[] {
  const { formatMessage } = deps;
  const rows: WorkflowSettingsProvenanceRow[] = [];
  if (amend.subagentModel !== undefined) {
    const end = (canonical: string | undefined) =>
      canonical === undefined
        ? formatMessage({ id: "chat.workflowLaunch.settings.sessionModel" })
        : modelName(canonical, deps);
    rows.push({
      key: "model",
      label: formatMessage({ id: "chat.workflowLaunch.settings.model" }),
      value: `${end(amend.subagentModel.from)} → ${end(amend.subagentModel.to)}`,
    });
  }
  if (amend.maxConcurrency !== undefined) {
    const defaultConcurrency = amend.ceiling;
    const end = (bound: number | undefined) =>
      bound !== undefined && bound !== defaultConcurrency
        ? String(bound)
        : defaultConcurrency === undefined
          ? formatMessage({ id: "chat.workflowLaunch.settings.defaultLimit" })
          : formatMessage(
              { id: "chat.workflowLaunch.settings.defaultLimitValue" },
              { n: defaultConcurrency },
            );
    rows.push({
      key: "limit",
      label: formatMessage({ id: "chat.workflowLaunch.settings.limit" }),
      value: `${end(amend.maxConcurrency.from)} → ${end(amend.maxConcurrency.to)}`,
    });
  }
  return rows;
}
