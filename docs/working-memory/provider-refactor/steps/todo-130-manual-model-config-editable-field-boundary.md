# Todo 130: Smart configuration switches and manual configurationfield boundaries fixed

> 2026-09-12: [Todo134](todo-134-model-editor-basic-advanced-draft.md) hide MFJS/output type, MFJS withdraws from manual editable schema; retains this text to consolidate the general mechanism of the editable field. The MFJS row in the historyfield table below is no longer valid.

> 2026-09-11 execute result:**local implementation completed with local review, and the entire batch is finally accepted for execution\*\*** Field schema defines editable sheets, extract/cleanup both reuse schema structures; manual rule retains the system baseline as current, and complete execution of access is not loosened. The file codec only standardizes the strictly legal old complete manual rule, and subsequently save to write new forms; unknown/damaged forms are still rejected. Todo 131 / 125 layout with assistance of alternative access is not covered by this item.

### Implementation and review of evidence

- First write the two-field failure test, the old schema reject the new manual form; then write the codec/draftfailuretest, and catch the problem of the hiddenfield still being localized. After the implementation of the Provider, the Provider Node, the relevant UI draft/component 42 file 498 is passed. The new real temporary Repository write/reboot/off test was followed, which was passed by 8; the final draft-oriented 37 was passed by the non-compounded.
- `manual-model-config.ts` derives from the new schema of shared strict leaf pick, the type derived from z.infer. The new field default does not enter the start-up contract; `enabled` is optional/null, the default remains, and false is the valid manual value. Synthetic pre-editable base lines overlay manual values, and the directly constructed residual rule cannot be executed by inheriting a complement.
- Strictly file boundaries exposed `ModelPropertiesConfig.toJSON()` to JSON in the unrecurrent input/output calling format, resulting in undefined system key confusion validation of class instances; modified nested sequencing, instead of loosening schema or silently accepting hidefields. The old legal full manual form is extracted locally from the codec, and the new API write still rejects the system field. The default selection, sequence, and independent boot of the actual file are retained; the bad old file protects the original testcontinue.
- The UI deletehide map/tool-call draft responsibilities, audio/fixed text is no longer materialised by the editor; close only save editable content. A→B does not return A configuration when not resolved; clears the editable coverage only by clearing the existing system sheets/activation without mistaking it. The switch always displays, only saving disable.
- Browser authentication Hook+dialog 390 / Chinese / Light color, 1200 / English / Dark color, two passes: empty ID no request, switch operable, after closing in the parsing, old success/failure does not cover draft, no save and page exception. Newtest is still a separate browser component Verify, and does not claim to run Pro/Electron/Mobile shared-host virtual machines.
- Root typecheck: Root lint 0 errors / 41 has warnings and architectural violations of 0. The full execution of the schema is not released, the API request/Selection/Mode is not changed, the new protocol, version number or the universal migration is not available. Whether the old format has ever been released has no additional external release evidence; localread standardization of the old complete format provides strictly established scope, and does not claim that the verified version has never released a version.

> [Todo131](todo-131-model-settings-smart-config-placement-and-restore.md): 2026-09-11 moved the smart configuration to the model ID right and bottom of the mouse restore button, replacing the local constraint that did not change the layout; field attribution, manual schema and save synthesis are still in the Todo, both of which are to be executed.

> State:** to be executed, the program has been confirmed\*\*** 2026-09-11 users confirm the closed-end smart configuration only with the page-editable field plug required to complete the planning; this round only writes Todo, without authorization, thus implementing the product code immediately.
>
> The key decision: the switch always displays, only disable in save; manual configuration only saves the complete editable field, systemfield still with current model and access configuration analysis, update. The new whidefield editing entry point.
>
> Compatible range: The user may have officially released the full manual format of the app. The projected release schedule does not preset complex migration, new file or versionupgrade; this is a current judgment, not written as a verified release fact.
>
> The following is a list of the most commonly used names for the name of the country of origin: This Todo replaces the previously recommended unreadable switch and manual switch mode, consolidates the entire configuration of the modelfield and removes the old rule of the system baseline; other completed actions, evidence and judgments are not reopened. [Todo 90 Added/edit shared draft](./todo-90-model-add-edit-shared-recommended-draft.md) [The video was shot on the internet and was directed by the director of the video game company Todo 92.](./todo-92-model-smart-config-and-override-feedback.md) [The first is the "Todo 104 schema"](./todo-104-pre-release-schema-review.md)

