# Todo 92: Personal coverage of smart configuration and modeleditors

> 2026-09-11: [Todo132](todo-132-model-option-feedback-and-provider-name-edit.md) locally enhanced square option selected/unselected for the difference in the bottom color, ensuring that the Hover can be recognized; the text, icon, size and border only represent the covered rule. This is a requirement that the old-style acceptance of the context is preserved as history.

> 2026-09-11: [Todo130](todo-130-manual-model-config-editable-field-boundary.md) has replaced the rule in this article that recommends unprepared disable switches/manual full configuration consolidation and full validation: disable in save only, manually only require editfield, system fieldcontinue analysis. **Todo 130 pending implementation**; the context of the old implementation and acceptance is stored as history, not meaning that new semantics have landed.

> verify attribution update (((2026-09-09): This article is about the remaining default/failure/manual promotion uniform transfer of [Todo102](todo-102-verification-debt-closeout.md), close to the independent verify sequence in this article; history evidence is preserved, transfer does not represent test approval.

> state: The final solution has been achieved and 2026-09-08 Pro has been jointly accepted see section 7. Air's old group restore preview is not the final implementation or approval of the proof. For the model and save mainline see [Todo90](todo-90-model-add-edit-shared-recommended-draft.md). The two joint acceptances do not each write a draft logic.

## 1. Final decision ...

| project                  | The final rule                                                                                                                                                                                                                                       |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The bottom switch        | The name was changed to `Smart configuration` in English. Save/cancel the same operation on the left                                                                                                                                                 |
| Explanation              | The model ID automatically matches the recommended configuration, allowing for individual modifications. The following is the list of the countries of the world: `Automatically match recommended settings by model ID, with individual overrides.` |
| Open up                  | Matching and inheriting recommended configuration by model ID, allowing personal coverage; display personal coverage borders                                                                                                                         |
| close                    | Complete the current valid draft of the close moment; complete model configuration is required, no matching or matching of model ID, no display of personal coverage margins                                                                         |
| Reopened                 | Remove the personal coverage of the model configuration, recommended by current ID restore; subsequent new edits are still available                                                                                                                 |
| save                     | The format switching, fieldediting, and savesuccess are all about drafting; persistence, canceling, and failure keeping.                                                                                                                             |
| Identification/activated | Modified model ID, model list order or enabled by mode switching; added create-timeenablerule alongside                                                                                                                                              |
| The whole world restored | The switch is not added or replaced.                                                                                                                                                                                                                 |
| Restore the group        | Not added; custom; restore Recommendation file, group restorebutton and restore icon removed                                                                                                                                                         |
| compatible               | The default is not to follow the default, and no old data migration/auto cleanup is designed; existing useRecommendedConfig and other fields can be continued repeatedly, without renaming the persistencefield for the text change.                 |

The must-fill button represents the complete configuration, not all capabilities are enabled. The bull `false` is a clear valid value, the valid `{}` of Mapping is valid; empty strings cannot complete fixed configuration validation by inheritance value. hidefield cannot be lost: when closed, keep the valid configuration of Audio, Tool Call, etc. and not delete it because the UI does not have an input control. 2026-09-08 additional rulings: the matching prompt is unified into the logic has been matched to the smart configuration cube, named in accordance with the logic configuration cube switch; logic parameters mapping is changed to logic parameters mapping cube, and validationerrorsync uses logic parameters mapping ineffective cube. Only modify the presentation text, not change the configurationfield, matching and interaction behavior.

## 2. The border, background and layout

### The following is a list of the countries of the world by population. 2.1

- The border is expressed in only two states: uncovered as a neutral fine border, covered as a lightly emphasized fine border; roughly fine, large, unchanged layout.
- The source of the personal configuration is marked, not the default. Save again is still marked, remove the cancellation mark after coverage.
- The current personal drafts must be derived from the current personal drafts, and cannot rely on the complete validationsuccess of the forms, nor can a highlighted state be entered that can be written.
- The explicit coverage is the same as the recommended value, but it is still a personal intention; it cannot be asserted that the effective value is the same as the recommended value. This is in line with the personal intent rule of the Todo 90.
- After close smart configuration, do not display personal coverage styles; do not illuminate all required fields together.

| Control                                                        | Feedback coverage                                                                                                                                                                                                               |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The top context window, maximum output                         | Each input box is independent of the entire token container.                                                                                                                                                                    |
| The data is generated by the input type, model capacity, MFJS. | The corresponding option button is high-lighted independently; the recommended true must be changed to false and must be marked                                                                                                 |
| The reasoning level                                            | values is a sequential configuration; change a name, add, delete, sort, all the actual level boxes are highlighted together; not only one bright, nor bright outer container; add button is not level, not following the markup |
| The reasoning of the parameters Mapping                        | Independent input boxes are high; only Mapping does not make levels high, and vice versa                                                                                                                                        |
| Model ID, locking items                                        | Not included in Recommended configuration cover feedback; retain identity/read-only semantics                                                                                                                                   |

### 2.2 Hover with focus

- Hover and Focus share a slight background change, no longer differentiated by borders, nor by new focused outer circles.
- Hover disappears after the mouse is removed; focus continues until the focus leaves. The two are simultaneously present without superimposing a third, stronger style.
- optionbuttoncontinue is an expression of the option button in the lower color. The interaction background changes in the color of the state's bottom, and the close Hover cannot look like it's open.
- The Tab keypad, text edit focus must be clearly identifiable; removing the ring cannot be equal to removing all visible focus feedback.
- Verify deep-thinking themes using the semantics token DESIGN.md. Do not use a fixed color value, change the size of the controls, or a button/input style that covers the entire world.
- Limit scope modeleditor's share control; do not spread this focus rule to the entire station input box, other settings or chat Composer.

### 2.3 MFJS with containers

- BooleanModelOption no longer uses the icon to determine the controls of another set of styles.
- When there is an icon display icon + text, when there is no icon only text; when there is no icon completely deleted, automatically draw a branch of the small selection box and corresponding CSS/test.
- MFJS uses buttons that match modelcapability, select and interact feedback; no icon or pre-set selection box. Remove is visual selection, not accessible semantics such as keyboard operation/aria-checked.
- Keep the existing grouping outer box; the logic outer box remains for the levelledit and the Mapping input box, removing the repeated logic settings box headings.
- Advanced settings retain titles and separate containers, carrying MFJS; all outer containers retain neutral borders.

## 3. State and submit boundaries

```text
Added / edit initialization -> A personal draft + Smart configuration model
                         |
          +--------------+----------------+
          | Open up                          | close
          v                               v
current Provider / ID Recommended analysis         The first is the complete personal configuration, not the default. ID Matching
Recommendation for inheritance only/placeholder           Changed ID Just change your identity, field is not overwritten
Personal coverage -> Controlled borders               No personal coverage boundaries
          +---------------+---------------+
                          v
                    Currentdraft exhibition
                save -> verify and atomwrite
                cancel -> Not writing
```

The recommended value is still available before closing to materialize the currentdraft; any empty field after closing must report specific validation problems without being silently replenished by the recommended value. Switching closes the recommended response to default, and does not allow delay in the result covering the fixed draft; rebooting only receives current Provider/ID/edit replacement responses. The close mode does not require a name-recommended requestsuccess to save, but identity, member permission, repeat ID, version and completeness validation cannot be omitted. Keeping the member, credential, permission and request protocols of the Provider/Account: Prohibiting matching refers to model configuration recommendations, not bypassing these operating boundaries.

## 4: Impact Brief and the division of responsibilities

| entry point         | Share components/draft owner                                                     | Recommendations and Verify                                         | Submit/Authority                                                   | End and isolation                                   |
| ------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------ | --------------------------------------------------- |
| Added model         | ProviderModelsSection → ProviderModel MetadataDialog, Todo 90 Public draft logic | Smart mode as recommended by Host, fixed mode integrity validation | addPersonalModel → Settings Facade/ConfigService → Personal Config | Desktop/Web, the same component, target environment |
| edit personal model | ModelRowInput → The same dialog/draftrule                                        | Additionally, allowing for ID change, version conflict protection  | savePersonalModelDraft, Atomupdate/ renamed                        | No other models modified                            |
| edit Legacy Model   | The same dialog, ID only read                                                    | Account/template member permission is reserved                     | The same configurationupdate entry point                           | No changes to account rights/connection mode        |

| Level of relationship | Checkpoints and evidence                                                                                                                              |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| must-inspect          | Dialog, Metadata Fields, ModalityOptions, ReasoningLevelEditor, SettingsGroups and the default/hover/focus/override combinations                      |
| must-inspect          | ProviderModel Metadata, ProviderFormControls, ProviderCardSections, useModelConfigResolution, and the end of the draft with the delayed packaging. 90 |
| should-inspect        | Fixed mode service validation and final resolution, UI display cannot be fixed, save/run still with recommendation                                    |
| invariant-only        | The following is a list of the most commonly used methods for calculating the number of times a computer can be run:                                  |
| evidence-only         | Component single-testing, draft conversion, host validation and isolation Electron, not sending real model request                                    |

Codegraph does not provide a callable tool; seeds have been checked for 2 depth by direct imports/callers in existing surface.provider-settings. There is no new surface/persistence owner, and the graphs only update source documents. No new graph drift; there are already full graph dangling edges that are not within the scope of this correction. Todo 90 is the only main line of model behavior/save/code simplification, and this item is the only main line of interaction and style. The first implementation of the Todo 90 unified draft, followed by the derivative style of this item, and finally the unified acceptance.

## 5. Acceptance program

The old G 92 group restorecase is completely discontinued and its product assert is not transferred; the following F 92 is the new stable numbering:

| ID     | Pre-set/operated                                                                        | I have to assert                                                                                                        | Evidence and state                                                                                                                             |
| ------ | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| F92-01 | Smart configuration enabled and changed numeric/capability/input type/MFJS respectively | Only changes in the boundary coverage of the controls; closecapability also covers feedback; size remains the same.     | Accepted; Components/draft + Electron to be executed                                                                                           |
| F92-02 | Change the level name, number, order; change the Mapping only                           | All actual level boxes are marked together; mapping independent; external boxes neutral                                 | accepted; parametric monometry + Electron to be performed                                                                                      |
| F92-03 | Hover moves in, moves out, tabs focus, mouse moves but focus remains                    | The same interaction bottom color, no new ring/frame jump; the switch background difference is maintained               | accepted; real DOM/style + artificial review                                                                                                   |
| F92-04 | MFJS with no icons and Capabilityoption with icons                                      | Shared button style, no pre-set check box; keyboard and aria state available                                            | The first is the "C"                                                                                                                           |
| F92-05 | close smart configuration, clear a required item/change ID                              | All fields are clearly filled in and not tagged coverage; empty fields block save, do not match; false/legal {} allowed | accepted; verified jointly with M 90 - 02 / 05                                                                                                 |
| F92-06 | close, reopen, edit, save, or cancel                                                    | Open the old cover but keep the new edit; cancel not write; enabled/ID/ sequence unchanged                              | accepted; verified jointly with M 90 - 03                                                                                                      |
| F92-07 | Smart to reset save; temporarily invalid input                                          | Coverage sources are still available; other modified tags cannot be lost due to ineffective numerical values/Mapping    | The following is the list of the most commonly used methods of calculating the value of a data set. 2                                          |
| F92-08 | The first is the "Crossroads" in English, the "Depth Subject", the "390 px".            | Switch the same footer, switch the line, tag/interaction is not overflowing, focus is recognizable                      | The first is the "A" and the "A" are the "A" and the "A" are the "A" and the "A" are the "A" and the "A" are the "A" and the "A" are the "A"s. |

High-risk portfolio/representative case coverage, not including all Provider brands or request protocols. No model request, no real account file; Mac Electron isolates veriysave data, and the phone does not use remote control veriy links. The new E 2 E is set to settings/manual-review/pending after semantics implementation, converted after manual confirmation; the old preview test is not considered valid.

## 6. Pre-trial cleanuprecord ((history, does not represent the following final realization)

- Remove the unsubmitted group restore UI, resetGroupsValue/group conversion helper, directed monometry and pending E 2 E, Custom/Restore recommendation experimental documentation.
- At the same time, the trial version of the MFJS/container adjustment was withdrawn, avoiding only half the final design; the final selection box/de-title remained to be implemented, without losing the need.
- The previous field/logic of the sub-specification of the smart configuration has been submitted; do not return the Todo 89 or the recommended prompt document submitted.
- Local/Air: The old preview moves from work and closes the separate preview process; only the exact path of the round is processed, without modifying the installation, account data or other task changes.
- This time, just explain the cleanup and veriy baseline; do not complete the implementation with the Todo 90 /Todo 92 label.

After cleaningverify: `packages/ui` and the current desktop E 2 E range are relatively unlike HEAD; the two original single-metering files are all 43 articles passed, `pnpm typecheck` passed, and `pnpm lint` 0 errors / 40 both have warnings. The YAML diagram, the unique ID, settings page source documentation and the code seed pathcheck are passed, edges unchanged; the full desktop E 2 E is not restarted, nor does the new program declare to be approved.

The old preview is reserved for: local `/tmp/pixcode-retired-group-preview.6IUa9h`; Air `/Users/dev/.Trash/pixcode-model-group-preview.oRYZZn`. Both are no longer in active work position, restoreable; not as a new version launch entry point.

## 7. 2026-09-08 Finally achieved with joint acceptance

| Scope                                                                                        | Implementation and Evidence                                                                                                                                                                                                                                                                                                                                      |
| -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F 92 - 01 / 07 Source of coverage                                                            | Derived from the personal intent of the public draft; the numeric value is read as the original input with the Map, the bul and the form retain the explicit source, and the validation of the entire table is not relied upon; the invalid field does not remove other markings. Re-opening of the pure function/component single-mode and SC 90 - 01 read disc |
| F 92 - 02 level/Mapping                                                                      | All real chips are marked simultaneously, mapping is marked separately, the outer frame is neutral; the new button does not follow. Just look at Level does not create coverage. Keyboard sorting, editing, adding, removing and dragging is covered by single-testing, MP-UI-06 covers keyboard sorting and save rebooting                                      |
| The following is the list of the most commonly used names for the name of the country: 92 03 | modelEditorControlStyle serves only the dialog; the border only reflects the coverage, the Hover/focus-visible uses the same background, keeping the selected base and the unselected base. Pro actually moves in/out of MFJS, the mouse leaves the veriy background after the keyboard is focused, the border does not jump; the deep theme is passed through   |
| F92-04 MFJS                                                                                  | delete iconless auto-picture replication branch and Boolean SwitchField packaging; directly replicate with BooleanModelOption, retaining role/aria-checked, no pre-set icon/replication box                                                                                                                                                                      |
| F 92 - 05 / 06 mode                                                                          | Shared mode, integrity, cancel/save link with Todo 90; Smart configuration switches in the footer, fixed-mode hides all cover feedback; no new grouping/universal reset                                                                                                                                                                                          |
| The following is the list of the official languages of the Republic of Moldova. 92 08        | Remove the Repeated Logic Title, Advanced Title/Both Subgroups are retained; Pro 390 px Deep Subject/Chinese English, Control Borders, Focus, Title and Footer verify Electron narrow-sightedness is not the same as a real cell phone remote control.                                                                                                           |

The real problem with the screenshot review was that after the narrow screen was cut from Chinese to English, the overflow-hidden of the original Dialog allowed the focus to roll out of the box, and scrollTop=29.5 was observed. The top of the title was cut; the replacement of the original text element could not be solved. Finally, the outer box was changed to a cut-only overflow-clip, which was the only rolling area in the original language. There is no scrolltop reset, timeout or additional focus state to cover the problem. New title visible/outboard unrolling true DOM assert; `desktop-e2e-20260908-110410-575` verify that the dual title screenshot has been read.

The final regression is: Pro `desktop-e2e-20260908-110541-867`, 3 with a spec ** 9 / 9 **:

- The new pending `provider-model-smart-config.test.ts`: SC 90 - 01.
- There are also `settings-ui-polish.test.ts`:UP-01, MP-UI-01, 06 (7 items, excluding remote items that explicitly require SSH).
- There is already a pending `provider-settings-write-recovery.test.ts`: fix entry point, add failure and save draft.

Product: Pro `/Users/dev/pixcode-todo93-e2e.88xgST/packages/desktop/.e2e-artifacts/`, summary of the run above; `todo90-92/model-editor-{dark,light}-390.png` for final visual evidence. 317 has been warned by the 40 article to be a single test and root typecheck/lint. The universal style of the shared Button/Input has not been changed, the user's real configuration, account/Selection/session/remote protocol has not been changed; the Windows, real cell phone links or all branded account rankings have not been declared. The new E 2 E remains pending and has not replaced user manual conversion.
