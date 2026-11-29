/**
 * shortcuts external contract: the public type of the shortcut key core (matching, recording, effect table, conflict strategy, display label).
 * The command table and binding string format are in shortcutCommands.ts of @pixcode/shared; the implementation functions are imported from various public entry files.
 */
export type {
  EffectiveShortcutBindings,
  ShortcutBindingEvent,
  ShortcutRecordResult,
} from "./bindings.js";
export type { ShortcutBindingConflict } from "./conflicts.js";
