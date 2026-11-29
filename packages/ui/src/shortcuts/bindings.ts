/**
 * Shortcut key execution kernel - the only implementation of matching, recording, validation table and conflict detection.
 *
 * - Key knowledge (format parsing, platform modifier key semantics, reserved keys) is only allowed to exist in this module and shared/shortcutCommands.ts;
 * - All are pure functions, and DOM events are passed in as structured parameters, which facilitates single testing to cover the boundary of the key combination;
 * - The IME combination (isComposing / Process / Dead / keyCode 229) does not match the long press of repeat and will not be recorded.
 */
import {
  type ParsedShortcutBinding,
  type ShortcutCommandEntry,
  type ShortcutCommandId,
  parseShortcutBinding,
  serializeShortcutBinding,
  SHORTCUT_COMMANDS,
} from "@pixcode/shared";
import {
  isAppleKeyboardPlatform,
  type KeyboardShortcutPlatformInfo,
} from "@/lib/keyboardShortcuts.js";
import { logger } from "@/logger.js";

/** Keyboard event structure required for matching/recording (subset of KeyboardEvent, test constructible). */
export interface ShortcutBindingEvent {
  key: string;
  code?: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  repeat?: boolean;
  isComposing?: boolean;
  /** Compatible with the old event model; Chromium reports keyCode 229 in Chinese and other IME combinations. */
  keyCode?: number;
}

// ============================================================================
// Noise filtering (IME / long press)
// ============================================================================

/** Determine whether the event is an IME composite event (isComposing / Process / Dead / keyCode 229). */
function isImeEvent(event: ShortcutBindingEvent): boolean {
  return (
    event.isComposing === true ||
    event.key === "Process" ||
    event.key === "Dead" ||
    event.keyCode === 229
  );
}

/** Determine whether the event is noise that should not trigger shortcut keys: long press repeat, IME combination, dead key. */
export function isShortcutEventNoise(event: ShortcutBindingEvent): boolean {
  return event.repeat === true || isImeEvent(event);
}

// ============================================================================
// event.code → canonical keyname mapping (reliable source for keyboard layout differences)
// ============================================================================

const CODE_TO_KEY: Readonly<Record<string, string>> = {
  ...Object.fromEntries(
    Array.from({ length: 26 }, (_, index) => [
      `Key${String.fromCharCode(65 + index)}`,
      String.fromCharCode(97 + index),
    ]),
  ),
  ...Object.fromEntries(Array.from({ length: 10 }, (_, index) => [`Digit${index}`, String(index)])),
  ...Object.fromEntries(
    Array.from({ length: 12 }, (_, index) => [`F${index + 1}`, `F${index + 1}`]),
  ),
  BracketLeft: "[",
  BracketRight: "]",
  Equal: "=",
  Minus: "-",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Semicolon: ";",
  Quote: "'",
  Backquote: "`",
  Backslash: "\\",
  ArrowUp: "ArrowUp",
  ArrowDown: "ArrowDown",
  ArrowLeft: "ArrowLeft",
  ArrowRight: "ArrowRight",
  // Enter for composer scoped command recording/matching; NumpadEnter is not mapped (leaving undefined behavior)
  Enter: "Enter",
  Home: "Home",
  End: "End",
  PageUp: "PageUp",
  PageDown: "PageDown",
  Delete: "Delete",
  Insert: "Insert",
};

/** Canonical keyname → expected event.code (extended version of existing keyboardShortcuts.getExpectedShortcutCode). */
const KEY_TO_CODE: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(CODE_TO_KEY).map(([code, key]) => [key, code]),
);

// ============================================================================
// universal matcher
// ============================================================================

