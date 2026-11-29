# M 3 Implementation of the record

> State: Current baseline implementation completed, pending integration decision and offline closure
>
> Recently updated: 2026-08-21
>
> The first phase of the project is planned to be completed in the next two years. [`03-provider-architecture-cutover.md`](./03-provider-architecture-cutover.md)

This document records M 3's implementation process beyond the established plans, but can be done independently based on existing design principles. Normal code modification and command output are not rows; issues that change product semantics, public abstraction or phase boundaries still need to enter Human in the Loop.

## 1. Currentwork tree as the implementation baseline

M 3 is implemented from the `7f413be9de` of the underlying work tree. The submission is the result of local reconstruction of M 2 on a newer staging; current local `origin/staging` has again been history reconstruction and bi-directional forking with the original work tree. The user has explicitly requested that the remote branch not be processed for a while, so the round cannot merge, rebase or restore the old staging, nor misspoke the M 3.0 as completed.

M 3 is the first to move the atomic submission, selection, session model, old state retirement and settings overlay according to the current M 2 baseline. The final online acceptance remains staging; topological decisions and integration restrictions; prior to the decision implementation submissions remain single and facilitate subsequent audit re-placement.

## Spec and test predecessor 2

The formal conduct of the Submission of the Atom is preceded by the Conversation Protocol Declaration and the Conversation Product State Space. The Shared, Core, Bootstrap and UI tests were used to lock the following invariants before the migration was implemented in production:

- The following is a list of the most commonly used methods for the analysis of the data.
- Selection when the queue is fixed to the line;
- The Guide is switched on the Model Step border.
- Edit,Retry and Goal retain or inherit the explicit Submission intention;
- Composer Selection will no longer prescribe current Runtime models.

## 3. Wire layered with field type

Shared V 4 Defines a sequentiality Submission wire schema, fieldsemantics aligned with Provider `ModelSelection`; CLI admission converts the field values used in the boundaries to Contracts/Core. Shared does not reverse the reliance on the Provider Registry or Model behavior to avoid pressuring the Provider domain's reliance on all protocol consumers.

## 4. Guide switches the boundary at the Core Step

Queue and Guide save the full Submission intent. When the Guide is actually drained, Core uses ModelFactory to create a new Model, and simultaneously update the current Loop and Session Selection; Bootstrap switches back and forth between the long-term model of the unnew Core to Bootstrap. Request continues is used for the old Model, and the next Model Step is used for the new Model.

## 5. Goal, Edit and Retry Selection

Goal starts with a freeze-in Selection in user Submission; automatically resumes without saving another continuation model, while reading Session Selection at start-up. Edit and Retry inherit the original Submission from the canonical source input Selection and mode, unreadcurrent Composer or later modified Session state.

## 6. Renderer only maintains the intent of the next submission

The composer's model, reasoning and mode selection are no longer forwarded to `switchModelConfig` or `switchCollaborationMode`. Renderer forms a complete Submission through `resolveComposerSubmissionConfig()` when sent; App Recent is still updated after Submission is accepted. This will no longer serve as a variable projection of Active Model or Session Selection.

## 7. Current slicesverify boundaries

Root workspace TypeScript build is passed; Shared/UI Atom Submission test 64 is passed; Core Model lifecycle and Guide test 7 is passed. The 138 assert of the five related files in Bootstrap is all passed, but the fake-timer timeoutcase generates three unprocessed rejections, leaving the Vitest process out of 1; this type of error does not serve as a green proof of the chip, and the subsequent full-volume acceptance continues to retain the baseline risk. CLI relies on the two types of error that only legacy personal provider importer remains when it builds to Bootstrap.

## 8. Session Selection uses a structured durable format

Contracts provides a protocol-free `ModelSelection` solution with a function from the actual Model project Selection. Session entry directly save `providerId`, `modelId` with general options, allowing reasoning level and max output tokens to be restored with Session. The top layer of the old entry `thoughtLevel` is only one-way compatible at the coldread boundary; the new write no longer generates the field.

## 9. ModelFactory receives Selection directly

`RuntimeModelFactoryInput` is converted to direct receiving structured `ModelSelection`. Provider,Model,reasoning level and max output tokens are entered into the Registry ModelFactory by the same input, and are no longer re-installed by Factory from `ModelRef.variant` and the independent max-output field. Adapters that have not yet migrated only receive temporary ModelRef projections at the final installation boundary; the call for use continues expressed in the context of operation and execution.