## 1. Background and Verified issues

The user feedback modelsettings page can sometimes not be stopped using smart configuration. The discovery:

1. `ProviderModelMetadataDialog` is disable when the smart mode and ID is empty; disable when the recommendation is not ready; has an ID but is not recommended and is not pending.
2. `useProviderModelDraft.pending` expresses a string that needs to be parsed but has no result string, not the same as the request being executed; the parsing failure may have remained true. Automatically resolving failures are swallowed up by idle scheduling, users don't necessarily see the error, and can't turn back manually.
3. Directly unlocking the switch exposes save flaws: A changes B, B has not yet resolved to close, and submits may have the maximum output mapping of the `currentModel.config` replenishment of the original A's hide.
4. When the new model is not recommended, even if the visible field is filled, manual save still requires the `maxOutputTokens.map` to be hidden, and the missing report is the maximum output Token error.
5. The domain layer also consolidates the entire configuration: `manualModelConfigSchema` is enabled only from the derivative of the complete configuration; `ModelConfigRules.resolve()` is enabled only when it encounters a manual rule. The UI is not enough to satisfy new semantics.

2026-09-11 uses the warehouse real Hook to verify 7's isolation from the dialog components by asserting the behavior of the **current problem**: normal/empty ID/waiting switching state; resolve failure to remain disable and click-free; manually restart failure pending after pending; the old A map does not disappear; the field is still reported when the blank map enters B. There was no formal regression after the repair, nor was there a live confirm user failureerequest that time.

Check local `HEAD=615657da82`; freshness check prompt staging Backward origin/staging 5 Submit, the relevant Provider schema,rule and save implementation is consistent with this remotereference. The cycle does not merge/rebase; it must be re-checked and aligned with the actual development baseline before implementation. No product code, no real account, no configuration file or request changes.

## 2. First layer: field attribution

| Page editable, manual mode by user management                      | The Configuration Path                                                                          |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| The context window                                                 | `properties.contextWindow`                                                                      |
| The maximum output Token limit                                     | `optionSpecs.maxOutputTokens.max`                                                               |
| Image, video, and PDF input                                        | `properties.inputFormat.supportsImage / supportsVideo / supportsPdf`                            |
| System messages in structured output, native search, conversations | `properties.supportsJsonSchemaOutput / supportsNativeWebSearch / supportsMidConversationSystem` |
| Level and Logical Parameters mapping                               | `optionSpecs.reasoningLevel.values / map`                                                       |
| MFJS tool Schema                                                   | `properties.requiresMfjsToolSchema`                                                             |

| Page cannot edit, and does not harden with manual mode | The Configuration Path                                                        |
| ------------------------------------------------------ | ----------------------------------------------------------------------------- |
| Maximum output Token request parameters mapped         | `optionSpecs.maxOutputTokens.map`                                             |
| tool call capability                                   | `properties.supportsToolCall`                                                 |
| Audio input capability                                 | `properties.inputFormat.supportsAudio`                                        |
| Fixed text input, text output declaration              | `properties.inputFormat.supportsText`, `properties.outputFormat.supportsText` |

Model ID belongs to identity, enabled to independent activation; both are not rewritten for switching mode. enabled continue to retain existing optional/null semantics and personal specification values, and copy a disabled coverage from a valid configuration when not closed.

The Cable Edit protocol is an explicit product field contract that cannot be inferred by the current DOM control whether it is disabled, client type, or instant state. The lock controls in save, no IDs yet, etc. will not change attribution; new internal field defaults will not enter the initial firmware range, and new user settings must explicitly adjust the agreement with the test.

