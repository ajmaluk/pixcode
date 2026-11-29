/**
 * Composer scope shortcut key resolution - independent module, the only consumer is
 * Keyboard behavior plug-in for LexicalChatInput; useAppKeyboard / Menu / Web fallback listening pair
 * Zero awareness of composer commands. It only relies on the kernel matcher and does not rely on DOM/React. It can be tested independently.
 */
import type { ShortcutBindingEvent } from "./bindings.js";
import { matchesShortcutBinding } from "./bindings.js";

/** Slices of composer scope commands in the effective table (only care about these two items to avoid type dependencies in the entire table). */
export interface ComposerEffectiveBindings {
  readonly composerSend: readonly string[];
  readonly composerInsertNewline: readonly string[];
}

/** The final action of the Enter family event in composer. */
export type ComposerKeyAction = "send" | "newline";

/**
 * Analyze composer actions according to the effective table (change binding layer, unify opening strategy).
 *
 * Match all effective bindings of `composerInsertNewline` / `composerSend` (newline is judged first:
 * Mis-sending of editing operations is more costly) - **Not limited to the Enter family**: Users can bind sending to any key such as F9,
 * Consistent with the open strategy of other commands; if hit, the action is returned, and if all misses, null is returned (the caller goes to the existing main chain).
 *
 * Runtime access control for send actions (submitDisabled / mobile viewport enterSubmits / empty input /
 * Reverse delivery (reverse delivery) is executed by the caller. This function only answers the "key table has the final say" part.
 */
export function resolveComposerKeyAction(
  event: Pick<ShortcutBindingEvent, "key" | "code" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey">,
  effective: ComposerEffectiveBindings,
  platformInfo?: { platform?: string; userAgent?: string },
): ComposerKeyAction | null {
  for (const binding of effective.composerInsertNewline ?? []) {
    if (matchesShortcutBinding(event, binding, platformInfo)) {
      return "newline";
    }
  }
  for (const binding of effective.composerSend ?? []) {
    if (matchesShortcutBinding(event, binding, platformInfo)) {
      return "send";
    }
  }
  return null;
}

/**
 * Whether bare Enter should fall back to newline (main chain pre-check):
 * When the user has changed the binding of `composerSend` (the effective binding no longer contains bare Enter and contains an explicit empty array = not set),
 * Naked Enter no longer means send, allowing Lexical to wrap - the expected behavior after the "Ctrl+Enter party" was changed.
 */
export function shouldBareEnterFallThroughToNewline(effective: ComposerEffectiveBindings): boolean {
  return !effective.composerSend.includes("Enter");
}
