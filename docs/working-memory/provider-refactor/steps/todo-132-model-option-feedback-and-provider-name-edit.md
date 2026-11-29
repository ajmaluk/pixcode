# Todo 132: modeloption color feedback with provider nameedit Repair

> State:** 2026-09-11 has been implemented, local review and verification passed; the entire batch is finally approved and is due to be executed**.
>
> Two final judgments: Only reinforce the selected bottom color of the model square option, the text/icon remains the same, and the boundary continuue expresses only individual coverage. 2 customprovider nameedit Intimate save, Enter/Focusconfirm, Esc abandoned this edit; the automatic save mechanism of the address/API Key is maintained.
>
> The following is a list of the most commonly used names for the name of the country of origin: The whole project is not about implementing other items. [Todo 92 controls coverage and interactive feedback](./todo-92-model-smart-config-and-override-feedback.md) [The first is the "Todo 130" manual configuration boundary.](./todo-130-manual-model-config-editable-field-boundary.md) [Todo 131 layout with restorebutton](./todo-131-model-settings-smart-config-placement-and-restore.md)

## 1. First: model square optionclick feedback is unclear

### 1.1 Current problems

The range is the model editor's image/video/PDF, modelcapability, MFJS, etc. square options, which are not extended to the entire station Switch conversion, nor are the color adjustments to the smart configuration slide switch.

`modelEditorControlStyle()` is currently mainly based on the color representation of the switch. PixCode light color themes `--color-selected` and `--color-hover` are `rgba(13,13,13,0.05)`; the mouse is stopped on the button, and the Hover is not selected and the Hover is the same color as the Hover underneath. The deep theme matches the 10% and 5% white, and the Hover is also mixed, further narrowing the gap.

Synthesized examples on the existing color values on the pure white/dark panel: light color before and after click is about `#f3f3f3`; dark color is not selected Hover is about `#2b2b2b`, and Hover is selected about `#313131`. These are style computational evidence, not completed browser screenshot acceptance; the specific pixel changes with the actual underlying context.

The user has rejected the suggestion to strengthen the text/icon while it has been explicitly withdrawn. The text changes colour, thickness or iconic emphasis in the earlier proposals cannot be implemented.

### 1.2 Target style

| State dimension        | The final rule                                                                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Turn on and off        | Only expressed by more clear undercut differences; deepened in light colors and illuminated in dark ones                                   |
| Hover / Keyboard focus | The light interaction undercut changes, opening and closing are still distinct; not making the close Hover look open                       |
| Personal coverage      | The boundary continuum only expresses the source of coverage; no boundary switches, no marginal changes or focused outer circles are added |
| Text/icon              | The original colour, font, pattern, size are maintained, without further enhancement due to selection.                                     |
| The layout/control     | Keep current sizes, spaces, icons and groups, without re-selecting boxes, columns or open/closing text                                     |

In the local modification option style of the modeleditor, do not change the entire station `--color-selected` / `--color-hover`, or any other pagebutton or input box. `modelEditorControlStyle` is also replicated by the text input/map editor, which only has to adjust the selected option branch for the bul value, and cannot be deepened with the text input box.

The current topic semantics color is given by local style to a selection that is sufficiently recognizable with the Hover level. The specific numerical values are given in a duplicate subject real preview, without the assumption of writing a new color sequence. The fixed text input/output option still keeps the semantics locked, and does not become editable due to the increased color.

### 1.3 Acceptance Focus

** The mouse does not move, continuously click the same button, and it is clearly visible every time it is turned on/off. ** At the same time, look at the mouse move, keyboard focus and the touch of the phone state, not dependent on Hover to distinguish the selection.

## 2. Second: Provider name automatic save caused Esc to fail

### 2.1 Current issues and recoveries

The user experience is saved after about 1.8 seconds; the current code `MODEL_PROVIDER_TEXT_IDLE_TRIGGER_MS = 1200`, name input and input method composition end all schedule automatic sharing save.

`handleNameKeyDown()` takes `getProviderFormLabel(provider)` at Esc, which is the current saved/projected name, not the value of the start edit.

```text
First name A → input B → Automatic submission after pause B → Provider View The update is B
                                             |
                                            Esc
                                             |
                                restorecurrent View Name BCan't cancel it for A
```

