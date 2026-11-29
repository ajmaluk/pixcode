# Shortcut Settings Spec

Shortcut settings provide user-level application command bindings. The first phase covers new tasks, opening workspaces, closing the current context, sidebar/panel/terminal toggling, task find, conversation previous/next navigation, history back/forward, the command center, and page zoom. Enter, Escape, Tab, and Space remain fixed component interactions. Configuration saves by command ID, with missing or illegal values falling back to defaults; one key combination binds only one command.

This spec is the sole implementation basis for the feature; the architectural principle is **only the shortcut module in the whole repository knows key bindings, and all other code knows only command IDs**.

## 1. Goals and Non-Goals

Goals:

- Users can record and save any legal key combination on the settings page, effective immediately after saving (instantly in this window, in other windows via sync, and with desktop menus rebuilt).
- The command table, default bindings, and matching/recording/conflict logic converge into an independent module; adding a configurable shortcut changes only the shared command table plus a consumer handler registration.
- Key-combination recognition covers: multiple modifiers (any CmdOrCtrl/Ctrl/Alt/Shift combination), Shift+letters, macOS Option layout rewrites (event.code fallback), Chinese IME composition (isComposing/Process/Dead/229 do not trigger), and long-press repeat not retriggering.
- Key semantics agree across the three operating systems (macOS/Windows/Linux), with dual themes, i18n, and desktop/Web/phone compatibility.

Non-goals:

- System-level global shortcuts (responding while the app is unfocused, Electron `globalShortcut`): keep current state without introducing them, leaving them for later extension.
- Component-level interaction keys inside conversation inputs (Enter to send, Escape to cancel, Tab indent, TaskSearchDialog's G/digit navigation, GitActionMenu's ⏎) are not configurable.
- Per-workspace shortcut isolation: user-level global configuration, not split by workspace.

## 2. Architecture and Dependency Direction

```
┌────────────────────────────────────────────────────────────┐
│ packages/shared (sole data source, pure data + pure functions, no DOM/Electron)  │
│  shortcutCommands.ts:                                       │
│   · ShortcutCommandId / ShortcutChannel types                 │
│   · SHORTCUT_COMMANDS command table (id/channel/default bindings/configurable)      │
│   · Serialization format parse/serialize/isValid (Electron-compatible syntax)     │
│  protocol.ts + validationAppSettings.ts:                     │
│   · AppSettings.shortcutBindings field (three synchronized places: interface +    │
│     object schema + patch schema)                           │
└──────────────────────┬─────────────────────────────────────┘
                       │ all code imports only here, establishing no other key knowledge
        ┌──────────────┼──────────────────┐
        ▼              ▼                  ▼
┌──────────────┐ ┌─────────────┐ ┌────────────────────┐
│ ui/src/      │ │ ui/src/     │ │ desktop main process   │
│ shortcuts/   │ │ settings/   │ │ desktopApplication │
│ (execution kernel)    │ │ Shortcut    │ │ Menu.ts:           │
│ · generic matcher   │ │ Settings    │ │ accelerators read from the effective  │
│ · recorder      │ │ Section.tsx │ │ table, rebuilt on  │
│ · effective-table resolve│ │ (editor UI,  │ │ rebuild               │
│ · conflict detection    │ │  reads/writes data only)  │ │ (reusing the existing           │
│ · label hook │ └──────┬──────┘ │  SyncAppSettings →  │
└──────┬───────┘        │        │  syncImmediate      │
       │                │        │  AppSettings path)  │
       ▼                ▼        └────────────────────┘
  useAppKeyboard   useSettings (useSettingService.ts)
  (thin shell: event→    built in: update() = settingService.update
  command→handler)      + platform.syncAppSettings + refresh()
```

Hard dependency-direction rules:

- `ui/src/shortcuts/` is the sole owner of shortcut knowledge; `useAppKeyboard`, `ShortcutSettingsSection`, and label consumers only call its API without parsing key strings.
- The settings service passes shortcuts through as data only (`Record<command ID, string[]>`), validating no semantics; semantic validation (format/conflicts/reserved keys) lives entirely in the shortcut module.
- No new IPC, no Zustand main-store changes, no BROADCAST_FIELDS expansion. Cross-window sync and menu rebuilds reuse the settings path (see §6).

## 3. Serialization Format (Core Key-Combination Recognition Contract)

A subset of Electron accelerator-compatible syntax is used, with the same string serving: setting.json persistence, renderer matching, menu accelerator pass-through, and cross-process transport.

```
binding   := modifier+ key
modifier  := "CmdOrCtrl" | "Ctrl" | "Alt" | "Shift" | "AltGr"
key       := [a-z] | [0-9] | "[" | "]" | "=" | "-" | "," | "." | "/" | "\\"
            | ";" | "'" | "`" | [A-Z] (lowercased at recording; uppercase illegal)
            | "Plus" | "Minus" | "Equal" (menu-compatible aliases, kernel-normalized)
            | "F1".."F12" | "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight"
            | "Home" | "End" | "PageUp" | "PageDown" | "Delete" | "Insert"
