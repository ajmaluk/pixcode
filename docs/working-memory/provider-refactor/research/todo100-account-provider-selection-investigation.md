# Todo 100 Survey: Status and direction of the Account / Provider / Effective Selection

> 2026-09-09; purely investigative, the product is not repaired. The first is the [Todo100](../steps/todo-100-account-provider-selection-architecture-investigation.md). The main line has been submitted: `86bbe157c88e8e599694afb53c39f6dac125ac08`. The suspended experimentally affected file is verified with `git show HEAD:<path>` and cannot be modified using workspace to prove that the baseline has been fixed. No changes to the product code, test, real account, remote configuration or deployment.

## The following is a list of the countries of the world: 1

It's not that there's no public architecture at all, or that it's all good if you just sync a field. Public Registry snapshots, valid selection algorithms and UI subscriptions already exist; major gaps lie between installation and consumption.

Priorities:

1. The actual execution process is complete with the account fact, and syncconfirm reflects the actual snapshot that has been applied.
2. The open-source Subagent still uses the entry point of the original selection direct createmodel, access to which is already publicly available; no longer write a corresponding algorithm.
3. Check if the valid selection is lost from parsing to sending. The attachment branch has been leaked to the attachment adapter for this selection; the next message of the bot that has already been assigned to the task has not been retrieved validly.
4. The new intent of the solution is to make it clear that the model cannot be changed in secret in the ModelFactory.

The temporary sync mechanism is not worth a major restructuring. Integrity, application confirmation, lifecycle are possible; public model selectionsemantics should not depend on its long-term existence. The full installation of the CLI account for the independent terminal is not subject to user decision.

Evidence classification:**confirm** indicates that the code chain is clear or memory replicated;**conditional gaps** indicates that branch behavior can be determined, but whether the actual user triggers/product boundaries still need to be distinguished;**risk** indicates that an error cannot be asserted. The following does not list all places that do not call Resolver as Bugs.

## 2. Current layer is associated with state

```text
The first is the execution of an environment Host
  Settings / OAuth / Team query / Built-in / Personal
       |                    |
       v                    v
  AccountProviderService   ConfigService
  Overlay + states         Built-in + Personal
       |                    |
       +----------+---------+
                  v
        ProviderRegistryService
        [config + account + resolution + registry] Snapshot is already in use
                  |
          +-------+--------------------+
          v                            v
  ProviderSettingsFacade       ModelSelectionFacade
  The exhibition/edit Facts                 The original Selection -> Effective Selection

Received Host The management WorkerIt's normal. / Wiki I'm going to wait.
  This process Config Source <---- The environment configuration file/Refresh mechanism
  Mutable Account Source <-- Current temporary Account protocol
                  |
                  v
        The same ProviderRegistryService / Resolver
                  |
                  v
        ModelFactory -> Fixed Model -> Authentication of the request period
        ^
        The baseline is clear Subagent No public reception Effective Selection
```

The following are some of the most commonly misunderstood:

- `providerFamilyConnectionSelections` is user permanent selection; Account `current` is running fact, not a new permanent current.
- Account Overlay and Account states are two projections of a single account; states are not credential and cannot be lost as the string is not a request configuration string in the cross-process.
- Worker and Host have used the Provider core code, but** the data injection and the entry point installation are different**. Repeating the same Resolver does not guarantee the same result.
- `ModelSelectionFacade` is a purely public sector. Read the same snapshot already applied, returning the valid selection of the candidate and input matches; no need for each business to know the individual/Team/Start.
- Host network account sorting is based on services; independent CLI current only installs a simplified personal plan source. It's not that the algorithm has to rely on HostPapa, but that the service installation has not been aligned.

### SSH/Mobile is not another business algorithm

```text
The desktop environment -- The first/Changes provisioning --> remoteenvironmentconfigurationstorage
                                      |
                                      v
                                 remote Host
                                 /       \
                            View Services    remote Worker

The cell phone /remote -- shared-host attachment --> Target that already exists Host
```