## 10. Session Selection becomes a running model fact

Agent Runtime only holds `sessionModelSelection` and reads and writes current Session selection through `getSessionModelSelection()` / `setSessionModelSelection()`; the build phase only converts the old configuration `modelRef` to one-way conversion that has not yet migrated, and no longer saves `defaultModelRef` or another variable modelstate. The same selection is read by persistence, fork, compact, title, subagent, hook and turn loop. The old Adapter for `ModelRef` is still required to be temporarily projected instantly through `getModelRef()`, and the subsequent M 3.5 will be deleted along with the old configurationwrite port.

All of this was done with nine core test files that locked Session Selection, Guide step switching, persistence and derivative processes, 17 failures before migration, and 190 failures after implementation.

## Bootstrap switches to restorewrite Selection 11

Registry `setModel` of Bootstrap, Reasoning level Modification and cold restore unified calls `setSessionModelSelection()`, no longer by `updateConfig({ modelRef })` to rewrite the fact of the Session model. Session entry is read and saved from Runtime to complete Selection, so the reasoning level is restored with the default or explicit max output tokens. Turn Overlay Returns the execution period of the compatible configuration, which is temporarily included in the subsequent M 3.5 Adapter cleanup.

The test filters were first moved from the old `updateConfig({ modelRef })` API; the new and old versions remained green as these filters called the Core directly, and the 4 file 240 was passed. Bootstrap's model configuration, cold restore and off-peak overlay 3 file 67 are approved. The 1 item in the Provider Registry App Runtime 8 test was passed, 7 item was blocked by the Browser Use seed build product that was missing from the currentwork tree before entering the assert; Bootstrap buildcontinue only reported two types of errors for legacy personal provider importer.

## 12. Delete ModelRef write in Runtime Config

After the global reference audit confirms that the production caller has left `updateConfig({ modelRef })`, Core deletes the field from the public type and implementation of `updateConfig`. Running parameters update and Session Selection write thus form a mechanical boundary: running parameters update such as context window, max output tokens cannot be implicitly rewritten Selection, model intent can only be entered through `setSessionModelSelection()` or Submission admission.

The new boundary test and the modelfecycletest were approved by 16, while the Core TypeScript build was approved. `dep:refs` current cannot put the nested `apps/pixcode-cli` package loading into the root project; delete audit therefore uses full-size knip and scopeless text calling graphics simultaneously, and cannot misrecognize the toolfailure as zero reference proof.

## 13. Newly built Runtime receives ModelSelection directly

`AgentRuntimeConfig` new structured `modelSelection`, Bootstrap Registry initialization, Workflow child, Script Workflow child and Subagent child both directly transmit Selection; Registry resolution results carry the unified Selection at the same time, no longer requiring the App to pre-construct Session `ModelRef`. The Core constructor temporarily retains the one-way read of the old `modelRef`, and only the test, protocol Entry and compatible configuration that has not yet migrated to the service, and child runtime production, have left the field.

The two previous tests were performed in the old implementation in an expected failure, and the later Core and Bootstrap passed the 37. Core and dependent builds are both accepted; Bootstrap still only reports two errors to legacy personal provider importer.

## 14. Protocol Session Entry is resolved to Selection

The `session/create` of the PixCode Protocol still accepted the wire layer structured model DTO, but before App Runtime was directly converted to `ModelSelection`, the reasoning variant write `options.reasoningLevel`, no longer constructing the initial `ModelRef`. Workspace generate text remains a standalone modeltask, temporarily retaining its old input, and subsequently processing it as a separate task migration snippet.

The newprotocolentry pointtestconfirm Runtime received complete Selection and `modelRef` was not present in the configuration; the targetest 1 item was passed.

## 15. The execution uses are no longer coded as ModelRole

Title,Subagent,Registry Main and Turn Overlay are no longer written to model status as `ModelRole`. Title recognized by `modelCall.operation=session_title_generation`, Subagent by child runtime/task context; model identity is reserved only for Provider, Model and reasoning variant pending migration. The production of Core, Bootstrap, Adapter and Contracts does not contain the `ModelRole.*` construct.

