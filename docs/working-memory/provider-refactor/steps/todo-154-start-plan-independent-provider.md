# Todo 154: Start Independent Provider with Submit Experience Plan recommended

> State: The review round has been implemented and completed. 2026-09-16 executes Todo, Pro admin SSH E 2 E with the necessary check;verify the range and platform boundaries see § 8. The final target is [Design V2 §4.5](../design-v2/design.md#45-start-independent-provider-todo-154), the history judgment is [C25](../design-v2/evidence-and-contradictions.md#start-independent-provider-with-existing-single-connectionsemantics-25). The code facts and investigations correct the bias [Special research](../research/todo154-start-plan-independence-impact.md). Subsequent feedback: This article maintains the current delivery record; Air feedback and supplemental review final remedial decisions see [Todo156](todo-156-start-plan-followup-final-decisions.md), currently for unified implementation; Todo 155 maintains the original investigation, § 8 does not represent that the subsequent issue has been remedied.

## 1. Confirmed target

Start with current App login, cancel the separate connection steps, and be available simultaneously with current individual/team plan. This time, only Start was removed and the individual/multiple teams of Todo 101 were fully synchronized without starting up.

| project             | The final decision                                                                                                                                             |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Provider identity   | Keep `account:pixcode-start-plan` and `account:pixcode-start-plan`, do not merge ID, do not add a virtual provider                                             |
| Name and logo       | The two Starts use a single display name, along with the existing logo of the PixCode/account provider; the current brand filters decide which one to display. |
| Settings location   | As an independent Provider, the entries are grouped into existing WIS spectroscopy, reusing existing display and detail components.                            |
| details             | Just remove the connection/disconnection of Start, retain rights, quotas, receipts and model management; opendetails do not modify the paid connection         |
| availability        | Login, Start, modelenable and configuration integrity are still required to be obtained automatically through original validation.                             |
| Data from the       | No migration model selection, no new migration version, no upgradeconnections snapshot or bulk rewriting; retaining existing formats and readcapability        |
| New optimization    | When the user submits/creates, the same model of the paid plan is quoted in Start and thought option compatible, prompting if to switch                        |
| request competition | The validation, interrupt or restart mechanism of the token readwindow is used to protect existing accounts.                                                   |

The Unified Display does not produce a new executive identity. After cross-brand, save's old Start ID is not automatically changed to the new Start brand; the new Start brand usually offers an optional model. The model configuration is maintained without merging the two models, and without merging the user configuration.

## 2. Account state, model analysis and authentication

### 2.1 Current and rights separated

Keeping `current` means that it is clear to the current Provider whether the current account accounts match the context of the current account, not the current chat model, nor is it equal to the benefit.

- Start: matches current loginaccount brands, not dependent on individual/team selection.
- Individual/Team: Match current account brands and match current paid connection selection.
- Start can be simultaneously used with a paid plan; unselected personal plans are not enabled by this feature, even if they have rights. `current=true`
- Start dates can be `current=true`, `entitled=false`, `availability=unavailable`.
- The authenticity, rights, modelenable and integrity of the actual login are confirmed by the existing Account/Registry link; logins cannot be assumed only by remaining trademark settings.
- Off-Peak does not define current, and does not circumvent the account limit by omitting Start.current.

The Start connection key depends on the account owner, brand and type of Start, and does not include a paid connection; the Start team will not change the Start identity, and the account will still change. Verify the same identity as LKG, resetPrevious, revision, pair and pre-release account/settings without adding any new syncstate or token copies.

| state                                                                           | expected                                                                                        |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| No logins, no benefits, to be effective                                         | Show real state, without providing an inexorable Start model; no longer prompt connection Start |
| Productive and available model                                                  | Start offers a model with a current paid plan                                                   |
| Productivity and service end clear return to empty model                        | Clean up the dynamic model list, not using the old white list                                   |
| The following is the list of the official languages of the Republic of Moldova. | The first time there was no success of the fact that the fake was available                     |
| No specific expiration/credential available                                     | Save user selection and report the corresponding reasons, not automatically change the plan     |

### 2.2 Modelselection

Start the menu to find the only current account plan and map the menu to save the real Provider ID/modelId/options. Individuals/teams continue to use existing paid connection mapping, with the usual Provider and Off-Peak maintaining the same rule.

Host and management worker share a node facade classification. Whether or not the `account-start` classification is implemented by convergence is used internally, not by the UI, and not by the worker.

Start is not available and is silently switched to a paid model. The user explicitly accepts the recommendation that the new selections submit can change the model of the currententry point to Start; it is not an old data migration, nor does it change the global paid connection.

### 2.3 Requestauthentication

Start request validation corresponds to brand and login status, readexisting OAuth credential warehouse `pixcodeJwtToken`, no longer requiring selection to exist or kind to be equal to Start. Individual Key, team full scope, Off-Peak Ticket, corresponding Key, along the original path. Lack of Start JWT does not restrict to Team/Individual Key; reuse existing refresh and error categories.

The user explicitly accepts switching processing along existing accounts without adding a pre-send identity verification barrier or interrupt/reboot process for this requirement.

## 3: Starting the border with non-migration

- After login or restore, Start is automatically available by account with privilege refresh, and is no longer enabled via write `kind: start-plan`.
- New users pay plancontinue original initialization order: individual, team, original purchase entry point; the saved payment connection is retained when restarted.
- The old `kind: start-plan` remained readable, but no longer controlled Start execution; the delete old value cannot be considered as the first-time user, and the selection of a paid connection cannot be done.
- Modelselectionsave is explained by the new rule: Start retains its ID, individual/team continue to pay for mapping; empty selection, inheritance and history execution retains original semantics.
- Start restore is available without taking over the saved model; it is available with the existing initialization rule when there is no selection at all.

The usual session is to execute this selection persistence when the submit starts, and the draft is written back after accepted, so that all previous sessions retain the original Start for a long time, and the entire migration sequence must be withdrawn. Automatic task long-term configuration, explicit Subagent configuration is not necessarily rewritten; users have accepted to retain their explicit selection: save Start, previously dependent on paid mapping, use Start after modification; re-select without Start privileges. It is not claimed that the execution effect of all users before and after the upgrade is completely unchanged.

There is no new database migration, business-level one-time conversion of entire databases, storageemantics version or upgradeaccounts snapshot. The history format importer does not copy the task, session, automation, bot, wiki, subagent file in bulk due to the need to delete.

## 4. Recommended to experience the same model when submitting

### 4.1 Public judgement

The target app/host model and quota are in fact required to meet the following conditions:

1. The selection is valid for the individual/team payment plan.
2. The current account corresponds to Start, which has the same model and can be executed in the target Registry.
3. current model's thinkingoption compatible; not recommended for stealth resetlevel or conversion to other models.
4. The model has a clear remaining quota available; only entitlement = true is not enough to prove balance.
5. The user does not have any such recommendations.

Reuse the existing UsageEntitlement service and the same model quota bucket judgement, not create a new balance owner. Current will also be able to read the corresponding Start quota when the paid plan is selected; you cannot directly duplicate the query conditions enabled only when the Start is selected. Quotas unknown or queryfailure skip the recommendation, continue original submission, and do not increase the blockage of quotasync sent. Many barrels, expired barrels and model matches have rules that cannot be considered as valid quotas.

### 4.2 Case and button

- The project is expected to be completed in the next few years.
- For example, if you have a model name, you can change the model name.
- Button: Switch to plan/no
- The following is a list of the most commonly used methods of calculating the value of a currency.

Switch plan to change the model selection of the currententry point to the same model as Start, retain the compatible option, and then continue this submit/save. The submit/save of the original selection of the continuum was not saved; the closedialog retained the draft and did not perform this operation. The button does not change the individual/team connection.

Recommended to complete confirm before the original command is issued; original Submission,accepted, rewritten, debug and failure keep draftrulecontinue in use. Do not submit a payment request first and replenish the exchange, or form a second accepted queue.

### The 4.3 entry point range

| entry point                                                   | Indicates location and side effects                                                                                                      |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| New conversation starts, new message is already available     | Before submitting the original link, the button/shortcut/attachment is shared once, and after confirmation, write back the session/draft |
| New Submits are in line/routed messages                       | Check before first submit; the submitqueue has started to execute no more prompt                                                         |
| createscheduled task                                          | Form validation passes before creating; switching resultsave to the taskmodel configuration                                              |
| editscheduled task                                            | save when changing model selection; only change the title, time, etc.                                                                    |
| Save and run immediately                                      | Only save the phase once and run the phase no longer check                                                                               |
| Manual generated/complete re-generated wiki                   | The result is fixed for this round selection before the new generated request is submitted                                               |
| custom Subagent create/edit                                   | When creating a new manifest model or editing a modified model, save the form before; only change the description/tool etc.              |
| The following is a list of the most common types of software: | The in-line model is changed and saved before the user confirms the new model.                                                           |

Subagent switches save for long-term model configuration, not a temporary call; the built-in/plugin uses existing user coverage storage, not modifying the pluginfile. Inheritance/restoredefault, only adjusting the intensity of thinking, activation does not prompt; inheritance of the original parent model or use explicit configuration when executing. The Subagent document explains whether the model of the sub-intelligent body was switched to the experimental plan.

Excluded: Bot receipt, scheduled task list, instantly running queue, timing trigger, Agent toolcreatetask, background Subagent calls, wiki automatic refresh, timing task, instant sending of existing queues, original requestretry, wiki failure page patches. historymessageedit/retry does not add new model selection parameters or de-semantics. The user eventually withdrew the plug-in to run the plug-in immediately.

### 4.4 No more suggestions

The current App/Host has a unified persistence preference, and the entry points are shared and restarted; the mobile phone connection is the same as the same Host. No additional cross-device account cloud sync is introduced, and no session save is added. It only recommends close, no close quotas are exhausted, and actual error feedback is not available.

The next time you still save the model selection at each entry point, do not prompt the user to stop explaining the addiction and automatically select the Start menu or the fixed payment plan menu after the menu. After selecting the button, switch to the plan button, this time to the original submit/save process write Start, which entries the next time along the saveresult; after selecting the button, the button is not clicked, and the original paid selection is retained. Other sessions, tasks and model configurations of Subagent are not modified together, sharing only preferences for close recommendations.

## 5. Start Failure and payment connection notification

Keeping the Start existing quota low, model/da quota exhausted, banner and currency limitation logic restored; rights expired, credential issues display actual reasons, not automatically cut to the payment plan.

The Universal Connection Failure Observer only observes current individual/team connections, not Start.current=true as a plan that requires manual connection. Keep the existing switch suggestion between payment plans and remove the move by writing `kind: start-plan` to Start. Start is expressed by its own quota feedback, model unavailable status and settings details, to avoid users receiving a notification of a global connection failure of the backend Start when using the paid plan. No more Start/Payment notification queue.

## 6. State attributes and links

| Facts/intentions                        | Origin or target owner                                                                                           |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| The first is the "JWT".                 | OAuth services and credential warehouses                                                                         |
| Payment connection selection            | SettingService                                                                                                   |
| Current, rights, dynamic model members  | Account Source, revision release state and overlay                                                               |
| Model execution and effective selection | Target Host/Worker Registry and Shared Selection Facade                                                          |
| quota                                   | The user interface uses only snapshots.                                                                          |
| Recommended whether to close            | Unified settings preferred for current App/Host                                                                  |
| Draft, configure and submit             | Each entry point is the original owner; recommended to return to the selection and go to the original submitpath |

```mermaid
sequenceDiagram
    participant U as Users
    participant V as Submit or create interface
    participant S as targetHostModel and quota services
    participant O as Original Submit and StorageOwner
    U->>V: Confirms submit or save
    V->>S: Read and modelStartAvailability, thinkingoption and quotas
    alt Closed recommended or no clear compatible available quotas
        V->>O: The original selectioncontinue
    else Comply with the recommended conditions
        V->>U: Change the plan/No more and no more.
        U->>V: confirmselection
        V->>O: Submit the models once they have been confirmed
        O-->>V: The originalaccepted/Saverule wrote back
    end
```

Closedialog does not enter the original submission. The desktop continuous, mobile replayable and target workspaceIdentity are kept separate; modelavailabilityread does not use the local cache of the error host to replace the target fact.

## 7. Implementation and acceptance steps

| Stage | work                                                                                                                     |
| ----- | ------------------------------------------------------------------------------------------------------------------------ |
| P0    | This article is in conjunction with Design V 2; pending implementation prior to authorization                            |
| P1    | First, there is the expected test, then the current, paid mapping classification and Start requestauthentication.        |
| P2    | settings group, unify the name and brand icon, separate details, remove Start connection action                          |
| P3    | Start to keep old values readable, stop writing Start connection; limit payment failures observation and recommendations |
| P4    | Shared recommendations for dialogue, host preferences, access to submitment points                                       |
| P5    | Verify the interaction between regression and desktop/mobile and stabilize and refine the official docs                  |

The following is a confirmed acceptance scenario; this way verify with the uncovered boundary see § 8, not asserts with a mere code passed through a state.

| ID     | Scene and Key Asserts                                                                                                                                                                                                                                                                                                         |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SIP-01 | The two brands log in, have Start privileges, and can execute Start without planselection; request JWT.                                                                                                                                                                                                                       |
| SIP-02 | Start current with current individuals/teams, and can run the same model separately, without confusing credential                                                                                                                                                                                                             |
| SIP-03 | Cut the individual/team/team scope without changing the Start identity, model intent and connection key                                                                                                                                                                                                                       |
| SIP-04 | The list of the most popular and most popular brands in the world is the Start, Unified Name, Brand Logo, Details without connection/disconnection, Rights Reserved and Model Management, Browsing free of charge connection                                                                                                  |
| SIP-05 | Unlogin, unauthorized, pending, unknown, cleared model, modeldisable as originally contracted                                                                                                                                                                                                                                 |
| SIP-06 | Save Start restarts with the ID; Payment selection still maps the current payment connection, Start cannot be used without automatically changing the plan                                                                                                                                                                    |
| SIP-07 | Old kind: start-plan readable and Start automatically available; no migration model data, no default payment plan initiated by new users; the only non-current personal plan is still available by user explicit selection                                                                                                    |
| SIP-08 | Use existing account changes, log-in, LKG and requestcredential protection; no new identity readwindowbarrier                                                                                                                                                                                                                 |
| SIP-09 | Start quota/concurrency error retains the original banner, restore is available without taking over other selections                                                                                                                                                                                                          |
| SIP-10 | Start and Payment Current: All-round failure observation only identifies the Payment Connection; no longer recommended to write Start connection                                                                                                                                                                              |
| SIP-11 | Get a successful refresh Start, not covering the original model or paid connection; deep-chain open Start itself                                                                                                                                                                                                              |
| SIP-12 | Automation/Bot/Expressed Saveselection of Subagent/Wiki as newly resolved ruleread, unfulfilled migration; inheritance and freeze run not reinterpreted                                                                                                                                                                       |
| SIP-13 | The desktop, mobile, and host remote workspaceread are the correct model and quota; the continuous/replayable restore contract is maintained                                                                                                                                                                                  |
| SIP-14 | Payment for the same model at Start is available and with a quota, compatible level when displayed recommended; different model, level incompatible, selected Start not recommended                                                                                                                                           |
| SIP-15 | quota unknown, failure, expired bucket or expired, no misreport is available; retain original submission without blocking normal payment use                                                                                                                                                                                  |
| SIP-16 | conversation start, resume, attachment, shortcut, queue/direct new submit: after switching the actual request to Start, submit only once; no original model; close retain draft                                                                                                                                               |
| SIP-17 | scheduled taskcreate/modify model, save and run: prompt and save results only in the save phase; prompt and back-end scheduling not                                                                                                                                                                                           |
| SIP-18 | Wiki new generations are suggestive, automatic refresh and failure pages are not suggestive, and existing generations are not rewritten                                                                                                                                                                                       |
| SIP-19 | Subagent customsave and built-in/plugin instant save are both compatible with button semantics; inheritance, restoredefault, only thinking intensity/text modification and execution without prompting                                                                                                                        |
| SIP-20 | No longer prompted cross-entry point, restarted and active with the Host phone; the next selection that can't/can't switch after verify, respectively, is still from the entry point saveresult, other entry point models remain unchanged; no new accountsync for different hosts, and actual error prompting is not blocked |
| SIP-21 | Normal API Provider, Off-Peak, Bot, original request retry with no recommended dialog or new modeling side effects                                                                                                                                                                                                            |

Implementing the ban to comply with the root and sub-level AGENTS: Freshness/git status, affected test, typecheck, lint, architecture: check --changed; App Interchange Desktop/Mobile E 2 E and Theme/Internationalisedverify, CLI according to its independent rules. E 2 E new and maintenance follow the e 2 e-case-lifecycle, without end-to-end verification of static scans.

The formal behavior has been synced to [Start specifications](../../../zai-start-plan-provider.md), which maintains the special veriy matrix; I 27 /MP-R 03 is Recent inserted with the defaultmodelrestoretest, and cannot be rewritten as having proven normal Session must migrate. The first is the "Research".

## 8. This wheel is delivered with evidence (2026-09-16)

The P 1 4 has been implemented and the official Start specification is updated according to the final program. Start maintains two authentic IDs, with the reuse of the Account Source and the Host/Worker facade; no new database migration, Schema version or bulk configuration overwriting. Static Built-in release revision 28 → 29 identifies only the display name update and derives testconfiguration from the original script, not user data migration.

### 8.1 Test and check

| check                           | Results and evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Core and UI oriented regression | 16 file 399 article is used by: Account resolver/config source, shared facade, recommendation judgement and confirm, accepted, rewritten, Session, Automation, Subagent, navigation, start and fail observation; `/tmp/start154-final-units.log`                                                                                                                                                                                                                                                                                                         |
| Border review and regression    | 10 file 276 article is published by: Wiki state/store, request authentication, Automation analysis, Web remote lifecycle/failures and related UI; `/tmp/start154-review-boundaries.log`                                                                                                                                                                                                                                                                                                                                                                  |
| Pro is based on randomization.  | 11 file 143 article passed; local lack of Electron native operating environment related kits switched Pro execution, `/tmp/start154-pro-native-unit.log`                                                                                                                                                                                                                                                                                                                                                                                                 |
| Review and Regression           | 2 file 188 passes the following: Only unconnected personal plan still has an operational selectionentry point; recommend preferred readfailure skip; writefailure still adheres to this button and does not prompt save; `/tmp/start154-review-fixes.log`                                                                                                                                                                                                                                                                                                |
| Early failure kits closure      | 186 file that is not native to the UI is finally passed along with the `/tmp/start154-related-closures.log` article, covering all relevant mock/entry point modifications and WorkflowArtifactSidePane; 11                                                                                                                                                                                                                                                                                                                                               |
| Built-in configuration          | The `/tmp/start154-builtin-review-final.log` file is used to sync and check consistency; lifecycle, integrity, model mapping, consumption and build 8 file is used to sync and consistency; the 106 file is used to sync and consistency; the 1 file is used to sync and consistency; the node facade is used to sync and consistency; the file is used to sync and consistency; the file is used to sync and consistency; the file is used to sync and consistency; the file is used to sync and consistency; the file is used to sync and consistency. |
| Typecheck                       | Root `pnpm typecheck` Passed, containing desktop E 2 E and Web; `/tmp/start154-typecheck-final2.log`                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Lint/Architecture               | lint 0 error, 54 article has already been warned;architecture:check --changed to 0 violation, 0 baseline, `/tmp/start154-lint-final3.log`, `/tmp/start154-architecture-final3.log`                                                                                                                                                                                                                                                                                                                                                                       |
| Fixture                         | The pending case's fixture checker is passed; 4 a `_DONE` response assert that the markings of no request matcher are expected; `/tmp/start154-fixture-final2.log`                                                                                                                                                                                                                                                                                                                                                                                       |

The above test groups are overlapping, and the number of items is not added as the sum of the independent cases. Early related browsing was 1150 file, where 24 filefailure: native environment problem switched Pro verify; new hook required mock, old connection and navigation assert updated and directed; both WorkflowArtifactSidePane timing failures run separately through. The survey itself is not a complete green proof, and does not claim that the entire warehouse is a complete test green.

### 8.2 Pro admin SSH Electron is running live

The `macbook-pro-admin` is implemented by `/Users/dev/pixcode-start154-pro-e2e` in isolation work trees as requested by the user. The daily development directory of the unchanged Pro. Model/Rights/Security Validation Externally relies on the use of case-local fixture, UI, Host/Worker Registry, submit, SDK request construction, persistence running real code, not calling for real paid model services.

| Spec                                                                                             | The behaviour has been asserted                                                                                                                                                                                                                                                                                                                                                                                        | Pro run                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `conversation-session/manual-review/pending/conversation-session-start-plan-independent.test.ts` | Start Independent navigation, no connection button, paid selection unchanged, Subagent close recovery/confirmsave/just thinking no prompt, scheduled taskcreate cut Start and check SQLite, text edit no prompt, chat no/close/switch, real request Provider with high level, send only once, accepted write back, close recommendations to keep entry points and restarts, 1280/390 width and depth of subject layout | The final release 29: `desktop-e2e-20260916133532026-p27004-0077916f12a51fd1`, passed; the previous expansion process `desktop-e2e-20260916131850282-p22060-1763fdf90a220931` was also passed. |
| `repo-wiki/repo-wiki-model-plan-selection.test.ts`                                               | Payment shared with Start; default payment; unable to generate payload after generating; complete re-generation after switching wiki.json save Start                                                                                                                                                                                                                                                                   | The `desktop-e2e-20260916132805627-p25424-cd18c54e0f1f4fc0`, passed by the                                                                                                                     |
| `ui-shell/marketing/marketing-touch-entitlement.test.ts`                                         | Old kind:start-plan Restart Keep; get/refresh/browse unchanged connection; only one person plan can be activated; save's Start Subagent model is not covered by paid selection                                                                                                                                                                                                                                         | The `desktop-e2e-20260916133328079-p26502-2678ae04ad3d916c`, passed by the                                                                                                                     |

The `summary.md` of each run is located in the Pro work tree `packages/desktop/.e2e-artifacts/<run>/`. The four dialog layout screenshots save on the native `/tmp/start154-visual-review/` have all been viewed check. newcase remains pending, has not been personally promoted or declared CI admission.

### 8.3 Review Conclusions and corrections

The discovery problem has been corrected and verified; the remaining block of undiscovery has been reviewed.

- Check Account current/connection status, revision staterelease, JWT with paid Key distribution, Start accurate analysis and old data read; no new token, bid barrier or silent payback.
- The actual run of the discovery recommendation is that the quotearead must be explicitly transmitted to the Start accountAccess, otherwise the selected payment will receive an empty snapshot; the hook test has been modified and replenished, and then the actual submit E 2 E is passed.
- Recommendation is located after queueconfirm, command and modelvalidation, before the original submission; remember to switch the result along the original accepted/savepath. close retains the original draft, retry/submitqueue/bot is already present, and no new recommended path is entered.
- Reviewed the Start Deepchain Error hit family containers, and the old Start user only had one problem with the payment candidate selector when it was hidden; the latter was red-backed green and obtained processverify from the old Pro configuration, not migration repair.
- Check dialog closure and unresolved differences, select the dialog reset box, enter semantics with the focus of the button, read write failures and remember the model after accepting the Wiki, to avoid changing the model without confirming or failing.
- Wiki Old fixture default GLM-5.2 is no longer on the current payroll and will return to GLM-5.3 as normal; now the modified payroll is shared with Start's GLM-5.3 - Flash/high verify, without expanding the production model list.
- Built-in content changes add revision and synctestconfiguration according to the existing release rule to avoid conflict with the same revision; user persistence schema remains the same.

### 8.4 Acceptance of Coverage and Borders

| SIP            | The evidence of this round                                                                                                                                                                        |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 01～03, 05～08 | Resolver: Double brands, no/paid/legacy selection, stable connection key, LKG/login, real node facade, accurate start/paid mapping, Pro restart with the old start selection and clearly personal |
| 04, 10～11     | Navigation/state card/observer/loss suggestion Single measurement; Pro Independent navigation and refresh                                                                                         |
| 09, 12, 21     | Reuse the original quota/authentication with the storage owner, parse and affect boundary regression; not new backlog prompt links or full rewriting                                              |
| 13             | Desktop real Host/Worker E 2 E; desktop/compactForRemoteControl Session submittest and Web lifecycle/failures regression; quotas and preferences still apply to base Host services                |
| 14～15         | The same model, brand, thinking, not executable, unknown/failure/expired/multi-barrel judgment test; Pro actual confirmrequest                                                                    |
| 16             | Pro starts/continues and single requests, closedraft, accepted, rewrites; Session submission branches, attachment/commands and so on are affected test                                            |
| 17～19         | Pro createtask with text edit, Wiki generated/recreated, built-in Subagent instant save, Automation/custom Subagent original form regression and shared recommendation judgment                   |
| 20             | Hook suppresses preferences, cross-example and error processing; Pro does not select the restart and still performs the payment, and other entry point models are not rewritten                   |

Unreal mobile running Safari/full web shared-host shared links, Windows/Linux Electron, and no access to real account paid API. 390 px is a narrow screen check of the same real dialogue, and cannot replace the end-to-end conclusions of the platform; each of the custom and plugin Subagent's form combinations are not individually E 2 E, using common saveentry points and regression proofs. The evidence here is that SIP does not cover all dimensions of each SIP.

### The main line updaterecord

The wheel is pulled and accelerated to `origin/staging` of `2772217134` (baseline `c9f959050b`, adding 672 submit) as requested. Uploaded Todo 153, this article and the entire index are being updated to Todo 154, with uploaded Todo 153 being retained. Implementation of the expected test is carried out in the `start-plan-independent-provider` branch; the new test is completed after the freshness/git status check. The 17 test and the old line in the discussion phase are only a history survey and not a final proof.

E 2 E recommends regression using both individual/team and Start support GLM-5.3 with high level. Closethinking compatible with the old GLM-5.2 is covered by R 95 C separately, and cannot rely on it to create a removable think menu option. Automation is implemented by selecting selected projects.