Desktop→remoteenvironment provisioning is different from Host→Worker Account sync. It is not possible to rebuild runtime for the latter, nor to add a barrier to the desktop's latest configuration before sending it regularly. Service targets, caches and backpacks are separated by the `workspaceIdentity?.trim() || workspacePath` continuum; actual file operations are still done using workspacePath.

## 3. There is a correct mechanism: keep it, not rewrite it

| Mechanism                  | The results of the survey                                                                                                                                                               | The evidence entry point (baseline)                                                 |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Registry Full Application  | concurrencyread config/account,checkrefresh generation; Account-based Built-in is not matched and retains a full snapshot                                                               | `packages/provider/src/registry-service.ts:180`                                     |
| Facade and Snapshot        | The candidate Registry and Account states come from a single `getSnapshot()`; not the two services are taken separately and added together.                                             | `packages/provider/src/facades.ts:483`                                              |
| Account revision           | The tag already contains Built-in sources, overlay and states; only current changes will change, and no revision system will be needed.                                                 | `packages/provider/src/sources.ts:60`                                               |
| Account refresh            | merge pending reasons, serial run; failures retain the previous result; new events continue to be processed during failures; initial failures only account fail-closed                  | `packages/provider/src/account-provider-service.ts:95`                              |
| Account scope isolation    | Resolver Old Results Repeatable by Identity/Connection Role Selection, not directly inherited by a query failure from another account                                                   | `packages/services/src/model-provider/accountProviderConnectionResolver.ts:76`      |
| UI async isolation         | Public Hook processes owner, input changes, request substitutions, old backpacks; when input is received, general change notifications are returned with the original selection to view | `packages/ui/src/hooks/useModelSelectionView.ts`                                    |
| Composer's original intent | draftsave original intent, display/submit derivative valid selection; readfailure does not clear the original intent; accepted                                                          | `packages/ui/src/v4/composer/useDraftConfigControl.ts:173`                          |
| Finally create Model       | The Provider/Model/level has been given an exact validation, and the Model of the frozen configuration is created again; no return plan is given to the first model                     | `apps/pixcode-cli/packages/bootstrap/src/app/provider-registry-model-runtime.ts:43` |

Thus, the so-called "intermediate-state solution" of a single-stroke is not a complete over-lock or deleteexisting correct mechanism. Please specify: Account release complete result, Registry release complete application result, all the consumer reads that need to combine facts; production of async sources also requires targeted assurance of consistency of scope.

## 4. Confirm issues and effects

### 100 - 01: lost states across the process, execution of non-conforming qualifications ((confirm, prioritize)

Host Account revision has included states, but the envelope issued by `pixcodeAgentService.ts:1169` is only for revision, based on OnPixCodeBuiltinRevision, providers. The baseline protocol and the Worker receiving path do not connect states.

Resolver uses `accountStates?.[providerId]?.current!== false`. This is used for ordinary Provider/Off-Peak that does not define current, but also allows ordinary non-current accounts to pass after information is lost.

```text
Host: entitled=true, current=false -> The plan model does not go into execution Registry
Transmission: Just keep it entitled=trueGet rid of it. states
Worker: entitled=true, current=undefined -> current Conditions of release
```

The new model is not only influenced by Subagent, but also by the use of the worker registry's exact modelcreate, protocol model validation and other entry points. Subsequent authentication may reject the request, but the later failure cannot be considered a correct advance.

Another direction: just connect Worker to Public Effective Selection, but not add states, and ordinary account selection will be empty because there is no single current. Two repairs need to be completed veriy.

Recommendation: current temporary protocols transmit the same snapshot in full; the boundaries of the management worker clearly indicate initialization of fail-closed files and complete account facts, to avoid leaked states being misstated as normal executable states. You can't just convert all of the current from Provider to mandatory, nor can you add to Off-Peak.

### P 100 - 02: received is not equivalent to application, ACK can be error-prone version (memory recovery, priority correction)

Link: The following

