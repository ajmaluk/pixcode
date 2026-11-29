# Composer Model and Thinking Level Combined Entry

## Interaction

2026-11-13 acceptance: browser scenarios for the Popover, Provider hover expansion, and capsule search box pass 8/8 (macOS Electron / 390px mobile simulation, light/dark themes, Chinese/English). Desktop Composer integration regression passes 16/16, with artifacts at `packages/desktop/.e2e-artifacts/desktop-e2e-20261113-072002-565/`. A real development window verified search, clear, hover retaining focus, keyboard model selection, and thinking level operations. Full type check, E2E type check, Lint, architecture, and changed-file format checks pass; no Windows/Linux native UI or real mobile device acceptance was done.

The combined panel is carried by a `Popover` with dialog semantics; the title, search box, and thinking slider are ordinary controls, no longer Dropdown menu items. The model list uses listbox/option semantics, with focus movement confined to the list: Up/Down and Home/End move, Enter/Space confirms, and Tab enters or leaves the list. The search box's default background and border are transparent; hover and focus both show a `border-border` border, and the focus background stays transparent. The search box uses capsule rounding and keeps the existing height, search icon, and tertiary-color circular clear button. The search box's right edge aligns with the model row hover background's right edge, reusing the panel's 4px padding; the clear icon keeps about 6–8px of right spacing inside the input. Down arrow in the search box enters the first available result; typing, clearing, and mouse hover do not move focus. Opening the panel focuses the panel container by default and does not auto-raise the mobile keyboard. Escape and one outside click close it, and the existing Composer picker mutual exclusion and close-focus restoration are retained.

The Provider title row's hover and expanded states, Provider options, and model rows uniformly use `bg-menu-hover` without added opacity. Desktop Providers support hover-expanding an independent Popover; hover open/close does not change search focus; the mouse can cross the panel gap into the submenu and closes after leaving the title, submenu, and connecting area. After opening by click or ArrowRight, keyboard operation is available; narrow screens keep tap-to-enter and back. The Provider list likewise uses listbox/option, and switching still goes through the existing owner. The pointermove/pointerleave, stopPropagation, and focus-forwarding patches added for Dropdown focus grabbing in model rows, the search title, and the slider are deleted; the pending disable gate, IME composition protection, and native slider business constraints are retained.

```text
Popover open/close → existing Composer picker owner
Search term → local filtering → list focus navigation → click/Enter/Space → original model selection callback
Slider native input → original level callback; mouse hover changes only CSS background
```

The ordinary input box's model and Think use one entry. The entry shows no Provider prefix:

```text
[ GLM-5.3-Flash High ▾ ]  → [ GLM-5.3-Flash ▮ ] → [ model icon ▮ ]
```

The menu shows a Models section title using text-ui-sm and secondary text color; model names keep the base font size and capability tags stay as they are.

To the right of the title is a "Search models" input box. It performs case-insensitive substring matching on model display names within the current Provider only, ignoring leading/trailing spaces; an empty search shows all models, and no match shows a localized empty state. Filtering preserves catalog order, locked state, capability tags, and selected state, and does not change the selected model or thinking level. Closing the menu or switching Provider clears the search, and opening the menu on mobile does not auto-focus the input box.

The search row uses a lightweight menu style: the title on the left is small secondary text at regular weight, with a search icon on the right; the input area is 24px high, using small text on desktop and a safe input font size on mobile. The default background and border are transparent, and focus shows only a weak border; the whole row shows no menu-item selected background. When input is non-empty, a clear button appears as a hollow × inside a tertiary-gray solid circle, darkening slightly on hover; the browser's native search clear style is disabled. Clicking clear keeps input focus and the menu expanded, restores the full list, and does not change model selection.

2026-11-13 style acceptance: through CDP, the actually running desktop menu was inspected; after typing a model-name keyword, focus, the clear circle button, and its hover state were checked, and clicking clear restored the full list with the input still focused; the default background/border are transparent and focus uses the theme weak border; existing browser scenarios pass 8/8 under Electron/390px mobile simulation, light/dark themes, and Chinese/English. No real mobile device or Windows/Linux native visual acceptance was done.

The search term is held only by the current menu instance, results are derived from the current catalog, and nothing is persisted or requested remotely. A model row's mouse hover background is independent of keyboard focus: while the search box is focused the hover background still shows and recovers after the mouse leaves, without interrupting input or changing the current model; mouse clicks and arrow-key model selection follow the original paths, with no new hover-state copy. Typed text, spaces, and cursor keys do not trigger menu typeahead; Down arrow enters available results, Escape closes the menu, and Chinese IME confirmation does not trigger model selection. Selecting a result still uses the existing model selection callback.

```text
Search input → ComposerModelMenu local search term → current Provider catalog filter → existing model rows
Click result → existing onSelectModel / renderItems callback → Composer selection owner
```

Acceptance: desktop and 390px mobile layouts, light/dark themes, Chinese/English; verify case and spaces, empty state, clearing, locked items, keyboard selection, close/reopen, and search reset after Provider switching. Browser scenarios are in `composer-menu-dismiss.test.mjs`, and desktop integration assertions are in `conversation-session-v4-composer-toolbar.test.ts`; browser fixtures do not represent real remote transport acceptance.

2026-11-11: the browser scenarios above pass 8/8 in macOS Electron and mobile-simulated layouts, with artifacts at `packages/desktop/.e2e-artifacts/composer-menu-dismiss/`. Search reordering does not change input focus; Tab moves from the Provider button into the search box, and Down arrow enters results.

Desktop Composer integration regression passes 16/16 (`packages/desktop/.e2e-artifacts/desktop-e2e-20261111-093827-824/`), including search empty state, whitespace query restoring the list, and the existing model selection, level, picker mutual exclusion, and remote-control configuration gates. Full typecheck, E2E typecheck, lint, architecture, and changed-file format checks pass; no Windows/Linux native UI or real mobile device IME acceptance was done.

High uses secondary text color. The green bar is always a display inside the same button and does not respond to clicks separately; it shows intensity by the model's declared levels, with an empty slot for off or an invalid selection.

The model menu is center-aligned relative to the entry (`align="center"`), retaining viewport-edge avoidance.

The entry keeps its original `rounded-lg` rounded button style without a capsule shape. While the menu is expanded it keeps the theme hover gray background even after the pointer moves into the menu; after closing it returns to the ghost background. Before expanding, the button width is measured; during expansion the larger of the original width and an `8rem` minimum width is locked, avoiding "Select model" being truncated by a short model name or icon state; while expanded, the model and level are hidden and replaced by a centered Select model with no down arrow; after closing, the fixed width is released and the model, level, and original compression priority are restored. Width is captured only once before expansion and is not remeasured on level adjustment or model change.

When no model is selected, the entry shows "Select model" in secondary text color whether expanded or closed, without a thinking-level placeholder dash or green bar. With no model selected, the accessible name shows only the select-model copy without appending `· —`; after a model is selected, the button and accessible name show the model and valid level. The ordinary Tooltip always shows the action copy "Select model" and its shortcut, without repeating the model and level; while the menu is expanded the Tooltip is hidden, and guidance hints keep their original dedicated copy.

The Think slider uses a capsule track, discrete level dots, and a white circular thumb. Below the highest level, the selected track stays solid success green; only when the valid selection reaches the highest level does it show a right-to-left blue-to-green gradient (blue on the right, green on the left), with blue using the slider-specific variable --composer-thought-max-accent (blue-500), both themes keeping high saturation, and green using the success theme color; the gradient uses OKLCH shorter-hue interpolation, passing through green, cyan, and blue from left to right while keeping transition chroma and containing no purple. Leaving the highest level fades the gradient out over 200ms back to solid green; the toolbar vertical bar continues to use success green, and the unselected track and dots use theme neutral colors; off or an invalid level does not fill. The track stroke shows only in the unselected gray area: the stroke sits on the bottom layer, the gradient fill covers the stroke in the selected area, and it does not inset inside the stroke. The track is 24px high, the thumb 28px, and the hit area 32px high; each level corresponds to one dot positioned consistently with the native range's discrete index. The native range's keyboard, pointer, and touch behavior and existing focus protection are retained; only the visuals are customized.