```

Rules:

- **Fixed modifier order**: `CmdOrCtrl → Ctrl → Alt → Shift → AltGr → key`. After parse, re-serialize for canonical form; illegal strings parse to null.
- **CmdOrCtrl is a semantic modifier**: macOS matches `metaKey && !ctrlKey`, Windows/Linux match `ctrlKey && !metaKey` (following keyboardShortcuts.ts:165-173's platform-isolation logic); menu scenarios pass through directly to Electron.
- **Ctrl is explicit Ctrl**: recording Ctrl+X on macOS produces `Ctrl+X` (mac Ctrl is reserved for system Emacs-style editing; binding happens only on explicit user choice); on Windows/Linux, main-modifier recordings always produce `CmdOrCtrl+X`, and `Ctrl+X` counts as `CmdOrCtrl` when matching on those platforms.
- **Shift+key uniformly lowercases the base key**: recording `Shift+P` produces `CmdOrCtrl+Shift+p` (not `P`), and `Shift+7` produces `CmdOrCtrl+Shift+7` (not `&`). Implementation: recording preferentially reverse-looks-up physical base keys via `event.code` (`KeyP`→`p`, `Digit7`→`7`, `Equal`→`=`), with `event.key` only as fallback — the sole reliable source under keyboard-layout differences (AZERTY, macOS Option rewrites).
- **Matching is exact-modifier matching**: the event's four modifier states compare one by one against the binding; extra modifiers do not count as hits (preventing Cmd+Ctrl+K from falsely triggering CmdOrCtrl+K).
- **Key matching**: lowercase `event.key` comparison hits, or `event.code` fallback through a mapping table (an extended version of the existing getExpectedShortcutCode, adding Equal/Minus/comma/period/slash/semicolon/quote/backtick/backslash).
- **IME and noise filtering**: `event.isComposing === true`, `key === "Process"`, `key === "Dead"`, `keyCode === 229`, and `event.repeat === true` never match or record. Keydowns during Chinese IME composition must trigger no global commands.
- Single-key (modifierless) bindings are format-legal and match-supported (requiring all four modifiers false), but the first-phase command table contains no single-key commands; the recording UI requires at least one modifier (except F1-F12 and arrow keys).

## 4. Command Table (Sole Source of Truth)

| Command ID           | Channel | Default bindings                                                                             |
| -------------------- | ------- | -------------------------------------------------------------------------------------------- |
| openCommandCenter    | window  | `CmdOrCtrl+K`, `CmdOrCtrl+Shift+P` (dual defaults, whole-group override)                     |
| openSettings         | window  | `CmdOrCtrl+,` (mac ⌘, / win·linux Ctrl+,, system convention)                                 |
| findInTask           | window  | `CmdOrCtrl+F`                                                                                |
| toggleSidebar        | window  | `CmdOrCtrl+B`                                                                                |
| toggleTerminal       | window  | `CmdOrCtrl+J`                                                                                |
| toggleSidePane       | window  | `CmdOrCtrl+Alt+B`                                                                            |
| previousConversation | window  | `CmdOrCtrl+Shift+[`                                                                          |
| nextConversation     | window  | `CmdOrCtrl+Shift+]`                                                                          |
| navigateBack         | window  | `CmdOrCtrl+[`                                                                                |
| navigateForward      | window  | `CmdOrCtrl+]`                                                                                |
| newTask              | menu    | `CmdOrCtrl+N`                                                                                |
| openWorkspace        | menu    | `CmdOrCtrl+O`                                                                                |
| closeActiveContext   | menu    | `CmdOrCtrl+W`                                                                                |
| zoomIn               | menu    | `CmdOrCtrl+=` (menu retains the dual-entry pattern of a visible Plus item + hidden `=` item) |
| zoomOut              | menu    | `CmdOrCtrl+-`                                                                                |
| resetZoom            | menu    | `CmdOrCtrl+0`                                                                                |
| toggleVoiceInput     | window  | `CmdOrCtrl+Shift+D` (desktop only, see §12.7)                                                |

- `window` channel: dispatched by `useAppKeyboard` inside the renderer, effective consistently on all three ends.
- `menu` channel: desktop application-menu accelerators (main process); menu-channel commands are greyed out on Web/phone settings pages with a "desktop only" label, while window-channel commands are configurable on all three ends.
- Command-table entry fields: `id`, `channel`, `defaultBindings: string[]`, `configurable` (all true in phase one, field retained). Command display names use i18n keys `settings.shortcuts.command.<id>`.
- Historical note: the branch's static prototype listed 12 entries and missed findInTask/previousConversation/nextConversation, and navigateBack/Forward were once mislabeled as "previous/next task" — this table governs corrections.

## 5. Settings Model and Persistence

- `AppSettings.shortcutBindings?: Record<string, string[]>` — **stores user overrides only**; unoverridden commands are not persisted and merge with command-table defaults at read time. Override semantics: whole-group replacement (overriding openCommandCenter disables both default bindings simultaneously, replaced by the user's recorded group).
- Three synchronized schema places: `protocol.ts`'s `AppSettings` interface, `validationAppSettings.ts`'s `appSettingsObjectSchema` (`z.record(z.string(), z.array(z.string())).optional()`), and `appSettingsPatchSchema` (same shape, optional). Zod strips unknown fields by default, so missing the patch schema silently loses updates.
- Schemas validate shape only; semantic validation (whether command IDs exist, whether bindings are legal) is fault-tolerant at effective-table resolve: unknown command IDs or illegal binding entries are ignored with warn logs while remaining entries take effect normally — guaranteeing hand-edited illegal entries in setting.json do not disable shortcuts wholesale.
- **Default keys yield to explicit overrides (already released; existing user configurations exist)**: a new command's default key may already be explicitly bound by users to another command. The rule implements in effective-table resolve without disk writes, migration, or prompts:
  - Commands without overrides take default keys, minus default keys physically equivalent (canonical-key equal, e.g., win `Ctrl+,` ≡ `CmdOrCtrl+,`) to "explicit overrides of other same-scope commands". When all default keys are removed, the command shows "Unassigned" on the settings page, tooltips show no keys, and key presses trigger only the user-bound command.
  - Applies only to window-channel commands' default keys. Menu-channel default keys resolve separately on the main side via `resolveMenuAccelerator` without yielding, keeping both sides consistent.
  - Results derive purely from `shortcutBindings`: when users later clear or change that override, default keys automatically return to the original command.
  - Conflict detection, steal-binding, and restore-default prechecks all read the same effective table without extra handling. When recording-state `Backspace` restores defaults, an occupied default key prompts the occupant per SG-03 without persisting.

## 6. Effective Path (Timing)

```
User clicks a binding on the settings page → records keydown
  │ Escape cancels / invalid-combination prompt
  ▼
