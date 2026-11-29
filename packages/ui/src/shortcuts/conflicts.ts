/**
 * Shortcut key conflict strategy - reserved key blacklist, physical equivalent normalization, occupancy detection and secondary confirmation to grab binding.
 *
 * Unpacked from bindings.ts (kernel vs conflict policy layering, and bindings.ts has max-lines gate):
 * The key matching/recording/validation table is still in bindings.ts. This module only answers "Can this binding be dropped?"
 */
import { SHORTCUT_COMMANDS, type ShortcutCommandId } from "@pixcode/shared";

import {
  isAppleKeyboardPlatform,
  type KeyboardShortcutPlatformInfo,
} from "../lib/keyboardShortcuts.js";
import { canonicalShortcutBindingKey, resolveEffectiveShortcutBindings } from "./bindings.js";

/**
 * Reserved key blacklist: browser/edit native behavior, refresh and development tools, function key segments,
 * Component fixed interaction single button. Comparison occurs after canonicalization (canonical keys, see checkShortcutBindingConflict);
 * The command table default binding must not intersect with it (single test assertion, global scope only).
 * Note: Enter in Escape/Enter/Tab/Space/Backspace has entered the key name whitelist (required for composer scope).
 * Explicitly listed in the blacklist blocking the global scope; Escape/Tab/Space/Backspace are still not in the key name whitelist.
 */
export const RESERVED_BINDINGS: ReadonlySet<string> = new Set([
  // Edit class native behavior (primary modifier key combination)
  ...["c", "v", "x", "z", "a", "y", "s", "p", "l"].map((key) => `CmdOrCtrl+${key}`),
  "CmdOrCtrl+Shift+z",
  // Refresh and development tools
  "CmdOrCtrl+r",
  "CmdOrCtrl+Shift+r",
  "CmdOrCtrl+Shift+i",
  "CmdOrCtrl+Shift+j",
  "CmdOrCtrl+Shift+c",
  // The entire section of function keys (any modified combination of F1-F12)
  ...Array.from({ length: 12 }, (_, index) => `F${index + 1}`),
  ...Array.from({ length: 12 }, (_, index) => `CmdOrCtrl+F${index + 1}`),
  ...Array.from({ length: 12 }, (_, index) => `CmdOrCtrl+Shift+F${index + 1}`),
  // Arrow key single key (component fixed interaction)
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  // Enter: After the key name whitelist is released, the global scope must be explicitly blocked
  // (Globalizing the dialog box confirmation key will destroy all confirmation interactions); composer scope is not restricted by this.
  "Enter",
]);

/**
 * Fixed accelerator ⌘M for macOS system menu role:"minimize" (new scenario B):
 * The system menu takes the key before the renderer. Binding it is a dead binding and cannot be occupied/robbed by any scope command.
 * Only effective on mac - CmdOrCtrl+m on win/linux is physically equivalent to Ctrl+M (openModelMenu default key),
 * Use occupancy detection instead of retain interception. After the three-key toolbar is turned into a regular one, this bar is the only line of defense for Mac using CmdOrCtrl+m.
 */
const MACOS_MENU_RESERVED_BINDINGS: ReadonlySet<string> = new Set(["CmdOrCtrl+m"]);

/**
 * Whether the two binding strings are the same physical combination (canonical keys are equal): the normalized aperture of conflict detection is used for search multiplexing,
 * Use "Search by key combination" on the settings page to make the CmdOrCtrl+m recorded on win the same as the explicit Ctrl+m hit.
 * Any string that fails to parse is not equal (consistent with the null short-circuit semantics of conflict detection).
 */
export function isSamePhysicalBinding(
  a: string,
  b: string,
  options?: { platformInfo?: KeyboardShortcutPlatformInfo },
): boolean {
  const isApple = isAppleKeyboardPlatform(options?.platformInfo);
  const keyA = canonicalShortcutBindingKey(a, isApple);
  const keyB = canonicalShortcutBindingKey(b, isApple);
  return keyA !== null && keyA === keyB;
}

/** Canonical comparison keys that retain key blacklisting (lazily built for the platform; equivalent variants of canonicalization that allow manual modification of setting.json are also blocked). */
let reservedCanonicalKeysCache: {
  apple: ReadonlySet<string>;
  nonApple: ReadonlySet<string>;
} | null = null;
function getReservedCanonicalKeys(): {
  apple: ReadonlySet<string>;
  nonApple: ReadonlySet<string>;
} {
  if (reservedCanonicalKeysCache === null) {
    const apple = new Set<string>();
    const nonApple = new Set<string>();
    for (const binding of RESERVED_BINDINGS) {
      const appleKey = canonicalShortcutBindingKey(binding, true);
      if (appleKey !== null) {
        apple.add(appleKey);
      }
      const nonAppleKey = canonicalShortcutBindingKey(binding, false);
      if (nonAppleKey !== null) {
        nonApple.add(nonAppleKey);
      }
    }
    reservedCanonicalKeysCache = { apple, nonApple };
  }
  return reservedCanonicalKeysCache;
}

