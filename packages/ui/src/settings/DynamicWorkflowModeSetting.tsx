import { useEffect, useState, type ComponentType, type SVGProps } from "react";
import {
  DYNAMIC_WORKFLOW_MODES,
  normalizeDynamicWorkflowMode,
  readDynamicWorkflowOfferedMode,
  TID_SETTINGS_DYNAMIC_WORKFLOW_MODE_ITEM,
  TID_SETTINGS_DYNAMIC_WORKFLOW_MODE_TRIGGER,
  type AppSettings,
  type DynamicWorkflowMode,
} from "@pixcode/shared";
import { testId } from "@pixcode/shared/test-ids";
import {
  DynamicWorkflowAlwaysOnIcon,
  DynamicWorkflowOffIcon,
  DynamicWorkflowOnCommandIcon,
} from "@/components/icons/dynamicWorkflowModeIcons.js";
import {
  Select,
  SelectContent,
  SelectRichItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.js";
import { toast } from "@/components/ui/toast.js";
import { useDynamicWorkflowAvailability } from "@/hooks/useDynamicWorkflowAvailability.js";
import { useSettings } from "@/hooks/useSettingService.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";
import { SettingsRow } from "@/settings/SettingsPageParts.js";
import type { DynamicWorkflowAvailabilitySnapshot } from "@/store/dynamicWorkflowAvailabilityStore.js";

const MODE_ICONS: Record<DynamicWorkflowMode, ComponentType<SVGProps<SVGSVGElement>>> = {
  disabled: DynamicWorkflowOffIcon,
  onDemand: DynamicWorkflowOnCommandIcon,
  alwaysOn: DynamicWorkflowAlwaysOnIcon,
};

/**
 * Set what the row should display (docs/dynamic-workflow/launch.md "The user's choice"). Always appears after the snapshot is ready:
 * The server only determines the default value. When disabled is provided, the "default" falls on "off", and the user can still open it.
 * Returns null only if the snapshot is loading, failed to read, or comes from an old host that does not recognize the user's selection (no offeredMode).
 * The value and "default" are both calculated by the Host, and the renderer does not set the user's choice.
 */
export function resolveDynamicWorkflowModeSettingView(
  snapshot: DynamicWorkflowAvailabilitySnapshot,
): { value: DynamicWorkflowMode; offeredMode: DynamicWorkflowMode } | null {
  const config = snapshot.config;
  if (snapshot.status !== "ready" || !config) return null;
  const offeredMode = readDynamicWorkflowOfferedMode(config);
  return offeredMode ? { value: config.mode, offeredMode } : null;
}

/** Selecting back the mode provided by the server is equivalent to deleting the selection (empty string sentinel, service layer normalized to delete), and the installation continues to follow the server rollover. */
export function buildDynamicWorkflowModePatch(
  next: DynamicWorkflowMode,
  offeredMode: DynamicWorkflowMode,
): Pick<AppSettings, "dynamicWorkflowMode"> {
  return {
    dynamicWorkflowMode: (next === offeredMode ? "" : next) as AppSettings["dynamicWorkflowMode"],
  };
}

export function DynamicWorkflowModeSetting() {
  const { intl } = usePixCodeIntl();
  const { update } = useSettings();
  const view = resolveDynamicWorkflowModeSettingView(useDynamicWorkflowAvailability());
  // Select disk placement → Root to notify the Host of the retransmission strategy → snapshot reread, which takes hundreds of milliseconds for the entire chain; during this period, the trigger first displays the value just selected by the user.
  // When the row is visible, the function has been provided. At this time, the effective mode must be equal to the user's selection, so the optimistic value is consistent with the final value.
  const [pending, setPending] = useState<DynamicWorkflowMode | null>(null);
  const settledValue = view?.value;
  useEffect(() => {
    if (pending !== null && settledValue === pending) setPending(null);
  }, [pending, settledValue]);

  if (!view) return null;
  const value = pending ?? view.value;
  const label = intl.formatMessage({ id: "settings.dynamicWorkflow" });

  const handleValueChange = async (rawValue: string) => {
    const next = normalizeDynamicWorkflowMode(rawValue);
    if (!next || next === value) return;
    setPending(next);
    try {
      await update(buildDynamicWorkflowModePatch(next, view.offeredMode));
    } catch (error) {
      setPending(null);
      logger.warn("[settings] Failed to save dynamic workflow pattern", { error: String(error) });
      toast(intl.formatMessage({ id: "settings.dynamicWorkflow.saveError" }));
    }
  };

  // Do not include outer elements: SettingsRow relies on first:border-t-0 to draw the dividing line between rows. Wrapping it one layer will make it become the first row and lose the top border.
  return (
    <SettingsRow
      searchId="settings.dynamicWorkflow"
      label={label}
      description={intl.formatMessage({ id: "settings.dynamicWorkflowDescription" })}
      // Bugfix: The default control column is only 192px, flex will press the 260px trigger to 192px, and the list following the width of the trigger will also be too narrow;
      // The wide layout gives the 280px control column (the mobile phone width is switched to below the label), and the triggers and lists are displayed according to the 260px of the design draft.
      controlLayout="wide"
      control={
        <Select value={value} onValueChange={(next) => void handleValueChange(next)}>
          <SelectTrigger
            size="lg"
            className="w-[260px] min-w-0 justify-between"
            aria-label={label}
            data-testid={TID_SETTINGS_DYNAMIC_WORKFLOW_MODE_TRIGGER}
          >
            <SelectValue />
          </SelectTrigger>
          {/* The two rows of options are expanded below the trigger using popper, and item-aligned will cover the label and description of this row.
              Bugfix: popper only gives min-width, the list width will be stretched by the longest line of description; fixed to the trigger width (260px),
              Instructions are folded within the list to be consistent with the design draft. */}
          <SelectContent
            position="popper"
            align="end"
            sideOffset={4}
            className="w-(--radix-select-trigger-width)"
          >
            {DYNAMIC_WORKFLOW_MODES.map((mode) => {
              const Icon = MODE_ICONS[mode];
              return (
                <SelectRichItem
                  key={mode}
                  value={mode}
                  data-testid={testId(TID_SETTINGS_DYNAMIC_WORKFLOW_MODE_ITEM, mode)}
                  icon={<Icon className="size-4.5" />}
                  title={intl.formatMessage({ id: `settings.dynamicWorkflow.option.${mode}` })}
                  titleAdornment={
                    mode === view.offeredMode ? (
                      <span className="inline-flex h-4 shrink-0 items-center rounded-sm bg-tag px-1 text-ui-xs font-medium text-foreground-subtle">
                        {intl.formatMessage({ id: "settings.dynamicWorkflow.defaultTag" })}
                      </span>
                    ) : null
                  }
                  description={intl.formatMessage({
                    id: `settings.dynamicWorkflow.option.${mode}.description`,
                  })}
                />
              );
            })}
          </SelectContent>
        </Select>
      }
    />
  );
}