On click or keyboard level adjustment, thumb position and gradient fill transition together with a 120ms ease-out. Dragging level by level keeps the same short transition so the thumb and gradient fill move smoothly in sync. Switching model, Provider, or level catalog resets only the visual layer, without cross-model tweening, rebuilding the native input, or moving focus. Under system prefers-reduced-motion, transitions are cancelled.

Popover structure: provider icon, name, access tag (arrow on the right) → divider → Models title and model list → divider → Effort title (text-ui-sm) and current level (base font size, same row left-aligned, mb-1 bottom spacing) → discrete slider. No lowest/highest level labels are shown and no space is retained for that row; desktop and mobile Web share this layout, and the slider's keyboard, pointer, and touch operation and accessible level text are unchanged. The manage-models entry and existing provider family connection methods remain reachable. Dividers in the main menu and provider submenu uniformly use border/50.

The Provider row shows, from the left, the current provider icon, name, and access-method tag, with the submenu arrow on the right and no Provider title. The icon reuses the logo and existing light/dark theme assets from the provider configuration, falling back to a generic model icon when there is no logo. In the provider submenu, the access-method tag immediately follows the name (8px spacing) and is not pushed to the row end; the current selection mark stays on the right, and Manage models is placed below the final divider; the combined popover bottom does not repeat this entry. With an empty catalog, the submenu can still be opened to enter model management. Other UIs using ModelConfigSelect keep their original layouts.

The access tag reuses the catalog's `labelBadge`: account plans show Personal/Team/Free, and API Key access shows API; it is generated from configuration access, not inferred from the name, and exposes no credentials.

The submenu uses a Portal to avoid parent-menu clipping. When lateral space is insufficient on narrow screens, the submenu may overlay the parent menu while avoiding the Provider trigger row, keeping a layer above the parent menu; Provider selection and model switching logic are unchanged.

Switching Provider immediately selects the first unlocked model in that group in catalog order, reusing the existing onSelectModel to update the Composer, with Think synced to a valid level by the existing model-switching logic; both unbound drafts and existing sessions keep the model popover open. Reselecting the current Provider retains its current available model. A Provider with no available model can still be browsed and configured but does not overwrite the current model, and Think is disabled. The slider selects cell by cell in the Option Spec's original order, without sorting or converting to a Token Budget. A single Off level hides the whole Effort area and divider; other single levels disable the slider but show the level; no model/no valid level creates no default selection. Selecting a level keeps the model popover open; while an existing session waits for ACK, model items, Provider, and the slider are disabled, and operation resumes in the original panel after ACK. Clicking outside or Escape collapses it. Desktop restores input focus after closing; mobile does not proactively raise the soft keyboard.

### Model Menu Closing

- For both drafts and existing sessions, confirming a model by click or keyboard keeps the menu open for further level adjustment; in an existing session, configuration controls, the entry, and shortcuts are disabled before ACK, without changing the model menu's open state. Locked models do not submit. The Provider catalog refresh phase follows the original menu behavior, and after entering session configuration submission it follows the ACK gate.
- The ordinary input box and the floating input box in a fullscreen plugin share the same menu open state. One click outside the menu closes it, including the area occupied by a plugin webview; that click only closes the menu and does not trigger the plugin operation underneath. Escape keeps its closing behavior.
- After the menu closes, the existing focus rules apply: desktop restores the input box, and mobile does not proactively raise the soft keyboard. Configuration is still submitted through the original Session command entry.

```text
Unbound draft selection → update draft → menu stays open
Existing session selection → retain model panel and disable configuration controls/send → configuration ACK → original panel resumes operation/send
Pointer outside menu → host menu outside interaction → menu open=false
Provider / Effort operation → original selection path → menu stays open
```

Outside-click regression cause: after Radix opens a modal menu it sets body pointer-events to none, but the plugin webview explicitly sets auto and keeps receiving clicks; events inside the guest do not bubble to the host document, so the menu never received the outside pointerdown. Electron event sampling confirmed that click executed the plugin button while the menu remained open. While the combined menu is open, a transparent pointer layer is provided above plugin pages and below the Composer and floating window, reusing Radix's outside-close logic and retaining toolbar menu cross-switching. That layer shares open with the menu and stores no extra state.

Regression verification: 47 menu component unit tests, 4 Electron webview / mobile-width iframe light/dark interaction tests, and 11 full desktop toolbar tests pass, covering staying open after model selection and then closing on one outside click. Browser candidates run through `node --test packages/ui/test/browser/manual-review/pending/composer-menu-dismiss.test.mjs`, with artifacts at `packages/desktop/.e2e-artifacts/composer-menu-dismiss/`. Windows/Linux native windows, real mobile devices, and remote-control connections are not covered; plugin resources use test pages and do not validate plugin installation or Agent handshake.

## Overall Compression Priority

useComposerToolbarFit uniformly measures all left/right controls and spacing, entering the next level only if a level still overflows:

1. Computer text collapses.
2. Mode text and arrow collapse.
3. Plan text collapses.
4. The combined entry's High and arrow are replaced by the green bar, with the model name fully retained.
5. The model name is replaced by the model icon, with the green bar retained.

There is no intermediate stage hiding the green bar, showing only the model name, or truncating the model name. Unrendered controls are skipped, and when width recovers they expand in reverse order; buttons do not remount due to compression, and an open menu, focus, and selection are not lost. The existing dedicated indicator and independent thinking control for Highspeed locked models keep their current behavior.

The Highspeed card locks only Provider/Model identity, not the same model's thinking level. An existing session submits the full configuration through the independent level dropdown and Ctrl+T, still confirmed by the CLI; it must not be swallowed early by the model-selection identity lock. While a configuration ACK is in flight, the independent level entry closes and is disabled, and shortcuts and sending follow the same gate. Desktop wide/narrow windows and mobile shared-host use the same rules. Configuration changes only later input and does not rewrite the frozen Selection of a running round or admitted queue.

## State and Boundaries

### Send Gate During Provider Connection Switching

A Provider connection switch starts at the click and covers account settings persistence, target Host configuration refresh, full model selection submission, and target display confirmation. `useComposerConnectionSwitch` is the sole owner of that pending state; the Composer receives only its projection for the send gate and builds no separate timeout or request queue. Closing the menu cannot end pending.

During switching, the send button, Enter, immediate send, and new-message enqueue entries must not submit the old provider; body text and attachments remain editable and are not cleared, and nothing is auto-resent. After success, the user sends again, pinning the new provider/model/options; failure ends the gate and retains the existing error notice, rollback, and retry behavior. Task/workspace switching or component unmount releases that input box's gate, and old results must not lock a new input box or rewrite a new task. Desktop and mobile Web share the same send gate.

The executing Active Model and the modelSelection snapshots of already admitted/queued messages are unchanged; stopping, queue consumption, and existing message recovery are unaffected by the gate. The gate blocks only new input not yet admitted.

```text
Click Provider → pending=true → refresh target configuration → confirm model and display → pending=false
                   └→ new submissions blocked, draft retained                    └→ new selection submittable
Running / queued → each frozen model snapshot continues executing
```

Regression scenario: same-name models across Providers, with a controlled suspension of the real catalog read; immediately click send and press Enter, verifying no sendText/new enqueue and draft retention; after release, send, and the message snapshot and actual request use the target Provider. Covers wide/narrow viewports, failure/unmount release, and existing running and queued messages not being rewritten. A real-device rapid plan-switch scenario needs refresh and send timing recorded.

### Model Selection in an Existing Session Takes Effect Immediately

In an existing session, the model auto-selected by switching Provider and manual model selection uniformly submit `switchModelConfig` carrying the full Provider, Model, and reasoningLevel. The CLI/runtime is the sole owner of the session model. Only after a successful ACK is that selection confirmed effective and the Composer updated; failure retains the old selection and shows an error. During switching, pending is shown and duplicate submission and sending are forbidden; an old receipt after task switching must not update the new task. A new unbound session still only edits the draft and creates no extra session.

While a configuration command waits for ACK, the current session retains the combined model menu and disables its model items, Provider, slider, and Ctrl+M/Ctrl+T; the independent level dropdown keeps its select-to-close behavior, retaining pending display and the send gate. The user must select again after confirmation; nothing is admitted and then silently discarded. Pending is owned by workspace/session and request identity: switching to B does not wait for A's configuration barrier, and returning to A still shows A's in-flight state; A's receipt can release only A's corresponding request and cannot confirm B's draft or lift B's gate. Running rounds and admitted queues still use their frozen Selection, and an already-submitted configuration command for the old session is not cancelled.