- `bootstrap/src/pixcode-protocol-entrypoint.ts:239` replaced Account Source, waited Registry refresh, but did not verify the returned applied snapshot.
- `bootstrap/src/pixcode-protocol/account-provider-config.ts` Unconditional replyinput `snapshot.revision` is `appliedRevision`.
- Host saves the result in the confirmation cache of each client and then skips the revision.
- Registry allows refresh to return old snapshots when the built-in source is not matched, which is the correct Registry behavior.

```text
Worker It's being used A
  -> Accounts received BSupport Built-in B Not yet reached
  -> Account Source=B;Registry It's still complete. A
  -> protocolreply appliedRevision=B       [The error is here.]
  -> Host The B It's done and no longer sent the same
```

2026-09-09 has no account, and memory-free execution of `ProviderRegistryService` is obtained by:

```json
{
  "sourceAccount": "account-B",
  "refreshReturnedAccount": "account-A",
  "appliedAccount": "account-A",
  "oldHandlerWouldAck": "account-B"
}
```

The last one is based on the baseline handler logic, not the pseudo-name running the entire old protocol process. The first three are the actual running result.

Recommendation: ACK is derived from the actual applied snapshot; the application must be clearly distinguished and cannot be recorded as successful. The block must not be blocked until the latest, nor is it subject to unlimited waiting/delaying. How to say accepted-but-not-applied can be selected from the implementation of the specification for the minimum protocol adjustment.

### P 100 - 03: Clearly Subagent does not receive public analysis ((confirm, consumer-level focus)

The effective helper of the same name for the `core/src/runtime/methods/subagent.ts` baseline actually only uses profile.modelSelection or parentselection, not `packages/provider/src/effective-model-selection.ts`. The model was then used to create the exact Model Factory.

The old intent of the individual Provider will not automatically respond when the current Team is on the same model. The states lost may be the first error to pass through the Registry, and the states are more specifically the failure after the correction; so the problem after the correction of sync is more obviously not the reason to restore the loose access barrier.

Recommendation: Inject the same process's public read/resolve capability when a new execution of the explicit profile starts, and use the full snapshot of the Worker. Profile not written back. The embedded child, workflow/script child must go through the same dependency. The implicit inheritance and internal override are not re-analysed.

### P 100 - 04: Bot has a task after which the message is not resized (conditional gaps, consumption boundaries must be clear)

`botsService.ts:4842` createtask for the first time will have the original selectionread View, using effectiveSelection createtask; this is correct.

But `botsService.ts:4934` already has an activeTask subdivision called resume + send. `sendPromptInBackground:4764` does not transmit modelSelection; task adapters do not complete the parsing; and Core `turn.ts:105` freezes the saved selection of the Session when intent is missing.

Conclusion: If the same Bot task is empty, the user clicks Personal→Team and sends the next message, the path** will not automatically match the model** due to the Account update. The active task string here is a long-term reuse task ID, not the same as a round still running.

The new message in the task is the new message sent, and it should be validly selected; input that has been admitted, running, retry and running instructions cannot be re-parsed in a consistent manner. Specific Bot busy input, which is frozen at the defined boundary, needs to be implemented along the original CommandInbox semantics, and cannot reconstruct the Host queue. Recordsemantics is not good at converting all subsequent inputs into the same behavior.

### P 100 - 05: task sending with attachment branch lostselection ((confirm branch gap, no real machine replacement yet)

`pixcodeTaskServiceAdapter.ts:363` received modelSelection/modelExecution from `sendPromptToAgent`.

- No attachment: send V 4 sendText, carrying both of these.
- There is an attachment: both are not carried when calling the old `pixcodeAgentService.sendPrompt`, and the manual reconstruction of the parameters.

It doesn't necessarily send an error every attachment: if the Session is already in the same selection, the performance may be normal. However, if the caller relies on the selection to cover or execute the dedicated scope, the attachment branch cannot maintain the same semantics. The upper layer of the screen has called the getView screen not enough to prove the final execution is correct.