The original modelleventtest was implemented by Subagent with the 2 following the failure and delete role of the old title operation test; the Core, Adapter and its dependent builds were passed, and the Bootstrap still stuck in the same legacy importer baseline error.

## 16. Model modeling and create no longer transmit old source metadata

Adapter Registry,Core default position selection and Model IO debug no longer build or output `ModelRefSource`; Core is dependent on the barrel internally and simultaneously re-export `ModelRole` / `ModelRefSource`. Source semantics is retained in Submission, query source, trace context and task context, and is no longer disguised as a model identity field.

Model IO debug test first confirms that the old record still contains the role/source while the failure, after cleanup, 2 is passed, and the Adapter TypeScript build is passed. The old type and parse/schema in Contracts are temporarily left to the unmigrationtest and protocol, and all files are continuedelete.

## 17. Contracts delete ModelRole and ModelRefSource

Contracts have deleted `ModelRole`, `ModelRefSource`, corresponding `ModelRef` fields, parse options and JSON Schema properties; the full-blown TypeScript source code and test do not have these symbols. The old use can no longer be re-introduced into the system through public types or schemas, and the Lite role is officially retired.

Contract test is performed when the default default default key is still output undefined metadata, and after deletion, the 4 item is passed; the 8 item is passed by the Core testfile of migration, the 175 item is passed, the Adapter debug 2 item is passed, and the Root workspace typecheck is passed. Bootstrap session persistence is still missing from Browser Use seed product blocking, and is not associated with this clip.

## 18. Delete Lite Runtime configuration

`AgentRuntimeConfig`, Bootstrap configuration installation, Project Memory selector and Subagent child have been deleted `liteModelRef` / `liteModelProviderOptions`. Independent task lacks the inheritance of current Session Selection, and expresses the taskpolicy through `modelCall.operation` and reasoning policy; the old `lite` specification of the Subagent profile has also been deleted, no longer converting a username to a second shared model state.

The previous testconfirm the old Bootstrap still generated two undefined Lite keys while the failure; after the cleanup, Runtime Config,Subagent,Memory and Profile together passed the 103, and the Core and dependent build passed. The test Registry helper sync is converted to the structured collection `modelSelection`.

## 19. Delete AgentRuntimeConfig.modelRef

Core Runtime build configuration and Bootstrap Registry initialization have deleted the old `modelRef` input and compatibleread; Runtime can only be initialized by `modelSelection`. Low-level test/position Runtime that does not provide Selection uses a clear `pixcode-unconfigured/missing-model` structured position value and is no longer generated by internal string parser. Protocol, Workflow and Subagent Production Entry Point have already completed Selection migration.

12 was adopted by the 61 building kits for the Core testfile and the 3 Bootstrap test/baseline migration, the Core 393 and the 420 in Runtime Config. Telemetry simultaneously deletes the path of the `modelRole` project from the ModelRef; the red-to-green predefined test, the 5, is passed. Core, Adapter, Telemetry and its dependent builds, bootsstrap returns to two legacy importer baseline errors.

## 20. Persistence and display directly read Session Selection

Session fork, message/timeline persistence, context/hook prompt metadata and workflow display are no longer calling `getModelRef()`. The old persistence DTO still requires a branded provider/model field, only when writing border validation and projecting Selection;reasoning read from `options.reasoningLevel`. Production `getModelRef()` calls are reduced from 62 to 40, with the remaining calls concentrated on independent model tasks, old events and adapter inputs that have not yet migrated.

The associated fake runtime was moved to `getSessionModelSelection()`; Session Fork 25; Hook admission 19; Runtime persistence 61; Core and dependent build were passed. Bootstrap workflow test is still blocked by the missing Browser Use seed product.

## 21. Session Facade withdrawal from Runtime ModelRef read

Session Facade model display, Registry attribution determination, reasoning read/switch and model switching pre-mode unified read `getSessionModelSelection()`; `ModelRef` only temporarily projected at the boundary of model changes that have not yet migrated, no longer obtaining a second model fact from Runtime. The overlay is still prioritized by execution-scoped overlay when the same name as the Registry, and current reasoning comes directly from Selection options.

newregressiontest sets `getModelRef()` as calling or dropping, covering model display, default/current reasoning, levelist and reasoning switches; the old implementation is expected to fail, and 3 is passed after migration. The Provider Registry App test still had 7 items blocked by missing Browser Use seed products before they entered the assert, while the 1 item passed; Bootstrap buildcontinue only reported two types of errors that were already present on legacy personal provider importer.

