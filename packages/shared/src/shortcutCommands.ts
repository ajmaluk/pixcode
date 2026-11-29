/**
 * Shortcut command table and binding serialization format — the single source of truth for shortcuts across the repo.
 *
 * Design constraints:
 * - This file contains only pure data and pure functions, with no DOM / Electron dependency, shared by renderer / main / services;
 * - The same binding string form is used for setting.json persistence, renderer matching, and Electron menu accelerator passthrough;
 * - Key knowledge may only be centralized here; consumers (useAppKeyboard, the settings page, menus) must not parse key bindings themselves.
 */

/** Dispatch channel for a shortcut command: window = renderer keyboard dispatch (consistent across platforms); menu = desktop app menu accelerator. */
export type ShortcutChannel = "window" | "menu";

/** Configurable shortcut command IDs, one-to-one with SHORTCUT_COMMANDS. */
export type ShortcutCommandId =
  | "toggleInterfaceMode"
  | "openOnboarding"
  | "openCommandCenter"
  | "openSettings"
  | "findInTask"
  | "toggleSidebar"
  | "switchTheme"
  | "toggleTerminal"
  | "toggleSidePane"
  | "toggleSidePaneFullView"
  | "previousConversation"
  | "nextConversation"
  | "navigateBack"
  | "navigateForward"
  | "openModelMenu"
  | "cycleSessionMode"
  | "cycleThoughtLevel"
  | "newTask"
  | "openWorkspace"
  | "closeActiveContext"
  | "zoomIn"
  | "zoomOut"
  | "resetZoom"
  | "composerSend"
  | "composerInsertNewline"
  | "toggleVoiceInput";

/**
 * Command scope: global = global dispatch (useAppKeyboard / menu accelerator);
 * composer = consumed by the Lexical keybinding plugin when the chat composer has focus, and invisible to other dispatchers.
 * Enter-family keys can therefore be safely listed — the blast radius is confined to the composer.
 */
export type ShortcutScope = "global" | "composer";

export interface ShortcutCommandEntry {
  readonly id: ShortcutCommandId;
  readonly channel: ShortcutChannel;
  /** Scope; defaults to global. */
  readonly scope?: ShortcutScope;
  /** Default bindings as canonical serialized strings; multiple entries mean dual defaults (overrides replace the whole group). */
  readonly defaultBindings: readonly string[];
}

/**
 * Command table: the single source of truth for shortcut commands.
 * Note: navigateBack/navigateForward are history back/forward; previousConversation/nextConversation
 * are "previous/next task" (an early prototype conflated the two; this table is authoritative).
 */
export const SHORTCUT_COMMANDS: readonly ShortcutCommandEntry[] = [
  {
    id: "openCommandCenter",
    channel: "window",
    defaultBindings: ["CmdOrCtrl+k", "CmdOrCtrl+Shift+p"],
  },
  // Open settings: mac ⌘, / win·linux Ctrl+, (system convention, e.g. macOS Settings…, VSCode)
  { id: "openSettings", channel: "window", defaultBindings: ["CmdOrCtrl+,"] },
  { id: "findInTask", channel: "window", defaultBindings: ["CmdOrCtrl+f"] },
  { id: "toggleSidebar", channel: "window", defaultBindings: ["CmdOrCtrl+b"] },
  { id: "switchTheme", channel: "window", defaultBindings: ["CmdOrCtrl+Shift+l"] },
  { id: "toggleTerminal", channel: "window", defaultBindings: ["CmdOrCtrl+j"] },
  { id: "toggleSidePane", channel: "window", defaultBindings: ["CmdOrCtrl+Alt+b"] },
  // Side Pane full view (desktop-only handler registration): mac ⇧⌘F / win·linux Ctrl+Shift+F
  { id: "toggleSidePaneFullView", channel: "window", defaultBindings: ["CmdOrCtrl+Shift+f"] },
  { id: "previousConversation", channel: "window", defaultBindings: ["CmdOrCtrl+Shift+["] },
  { id: "nextConversation", channel: "window", defaultBindings: ["CmdOrCtrl+Shift+]"] },
  { id: "navigateBack", channel: "window", defaultBindings: ["CmdOrCtrl+["] },
  { id: "navigateForward", channel: "window", defaultBindings: ["CmdOrCtrl+]"] },
  // Composer toolbar actions (previously fixed hotkeys, now first-class): explicit Ctrl modifier (also Ctrl on mac,
  // matching the old matchesCtrlShortcut semantics), consumed by the toolbar's window capture listener using the effective table.
  { id: "openModelMenu", channel: "window", defaultBindings: ["Ctrl+m"] },
  { id: "cycleSessionMode", channel: "window", defaultBindings: ["Ctrl+Shift+m"] },
  { id: "cycleThoughtLevel", channel: "window", defaultBindings: ["Ctrl+t"] },
  { id: "newTask", channel: "menu", defaultBindings: ["CmdOrCtrl+n"] },
  { id: "openWorkspace", channel: "menu", defaultBindings: ["CmdOrCtrl+o"] },
  { id: "closeActiveContext", channel: "menu", defaultBindings: ["CmdOrCtrl+w"] },
  { id: "zoomIn", channel: "menu", defaultBindings: ["CmdOrCtrl+="] },
  { id: "zoomOut", channel: "menu", defaultBindings: ["CmdOrCtrl+-"] },
  { id: "resetZoom", channel: "menu", defaultBindings: ["CmdOrCtrl+0"] },
  // Composer scope: consumed by the composer's Lexical plugin; not registered with useAppKeyboard / menus.
  // channel is only a type placeholder (renderer behavior); dispatchers distinguish by scope.
  { id: "composerSend", channel: "window", scope: "composer", defaultBindings: ["Enter"] },
  {
    id: "composerInsertNewline",
    channel: "window",
    scope: "composer",
    defaultBindings: ["Shift+Enter"],
  },
  { id: "toggleInterfaceMode", channel: "window", defaultBindings: ["CmdOrCtrl+Shift+u"] },
  { id: "openOnboarding", channel: "window", defaultBindings: ["CmdOrCtrl+Shift+o"] },
  // Voice input (desktop only): consumed by the voice-input module's window capture listener; useAppKeyboard registers no handler.
  // Added after shortcut customization shipped; the default key follows "yield to explicit overrides" (docs/desktop/shortcut-settings-spec.md §5, §12.7).
  { id: "toggleVoiceInput", channel: "window", defaultBindings: ["CmdOrCtrl+Shift+d"] },
];