When an existing session is restored, body text, editor, and attachments continue to read the original draft; model selection is restored from the current Session snapshot and must not reuse an old model/level merely because the draft already has a mode. After A's configuration succeeds while away, the first snapshot on returning to A adopts the confirmed selection; if the command is still in flight on return, A's gate is retained and the current owner receives the ACK. New tasks and message-edit scopes retain their original configuration initialization semantics and do not rewrite running rounds or admitted queues.

Switching only the thinking level for the same model (including shortcuts) follows this submission path too: an existing session reuses the model configuration command and ordering barrier, passing the current Provider/Model and target level, and confirms the draft after a successful ACK. It must not change only the draft while later Feishu input keeps reading the old Session level. A level change does not rewrite the snapshots of the executing round or admitted queue. Regression verifies the Session persisted selection without sending from desktop, and confirms the actual request level by sending from Feishu; desktop and mobile use the same entry, and a new unbound session still only modifies the draft.

```text
Existing session model selection → configuration barrier → CLI CommandInbox serial admission → save Session Selection → ACK / projection
                                                        ├→ Composer confirms
                                                        └→ later Feishu input pins the new selection
Running / admitted queue → each frozen Submission / Active Model (not rewritten by configuration commands)
```

Model configuration affects only later new input. The executing request and subsequent tool rounds follow their own Active Model; the admitted queue follows each Submission, and consuming an old queue must not write back a newer session selection. The Bot carries `modelSelectionBasis` with input (the original Session Selection at read time), and the CLI checks Provider, Model, and reasoningLevel at admission. When the basis matches, the Host-resolved valid selection is retained; when it changes, the current Session Selection is pinned; that basis is not written into the admitted queue. A selection read asynchronously before switching must not overwrite an already-confirmed new session model. Desktop continuous and mobile replayable reuse the same command and owner, without adding a Bot model cache, input queue, or timeout sync.

Acceptance: after Start → account provider (same-name model), without clicking a model again or sending from desktop, send directly from Feishu and the actual request uses the account provider; with A running, A queued, and switching to B, new input B's request identities remain A/A/B respectively. Covers failure not changing values, same-value noop, cross-task old receipts, and desktop/mobile paths. Real Feishu verification and stand-in E2E evidence are recorded separately.

2026-11-03 verification: real Feishu Start → account provider same-name GLM-5.3 continuation passes, with the actual network request identity `account-provider-standard-api / GLM-5.3`; queue E2E auto drain and immediate send both retain the original submission model. CLI model configuration, input admission, gateway, and execution isolation regressions pass; real mobile devices and Windows/Linux were not tested.

```text
ModelSelectionView (supported models and levels)
                 ↓
Select Provider → current available model or first available model → existing onSelectModel → Composer draft
Combined popover → existing-session model selection submission and confirmation / new-session Composer draft editing
                                                     ↓ send
                                               Freeze Submission
```

The popover owns only open state and the browsed Provider; it copies no model or level state. It does not change request mapping, service protocols, the accepted queue, or realtime streams: desktop desktop-continuous and mobile web-remote-replayable continue to use their original paths. Ctrl+M opens the combined entry, and Ctrl+T retains level cycling.

## Verification

- Component interaction: Provider auto-selects an available model, skips locked models, reselects the current Provider, no available model, menu stays open after model selection, visual tags, discrete slider, single/invalid levels, inherited connection method, and manage entry.
- Layout: each compression level and reverse recovery, missing Computer/Plan, final icon + green bar; real browser desktop and mobile widths, light/dark themes.
- Desktop E2E: model and level changes still update the Composer; ordinary mode no longer renders an independent Think entry; the combined menu and Mode are mutually exclusive.

Verification for this change: 155 related unit tests in 7 files pass, and Desktop toolbar E2E covers Provider auto model selection and submenu model-management navigation; typecheck, lint (0 errors), and architecture:check --changed pass. A real desktop window confirmed three-level compression; browser component verification covered 320, 390, and 1200 pixels and light/dark themes, without running the mobile `/remote` real-device path.

## Focus During Level Adjustment

Real Desktop E2E observed that after level adjustment or model switching, the Host View briefly enters loading and the old implementation cleared the catalog with it, making the menu height flicker. Native `disabled` moves focus from the range back to the menu, after which arrow keys no longer adjust the level. The combined menu uses `aria-disabled` and event gating to pause interaction while retaining the same range node and focus; during an input reread on the same Host, the Hook retains only the revision/providers catalog display, not old resolution results such as effectiveSelection or preferredSelection; the Toolbar reads that catalog, the current selection still comes from the Composer draft, and submission still requires ready. Rapid switching continues to use generation/requestId against late overwrites. On Host switch, disable, or unavailability, the old catalog is discarded immediately without changing desktop continuous or mobile replayable boundaries; no timeout is used to restore focus. When the new catalog returns it updates in place. When no level is selected, the first cell position does not mean the user has selected; only an explicit change/keyboard release/pointer release submits.

This rule also covers Provider switching. A reread with a retained catalog does not disable the menu entry, avoiding button opacity flicker; first load, errors, unavailability, and runtime locking keep their original gates. Regression tests monitor the real DOM, requiring no empty frame in the model list during level, model, and Provider switching, no instantaneous entry disabling, and covering cross-Host cleanup and late responses in rapid switching.

Level dots: dots in the filled area use 30% white, consistent across both themes, without black dots; the unfilled area keeps its original gray. When the mouse approaches within 10px horizontally of a dot, it scales to 1.75x and becomes fully opaque with a 120ms ease-out, recovering after leaving. Touch and disabled states do not trigger hover; transitions are cancelled under reduced-motion settings. Dots are display only; the native range continues to receive clicks and drags.

Highest-level bubbles: the existing gradient and colors are retained, with 12 low-opacity white small dots overlaid inside the fill, sized 2–4px with 2.6–3.6s periods, drifting right-to-left with staggered phases and fading in and out. Bubbles are clipped inside the track, below the level dots and thumb, and receive no pointer events. Bubbles render only for an adjustable valid highest level; lowering the level, switching to a single/invalid model, or closing the menu removes them. Under prefers-reduced-motion, bubbles are hidden and animation is off; no Canvas, timers, or independent state are added.

Collapse after slider interaction: the native range's pointerdown must bubble to document so the Radix DismissableLayer clears its internal click marker; only click is prevented from triggering menu-item selection. After click or drag level adjustment, the first click outside the menu closes it without needing a second click. The disabled state still uses preventDefault to block level adjustment.

Menu open-state responsiveness: the width locked at open (at least 128px) applies only to the text state with sufficient space. The toolbar continues compressing by the existing priority Computer → mode → Plan → think → model icon; at the model-icon state, width and minimum-width limits are released, showing the model icon and thinking bar and hiding the centered select-model copy and down arrow. Widening restores the original open-state width and copy, keeping the same trigger button and menu instance without resetting options, focus, or open state. Desktop panel resize and mobile Web share this rule.

## E2E Coverage Review (2026-09-28)

This is an enhancement of existing CT cases at the presentation layer, adding no product semantics, provider requests, or independent candidate spec. Confirmed boundaries come from the interaction spec above and the user's requirements for the combined entry, one-click close, and icon + thinking bar.

- accepted: slider click and drag each start from the lowest level and explicitly change the target level; assert that both range and Composer config reach the target, after which one outside click closes and the selection does not revert.
- accepted: with the mouse outside the menu and the slider focused by keyboard, the open state narrows and then recovers, retaining the same button, menu, range node, and slider focus; model/Provider/level are not rewritten by resize; in the narrow state End still adjusts the level, with the thinking bar and config in sync; closing and reopening still shows icon + thinking bar.
- pruned: theme/language/all widths are not fully crossed with desktop E2E; shared CSS browser visual evidence is listed separately and does not count as mobile `/remote` real-device or native sidebar-drag coverage. The current E2E sets the toolbar container width to deterministically trigger a real ResizeObserver, without faking compact properties.
- Existing coverage retained: Provider auto model selection, model/Provider switching not clearing the catalog, Tooltip action copy, highest-level gradient and bubbles, mode menu mutual exclusion, model management, scope reset.

