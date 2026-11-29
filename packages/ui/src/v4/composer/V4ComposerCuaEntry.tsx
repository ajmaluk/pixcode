/**
 * CUA input box resident entry button.
 *
 * Pure display: All status determinations are in useCuaComposerEntry / cuaComposerEntryState, which is only responsible for
 * "Don't render if it's not visible" and map the view to DOM. Visually, it is deliberately given the same weight as other toolbar controls to avoid misleading users into thinking that they can be used once installed in unavailable scenarios.
 */
import { memo } from "react";
import { MonitorCogIcon } from "lucide-react";
import { TID_V4_COMPOSER_CUA_ENTRY } from "@pixcode/shared/test-ids";
import { Button } from "@/components/ui/button.js";
import { ControlHintTooltip } from "@/ControlHintTooltip.js";
import { useOptionalPlatform } from "@/hooks/usePlatform.js";
import { useOptionalServices } from "@/hooks/useServices.js";
import { usePixCodeIntl } from "@/i18n/IntlProvider.js";
import {
  supportsLocalMacCuaPermissionOnboarding,
  supportsLocalWindowsCuaEntry,
} from "@/lib/cuaPlatform.js";
import {
  useCuaComposerEntry,
  type UseCuaComposerEntryParams,
} from "@/hooks/useCuaComposerEntry.js";

export type V4ComposerCuaEntryProps = UseCuaComposerEntryParams;

/**
 * Platform gate front-end layer: When the platform does not support it (or the host does not provide a platform / services context at all), even the inner layer will not be mounted.
 *
 * There are two reasons for demolishing two floors:
 * 1. Semantics - "If it is not visible, there should be no background overhead." If the platform gate is not out of date, settings subscription will not be created and plug-in store will not be read.
 *    Without permission polling, it is more thorough than returning null after the inner layer is judged.
 * 2. Robustness - composer will work on hosts without PlatformProvider / ServiceProvider (including existing component-level
 *    Rendering in test). UsePlatform / useServices used in the inner layer will throw an exception when the provider is missing, and the entire
 *    composer crashes. The optional variant is used here to determine. If it is missing, it will be silently downgraded to not rendering.
 */
function V4ComposerCuaEntryImpl(props: V4ComposerCuaEntryProps) {
  const platform = useOptionalPlatform();
  const services = useOptionalServices();
  const platformSupported =
    platform !== null &&
    services !== null &&
    (supportsLocalMacCuaPermissionOnboarding(platform) || supportsLocalWindowsCuaEntry(platform));
  if (!platformSupported) return null;
  return <V4ComposerCuaEntryMounted {...props} />;
}

function V4ComposerCuaEntryMounted(props: V4ComposerCuaEntryProps) {
  const { intl } = usePixCodeIntl();
  const { view, onActivate } = useCuaComposerEntry(props);
  const label = intl.formatMessage({ id: "chat.toolbar.computerUse.label" });

  // The remaining three layers of visibility gates (settings page hidden/mac service missing/computer control not enabled) → do not render DOM.
  if (!view.visible) return null;
  const tooltip = intl.formatMessage({ id: view.tooltipMessageId });

  return (
    <ControlHintTooltip title={tooltip}>
      <Button
        type="button"
        variant="ghost"
        size="default"
        data-testid={TID_V4_COMPOSER_CUA_ENTRY}
        data-composer-collapse-priority="0"
        // e2e / Troubleshooting anchor: external UI status and disabling reasons to avoid testing to infer color class names.
        data-cua-state={view.uiState}
        data-cua-interaction-disabled={view.interactionDisabled ? "true" : "false"}
        aria-label={label}
        // aria-disabled only reflects "session-busy", which is the only situation where there is no click action.
        // The remaining states (ready/error/enabled) are status indicators rather than disabled buttons. Marking disabled together will cause the screen to
        // The reader reads normally ready entries as unavailable. To disable the state, use aria-disabled + click short circuit instead of native disabled.
        // Because native disabled does not trigger hover on most browsers, users will not see the "session in progress" explanation.
        aria-disabled={view.interactionDisabled || undefined}
        onClick={view.clickAction === "open-settings" ? onActivate : undefined}
        className={
          "group/cua h-7 w-fit justify-center gap-1 rounded-lg px-1.5 py-1.5 text-ui-base data-[composer-compact=true]:size-7 data-[composer-compact=true]:gap-0 data-[composer-compact=true]:p-0 " +
          (view.interactionDisabled ? "opacity-50" : "")
        }
      >
        <MonitorCogIcon className="size-4 shrink-0" aria-hidden />
        <span
          className="inline-flex whitespace-nowrap group-data-[composer-compact=true]/cua:hidden"
          data-cua-label
        >
          {label}
        </span>
        {/* M7: The status color point has been removed according to product decisions - the entrance does not carry status display, the status reading is on the settings page
            (Open to start the Helper on demand and read the true value). */}
      </Button>
    </ControlHintTooltip>
  );
}

export const V4ComposerCuaEntry = memo(V4ComposerCuaEntryImpl);
