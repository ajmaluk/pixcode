# shortcuts

Shortcut key kernel (`docs/desktop/shortcut-settings-spec.md`): Command ID → Effective binding → Keyboard event matching. In the entire warehouse, only this module and `shortcutCommands.ts` of `@pixcode/shared` recognize key positions, and other codes only recognize command IDs.

- `bindings.ts`: matching, recording, effective table `resolveEffectiveShortcutBindings`, physical equivalent caliber `canonicalShortcutBindingKey`.
- `conflicts.ts`: reserved keys, occupancy detection, grab binding and line breaking builder.
- `label.ts`: platform display of binding string. `useShortcutBindings.ts`: React bridge, data comes from `useSettings`.
- `composerShortcuts.ts`: composer scope key parsing.

Invariants:

- The effective table is only deduced by overwriting the default value of the command table and `shortcutBindings`, and does not write to the disk. Explicit empty array = unallocated, no fallback to default; fallback to default only if all are illegal.
- Default keys give way to explicit overrides: window channel commands without overrides remove the physically equivalent default keys that are explicitly overridden by other commands in the same scope. The menu channel does not give way, which is consistent with `resolveMenuAccelerator` on the main side.
- The physical equivalent is only one version of `canonicalShortcutBindingKey`, which is shared by conflict detection, yielding and key search.
- Match side filtering IME combination and long press repeat; recording state is notified of short circuit by `setShortcutRecordingActive` to each distributor.