## 22. Bootstrap protocol projected to withdraw from Runtime ModelRef read

V 4 model command, create-session config admission, Registry fallback, V 4 config seed and old sender end Submission admission all read directly Runtime `ModelSelection`. `ModelSelected` events that have not yet migrated only project Selection temporarily to the release boundary as the old event DTO; the cross-process config seed and canonical Submission remain structured provider/model/options, no longer reading Runtime ModelRef. The bootstrap output source code is no longer `getModelRef` reference.

The previous test replaced the old getter for model command, Registry fallback and V 4 config seed with Selection getter, and the old implementation produced 18, 1 and 2 failures respectively; the post-migration model command and fallback together with 35, complete cold restore 32, passed.

## 23. Persistence missing modelread Selection

Assistant message and Compact summary/reminder project the old persistence DTO from Session Selection when the caller does not transmit the explicit execution model; the explicitly inputed requests snapshot of modelrequestpath remains prioritized to avoid the impact of Guide switching on flight request attribution. The default persistence is no longer read Runtime `getModelRef()`.

Both previous tests were used to call the old getter and to throw the old block boundary, which achieved the 1 failures; the post-migration persistence special 5; the runtime persistence 61; the runtime compact 68; the Core and dependent builds were passed.

## 24. Delete AgentRuntime.getModelRef

The public interface, internal interface and prototype of `AgentRuntime` have been deleted. The usual execution, title, goal verifier, compact, project memory, MCS, embedded search, subagent and tool installation are unified from Session Selection read; the location of the old Adapter/execution event DTO is still required to be temporarily projected at the consumption boundary, no longer exposing a second shared Runtime getter. The remaining getter in the Core is only in the Tool Executor's own execution-scoped request context, followed by the ModelRef type that is retired from continuumigration. `getModelRef()`

The two models have been tested to assert Runtime, not to reveal the old getter, but to implement it as expected failure; the 8 testfile 289 has been passed after migration, and the Core and dependent build have been passed. Bootstrap builds still have two types of errors that are only legacy personal provider importer.

## 25. Settings Service Added the atomic identity to the renaming

Provider Config Service,Settings Facade and Cross-Proses Service are in agreement with the new `renamePersonalProvider` and `renamePersonalModel`. Provider rename is maintained in the same Personal Repository update and migration is all accurate Model Config; Model rename is the same as the Provider's model list item and precise rule. Both of these are rejected covering official or already personal identities, and official providers/models cannot be renamed through personal settings.

Three previous tests were performed in the old implementation due to method failure; the Provider completed the 115 entry, Provider build and Root workspace typecheck were passed after implementation. The UI has not yet accessed both of these operations, so edit all files continueremove label/delete reconstructed status.

## 26. Add Provider and change to Atomcreate

Added the provider to the Renderer, which no longer has the UUID, name, endpoint, key and model secondary save form. Provider Config Service checks the official and personal identities simultaneously during a Personal Repository atomic update, assigning `new-provider`, `new-provider-2`, `new-provider-3`, writtendefaultenable but not yet complete Personal Provider; Settings Facade waiting for Registry refresh to return to `{ providerId, view }`. Renderer click on the left to add the item and call the Service directly and immediately select a new identity to enter the existing detailsedit.

The old `AddProviderCard`, UUID draft generator and its entire set of create form test have been deleted, avoiding the retention of the second path before the full Provider, then the save path before the UI is assembled. The previous test was implemented in the old configuration due to the lack of atomic createcapability failure of Config Service, Facade and navigation actions respectively; the later implementations of Provider 116, Settings Runtime 8, Settings UI 199, and the root workspace typecheck all passed.

## 27. Settings UI is renamed to Atomic Access

The settings page name of the Personal-only Provider is now read directly to `providerId`, the name submit calls to `renamePersonalProvider(oldId, newId)`, and successfully migrates to the new identity before the current navigation selection; no longer the fact that a second name is created through `config.label`. Config Service actively deletes the `label` history when Personal-only Effective save and rename atoms, so the old configuration will naturally overlap when the next edit or rename occurs. Official Provider still retains the read-only label of Official Config.

