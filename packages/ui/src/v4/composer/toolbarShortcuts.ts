/**
 * V4 composer toolbar keyboard hotkeys (composer parity).
 *
 * It is determined to be pure logic (no store/protocol dependency, only config directory options and callbacks are consumed).
 * The callback at the binding only modifies the Composer:
 * - Ctrl+M → Open the model menu (increment openRequestKey, consume ModelConfigSelect)
 * - Ctrl+Shift+M → Cycle through the next Submission mode
 * - Ctrl+T → Cycle through the depth of thinking for the next Submission
 *
 * The three hotkeys have been converted into command list commands (openModelMenu / cycleSessionMode /
 * cycleThoughtLevel, window channel global scope), key matching read effect table, can be changed in the settings page;
 * The default key bindings maintain their existing behavior with zero changes.
 */
import { useEffect, useRef } from "react";
import type { ShortcutCommandId, PixCodeConfigOption } from "@pixcode/shared";
import {
  isShortcutRecordingActive,
  matchesShortcutBinding,
  type EffectiveShortcutBindings,
} from "@/shortcuts/bindings.js";
import { useEffectiveShortcutBindings } from "@/shortcuts/useShortcutBindings.js";
import { logger } from "@/logger.js";
import { useConfirmDialogStore } from "@/store/confirmDialogStore.js";

type ChatToolbarShortcutKey = "m" | "ctrlShiftM" | "t" | null;

/** The old chatInputControlShortcuts.getChatToolbarShortcutKey is restored unchanged. */
export function getChatToolbarShortcutKey(
  category: PixCodeConfigOption["category"],
): ChatToolbarShortcutKey {
  switch (category) {
    case "model":
      return "m";
    case "mode":
      return "ctrlShiftM";
    case "thought_level":
      return "t";
    default:
      return null;
  }
}

/** Calculate the next loop value of the select option (used for pattern loops). */
export function getNextConfigSelectValue(
  option: Pick<PixCodeConfigOption, "type" | "currentValue" | "options">,
): string | null {
  if (option.type !== "select" || !option.options?.length) {
    return null;
  }

  const currentValue = String(option.currentValue);
  const currentIndex = option.options.findIndex((candidate) => candidate.value === currentValue);
  const nextIndex = currentIndex === -1 ? 0 : (currentIndex + 1) % option.options.length;

  return option.options[nextIndex]?.value ?? null;
}

interface ToolbarShortcutKeyboardEvent {
  key: string;
  code?: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  defaultPrevented: boolean;
  repeat: boolean;
  isComposing: boolean;
}

interface ToolbarShortcutState {
  hasAnyOption: boolean;
  toolbarDisabled: boolean;
  modelMenuDisabled: boolean;
  modelOption?: PixCodeConfigOption;
  modeOption?: PixCodeConfigOption;
  thoughtOption?: PixCodeConfigOption;
}

type ToolbarShortcutAction = "openModelMenu" | "cycleSessionMode" | "cycleThoughtLevel";

/**
 * Parse toolbar actions according to the effective table (toolbar hotkeys are converted into configurable commands).
 * Key matching uses the kernel (command table + matcher, modified exact matching, and the old matchesCtrlShortcut series
 * Consistent semantics for "Ctrl+m" / "Ctrl+Shift+m" / "Ctrl+t"); the original option belongs to disabled
 * Gating remains unchanged. Events and effect tables are passed in by the caller, and pure functions can be tested independently.
 */
export function resolveToolbarShortcutAction(
  event: ToolbarShortcutKeyboardEvent,
  effective: EffectiveShortcutBindings,
  {
    hasAnyOption,
    toolbarDisabled,
    modelMenuDisabled,
    modelOption,
    modeOption,
    thoughtOption,
  }: ToolbarShortcutState,
): ToolbarShortcutAction | null {
  if (
    !hasAnyOption ||
    toolbarDisabled ||
    event.defaultPrevented ||
    event.repeat ||
    event.isComposing
  ) {
    return null;
  }

  const candidates: ReadonlyArray<{
    action: ToolbarShortcutAction;
    commandId: ShortcutCommandId;
    expectedKey: ChatToolbarShortcutKey;
    option?: PixCodeConfigOption;
    disabled?: boolean;
  }> = [
    {
      action: "openModelMenu",
      commandId: "openModelMenu",
      expectedKey: "m",
      option: modelOption,
      disabled: modelMenuDisabled,
    },
    {
      action: "cycleSessionMode",
      commandId: "cycleSessionMode",
      expectedKey: "ctrlShiftM",
      option: modeOption,
    },
    {
      action: "cycleThoughtLevel",
      commandId: "cycleThoughtLevel",
      expectedKey: "t",
      option: thoughtOption,
    },
  ];

  for (const candidate of candidates) {
    if (candidate.disabled) {
      continue;
    }
    if (
      !candidate.option ||
      getChatToolbarShortcutKey(candidate.option.category) !== candidate.expectedKey
    ) {
      continue;
    }
    for (const binding of effective[candidate.commandId] ?? []) {
      if (matchesShortcutBinding(event, binding)) {
        return candidate.action;
      }
    }
  }

  return null;
}