The system's responsibility does not mean that it writes true/false or fixed parameters names, but that it continues to provide facts through currentrule sources. The system field is not based on UI default values, nor does it automatically write `{}` mappings to solve the Saveerror problem.

## 3. Level 2: Manual schema and write boundaries

### 3.1 Target shape

Preserve the exact rules of the existing Provider/Model, `manualProviderModelRules` collection and nested name; do not re-mode the protocol. `config` in manual rule requires** editfield complete**, no longer requiring system field.

For example, in the optionSpecs layer, the interface is used for discussion of shapes only, to achieve a schema derivation type):

```ts
interface ManualModelOptionSpecs {
  reasoningLevel: {
    values: readonly string[];
    map: string;
  };
  maxOutputTokens: {
    max: number;
  };
}
```

The properties layer is editable by 2; input format only requires three images/video/pdf. The editable sheet retains the original type and validation: positive integers, validated levels are empty and non-repeatable, validated CEL, etc.; false is the valid user value, valid `{}` validated mapping is processed according to the original validation. The whole layer cannot be changed to any partial, resulting in manual field loss and succession recommendations.

### 3.2 Implementation of the Principles

- Derived from the existing sheet schema with pick/omit/extend, the type uses `z.infer`, without maintaining a second handwriting type or validation.
- In the Provider domain declaration manual field contract; UI replicates it or exports field extraction functions, the domain cannot reverse the import UI component.
- schema save extract and decode overlay using the same attribution basis, avoiding three different lists.
- The new write manual rule does not allow system fields; you cannot write back `currentModel.config`, old personalConfig or full input format by hand through object spread.
- The original restrictions include keeping member validation, repeating ID, not renaming built-in model, revision, conflict member/order/rule atom submit etc.
- Smart models are still scarce in semantics; page cannot be automatically covered by a newhidefield with conservative display of initial values. This round of expansion does not prohibit all advanced configurations at other entry points, and the clear problem is focused on editor materialization and manual rules.

## 4. Third layer: Final configuration synthesis

The current entire empty logic needs to be replaced by a synthesis of the system field that is preserved. Using existing rule engines, rule levels and Host/CLI synchronous source parsing, no second set of manual Registry tables is created.

```text
current Provider / model / API The format / Base URL
                    |
             existing system rule analysis
                    |
        The field responsible for extracting and retaining the system + Starting off semantics
                    +
             The full manual can be editedfield
                    |
               The final model configuration
                    |
           The whole thing is perfect./Validation is executable
```

It is important to ensure that:

1. The manual editfield no longer follows the system recommendation changes, and is rejected by the manual schema when missing, and cannot be silently added.
2. System fieldcontinue is valid from current status analysis, Builttin update and access changes; it does not freeze to personal configuration.
3. After A changes B, there is no base line or cache system field from A; the user can still editdraft the user has the clear intention to do so.
4. close smart configuration only stops the recommended value to automatically write back editable forms, without stopping the system rule analysis of the final model configuration.
5. Access to the complete configuration of `completeModelConfigDataSchema` and Registry is strictly continuous; the manual mode does not tolerate the absence of the required field to execute.
6. The Model/Request is running an existing freeze lifecycle that has not been created; it is effective as per existing Registry update and the next model to parse the boundary.

## 5: Level 4: Page and draft lifecycle

### 5.1 Switches and modes switches

- The switch is always displayed, and the `disabled` is controlled by saving only; no ID, in-parser, in-parser failure, no recommendations.
- close save has editableinput and fills in the currentmodel with the valid editable recommendation value. Unobtained numerical values, reasoning levels and mapping are left blank; the capability control does not declare it as a recommended result by following a clear form initial value.
- The code is not copied by the Hidefield; the `maxOutputTokensMapValue`, etc., should be deletedraftsave if used only for solidification purposes. The system values that are used to show the purpose of the presentation are read-only and do not enter the submit object.
- When you remove save, you can revert to old models like `draft.map?? currentModel.config.map` instead of using a new fallback to cover up the missing ones.
- After closing, there is already an edit substitution/identity validation, which makes the result invalid while recommending, and stop to manual form application recommendation; no additional createrequest/statecache.
- Restarting the personal coverage and recommendations as current, while still removing the editors management scope; the new edits are retained, enabled and unchanged.
- pending can no longer decide whether the switch is available; if it is still used for recommendation display or submitpreparation, it is not possible to rename or reconstruct the entire async Hook to change a switch under actual duty.
- The mode switching is only modifying the draft; save is dropping, cancel is not writing, failure is maintaining edit. New and edit share the same logic, retaining the identity permission difference.