Verify the isolated components of the `InlineEditableProviderCard` state with save logic that have been run in real 1200 state to simplify Header accepting event, parent component simulation save after View relay: Esc restore the original name before automatic save and no save calls; advance 2 ms to save after automatic save Esc save the new name. The two problem behaviours assert the passing of the E E, not the corrected E.

Another link: `commitPendingDraft()` save the entire Provider draft, addresses, API Key, connectiontest and cleanup entry points can also be named. Deleting a name's own timer is not enough to ensure Esc is valid.

### 2.2 Finally interacted

| The action                                                                                          | The Act                                                                                                                          |
| --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Enter the name edit                                                                                 | Create the current name editdraft and edit identity, display current name                                                        |
| input/stopinput/composition end                                                                     | Just change the name of the draft, save in real time, and not automatically withdraw from it                                     |
| Enter ((non-input candidate confirmed)                                                              | confirm name, save and end this edit, reuse unsolicited submit, no repeatwrite                                                   |
| It's not hot.                                                                                       | confirmsave and exit edit; blank/unmodified name along existing validation and non-submitrule                                    |
| The following is the list of the most commonly used methods of calculating the value of a data set. | Leave the current name edit, restore the current edit's original name display and exit; no save or compensation rollback request |
| Input method candidate confirm                                                                      | Preserve existing composition Protect, not use Enter as a confirmation save                                                      |

Esc means cancel**local name draft** that has not yet been confirmed, not rewriting the existing remote/other window changes. After withdrawal, continue to display in authorized Provider View, not to rewrite the old version of the Provider in order to restore the old version.

### 2.3 Is isolated from other saveentry points

```text
Name of the editdraft ──Enter / I'm really confused.──> Save the name
       |
       `────Esc──────────────────> The name of the project is not written

Address / API Key draft ──The original idle / blur / cleanup──> Original save mechanism
                           |
                  Unconfirmed name draft
```

- Unconfirmed names cannot be mixed with idle, connectiontest, model operation, cleanup, etc. submissions from other fields. Reuse existing field ownership and submit boundaries without creating a second set of Provider services or persistence protocols.
- The name composition start/end should no longer be used to start the timer for the name; isolation should not accidentally cancel or discard the address/API Key's own pending save intent.
- Esc must first disable the name submit intent and then exit edit; subsequent blur, unload or cleanup cannot be resubmitted using the name in the old closed form.
- Enter can only submit once when it triggers blur; the name remains unsubmitted. Only true defocus confirm is submitted, and the subsequent event resulting from the end of the Esc edit cannot be counted as confirmation.
- When switching to Provider/unloading, check the old targetbinding: normal defocus: confirm according to the old targets submit; cleanup does not stealthily save the unconfirmed name, nor apply the old result to the new Provider.
- Preserve existing savefailure prompt/retry and Provider update protection, do not display false success; do not uninstall the name to make the default automatically save B, and then roll back the bidding mode of A to the default.
- No change to the existing save time of the address, API Key, API format, no adjustment to the shared idle delay, no change to the name field schema, permission or server end revision/atomwriterule.

## 3. Modify the entry point and the implementation order

| project                                        | The main position is ((relative to `packages/ui/src/settings/model-provider-section/`))                        | The border                                                                                                    |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| The following is a list of the topics covered: | `modelEditorControlStyle.ts`, verify the `ProviderModelMetadataFields.tsx`, `ProviderModelModalityOptions.tsx` | Local selected/Hover color, text icon and cover margin remain                                                 |
| Names interacting                              | The Header of `InlineEditableProviderCard.tsx`, `ProviderCardSections.tsx`                                     | Name of the current editdraft, Enter/blur/Esc, input method, event                                            |
| submit isolate                                 | `ProviderDraftSave.ts` and `commitPendingDraft` calling points on the card                                     | Only adjust the field extraction when necessary; other fields usually save and do not carry unconfirmed names |
| Shared Scheduling                              | `useIdleTrigger.ts`                                                                                            | Only verify consumption points, without modifying the overall timing behavior or delaying constants           |

The first step is to use the DESIGN.md checkpage style and interaction baseline, then replace the name with the regressiontest, and then perform two local changes, and then the final batch veriy. If Todo 130 / 131 has landed, do not restore the old layout to the latest configuration.

This Todo only deals with these two issues, not reconstructing the entire Provider card, not new mode, confirmmadialog, shortcut or other buttons.

## 4. Verify the list

| Case    | Scene/action                                                                                             | I have to assert                                                                                                              |
| ------- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| S122-01 | Deep shallow topics, mouse stays in the original location, repeatedly switching images/capability/MFJS   | The selected/unselected bottom color is distinctly different; the text, icon, size are unchanged                              |
| S122-02 | Uncovered/personal coverage × On/Off × Hover/ Keyboard focus; mobile touch                               | The border only represents coverage, and close hover is not open, with no new ring/reset box; touch-state is recognizable     |
| S122-03 | Edit the same page number box/map box with other settings page controls                                  | Option style modification error; fixed lock option still not switched                                                         |
| N122-01 | A changes B, keeps edit longer than the original idle time, and then presses Esc                         | timeout does not save, Esc restore original name/exit; push timer or trigger cleanup again and do not write B                 |
| N122-02 | A changes B and then outflow with Enter/click                                                            | save correct name and one occurrence; unchanged/empty along the original rule                                                 |
| N122-03 | Submits addresses/API Key automatic save, connectiontest and other items while the name is not confirmed | Other field is not associated with the original mechanism save, unconfirmed name; Esc does not remove other field intentions  |
| N122-04 | Esc blur/cleanup; switch Provider; save backpack delay                                                   | No mention of the name of the cancellation, no coverage of the new Provider or update generation of the state                 |
| N122-05 | Input/Candidate Enter/composition end                                                                    | Not intermediate confirm or timely save name; formal Enter/Esc is still available                                             |
| N122-06 | Name savesuccess/failure, go to edit again                                                               | successdisplay authority new name; failure with feedback and retrypath, no fake success or automatic compensation of old name |

- The name uses the real component event and the controlled time/Promise test; Escape cannot be mapped as cancel, but must verify the actual save call/output.
- APP interacts with E 2 E,verify start editing, pause, Esc, Enter and decoupling; observe write through test Service/isolate Repository without modifying the actual account configuration.
- The style must look at the actual computed style of the browser and the interaction with the screenshot, and cannot only assert the class name. Double-theme, desktop/mobile representation veriy, not style computation examples when running acceptance.
- Recover and repair the necessary UI logger/testsave evidence when recording, without printing the API Key; comment explaining the reasons for the underlying color conflict and name submit ownership.
- Code implementation by warehouse execution architecture, typecheck, lint, related monometry and E 2 E; unusable end as a real account, not for unrelated fault extensions.

## 5. Currentstate

2026-09-11 is implemented in an independent stabilization branch; the start-up freshness has been approved, without changing the actual Provider data.

After completion, the actual changes, screenshots/write proofs, test and submitrecord are added, and the product repair has been approved without repeating the old problem by writing it down.

### This round of implementation and evidence

- Name does not call idle schedule/cancel, Enter/blur Clearly insert save through nameConfirmed, other saveentry point default excludes name; Esc before cancelledit status is withdrawn, no write-offs are compensated. Switch Provider, remove the old edit status and discard the old feedback revision. The original timing of the connection is unchanged.
- test first replicates idle, misplaced, Key save band name. The repaired 109 single-use test was passed alongside the Todo 115, including IME, one-time confirmation, Esc blur/cleanup, Key retention, savefailureretry and target switching. The new scheme is not yet available.
- The model bloption uses the foreground 15% undercolor, hover/focus 20%; close, text box/Map input branch unchanged. The real browser for the image/capability/MFJS shows a difference in the bottom color, while the text/icon color, size, and boundary coverage remain unchanged; the fixed text remains locked.
- 6 browser component case passes; the computed values of the dual theme/representative width and the screenshot save at `/tmp/pixcode-provider-settings-batch/header-options-*.json`, `selected-*.png`. The screenshot has been actually viewed, not only asserts the name of the class; the machine lacks a Chinese text body, and the Chinese visual font is not allowed.
- The root typecheck/lint has been changed to Electron createprovider helper for more menus. The final batch of receipts is covered.