export interface ShortcutBindingConflict {
  kind: "reserved" | "occupied";
  /** Occupy command when occupied. */
  ownerCommandId?: ShortcutCommandId;
  binding: string;
}

/**
 * Conflict detection (rejection + red marking strategy): Binding newBinding to commandId will be rejected.
 * Return null to indicate bindable. Existing bindings for commandId itself do not constitute a conflict (override semantics are whole set replacement).
 * Scope isolation: Occupancy is only compared with **same scope** commands (composer's CmdOrCtrl+Enter
 * Coexistence with global commands does not constitute a conflict); retaining the blacklist only intercepts rebinding of the global scope.
 * Physical equivalence normalization (new): blacklist and occupancy comparison are performed on canonical keys, platform equivalence
 * The combination (CmdOrCtrl ≡ Ctrl for win/linux) will not be missed.
 */
export function checkShortcutBindingConflict(
  commandId: ShortcutCommandId,
  newBinding: string,
  overrides?: Record<string, readonly string[]>,
  options?: {
    menuChannelReserved?: boolean;
    /** Default read runtime navigator (explicitly passed in by single test to fix platform semantics). */
    platformInfo?: KeyboardShortcutPlatformInfo;
  },
): ShortcutBindingConflict | null {
  const commandEntry = SHORTCUT_COMMANDS.find((entry) => entry.id === commandId);
  const commandScope = commandEntry?.scope ?? "global";
  const isApple = isAppleKeyboardPlatform(options?.platformInfo);
  const newKey = canonicalShortcutBindingKey(newBinding, isApple);
  // macOS ⌘M minimize line of defense has nothing to do with scope: the system menu dispatches keys before any renderer,
  // Binding to the composer command is also a dead binding.
  if (isApple && MACOS_MENU_RESERVED_BINDINGS.has(newBinding)) {
    return { kind: "reserved", binding: newBinding };
  }
  if (commandScope === "global") {
    if (newKey !== null && getReservedCanonicalKeys()[isApple ? "apple" : "nonApple"].has(newKey)) {
      return { kind: "reserved", binding: newBinding };
    }
  }
  const effective = resolveEffectiveShortcutBindings(overrides, options?.platformInfo);
  for (const entry of SHORTCUT_COMMANDS) {
    if (entry.id === commandId) {
      continue;
    }
    // Scope isolation: the same key across scopes does not conflict
    if ((entry.scope ?? "global") !== commandScope) {
      continue;
    }
    for (const binding of effective[entry.id] ?? []) {
      const candidateKey = canonicalShortcutBindingKey(binding, isApple);
      if (newKey !== null && candidateKey === newKey) {
        // The menu channel command on the web side is not configurable, but its default key is still monitored by root-level fallback.
        // (useRootPlatformEffects fixed response Cmd/Ctrl+N, O) consumption - press the reserve key to reject,
        // There is no entrance for grabbing and tying, otherwise the same button will perform double actions after grabbing and tying.
        if (options?.menuChannelReserved && entry.channel === "menu") {
          return { kind: "reserved", binding: newBinding };
        }
        return { kind: "occupied", ownerCommandId: entry.id, binding: newBinding };
      }
    }
  }
  return null;
}

/**
 * "Banding" after the second confirmation (the command occupation in the app is allowed to be changed after confirmation):
 * Bind newBinding to commandId according to row-level semantics, and remove it from the effective list of other commands currently occupying the binding——
 * The grabbed command writes overrides = its effective binding minus newBinding, possibly an explicit empty array (= not set, no fallback to default).
 * Physical equivalence normalization (new): Platform equivalent entries (such as win's Ctrl+m and CmdOrCtrl+m) are also cleared.
 * Row-level semantics: Grabbing only changes the "conflict handling method" and does not change the row-level operation originally selected by the user——
 * options.mode/bindingIndex is consistent with the recording state: replace + subscript → replace this item (the remaining bindings are retained);
 * add or bindingIndex is null (the first entry is not assigned) → append; default (old caller) → replace the entire group with a single key.
 */