Recommendation: For actual protocolcapabilityrestore equivalent transmission, define the execution-only boundary; it cannot simply be replaced by the Session-wide setModel that is already running. The first phase of the project is to be completed in the near future.

## 5. The entry point consumption review table

| entry point                                            | The baseline of real behavior                                                                                          | Conclusions of the investigation / Subsequent attribution                                                                                                                                                                                              |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Composer New build and already existing sessionondraft | Hook with original selection read target service; derived draftConfig; accepted to submit valid selection successfully | Public algorithm has been adopted; retains scope/request, anti-betting mode, and does not continuously refill Session snapshots                                                                                                                        |
| Normal Core Turn                                       | Admission pre-configures to input intent or Session selection; then create Model                                       | The execution layer should be kept unchecked remap; requiring upstream new intent entry point to transmit the full result                                                                                                                              |
| scheduled task first sent                              | `automationModelSelection.ts` has original selection getView ((input), sends back the result                           | Right; you can't just veriyedit, you have to keep this chain in the background                                                                                                                                                                         |
| scheduled task is fixed run / retry                    | Fixed Selection directly returns; calls are run selection                                                              | The correct exception; do not re-match the account                                                                                                                                                                                                     |
| Bot draft exhibition/ first create                     | Show the return copy validity; create the parsing and submit the validity                                              | P 100 - 04 is another branch that has already been tasked                                                                                                                                                                                              |
| Bot has a new message task                             | The following is the list of the most commonly used methods for selecting the list of users:                           | P 100 - 04; distinguish between the new and the accepted running input of the empty wheel                                                                                                                                                              |
| Task Adapter attachment branch                         | Unrelayselection/ Execute the context                                                                                  | P 100 - 05; with and without attachment must be in the same selection contract                                                                                                                                                                         |
| Wiki Newly generated                                   | `resolveGenerationConfig` with original selection read target View, validation issue, fixed generating configuration   | The following is a list of the most commonly used methods of measuring the number of people in a country: `repoWikiModelClient.ts:95`                                                                                                                  |
| Wiki Fixed generated retry                             | `resolveConfig` No more reinterpreting account selection                                                               | The correct exception is that you can't change retry to getView after you change plan.                                                                                                                                                                 |
| The Subagent is obviously                              | Original profile selection directly into the factory                                                                   | P 100 - 03; actually executing entry points, built-in JSON coverage and user Markdown analytics results are treated uniformly                                                                                                                          |
| The Subbagent                                          | Active Model is the successor to the Freeze Model Factory                                                              | The correct exception is that the current update cannot change the subtask model.                                                                                                                                                                      |
| Workflow / script child                                | Independent child runtime assembly, dependency needs to be passed through                                              | The installation must be covered when taking public capability and not written another match table                                                                                                                                                     |
| Title / Goal Title                                     | `title-generation-sidecar.ts:103` takes title configuration or Session Selection and then builds the Model accurately. | It is not the UI consumption; independent graphical configuration is a potential loophole. Host currentcreate is usually only switched on headers, with no normal UI independent modeling entry point; not to be confused with confirmed user failure. |
| Compact                                                | Input Model inherited; not created Session Model exactly                                                               | Keep running in succession; new intent and freeze execution of the manual independent Compact should be distinguished at the entry point, not by re-parsing each model step internally.                                                                |
| Memory Extraction / Dream                              | `project-memory-agent.ts:34` Priority Input Model, otherwise from Session create                                       | Extraction Success correct; Dream missing path required to specify new work or succession work in the subsequent entry point specification, not to force unification as the latest account                                                             |
| connectiontest                                         | test Definite settings Provider / Model, see the actual model in Worker                                                | The plan should not be mapped using a regular account remap. The sync correctness applies, the public current plan is unconditionally applicable                                                                                                       |
| Off-Peak                                               | Create a Ticket; send a validation, using the following Ticket request:                                                | Maintain original binding, original domain and execute exclusive scope; not automatically remap the normal account; P 100 - 05 cannot lose context on execution                                                                                        |
| Telephone remote control                               | Shared target host services/taskcommand, UI Shared public Hook                                                         | No new mobile account is required; replayable restore, workspaceIdentity and attachment boundaries must be maintained                                                                                                                                  |
| CLI independent terminal                               | The same Provider Core, simplified Account Source, incomplete Team/Start installation                                  | The user has excluded the difference in record                                                                                                                                                                                                         |

### Authentication is not a second model selection

`accountProviderRequestAuthService.ts` / `accountProviderConnectionResolver.ts:253` obtained currentcredential in the family/mode of static access; the mode does not match the rejection, and does not require the transformation of the individual Provider into the Team Provider. API Key/JWT/Once-in-One Security Validation Materials are not a static Model Config.

The freeze here is **Provider/Model/Static Requestconfiguration with this execution selection**, not forever freezing OAuth Token. Current code allows requestsmaterials of the compatible family/mode to be requested by the requesttupdate (including current team scope); this is different from the stronger semantics of the same Model forever binding original account array. This item is not good at locking new old accounts/old team, nor is it good at taking full snapshots to put the Token in. Off-Peak has an additional Ticket bindingrule, which cannot promote normal request behavior to it.

## 6. Temporary sync: Fixed accuracy, without creating a second set of platforms

### Time, frequency and lifecycle

| project                       | Current facts                                                                                                                                    | Judging                                                                                                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Upstream failed to trigger    | Changes in family/connection/endpoint settings, changes in configuration sources, login log out/purchase, and other business manifest refresh    | Account read is usually readcache, not equal to every queryremote                                                                                             |
| The heat                      | After account change, go through `activeClientsByWorkspaceKey`                                                                                   | Normal Worker is here; not the whole process broadcast                                                                                                        |
| Check on request              | Create/restoresession, partial read/subscription, generateText, connectontest and ready to start                                                 | A sync helper is shared, not a network sync set written everywhere; but a policyentry point is scattered.                                                     |
| The V 4 is sent               | synccheck is a branch of createSession, and not a regular sendText that requires Desktop→SSH to be aligned                                       | The decision to maintain the unofficial shipping barrier                                                                                                      |
| Go back to the drawing board. | Each client saveconfirm revision; the equivalent value is skipped                                                                                | The data can be used after the complete/ACK is correct; revision is the identity of the content, not the comparative new and old numbers                      |
| Serialised                    | Every client promise queue, failure to unpoison the next task                                                                                    | The existing string does not need to be queueed; the snapshot read before entering the string, and cannot be discarded by the revision string alone.          |
| Rebuilt by Worker             | confirmcache is keyed to the client object, the new object will not inherit the old confirmm; WeakMap will not form a permanent strong reference | No additional workspace-based permanent confirmation table                                                                                                    |
| Wiki Worker                   | Independent process manager; already wire host handlers; not in the regular active map Hot push list, generateText precheck                      | It's not completely sync. Allow old full snapshots; if new work is automatically started internally in the future, the initialization/refresh range is clear. |
| Plugin / MCP Special Worker   | Dedicated manager, mainly for plugin/MCP management                                                                                              | The report also states that the government has not forced readcapability to wait for the accounts to be ready.                                                |

Minimum closing recommendations: to retain the existing sync helper/queue, to clarify the facts required in the initialisation/use contract of the model execution worker; to modify the P 100 - 01 / P 100 - 02. The goal is not to eliminate all calls and not to add account checks to every unrelated RPC. The delete transmission layer should not be modified by the valid selection algorithm or business savesemantics.

## 7: Middle-order: a level that really needs to be unified

```text
Source read / Account I can async, I can fail.
             |
             v
The full scope of the same Account result
             |
             v
Registry Check source support -> Full release applied snapshot
             |
       +-----+----------------+
       v                      v
settings/Candidates/Effective selection         Confirm the transfer application
Read this result             confirm the actual application result
```

It is not possible to understand the whole process of B as a single process. The old complete A can continue to serve; new combinations will not be released without complaint.

The Registry has confirmed that the Facade is protected and is consumed correctly. ** Settings are not proven to be natural frequency**: settings are read at the beginning of the query, identity and API materials are then async; AccountService is serial refresh, but does not discard expired queries as per Registry update. This round does not use real account switching to reconstruct old selection + new identity/response mix.

This should be classified as a targeted production side competitive risk R 100 - 01, rather than a claim that the entire aluminum is already damaged. The subsequent minimum verification is to use a controllable delayed identity/privilege port, disconnect or account during the query, and observe whether the scope, current, model and LKG of the release are in the same round. If not, the scope of the production layer capture/expired resultrelease is not added to the UI itself.

R 100 - 02: sync snapshot read in front of the queue, channel only identifying the equivalent, not identifying the previous one. Account read is currently used for cachesnapshot, Client requestserial; this round does not replicate the reverse order application. The second global version of the clock was not introduced to assume risk. The delayed read/reconnect scenario is verified.

## 8. I want to see what it looks like to reconstruct it.

The target is not to sync every business file, but to let each business simply state what input it is providing:

```text
saveconfiguration / currentdraft                 Fixed Selection / Active Model / Ticket
        |                                        |
        v                                        | Used as a first
Public Selection readentry point                         |
  = The same applied snapshot + The original intention              |
        |                                        |
        v                                        |
effectiveSelection + issue + View                |
        |                                        |
        +--------------> New border sent <-------------+
                              |
                              v
                       Exactly ModelFactory
                       Fixed this time Model
                              |
                       Legal authentication period of request
```

Recommended responsibilities:

- `packages/provider`:continue to have Account, sort abstract,Registry applied snapshot, and a valid pure selection rule. Do not import Host/Network/File, or save Business Selection.
- Environment layer: Provides configuration sources, Account fact sources and identity classifiers; Host and managed worker have the same set of selection capabilities. The temporary transmission is just an adapter of the account source.
- Core: Clearly new intent by relying on port analysis**; relying on child/workflow input from parent runtime** Runtime cannot be dependent on specific services, nor should it be reversed for RPCs for each parsing.
- UI:continue public Hook, not replicating account response/refresh/expired repackaging processing.
- Bot/Automation/Wiki: Each has an intent and execution record; public rule returns value, and businesses use it at established new sending points. Do not scan getView and rewrite the taskfile.
- Factory/adapter: Accurate execution, no stealthy fallback, not every HTTP retry re-selected model.

The input type is preferred to be expressed with clear functions/ports and existing execution scope, without rushing to a new general enlargement on context object arrays or recreating state frameworks. Whether to move the Account service to another process in the future is a deployment decision, not a prerequisite for a purely analytical algorithm.

## 9. Repair of the order of recommendations and the decision to be made

This section is a recommendation for investigation, not an authorization to implement:

1. ** Complete state-repaired minimum closed loop**: P 100 - 01 Full fact + P 100 - 02 true application confirmed Cover only changed current, Builtin is not matched, new Client, retry after failure; do not substitute the two-sided Registry result comparison with the optional fieldsuccess round-trip.
2. ** Following the full public consumption chain**: P 100 - 03 Real model calls of the Subagent appear to be installed with all child assemblies; the original level of failure/non-existence of the same model must be reported according to the public rule, and the parent model cannot be inherited to cover the failure.
3. **Repair of lost and verified new rounds**: P 100 - 05 attachment protocol transmitted; P 100 - 04 Bot Empty new input. Strictly keep the run fixed, busy admission, Ticket, and do not change the input.
4. ** Supplementing production side bidding evidence**: R 100 - 01 Delayed query domain; check for identity changes and whether Config refresh can release mixed results. If the Registry/Hook is created in upstream modification, it is protected.
5. ** Re-structure simplification needed**: Public Facade installation, Worker execute capability initialization, not complete unification of temporary sync as a prerequisite.

The product boundaries that need to be discussed are concentrated in: the bot busy/queueinput boundary with independent headings, the manual Compact, Dream, and the currentwork inheritance boundary. Invisible child, running Compact/Extraction, fixed Wiki run, Off-Peak, no need to re-judge.

Independent CLI full account services, delete temporary sync, instantly consistent, persistence re-structure are not within the minimum repair target.

## 10. Verify, suspend experiments and coverage limits

### This time it's been done.

- Workspace freshness check passed; the baseline is fixed to `86bbe157c8`.
- Only read the entry points, Host/Worker, installation, protocol, request authentication and model factory on the tracking form; no product file has been changed.
- Registry/Resolver existing single test ** 2 file 21 article is passed**.
- Facade/AccountService/Account resolution existing single test ** 3 file 31 article is passed**
- P 100 - 02 is purely memory-based; no real requests, account credentials or user data are available.
- The first set of commands contained a non-existent `effective-model-selection.test.ts` path; Vitest actually only ran two more files. `facades.test.ts` is then run containing the relevant behavior; this is the actual file/article number record, not the absence of test approval.

This 52 clause verifies that there is a public mechanism that does not prove that end-to-end transmission or product gaps have been corrected. The testfile and the core of the tested Provider are not modified.

### Todo 99 suspended review of the experiment

Workspace has been modified to include states, transmit, share Facade installation, Core, select parsing ports and display Subagent helper. The directions cover parts of the content of P 100 - 01 / P 100 - 03, but:

- The P 100 - 02 ACK is not fixed; full snapshots cannot be called end-to-end applications.
- The strictness/absence of semantics of the selected states is not a complete agreement.
- Not covered by the P 100 - 04 / P 100 - 05 and the border of the assisted consumer.
- Mock helper success is not the same as true child; the correct request is sent; workflow, implicit inheritance, override, and proof of joint need.
- Previous bootstrap tests had old fixture schema/configuration incomplete failures, local type builds also depended on product freshness issues; this round did not continue to change these failures, nor did it declare the experiment submission.

Therefore, continue suspended, neither automatically adopted nor automatically re-routed; then, by decision, retain the necessary part thereof. The test and product changes of the experiment cannot be mixed into the completion of the purification investigation.

### Non-execution and subsequent acceptance requirements

- The real Subagent network requestverify is not a real multi-plan/account switch, real SSH, mobile attachment, bot attachment and multi-cycle.
- There is no evidence that R 100 - 01 / R 100 - 02 occurred in production; they cannot be classified as repeated accidents.
- The actual Provider/Model/level and execution scope of veriyrequest should be implemented after the UI text/Schema receipt is completed; the running switch cannot change the old Model, and the next apparent new work can be matched.
- This round is docs-only, with no full-story typecheck/lint or E 2 E as the history of the suspension of the experimental back-book; the above monometry is used only as investigative evidence.

## 11. Effects on the methodology/spotting of the rewriting recommendations

The feature-boundary-planner uses an impact-only path; this time the user explicitly requests Todo and investigate reports, without generating an implementation matrix or directly changing the feature graph. The codegraph tool is not available, using function graph seeds + directed file/call search, and does not claim to have completed a full automatic reference graph audit.

Main node: AccountProviderService → ProviderRegistryService → ModelSelectionFacade → UI Hook / Background new sender / manifest child → ModelFactory; temporary Account transport is source-side, not valid selectionrule owner.

The following chart facts that need to be followed up to make an actual update:

- The old Facade display Subagent must be extended to host resolution RPC. The Facade is not necessarily limited; it is available in a pure Facade and can be replicated via the Worker local application snapshot.
- The public parsing interface of the bot should be broken down into draft/first create and task follow-up messages, and cannot be used to represent the former in full.
- The Resolver can't derive Account states as complete as the Worker file; the transfer gap should be marked separately.
- Syncsuccess filters require a distinction between source receiving and Registry applications; existing applied snapshots can serve as evidence sources.

The investigation concluded that only the conclusion and traceable evidence for each round of the investigation was available, not that the system had no other bugs, nor that authorization restore Todo 99 automatically.