Kernel conflicts validation (see §7)
  │ rejected → UI marks red + prompts occupant, no persistence, path ends
  ▼ passes
useSettings.update({ shortcutBindings: {...} })
  ├─ settingService.update(patch)     → zod validation + merge with latest settings + atomic setting.json write
  ├─ platform.syncAppSettings(patch)  → IPC → main syncImmediateAppSettings:
  │      ├─ patch.shortcutBindings exists → rebuildMenu() (accelerators rebuilt from
  │      │    the effective table read via mainSettingService)
  │      └─ webContents.send(SettingsChanged) to all windows
  │           → other windows' useSettings onSettingsChanged → refresh()
  │             → sharedSnapshot updates → effective table recomputes → useAppKeyboard's next event uses new keys
  └─ refresh() → this window's sharedSnapshot updates (immediately effective)
```

- Desktop multi-window: window A changes keys → window B refreshes via SettingsChanged (precedent: main/index.ts setAutoUpdatePreferences' all-window broadcast).
- Web/phone: `platform.syncAppSettings` is a no-op fallback with no cross-window issues in single windows; menu-channel commands do not apply.
- At startup: each window's first useSettings fetch obtains the effective table; main-process rebuildMenu reads shortcutBindings from `mainSettingService.get()`.

## 7. Conflict Policy (System Reserved Keys Rejected; In-App Occupancy Steal-Binds After Confirmation)

When recording combination B to bind command C, validate in order:

1. B hits the reserved-key blacklist (RESERVED_BINDINGS, below) → **reject directly**, marking red with a "system reserved key" prompt and no confirmation entry. Stealing system/browser shortcuts would break input and native browser behavior, so no second confirmation is offered.
2. B is already occupied by another command in the effective table (including any of its default bindings) → **mark red with the occupant + a "Bind anyway" confirmation button**. After confirmation, steal-bind: C's override writes as [B], and the stolen command's override writes as its effective bindings minus B (possibly an explicit empty array = unset, without falling back to defaults); without confirmation, recording can continue with other combinations or Escape exits.
3. B equals C's current binding → no-op (idempotent).

**Recording-state suppression (preventing recorded keys from triggering original commands)**: the recording listener and useAppKeyboard are both window capture listeners, with recording registered later (earlier registration executes first in the same phase), so during recording — the renderer channel short-circuits useAppKeyboard dispatch via the kernel's `setShortcutRecordingActive(true)`; the menu channel notifies main via `platform.setShortcutRecordingActive(true)` (IPC `SetShortcutRecordingActive`) to strip all configurable accelerators when rebuilding menus (macOS system menus eat keys before the renderer, and preventDefault cannot stop them); the **Web root-level fallback listener** (useRootPlatformEffects' fixed Cmd/Ctrl+N, O responses) and **toolbar fixed hotkeys** (Ctrl+M / Ctrl+Shift+M / Ctrl+T) likewise short-circuit during recording — they register earlier than the recording listener and would eat keys before the recorder without short-circuiting. Exiting recording restores everything.

**Recording-state cross-process close-out (preventing window-destruction leaks)**: IPC carries the initiating webContents id; when windows close/render processes crash mid-recording, the renderer sends no reset IPC, so main resets recording state by initiating webContents in existing window-destruction cleanup and rebuilds menus, preventing menu accelerators from being permanently stripped (all later rebuildMenu calls would build acceleratorless menus affecting every window).

**Recording-state keyboard semantics (recording = explicit intent; the recorder exclusively owns the keyboard)**:

- **Recording start seizes focus**: the recording row's preview kbd element calls `focus()`, pulling focus out of editable elements (such as search boxes). Otherwise Chinese IME swallows Shift+letters as composition input and the recorder receives only isComposing/229 noise events — exactly the root-cause form of "pure Shift combinations unrecognizable".
- **IME noise events during recording still record via `event.code` physical-key reverse lookup** (isComposing / Process / Dead / keyCode 229 events have untrustworthy keys but physical codes). The matching side keeps full filtering (isShortcutEventNoise unchanged): recording is lenient, matching strict.
- **Combinations losing the main modifier under platform normalization reject recording**: mac Cmd+Ctrl+ combinations and win/linux pure Meta (Win key) combinations normalize to cmdOrCtrl/ctrl both false; serializing them normally would produce bare single keys (such as "k") — absent from the blacklist and triggering no conflict detection, after which bare presses of that key anywhere in the app would hit the command and swallow input. Pre-serialization validation `(metaKey || ctrlKey) && !cmdOrCtrl && !ctrl` rejects them.
- **Conflict/invalid prompts do not exit recording**: directly pressing a new combination overwrites (the listener stays mounted); pressing modifiers alone (pending) immediately clears residual preview/error/steal prompts, guaranteeing visual feedback that the recorder is "still alive".

**Editable-target exemption (pure Shift+printable keys and typing uppercase letters are the same physical event)**: when useAppKeyboard dispatches and the event target is input/textarea/contenteditable, it skips "no main modifier + Shift + printable single character" bindings (`isShiftOnlyPrintableBinding`) — neither matching nor preventDefault, guaranteeing users can type uppercase letters in chat inputs/search boxes/terminals; with focus in non-editable areas, such bindings take effect normally. Named keys (Shift+F1, Shift+arrows) are unaffected by the exemption.

Matching override-data semantics: an **explicit empty array for a command in `shortcutBindings` = "unset"** (effective table empty, no default fallback) — both the settings page's "Clear" button and steal-bound victims produce this state; only all-illegal entries fall back to defaults (guarding hand-edited setting.json). **This semantics runs through main-side menu resolution** (`resolveMenuAccelerator`): explicit empty arrays → menu items without accelerators (stolen commands' default keys must really be stripped, never falling back to hardcoded defaults — otherwise one key triggers two actions); all-illegal entries fall back to defaults, consistent with the renderer effective table.

Reserved-key blacklist (unbindable by any configurable command):

- Component fixed-interaction single keys: `Enter`, `Escape`, `Tab`, `Space`, `Backspace`, `ArrowUp/Down/Left/Right`.
- Component fixed-interaction combinations (toolbar fixed consumption): `CmdOrCtrl+M` (model menu), `CmdOrCtrl+Shift+M` (session mode), `CmdOrCtrl+T` (thought depth) — they do not read the effective table, and bindability would cause one key to trigger two actions.
- Browser/editing native behaviors (main-modifier combinations): `CmdOrCtrl+C/V/X/Z/A/Y/S/P/L`, `CmdOrCtrl+Shift+Z`.
- Refresh and devtools: `F5`, `CmdOrCtrl+R`, `CmdOrCtrl+Shift+R`, `F12`, `CmdOrCtrl+Shift+I/J/C`.
- Function-key row: the whole `F1`-`F12` range is reserved (browser help/devtools semantics).
- **Web dynamic reservation**: menu-channel commands are unconfigurable on Web/phone, but their default keys (Cmd/Ctrl+N, O, W, etc.) are still fixed-consumed by the root-level fallback listener — conflict detection rejects them as reserved keys (no steal entry), without opening steal-binding as on desktop.

The blacklist declares in the kernel module in normalized binding form, with comparisons after normalization. Command-table default bindings must not intersect the blacklist (unit-test assertion, global-scope commands only, see §12). Users may move commands to any combination outside the blacklist, including keys originally belonging to other commands (prompted under rule 2 and steal-bound after confirmation, not blacklist-blocked).

## 8. Settings Page UI Specification

- Reuse the registered shortcuts section (settingsPageConfig / settingsNavigation / SettingsPage mounting complete), rewriting `ShortcutSettingsSection`:
  - **Single-row multiple bindings**: one command per row — the left command-name column vertically centers across all bindings, the key column lists each binding vertically, and the action column is a "clear all" trash can. Commands without bindings show an "Unassigned" keycap (clicking records the first).
  - **Per-key keycaps**: binding strings split via `formatShortcutBindingLabelParts` into per-key tokens (macOS `["⇧","⌘","P"]`, Win/Linux `["Ctrl","Shift","P"]`, the same token sequence as display labels), each token rendering an independent `Kbd` component (`components/ui/kbd.tsx`: reusing `ControlShortcutBadge`'s `h-4`, `rounded-md`, `bg-tooltip-tag` / `text-tooltip-tag-foreground`, and platform fonts, adding `min-w-4` with centering so symbol and letter keys share sizes), with one combination laid out horizontally via `KbdGroup` (gap-1). Custom-overridden commands' keycaps use brand color.
  - In-row operations (current phase replacement only; adding/deleting bindings unsupported for now): clicking a keycap or pencil = **replace that entry** (recording state embeds at that entry's position, writing back the whole group by effective-list index on success via `buildShortcutOverridesWithBindingAt`; unassigned commands recording their first use `buildShortcutOverridesAfterAppend`); the trash can = **clear all bindings** (override writes explicit `[]` = unassigned, without default fallback). Recording-state `Escape` cancels; `Backspace` restores defaults (deleting the overrides entry, with SG-03 default-key conflict prechecks retained). `buildShortcutOverridesWithoutBindingAt` (deleting single entries) is kernel-ready with unit tests; its UI entry opens later.
  - **Same-command duplicate rejection**: when a recorded combination is physically equivalent (`isSamePhysicalBinding`) to the command's other effective entries, mark red and reject (add compares all entries; replace skips the entry being replaced) — hanging the same key group on one command is meaningless. Cross-command conflict/reserved-key policies are unchanged (§7).
  - Conflict red-marking: `text-destructive` + occupant copy (semantic color per DESIGN.md only for real validation issues); hint copy explicitly says "after a conflict, directly press a new combination".
  - Search-box filtering (matching commands' all binding rows by command name/ID) and restore-all-defaults (clearing shortcutBindings) are retained.
  - **Search by key combination (VSCode Keyboard Shortcuts style)**: a keyboard icon button at the search box's right end enters armed state on click (placeholder becomes "Press the key combination to search…", input readOnly). Armed state reuses in-row recording's keyboard-exclusive suppression (`setShortcutRecordingActive`, renderer/menu dual channels) with window keydown capture: `Escape` exits; `Backspace` clears the captured combination; other events capture through the recorder (`recordShortcutBinding`, including platform normalization; bare letters and other keys impossible in the command table are silently ignored). Successful capture exits armed state, with the combination as an independent filter condition (ANDed with text search): matching commands physically equivalent (`isSamePhysicalBinding`, the same canonical caliber as conflict detection, win Ctrl+m ≡ CmdOrCtrl+m) in the effective table. Captured combinations display as input-box text from the left (VSCode style, brand color + monospace font, readOnly; text filter conditions remain internally effective then), and the right-end × clears back to pure text search. Mutually exclusive with in-row recording: clicking a record button while armed first disarms, and vice versa. With no filter hits, the table tail shows empty-state copy (key searches carry the combination label; pure text searches do not).
  - Web/phone menu-channel commands are greyed out (weakened text color, not hidden) with i18n "desktop only" labels at row ends.
  - Interface-mode switching shortcuts continue registering and responding but do not display in the shortcut list; light/dark switching shortcuts remain listed. Sidebar theme and interface-mode submenus show only options without repeating shortcut hints at their bottoms.
  - All copy goes through i18n (zh-CN/en-US keys synchronized), replacing the prototype's hardcoded Chinese.
- Display labels: `useShortcutCommandLabel(commandId)` takes the effective table's first binding and formats it as a platform label (macOS `⌘K` style, Win/Linux `Ctrl+K` style, following keyboardShortcuts.ts' existing formatting habits); unassigned commands (empty effective bindings) return empty strings, tooltips show no key segments, and **defaults are not displayed as fallback** — prompts must match actual effectiveness. Replace these call sites: App.tsx:143-149 (7 places), NewTaskButtonGroup.tsx:16, WindowsCaptionMenuButton.tsx:238/243/260, WorkspaceSidebar.tsx:414, WorkspaceSidebarFooter.tsx:294/302. GitActionMenu's ⏎ and TaskSearchDialog's G/digits are dialog-internal keys outside the command table and keep current behavior.
- Dual-key display: openCommandCenter displays the effective table's first binding.

### Settings Page Controls, Narrow Screens, and Save Feedback

- The search box reuses `SettingsSearchInput`; ordinary text uses the interface font while captured key combinations retain monospace. Key and clear buttons reuse the shared Button.
- The toolbar follows the settings page's wrapping layout; search occupies its own row on narrow screens, and restore-defaults uses a compact outline button.
- Wide screens retain four columns (command, keys, scope, actions); narrow screens switch to command/scope above and keys/actions below. Long commands, key combinations, and conflict prompts may wrap without clipping.
- Save state is held by ShortcutSettingsSection; binding facts continue coming from useSettings. Submission start disables all modification entries, restoring them after settings updates and snapshot refreshes complete. Search is unaffected.
- Save failures display accessible error prompts, retaining current settings and restoring editing; users can operate again without automatic retries. Reset confirmations returning must still pass through the same save entry.
- Original search semantics are retained: text and key conditions AND, readOnly after capture, and clearing keys restores original text conditions.
- SC-13: check search controls, keycaps' non-transparent backgrounds and shared heights/radii, long keys, action buttons, and layout in light/dark themes and wide/narrow screens; SC-14: editing is impossible during controlled saves, and re-saving works after failure prompts (component tests control Promises; E2E verifies real saves).

## 9. useAppKeyboard Parameterization

- Refactor to: receive `handlers: Partial<Record<ShortcutCommandId, (() => void) | null>>` + read the effective table internally; within `useEffect`, keydown → filtering (repeat/IME) → generic matching per command per binding against the effective table → on hit, `preventDefault()` + invoke the handler.
- Null/missing handlers do **not preventDefault** (following existing previousConversation/navBack semantics: unavailable features pass through to default browser behavior).
- App.tsx mount-point handlers map to command IDs with behavior corresponding one-to-one with current state, without business-logic changes.
- Existing matchesPrimaryShortcut-family functions remain for fixed interactions outside the table (matchesShiftTab, etc.) and are not deleted in this change.

## 10. Test Plan

Unit tests (write tests before implementation):

- Shared serialization: parse/serialize round-trips, normalization (order/case/aliases), illegal-string rejection, Electron compatibility (CmdOrCtrl pass-through legality).
- Kernel matcher: platform isolation (mac meta vs win/linux ctrl), exact-modifier matching (extra modifiers miss), Shift+letters (uppercase key/code fallback), macOS Option rewrites (layout-character keys, code hits), IME (isComposing/Process/Dead/229 miss), repeat misses, single-key bindings.
- Recorder: Cmd/Ctrl→CmdOrCtrl platform normalization, mac Ctrl→Ctrl, Shift+7→7 (code reverse lookup), modifier-only presses producing nothing, Escape/Backspace semantics, **pure Shift combination (Shift+F) recording**, **IME noise events recording via code reverse lookup (no reverse-lookupable code stays pending, repeat does not record, matching side keeps filtering)**.
- Effective-table resolve: default merging, whole-group overrides, illegal-entry ignoring, unknown-command ignoring.
- Conflict detection: blacklist, cross-command occupancy, idempotency; assertions that command-table default bindings do not intersect the blacklist.
- Key-search equivalence comparison (`isSamePhysicalBinding`): win/linux CmdOrCtrl ≡ Ctrl, AltGr stacking; mac main modifier and Ctrl independent (the same pair's equivalence flips by platform); bare named keys; unparseable strings never equal.
- Split-row multi-binding builders: `buildShortcutOverridesAfterAppend` (default keys + overrides fully retained, unassigned append = first entry), `buildShortcutOverridesWithoutBindingAt` (deletes the specified entry, deleting to empty lands explicit `[]`, other commands unaffected), `buildShortcutOverridesWithBindingAt` (replaces at the specified position, other default keys retained).
- Schema: shortcutBindings patch update round-trips, unknown-field stripping behavior.

e2e (packages/desktop/test/e2e/; App interactions require e2e per repository rules):

- Recording new keys on the settings page → still effective after restart (setting.json persistence).
- New keys actually trigger commands in the main UI (e.g., after rebinding toggleSidebar, the new key opens/closes the sidebar).
- Conflict scenarios: recording a combination occupied by another command → red occupant prompt + "Bind anyway" confirmation steal-binds and persists, with the stolen command becoming "unset"; recording system reserved keys (e.g., Ctrl+C) → direct rejection with no confirmation button; keys during recording do not trigger original commands (suppression effective).
- Keys during Chinese IME composition trigger no commands (simulatable isComposing events).
- Real key pipelines (`browser.keys()`, distinct from synthetic KeyboardEvents): pure Shift combination recording→persistence→main-UI effectiveness (SC-04); after conflict, directly pressing a second combination without Escape (SC-05); recording-state IME noise events recording via code (SC-06, synthetic isComposing events); pure Shift+printable keys in editable targets neither trigger commands nor swallow characters (SC-07); after steal-binding a menu-channel default key, the original accelerator is stripped and keys trigger only the new owner (SC-08, including main-side empty-array semantics).
- "Clear to unassigned" (SC-10): clicking the trash can → kbd shows "Unassigned" with the clear button disabled → original default keys no longer trigger that command in the main UI → re-entering the settings page still shows unassigned (override `[]` persistence without default fallback); recording-state `Backspace` restore-default paths are unaffected.
- Search by key combination (SC-11/SC-12, `settings/shortcuts/shortcut-settings-key-search.test.ts`): after arming, pressing the platform main modifier+K filters out the command default-bound to that combination (openCommandCenter) with other command rows disappearing → clearing restores the full list; no-hit combinations (CmdOrCtrl+Shift+9) show empty states → after clearing, re-arming and Escape exits (aria-pressed resets, list untouched).
- Default-key yielding (VI-19, `ui-shell/composer/composer-voice-input.test.ts`): explicitly binding `CmdOrCtrl+Shift+d` to findInTask in `shortcutBindings` → pressing that key opens only in-task find without starting voice input; the settings page's voice-input row shows "Unassigned".

## 11. Implementation Steps

1. shared: `shortcutCommands.ts` (format + command table) + protocol.ts/schema three-place fields + unit tests.
2. `ui/src/shortcuts/`: matcher/recorder/resolve/conflicts/label + unit tests.
3. `useAppKeyboard` parameterization + App.tsx handler mapping + 11 label replacements.
4. `ShortcutSettingsSection` rewrite + i18n keys (zh-CN/en-US).
5. desktop main: menu accelerator parameterization + `syncImmediateAppSettings` shortcut branch (rebuildMenu + SettingsChanged broadcast).
6. e2e cases.
7. Submit after `pnpm typecheck`, `pnpm lint`, related unit tests, and e2e all pass.

## 12. Scope and Source (Scoped Shortcuts)

Referencing VSCode Keyboard Shortcuts' When / Source columns: keys can bind within specific **scopes**,
and the settings page marks key **sources**. With scopes introduced, dialog-confirmation keys like the Enter family can enter the table safely — blast radius
is confined within contexts.

### 12.1 Scope Definitions

Command-table `ShortcutCommandEntry` adds `scope?: "global" | "composer"` (default `global`):

- `global`: all existing commands. Dispatchers are useAppKeyboard (window channel) / menu accelerators (menu channel).
- `composer`: behaviors meaningful only while the chat input is focused. The dispatcher is the composer's Lexical keyboard-behavior plugin
  (`LexicalChatInput` KeyboardPlugin), the **sole consumer**; useAppKeyboard, menus, and Web fallback listeners
  have zero awareness of composer commands (`useAppKeyboard` explicitly skips `scope !== "global"`).

Scope implementation does not depend on a global focus registry: composer plugin keydowns arrive only while its own editor is focused,
making event targets the scope itself — naturally stateless and timing-free (sole data source = DOM event paths).

First-batch composer-scope commands (component-internal fixed-key audit results, see the table below):

| Command                 | Default binding | Description    |
| ----------------------- | --------------- | -------------- |
| `composerSend`          | `Enter`         | Send message   |
| `composerInsertNewline` | `Shift+Enter`   | Insert newline |

Scope candidates audited as **not** entering the table (recorded memo): TaskFindDialog's G/digits/⏎ and GitActionMenu's ⏎
(dialog-internal navigation keys; a future `taskFindDialog` scope could expand them); toolbar Ctrl+M / Ctrl+Shift+M / Ctrl+T
(cross-scope consumption, staying global + blacklist, see §7).

### 12.2 Kernel Companion Changes

- Key-name allowlist: `NAMED_KEYS` adds `Enter` (`Shift+Enter` and `CmdOrCtrl+Enter` become representable);
  recording-side `CODE_TO_KEY` synchronously adds the main-keyboard `Enter` code; `NumpadEnter` is unmapped).
- The reserved-key blacklist tightens accordingly: `Enter` joins `RESERVED_BINDINGS` — **effective only for global scope**;
  the "command-table default bindings must not intersect the blacklist" assertion narrows synchronously to global commands only.
- Conflict detection isolates by scope: rebinding a command compares occupancy only against **same-scope** commands (`CmdOrCtrl+Enter` as
  a composer send key coexists with global commands without conflict); the blacklist intercepts only global-scope rebinds.

### 12.3 Composer Plugin Dispatch Order (Rebinding Layer vs Runtime Feature Priority)

```
keydown (composer Lexical KEY_ENTER_COMMAND, COMMAND_PRIORITY_HIGH)
  ① disabled / isComposing ──▶ current behavior (whole interception / pass IME candidate confirmation)
  ② Rebinding layer resolveComposerKeyAction (shortcuts/composerShortcuts.ts, reading effective-table composer commands)
       ├─ hits composerInsertNewline ──▶ pass through to Lexical paragraph insertion (newline)
       └─ hits composerSend ──▶ send branch (reusing existing semantic functions):
             modifierless combinations ──▶ gated by submitDisabled / enterSubmits (phone viewports), equivalent to current bare Enter
             with Ctrl/Meta modifiers and inverted delivery enabled (onModifiedSubmit injected) ──▶ yield: pass to the main chain,
             Ctrl+Enter still expresses the "inverted delivery" runtime feature (delivery semantics are more specific than keys)
  ③ misses (including all modifier combinations in the default state) ──▶ existing main chain executes verbatim