```text
Recommended analysis/failure
      |
Close smart configuration of the user
      |
Freeze the editdraft, old recommendation backpack fails
      |
Manual edit → The validation of the field can be edited → Atomic save personal rule
      |
System field is still running Registry Synthesized; not delayed by response write manual draft
```

### 5.2 The two types of error must be distinguished

| state                                                           | Treatment                                                                                                     |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Editfield is missing/illegal                                    | Block save, locate the actual field                                                                           |
| The field can be edited but the system configuration is missing | Allows save legitimate personal rule; model to remain unenforceable in Registry and show configuration issues |

In the current model, incomplete models can be fixed in settings, and the candidate mechanism that cannot execute the algorithm can be corrected. `maxOutputTokens.map` is no longer reported to users as limitinputerror, no newwhidefieldeditors, and no real modelcreatecheck is released.

## 6.Compatible is kept light on the condition that it is not officially released

The user's ruling on the previous round of complex compatibility concerns was: "No, this shouldn't be a problem". The wheel therefore does not preset versionupgrade, double-write, new file, complex migration or rolling system, and does not extend this risk to independent engineering.

- A bounded release fact check is performed when implemented; there is no evidence to the contrary, and the branch does not process corrections in the release format, requiring no compatible all iterative intermediate modes.
- The full manual record of current development environments may be available, with local standardization: retain the editable field, provider/model identity and enabled; the old consolidated system field does not participate in the new manual coverage. The default configuration is not deleted, the default configuration is not reset, the default provider/selection/order is not associated.
- Check codec and rewrite after reading the Repository to ensure that the personal view is not lost after the old complete manual record is broken by the new strict schema. Only clear border processing of old manual structures, without swallowing all unknown fields/illegal files.
- If the implementation is clear enough to show that the complete manual format has been officially released, there is evidence and necessary compatible adjustments; no user interface should be rewritten as a validated permanent compatible exemption, nor should it be pre-written to assume complex design.

## 7. Modify location and implementation order

| Levels                 | Main location                                                                                                   | Purpose                                                                                            |
| ---------------------- | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| field agreement/schema | `packages/provider/src/config/rule-data-schema.ts`; recycled `packages/shared/src/model-config.ts` leaves       | Manual requires only editfield, not undermining the final complete schema                          |
| Rule synthesis/write   | `packages/provider/src/config/model-config.ts` ✓ ConfigService/Facade existingwrite boundaries                  | System field inheritance, manual field clear coverage, maintaining atomicity and permissiveness    |
| draft/submit           | UI `ProviderModelMetadata.ts`, `ProviderModelDraftState.ts`, `useProviderModelDraft.ts`                         | Only objects can be edited, remove the old model and hidefield back                                |
| page                   | UI `ProviderModelMetadataDialog.tsx` and existing controls                                                      | Always display switches, disable only in save; no editors added; no layout changes                 |
| Local format           | `packages/provider-node/src/provider-config-file-codec.ts`, `personal-provider-config-repository.ts`, as needed | Locally dealing with old development records to prevent decoding/normalisation of rewriting errors |
| Verify/factsync        | Current schema, resolver, draft, components, repository and settings E 2 E                                      | verify the full link, and the stable facts of the updated Design V 2 after implementation          |

The UI path is relative to `packages/ui/src/settings/model-provider-section/`. It does not require that each file in the list must be changed, and that it is executed in a real reference and test manner.

The following is the order of implementation:

