# Todo 90: Unified Added, Editmodel smart configuration and draft behavior

> 2026-09-11: [Todo130](todo-130-manual-model-config-editable-field-boundary.md) has replaced the rule in this article that recommends unprepared disable switches/manual full configuration consolidation and full validation: disable in save only, manually only require editfield, system fieldcontinue analysis. **Todo 130 pending implementation**; the context of the old implementation and acceptance is stored as history, not meaning that new semantics have landed.

> verify attribution update (((2026-09-09): This article is about the remaining default/failure/manual promotion uniform transfer of [Todo102](todo-102-verification-debt-closeout.md), close to the independent verify sequence in this article; history evidence is preserved, transfer does not represent test approval.

> state: Pro joint acceptance has been achieved and completed, see 8 section. The recommendation for the text has been completed. I'm not sure what I'm saying. `8fba2cb9dc` 2026-09-08
>
> The main check lines are `c3e5fb37c2`, `provider-refactor-e2e-recovery`.

## 1. Target and current status

Added model can also select the smart configuration template (sorry if you follow the recommended configuration template). Add and edit shared configuration and interaction, and no longer different recommendation configuration behavior due to different entry points.

2026-09-08 was added: retain the switch, not replace the restoredefault button; after closing, no longer recommended matching with the model ID, all configurations are required, and no personal coverage borders are displayed. Modeling, integrity and save are the responsibility of this section, and the final control style is [Todo92](todo-92-model-smart-config-and-override-feedback.md). This section and the following update will replace the current front-end fixed mode with a new ID-parseled front-end.

Current has confirmed three gaps:

1. `ProviderModelMetadataDialog.tsx` is only display switched on `mode === "edit" && inheritedConfig`, and the recommended configuration is not visible in the add-on mission.
2. The link is only sent through model configuration, without passing through save `useRecommendedConfig`. It's not just a display switch that doesn't save mode.
3. Adding ID changes will unconditionally clear Context, Max Output input; this step is not available when editing. The two drafttupdate logics are separated and must be closed by a uniform rule.

The personal new model allows for ID changes when editing; the successor model is read-only. So the modification of the model ID is not a unique scenario. The use of the term "exclusive" in the discussion was abolished.

## 2. Product rule has been confirmed

### 2.1 Only retains the necessary differences

| Content    | Added                                                                            | edit                                                                   |
| ---------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Initiated  | New Modeldraft, default following recommendations                                | Save the personal configuration, pattern and the current edit baseline |
| model ID   | Input must be checked, save time repeated                                        | Individual members are modifiable; successor members read only         |
| saveeffect | create individual members and their configuration, pattern, and keep them sorted | updateconfiguration, mode; rename the atom when changing the ID        |

Recommended configuration analysis, switching mode, fieldedit, validation, cancellation and failure retaining draft, all shared. Preserve the necessary `add/edit` identity information without using it as a fork condition for recommending switches or configuration conversions.

### 2.2 Switches and drafts

- Switchcontinue is placed in the same save, cancel operation line, and uses the existing internationalized key with Switch, renamed to `Smart configuration`, without restore the entire reset button. Description: Automatic matching recommended configuration based on model ID, allowing for individual modification. The first is the "Too 92".
- Whether it is available depends on the current ID or whether the recommended baseline has been analyzed, whether it has been added or edited, or whether it is judged by the Provider brand.
- When the display default is enabled but disable, the switch is not provided when the baseline is not recommended. Unloading cannot be mistaken for unrecommended.
- close follow: fill the current draft's valid configuration in the editor management field, retaining the edited content, and not copying the entire Provider/Account configuration.
- After closing, all model configurations must be complete: display true fill values, no longer display recommended placeholder; numeric values/Mapping are filled out without inheritedConfig. false is a valid value, and legal {} is also valid. hidecapability and valid request configuration remain complete; do not fake a full snapshot when the field is not ready.
- Fixed mode does not search for or update recommended configuration according to model ID, and modified ID does not reconfigure. Recommended update cannot affect the fixed field; service end save and runtime cannot complete the missing field with a fixed configuration plug.
- Restart: Remove personal coverage within the editors management range, restorecurrent ID recommendation configuration; then the new edit field should still be saved normally and cannot be removed by the restore recommendation action.
- Just change the draft. Clicksave is persistence; cancel not write, failure retains draft. The rule for prohibiting repetitive submission/close during save is to use the Todo 89 version conflict.
- Model activation does not fall under this switch: edit retains the original enabled, enabled=true when added alongside create; modify activation without changing mode.

### 2.3 Modifies the model ID's unified rule

```text
Added / edit personal modelID From A Changed to B
                     |
          +----------+------------+
          |                       |
       Smart configuration is on             Smart configuration close
          |                       |
  by Provider + B Analysis of the recommendations     Not by name
  Uncovered Field use B Recommended value    Keeping the configuration clear
  Keeping clear personal coverage          Not automatically restarting the smart configuration
```

The following steps are not the same: the former retains personal coverage and the latter removes coverage. Do not consider individual coverage to be exactly the same as recommended value A as not being covered; the basis is the individual draft, rather than the inverse conjecture of Effective value.

Both entry points must not unconditionally clear Context, Max Output or other fields that have been filled in due to the change in ID. Fixed mode only allows save through validation by full configuration; no sneaking B should be used to supplement the fixed configuration array.

Async processes the shared existing `useModelConfigResolution` without the use of a second set of time or retry mechanisms:

```text
request A -> Changed to B -> request B -> B Returns: Applied
                               A Late: Dismissed
closedialog / Changing Provider -> The original editrequest failed
Close smart configuration -> In the process of recommending request fails; no more name matching
Open the save mode -> Wait for the current ID The recommendation for completion of analysis and validation -> Submitted by Atom
Close mode save -> Validation of the full personal draft/Identity/version -> Submitted by Atom
```

Cover A→B→A, return the original ID, and the same ID, but Provider is not the same as open→close→open boundaries. The result of the old backpack, the old recommendation or the previous dialog cannot participate in currentsave; the mode to open the failures is to retain input and allow retry/cancel without using the outdated result success-faulting. The fixed mode does not prevent the complete personal configurationsave from being recommended for service failure, but the formal identity, permission, repeat membership and version validation remain unchanged.

### 2.4 Recommended configuration matching tips text

- 2026-09-08 additional ruling: Chinese unification for the ZX has been matched to the smart configuration array, and the replacement ZX has been matched to the model to the recommended configuration array.
- The English sync is `Smart configuration matched for this model`.
- Reuse the existing international key `settings.modelProvider.modelDefaultsLoaded` without adding new state or judgments due to changes in the text.
- This item modifies only the text instance of the prompt, without changing the recommended configuration resolution, the prompt time to appear/disappear, follow pattern or save behavior.

## 3. Implementation range and state attribution

The model is planning. The change layer: presentation, draft-default, validation, commit-effect, persistence; not including session restore.

| entry point             | Share the implementation/draft owners                                              | Source of recommendations and validation                                              | submit and persistence                                                                                  | End and isolation                               |
| ----------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Added model in Provider | ProviderModelsSection → Public configurationedit Logic/Dialog; this is a new draft | Target Host resolveModelConfig; public draft conversion and end-of-service validation | Add PersonalModel through configuration mode, ConfigService through a single Personal Repository update | Desktop/Web sharing; writing target environment |
| edit personal model     | ModelRowInput → Same public edit logic/dialog; already configuration initialized   | At the same time, maintain the baseline revision and rename validation                | savePersonalModelDraft; configuration, mode and the need to rename the atom submit                      | No impact on other Providers/other models       |
| edit Legacy Model       | At the same time, ID is read only.                                                 | Current inheritance baseline; member permission independent judgment                  | Model configuration save; not modified as a succession member                                           | Account, template inheritance and membership    |

### 3.1 Public logic and the boundaries of save

- Extract real repeated draft initialization, model conversion, recommendation projection and submitvalidation after ID changes; retain the create/update thin entry point, not a generic CRUD or large form framework.
- The recommended fact of running is that the target host; Renderer only maintains personal edit intent and display drafts, and does not create another Registry/Overlay parser.
- Add links from UI callback, hook, Settings Service, Facade to ConfigService across the option mode field; the old call default remains as follows.
- Reuse already existing model metadata and complete validation. Create members, sequence, configuration and patterns are completed in a single transaction, and failure cannot leave the other half of the members.
- The `provider_config.json` format is not changed, there is no newmigration, no configuring required. Do not put the model in ModelConfig, request parameters or accountstates.
- The feature is not yet up and running, and does not add any compatible engineering to the old fixed configuration suite; it can retain and reuse underlying fields/logics such as useRecommendedConfig without having to rename them due to UI scripting.

### 3.2 Code simplification is a delivery requirement

User Added Resolution: When unifying behavior, clean up unnecessary code cleanup, not just add functionality.

- delete add/edit Repeat the recommendation field projection, mode switch and draft switch; do not leave the old implementation or parallel compatible path after calling public logic.
- Remove add/edit judgments that are not based on semantics, including switching only on editdisplay, adding IDs and forcing blank values, etc. Keep initialization, member permission, create/update these necessary differences.
- The cleanup has resulted in the loss of touched state, Effect, ref, callback, parameters, types, export and test kits. The individual confirm responsibilities have been replaced by public logic; no real personal coverage record, expired backpack isolation, version validation or save protection can be removed for subtraction.
- A fact retains a source; at different times, maintains draft, has resolved configuration and local Effective copies as three writeable states. Results are only used for baseline/display, personal draft expression user modification.
- Shared logic prefers a small number of clear conversion functions; only extract the hook when the lifecycle is actually shared. No generic CRUD, policy registration, plugin form or newly built compatible layer for old fork.
- When reviewing, list which iterative logics have been deleted/merged, which branches must be retained and why. The acceptance target is a single rule and fewer iterations, not a net deleted line number as an indicator, nor a sequential reconfiguration of the entire settings module.

### 3.3 Classification effects, code evidence and diagrams

| Levels         | Relationship/checkpoint                                 | Causes and Code Evidence                                                                                                                       |
| -------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| must-inspect   | Two entry points → same configurationedit logic         | ProviderCardSections, ProviderFormControls, ProviderModel MetadataDialog; current mode display is forked with ID update                        |
| must-inspect   | Draft → Recommended to resolve/submit conversion        | useModelConfigResolution,ProviderModelMetadata; not just the UI, but two sets of field conversions                                             |
| must-inspect   | Add/edit → Settings write chain                         | InlineEditableProviderCard → useModelProviders → providerFacadeServices → ProviderSettingsFacade → ProviderConfigService → Personal Repository |
| should-inspect | Mode save → Effective configuration, sorting, enabled   | Replicate existing fixed configuration integrity check and Todo 89 write boundaries, not replicate inheritance members                         |
| conditional    | Shared UI → Narrow screen, theme, language, target host | Switch the same line reasonably; use the target service, do not misspell environment                                                           |
| invariant-only | Settings save → Selection/Session/account               | Only use a save refresh, without changing the existing model selection, connection switching, executing protocol or continuous/replayable      |
| evidence-only  | The single measurement with Electron                    | Proving the new rule, not to expand to other business conversions by test calls                                                                |

Codegraph current is not available, using precise search and direct chain call to verify the write boundary; by shared component/service depth, about two-tier check, no unrelated operating domains are opened. The diagrams are both `surface.provider-settings → service.provider-settings` and can be duplicated with the recommended parsing relationship; adding the Todo source link does not add a second settings surface. Current implemented the fork record as bug-candidate, not to rewrite the above ruling.

## 4. Acceptance program and pruning

Major dimensions: Add/edit, personal/inherit members, follow/fix, recommend ready/missing/failure, ID changes, submitsuccess/failure Only select a combination of behaviors that change; do not make a complete list of all the Provider brands, plans, operating systems.

| Number of the number | Preposition and operation                                                                 | Must verify                                                                                                                                                                                                                                   | State/Layer of evidence                                                 |
| -------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| M90-01               | Add the input ID and analyze the recommended configuration                                | Switch appears on the save/cancel line; default follows, not ready can't close fixed                                                                                                                                                          | accepted; DOM + Pro Electron                                            |
| M90-02               | Close follow, editfield, save reopen                                                      | configuration complete, pattern false; subsequent recommendation changes do not change the fixed field; members and sequences are written only once                                                                                           | Accepted; service/configuration single measurement + Electron read disc |
| M90-03               | Add/edit: Fixed cut back follow, edit a field and save                                    | Old coverage removed, new edit retained; cancel failed to save; originally enabled not modified                                                                                                                                               | accepted; parametric monometry + Electron representation                |
| M90-04               | Add and edit personal model, follow state A to change B                                   | Uncovered field follows B; explicit coverage reservation, including coverage exactly the same as recommended value A                                                                                                                          | accepted; public logic + DOM                                            |
| M90-05               | At the same time, state A is changed to state B, or the required items are cleared.       | configuration and mode are maintained; no call by name recommended, no display recommended placeholder/cover style; incomplete fixed configuration in both UI/Host explicitly rejected, without implicit B-matching; false/legal {} available | accepted; public logic + service benchmarking                           |
| M90-06               | Delay A repackaging, cut B; cover A→B→A,close reopening, change Provider, close/reopen    | Only accept currentedit/identity/modus substitution results; fixed drafts are not delayed until recommended coverage; save does not use old resolutions                                                                                       | Accepted; Controlled Promise/hook/DOM, without sleep-touching timing    |
| M90-07               | No recommendations, failures to resolve, repeated IDs, version conflicts or writefailures | The wireless does not fake fixed configuration; error retains draft; no partial landing; inheritance ID is still read only                                                                                                                    | accepted;DOM+ service failure test                                      |
| M90-08               | Two modes savecancel, narrow screen/Chinese/deep shallow theme                            | The same interactive components are available; write target hosts, other environments are unaffected                                                                                                                                          | accepted; isolated test for Electron+ service                           |

pruning:

- Re-branded model: pruned, existing ID only read/service end member protection; check protection not degraded, no new permissions designed.
- The full set of the Account plan and the general Provider: pruned, shared member write and drafttrule; selection Account Add and Personal Modeledit representatives.
- True API/Bill/Selection Automatic switching:ignored, this item does not contain any of these behavior changes, E 2 E does not send true model request.
- New state list of the global formatting: pruned, this item is local form transaction, parameterized test and controlled async are sufficient.
- Undefined and requiring user discretion: no current; stop discussion if you need to change format, account permission or new automatic save.

## 5. Execute and compile

1. The test is performed by confirming the rule sync to the current valid `design/registry/settings.md` and replicating the above fork.
2. Share configurationdraft with the recommendation switch; add save mode, keeping the member permissions and atom write differences between the two entry points. Delete is replaced by repeated logic and invalid code, and you can't just take new code without clearing the old code.
3. Concentrate on reviewing ID changes, pattern switching, cancellation, submitfailure and late packing, and then perform final verification to avoid submitting side-by-side fork.
4. update `docs/testing/ui-polish-e2e-coverage-matrix.md`'s M 90 scene; write/expand case according to existing E 2 E lifecycle, new pending and promotion only after an artificial review. The current table is the acceptance program, not the record.
5. MacBook Pro isolation configurationverify add→ switch mode→save→ restart and edit ID; use a distinct A/B recommended fixture, without actual account data. Type check, Lint and affected single tests are passed through the post-submit, recordcommand, result, submit and unverify ranges.

E 2 E time sequence is waiting under normal UI conditions; the disorder is resolved using the controllable Promise single-test proof, without new fixed delay. The remote control is not used to control the remote control.

## 6. Relation to the existing Todo

- [Todo 82](todo-82-model-config-follow-recommended-draft.md): retains existing mode fields and draftsavesemantics; this item is complemented by the entry point and is supplemented by the final decision to tighten the fixed mode arrays that do not match/do not inherit the name array.
- [Todo 88](todo-88-provider-audit-regression-repair.md): Keeping the pattern repair, configuration integrity and bottom layout, and not re-forcing the repair.
- [Todo 89](todo-89-provider-settings-write-boundary-cleanup.md): write along the rare member, narrowly enabled operations, drafttransaction and failurerestore; do not re-verify links.
- [Todo 92](todo-92-model-smart-config-and-override-feedback.md): Responsible for the final coverage of the border, hover/focus, MFJS and layout; not implementing a second set of modes or saverule.

## 7. Implementing the record

| Sub-headings                                                                                          | state                | submit and veriy                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The following is a list of the most commonly used methods of calculating the value of a data set. 2.4 | It's finished.       | `8fba2cb9dc`: Chinese language text, valid Settings spec, related test and E 2 E notes have been synchronized. The `pnpm exec vitest run packages/ui/test/providerModelMaxOutputLookup.test.ts` 12 / 12 is passed; `pnpm typecheck`, `pnpm lint` is passed |
| Add/edit shared draft, smart configuration, add mode save and code cleanup                            | It has been achieved | 8 Z record real public entry points, write assembly, regression proof and pruning boundaries                                                                                                                                                               |

The text case item has been tested to restore the old text to non-compliance, then modified to implementation and verified; the Electron E 2 E has not been re-run, and no desktop or mobile interaction has been declared to have completed the overall acceptance of the text item. This add-on modifies Todo only, not the product code.

## 8. 2026-09-08 Subjects execution, review and acceptance

### The single link has landed

```text
Added / edit(Initiate, allow and create only/The update is different
       -> useProviderModelDraft
            -> Host Recommended baseline + Personal input/Source tags
            -> projectModelDraft / updateModelDraft
            -> resolveProviderModelDraftCommit
       -> Settings Service -> Facade -> Runtime The installation -> ConfigService Single transaction
```

- The smart mode only requires the baseline of the current Provider/ID; numerical input and explicit source are not deleted due to the similarity to the recommendation. The uncovered controls are retained with ID changes.
- Fixed mode materialisation currently draft, keep the audio, tool call, maximum output mapping and other hidden facts; stop name recommendation request. In UI reject, the Host uses the same integrity checkreject add and edit incomplete configuration; model running resolution is no longer missing from Built-in complements. enabled Independent, not modified by mode switching.
- When you open, remove the old model coverage (including the maximum output mapping of the hide); subsequent new edits are retained. The model runs through the entire relay of the new member, configuration/member/model atom save. No changes in file format or migration.
- Use existing idle/flush entry points to add edit substitution identity and request substitution validation; cover A→B→A,close re-open, change Provider,close re-open. The old response does not write currentdraft; the full fixed configurationsave does not depend on the success of the recommended interface. The file is inert during save, the page foot is locked.

### Delete and keep lists

| project                                                                                                                  | Treatment and Causes                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Added special touched ref, recommended field projection Effect, changed ID, cleared values, createdProviderModelAddDraft | delete; replace it with a public draft/source record, check reference and keep the actual DOM test added |
| edit custom resolveCurrentDraft mode, switch, complete tableverify and back-up cover                                     | delete; two entry points consume the same hook and submit conversion                                     |
| Add/editcreate and update branches                                                                                       | Member permission, renaming and revision validation are not repetitive logic                             |
| Use ModelConfigResolution,idle, scheduling, and service integrity validation                                             | Reuse, not introduced in the second set of retry/local Registry                                          |
| Defunct API format parameters and redundant default values                                                               | delete; actual format matching is still host responsibility                                              |
| Boolean SwitchField Packaging and without icons Select the box visual branch                                             | MFJS directly uses the same BooleanModelOption 92                                                        |

### Doing discovery and fixing gaps

1. Pro test Discovery Runtime installation still relayed the old four parameters, losing the new mode. The name of the binding method has been changed to the binding method and the undefined/true/false parameterization test coverage of the real ProviderRuntime→file→Registry has been changed; the entire chain is not proven by the Facade mock.
2. Recommended previews cannot inherit the old fixed mode markup; the Smart Preview of Settings Facade explicitly covers the mode, and the formal storage remains the same.
3. Only after focusing can level leave as it was; newregressiontest and avoid unchanged onChange.
4. Pro first round of testing WebDriver clear untrigger React inputevent; changed to real keyboard delete, then veriy blank input does block save. The test release does not produce validation.
5. Todo 92 Narrow Screen Screening Discover focused the title was cut, diagnosed and repaired.

### The border between evidence and acceptance

- The 24 file ** 317 / 317 **: Provider of the full package, draft/edit/recommend/style and real runtime/settings service. The main branch covering the M 90 - 01 07 is not just the UI feedback check.
- `pnpm typecheck` is passed; `pnpm lint` 0 errors, 40 items already have warnings; `git diff --check` is passed. The entire warehouse still has the historycleanup project, and the new public implementation has production calls; no code is associated with the unborrowed cleanup.
- Pro `desktop-e2e-20260908-105813-546`: SC 90 - 01 and MP-UI- 06 are both approved. Newcase actualverify adds fixed configuration, invalid draft, cancel not drop, save reopen, edit after reopening, retain enabled=false; oldcasecontinueverifyedit, sort with Model Selection, consumption capability.
- Pro `desktop-e2e-20260908-110410-575`: MP-UI-06 passed after adding a narrow-screen focus/title assert; English snippet in the dual subject has been read, without previous test previews being used as evidence.
- The new case is located in `settings/manual-review/pending/provider-model-smart-config.test.ts` and is not authorized to be translated. Account members are covered by the shared write border and the Provider full-package test, with Electron selecting individual Provider representatives; not all account brands are ranked.
- 390 px is a narrow-sighted interface for Electron that does not simulate real phone remote verification; it does not run real Windows UI/account interface. No changes to the target host path, continuous/replayable, session or account automatic selection, or to actual user data.
- The final extension of the regression `desktop-e2e-20260908-110541-867`: 3 spec ** 9 / 9 **(SC 90 - 01,UP- 01, MP-UI- 01 06,Todo 89 write repair entry point) Includes the final public component cleanup and narrow screen corrections; for final style/visual evidence see Todo 92 § 7.
