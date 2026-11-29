# Todo 131:modelsettings page Smart configuration location with the restore button

> 2026-09-12 Resolution: [Todo134](todo-134-model-editor-basic-advanced-draft.md) moves the smart configuration back to the left of the fixed bottom, restore to the outline button and put it to the save left. Restoresemantics and async protection are retained and the old layout is no longer applicable.

> 2026-09-11: Repeat the Todo 130 field cleanup. Restorequest uses the existing recommendation Hook's request identity/replacement and adds current draftedit intent validation; after success, recommendation and draft are applied once, and the original draft fails to move. Close, edit, save again, and start again, and the old restore will fail. No second recommendation cache is created; the layout and Todo 125 are verified in the same batch.

> State:** Product implementation, local verification and review completed; complete final approval of the entire batch to be executed**. 2026-09-11 Goal has been authorized to be implemented.
>
> The final name is **restore**. It is not recommended to reset or save. Only current drafts are modified and save is effective; ID for the blank can be operated, only save is disable.
>
> The following is a list of the most commonly used names for the name of the country: This Todo is responsible for the layout and restore actions; re-attribution and mode conversion of the Todo 130 field, without redefining system/personal configuration. In place of the previously available Intelligent Configuration, the layout of the bottom panel is specified, and the instruction manual for the Todo 125 is valid for continuous interaction with the query. [Todo 125 Question number explanation and draft documentation](./todo-125-model-settings-help-copy.md) [The first is the "Todo 130" manual configurationfield boundary.](./todo-130-manual-model-config-editable-field-boundary.md)

## 1. Background and final decision

The user wants the model configuration page to increase resetcapability. The following is a discussion:

- Not directly saved. Currentpage has save/cancel, restoring instant persistence will cause click cancel to be unrevocable, and will mix with unsaved model ID modifications.
- Smart configuration moves to the model ID container; the model ID input box shrinks, the smart configuration is placed on the right side, and the query indicates that the model ID moves with the title.
- Restore button on the bottom left of the button; save, cancel is still on the right.
- The user eventually names the button as the restore button; the meaning is still the smart recommendation of the restorecurrent model, opening the smart configuration, not the saved value when restoredialogopen is used.
- The user explicitly denies the ID of the browser for disablerestore browser in the off-time. The empty ID also removes editable coverage, enables intelligent configuration, but does not trigger a blank ID recommendation request, and then fills in the ID and matches the original link.

This game is only available on the console, without automatic implementation of the relevant Todo, without modification of the configuration file or formal fact documentation.

## 2. First layer: Page layout

Desktop/Widscreen:

```text
┌─────────────────────────────────────────┐
│ model ID                  Smart configuration?     │
│ [ GLM-5.3             ]       [Switching]    │
└─────────────────────────────────────────┘

Grouping existing model configuration

[restore]                         [save] [cancel]
```

- The model ID input box still occupies the main width; the smart configuration area on the right retains the stable width without moving the switch out of the container.
- Long ID allows for horizontal rolling within the input box, without interrupting or shortening the actual value; no limitation on the length of the new ID for layout settings.
- The container is then moved up and downward to avoid the input box being narrowed; the bottom button is distributed along the response line, ensuring long translation and touch operations are available.
- The ID of the successor model is read-only and the smart configuration can still be switched; the lock and switch can be disabled during the save period.
- The question number follows the title of the Intelligent Configuration Quadrant, and is repeated with Todo 125; the question number is given to the new model ID because it is not in the model ID container.
- restore using the existing weak-style button, save is still the main button; retain the order of save/cancel, without changing other field groupings, dialog scrolling, focus rule or visual level.
- The Smart Configuration Switch is always displayed and only saving disable on the Todo 130, leaving no second bottom switch.

## 3. Second layer: Restore action

### What content is restored by 3.1

