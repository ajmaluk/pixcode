# Todo 115: Provider title button to work with the shutdown and the shutdown error

> state: 2026-09-11 has been implemented and verified by local review, components and browsers; the entire batch is finally approved and executed.

> Subsequent ruling: Account class Provider does not allow total disable and does not display switches, and has no account disable value or is not re-enabled, see [Todo117](./todo-117-preserve-account-domain-on-provider-save.md). The switches in this layout adjustment are for manual Key classes only, and no restoreaccount activates the entry point.

> 2026-09-12 Additions: Pro Full page more menus delete→confirm→ Navigation and Personal remove pass; template create, general details, sort and editregression pass. Repair of existing E 2 E still checks the leakage of separate garbage cans, unchanged products. The full batch of type/lint/architecture and actual two-dimensional browsers have been adopted, and the mobile shared-host has not been tested. The current results are set to [The whole batch is finally reviewed](./provider-stabilization-20260911-final-review.md), and the following stack/pro not tested stacks are reserved for the history process.

## The background

The user feedback is disabled after changing the provider name, and then confirmed that the click name is missing at the end of the edit. The current `InlineEditableProviderCard` is activated by the entire `label` packet, and the empty area is triggered. This is a click scope issue, not a confirmed renaming save covering `enabled`.

## Confirmed program

```text
[The icon] Kimi                              [Switching]   ⋯
                                                 Renamed
                                                 ──────────
                                                 deleteprovider
```

- Keep the name of the provider on the left; remove the separate pen and separate delete icon next to the name.
- The switch switches to the right side of the details header, and more menus are on the right side of the switch; no longer a single row.
- The current state is activated by the switch, which does not display the current-enable string or the current-enable provider string.
- When you manually switch the Key class or focus the keyboard, click the following action prompt: disable provider button, disable time button, disable time button. English is fully English; account classes do not show switches.
- Keep clear unobstructed names and switching states; Tooltip does not replace unobstructed names.
- The click range covers only the switch itself and the moderate touch hot zone; headings, text and line spaces cannot be switched. remove the entire label Activation range, the hot zone cannot cover the neighboring menu.
- Rename, delete and enter the `⋯` dropdown menu, which is always visible, without the need for suspension; delete is separated from normal operations, along with the deleteconfirm process.
- After closing the menu, reuse the existing name edit process, without a new name-saving mechanism. The Provider that cannot be renamed/deleted does not provide a corresponding action; no empty menu is displayed when no menu items are available.
- Selection renames only recordedit intent; in the menu closes the `onCloseAutoFocus` and opens the consumption intent; and when the input box is installed, it focuses automatically. The menu in the close animation can still get focused by moving the mouse, so the input box cannot be pre-installed; no timepiece or next time shift switching focus is used. Normal close will still return the focus to the menu button, Enter/Focusconfirm and Esc cancelsemantics remain unchanged.

## Semantics and scope

- This item is the **Provider details title **, not the model line. The connectionfield layout, block spacing and modelist remain the same, excluding previously unadopted layout recommendations.
- Account Provider does not display the total switch, does not introduce the Family total switch; the public write/parallel constraints and planselection of the account cannot be disabled are repaired by Todo 117, and this item is not repeated.
- The rare save and public stateresult of the Provider External layer `enabled`, without adding new state sources. After closing, editconnection and model configuration are allowed; unbinding, clearing Key, modifying the model's own activation or delete Selection, and uninterrupting the established execution.
- Desktop and mobile Web share interactive semantics; narrow screen, long name and long translation cannot squeeze out switches or menus. Follow the size, font, theme and focus specifications of `DESIGN.md`.

## Implementation and Acceptance

- [ ] Pre-complete interaction regression: After renaming click the original stop the blank line end edit, name normal save, `enabled` of the Provider unchanged.
- [ ] The headline is closed, the switch is repaired, the hot zone is repaired, the old line is removed, the layout is switched off and the entry point is repeated.
- [ ] verify turn on click/keyboard operation only submit once; empty, name, more menu operations not switch on turn off; rename save retains the original turn on state.
- [ ] verify more menus rename, deleteconfirm and cancel; account categories and indelete items keep the original permission boundaries.
- [ ] verify ordinary Provider with accountplan, enabled with disable, Chinese with shallow-depth themes, desktop and mobile screen; long names and menus do not overlap with switching hotspots.
- [ ] update E 2 E, batch performs direct regression, type check, lint; record actual running evidence and unmetered range, not only statistically claiming to pass the interaction.
- [ ] After completing the review, persistence and accessibility, rewrite and submit the result of Todo.

## Implementation and review of the 2026-09-11

- Header on the right side for manual key switching and more menus; delete/rename with original playback. No action, no display of empty menus; no account switched off. The entire label, separate pen/junk can is deleted, connection and model area layout unchanged.
- Switch has a Chinese-language next-gen action aria-label and Tooltip. Browser screenshot review Additional discovery Tooltip data-state covers Switch, shared expansion heatspace extended to the menu: already with local packaging isolation state property, only this horizontal heatspace is shortened to 4 px, without changing the shared controller.
- The 109 is run in conjunction with Todo 132: The 6 item is single-tested by: 390 Chinese light/1200 English dark cover focus, long name, hot zone non-intersection, menu, switch state and non-lateral overflow.
- The root typecheck, lint, 0 errors / 41 warnings) is passed. Electron has both a create/rename case that is adapted to the menu and is obviously disoriented, without pretending to be running Electron; real phones shared-host/pro are waiting for verification. Linux is missing the Chinese text form, and the Chinese text instance DOM/interaction is passed, not claiming that the Chinese text physical visual acceptance is passed.
- The following is a list of the most commonly used methods of calculating the value of a data set. Review confirm only changes the operating layout/name submit boundary, no newstate source, permission, persistencefield or execute qualification judgments. `/tmp/pixcode-provider-settings-batch/header-options-*.png` `header-options-*.json`