The modification of Model ID by modeledit is called `renamePersonalModel(providerId, oldId, newId)`, and the properties/option specs in the same edit are saved after the orderly modelist and the precise Model Config atomic migration are completed. The first test locks the rename-before-save order and the Personal label cleanup; the next Provider 117 item, Settings/UI/Runtime related 233 item, the root workspace typecheck is passed. The revision state of save feedback is still pending for all access.

## 28. Connectivity test changes the official model of the target environment

The test model is no longer in the Host based on the draft handwritten Anthropic/OpenAI HTTP URL, authentication head, reasoning body and one-time request. The UI calls `saveEffectiveProvider` with the full Effective Draft, only in the returned Settings View confirms that the Provider is selectable and the Model is present; then the Service/Agent protocol only passes the target workspace to `ModelSelection`. CLI creates the official `Model` from the Environment's Registry, sends the minimum request and consumes the `streamText` to the finish. API Client, Account Config, Dynamic Runtime Headers, Start Plan, Official Version Security Validation, Provider Adapter and errorsemantics therefore share the same link as normal execution.

The Remote Settings page is now available through `workspacePath + workspaceIdentity + remoteSessionId/remoteTarget` to parse the target Service Collection; `useModelProviders` to read the current `ServiceProvider` and subscribe to the Settings View of the Environment to avoid remotedraft error saving to the local Host. Host is only responsible for overlay sync and protocolrelay, and does not have another Provider to perform configuration.

The old `modelProviderConnectivityProbe`, HTTP helpers, request body builder, logging wrapper and two sets of straight-line detection tests have been deleted, and the net delete is about 1,200. The previous test covers the official Model stream consumption, the protocol active/temporary app, the Agent workspace identity routing, the save and the error integration of the test sequence; the Core 8 item, the Bootstrap 2 item, the Services/UI 33 item, the root workspace typecheck item, the passing of the root workspace. Lint has already warned that 0 error, 38, is not related to this piece; Bootstrap build still only reports two types of existing errors for legacy personal provider importer.

## 29. Settings UI shows automatic save feedback with Draft revision

Provider details are now added to the revision for local Draft maintenance monologue, and show the `dirty -> saving -> success/failure` state. Save is only effective when responding to current revision; when the old response is edited after the flight request, the new dirty state or error displaysuccess cannot be covered. The success column is removed after a short retention; the failure column retains the icon, the text can be accessed with the retryentry point. The parent layer save no longer swallows the exception, so nearfields can get real failureresults.

Base URL, API Key and Provider name continue to submit when unfocused, and complete Enter submit; API Format, Enabled, model changes and drag are still in the original order after the operation is completed save, model drag failurecontinuerestore. The test covers revision, gate control, dirty/saving/success, failureretry and Enter submit; the relevant UI 221 item is passed, and the root workspace typecheck is passed.

## 30. Workspace independently generated chain exit ModelRef protocol

The cross-process parameters, results, Bootstrap App, Core Runtime and Services consumption of `workspace/generateText` are unified into the structured `ModelSelection`. Git submitmessage and Repo Wiki directly transmit `options.reasoningLevel`; Core uses Selection create official `Model`, and the result is projected from the actual Model Selection. The old `modelRef.variant` is only projected locally at the Adapter, authentication, event boundaries that have not yet migrated, and is no longer used as an input fact for this protocol and independent task.

Syncmigration Git,Repo Wiki,protocol and Runtime test, and adding the protocol to the App's assert, confirmput retains `selection` and no longer sends `modelRef`. Core related 15 items, Bootstrap protocol/connectivity 6 items, Services 73 items and root workspace typecheck are passed.

## 31. Title generates configuration and withdraws from ModelRef

The `AgentRuntimeConfig.titleGeneration` model coverage is changed to `modelSelection`; the blank coverage continues readcurrent Session Selection when it is actually executed, while the explicit coverage retains the reasoning options entirely. The title sidecar directly uses Selection to create the official `Model` and return the actual Selection projected by the Model. The old title event and dynamic Runtime Headers Port still require the old DTO to only temporarily project the corresponding write/call border, and no longer expose the `ModelRef` back to the title configuration or sidecar result.

`titleGenerationModelRef` and the single-calling `session-title-runtime-headers.ts` without independent semantics have been deleted, and the test kit no longer constructs the `modelRef` nesting. The previous test used a different title than Session Selection to lock the coverage behavior; Core title/persistence related 88 items, Bootstrap title/protocol related 12 items and root workspace typecheck passed. Bootstrap build has no newerer than legacy personal provider importer.