Impact surface: must-inspect is V4ComposerToolbar → ModelConfigSelect/ComposerModelMenu and useComposerToolbarFit; selection authority remains the Composer draft, and layout measurement only projects the DOM. AutomationEditView, OffPeakEditView, SubagentsSection, and workflow settings reuse ModelConfigSelect but have different persistence boundaries and do not enable composerOptions, so they are isolation boundaries; this change modifies no product code. Desktop continuous and mobile replayable are not involved. The current environment has no callable codegraph, so no graph-index depth-2 scan was executed; verification used current source call sites and existing cases, without claiming a completed codegraph impact scan; there are no new semantic graph nodes or owner relationships. CT's existing case-local fixtures are reused, with no new send or fixture requests.

Review result: the enhanced toolbar Electron E2E passes 11 tests, and case-local fixture validation, typecheck:e2e, full-repo typecheck, lint (62 existing warnings, 0 errors), and architecture check pass. The full-repo conversation coverage audit is blocked by two syntheticReason entries in the unmodified Highspeed card fixture inconsistent with the manifest (REQUEST_LEDGER_METADATA_MISMATCH), which does not count as a toolbar test failure for this change; Docker admission and real mobile remote-control validation were not executed.

## Effort Control Display by Level Count

Two or more levels use the discrete slider, including Off/On, Low/High, and Off/High; a single level shows the title and state text, and empty levels are hidden. Original values and catalog order are retained, and the control is not judged by translated text. The slider reuses the existing onValueChange, keyboard, pointer, and touch operation without maintaining a second selection state. An unselectable Provider forbids level adjustment; menu Escape and first-outside-click close rules are unchanged.

The following are historical verification records for the earlier two-state switch scheme; current display rules follow "unified display by level count".

Verification: components cover Off aliases, On aliases and reverse order, Low/High and Off/High still being sliders, single Off hidden and model-switch recovery; the existing Turbo I37 E2E assertions were extended for the two-state switch and config sync, and the combined level-selection helper was updated to be compatible with the switch and non-adjustable Off. Browser component verification covers both themes and mobile/desktop widths; no provider requests, fixtures, or runtime protocols are added.

Verification results for this round: 42 related component unit tests, 11 toolbar Electron E2E tests, and 3 Turbo Electron E2E tests pass; two themes × 390px touch / 1200px desktop browser verification of switch click, Space, one outside close, single Off hidden, and switch-back recovery passes. typecheck, typecheck:e2e, lint (0 errors), architecture check, and Turbo fixture check pass. Turbo cases explicitly add model candidates removed from the current default catalog and use the current catalog's disabled/enabled original values, avoiding dependence on historical default models and off original values.

The Effort current-level text reuses `RollingToolbarLabel`: on change it rolls upward and fades in/out over 200ms, animating only `{level}` while the title and slider positions stay as they are. First open plays no entrance, rapid consecutive level adjustments follow the current draft, and under reduced motion the text is replaced directly. The existing CT toolbar level-adjustment regression verifies text updates and menu/slider stability, without new state or submission paths.

Rolling verification: 28 component unit tests and the latest round of 11 toolbar Electron E2E tests pass; 390px / 1200px real-browser frame sampling confirms transform animation in normal mode and no animation under reduced motion, with final text consistent with the slider and focus retained. typecheck, typecheck:e2e, lint (62 existing warnings, 0 errors), and architecture check pass. Early regression runs had initial-level interference and menu positioning failures; finally the text assertions were merged into the original click/drag steps and the latest full toolbar regression passes.

Slider background transition: the solid success-green base stays unchanged, and the highest-level gradient uses a resident pseudo-element layer switching opacity between 0 and 1 with a 200ms ease-out; entering the highest level fades in, leaving fades out, and rapid reverse adjustment continues from the current opacity. Fill width and thumb position remain 120ms; bubbles keep the highest-level rules. Under reduced motion, the background transition is cancelled. The existing slider E2E verifies opacity at both ends and transition properties, and real-browser intermediate-frame sampling confirms the gradient no longer switches instantly.

Background transition verification: 11 toolbar Electron E2E tests pass; real-browser frame sampling in both themes confirms intermediate 0–1 opacity when entering/leaving the highest level and no intermediate frames under reduced motion. typecheck, typecheck:e2e, lint (62 existing warnings, 0 errors), and architecture check pass.

Effort slider title row: Effort and the current level on the left, and on the right the toolbar-shared ControlShortcutBadge shows the currently effective cycleThoughtLevel shortcut. The Toolbar's existing thoughtShortcutLabel is passed in without hard-coding Ctrl+T; when unbound, no empty keycap is shown. Two or more levels show both the slider and shortcut; a single level shows text only, without new shortcut handling or state.

Shortcut title-row verification: 29 component unit tests and the final 11 toolbar Electron E2E tests pass, including custom/empty binding, right alignment, and same-row geometry assertions. typecheck, typecheck:e2e, lint (62 existing warnings, 0 errors), and architecture check pass; no real mobile remote-control validation was added.

Mode entry animation regression: the V4 permission mode button restores the shared RollingToolbarLabel, reusing the 200ms upward roll and fade, no animation on first render, and reduced-motion rules. Plan's independent check, mode draft ownership, icon, colors, and responsive compression are unchanged. The cause was the Plan menu rewrite replacing the old ConfigSelect with an ordinary span, omitting the text animation.

Mode animation restoration verification: 5 mode component unit tests and 11 toolbar Electron E2E tests pass; real mode-switch sampling captures transform/opacity intermediate frames, verifying button node retention, text updates, and Plan's independent toggle. typecheck, typecheck:e2e, lint (62 existing warnings, 0 errors), and architecture check pass.

Combined entry open/close animation: with a model selected, opening/closing the menu performs a 200ms upward roll and fade between "model name + thinking level" and the centered Select model; first render does not play, and reduced motion switches directly. The animation only presents the existing open state, without maintaining a second selection or delaying open/close; the original button, open-state locked width, narrow-screen icon + thinking bar, focus, and one-outside-close rules are retained.

Open-state copy shows no arrow: Select model stays centered, the closed state keeps the original arrow and compression rules; the narrow-screen open state remains icon + thinking bar.

Combined entry open/close animation verification: 45 component unit tests and the final 11 toolbar Electron E2E tests pass, covering no open-state arrow, copy fitting, button identity, and locked-width/narrowing recovery. Real-browser sampling confirms opacity intermediate frames on both open and close and no intermediate frames under reduced motion; open width is at least 128px and closing restores content width. typecheck, typecheck:e2e, lint (62 existing warnings, 0 errors), and architecture check pass. Width assertions now measure the actual Select model copy, avoiding counting exiting text overflow as current copy truncation.

The Effort shortcut appearance reuses ControlHintTooltip's keycap: h-4, rounded-md, tooltip-tag background and text colors, text-ui-xs, and the platform-specific symbol font. The generic Kbd references an undefined muted token causing bare text, so it is no longer used in Effort; other Kbd entries are unchanged.

Shortcut style fix verification: 35 unit tests and 11 toolbar E2E tests pass; 390px screenshots in both themes confirm non-transparent keycap background, 16px height, and 6px radius, with Tooltip and Effort sharing the same appearance. typecheck, typecheck:e2e, lint (0 errors), and architecture check pass.

The provider submenu uses max-content content width, cancelling the fixed 224px; width is decided by the longest name + access tag + check reserve space, still constrained by Radix's available viewport width. On regular desktop, long names do not wrap due to fixed width; on narrow screens names may wrap when necessary, with the tag following the name and the check on the right; Portal and narrow-screen avoidance are retained.

Provider content width verification: 11 toolbar E2E tests pass; in a real browser the long name ZAPI (Chat Completions) displays on one line in a 1200px viewport with a natural submenu width of about 257px; 320/390px viewports wrap by available space without overflow. typecheck, typecheck:e2e, lint (0 errors), and architecture check pass.