export function useToolbarShortcutBindings(params: {
  hasAnyOption: boolean;
  toolbarDisabled: boolean;
  modelMenuDisabled: boolean;
  modelOption?: PixCodeConfigOption;
  modeOption?: PixCodeConfigOption;
  thoughtOption?: PixCodeConfigOption;
  onOpenModelMenu: () => void;
  /** Ctrl+Shift+M: Refer to thought level, quickly switch session mode in the order of options without opening the menu. */
  onCycleSessionMode: () => void;
  /** Ctrl+T: retain thought level fast switching, not affected by the default select menu interaction. */
  onCycleThoughtLevel: () => void;
}) {
  const {
    hasAnyOption,
    toolbarDisabled,
    modelMenuDisabled,
    modelOption,
    modeOption,
    thoughtOption,
    onOpenModelMenu,
    onCycleSessionMode,
    onCycleThoughtLevel,
  } = params;
  // The toolbar hotkeys have been converted to command table commands, and the key position matching reads the effective table - it will take effect immediately after the setting page is changed.
  const effectiveBindings = useEffectiveShortcutBindings();
  const effectiveRef = useRef(effectiveBindings);
  effectiveRef.current = effectiveBindings;

  useEffect(() => {
    if (!hasAnyOption) {
      return;
    }

    function handleWindowKeydown(event: KeyboardEvent) {
      // The recording keyboard is exclusive to the recorder. This monitor is registered before the recording monitor (same as the capture stage).
      // If there is no short circuit, the key preview during recording will actually trigger the toolbar action.
      if (
        isShortcutRecordingActive() ||
        useConfirmDialogStore.getState().pendingRequest?.presentation === "yolo-confirmation"
      ) {
        return;
      }
      // Cmd/Ctrl+P on Windows/Linux is used by useAppKeyboard for Search
      // File", which conflicts with similar keys in the old version of the toolbar ⌃P. Mode switching changed to Ctrl+Shift+M, still respected
      // defaultPrevented, to avoid repeated processing with other capture phase shortcut keys.
      const state = {
        hasAnyOption,
        toolbarDisabled,
        modelMenuDisabled,
        modelOption,
        modeOption,
        thoughtOption,
      };
      const action = resolveToolbarShortcutAction(event, effectiveRef.current, state);
      if (!action) {
        // The diagnostic log is decoupled from the validation table - it is only logged when the pressed key is actually bound to openModelMenu
        // "Model menu is not opened" (pressing the old key after rebinding should not be accidentally hit, and there will no longer be no log if the new key fails after rebinding).
        const openModelMenuBound = (effectiveRef.current.openModelMenu ?? []).some((binding) =>
          matchesShortcutBinding(event, binding),
        );
        if (openModelMenuBound) {
          logger.debug("[V4ComposerToolbar] Model menu hotkey does not open the model menu", {
            hasModelOption: Boolean(modelOption),
            shortcutKey: getChatToolbarShortcutKey(modelOption?.category),
            modelMenuDisabled,
          });
        }
        return;
      }

      event.preventDefault();
      if (action === "openModelMenu") {
        logger.debug("[V4ComposerToolbar] Ctrl+M Open model menu");
        onOpenModelMenu();
        return;
      }

      if (action === "cycleSessionMode") {
        onCycleSessionMode();
        return;
      }

      if (action === "cycleThoughtLevel") {
        onCycleThoughtLevel();
      }
    }

    window.addEventListener("keydown", handleWindowKeydown, true);
    return () => {
      window.removeEventListener("keydown", handleWindowKeydown, true);
    };
  }, [
    hasAnyOption,
    toolbarDisabled,
    modelMenuDisabled,
    modeOption,
    modelOption,
    onOpenModelMenu,
    onCycleSessionMode,
    onCycleThoughtLevel,
    thoughtOption,
  ]);
}