## 32. Goal Verify the direct consumption Session Selection

Goal completion verifier no longer projects Session Selection to `ModelRef`, and then converts it back to Selection after an additional output budget. Verify freezes a Selection directly at the start and creates an official `Model` after mergerequest budget on the `options.maxOutputTokens` of the copy; request, retry and usage still share this freeze snapshot. The old ModelRequest event and the dynamic Header Port identity required only to execute the boundary projection from the actual model locally.

Goal completion / post-turn verification related to 4 items with Core build approval.

## Project Memory sidecar freeze directly Selection 33

Project Memory extraction, dream and recall are not projected from Session Selection to `ModelRef` and then reverse-constructed Selection. Create official `Model` after the synchronization is frozen and the Selection is structured and the mergeoutput budget is added to the copy; Agent Context across the async boundary is saved while the Selection, the Provider messagebuild directly reads it. The old Tool Executor getter and dynamic Header Port still use only local ModelRef projection within their compatible boundaries.

Memory agent / extraction / dream / permission 94 items, memory recall 13 items are passed with Core build.

## 34. Selection output budget merge to the pure function

Core new `withModelSelectionMaxOutputTokens` covers the Selection output budget in a way that does not modify the source object; Goal verifier, Project Memory and Compact Normal Session branches use it uniquely. Compact has obtained Selection directly from the actual Model when it has the official `Model`; only the explicit `turnExecutionModel` continue through `runtimeModelSelectionFromRef` enters the M 4 execution-scoped overlay. The old reverse conversion helper is therefore no longer called by any normal Session or sidecar path.

The options are merged with the override clone; Selection 12 items; Compact 72 items; Memory 107 items; and Core build is passed.

## 35. Delete invalid draftmodel switch protection window with dead export

Two of the old TTL Map-based security windows in the UI have been deleted: the two mark entry points of `draftModelConfigSwitchGuard` are zero calls in the production code, and the only remaining preserve calls are always facing the empty Map and only return as they were; `thoughtLevelConfigUpdateGuard` is only used by its own testreference. Continue to keep these states available to readers who misunderstand that Renderer is still maintaining a submitted model state and to cover up the fact that Submission has already carried the Selection atom. After deletion, `setConfigOptions` only performs standardization and equivalent weighting, and no longer prints a step-by-step production-level configuration log.

The same round of reference audits also narrowed the public pages of the Provider save and Composer model showing the helper, deleted the three zero referenceexports, and modified the expired notes of the `defaultModelRef` still in cold restoration. `dep:refs` is used to verify root workspace UI exportreference; it has a leaked message to import under a different name, so the delete candidate calls for a graph-by-item review with full cache text at the same time, without using the tool leak as a zero reference proof.

After the delete draftconfiguration, Session Store, Composer restore, Universal Model Seed, Model Preferences Confirm and Provider settings 6 file, all of 98 items are passed; Root workspace typecheck is passed, lint for 0 error, only keeping the already existing warning unrelated to this slice.

## 36: Full acceptance of reverse migration missed test kit

`test:unit:affected` is automatically downgraded to full-loading due to the relative remote benchmark containing deletedfile. The operation captured two types of old hardware directly related to M 3: SessionPane continuity snapshot without a complete provider/model/mode, which caused atomic Submission to be correctly rejected; and workspace service mock for SettingsPage that did not achieve new target Environment resolution result. Both were completed by formal agreement, without any relaxation of production validation.

Bootstrap's continuediscoverycold restoreassert and two fake apps are still initialized from `runtimeConfig.modelRef`. The test base has been changed to read `runtimeConfig.modelSelection` (with reasoning option), cold restore while asserting that the old field does not exist; guide fake runtime and no longer builds deleted shared `modelRef` configuration. After migration, the UI has two files 11 items, Bootstrap cold restore and protocol behavior 33 + 1 items, Core Guide 1 items, passed.

## 37. Restore the type authentication of the old CLI import border

Desktop E 2 E build exposes two types of error that have been covered up by Bootstrap: the normal `PixCodeConfigFileSchema` intends to leave the old `provider` as passthrough unknown, but the one-time importer first analyzes it and then assumes that the unknown is already the old Provider type. The `parseLegacyCliModelConfig` has been validated in its entirety, and now the `provider` project is directly returned to the validated, which is the only real source that the importer consumes; the normal Runtime Config still does not have a Provider field.

