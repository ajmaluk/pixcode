# Todo 72: old built-in Provider configuration and model selection identity migration

> state: Complete implementation with phase acceptance (2026-09-04)
>
> 2026-09-08 Follow-up Decision: Selection migration for individuals/teams distinguished by current accounts has been replaced by [Todo96](todo-96-selection-offline-migration-and-resolution-consolidation.md), the old Coding Plan offline is fixed to the same domain Individual, the actual account corresponding to the valid selection analysis. The following are the traces of implementation at the time; real connectionsettingsmigration, OAuth/Team organizations are completely unaffected.
>
> The first is the 2026-09-03 update. Source: After the older version of `config.json` migration, the built-in planerror appears in the customprovider list.
>
> The roll boundary is set to the latest Todo 69: no continuous double-writing of the old field. This article is intended to complete upgrademigration without restore the cancelled duplicate program.

## 1. Problem has been confirmed

`builtin:*` entries in the old configuration can also be saved to `source: "custom"`. The current `legacyPersonalProviderConfigImporter.ts` was mainly screened by `source`, so the complete transfer of these built-in configurations to `standard-personal`, even the old plan Endpoint, account credential and model members were frozen.

The existing test only covers `source: "builtin"`, without covering the actual old data shape.

In addition, some of the old Model Selection's conversions were merely to move the Provider ID. The old version shared the individual and team coding plan ID, and the new version has been split into two providers; only copying the string cannot guarantee that selection after migration will still point to correct identity.

## 2. Provider configuration migration ruling

```text
Old config.json
      |
      +-- builtin:account-provider --> account-provider-apiJust move. API Key
      +-- builtin:pixcode ------> zai-apiJust move. API Key
      +-- Other builtin:* ---> It's not imported. Provider configuration
      +-- Other confirmed accounts/System configuration --> It's not imported. Provider configuration
      `-- True custom Provider --> Keeping the customommigration rule in place

current Built-in / Template + current Account Data from the
      `--> Provide built-in namesLogo,API Configuration, model and plan facts
```

- First identify the Provider identity retained by the old system and then process `source`; do not allow `source: "custom"` to cover the built-in identity.
- The only remaining old configuration of the built-in API is the non-empty API Key. The old names, URLs, Schema, Headers, management addresses, shutdown status, model members, ordering, context and other Model Rules are not changed.
- The API Key is dropped to the current `account-provider-api` / `zai-api` corresponding Personal configuration. Replicate current template; the current identity or template association required is not an old field copy, and the entire static configuration of the template cannot be copied for this purpose.
- Without an API Key, no custom copy is made, and no blank key covers are written to have valid values.
- plan Token, JWT, Dynamic Headers and old accountstate are not transferred to Personal, and are re-provided by the current account credential chain.
- True custom Provider continuemigration calls configuration, model member/order and legitimate Context Window; the rest of the model capability is discarded by default rule.
- The user can also use the user interface to determine the built-in identity without using the display name or URL. UUID custom Provider, even called the "PixCode" or "PixCode" server, cannot be deleted by mistake.
- The old `config.json` remained the same, did not generate backups, did not restore `model-providers.json` backwards, and did not release any new middle version compatible.

This is the first import of an old file. The `provider_config.json` that has been generated must not be re-imported, nor must it be scandelete by name to any item that is suspected of being built into a cache. ** User configuration that has already error-migration is only manually fixed, not specifically written to automatically fix code. ** This Todo does not automatically scan, delete or reset new configurations; it cannot be claimed that modifying the first import will automatically correct the data of these users.

## 3. How to move persistence model selection

### 3.1 Can be directly identified as a corresponding

- `builtin:account-provider` → `account-provider-api`.
- `builtin:pixcode` → `zai-api`.
- `builtin:account-provider-start-plan` → `account:pixcode-start-plan`.
- `builtin:pixcode-start-plan` → `account:pixcode-start-plan`.
- True Custom Provider keeps the original ID consistent with the Provider configuration migrationresult.
- `builtin:zapi`, which has been retired and has no current counterpart status, remains unbinding and does not createcustom Provider to be acquired.

### 3.2 The old Coding Plan by migration current account connection to the specific Provider

The old Coding Plan ID represents the same Family current used by the Coding Plan, and the old selection is still available when switching to Personal/Team. Therefore, the latest ruling here allows users to use the current account connection when migrating, without requiring the return of the person/team identity for that year.

