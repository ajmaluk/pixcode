# Todo 141: Modeledit Dialog layout aligned with high-configuration experience

state: Completed (implemented and reviewed after user re-authorization of 2026-09-12) The following decision was re-taken on existing editors, without the direct merge product branch code.

## Source and boundary

- The `origin/feat/model-config-ux` (`20648a44f9`, product implementation `7d581b31e6`) is controlled with the local `ff9a8463e0`.
- The changes in visual and interaction permissions on the current editor do not cover the file. The product line is based on old editors, and still includes internal card layers, output types, MFJS, and different checkbox color/assist function semantics; these are not adopted.
- This Todo is implemented to replace the Todo 134's field position, smart switch position and bottom button layout; the draft, coverage, manual validation and async protection of the Todo 134 continue to be effective.
- Only add/edit modeldialog, without extending the Provider page, model selection menu, underlying configuration type, model request, account sync and data migration.

## The final layout

| Regional                                  | Content and order                                                                                                                                 |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| The title is a separate line below        | Smart configuration name, query number, switch aligned to the left side, using narrow internal spacing of the product branch                      |
| default form                              | Model ID, context window, maximum output token                                                                                                    |
| High-level configuration, default folding | The input type, modelcapability, logic configuration group                                                                                        |
| The Configuration Group                   | **Rational ranking, adjacent to the map of the rational parameters, placed in the same group**; not decentralized, not added to the card's margin |
| Left side bottom                          | Reset form: smaller, lower-line text button                                                                                                       |
| Right side of the bottom                  | cancel, save, save main button                                                                                                                    |

- The page text is unified as a class table of logic, with the table of instructions remaining from low to high; edit is the ordered class list of modelsupport, not the sessioncurrent class. The English language uses Reasoning levels.
- High-level entry points use the high-level configuration / Advanced settings interface.
- Keep current without the internal layers of the card layout; do not restore the boundaries, background and additional internal margins.
- The interval between fields is adjusted to 16 px; the label and input box are adjusted to 4 px; the same field inoption interval is maintained as it is. 16 px is the explicit requirement of this round, regardless of whether the product code has been fully implemented. 24
- Keep the outer dialog, fixed headings and bottom, rolling only in the form; narrow screens allow reasonable switching, and cannot squeeze operations or horizontal overflow.

## Control and interaction

- All input types display the check box indicators, including text; text is always check and cannot be canceled, with the lock instructions retained. Images, videos, and PDFs are available through currenteditcapability.
- modelcapabilitycontinue using existing column tabs. Reuse existing instruction styles, without changing colors or external auxiliary semantics, and without embedding a second interactive checkbox.
- The high-level entry point is only suspended when the bottom of the display is changed, moving transparently, and keeping the keypad visible; the arrow direction changes with the state.
- Add content to unfold/start with dimming and dimming animations, prioritizing replicating existing component capability; animations cannot cause content, cover margins or error focuses are not visible.
- Open/reset only changes the display, does not lose draft and reasoning levels, does not triggersave, restart or additional configurationquery. The normal disorientation submission still follows the existing behavior.
- When closedialog reopens, default high-level configuration is activated.

## The behaviour of the retainer is connected to the necessary connection

1. Add and edit the same view; retain the already ID read-only rule, initial focus, input method processing, technical input properties and drag exclusion.
2. The restore form is simply renamed and styled, and continues to use the existing restoredraft logic: restore the entire editable draft, keep the model ID independently enabled, do not save immediately, or restore the value until it is opened.
3. Basic and advanced are in the same draft, save the same. High-level folding does not skip validation; output types and MFJS do not return to page, draft and invisible mandatory validation, along existing manually editable schema boundaries.
4. Structured error positioning by new location: Logic ranking and Logic parameters mapping error automatically unfolds and focuses on the corresponding controls; the maximum outputerror positioning base field, no longer trigger advanced unfolds. The same error can still be located after the manual boot.
5. The default folding component of the product does not have access to the localerror automatic unfolding mechanism, and cannot be directly replaced; unfolding animation must be coordinated with focusing time, without using arbitrary time delays.
6. During save, continue to lock edit, and the smart switch to the heading area must also be disabled; retain save feedback and cancel behavior.
7. Personal coverage of boundaries, succession of placeholders, helpful explanation, reasoning of level editing/arrangement, map edit format, restoration and expired request protection remain unchanged.