Multi-model and window-drag boundaries: the combined main menu's outer layer does not scroll; Provider, Models title, dividers, and Effort do not shrink, and only the Models list shrinks with available height and scrolls vertically (keeping max-h-60). The main menu and provider submenu explicitly use app-region:no-drag so they keep receiving mouse events when covering the Electron top drag region. The root cause was the shared DropdownMenuContent's overflow-y-auto and default flex shrink making the whole menu scroll, plus the Portal menu lacking a no-drag hit declaration.

Scroll/drag verification: 11 Electron toolbar E2E tests pass, with actual computed styles verifying outer overflow-y:hidden, Models overflow-y:auto, and main/submenu app-region:no-drag. In a real browser with 42 models, scrolling 500px in 1200×720 and 390×360 viewports keeps outer scrollTop at 0, Provider/Effort coordinates unchanged, and Provider clickable. typecheck, typecheck:e2e, lint (0 errors), and architecture check pass; automation verifies Electron CSS and DOM mouse interaction, without executing OS-native window-drag hit testing.

## Menu Safe Margins and Provider Navigation (2026-09-29)

The main menu and provider submenu retain 12px viewport safe margins and no-drag. On wide screens the provider submenu frame aligns with the main menu top, with frames 4px apart; on collision, visibility takes priority. Provider highlight uses menu-hover/50. The provider list shrinks/scrolls independently, and Manage models is fixed.

Below 640px, the provider page shows inside the original menu with a localized back entry at the top, without stacking left/right layers. Menu page state is held solely by ComposerProviderMenu; it resets naturally after closing, back does not modify the model, and selecting a provider reuses the existing auto-model-selection path and returns to the model page. When the viewport widens, submenu navigation is restored. The model page still scrolls only Models, without changing desktop/remote data paths.

Verification plan: extend the existing manage-models E2E to check safe margins, alignment, and provider scroll styles; component-verify narrow-screen back and selection; real-browser-verify both themes, desktop/mobile widths, and long-list scrolling. Native window-drag hit testing and real mobile remote control are verified separately.

Verification for this round: 46 component tests pass; real Chrome in both themes at 320/390/1200px × 480px verifies 32 providers scrolling 500px, 12px margins, wide-screen top alignment/about 4px spacing, unchanged manage-entry coordinates, and narrow-screen back and selection success. Continuous mouse movement into the submenu scrolls normally; teleport-style automated hover triggers Radix leave/focus rules, and no timeout fallback was added on that basis. typecheck, lint (62 existing warnings/0 errors), architecture check, and typecheck:e2e pass. The final Electron toolbar E2E passes 11/11; geometry assertions wait for the menu entrance animation to complete before sampling, avoiding misjudging alignment from scale intermediate frames.

## GLM Highspeed Highest-Level Visuals

The special highest-level style is enabled only when the currently selected model's display name contains glm and contains highspeed or flashx (case-insensitive); it is not guessed from provider name or model value. The highest level goes blue → purple from left to right, keeping only the 0% blue and 100% purple stops with OKLab interpolation for a smooth transition. Ordinary models keep green → cyan → blue with green at low levels; low levels matching GLM Highspeed / FlashX use blue.

GLM Highspeed highest-level bubbles are fixed at 32 (ordinary: 12), with periods of about 0.8–1.2s, right-to-left, keeping 2–4px and at most 40% opacity; lowering the level removes bubbles, and reduced motion hides them. The existing 200ms gradient opacity transition and model-switch visual-layer reset are unchanged. Model name → derived visual variant → highest-level fill/bubbles, without new state, timers, or protocols.

Verification: components cover case, GLM only, Highspeed only, name vs. value distinction, level lowering, and switching; existing toolbar E2E verifies ordinary models do not enable the special effect, and the browser supplements Highspeed in both themes/narrow screens and reduced-motion.

Verification results: 50 component tests and 11 Electron toolbar E2E tests pass; Chrome in both themes × 390/1200px × default/reduced-motion verifies the green-purple gradient, 32 bubbles/0.8–1.2s, disappearance on level lowering, and ordinary models restoring 12 bubbles. typecheck, typecheck:e2e, lint (62 existing warnings, 0 errors), and architecture check pass. Real mobile remote control and Docker replay were not executed. The first Electron replay timed out on an existing slider keyboard level-lowering assertion and affected the next case; the final version reran in full at 11/11.

## Models Scroll Edge Mask

ScrollFadeViewport's 24px top/bottom fade mask is reused, applying only to the Models list. No overflow means no mask; at the top only the bottom edge fades, in the middle both edges fade, and at the bottom only the top edge fades. The shared component's scroll/ResizeObserver updates are reused, without new model state or timers. max-h-60, flex shrink, and the fixed Provider/Effort layout are retained; both themes and desktop and mobile Web share it.

Acceptance: the existing toolbar E2E temporarily shortens the real list viewport to verify top/middle/bottom masks and recovery after clearing constraints; shared component tests cover boundaries, and the browser verifies long lists and both themes.

Verification results: 52 component tests and 11 Electron toolbar E2E tests pass; real Chrome in both themes × 390/1200px verifies long-list computed masks of bottom at top, both in the middle, and top at bottom, with outer scrollTop always 0. typecheck, typecheck:e2e, lint (62 existing warnings, 0 errors), and architecture check pass. Real mobile remote control and Docker replay were not executed.

Color adjustment: the GLM Highspeed highest level finally uses a blue-500 → purple-500 OKLab gradient, removing the green start; the ordinary model gradient and all bubble parameters are unchanged. The browser checks the computed gradient's color space and endpoints in both themes and narrow screens. Blue-purple adjustment verification: Chrome in both themes × 390/1200px × default/reduced-motion passes; blue-purple endpoints, 32 bubbles, level lowering, and ordinary model switching are normal. typecheck, lint (0 errors), and architecture check pass; this change adjusts only CSS color values/interpolation, and the full Electron suite was not rerun.

GLM Highspeed ordinary levels and entry vertical bar: ordinary thinking-level fill uses blue-500; the highest level remains the blue-purple gradient with 32 fast bubbles. The entry vertical bar uniformly uses blue-500 in menu open/closed and icon-compressed states, with Off still an empty slot. Other models keep success green. The menu and entry reuse the same name determination (GLM + Highspeed or GLM + FlashX), without judging by provider or value and without added state. Blue base fill verification: 50 component tests pass; Chrome in both themes × 390/1200px × default/reduced-motion verifies ordinary-level fill and vertical bar are both blue-500, with the highest level and switching back to ordinary models normal. typecheck, typecheck:e2e, lint (0 errors), and architecture check pass. Electron toolbar E2E passes 11/11; real mobile remote control and Docker replay were not executed.

MR !2820 CR-01: when the model capability catalog is empty (levels=[]), the whole Effort area and its divider are hidden, the same as sole Off. Previously only sole Off was excluded, causing models without thinking capability to show a disabled empty slider. Fix boundary: review source 71f5ed4731; only ComposerModelMenu and its tests/spec; the old graph has 66 affected files / 470 impacted nodes and is not treated as the current graph snapshot after editing.

CR-01 refresh boundary: the not-ready catalog state with an existing model selection but groups=[] retains the disabled slider to maintain focus; only when the catalog already contains the model with levels=[] does it definitely mean no thinking capability and hide. Derivation from the input catalog continues, without new caches or timers. CR-01 verification: new tests first reproduced the empty Effort; after the fix, 51 component tests, 11 Electron toolbar E2E tests, typecheck, lint (62 existing warnings, 0 errors), and architecture check pass. Real Chrome at 390/1200px verifies no-capability hiding and normal model selection. Remote fetch was not executed twice due to automatic approval timeouts, and nothing has been committed/pushed or marked Ready; the current old graph snapshot is not evidence of post-fix impact surface.

## Team Entries in the Composer Provider List (2026-10-08)

The main menu's "Provider → Models → Effort" layout is retained without a connection-method row. The provider submenu shows, in order under the same brand, the personal Coding Plan and specific teams: `account provider [Individual]`, `account provider [Team Name 1]`, `account provider [Team Name 2]`; after the team block, a weak divider separates the original API provider list. Start Plan and API rows keep their existing behavior, without merging brands or APIs. The main menu top shows the current brand and current personal/team tag.

Team entries come from subscribed products in the existing enterprise pricing, using real organization names, with identity including family/productId/organizationId/projectId; incomplete identity or a missing organization name creates no entry, and same-name different identities must not be deduplicated. An unselected team's unknown quota does not mean not purchased; entries follow the purchased catalog, and execution models are validated after selection.