- Remove the current model's personal editfield coverage, including the representations that have been saved in this draft, and the edit that has not been saved in this draft.
- Smart configuration is enabled, according to current model ID, current provider and current access configurationrestore; when smart configuration is enabled, it can also remove coverage at once.
- Maintain the current input model ID, not returning to the opendialog ID; retain the Provider, model activation, member and sequence associated with it.
- System fieldcontinue is analyzed by the system according to Todo 130, without copying to personal configuration, without freezing hidden mapping, without newhide item editor.
- Do not restore other models, do not modify the Provider API Key, Base URL or connection configuration, and do not call for full Provider reset.
- Save interface is not called when clicking; persistencecurrent is not renamed.

### The relationship between 3.2 and save/cancel

```text
clickrestore
    |
Currentdraft removed editable coverage + Starting with Smart Configuration
    |
    +--> Save: by existing validationrevision The atomic submission is effective
    |
    `--> cancel: throw out this draft and save previously saved configuration
```

No confirmmadialog or direct saveentry point is added. After restore, the field of continuueedit remains a new personal coverage, and the final save cannot restore button filter marks unconditionally clear the following edit.

### 3.3 ID for the blank, to solve failures and to solve the concurrency

| Conditions                                                    | The Act                                                                                                                                |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| ID is empty                                                   | restore clickable; clean coverage; open smart, keep empty ID; do not request blank identity; match correctly after filling in the ID   |
| Current identity has been validly recommended                 | Reusable still applicable to current Provider/model/access environment results, instantly project draft                                |
| Re-analysis is needed                                         | No disablerestore in the parsing; only the current identity and the result of the current restore will be applied                      |
| Resolving Failure                                             | Save the restore pre-draft, use the already-feedback region prompt for failure, and leave the user to take the loss after clearing it. |
| The standard analysis but the recommendation itself lacks the | Only show actual recommendations, along with actual missing items feedback and savelilidation, not build a complete configuration      |
| I'm saving                                                    | Restoredisable;click cannot change the draft in the current submit                                                                     |

In addition to saving, no disable conditions are added because ID is empty, in smart mode, without coverage or recommendation requests.

Async parsing requires maintaining the atomicity of the movements: the draft is retained before parsing, the success and the identity/edit iteration is still matched when applied; failure does not damage currentedit. While waiting, users can change the ID, field, mode, Provider, closedialog or restore again, and the old result/error cannot cover the new intent; and the restore that was not completed before the start of save cannot be altered during the save. Prioritize replicating existing edit substitution/request authentication mechanisms, without fixed delays, second recommendation caches or separate state services.

## 4: Level 3: Realizing the Border

| Location                                                  | Revised or verified                                                                                                                                              |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ProviderModelMetadataDialog.tsx`                         | Smart configuration moved to the right side of the ID container; bottom leadingAction changed to restore; keep the ID responsive, read-only and save-only locked |
| `ProviderModelMetadataDialogActions.tsx`                  | Reuse existing Switch with operating zone, access restore action and save disable; do not change the public operation order of other pages                       |
| `useProviderModelDraft.ts` / `ProviderModelDraftState.ts` | The field cleanup and projection of the smart configuration, which is already the case with the current coverage, is used to restore clear draft movements.      |
| `ProviderFormControls.tsx` / `ProviderCardSections.tsx`   | edit to the same restoreentry point as new access; retain their own permissions, error display, revision and savetransaction                                     |
| i 18 n with existing help components                      | The Chinese button is a literal restore button; English translation is the same; intelligent configuration instructions along the Todo 125 specification         |

The file location is relative to `packages/ui/src/settings/model-provider-section/`, except for i 18 n/ public component. Implementation requires changes to the actual referenceselection, does not require changes to each file, nor does it require the reconfiguration of all SettingsFormActions.

It is not possible to call `onChange(true)` only if the restore is already done: normal mode changes may not be covered when the current mode is already enabled. The intent to restore is explicitly expressed but no second set of field lists or schema is created; the editfield agreement, the hidefield deletion, the save mode are unified with Todo 130.