1. update This Working Memory is related to caseexpected, which is a replacement for the old default test; the following old Todo historyverify has been passed without being rewritten into new semantics.
2. The first is to connect schema, rule synthesis, save boundaries and local read-write standardization.
3. The draft extraction and switch were modified, and the UI was written in a new shape, and the Host still had half-finished state of the old complete schema rejected.
4. The final configuration of the batch veriypagesave/reboot and actual Model create, and the final result is returned with the submit. Smallfield modifies the non-repeated trigger full-volume build.

## 8. Verify the list

| Case    | Settings and actions                                                                                              | It must be proven                                                                                                                                         |
| ------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M120-01 | New/edit, no ID, in the analysis, failure, no recommendation, switching mode                                      | Switch is available; saving disable only; switch from smart to manual                                                                                     |
| M120-02 | A changed B, B has not been resolved, closed and can be edited and saved                                          | No system field backwards A; no hidefield in the saverule, and the final internal configuration from B                                                    |
| M120-03 | Opening the Provider, closing the dialog, and reversing the analysis.                                             | Old backpacks do not cover current manual/new generation draft; no additional automatically activate intelligent configuration                            |
| M120-04 | Manual configuration fixed editable values, system updatecapability and mapping                                   | User field unchanged; system field update; disable original semantics unchanged                                                                           |
| M120-05 | Manual missing or a mandatory editfield, or input system field                                                    | New write schema accurately reject; false and legal CEL accepted as original constraints                                                                  |
| M120-06 | See field complete but system maxOutput mapping missing, save after trying to create Model                        | Personal rule can be saved; candidates have accurate system configuration issues and are prohibited from executing; no false reporting of numerical error |
| M120-07 | Develop an environment for the old complete manual record, including other Provider, defaultselection and sorting | Local standardization retains user value/identity/activation, no file clearance, no unrelated field loss                                                  |
| M120-08 | Save, cancel, savefailure, revision, conflict, restart and edit                                                   | The correct mode and value; unwrite; failures retained; new edit not recommended by Restore                                                               |
| M120-09 | Smart mode not touching field/ obvious coverage/ obvious false                                                    | The remaining rare intentions were not to create a hidefield coverage due to the wheel.                                                                   |
| M120-10 | Desktop and mobile have the same configuration as CLI/Host consumption settings entry point                       | field attribution and final configuration consistent, without new endpoint write fork; no remote identity/message flow                                    |

- schema, rule, configuration synthesis, codec and draft use directed monometry; test real class/border, not just assertbutton disabled.
- APP interaction must complement E 2 E, covering clickclose, fill, save, restart and cancel; the pending smart configuration case is according to the E 2 E lifecycle update, without the history being passed when the new acceptance is made.
- Keep running evidence: component reset/draft with save payload, read-back rule, final Model configuration. Logging requires compliance with the UI logger, avoiding printing credential; requestverify uses isolated transport, not using actual services for check mapping.
- The desktop and mobile phone retain the original shared-host, continuous/replayable boundaries without changing the account allocation, owner, queue, workspace identity or the current session configuration.
- Before implementation, check the boundaries of the architectural skills, run `pnpm architecture:check --changed`, `pnpm typecheck`, `pnpm lint`, and the related single measurements with E 2 E; the actual end of the code cannot be verified, such as the actual account balance.

## 9. Non-target and delivery state

No new whidefieldeditentry point, no renaming of all smart/recommended types, no adjustment of modeldirectory/Builtin recommendation values, no change of authentication/plan/remote/composer, no implementation of Todo 128/129, and no re-creation of personal configurationfile architecture. Todo 125 Question No. Description and documentation independent processing are not in the blueprint.

The risk-focused field extraction is incomplete, the old value returns, the system field is rewritten, the manual missing item is recommended to be covered up; the above test can be verified directly. The whole batch of the material is kept reviewable, without the abstraction of a new framework for each leaf.

The round of investigations, judgments, target structures and verification plans are only completed. The official test, product implementation, actual save/request acceptance are all to be performed; the actual file changes, verification, submission and remaining items are completed after implementation.
