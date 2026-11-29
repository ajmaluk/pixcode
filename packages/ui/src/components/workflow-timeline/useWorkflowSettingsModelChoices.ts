// ============================================================
// The selection surface of the subagent model: the "Configuration" pop-up layer is shared with the confirmation window
// ============================================================
// docs/dynamic-workflow/presentation.md "The settings popover" "The confirmation window".
//
// Proposed from WorkflowRunSettingsPopover.tsx: If you select the same thing in two places (which model the subagent runs on), it should be the same
// List (composer's model menu, session model is ranked first), the same trigger copy, and the same "change model and take the default thinking file" rule.
// If you write one copy each, there will come a time when the models that can be selected in the confirmation window are different from those that can be selected in the pop-up layer.

import { useCallback, useMemo } from "react";
import { completeNewModelSelection } from "@pixcode/provider";
import { PIXCODE_AGENT_PROVIDER, type PixCodeConfigOption } from "@pixcode/shared";
import { useModelSelectionView } from "@/hooks/useModelSelectionView.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { buildRegistryModelSelectGroups } from "@/lib/modelSelectionGroups.js";
import { resolveModelThoughtOption } from "@/lib/modelThoughtOption.js";
import { encodeCustomModelValue } from "@/lib/pixcodeCustomModelValue.js";
import { parseModelPickerValue } from "@/lib/pixcodeSessionProjection.js";
import type { ModelSelectGroup, ModelSelectGroupItem } from "@/ModelConfigSelect.js";
import { formatProviderModelLabel } from "@/v4/composer/modelTriggerDisplay.js";
import { describeWorkflowSubagentModel } from "./subagent-model-label.js";
import {
  workflowRunSettingsModelCanonical,
  type WorkflowRunSettingsModel,
} from "./workflowRunSettings.js";

/** The value of the "Session Model" item in the menu: falls outside the value range of encodeCustomModelValue and will not collide with the real model. */
const SESSION_MODEL_VALUE = "workflow-settings:session-model";

/** Scope and session models for model manifests: given by the host. */
export interface WorkflowSettingsModelScope {
  workspacePath: string;
  workspaceIdentity?: string;
  remoteSessionId?: string;
  /** The current model of the session (the first item and trigger use its name); if absent, the first item simply writes "session model". */
  sessionModel?: { providerId: string; modelId: string };
}

/** How a model selection looks on screen. */
export interface WorkflowSettingsModelFace {
  /** Menu value (session model is a placeholder value). */
  value: string;
  /** The name on the trigger: the name of the session model, or the human name of the canonical string. */
  triggerLabel: string;
  /** The list was read but could not be found: deleted or deactivated. */
  unavailable: boolean;
  /** Its thinking file; no file (or unavailable) is null. */
  thoughtOption: PixCodeConfigOption | null;
}