No new schema, persistencefield, file, data table or protocol; the underlying semantics required for the modification of the Todo 130 are assumed by it. The Todo can be implemented with the same batch as the Todo 130, but cannot be written in a third restore mode based on the old complete configuration of the consolidated array.

## 5. Verify and implement the order

First, check the interface and field boundaries of Todo 130, supplement draft/component test, then align with the actions; then read and write the actual configuration before recordsave and after the actual configuration before the APP interaction. 2

| Case    | The scene                                                                                          | I have to assert                                                                                                                                    |
| ------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| R121-01 | The big screen, the small screen, the long ID, the long translation, the inheritance ID, read only | Switch only in the ID container, the query number is correct; restore on the bottom left, save/cancel remain; uninterrupted or untouchable controls |
| R121-02 | The smart mode is covered and restore                                                              | Cover clearance, keep smart on; no instant write; no dependence on switching from false to true                                                     |
| R121-03 | Manual configuration point restore                                                                 | Items can be edited back to recommend and activate smart; ID/Provider/enabled save; unsolicited system field                                        |
| R121-04 | Restore the empty ID dot and fill in the ID                                                        | button available, clean cover clever, no empty ID request; matched as current after filling                                                         |
| R121-05 | Restore→Reedit→Save;restore→cancel;savefailure                                                     | New edit save, cancel not drop, fail save draft; the button itself does not submit                                                                  |
| R121-06 | A: Restore after B: Request slow/failure                                                           | Failure to use A recommendation; failure to clear the original draft; clear error feedback                                                          |
| R121-07 | Restore is in progress, continueedit/cut mode/change Provider/close/restore again/start save       | Old successes and failures do not cover new generations, and no draft mutations during repetitive writing or saving                                 |
| R121-08 | The following is the list of the top 10 most popular websites in the world.                        | Only saving disable; rest allows restore, without adding invalidity limits                                                                          |

- draft and model verify with real Hook/pure functions; interact with DOM/E 2 E click, not just check static layout strings.
- save/cancel at least verify the number of calls and the actual Repository output; save before and after the disk remains unchanged, and save after the restore remains independently activated.
- UI changes comply with DESIGN.md, both themes and internationalization; both desktop and mobile have a consistent settingsentry point behavior, retaining shared-host, and not changing continuous/replayable message flow.
- Testing, implementation, running architecture, typecheck, lint, and related single-testing and necessary E 2 E according to the warehouse process; new E 2 E according to lifecycle management, unrunning cannot be written through.
- This round of baseline check still suggests local staging backward origin/staging 5 individual submissions; record only documents, not mergeremote automatically. Before implementation, re-align and verify the code, especially whether Todo 125 / 130 has been landed.

## 6. Current delivery and remaining work

Smart configuration on the right side of the ID line, next line of the narrow screen independence; restore on the bottom left. new/edit repeat the same draft action and Todo 130 fieldcleanup; retain ID, enable and hideconfiguration, and restoresuccess and overall projection. There is no newpersistencefield, protocol, recommendation cache or saveentry point.

Local review:Save failed the old restoration intent; Hook was recommended to simultaneously check the status/request, and old success and error cannot cover the new draft. The empty ID is only draft-clean, no-request; current is also cleverly covered. failure retains the original edit; help the entry point and restore not trigger each other.

The real Hook+dialog browser is used to restore the atomic arrays, failures, edit/modes, providers, closures, restore/save starts, ID changes, with empty IDs, no requests, no write, savefailuredraft, etc. 390 is in Chinese light and 1200 in English dark; the corresponding single-choice 60 is in English. The root typecheck contains Electron E 2 E) ✓ lint 0 errors/ 41 warnings✓ architectural 0 violations.

Electron `provider-model-smart-config` has added restorecanceldisk unchanged, restore reeditsave, independently enabled retaining the actual Repository assert, along with two affected settingscase updates. **The group failed to run Electron**, the actual file interaction was accepted by Goal and the entire batch was executed without the browser routing being replaced; the real file manual/smart return of the Todo 130 has been passed.
