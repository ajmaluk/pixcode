// ── Legacy protocol compatibility surface (transition period) ──────────────────────────────
// 5 remaining exports: the legacy configOptions projection functions (formatModelPickerValue/
// normalizeAvailablePixCodeMode/getPixCodeAgentModeSelectOptions/getPixCodeAgentAvailableModes/
// pixcodeSessionSettingsToPixCodeConfigOptions; category B, removal deadline = wave 3).
// Consumers: the legacy stacks such as services pixcodeConfigOptions/botsService and
// UI pixcodeSessionProjection.
// After the 2026-09 Guarded wrap-up, PIXCODE_AGENT_MODE_OPTIONS is the single mode catalog shared by
// the Desktop/mobile Composer and the Automation/OffPeak forms (UI pixcodeSessionProjection /
// automationAgentConfigOptions consume getPixCodeAgentAvailableModes /
// getPixCodeAgentModeSelectOptions / normalizeAvailablePixCodeMode directly).
// Before deleting these exports in wave 3, the mode catalog must first move to a non-legacy location;
// the catalog itself must not be deleted along with them.
import { formatModelPickerValue } from "./model-selection.js";
import type { PixCodeSessionMode, PixCodeSessionSettingsState } from "./pixcode-protocol/index.js";
import type { PixCodeConfigOption, PixCodeTaskModeInfo } from "./pixcode-task-types-core.js";
const MODEL_CONFIG_ID = "model";
const MODEL_CONFIG_CATEGORY = "model";
const MODE_CONFIG_ID = "mode";
const MODE_CONFIG_CATEGORY = "mode";
const THOUGHT_LEVEL_CONFIG_ID = "thought_level";
const THOUGHT_LEVEL_CONFIG_CATEGORY = "thought_level";
const PIXCODE_AGENT_MODE_OPTIONS = [
  {
    id: "build",
    name: "Ask before changes",
    description: "Ask before each file changes.",
  },
  {
    id: "guarded",
    name: "Autonomous mode",
    description: "Ask when there’s risk",
  },
  {
    id: "plan",
    name: "Plan mode",
    description: "Inspect the code and present a plan before editing.",
  },
  {
    id: "yolo",
    name: "Full access",
    description: "Edit and run commands with fewer confirmations.",
  },
] as const satisfies readonly PixCodeTaskModeInfo[];
// Hiding Edit in the menu does not delete historical values; restore/projection must not downgrade legacy edit to build.
const PIXCODE_AGENT_MODE_ID_SET = new Set<string>([
  ...PIXCODE_AGENT_MODE_OPTIONS.map((mode) => mode.id),
  "edit",
]);

// OpenRouter includes `:free` as part of the model ID; UI/configOptions display state must not split thought level by colon.
export function normalizeAvailablePixCodeMode(mode: PixCodeSessionMode): string {
  return PIXCODE_AGENT_MODE_ID_SET.has(mode) ? mode : "build";
}

export function getPixCodeAgentModeSelectOptions(): NonNullable<PixCodeConfigOption["options"]> {
  return PIXCODE_AGENT_MODE_OPTIONS.map((mode) => ({
    value: mode.id,
    name: mode.name,
    description: mode.description,
  }));
}

export function getPixCodeAgentAvailableModes(): PixCodeTaskModeInfo[] {
  return PIXCODE_AGENT_MODE_OPTIONS.map((mode) => ({ ...mode }));
}

export function pixcodeSessionSettingsToPixCodeConfigOptions(
  settings: PixCodeSessionSettingsState,
): PixCodeConfigOption[] {
  const configOptions: PixCodeConfigOption[] = [
    {
      id: MODEL_CONFIG_ID,
      name: "Model",
      category: MODEL_CONFIG_CATEGORY,
      type: "select",
      currentValue: formatModelPickerValue(settings.model.current),
      options: settings.model.available.map((model) => {
        const modelThoughtLevels = model.reasoning?.levels.map((level) => level.value);
        const modelDefaultThoughtLevel =
          model.reasoning?.defaultLevel &&
          modelThoughtLevels?.includes(model.reasoning.defaultLevel)
            ? model.reasoning.defaultLevel
            : undefined;
        return {
          value: formatModelPickerValue(model.ref),
          name: model.label,
          description: model.description,
          modelProviderId: model.ref.providerId,
          modelProviderName: model.providerLabel ?? model.ref.providerId,
          ...(modelThoughtLevels ? { modelThoughtLevels } : {}),
          ...(modelDefaultThoughtLevel ? { modelDefaultThoughtLevel } : {}),
        };
      }),
    },
    {
      id: MODE_CONFIG_ID,
      name: "Mode",
      category: MODE_CONFIG_CATEGORY,
      type: "select",
      currentValue: normalizeAvailablePixCodeMode(settings.mode.current),
      options: getPixCodeAgentModeSelectOptions(),
    },
  ];
  if (settings.thoughtLevel.enabled) {
    const thoughtLevelValues = new Set(settings.thoughtLevel.available.map((level) => level.value));
    const defaultThoughtLevel =
      settings.thoughtLevel.defaultLevel &&
      thoughtLevelValues.has(settings.thoughtLevel.defaultLevel)
        ? settings.thoughtLevel.defaultLevel
        : undefined;
    configOptions.push({
      id: THOUGHT_LEVEL_CONFIG_ID,
      name: "Thought Level",
      category: THOUGHT_LEVEL_CONFIG_CATEGORY,
      type: "select",
      currentValue:
        settings.thoughtLevel.current ??
        defaultThoughtLevel ??
        settings.thoughtLevel.available[0]?.value ??
        "",
      options: settings.thoughtLevel.available.map((level) => ({
        value: level.value,
        name: level.label,
        description: level.description,
      })),
    });
  }
  return configOptions;
}