```text
Click personal/team row → root settings save full identity → existing Provider refresh → target Host available models
                                                        ↓
             Retain available same-name model, otherwise first available model → Composer model owner → check/title
Failure → restore original settings and sync → retain original model and show retryable error
```

Exception: reselecting an already-effective connection does not save or sync; see "Reselecting an already-effective plan connection" below.

Shared settings are the sole source of plan identity, and the Composer still holds model selection. Multiple team rows are a catalog projection and create no Provider or extra runtime. During sync, duplicate provider, model, and Effort operations are disabled and the main menu stays open; the new menu identity is adopted only after full sync. Async results are bound to Host and workspaceIdentity.trim() || workspacePath; the remote side must compare root/target Provider connectionKey to avoid an old team's same-name model being misjudged as success. API selection does not write plan settings. Closing the menu and narrow-screen back do not modify the model; existing narrow-screen back navigation, theme tokens, and internationalization are used. Desktop continuous and mobile replayable message paths are unchanged.

Acceptance covers personal/multiple team rows and tags, team identity deduplication, unchanged API order, switching same-name models, failure rollback, repeated selection, expired Host results, and narrow-screen navigation; desktop E2E verifies personal→team→personal, persisted identity, check, and title. Real account authentication and other platforms' real-device validation are reported separately.

Verification record: 93 tests in 8 related unit test files pass, covering multi-team same-model checks, unselected-team unknown, Agent format filtering, narrow-screen back, failure recovery, and old Host results. macOS Electron CTP-02 and CTP-20 pass; the final CTP-20 passes again, fully checking product/org/project and the main-row tag. typecheck, lint (63 existing warnings, 0 errors), architecture:check, and diff check pass. E2E uses an isolated mock account; real account requests, Windows/Linux, and real mobile remote control are not yet verified.

Connection-switch regression fix (2026-10-08): same-name models for personal/team under the same account family are mapped by the existing Effective Selection resolver retaining valid reasoning options, without calling ordinary model selection to rebuild intent. The original implementation's repeated model selection cleared reasoning and, because input changed, reread the catalog, making Effort briefly disappear and then show "—". When the target has no same-name model, the original model-selection flow still applies; no default highest level, extra level memory, or delay logic is introduced. Desktop replay reproduced high→empty; after the fix, personal→team→personal retains high, with DOM sampling throughout switching checking level, candidate levels, and control presence; 87 related unit tests pass.

Connection-switch loading: the provider main row reuses connectionSwitch.pending and shows a loading icon in the original right arrow's fixed size-4 slot, without new rows or overlays and without a minimum display time. The existing selected name, model, and thinking level are retained; the main row is marked aria-busy and continues to disable repeated switching, model, and level operations. Success/failure both end loading by the actual sync result, and failure keeps the retryable error. Desktop and narrow screens share the state; the loading label uses the existing common.loading internationalization, and the icon follows motion-reduce.

Team availability: when a pricing project explicitly has apiKeyStatus=unavailable, the corresponding row is hidden (when the project provides no status, it inherits the product status), without rendering a disabled item; unknown still discovers by purchased full identity. When all teams in the loaded catalog are unavailable, it must not fall back to a generic Team row; only when the catalog has not arrived is the current executable team's original entry retained.

Verification for this change: 52 related unit tests pass, and macOS Electron CTP-20 in the same scenario verifies the loading lifecycle, unavailable-team hiding, and bidirectional-switch level retention; run logs confirm the hidden project returns "No valid team plan authorization record". typecheck, lint (63 existing warnings, 0 errors), architecture:check, and diff check pass. Mobile narrow-screen loading and failure recovery have component coverage; real mobile devices and Windows/Linux were not tested.

### 2026-10-08: Active Model Selection During Resolution Loses Thinking

After level adjustment changes the Selection input, read state temporarily becomes loading; the menu retains the same Host's catalog, but draft model-selection handling reads only the ready view, so actively selecting a model in that window writes a Selection missing reasoningLevel and permanently shows "—". Active model-selection completion must reuse loading.catalog; that catalog is used only to construct new intent, not as proof of effectiveSelection or submission readiness. The catalog is not retained across Hosts. Regression covers suspending resolution after level adjustment and then selecting a model, plus continuous operation in the real desktop menu.

Personal → ordinary API → team: when a team is not activated it is not in the old Renderer candidate catalog. The target catalog returned by connection sync already contains team models, but the ordinary model-selection callback still closure-captures the old API catalog, so completion fails. Connection switching should construct the complete model selection from the synced target catalog, passing reasoningLevel atomically with model identity to the draft owner; it must not split into selecting the model first and then adjusting thinking, nor wait for an arbitrary delay. Direct personal/team same-name mapping continues to retain the existing level.

Provider list horizontal-boundary regression (2026-10-12): personal, team, and API lists allow vertical scrolling only. The plan/API divider inside the list does not use the menu root container's negative horizontal margins; otherwise the divider crosses the right boundary by 4px and `overflow-y-auto` computes horizontal overflow as auto, showing a horizontal scrollbar. Only that divider's horizontal margins are overridden, without changing global dividers or connection pending. Electron samples the full personal→team→personal process on wide/narrow screens in both themes; all mounted lists satisfy `scrollWidth <= clientWidth`, and vertical scrolling remains usable.

### Connection Loading Scope (2026-10-08)

Personal→team, team→personal, personal→ordinary API→team, and team→ordinary API→personal provider connection switches all enter the same connectionSwitch pending lifecycle; ordinary API no longer bypasses that owner. API still does not write plan settings and only reads the target Host model catalog and writes the selection. Selecting a model or adjusting thinking within the same connection shows no connection loading and sets no minimum display time. E2E separately checks the two loading segments through API and reuses the direct personal/team switch regression.

Flicker cause: connection RPC completion and Renderer Selection resolution return are two events; previously loading ended as soon as the RPC returned, exposing mixed frames of new configuration and old catalog. Pending must continue until the target selection is displayed in the ready View; meanwhile ModelConfigSelect fixes the previous complete menu display, retaining the current owner's pending/error. After completion the new display is adopted at once; errors/unavailability release the wait, without timeouts or minimum animation durations. That snapshot is display-only and cannot participate in submission.

Verification: 129 related unit tests and 4 macOS Electron cases pass; bidirectional API transit each has 2 loadings, with 41 DOM samples during loading and unchanged model list and thinking control display. typecheck, lint (63 existing warnings, 0 errors), architecture, and diff check pass. Mobile Web shares components and the state owner; real mobile devices and Windows/Linux were not tested; continuous/replayable message paths were not modified.

### Supplemental Plan Item Internationalization Fix (2026-10-08)

After a team is activated, the personal plan may not be in the target Host's executable model catalog, and the Composer supplements its entry from root ProviderSettings; that projection path originally did not pass the group label and fell back to English Individual. The ordinary catalog and supplemental catalog must reuse the same label generated by the current intl, localized per locale (English: Individual), while real team names are not translated. Desktop and mobile Web share the projection; plan, model, connection, and level state are unchanged.

### MR !2820 Same-Name Connection Wait Verification (2026-10-08)

CR-01 at review baseline `8f7a638cc4` assumes the toolbar always reads the raw draft provider. The actual path is raw `composerDraft.modelSelection` → Host `resolveEffectiveModelSelection` → `useDraftConfigControl.draftConfig` → toolbar encoded value → connection switch presentation confirmation. Same-name personal/team switching does not rewrite the raw intent; the ready View maps to the current account provider and retains valid reasoning, so the target encoded value can end pending. Persisted intent and effective display selection must not be conflated into one layer, and the raw provider must not be used as the presentation completion condition.

Parameterized regression uses the real effective-selection resolver, retaining same-name models and old provider candidates on both sides, covering personal→team→personal and team→personal→team. With `waitForPresentation` enabled, it asserts each pending ends, high is retained, ordinary model selection is not called, and the second connection command is reachable. CTP-20 uses `GLM-5.3` shared by both sides; `glm-personal-e2e`/`glm-team-e2e` in the usage mock are usage report names, not model candidate catalog entries. This verification only adds regression evidence and modifies no production state machine; desktop E2E account precondition readiness remains a separate unverified item.