```text
Old builtin:<family>-coding-plan
                 +
The same environment, the same Family current account connection selected
                 |
                 +-- Individual --> account:<family>-individual-coding-plan
                 +-- Team --> account:<family>-team-coding-plan
                 `-- Uncertain --> Staying in the air/Unbound, subject data still open
```

- `<family>` is only known as `account-provider` or `zai`; it cannot cross the Family selectionaccount.
- Using the existing account connection, the authority state does not write a set of tabs with Team to select the priority of Team tabs, nor does it guess from the modelist's first line.
- Team's organization/plan identity continues to belong to the Account connection, and does not include account credential or Team field in ModelSelection.
- This is an upgraderule of an old dynamic identity, not an account-first reversal when the current is running. After migration and save as new, normal restore recognizes the new field only, not reinterpreting the old field every time an account is switched.
- The account does not block historyopen when the account is not logged in or the connection is still unclear, does not add an unlimited barrier to log in; the selection control remains empty, allows re-selection, does not bounce empty prompt.
- No previous identity can be guessed from Configured Default, other Family models, or any arbitrary executable Provider.

After the dynamic identity success conversion, the new Selection is fixed at the relevant record-existentsaveentry point. Session savedcurrentselection during the current successrestore, not waiting for the next one to be sent; fileimport is fixed when a new file is first written. Reasoning The absence of a validation does not prevent the fixed Provider/Model from being validated. No write history request status, no batch rewrite history; write user selection for updates during protection. failure maintains normal storage error processing, does not claim migration to be complete, does not block historyopen, nor does it build a new migration scheduler.

### 3.3 Currentfield, model and Reasoning

- Current Model Selection is available with currentfields, and is not covered by the old field due to incompleteness. The new and old can't be judged by the field name alone: the old version may have written `modelSelection`, where the explicit old built-in ID retains still needs to be converted at the upgrade border. Convert only the context of the account allowed by this section and the identity of the selection itself, without adding the old field next to it; the common unknown ID or Registry look for failure does not constitute evidence of the old format.
- Keep the model ID that can be confirmed; the target provider does not remain unbinding when the model is not provided, and does not copy the old built-in model members to force selection satisfaction.
- The old field can determine the conversion of the expressed Reasoning into a one-way Decoder. When a new field is missing or fails, leave it blank at Todo 70, without stealing selection `values[0]`, `values.at(-1)` or other levels.
- The actual call information in historymessage records is processed separately from the next execution selection; no team query is used in the team query.
- Model/Reasoning that cannot be restored: empty, not automatically replaced, not played Toast, dialog or additional malfunction banners; not rejected for binding failure of the entire Session or task list. The actual execution failure still retains normal error feedback.

## 4. Scope of implementation and boundaries of reuse

The original format was used to replicate the small-scale identity conversion function; it was only used for migration entry points, not as a runtime name table or second set Registry. The entry point that requires account connection explicitly receives the resolved migration in context, and does not allow the underlying storage to directly read the overall UI state.

Implementation of interface: The shared migration function converts only the old Provider ID, explicitly receives the current environmentaccount service `PixCodeAccountAccess` (can be empty); does not readdisk, does not wait for login, does not query or scan Registry. The normal current ID is given to the verify domain, unknown `builtin:*` returns unbinding. The validity of the model member and Reasoning is still judged by the target Registry used in the field to which they belong. The context of the account, along with the existing `resolveCurrentAccountAccess` identity and connection rule, cannot directly refer to the save-only Family preference as the loginaccount fact.

Each item checks the following persistence entry points, records whether there is a conversion, gaps and corresponding test, and cannot only modify Provider configurationimport:

- Provider Config: Modify the built-in identity classification and the Built-in API Key exceptions.
- Account Settings: Verify the conversion of the old connection selection to ensure that the Coding Plan migration can get the correct current connection to the same Family.
- Session: Todo 70 is responsible for the sole Decoder, currentfield priority and unbindingrestore; this article provides a rule for converting identity, no longer a new parallel Decoder.
- Automation Definition and Run: verify the old model selection format; the old `provider` may represent the back end of the Agent, and may not be directly used as the model Provider ID.
- Reservation of the task: Reservation of the task is exclusive to the Provider/credentialsemantics, does not transfer the selection mechanism of execution to the normal Coding Plan; cannot determine when to retain the task, selection remains empty, no bounce left prompt; may not hand over incomplete selection to model execution.
- Built-in/custom Subagent: covers the statefile and the obvious old selection in Markdown, and inherits semantics unchanged.
- Bot Config/State: Access to Todo 69 once-in-a-lifetime v 3 import, and no longer directly covers the old file.
- Wiki,Configured Default,Recent and indeed the old persistence format Draft: verify the actual Reader, and cannot assume that the shared type has automatically migrated.
- Remoteenvironment: use the context of the environment and account configuration; connection to another environment cannot be used as history selection binding.

Each entry point should distinguish between the old structural migration pipes and the currentfield damaged pipes. The model name is not the only matching name, and the only way to avoid missing the old identity is to add the model name. Newly constructed or adjusted migration annotations use Chinese to describe the source of the old format, the one-time read border, and the old data retained for rolling instead of the current fact source.

### The relationship between Todo 69 / 70 / 71 and the following:

- Todo 69: Reduced rolling boundaries, bot file isolation; other areas do not continue to double-write.
- Todo 70: Session upgrade Decoder with unbindingrestore, using this text as a rule.
- Todo 71: current Composer Draft/Submission; not assuming the old Provider identity inference.
- Todo 72: Provider configuration classification, old identity conversion and access check for each persistenceentry point.

When implemented, the shared conversion input and test are determined and then storageentry points are connected to each Todo; if the relevant task is implemented, it is directly replicated, not replicated to create migration layers.

The following is the list of the countries that have the highest number of executions:

```text
68 Conclusion: The implementation model is consistent
        |
