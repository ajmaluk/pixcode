/**
 * Voice input shortcut key toggleVoiceInput (docs/chat/composer-voice-input.md "Shortcut Key").
 *
 * - Clicking once is equivalent to clicking the microphone button: first move the focus to the input box, and then call the hook's toggle; the state is still driven only by the toggle.
 * - Key position reading effective table (default is CmdOrCtrl+Shift+D, can be changed; when the user explicitly binds it to another command, the effective table is empty and does not respond).
 * - A window may have multiple Composers hanging on it: whether to return to the original Composer processing is determined by the caller's ownsEvent
 *   (SessionPane is routed according to the conversation area where the event target is located), this hook does not know pane.
 * - "Recognizing" is consistent with the button and does not respond at all: no key presses are intercepted, and the focus is not moved.
 * - Pure Shift+printable character bindings do not match within editable targets, consistent with useAppKeyboard's exemption rules.
 * - There is only one lifecycle log for each keystroke, which does not grow with the message flow.
 */
import { useEffect, useRef, type MutableRefObject } from "react";
import type { LexicalChatInputHandle } from "@/LexicalChatInput.js";
import { logger } from "@/logger.js";
import {
  isEditableShortcutEventTarget,
  isShiftOnlyPrintableBinding,
  isShortcutEventNoise,
  isShortcutRecordingActive,
  matchesShortcutBinding,
} from "@/shortcuts/bindings.js";
import { formatShortcutBindingLabel } from "@/shortcuts/label.js";
import { useEffectiveShortcutBindings } from "@/shortcuts/useShortcutBindings.js";
import type { VoiceInputState } from "@/voice-input/contract.js";

export function useVoiceInputShortcut(options: {
  /** Valid only when the microphone button is displayed */
  enabled: boolean;
  /** Whether this keystroke is returned to Composer for processing; the default means that Composer does not receive shortcut keys */
  ownsEvent: ((event: KeyboardEvent) => boolean) | undefined;
  inputApiRef: MutableRefObject<LexicalChatInputHandle | null>;
  state: VoiceInputState;
  toggle: () => void;
}): string {
  const { enabled, ownsEvent, inputApiRef, state, toggle } = options;
  const effective = useEffectiveShortcutBindings();
  const bindings = effective.toggleVoiceInput;
  const latestRef = useRef({ bindings, ownsEvent, state, toggle });
  latestRef.current = { bindings, ownsEvent, state, toggle };
  const active = enabled && ownsEvent !== undefined && bindings.length > 0;

  useEffect(() => {
    if (!active) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      // When recording shortcut keys, the keyboard is exclusively owned by the recorder; the combination of long press and input method will not trigger.
      if (event.defaultPrevented || isShortcutEventNoise(event) || isShortcutRecordingActive()) {
        return;
      }
      const current = latestRef.current;
      // Reason for fix: Users can change voice input to pure Shift+characters (such as Shift+D), which is the same physical event as "enter uppercase letters".
      // This monitor once missed the editable target exemption of useAppKeyboard. If you type a capital D in the input box, it will be swallowed and the microphone will be activated.
      // The same rule is reused here: this type of binding is skipped within editable targets, and non-editable areas are matched as usual.
      const editableTarget = isEditableShortcutEventTarget(event.target);
      const matched = current.bindings.some(
        (binding) =>
          !(editableTarget && isShiftOnlyPrintableBinding(binding)) &&
          matchesShortcutBinding(event, binding),
      );
      if (!matched) return;
      if (!current.ownsEvent?.(event)) return;
      // Reason for repair: The "Recognizing" toggle itself is a no-op, but preventDefault and focus were first used here.
      // Will take the focus back to Composer from other input boxes. The button does not perform callbacks in this state, and the shortcut keys also do not respond at all.
      if (current.state === "finishing") return;
      event.preventDefault();
      logger.lifecycle.info("[voice-input] shortcut");
      // Focus first and then toggle: Lexical's focus synchronously restores the last selection (falls to the end when there is no selection),
      // What beginVoiceText reads is the cursor position seen by the user. Focus only changes the selected area and does not count user input.
      inputApiRef.current?.focus();
      current.toggle();
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [active, inputApiRef]);

  // tooltip displays the first binding currently in effect; when it is not assigned, it is an empty string and the key position is not displayed.
  return enabled && bindings[0] ? formatShortcutBindingLabel(bindings[0]) : "";
}