/** Get default bindings by command ID; unknown commands return an empty array (effective-table resolve ignores unknown commands entirely). */
export function getDefaultShortcutBindings(id: string): readonly string[] {
  return SHORTCUT_COMMANDS.find((entry) => entry.id === id)?.defaultBindings ?? [];
}

// ============================================================================
// Binding serialization format (Electron accelerator-compatible subset)
// ============================================================================

/** Parsed binding: four modifier switches + normalized key name. */
export interface ParsedShortcutBinding {
  cmdOrCtrl: boolean;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  altGr: boolean;
  /** Normalized key name: lowercase letter / digit / symbol character (= - [ ] , . / ; ' ` \ ) / named key (F1..F12, ArrowUp…). */
  key: string;
}

/** Fixed modifier order for serialization. */
const MODIFIER_ORDER = [
  ["CmdOrCtrl", "cmdOrCtrl"],
  ["Ctrl", "ctrl"],
  ["Alt", "alt"],
  ["Shift", "shift"],
  ["AltGr", "altGr"],
] as const satisfies ReadonlyArray<readonly [string, keyof ParsedShortcutBinding]>;

/** Menu-compatible alias normalization: Plus/Equal → "=", Minus → "-". */
const KEY_ALIASES: Readonly<Record<string, string>> = {
  Plus: "=",
  Equal: "=",
  Minus: "-",
};

/** Single-character keys: lowercase letters, digits and symbols. Uppercase letters are invalid (recording/serialization normalize to lowercase). */
const SINGLE_CHAR_KEY = /^[a-z0-9[\]=\-,./;'\\`]$/;

/** Named key whitelist (case-sensitive). Enter is used by composer-scope commands. */
const NAMED_KEYS: ReadonlySet<string> = new Set([
  ...Array.from({ length: 12 }, (_, index) => `F${index + 1}`),
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "PageUp",
  "PageDown",
  "Delete",
  "Insert",
  "Enter",
]);

/** Normalize a key name: returns the normalized key when valid, otherwise null. */
export function normalizeShortcutKey(rawKey: string): string | null {
  const aliased = KEY_ALIASES[rawKey] ?? rawKey;
  if (SINGLE_CHAR_KEY.test(aliased)) {
    return aliased;
  }
  return NAMED_KEYS.has(aliased) ? aliased : null;
}

/**
 * Parse a binding string. Lenient: modifier order is irrelevant ("Shift+CmdOrCtrl+p" parses);
 * Strict: the key must be in canonical form (uppercase letters, a bare "+", and unknown named keys are all invalid); duplicate modifiers are invalid.
 */
export function parseShortcutBinding(binding: string): ParsedShortcutBinding | null {
  const tokens = binding.split("+");
  // The last token must be the key; "+" itself is not a valid key (use "=" or the Plus alias), so an empty token from split is invalid.
  const keyToken = tokens[tokens.length - 1];
  if (keyToken === undefined || keyToken === "") {
    return null;
  }

  const parsed: ParsedShortcutBinding = {
    cmdOrCtrl: false,
    ctrl: false,
    alt: false,
    shift: false,
    altGr: false,
    key: "",
  };

  for (const token of tokens.slice(0, -1)) {
    const modifier = MODIFIER_ORDER.find(([name]) => name === token);
    if (!modifier || parsed[modifier[1]]) {
      // Unknown modifiers (including Electron modifier names such as Meta/Command) or duplicate modifiers are invalid.
      return null;
    }
    parsed[modifier[1]] = true;
  }

  const key = normalizeShortcutKey(keyToken);
  if (key === null) {
    return null;
  }
  parsed.key = key;
  return parsed;
}

/** Serialize to canonical form (modifiers in fixed order + canonical key name); returns null if any part is invalid. */
export function serializeShortcutBinding(parsed: ParsedShortcutBinding): string | null {
  const key = normalizeShortcutKey(parsed.key);
  if (key === null) {
    return null;
  }

  const parts: string[] = [];
  for (const [name, field] of MODIFIER_ORDER) {
    if (parsed[field]) {
      parts.push(name);
    }
  }
  parts.push(key);
  return parts.join("+");
}

/** Whether a binding string is in valid canonical form (parse then re-serialize equals the original string). */
export function isValidShortcutBinding(binding: string): boolean {
  const parsed = parseShortcutBinding(binding);
  return parsed !== null && serializeShortcutBinding(parsed) === binding;
}