Fix-cycle snapshot boundary: review source is `8f7a638cc4`; this change modifies only connection switch unit tests and this spec. The old graph has 191 affected files / 489 impacted nodes / 0 related tests / 239 test gaps, with scope including nodes outside this MR diff; after editing it is not treated as a new snapshot or verified impact surface.

### Unified Display by Level Count

Two or more levels uniformly use the discrete slider, including Off/On two-state; a single level (on or off) shows only the title and current value, without a slider, switch, or level-adjustment shortcut. An empty capability catalog still hides the area, and loading retains the existing focus protection. Model catalog original values and order and existing keyboard/pointer/touch behavior are retained, with desktop and mobile Web sharing the layout. This rule replaces the earlier two-state switch and hide-only-when-off rules in this document.

### Composer Unavailable Provider Filtering

The Composer takes ProviderSettingsView's accountState.availability as the availability source: non-team Providers such as personal and API that are explicitly unavailable are hidden, while unknown or no-state-yet are retained. Teams share a Provider ID, and their availability describes only the current connection selection; when the current team is explicitly unavailable, only the team row matching the current full product/org/project identity is hidden, other teams continue to be judged by their own apiKeyStatus, and unknown is retained. When the model catalog lacks a team Provider, other teams may still be supplemented from settings and purchased records, but the confirmed-unavailable current team or a generic Team row must not be supplemented back. Settings-page details remain visible. Desktop and mobile share this projection, without new requests, timeouts, or state caches.

Connection-sync failure rollback must verify the brand, version, and connection identity written by this operation; when another window has rewritten the brand or version, the old request must not restore the global brand or overwrite the new connection.

### Not Logged In and Empty Configuration

When not logged in but an API Provider exists, the Composer selects API and models normally; team catalog OAuth errors must not pollute the API menu. When account state is explicitly not logged in, the authenticated team catalog is not requested. When configuration loading completes with no selectable Provider, clicking the model button goes directly to Provider settings without expanding an empty menu. Connection-switch errors show in the Provider selection area, and model loading errors stay in the model area; normal not-logged-in and empty-configuration states show no errors.

### Connection Concurrency, Authenticated Catalog, and Presentation Terminal States (2026-10-12)

- The sole owner of connection settings is SettingService. Both submission and failure rollback use update(patch, expectedAccountSettings) to compare family, the full connection mapping, and the existing providerFamilyDomainUpdatedAt operation version inside the write lock. A missing persisted version compares as 0; all full connection-mapping writes must provide the expected family, full mapping, and operation version, and SettingService rejects writes missing a version and increments the version on successful commit. The settings page, OAuth initialization/return, invalidation suggestions, and Host Provisioning submission/rollback use the same admission rules. Ordinary settings patches keep their original contract. A CAS conflict fails explicitly without automatic retry, and the user may select again. On rollback conflict, the new settings are retained and no recovery catalog is published; another operation reselecting the same connection must also be protected by version comparison.
- The team catalog is isolated by service, family, account, and login session. Ordinary menu closing may retain a same-identity snapshot; logout, account change, or family change immediately hides the old snapshot, and late requests must not republish the old catalog. The team usage source cache is likewise bound to service, family, userId, and authSessionSeq; logout clears sources and hides old quotas before Provider refresh and disables team entitlement queries. Late entitlement responses are not written to shared/local caches.
- Presentation receipts continue to judge ownership by target catalog revision; a retained old ready is not this operation's receipt, and loading or an old snapshot below the target revision keeps pending. This operation's ready is a terminal state: matching succeeds, mismatching fails and releases the operation lock; error/unavailable likewise fail. A presentation refresh failure with an existing ready still retains the old catalog but must simultaneously publish a failure receipt bound to the current service/input and event revision; a target-revision failure releases the connection lock, while old-revision or old-owner failures must not terminate a new operation. Each connection operation explicitly requests the current presentation owner to reread by current input, reusing its request sequence to isolate late returns; a same-revision retry without events still obtains an independent terminal state, and a successful reread clears the failure receipt. The retryable notice is reused, and after failure the current connection may be reselected, without added timeouts.

```mermaid
flowchart LR
  A[User selects] --> B[SettingService in-lock CAS]
  B -->|conflict| F[Fail and allow retry]
  B -->|success| C[Provider sync]
  C --> D[Presentation receipt]
  D -->|ready matches| E[Complete]
  D -->|ready mismatch or error/unavailable| F
  C -->|failure| G[CAS rollback]
  G -->|conflict| H[Retain new settings]
  I[Logout or identity change] --> J[Isolate old catalog and late responses]
```

Regression covers two deferred requests reading then writing, concurrent writes after rollback checks, the later request's sync failure, retry after ready mismatch, logged-in team catalog to logout, and late pricing during logout. Desktop and mobile share hooks and owners, without changing continuous/replayable transport.

FlashX animation scope (2026-10-12): GLM + FlashX reuses GLM + Highspeed's blue ordinary levels/entry vertical bar, highest-level blue-purple OKLab gradient, and 32 fast bubbles. FlashX alone, ordinary GLM, and other brands' Highspeed do not enable it; matching is case-insensitive and reads only the display name. Level lowering, switching back to ordinary models, and reduced motion follow the existing rules.

FlashX verification: new GLM FlashX case tests first reproduced 12 bubbles; after the fix, 4,625 related affected tests pass. macOS Electron replayed GLM FlashX, GLM Highspeed, and ordinary models separately, 3/3 passing, verifying 32/12 bubbles, fast periods, gradients, entry marks, and exit on level lowering. Named models are provided through formal Personal Config test data without sending model requests; the first round still uses recorded fixtures. FlashX evidence directory: `packages/desktop/.e2e-artifacts/desktop-e2e-20261012-094941-814/`. typecheck, typecheck:e2e, lint, and architecture check pass; real mobile devices and Windows/Linux were not verified this time.

Presentation-read consumer isolation (MR review): an explicit refresh returns a ready or superseded receipt; reads superseded by a new request or new input from the same owner must not decide the connection terminal state whether they succeed or fail. A current request failure still rejects and publishes a failure receipt. The Composer settles only after the reread ends, by the current presentation state and target revision/selection. After an OAuth session succeeds, connection-domain initialization is an independent auxiliary step; a CAS conflict retains the concurrent new settings, records the initialization failure separately, and continues Provider refresh and login-success marking without automatically retrying initialization.

After an OAuth connection-initialization conflict, automatic connection correction is no longer executed: that login operation loses automatic write eligibility and only reads the latest App settings snapshot and refreshes Provider facts, then completes login-success marking. The new version must not be reread to regain CAS write eligibility for the old login operation; normal initialization still executes the existing automatic selection flow.

### Reselecting an Already-Effective Plan Connection (2026-11-05)

Problem: in an SSH workspace, performing "personal plan → ordinary API → the same personal plan" takes 1.5–8 seconds on each switch back (ZCT-2118278184274395136). Ordinary API does not write plan settings, so on switch-back the shared settings still hold this connection. The original flow still saved unconditionally:

1. The operation version is incremented even when the value is the same.
2. That write uses the `account-settings` trigger to push a round of Provisioning to all online remotes.
3. After saving, it waits for that push round to complete on the remote, then refreshes the target Host and verifies (see "Waiting for Remote Delivery Result After Saving" below).

In the user log, 5 switch-backs each triggered a round of remote sync, each taking 1.4–5.5 seconds.

Rule: after a plan row is clicked, the connection owner `useComposerConnectionSwitch` first determines whether this connection is already effective. It counts as effective only when all three conditions hold:

1. The shared settings' `providerFamilyDomain` equals that row's brand, and the saved connection identity for that brand is the same as that row (compared with `composerConnectionKey`).
2. The root Host first refreshes ProviderSettings to obtain the `connectionKey` resolved from the current shared settings. For a remote workspace: that Provider's `connectionKey` in the target Host's current ProviderSettings (read-only, no refresh) is the same. For a local workspace the target is the root Host, and the refreshed catalog already corresponds to the current settings, so no comparison is made.
3. In the target Host's current model catalog, that Provider has available models.

When effective, settings are not saved, Provisioning is not triggered, and the target Host is not refreshed; models are selected directly from the target Host's current catalog. Before model selection, the Renderer's shared settings snapshot is reread once. Subsequent model selection, presentation receipts, and the send gate are the same as the original flow. If any condition fails, the original "save → sync → verify" flow runs. When the remote has not synced yet, that save also handles re-pushing.