/**
 * Universal matching: binding (canonical serialized string) and keyboard event hit.
 *
 * The modifier key is an exact match: the modifier key actually pressed by the event must be exactly the same as the binding declaration.
 * Extra modifier keys (such as Cmd+Ctrl+K hitting CmdOrCtrl+K) do not count as hits.
 * - CmdOrCtrl: macOS = meta and no ctrl; Windows/Linux = ctrl and no meta (platform isolation follows keyboardShortcuts.ts);
 * - Ctrl: explicit Ctrl; synonymous with CmdOrCtrl on Windows/Linux (recording on these platforms will only produce CmdOrCtrl);
 * - AltGr: Physical AltGr on Windows/Linux is reported as ctrl+alt simultaneous press by Chromium.
 */
export function matchesShortcutBinding(
  event: ShortcutBindingEvent,
  binding: string,
  platformInfo?: KeyboardShortcutPlatformInfo,
): boolean {
  if (isShortcutEventNoise(event)) {
    return false;
  }
  const parsed = parseShortcutBinding(binding);
  if (parsed === null) {
    return false;
  }

  const isApple = isAppleKeyboardPlatform(platformInfo);
  if (!modifiersMatch(event, parsed, isApple)) {
    return false;
  }
  return eventMatchesKey(event, parsed.key);
}

function modifiersMatch(
  event: ShortcutBindingEvent,
  parsed: ParsedShortcutBinding,
  isApple: boolean,
): boolean {
  const { metaKey: meta, ctrlKey: ctrl, altKey: alt, shiftKey: shift } = event;

  // AltGr and Ctrl+Alt are physically indistinguishable (existing bindings such as Windows/Linux's Ctrl+Alt+B are the same press),
  // Therefore, the AltGr binding matches the same physical combination as the cmdOrCtrl/ctrl + Alt binding, and no exclusive determination is made.
  const wantPrimaryOrCtrl = parsed.altGr || parsed.cmdOrCtrl || (!isApple && parsed.ctrl);
  const wantCtrl = !parsed.altGr && !parsed.cmdOrCtrl && parsed.ctrl && isApple;
  const wantAlt = parsed.altGr || parsed.alt;

  // Naked key bindings (Enter/F5/arrow keys without main modifier keys) must require the main modifier key to be raised.
  // Otherwise, Cmd+Enter will accidentally hit the naked Enter binding - this gap is latent when the command list is full of primary modifier keys, and Enter will be fatal after entering the list.
  if (!wantPrimaryOrCtrl && !wantCtrl && (meta || ctrl)) {
    return false;
  }

  if (wantPrimaryOrCtrl) {
    const ok = isApple ? meta && !ctrl : ctrl && !meta;
    if (!ok) {
      return false;
    }
  }
  if (wantCtrl) {
    // macOS explicit Ctrl (system Emacs editing reserved area, user explicit binding will take effect).
    if (!ctrl || meta) {
      return false;
    }
  }
  if (wantAlt !== alt) {
    return false;
  }
  return parsed.shift === shift;
}

/**
 * Pure Shift+printable single character binding (such as Shift+f) determination.
 * This type of binding is the same physical event as "enter capital letters"; when the event target is an editable element
 * Hitting it must be allowed, otherwise the user cannot type the capital letter in the input box (the keystroke is swallowed by preventDefault and triggers the command).
 */
export function isShiftOnlyPrintableBinding(binding: string): boolean {
  const parsed = parseShortcutBinding(binding);
  if (parsed === null) {
    return false;
  }
  return (
    !parsed.cmdOrCtrl &&
    !parsed.ctrl &&
    !parsed.alt &&
    !parsed.altGr &&
    parsed.shift &&
    parsed.key.length === 1
  );
}

/**
 * Whether the target of the shortcut key event is an editable element (input/textarea/select or contenteditable).
 * Compatible with isShiftOnlyPrintableBinding: Skip Shift-only printable keybindings within editable targets.
 * It is always false in no DOM environment (node ​​single test).
 */