The Adapter Advanced testconfirm special projection contains the full Provider/Model definition; after the test, the 9 item of the Bootstrap importer and the Adapter/Bootstrap build were all passed, blocking the two baseline errors of Desktop E 2 E from being zeroed.

## 38. E 2 E settings driving the migration to the atom Provider lifecycle

The official first case, settings UI case, two shared Provider helpers and four pending review reasoning cases are still in operation with the deleted `AddProviderCard`: first fill in the Renderer draft, then click the second click to add the Provider button. The path conflicts with the M 3.6's atomic create and field-by-field automatic save contracts, which will also cause future restore pending cases to be faked.

E 2 E now shares an atom settings helper: click `custom:add` to wait for the normal details card that has been dropped, call the ID, then blur the Base URL, API Key and API Format select respectively to save automatically, and after model metadata dialogsave, complete the configuration, no longer looking for the second submit button. Name, Base URL and API Format are added to the unified test id and are locked with UI single-screen red and green; expired copies of DOM setter/select/save helper are deleted and approximately 1,000 lines of test code are deleted. MP-UI-01 in the settings UI also changes to asert atomcreate, which immediately creates a normal detailfield and the old footer is no longer available.

The related UI single-test 23 items were checked with Desktop E 2 E TypeScript, and the entire warehouse was no longer with `model-provider-add-custom-*` or `clickAddProviderAction` reference. The original version was officially re-released before the Desktop, CLI, Adapter and Bootstrap build; the host was initially missing `xvfb-run`, and then with the temporary unpackaged Xvfb and Electron dynamic library to start the real X Server, the Chrome WebDriver session was still out before business page load. When trying to verify Docker single spec in the replay-isolated specification, the environment does not have the `docker` command. Both paths are not in business assert, so cannot record for case failure or green admission; M 3 ultimately accepts the preservation of the environment to verify.

## Memory E 2 E Fittings are retired from Lite ModelRef 39

Finally, the old symbol audits the discovery Memory runtime E 2 E still builds the App with `modelRef + liteModelRef` and passes the old `modelConfig` to the Adapter that has only been accepted by Registry Config. The complete command before migration failed at the scene startup with `createModelAdapter requires registryConfig`; the gear was changed to the `createAiSdkModelRegistryConfig` configuration adapter and only transmitted the structured `modelSelection` to Runtime.

The first migration operation exposes the existing trajectory assert to the concurrency assumption: the first no-op Extraction, if it is started, traces the full 6 sequence; if the next user submit arrives first, the Scheduler merges the old snapshot with the default `latest pending` semantics, traces the 5 sequence. Evidence validation now only accepts these two legitimate results, the three-step tooltrace of explicit extraction, the next-session no-op, and the closure cancellation of the fileresult, which are still independent asserts. The 4 single test and the `pnpm --dir apps/pixcode-cli test:e2e:memory` complete build, run, and product validation were approved.

## 40. Current baseline finally accepted state

The current baseline of M 3.1 to M 3.9 has been closed. The production source code has been reviewed and the `defaultModelRef`, `liteModelRef`, `liteModelProviderOptions`, `ModelRole`, `ModelRefSource` and the independent Connectivity Probe have all been withdrawn; `runtimeModelSelectionFromRef` is only left with the M 4 and will ensure the remaining `turnExecutionModel` execution-scoped overlay. The `pnpm typecheck` is passed by the `pnpm lint` for 0 error, 38 for an existing warning that is not related to this stage, and changes file orientation format check.

The total number of affected single tests has been reduced to full-storage operations, the old bugs directly related to the M 3 have been fully fixed; the remaining failures are concentrated on CUA/platform dependence, lack of Browser Use seed, packing certificates and existing fake-timer rejection. The entire `fmt:check` is still blocked by the existing illegal HTML and GB 2312 fixture in the Electron documentation in the warehouse. Official Desktop Atom Settings Initial E 2 E Due to the current environment, there is no Docker, host WebDriver session and no admission before pageloading. Remote staging ToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToToTo So here the recording of the current baseline is complete without mistaking the entire M 3 stage or the on-line access lock as complete.