```

In the default (no user override) state, ② and ③ behave equivalently branch by branch (unit tests lock the matrix: desktop/phone viewports ×
Enter/Shift+Enter/Ctrl+Enter × inverted-delivery toggle), guaranteeing zero regression. Whole-group replacement semantics are unchanged: after users rebind
`composerSend` to `CmdOrCtrl+Enter`, bare Enter is unbound → in main chain ③, with shift/ctrl/meta all
false and `enterSubmits` true, default sending would trigger — to make the "Ctrl+Enter faction's" bare Enter land on newline,
a scope check precedes the main chain's bare-Enter branch: when `composerSend`'s effective bindings exclude bare Enter (users have
removed it), bare Enter passes through to Lexical newline. Unoverridden Shift+Enter still hits newline through `composerInsertNewline`'s
default binding, unaffected.

### 12.4 Settings Page

- Composer commands appear in the list automatically (data-driven).
- **Scope gets its own column**: the list expands from three to four columns (command | keys | scope | actions), each row explicitly marking
  "Global" or "Composer" (i18n synchronized zh/en) — badge-style small text reads poorly,
  and an independent column makes scope identifiable at a glance.
- Menu-channel greying logic does not apply (composer commands are changeable consistently on all three ends); "desktop only" badges remain beside
  command names (platform-availability semantics, orthogonal to scope).
- "Restore all defaults" is destructive: clicking reuses the global confirmation dialog (`useConfirmDialogStore` +
  `ConfirmDialogHost`, Enter confirms / Esc cancels) for second confirmation before clearing `shortcutBindings`;
  the button disables with no overrides.
- The "Source" column (default/user/plugin) is temporarily carried by existing visuals (override keys' brand highlighting + restore defaults),
  materializing as an independent column after plugin keys join the command table.

### 12.5 Tests

- shared: `Enter`-family parse/serialize round-trips; `scope` field; composer command-table entries.
- ui kernel: `RESERVED_BINDINGS` contains `Enter` intercepting global only; conflict-detection scope isolation;
  `resolveComposerKeyAction` matrix (default/rebind/inverted-delivery yield/unbound fallback);
  default-state ②≡③ equivalence matrix.
- e2e (SC-09): recording composerSend as `CmdOrCtrl+Enter` on the settings page → bare Enter in the composer
  does not send (input retained), `CmdOrCtrl+Enter` sends (draft clears or the user message appears). Note persistence ≠
  instant renderer effective-table refresh (SettingsChanged broadcasts have sub-second async windows); cases explicitly wait for windows to pass after persistence assertions before verifying main-UI behavior.

### 12.6 Composer Toolbar Hotkeys Promoted to Configurable Commands

The original fixed hotkeys Ctrl+M (open model menu) / Ctrl+Shift+M (cycle session mode) / Ctrl+T (cycle thought level)
were fixed-consumed by `v4/composer/toolbarShortcuts.ts`'s window capture listener without reading the effective table (CR-06 once
intercepted them via the reserved blacklist). They now promote to command-table commands:

| Command             | Default binding | Description         |
| ------------------- | --------------- | ------------------- |
| `openModelMenu`     | `Ctrl+m`        | Open model menu     |
| `cycleSessionMode`  | `Ctrl+Shift+m`  | Cycle session mode  |
| `cycleThoughtLevel` | `Ctrl+t`        | Cycle thought level |

- **Explicit Ctrl modifier** (not CmdOrCtrl): semantics are the Ctrl key consistently on all three ends (Ctrl on mac too),
  equivalent to the old `matchesCtrlShortcut` family's exact-modifier matching semantics, with zero default-behavior change.
- Dispatch remains in the toolbar's window capture listener (actions depend on composer toolbar state: model-menu
  openRequestKey, option gating, etc.), but matching now reads the effective table — settings-page rebinds take effect immediately;
  recording-state suppression, defaultPrevented/repeat/isComposing filtering, and option-ownership gating are unchanged.
- The reserved blacklist correspondingly removes these three entries (the pre-§12.6 CR-06 interception scheme is abolished): the conflict system (occupancy detection +
  confirmed steal-binding) applies fully to configurable commands.

Physical-equivalence conflict detection (new CR-01): the matching side treats platform-equivalent combinations as the same physical key; if conflict detection compared only
strings exactly, recorder platform-normalization products (recording ⌃M on win produces "CmdOrCtrl+m") would bypass occupancy detection against explicit
Ctrl default bindings (the toolbar's three keys), causing unprompted silent shadowing (useAppKeyboard dispatches first with
preventDefault, the toolbar listener's defaultPrevented guard gives up, and menus die silently). Conflict detection
and steal-binding clearing therefore both operate on canonical keys — on non-apple platforms CmdOrCtrl ≡ Ctrl ≡ AltGr (main-modifier
bit) and AltGr ≡ Alt (stacking bit) fold together; on apple platforms CmdOrCtrl (meta) and Ctrl are independent physical keys
compared separately. macOS has an additional minimize defense: ⌘M is the system menu role:"minimize" fixed accelerator, and
binding ⌘M in any scope (including composer) rejects as a reserved key — system menus eat keys before the renderer, making such bindings
dead.

Review-caliber convergence (SG-03 / SG-09):

- **Restore defaults (clearing overrides) defends like recording**: before clearBinding, the command's default first key undergoes conflict prechecks
  (after physical-equivalence normalization including Ctrl+m ≡ CmdOrCtrl+m variants); occupancy hits toast-prompt the occupant without
  **persisting** — per product caliber, only prompt without auto-clearing occupants (auto-clearing needs chained recovery logic, an accretive
  design); the recording-state Backspace path reuses the same clearBinding and naturally shares the defense.
- **"Clear" vs "Restore defaults" division (post-review caliber)**: the trash-can "Clear" = override writes an explicit empty array =
  unassigned (original keys fully disabled); recording-state `Backspace` = restore defaults = delete the override entry (the sole single-command
  default-restoration entry, with global "Restore all defaults" besides). Clearing only reduces bindings without producing new keys and does not break the "one key, one
  command" invariant, so it skips conflict prechecks; restoring defaults reintroduces default keys into the effective table and must precheck.
- **Composer-scope unified open policy**: not limited to the Enter family — resolveComposerKeyAction matches
  the effective table's full bindings, and users may bind send/newline to any keys (such as F9), consistent with other commands' open policy. Same keys across scopes (such as composerSend bound to CmdOrCtrl+k alongside the global command center) report no conflicts under §12.2 scope
  isolation, and both actions occur on key press as explicit user choices under the open policy.
  **Dispatch-layer companion (new CR-01 closure)**: KEY_ENTER_COMMAND dispatches only for Enter; non-Enter rebinds dispatch through
  LexicalChatInput's root keydown capture (handleNonEnterScopedKeydown) — newline hits explicitly insertLineBreak; send hits reuse the send chain without phone-viewport enterSubmits gating
  (soft-keyboard accidental sends concern only the Enter physical key), with no intersection with inverted delivery (responding only to Ctrl/Meta+Enter) and
  no yielding needed. The pure function resolveComposerKeyAction is shared by both dispatch paths.

### 12.7 Voice Input Shortcut (toggleVoiceInput)

| Command            | Default binding     | Description                       |
| ------------------ | ------------------- | --------------------------------- |
| `toggleVoiceInput` | `CmdOrCtrl+Shift+d` | Start or end Composer voice input |

- Behavior is in `docs/chat/composer-voice-input.md`'s "Shortcuts". Dispatch lives in the voice-input module's own window capture listener with matching reading the effective table; `useAppKeyboard` registers no handler and does not preemptively `preventDefault`.
- Registered on desktop only. Web and phone remote control have no voice input, and the settings page does not display this row (handled like `toggleSidePaneFullView`).
- This command was added after shortcut customization shipped, and its default key follows §5's "default keys yield to explicit overrides".