The root Host must refresh and cannot only read cache (CR-01): the root Host's account snapshot is not necessarily resolved from the current settings.

- After the same window writes settings, the root Host's account refresh is asynchronous and includes entitlement queries.
- Each window has its own Window Host. When another window writes settings, this window's Host receives no settings-update event, so its account snapshot does not refresh.

In that case both the root and target caches may remain on the old team. They are equal, but neither reflects the current settings. Two teams share a Provider ID, and the old team catalog also has models. Comparing only the two caches would treat "not switched" as "already effective", select models from the old team catalog, and show no UI error. Refresh returns a round that starts after the request, so the root Host's identity necessarily comes from the current settings. The target Host still only reads cache: the slow part is waiting for remote Provisioning, not the root Host refresh.

The Renderer shared settings snapshot must also be reread: the original flow refreshes it through the save-time `update`, while the fast path does not save. The Composer's check and connection label read that snapshot. When another window writes settings, it still holds the old value; without rereading it would show the old team.

```text
Click plan row
  ├ settings identity same
  │     → root Host refresh (from current settings)
  │     ├ target connectionKey matches root (local: no comparison) + has available models
  │     │     → reread shared settings snapshot → target Host current catalog → select model → presentation receipt
  │     └ otherwise ↓
  └ other cases
        → save settings (CAS) → root refresh → remote: wait for Provisioning lane result → target refresh → verify
        → select model → presentation receipt
```

Accepted behavior changes:

- When reselecting an already-effective connection, only the root Host is refreshed (account source, entitlements, and Builtin configuration, the same as the root Host refresh in the original flow); the target Host is not refreshed and remote Provisioning is not awaited. If the target Host's entitlements happen to be invalid, the target Environment validates at send time and errors, consistent with ordinary API and "send without switching". If the root Host refresh fails, this switch reports a retryable error, the same as the original flow.
- Reselection also no longer re-pushes personal Provider configuration and credentials incidentally. They remain handled by the `personal-config` / `credential` triggers and retries on the data sync page.

Unchanged parts: the sync cost of truly changing identity (personal ↔ team, between teams) is unchanged. Switching connections on the settings page does not go through this owner and is unaffected. When two windows switch the same brand simultaneously, the final identity still follows the shared settings. When another window has already switched to a team, clicking that team row in this window also takes effect by the shared settings.

Acceptance: CTP-32 (`docs/testing/coding-plan-team-e2e-cases.md`). Performing "personal → ordinary API → personal" and "team → ordinary API → same team", after switching back `providerFamilyDomainUpdatedAt` and the connection mapping are unchanged, the model returns to the plan Provider, the thinking level is complete, and there are no errors. CTP-33: simulate another window changing team A to team B with this window's Host unrefreshed; clicking the team B row in the Composer changes the root Host's `connectionKey` to team B, the connection label shows team B, the settings version is unchanged, and there are no errors. Same-connection retries in CTP-28/29/31 and cross-identity switching in CTP-22 regress under their original assertions. Remote workspaces are covered by RPR-01 (`docs/conversation-session-case-catalog.md`): switching back to an already-effective connection has no `account-settings` sync; when the remote is unsynced it falls back to the original flow and re-pushes once.

### Waiting for Remote Delivery Result After Saving (2026-11-16)

Problem: in an SSH workspace, switching plan connections in the Composer (for example team → personal) intermittently or repeatedly reports "Failed to switch connection" and rolls back to the original connection (ZCT-2121942668678008832).

Root cause: post-save verification depends on timing, not on results.

1. Saving settings only has the root Host send an `account-settings` notification to Main. Main's Provisioning lane executes delivery asynchronously. When the lane is executing the previous round, this one is queued as a trailing round.
2. The connection owner does not wait for delivery and immediately refreshes the target Host. The target Host's refresh only reads the remote's current settings file. It does not know a delivery round is still in flight and does not wait for it.
3. While the remote still has the old connection, the `connectionKey` comparison fails, throwing `Target connection has not synchronized`, followed by rollback. Rollback queues another delivery round. When the user retries immediately, the lane is still executing the rollback round and this attempt queues behind it, so failures repeat.

Rule: after saving a connection for a remote workspace, first wait for the Main lane's execution result, then refresh the target Host and verify.

- Waiting uses the root Host's `providerProvisioningStatusService.getStatus({ sourceServerId, waitForIdle: true })`. The data sync page uses the same API. It is read-only and does not advance generation or trigger delivery.
- Ordering is guaranteed: after settings are written, the root Host synchronously sends the `account-settings` notification before `update` returns. The wait request is sent afterward from the same Host through the same message channel to Main, so Main necessarily advances generation before handling the wait. `waitForIdle` waits until the current drain ends, including trailing rounds.
- When the result is `failed`, it is handled as a switch failure through the original rollback. The error carries the lane's `errorCode` to distinguish "delivery failed" from "delivery succeeded but identity mismatches".
- When the result succeeds, the remote apply has already refreshed the account source and registry before returning. Refreshing the target Host then reads this delivery's connection. The `connectionKey` comparison is retained: another window may have changed settings in the meantime.
- The following cases do not wait and keep original behavior: no lane service (Web, mobile remote control), no `sourceServerId` in the workspace identity (old format, Direct URL Server), the lane returns "no lane", and recovery sync during rollback (`restoring`).
- No timeout is added. When remote apply hangs, loading continues until the connection closes (`ConnectionClosed`) or the component unmounts. This matches the data sync page's "syncing" semantics.

```text
Before fix: update ─▶ Host notifies Main (async delivery)
        base.refresh ─▶ target.refresh ─▶ remote reads file: delivery may not have arrived ✗ → rollback
After fix: update ─▶ Host notifies Main: generation+1, drain starts
        base.refresh ─▶ getStatus(waitForIdle) ─▶ drain ends (including trailing rounds)
          ├ failed  → switch failure (with errorCode) → original rollback
          └ success → target.refresh ─▶ remote already has new connection → verify ✓
```

Accepted behavior changes:

- Cross-identity switch loading includes the whole delivery round's time. When the lane is busy, it also includes trailing rounds.
- When the remote returns failures such as `rollback_failed` but the remote settings happen to already hold the new connection, cases previously possibly judged successful are now judged failed and rolled back.
- Connection disconnect or reconnect during switching: the wait returns as the drain ends, then errors through the `connectionKey` comparison or the lane failure result.

Acceptance: RPR-02 (`docs/conversation-session-case-catalog.md`). Remote account-mock requests are slowed through a delay proxy: the settings page changes the connection to a team, and after the remote writes the team it is still slowly refreshing; at that point personal is clicked in the Composer. Before the fix it reports "Failed to switch connection" and rolls back; after the fix there are no errors, both local and remote are personal, and the last `account-settings` delivery is `applied`. RPR-01 and CTP-22/28/29/31/32/33 regress under their original assertions.

Verification (2026-11-16): RPR-02 failed before the fix and passed twice consecutively after, and RPR-01 regression passes (evidence in the case catalog). On local Electron, CTP-22 bidirectional, CTP-28, CTP-32 bidirectional, and CTP-33 pass (`packages/desktop/.e2e-artifacts/zct2121-ctp-regression/`). CTP-29/31 fail in the preparation stage (`chat-model-select-trigger: not-started`), with the same failure signature after swapping back to the pre-fix hook (`packages/desktop/.e2e-artifacts/zct2121-ctp-baseline/`); this is an existing issue and was not handled.

### Old CLI Attachment Input Compatibility

When Bot attachment input goes through legacy `session/send`, `modelSelectionBasis` is concurrency protection at admission and cannot be stripped as an optional compatibility field. When an old CLI rejects that field with structured `unrecognized_keys`, the Host returns the stable `ModelSelectionBasisUnsupportedError`, and the Bot shows a Chinese/English notice that the target CLI needs upgrading. Even if other optional fields are rejected at the same time, there is no degraded retry; errors other than unknown fields follow the original handling. Attachments, selection, and execution constraints are retained, without automatic resending or Worker restart, and running rounds or admitted queues are not modified. After upgrading, the user retries manually.
