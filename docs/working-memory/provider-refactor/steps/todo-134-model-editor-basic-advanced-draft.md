# Todo 134: Modeleditors simplify the view with advanced development

state: Implement, review and verify within this round. The user has confirmed all of the following rulings; the official Electron/real cell phone link has not been accepted in this round.

Subsequent layout discusses the record in [Todo141](todo-141-model-editor-product-ux-alignment.md), now drafted, temporarily unexecuted, without replacing the filecurrent already implemented behavior; update the user's re-authorization and implementation, the location of the field, the location of the smart switch, and the bottom button layout.

## The ultimate interaction and scope

| Regional                             | Content                                                                                       |
| ------------------------------------ | --------------------------------------------------------------------------------------------- |
| default form                         | Model ID, upstream length, orderly thinking level lists edit support level, not session file) |
| High-level configuration, default up | Maximum output Token limit, input type, model capability, reasoning parameter mapping         |
| Fixed bottom left                    | Smart configuration switches and already available instructions                               |
| Fixed bottom right                   | The first time I saw the video was in the video.                                              |

- High-level configuration is performed in the same dialog box; no longer used to discuss the earlier independent secondary page. The basic field is not shown again.
- New and edit duplicate the same view; the built-in model ID remains read-only. Close resets default to high-level configuration.
- cancel the boundaries, angles and internal margins of the card. Keep the style of the most external dialog and input controls, without extending the Provider forms and modelist.
- Keeping the personal coverage edges high, inheriting placeholders, query instructions, thinking-level editing interactions, map formats, drag exclusion, IMEs and save feedback.
- The latest clear approval: the pre-editable decoration icon is changed to checkbox indication; the keyboard semantics and coverage are highlighted along the click range of the original button, and the checkbox can be refocused without the button being embedded in it. The fixed text input is still used along the lock instructions.
- restore is changed to a marginal button, placed on the left side of the save; still restore the entire editable draft, keeping the model ID independently enabled, without immediately dropping the disk.
- All fields and operations must be accessible for desktop and mobile devices, shallow-depth subjects, and Chinese; the bottom of the screen allows for a line, not a horizontal overflow.

## Field attribution and save principles

1. output type whole group MFJS tool Schema no longer appears on editpage, and no unoperated locks are retained; underlying configuration types rule and executable capability are retained.
2. Both fields withdraw from the UI draft and cover labels, and do not participate in the form mandatory validation. The mobile model does not accept or reinforce them.
3. The general mechanism is to use Todo 130:** Manual configuration is only possible by extracting, cleanup and validation** by the editfield schema, without calling the full execution schema. The new system field default does not enter the startup configuration.
4. The advanced folding array is only a visible change, the field inside it can still be edited, it still belongs to the complete draft; it cannot be confused with the system field that has been removed.
5. Smart Mode save other projects without generating MFJS or output type coverage in the open, or removing the existing legitimate systemfield personal coverage. After the switch, manually save schema; the system leaf continues from the rule synthesis.
6. The old legal manual file was carried by MFJS: identifying the old editable form or the old complete form at the standardized boundary of an existing file codec, and then extracting the existing manual field. Do not change the schemaVersion, do not introduce universal data migration, do not disguise success after deleting the unknown/damaged format field.
7. Preserving existing recommendations, restoring identity and protecting edit generations. There is no new recommendation cache, second draft or persistence folding state.

| The action                   | draft                                                                                    | persistence                       |
| ---------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------- |
| Opening / Picking up         | Keep all the field.                                                                      | Not written                       |
| Modified Basic / High Level  | update the same draft                                                                    | Not written                       |
| Restore / Cut the smart mode | Protect with existing Hook and Async                                                     | Not written                       |
| save                         | validation All can be editedfield; Advanced fielderror automatically unlocks and focuses | Submits after validations success |
| cancel                       | I'm going to delete this edit.                                                           | Not written                       |

Error positioning uses an existing structured field, not to parse the translated text; the same error must be submitted again after manual start-up. Save the existing controls locked. Model Selection, account sync, request or execution in progress cannot be performed for display purposes.

## Impact and Acceptance

- UI: ProviderFormControls / ProviderCardSections with Dialog, useProviderModelDraft, drafts submit and personal coverage mechanisms.
- Provider: MFJS attribution of manually editable schema only; extract/cleanupcontinue reuse schema
- Provider-node: Old manual format is standardized at the existing codec boundary. The total execution of the schema remains unchanged.
- It is not possible to change the desktop continuous/mobile replayable links, shared-host, registry authority, database and real user configuration.
- The code chart tool is not available; do a direct search according to the declared provider-settings / model-capabilities surface. The architecture context returns to legacy/unmanaged, with no new module boundaries.

