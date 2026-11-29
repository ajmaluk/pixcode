import { useEffect, useRef } from "react";
import { SHORTCUT_COMMANDS, type ShortcutCommandId } from "@pixcode/shared";
import {
  isEditableShortcutEventTarget,
  isShiftOnlyPrintableBinding,
  isShortcutRecordingActive,
  matchesShortcutBinding,
} from "@/shortcuts/bindings.js";
import { useEffectiveShortcutBindings } from "@/shortcuts/useShortcutBindings.js";

/** Processor table for window channel shortcut keys: command ID → callback; null/missing indicates that the command is currently unavailable. */
export type AppKeyboardHandlers = Partial<Record<ShortcutCommandId, (() => void) | null>>;

/**
 * Global keyboard distribution thin shell: window keydown capture → kernel universal match → command handler.
 *
 * - All key knowledge is in the shortcuts kernel (validation table + matcher). This hook does not recognize any specific keys;
 * - Do not preventDefault when the handler is null/missing (the browser's default behavior is allowed when the function is unavailable, such as historical navigation);
 * - Interaction description: capture stage interception to ensure that the focus will not be taken away by the default behavior of the browser or desktop shell when it falls on a normal page area;
 * - Monitoring is only hung up once, and the handlers/effective table is transparently transmitted through ref - after the setting page changes the key, the next key press will be distributed according to the new key position.
 */
export function useAppKeyboard(handlers: AppKeyboardHandlers) {
  const effective = useEffectiveShortcutBindings();
  const stateRef = useRef({ handlers, effective });
  stateRef.current = { handlers, effective };

  useEffect(() => {
    function handleWindowKeydown(event: KeyboardEvent) {
      if (event.repeat || event.isComposing) {
        return;
      }
      // Recording state short-circuit: the recording monitor is registered later than this monitor (register first, execute first in the same stage), if there is no short-circuit
      // Recording the pressed combination will trigger the original command first, and changing the key will never succeed (see the setShortcutRecordingActive comment).
      if (isShortcutRecordingActive()) {
        return;
      }

      const { handlers: currentHandlers, effective: currentEffective } = stateRef.current;
      // A pure Shift+printable keybinding (such as Shift+f) is the same physical event as "typing a capital letter".
      // This type of binding is skipped when the focus is on an editable element (chat input box/search box/terminal), otherwise the user cannot type the corresponding capital letters.
      const editableTarget = isEditableShortcutEventTarget(event.target);
      for (const entry of SHORTCUT_COMMANDS) {
        if (entry.channel !== "window") {
          continue;
        }
        // Composer scope commands are consumed by the Lexical plug-in of the input box and are distributed globally with zero awareness.
        if (entry.scope === "composer") {
          continue;
        }
        const handler = currentHandlers[entry.id];
        if (!handler) {
          continue;
        }
        const bindings = currentEffective[entry.id];
        if (!bindings || bindings.length === 0) {
          continue;
        }
        for (const binding of bindings) {
          if (editableTarget && isShiftOnlyPrintableBinding(binding)) {
            continue;
          }
          if (matchesShortcutBinding(event, binding)) {
            event.preventDefault();
            handler();
            return;
          }
        }
      }
    }

    window.addEventListener("keydown", handleWindowKeydown, true);
    return () => {
      window.removeEventListener("keydown", handleWindowKeydown, true);
    };
  }, []);
}