export function buildShortcutOverridesAfterSteal(
  overrides: Record<string, readonly string[]> | undefined,
  commandId: ShortcutCommandId,
  newBinding: string,
  options?: {
    platformInfo?: KeyboardShortcutPlatformInfo;
    /** Recording mode (from the settings page RecordingState): replace = row-level replacement, add = append; default = entire group replacement. */
    mode?: "replace" | "add";
    /** The target index of the replace pattern. */
    bindingIndex?: number | null;
  },
): Record<string, string[]> {
  const isApple = isAppleKeyboardPlatform(options?.platformInfo);
  const newKey = canonicalShortcutBindingKey(newBinding, isApple);
  const effective = resolveEffectiveShortcutBindings(overrides, options?.platformInfo);
  const commandEntry = SHORTCUT_COMMANDS.find((entry) => entry.id === commandId);
  const commandScope = commandEntry?.scope ?? "global";
  const next: Record<string, string[]> = {};
  for (const [key, value] of Object.entries(overrides ?? {})) {
    next[key] = [...value];
  }
  const currentBindings = effective[commandId] ?? [];
  if (options?.mode === "replace" && options.bindingIndex != null) {
    const target = options.bindingIndex;
    next[commandId] = currentBindings.map((binding, index) =>
      index === target ? newBinding : binding,
    );
  } else if (options?.mode === "add" || options?.bindingIndex === null) {
    next[commandId] = [...currentBindings, newBinding];
  } else {
    next[commandId] = [newBinding];
  }
  for (const entry of SHORTCUT_COMMANDS) {
    if (entry.id === commandId) {
      continue;
    }
    // Scope isolation: grab binding only clears the occupation of commands in the same scope
    if ((entry.scope ?? "global") !== commandScope) {
      continue;
    }
    const remaining = (effective[entry.id] ?? []).filter((binding) => {
      const candidateKey = canonicalShortcutBindingKey(binding, isApple);
      return newKey === null || candidateKey !== newKey;
    });
    if (remaining.length !== (effective[entry.id] ?? []).length) {
      next[entry.id] = remaining;
    }
  }
  return next;
}

/**
 * "Add binding" (one command can be linked to multiple sets of keys, showing A / B): the existing binding is effective in the command
 * (including the default key) is appended with newBinding. The coverage semantics are a whole set of replacements, so the append must be
 * Default+The complete list of existing overrides is written to overrides, otherwise uncovered default keys will be discarded.
 * Physically equivalent duplications within the same command will be rejected first by the caller (settings page recording entrance), and there will be no duplication verification here.
 */
export function buildShortcutOverridesAfterAppend(
  overrides: Record<string, readonly string[]> | undefined,
  commandId: ShortcutCommandId,
  newBinding: string,
): Record<string, string[]> {
  const effective = resolveEffectiveShortcutBindings(overrides);
  const next: Record<string, string[]> = {};
  for (const [key, value] of Object.entries(overrides ?? {})) {
    next[key] = [...value];
  }
  next[commandId] = [...(effective[commandId] ?? []), newBinding];
  return next;
}

/**
 * The row-level operations of the row-splitting model are based on "write back the entire effective list overrides", and the three builders are used in conjunction:
 * AfterAppend (append an item), WithoutBindingAt (delete the index item, deletion means explicit [] is not allocated),
 * WithBindingAt (replaces index item). Physically equivalent duplicates of the same command will be rejected first by the recording entry on the settings page.
 */

/** Line splitting and deletion: remove the bindingIndex item from the effective list and write the entire group back to overrides (spec §8). */
export function buildShortcutOverridesWithoutBindingAt(
  overrides: Record<string, readonly string[]> | undefined,
  commandId: ShortcutCommandId,
  bindingIndex: number,
): Record<string, string[]> {
  const effective = resolveEffectiveShortcutBindings(overrides);
  const next: Record<string, string[]> = {};
  for (const [key, value] of Object.entries(overrides ?? {})) {
    next[key] = [...value];
  }
  next[commandId] = (effective[commandId] ?? []).filter((_, index) => index !== bindingIndex);
  return next;
}

/** Line splitting and replacement: replace the bindingIndex item in the effective list with newBinding and then write the entire group back to overrides (spec §8). */
export function buildShortcutOverridesWithBindingAt(
  overrides: Record<string, readonly string[]> | undefined,
  commandId: ShortcutCommandId,
  bindingIndex: number,
  newBinding: string,
): Record<string, string[]> {
  const effective = resolveEffectiveShortcutBindings(overrides);
  const next: Record<string, string[]> = {};
  for (const [key, value] of Object.entries(overrides ?? {})) {
    next[key] = [...value];
  }
  next[commandId] = (effective[commandId] ?? []).map((binding, index) =>
    index === bindingIndex ? newBinding : binding,
  );
  return next;
}