## Implementation and Acceptance

- [x] First update corresponding layout/interaction test, then implemented by current abstraction; the old test expected of the product branch does not copy covering local boundaries.
- [x] Add/edit two entry points: default three-field, advanced classification, Chinese logic grades with English text, title smart switches, bottom sequence and reset style in accordance with the table above.
- [x] The reasoning grades are adjacent to the mapping; text is sorted and locked, other options are editable; coverage is high-lighted and there are no internal layers of cards, output types or MFJS.
- [x] Animation starts/resumes the field value with local editstate, does not write configuration; cancels no save, restarts default resumes.
- [x] The reasoning level/Map hideerror can be focused and the repeated error is still valid; the maximum outputerror positioning base field is the same.
- [x] Reset only changes draft, basic/advanced joint save, manual mode validation boundaries, disable in save, async expired result protection is non-returnable.
- [x] mergeverify desktop wide screen/mobile narrow screen, shallow-depth theme, Chinese English, keyboard operation and rolling in the original; update related single measurements and interactions E 2 E, unproven run-end clear recording.
- [x] After each review is completed, the relevant type of check, lint and architecture check is performed; the record authentication is re-marked and the current is not read only as an implementation of the review.

## Implementation, verification and review of records

- The layout changes are limited to sharing modeledit dialogues, field displays and textbooks. `useProviderModelDraft`, submitvalidation, overlay sequencing, request configuration and sync are not changed; new edit, share existing data boundaries.
- High-level zones use the high-level/transparency transition of the CSS grid that is maintained, excluding interaction and read-screen navigation when `inert` and `aria-hidden` are uploaded; local state of level editing is retained. The `finished` is structured according to the errorfield, with the real animation coordinating focus, repeat validation and closedialog cleanup the old focus without adding delay retry.
- The browser is red and green; the full `provider-settings-batch.test.mjs` ** 26 / 26 is passed**, of which Todo 141 four cases cover new/edit, 390 px Chinese light/1200 px English dark, ordinary/weaked animation, repeat validation, local draft, basic error, jointsave, restart and cancellation. The original batch resets the game mode, save locks, manual configuration and helps the interaction pass through.
- `providerModelMetadataDialog.test.ts` ↓ `providerModelSmartDraft.test.ts` ↓ `providerModelMaxOutputLookup.test.ts` and `modelConfigHelpCopy.test.ts` ** 51 / 51 pass through**; root `pnpm typecheck` pass through ↓ include Desktop E `pnpm lint` type check; `pnpm architecture:check --changed` 0 errors, 42 articles already have warnings; `git diff --check` 0 violations; modified file format check and 2 QHHXZ pass through ↓
- The push-in block first round extended to the 328 testfile, discovering the four expected inconsistencies of the two old tests: the advanced field must be opened first, the maximum output no longer belongs to the advanced zone, the logic level is changed to the logic level, and the logic level is changed to the logic level. The position/text file has been modified, saved the delayed query does not cover user input, edited and triggered the additional query, and added the reset text file check; the above four files are reconnected.
- The actual browser screenshot, field distance detected 16 px, narrow screen non-lateral overflow, can be scrolling after unfolding and the title/page footprint is retained; the screenshot and Playwright trace are located in `/tmp/pixcode-provider-settings-batch/todo141-*`.
- Confirm by item: the reasoning and mapping are in the same non-frame group, with maximum output returning to the base area; text duplicates the original checkbox instructions and locking icons, does not change the semantics and cover color of the option support function; resets still only change the draft and keep the ID, enabled; hide system field does not include the manual must-fill rule.
- Borders: This run is a real shared UI+ isolation service kit for Linux Chromium, without pretending to be a Mac Electron or a mobile phone shared-host joint laboratoryverify. The original `provider-model-smart-config.test.ts` has updates the selection system/document and type check, the original case has not been re-run; the pending case has not been promoted. Codegraph is not available, and is available for shared dialogue, two-entry point, draft Hook, validation and control-oriented review.
