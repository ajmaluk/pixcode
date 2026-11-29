/**
 * Shortcut key display label——binding string → platform display formatting.
 * Unpacked from bindings.ts (presentation layer is independent of matching/recording/conflicts, and bindings.ts has max-lines gated).
 */
import { parseShortcutBinding } from "@pixcode/shared";

import {
  isAppleKeyboardPlatform,
  type KeyboardShortcutPlatformInfo,
} from "../lib/keyboardShortcuts.js";

/**
 * Binding string → key-by-key token (for setting page keycap rendering): macOS ["⇧","⌘","P"],
 * Windows/Linux ["Ctrl","Shift","P"]. Label display and keycap rendering share the same token sequence.
 * There is only one order agreement; each token renders the Kbd keycap independently so that the size does not drift with the content.
 */
export function formatShortcutBindingLabelParts(
  binding: string,
  platformInfo?: KeyboardShortcutPlatformInfo,
): string[] {
  const parsed = parseShortcutBinding(binding);
  if (parsed === null) {
    return [binding];
  }

  const displayKey =
    parsed.key === "=" ? "+" : parsed.key.length === 1 ? parsed.key.toUpperCase() : parsed.key;
  const isApple = isAppleKeyboardPlatform(platformInfo);

  if (isApple) {
    // Apple's customary modifier key sequence: ⌃ ⌥ ⇧ ⌘
    const parts: string[] = [];
    if (parsed.altGr) {
      parts.push("⌃", "⌥");
    } else {
      if (parsed.ctrl) {
        parts.push("⌃");
      }
      if (parsed.alt) {
        parts.push("⌥");
      }
    }
    if (parsed.shift) {
      parts.push("⇧");
    }
    if (parsed.cmdOrCtrl) {
      parts.push("⌘");
    }
    parts.push(displayKey);
    return parts;
  }

  const parts: string[] = [];
  if (parsed.cmdOrCtrl || parsed.ctrl) {
    parts.push("Ctrl");
  }
  if (parsed.altGr) {
    parts.push("Alt");
  } else if (parsed.alt) {
    parts.push("Alt");
  }
  if (parsed.shift) {
    parts.push("Shift");
  }
  parts.push(displayKey);
  return parts;
}

/**
 * Binding string → platform display label. macOS uses symbol style (⌘ K, ⌃ ⌥ ⇧ ⌘ P), Windows/Linux uses
 * Ctrl+Shift+P style; "=" is displayed as "+" (zoom semantics), and named keys are left as is.
 */
export function formatShortcutBindingLabel(
  binding: string,
  platformInfo?: KeyboardShortcutPlatformInfo,
): string {
  return formatShortcutBindingLabelParts(binding, platformInfo).join(
    isAppleKeyboardPlatform(platformInfo) ? " " : "+",
  );
}