72 The foundationProvider ClassificationAPI KeyConverted and accounted context
        |
69: Bot v3 First direct import to the correct conversion
        |
70: Session Unbinding Restore, dynamic identity rewriting
        |
71The lasting Draft,SubmissionUnified and unedited
        |
72 Next: Access to verification in other areas, joint upgrades/Reboot/Verify and implement reports
```

The first import of the Bot/Session must be accepted after the final identity conversion access, and cannot be written to a new file and then relied on the old file read back to correct the identity.

## 5. Test and acceptance

First write the test and then implement it. The key is a non-sensitive fixture with a peer-attachment structure, all of which use false values and do not submit original credential and private account information.

- The built-in ID with `source: "custom"` still does not produce customomplan; the actual UUID custom Provider is unaffected.
- The built-in API leaves only the Key, and the current Template normally provides the remaining configuration; the empty Key does not cover the valid configuration.
- The first import does not change the old file; re-loading does not repeat the import; does not cover the current Personal edit.
- Account provider/PixCode covers individuals, teams, no explicit account connection; veriymodel identity and unbindingresult, not just whether the page appears as a provider.
- New field is preferred when new old field conflicts; model does not exist; Reasoning is missing/failed; Session history and task list are still open.
- The explicit old built-in identity in the older version of `modelSelection` has also been changed; the error in the field cannot be considered as a migration completed.
- Selection left blank prompt, not initialized by Composer or restarted by restore returns default value.
- The new Provider file has been kept unchanged, and does not start automatically correcting the error migration; users have been mistakenly migrated to the processed process.
- Perseverance points have a targeted test, especially automation old rear end field, default exclusive status, Bot v 3 and Subagent explicit selection.
- Interaction E 2 E covers the provider list after the old configurationupgrade, API use and the old sessionopen/resetcontinue; syncupdate with the old assert of the above resolution conflict.
- The re-roll verify Todo 69's promised read range, without extending the uncontinuous double-write array to an accurate restore all-new selection.

After execution, generate an execution report: list the processing results of each entry point, the actual veriycommand/result, the unverified items and the issues that need to be resolved. Fixed defects directly; unable to naturally identify identity mapping is discussed first, without the need to guess the passage of the filter. Error migration is only a manual fix, not an automatic fix for the Todo.

## 6. Execute the list

### Previous: Migration Bases from the 69 / 70

- [x] The first is the de-acute real old configuration, supplement classification/API Key test.
- [x] Repair the first import of Desktop with Standalone Provider; CLI allows for empty keys in old configurations.
- [x] Complete the background test on the old identity conversion and personal/team migration; save access in each domain as per the following paragraph and 69 / 70 execute.

### Next: Access and joint reception in all areas after 69 / 70 / 71

- [x] Each access/verification of the above persistence entry point is weighted with Todo 69 / 70 / 71.
- [x] verify dynamic identity fixed at existingwrite boundary; close and delete account connection does not reinterpret moved selection.
- [x] The following are the results of the tests: 2
- [x] Review whether the old field is running bypass, silent replacement, cross-environmentbinding and whether the old filewrite remains.
- [x] The report is generated and modified after submitverify.