export function isEditableShortcutEventTarget(target: EventTarget | null): boolean {
  if (typeof HTMLElement === "undefined" || !(target instanceof HTMLElement)) {
    return false;
  }
  if (target.isContentEditable) {
    return true;
  }
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

/** Key matching: event.key lowercase is preferred, event.code is full (macOS Option rewritten, non-US layout). */
function eventMatchesKey(event: Pick<ShortcutBindingEvent, "key" | "code">, key: string): boolean {
  if (event.key === key) {
    return true;
  }
  if (event.key.length === 1 && event.key.toLowerCase() === key) {
    return true;
  }
  if (event.code !== undefined) {
    return KEY_TO_CODE[key] === event.code;
  }
  return false;
}

// ============================================================================
// recorder
// ============================================================================

export type ShortcutRecordResult =
  | { kind: "pending" }
  | { kind: "binding"; binding: string }
  | { kind: "invalid"; reason: "no-modifier" | "unsupported-key" };

function isModifierOnlyKey(key: string): boolean {
  return (
    key === "Shift" ||
    key === "Control" ||
    key === "Meta" ||
    key === "Alt" ||
    key === "AltGraph" ||
    key === "OS"
  );
}

/**
 * Recording keyboard events is a standard binding string.
 *
 * - pending: pure modifier key press / IME noise without reverse code - continue to wait for the user to press the complete combination;
 * - binding: legal combination (main modifier key platform normalization: mac's Cmd, win/linux's Ctrl → CmdOrCtrl; mac's explicit Ctrl is retained as Ctrl);
 * - invalid: Ordinary keys without modifier keys (except F keys and arrow keys) or unsupported keys.
 *
 * Key name extraction priority event.code reverse check physical base key (Shift+7 records "7" instead of "&" in any layout),
 * event.key is for fallback only. The key of the IME composition event (isComposing/Process/229) is not trusted, but
 * event.code is still a physical key - recording is the explicit intention after clicking the record button, if the focus is on when the Chinese input method is turned on
 * In editable elements, Shift+letters will be swallowed by the IME into a combined input. At this time, they are still recorded according to code (the matching side is still filtered,
 * See isShortcutEventNoise). The recording state semantics (cancel/clear) of Escape / Backspace are handled by the settings page UI.
 */
export function recordShortcutBinding(
  event: ShortcutBindingEvent,
  platformInfo?: KeyboardShortcutPlatformInfo,
): ShortcutRecordResult {
  if (event.repeat === true || isModifierOnlyKey(event.key)) {
    return { kind: "pending" };
  }

  if (isImeEvent(event)) {
    const codeKey = event.code !== undefined ? CODE_TO_KEY[event.code] : undefined;
    if (codeKey === undefined) {
      return { kind: "pending" };
    }
    return buildRecordedBinding(event, codeKey, platformInfo);
  }

  const key =
    event.code !== undefined
      ? (CODE_TO_KEY[event.code] ?? normalizeEventKey(event.key))
      : normalizeEventKey(event.key);
  if (key === null) {
    return { kind: "invalid", reason: "unsupported-key" };
  }
  return buildRecordedBinding(event, key, platformInfo);
}

/** Recording tail: Modified key verification + platform normalization + serialization (key name has been extracted by the caller). */
function buildRecordedBinding(
  event: ShortcutBindingEvent,
  key: string,
  platformInfo?: KeyboardShortcutPlatformInfo,
): ShortcutRecordResult {
  const isApple = isAppleKeyboardPlatform(platformInfo);
  const hasModifier = event.metaKey || event.ctrlKey || event.altKey || event.shiftKey;
  // Named keys (multi-character) such as F keys/arrow keys allow unmodified single keys; ordinary character keys must have at least one modifier key.
  const namedKey = key.length > 1;
  if (!hasModifier && !namedKey) {
    return { kind: "invalid", reason: "no-modifier" };
  }

  const parsed: ParsedShortcutBinding = {
    // AltGr and Ctrl+Alt are physically indistinguishable, and recording uniformly outputs CmdOrCtrl+Alt (what the user presses mentally is Ctrl+Alt).
    cmdOrCtrl: isApple ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey,
    ctrl: isApple ? event.ctrlKey && !event.metaKey : false,
    alt: event.altKey,
    shift: event.shiftKey,
    altGr: false,
    key,
  };

  // The Cmd+Ctrl+ combination of mac and the pure Meta (Win key) combination of win/linux are normalized by the platform
  // cmdOrCtrl/ctrl both return false, and the hasModifier above uses the original event to verify that it has been released, and the serialized product will become
  // Naked single key (such as "k") - no longer retains the blacklist, does not trigger conflict detection, and will be hit every time the key is pressed naked after the disk is placed.
  // command and swallow the input. Verify that the primary modifier key is not lost during normalization before serialization.
  if ((event.metaKey || event.ctrlKey) && !parsed.cmdOrCtrl && !parsed.ctrl) {
    return { kind: "invalid", reason: "unsupported-key" };
  }

  const binding = serializeShortcutBinding(parsed);
  if (binding === null) {
    return { kind: "invalid", reason: "unsupported-key" };
  }
  return { kind: "binding", binding };
}

/** event.key → Canonical key name (fallback path only): Single character lowercase, named key as it is. */
function normalizeEventKey(rawKey: string): string | null {
  if (rawKey.length === 1) {
    return /^[a-zA-Z0-9[\]=\-,./;'\\`]$/.test(rawKey) ? rawKey.toLowerCase() : null;
  }
  return rawKey in KEY_TO_CODE ? rawKey : null;
}

// ============================================================================
// recording state suppression
// ============================================================================

let shortcutRecordingActive = false;

/**
 * Set to true when the settings page enters the shortcut key recording state.
 * The recording monitor is the same window capture monitor as useAppKeyboard, but it is registered later (click the record button to hang up).
 * Register first and execute first at the same stage - recording the pressed combination will trigger the original command first and then enter the recording process, and changing the key will never succeed.
 * useAppKeyboard checks this tag for short circuiting before dispatch; the menu channel is controlled by platform.setShortcutRecordingActive
 * Notify main to temporarily remove the menu accelerator (the macOS system menu will eat the keys before the renderer).
 */
export function setShortcutRecordingActive(active: boolean): void {
  shortcutRecordingActive = active;
}

export function isShortcutRecordingActive(): boolean {
  return shortcutRecordingActive;
}

// ============================================================================
// Effective table
// ============================================================================

export type EffectiveShortcutBindings = Readonly<Record<ShortcutCommandId, readonly string[]>>;

/**
 * Physical equivalence normalization: The matching side treats equivalent combinations of platforms as the same physical key
 * (CmdOrCtrl of win/linux ≡ explicit Ctrl, AltGr overlays Alt bit), conflict detection and default key yielding if only strings
 * Accurate comparison, the recorder's platform normalization products (such as recording ⌃M on win output "CmdOrCtrl+m") will miss the
 * Comparison of explicit Ctrl bindings (toolbar three-key "Ctrl+m", etc.) results in silent masking.
 * Normalization is converted into a stable comparison key according to the semantics of modifiersMatch:
 * - non-apple: primary = cmdOrCtrl | ctrl | altGr (same physical primary modification), alt = alt | altGr
 * - apple: primary=cmdOrCtrl(meta), secondaryCtrl=ctrl (independent physical keys), alt=alt|altGr
 * The validation table (this file) and conflict detection (conflicts.ts) share this caliber.
 */
export function canonicalShortcutBindingKey(binding: string, isApple: boolean): string | null {
  const parsed = parseShortcutBinding(binding);
  if (parsed === null) {
    return null;
  }
  if (isApple) {
    // wantPrimaryOrCtrl of modifiersMatch on apple also counts altGr as the primary modifier
    // (AltGr+m ≡ ⌘⌥M ≡ CmdOrCtrl+Alt+m), the canonical main modification bit must be converted together.
    return `${parsed.cmdOrCtrl || parsed.altGr ? 1 : 0}${parsed.ctrl ? 1 : 0}${
      parsed.alt || parsed.altGr ? 1 : 0
    }${parsed.shift ? 1 : 0}:${parsed.key}`;
  }
  return `${parsed.cmdOrCtrl || parsed.ctrl || parsed.altGr ? 1 : 0}${
    parsed.alt || parsed.altGr ? 1 : 0
  }${parsed.shift ? 1 : 0}:${parsed.key}`;
}

/**
 * Calculation effective table: command table default binding + user override (whole group replacement).
 * Explicit empty array = user clears to "not set" (the effective table is empty and does not fall back to the default - snatching will clear the robbed command to this state);
 * Fall back to the default when all entries are illegal (manual modification of setting.json to write illegal entries must not invalidate the entire shortcut key).
 *
 * Default keys are explicitly overridden (docs/desktop/shortcut-settings-spec.md §5): Add commands after the shortcut keys are customized and released.
 * Its default key may have been explicitly bound to another command by the user. Uncovered window channel commands are removed from "other commands in the same scope"
 * "Explicitly override" the physically equivalent default key, the user's original binding will not be silently preempted, and the settings page will display "Unassigned".
 * The result is only derived from overrides, not written to disk: the default key returns automatically after the user removes that override.
 * The default key of the menu channel is resolved by resolveMenuAccelerator on the main side without giving way to avoid inconsistency on both sides.
 */
export function resolveEffectiveShortcutBindings(
  overrides?: Record<string, readonly string[]>,
  platformInfo?: KeyboardShortcutPlatformInfo,
): EffectiveShortcutBindings {
  // Legal entries explicitly overridden by the user; all illegal commands are treated as not overridden (fallback to default).
  const explicit = new Map<ShortcutCommandId, readonly string[]>();
  for (const entry of SHORTCUT_COMMANDS) {
    const override = overrides?.[entry.id];
    if (override === undefined) {
      continue;
    }
    const valid = override.filter((binding) => parseShortcutBinding(binding) !== null);
    if (override.length > 0 && valid.length === 0) {
      logger.warn("[shortcuts] Overwriting all bindings is illegal and falls back to the default", {
        commandId: entry.id,
        override,
      });
      continue;
    }
    if (valid.length !== override.length) {
      logger.warn("[shortcuts] Ignore illegal override entries", { commandId: entry.id, override });
    }
    explicit.set(entry.id, valid);
  }

  const isApple = isAppleKeyboardPlatform(platformInfo);
  const effective = {} as Record<ShortcutCommandId, readonly string[]>;
  for (const entry of SHORTCUT_COMMANDS) {
    const own = explicit.get(entry.id);
    if (own !== undefined) {
      effective[entry.id] = own;
      continue;
    }
    if (entry.channel === "menu" || explicit.size === 0) {
      effective[entry.id] = entry.defaultBindings;
      continue;
    }
    const kept = entry.defaultBindings.filter(
      (binding) => !isTakenByOtherExplicitOverride(entry, binding, explicit, isApple),
    );
    effective[entry.id] =
      kept.length === entry.defaultBindings.length ? entry.defaultBindings : kept;
  }
  return effective;
}

/** Whether the default key is already occupied by an explicit override from another command in the same scope (physical equivalence comparison). */
function isTakenByOtherExplicitOverride(
  entry: ShortcutCommandEntry,
  binding: string,
  explicit: ReadonlyMap<ShortcutCommandId, readonly string[]>,
  isApple: boolean,
): boolean {
  const key = canonicalShortcutBindingKey(binding, isApple);
  if (key === null) {
    return false;
  }
  const scope = entry.scope ?? "global";
  for (const other of SHORTCUT_COMMANDS) {
    if (other.id === entry.id || (other.scope ?? "global") !== scope) {
      continue;
    }
    const otherBindings = explicit.get(other.id);
    if (
      otherBindings?.some((candidate) => canonicalShortcutBindingKey(candidate, isApple) === key)
    ) {
      return true;
    }
  }
  return false;
}