| case    | Requirements                                                                                        |
| ------- | --------------------------------------------------------------------------------------------------- |
| M134-01 | default base field visible, advanced booting; no MFJS/output type; correct bottom button order      |
| M134-02 | Open/up, unwrite, cover high brightness, checkbox and keep the fixed text lock                      |
| M134-03 | Basic/Advanced simultaneous submission; manual save without hidden system field                     |
| M134-04 | High error focus; same error re-submit is equally effective                                         |
| M134-05 | Restore/mode/close/save with expired recommendation result                                          |
| M134-06 | new editable ID, built-in edit only; cancel not drop, reopened opendefault starts                   |
| M134-07 | Desktop/Narrow Screen, Light and Dark, Chinese, Tag/Keyboard Help and Bottom Layout                 |
| M134-08 | New manual schema rejecthidefield, missing MFJS can be saved; system MFJS follows ruleupdate        |
| M134-09 | Old manual legal form readable, re-readable and stable; unknown/damaged configurationcontinuereject |
| M134-10 | Unrelated Smart Edit retains the existing Hide system coverage, without creating new Hide coverage  |

Accept the domain and draft single measurements; real component/hook interactions in actual Chromium; syncupdate existing Electron E 2 E's field and advanced launch steps. Do not accept the component fixture as a real mobile shared-host or formal client full link.

## Baseline and record

- Starting has fetch origin/staging to `6121d8ba48`; its new modification does not involve modeleditors, and the round does not execute merge.
- Implementation of the starting point `95c80f4ed8`, branch `provider-stabilization-20260911`; freshness and architectural baseline check passed.
- The general field attribution principle of Todo 130 continues to be valid, and the specific attribution of MFJS is confirmed in this Todo update. The restoresemantics of Todo 131 are retained and the layout is replaced by the current Todo.
- Demo only approves layered opening with checkbox direction, other self-drawing styles are not used as a basis for implementation. The discussion of the early-stage independent page/smart switch in the ID below the button has been replaced by this final decision.

## The results of the implementation and review (2026-09-12)

- All interactions and fields are assigned by clicking on the landing page. The higher-level components are only management display and error focus, while the modelstate is still managed by existing Hook/submit feedback; both entry points pass structured validation fields.
- Remove output controls that are no longer in use. Full dep:refs: no reference/reexport; editoption is unified with a decorated checkbox to keep the outer buttons interacting and coverage bright. There are no interfacing controls.
- Single measurement: Provider ‧ Provider-node ‧ Full directory and related UI draft/ layout ‧ 51 file ‧ 565 file ‧ 22 file ‧ 567 file ‧ file ‧ combined ‧ ‧ The new test first verifies the old failure and then executes it.
- Chromium True Components/Hook: Restore Sub-protection, Chinese English help with layout, Advanced Opening/Save/Error Location: 8 is approved; finally, after the basic alignment with Advanced Combined Save, Cancel, High-Light/Checkbox style, the 6 related case is back to green again. It covers the 390 px Chinese light color, 1200 px English dark color; not a static HTML Demo.
- The run screenshot has been checked; the first time the Chromium dynamic library is missing, the reuse of the temporary dependencies is already available. The first time the missing CJK type was scanned, the type used to isolate the unpackage was retrieved and checked, without modifying the system installation or user configuration.
- `pnpm typecheck` is passed; `pnpm lint` 0 errors / 42 warnings(no newfile alerts); architecture check 0 violations; file format changes and diff check are passed.
- The syncupdate exists Electron pending E 2 E's footer switch, advanced unfolding, MFJS excluding assert; pending is not classified as formal regression. The game does not launch the official Electron Pro or real mobile shared-host, and no declarations of approval are made.
- Verifylog: `/tmp/todo134-unit-final.log`, `/tmp/todo134-unit-extra.log`, `/tmp/todo134-browser5.log`, `/tmp/todo134-browser-delivery.log`; screenshot of `/tmp/pixcode-provider-settings-batch/todo134-*.png` (local evidence, not submitted)
- Scope review: Not modified to complete execution of schema, Builttin request capability, Selection, account state, data table, protocol and remote link. The old legitimate manual file is readable in the current version; it does not promise the old client to readremove the new manual format after MFJS, and the corresponding configuration backup should be retained before rolling back. This wheel does not add a double-hide writing field.
- The old test fixture of the `providerRuntime` through the time discovery service layer 5357 still provides MFJS only in the manual rule; the system field has been put back into the test Built-in, adding a manual rule that does not contain the field and the Registry performs the configuration with the end-to-end assert of the field. Production Built-in has the default MFJS, which does not change the service product code.