export function useWorkflowSettingsModelChoices(scope: WorkflowSettingsModelScope) {
  const { intl } = usePixCodeIntl();
  const format = useCallback(
    (id: string, values?: Record<string, string | number>) => intl.formatMessage({ id }, values),
    [intl],
  );
  const modelRead = useModelSelectionView(
    scope.workspacePath,
    scope.remoteSessionId,
    scope.workspaceIdentity,
  );
  const view = modelRead.state.status === "ready" ? modelRead.state.view : null;
  const groups: ModelSelectGroup[] = useMemo(
    () =>
      view === null
        ? []
        : buildRegistryModelSelectGroups(PIXCODE_AGENT_PROVIDER, view, {
            apiKeyLabel: format("settings.modelProvider.apiKey"),
            apiKeyBadgeLabel: format("settings.modelProvider.connectionMode.apiKeyBadge"),
            codingPlanLabel: format("settings.modelProvider.connectionMode.codingPlan"),
            codingPlanBadgeLabel: format("settings.modelProvider.connectionMode.codingPlanBadge"),
            startPlanLabel: format("settings.modelProvider.connectionMode.startPlan"),
            startPlanBadgeLabel: format("settings.modelProvider.connectionMode.startPlanBadge"),
            teamPlanBadgeLabel: format("settings.modelProvider.connectionMode.teamPlanBadge"),
            teamPlanFallbackLabel: format("settings.modelProvider.connectionMode.teamPlan"),
          }),
    [format, view],
  );
  const providerName = useCallback(
    (providerId: string) =>
      view?.providers.find((provider) => provider.providerId === providerId)?.providerName ??
      undefined,
    [view],
  );

  const sessionModel = scope.sessionModel;
  const sessionModelName =
    sessionModel === undefined
      ? format("chat.toolCall.workflow.run.settings.model.sessionFallback")
      : formatProviderModelLabel(
          sessionModel.providerId,
          providerName(sessionModel.providerId),
          sessionModel.modelId,
        );
  const sessionBadge = format("chat.toolCall.workflow.run.settings.model.session");
  // Both fields are strings, so this item only changes references when the copy actually changes; the downstream model selector is the memo component.
  const sessionModelItem: ModelSelectGroupItem = useMemo(
    () => ({
      key: "workflow-settings:session-model",
      value: SESSION_MODEL_VALUE,
      name: sessionModelName,
      badgeLabel: sessionBadge,
    }),
    [sessionModelName, sessionBadge],
  );

  const describe = useCallback(
    (model: WorkflowRunSettingsModel): WorkflowSettingsModelFace => {
      const value =
        model.kind === "session"
          ? SESSION_MODEL_VALUE
          : encodeCustomModelValue(model.providerId, model.modelId);
      const listed = groups.some((group) => group.items.some((item) => item.value === value));
      // The list has been read, but the model cannot be found: it has been deleted or deactivated. Wait for the downstream user to change it - using it will only make the agent return
      // model_unavailable (the same tool "The inherited model is no longer available" failed, please say it before clicking).
      const unavailable = model.kind === "model" && view !== null && groups.length > 0 && !listed;
      const canonical = workflowRunSettingsModelCanonical(model);
      const triggerLabel =
        model.kind === "session" || canonical === undefined
          ? sessionModelName
          : describeWorkflowSubagentModel(canonical, {
              formatMessage: intl.formatMessage.bind(intl),
              providerName,
            }).name;
      const thoughtOption =
        model.kind === "model" && view !== null && !unavailable
          ? resolveModelThoughtOption({
              modelSelectionView: view,
              providerId: model.providerId,
              modelId: model.modelId,
              ...(model.level === undefined ? {} : { currentValue: model.level }),
            })
          : null;
      return { value, triggerLabel, unavailable, thoughtOption };
    },
    [groups, intl, providerName, sessionModelName, view],
  );

  /** Menu selected item → New model selection. Changing a model takes its default thinking file in the registry; the same model retains the current file. */
  const pick = useCallback(
    (value: string, current: WorkflowRunSettingsModel): WorkflowRunSettingsModel => {
      if (value === SESSION_MODEL_VALUE) return { kind: "session" };
      const picked = parseModelPickerValue(value);
      const same =
        current.kind === "model" &&
        current.providerId === picked.providerId &&
        current.modelId === picked.modelId;
      const level = same
        ? current.level
        : view === null
          ? undefined
          : completeNewModelSelection(view, picked)?.options?.reasoningLevel;
      return {
        kind: "model",
        providerId: picked.providerId,
        modelId: picked.modelId,
        ...(level === undefined ? {} : { level }),
      };
    },
    [view],
  );

  return {
    /** The list has not been read yet (field is disabled until it is read). */
    loading: view === null,
    /** The list has been read but there is not a single model: the model column is reduced to one sentence. */
    noCatalog: view !== null && groups.length === 0,
    groups,
    providerName,
    sessionBadge,
    sessionModelItem,
    sessionModelName,
    describe,
    pick,
  };
}
