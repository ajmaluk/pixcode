# 23 Provider Refactor Decision gaps and settlement transaction gaps

> verify attribution update (((2026-09-09): This article is about the remaining default/failure/manual promotion uniform transfer of [Todo102](todo-102-verification-debt-closeout.md), close to the independent verify sequence in this article; history evidence is preserved, transfer does not represent test approval.

> State: Automation shutdown completed; macOS Electron interaction replication is performed with the development chain)
>
> The date of the event is 2026-08-27
>
> Source: Provider Refactor Reverse review after declaration
>
> The following is the list of the most commonly used functions: [`05`](./todo-05-model-ref-retirement.md), [`07`](./todo-07-account-connection-selection-and-access-context-cutover.md), [`12`](./todo-12-model-selection-validation-boundary-cutover.md), [`13`](./todo-13-target-host-model-selection-authority.md), [`14`](./todo-14-post-refactor-mechanical-zero.md), [`15`](./todo-15-provider-release-validation.md), [`20`](./todo-20-account-overlay-atomicity-and-review-closeout.md), [`21`](./todo-21-pixcode-builtin-config-ownership-and-model-activation-order.md)

## 0. Task positioning

The closure of the Todo has been clear, but the Provider Refactor decision is not fully implemented in the current implementation. It is not a new round of architecture rewriting, nor is it a re-discussing of the correctly landed Provider group, Model enabled, Builtin-wins, Provider/Model order, exclusive Rule, Access protocol or Host authority sources.

The problem of the discovery review is divided into three categories:

1. The old abstract name change is still in operation, for example `ForkModelRef`;
2. Todo/Design has completed the declaration but the implementation is not satisfied, such as Model edit atomic save and inheritance mode;
3. The discussion has decided but has not entered into formal Todo/Design, such as the public `accessId` retirement and the common Built-in Provider simplified editor.

Once the target is completed, the main chain must be reconfigured to meet:

```text
Future Implementation of Intent
    ModelSelection
          |
          v
Provider Registry + ModelFactory
          |
          v
      Active Model
          |
          +--> Account Authentication of the account service with current connection and credential
          `--> Adapter / AI SDK

Provider/Model Settings
    Host View @ revision R1
          |
          v
      Local Draft
          |
          v
One atom Host Mutation
          |
          v
Persist + Registry @ revision R2
```

### 0.1 The decision not to reopen the wheel

- `modelMatch` is a normal full match that is not sensitive to the size of the complete Model ID; when matching is required, the Resolver does not automatically replenish `.*` after being explicitly written by the Rule author before and after the match;
- Provider group, Provider visibility, Provider/Model enabled, and the existing semantics are unchanged.
- Provider/Model order, Builtin-wins, five Source Schema and `provider-model` exclusive Rule remain unchanged;
- Model Config, Runtime and Protocol continue share `properties.input_format/output_format`;
- Local workspace uses Local Host, remote workspace uses Remote Host; the renderer does not regain configuration authority;
- Do not create a `ModelIdentity`, a second Registry, a second capability DTO or a new Config Document abstract.

### 0.2 Is not a target

- The following are the main features of the software: 22
- Client Config is a global public service rebuilding;
- Telemetry's overall redesign;
- Off-Peak string error is converted to structured protocol;
- Conversation queue, continuous/replayable, workspace identity or model selection product lifecycle changes;
- Add dual-read, compatible aliases or unnecessary migration to current unreleased branches.

## 1. Confirmed issue with targetstate

| Number of the number | Current issues                                                                                                                                   | targetstate                                                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| G1                   | `accessId` is simultaneously accessed by Account Overlay, Provider Config, Protocol, Credential Key, Request Auth and UI.                        | Delete by Todo 24; account service by static family/planKind                                                                      |
| G2                   | `ForkModelRef { providerId, modelId, variant }` is the nickname of the former `ModelRef`.                                                        | The following is the list of the `ModelSelection` and `variant` exits.                                                            |
| G3                   | `formatModelSelection()` cannot save `maxOutputTokens`, and the string is still considered a reversible domain format                            | state, protocol and persistence only transmit structured `ModelSelection`; strings only serve as Picker/Legacy boundary values    |
| G4                   | The model edits are closed immediately after submission, rename and config save are two Mutations                                                | The full draft is submitted by an atomic host mutation, registry observed success after closing.                                  |
| G5                   | When modifying Model ID, do not move Personal exclusive Rule and re-view Effective Config                                                        | Host provides a non-persistence Preview; new ID instant refresh successor result, Personal display value unchanged                |
| G6                   | UI copies Effective into Personal Draft, inherits, unsettings and explicitly covers                                                              | Draft separates Personal values from Effective Preview, and quadratic semantics can be observed, edited, restored.                |
| G7                   | Common Built-in Provider and Personal-only Provider                                                                                              | Add the provider to the simplified editor; createcustomprovider to keep the complete editor                                       |
| G8                   | `adapterCompatibility.reasoningReplay` preserves the historymodel instance as the official Config dimension                                      | delete the entire Compatibility Container; all Adapters perform canonical replay only                                             |
| G9                   | Adapter executes files and annotationscontinue using the old Registry name, the old Todo completes declaration that does not match the code fact | Naming the machine to zero; history Todo Added correction instructions, route map and Feature Graph in the implementation of sync |

## Access: replaced by Todo 24 2

The original account connection version of the Todo with the old Active Model design has been removed. Access's only current contract is Todo 24 (the document is only available in the official version), which states:

- Built-in fixed `family + planKind`; Account Overlay only projects `enabled` and Start account model members;
- Current accounts, commodities, team scope and dynamic credential are analyzed by account service management, each request according to current compatible connections;
- Not save account connection ID or connection version, nor artificial disabling of the old Active Model due to account changes under the same `family + planKind`;
- Local,Remote and Standalone use their respective Environment account services, and failure to connect to the network prior to the lack of a compatible connection.

## 3. Model Selection and `ModelRef` are mechanically zeroed

### 3.1 Fork using the standard `ModelSelection`

delete public `ForkModelRef` and its `variant`:

```text
Fork / Side Chat / Before-input Fork
    Next needs to create Model
          |
          v
    save ModelSelection
    ├─ providerId
    ├─ modelId
    └─ options.reasoningLevel / maxOutputTokensWhen there is
```

Historymessage is only a real provider/model/reasoning fact, but without a complete future selection, the consumer makes a clear decision about whether to construct Selection; no new type of Ref/Identity can be constructed bypassing semantics judgments. `Model.options` is still a binding execution value and cannot be projected as future selection by general refocusing.

### 3.2 Structured Selection is the only field represented

`modelSelectionSchema` continue is the only strict Schema for structured objects. The following locations can only save or transmit objects:

- Protocol command and response;
- The following is a list of the most commonly used methods for the creation of a new product:
- The following are the following: Fork/Compact/Child;
- Modelsettings, default values and submit parameters for Host and Agent.

Strings allow only two types of boundaries:

1. The user interface selects the Picker Value required by the controller;
2. The Legacy string read already released.

The relevant function must be named `formatModelPickerValue`, `parseModelPickerValue` or `parseLegacyModelSelectionValue` in true semantics and cannot continue to claim that `parse(format(selection))` can restore the complete Selection containing `maxOutputTokens`. The caller must have a structured Selection at the same time, and cannot reconstruct and cover the entire state from Picker Value.

### 3.3 Compares semantics with the

The `sameModelSelection()` helper is not added. Consumers continue to explicitly compare the field of their true concern and maintain pre-reform behaviour: `ModelIdentity`

- The `providerId/modelId` can only be compared to the when determining whether the execution target has changed;
- When determining whether user selection changes, the product explicitly compares its save option leaves;
- reasoning is not reintroduced into identity;
- The results are not comparable to reduce the number of repeated code changes.

## 4. Settings: How to make Model edit a real manual transaction

### 4.1 Is the only submission contract

Model edit dialoguecontinue with manual save. Host exposes a complete Mutation, and the input contains at least:

```ts
interface SavePersonalModelDraftInput {
  providerId: string;
  originalModelId: string;
  nextModelId: string;
  personalConfig: ModelConfigObject;
  basedOnRevision: string | number;
}
```

The actual name can follow the existing service name, but semantics cannot be broken down. Host is executed in the same transaction:

1. The validation of the model is based on the validation of the model.
2. Personal Model rename when atom update `modelIds` and `modelOrder`;
3. The mobile corresponds to the Personal `provider-model` Rule;
4. Save the full Personal Model Config;
5. The persistenceconcurrency tab is Registry revision.
6. Returning to the new Host View/revision that is already available.

The dialog is closed only after a successful response. When validation,persistence,Registry release or revision conflict failure retains Draft and dialog, display clear error; not roll back in Renderer by double calling compensation.

### The 4.2 Model ID is a real-time preview of the model.

Host provides a preview of no persistence, no Registry mutation:

```text
Original Personal Rule + Local Draft
              |
              +--> In the preview mode exact target Moving nextModelId
              |
              v
by nextModelId + Effective Provider api/baseURL The analysis Built-in Rules
              |
              v
Overlapping Personal Draft The leaves are clearly present in the leaves.
              |
              v
Back to the drawing board Effective Preview + validation issues
```

The Model ID should be modified and preview. The old response must be discarded in the request sequence or draft revision, and cannot cover the update input. Preview does not change Personal file, Provider membership, model order or official Registry. When saving, the host must perform authority parsing and validation again, and cannot trust Renderer Preview.

### 4.3 Draft separated from the inheritance of fact

Renderer Draft no longer copies Effective to Personal value. Each field retains at least:

```ts
interface ModelFieldDraft<T> {
  personal: T | null | undefined;
  inherited: T | undefined;
  effective: T | undefined;
}
```

It is not necessary for mechanics to establish this general type; existing structures can be used by field. The four types of product semantics that must be maintained are:

| state                               | Save the facts                            | UI                                                          |
| ----------------------------------- | ----------------------------------------- | ----------------------------------------------------------- |
| Uploaded with values, no Personal   | Not writing Personal                      | Low emphasis on showing heritage value                      |
| Uploaded without value, no Personal | Not writing Personal                      | Unknown settings Unknowns/Short lines                       |
| Personal Clear Value                | Write a corresponding rare leaf           | The right to restore inheritance is always emphasized       |
| Personal explicit clear             | Write `null`, and only allow clear fields | Clear display clearance status, not equivalent to uncovered |

The numeric/text input uses a succession value as a placeholder; the Boolean/Format uses an existing style Toggle Chip/Selectable Tag and can't be used to distinguish entry point statuses from the column, short line, drawing edge and low interference, depending on the color. The video is available for download on YouTube. `requiresMfjsToolSchema` is placed at the end of the editor.

### 4.4 JSON slot

Continue to keep three independent JSON editors:

- `optionSpecs.reasoningLevel`;
- `optionSpecs.maxOutputTokens`;
- `reasoningMapping`.

Each editor directly replaces its own Personal slot, and the empty content restore inherits, not the key merge inside the editor. save using the Provider authority Schema validation, at least to provide formatting and fieldpatherror; for example, the selected editor can reliably provide a row and display a row. The UI does not copy Effective JSON to the Personal text box, and Effective result uses separate low-emphasis previews.

## 5. Settings: distinguish Built-in Add to and customcreate

The standard Provider Settings maintains two entry points:

```text
Added Provider
└─ From group=standard-builtin And not yet. Personal Overlay Selection of candidates
   └─ create/enable Personal Overlay Then go to the simplified editor.
      ├─ API Key
      └─ Modelist and model configuration

createcustomprovider
└─ create group=standard-personal The incompleteness of Provider
   └─ Get to the full editor
      ├─ Provider NameThe only one
      ├─ API Schema
      ├─ Endpoint / Headers
      ├─ API Key
      └─ Modelist and model configuration
```

The default endpoint and API schema of a regular Built-in Provider is from Built-in Config and is not shown repeatedly in the main editpath as a regular editfield. delete always deletes Personal Overlay; Built-in Config is never deleted. Personal-only Provider deletes and disappears naturally because there is no Built-in baseline. Provider ID is read-only in all interfaces.

The simplified editor and the complete editor can be used to replicate the modellist, API Key and test components, but cannot re-expose the complete field due to the replication of the `InlineEditableProviderCard`. PixCode/account provider Family maintains a fixed Family UI, does not access these two common entry points, nor does it provide Provider disable.

## 6. Adapter Compatibility delete and rename to zero

### 6.1 Reasoning replay

canonical history playback does not require any `reasoningReplay` configuration. The final decision is to completely delete `adapterCompatibility`, `reasoningReplay` and synthetic empty-thinking projections:

```text
Canonical Message
       |
       v
Adapter Standard coding
       |
       v
Full recycling is real reasoningIt's not deleted, it's not filled in. thinking
```

Model Config Schema, Overlay, Resolver, Registry, Runtime, Built-in Config, Personal Config and test fixture are not allowed to continue accepting or spreading the Compatibility Container. The history unrelease format does not add importer; encounters old field according to strict Schema reject.

### 6.2 Adapter execute the name

The current Adapter file actually contains the AI SDK Model Execution installation, and is no longer a business Registry. When completed:

- Adapter executes the file using the correct `model-execution.ts`/factory name;
- delete the session registry cache of the provider registry cache of the service provider, etc. Notes that are no longer in existence;
- Keeping the transport/factory/cache that is indeed owned by the Adapter, without introducing a new public abstract by changing the name;
- The business provider config, model config, is not replicated in the Adapter query registry.

## 7. Impact Brief

### The 7.1 features summary

| field            | The Conclusion                                                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Developer intent | Closing Provider Refactor has resolved but not implemented public access, ModelSelection and Settings transaction gaps                |
| Capability       | Provider Registry, Account Request Auth, Model Selection, Provider Settings                                                           |
| Change layer     | `draft-default`, `validation`, `commit-effect`, `persistence`, `presentation`                                                         |
| Operating mode   | planning / implementation handoff                                                                                                     |
| Primary seeds    | `ZhipuAccountAccessConfig`, `AccountProviderCredentialService`, `ForkModelRef`, `formatModelSelection`, `ProviderModelMetadataDialog` |
| Out of scope     | Provider, extension, telemetry reconfiguration, conversation recovery, client config public service                                   |

### 7.2 UI Surface Matrix

| User scenes                       | UI entry point                             | Draft/Exhibit owner                        | default/inheritance source      | Validation and Submit                                      | Authorized Owner                  | The boundary of patterns            |
| --------------------------------- | ------------------------------------------ | ------------------------------------------ | ------------------------------- | ---------------------------------------------------------- | --------------------------------- | ----------------------------------- |
| Adding a common built-in provider | Provider Settings Fixed operation          | Renderer selection mode; no Provider Draft | target Host Built-in Config     | create Personal Overlay                                    | target Environment Host           | Local/Remote using each host        |
| create Personal-only Provider     | customcreate interface                     | Renderer create mode                       | The default API Schema          | Create incomplete Provider immediately, save automatically | target Environment Host           | The same                            |
| edit Model                        | A large manual savedialog                  | Renderer Local Draft                       | Host Effective Preview          | Model Mutation of an atom                                  | Personal Config + Registry        | Desktop/Mobile and Semantics        |
| modelselection                    | Conversation/Automation/Subagent/Repo Wiki | Each product's own draft                   | target Host Selection View      | Each commit sink                                           | State/Worker Registry of products | Product lifecycle is not uniform    |
| Account connection display        | Family/Usage/Entitlement UI                | Host and projection state                  | Account Connection/Availability | Login/connection action is available                       | Account services                  | I don't know what to do. `accessId` |

### 7.3 Classification of the

| Grade          | Relationships                                             | Why?                                                                                                 |
| -------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| must-inspect   | Account Connection -> Account Overlay -> Request Auth     | deleteconnection ID must still be parsed by currentcompatibleconnection and fail-closed when missing |
| must-inspect   | Model editor -> Host Mutation -> Personal Config/Registry | Current step save will lose the Draft and generate a non-atomic state                                |
| must-inspect   | Fork/Protocol/Persistence -> ModelSelection               | `ForkModelRef` and String Continues make a second selection representation                           |
| should-inspect | Usage/Telemetry/Family UI -> Account status               | Current section shows the connection by `accessId` presence                                          |
| should-inspect | Automation/Subagent/Repo Wiki/Conversation picker         | Share Picker Value, but the state and submit landing points must continue to separate                |
| conditional    | Standalone/Remote Host Request Auth                       | Every Environment must use their own account services                                                |
| invariant-only | desktop continuous / mobile replayable                    | This round doesn't change the stream, snapshot, queue or restoresemantics.                           |
| invariant-only | Off-Peak                                                  | Continue using the usual ModelSelection/Registry/ModelFactory and request period authentication      |

### 7.4 State owner and Commit sink

| State/ Facts                                | Authorized Owner                              | The mirror/cache               | Commit sink                                       |
| ------------------------------------------- | --------------------------------------------- | ------------------------------ | ------------------------------------------------- |
| Built-in/Personal Provider and Model Config | target Environment Host Provider Service      | Renderer Host View             | Provider Config Repository + Registry publication |
| Model edit Draft                            | currentdialog Renderer                        | The lasting cache              | The single host model mutation                    |
| Currentaccount connection and identity      | Account/Credential Services                   | Account Provider snapshot      | Login, connection, and exit processes             |
| request period credential                   | Account Request Auth Service                  | Private Credential Store/cache | Each request attempt is resolved without config.  |
| Future model selection                      | The product structure of the `ModelSelection` | Picker Value is only displayed | The product has a submission point.               |
| current execution model                     | Agent Runtime Active Model                    | Reverse editable mirrors       | ModelFactory create                               |

### 7.5 Must remain invariant

1. The Provider Config does not save credential or account identity; API Access can still save the user's API Key directly.
2. After switching/withdrawing from the account, the old Active Model can only use the connection of the current compatible family/planKind, otherwise the network will fail before;
3. Local and Remote Environment analyze Provider Registry, account connection and requestcredential, respectively.
4. `ModelSelection` only save explicit selection intent, missing option continue by ModelFactory;
5. Model editcancel does not write configuration, failure does not closeedialog, and success only releases a final revision;
6. Built-in Model cannot be deleted, Provider ID cannot be modified, and Builttin Config will never be deleted by Settings;
7. The UI hidefield PDF/Audio and unedited Personal JSON slots are preserved intact;
8. The state attribution, queue, recovery, off-peak admission or overall design of Telemetry of each model selection entry point does not change.
9. Do not restore ModelRef, ModelIdentity, public connection key or second registry;
10. The new execution/factory abstract does not move the configuration functions of the old Registry because the name Cleanup is old.

### 7.6 Graph drift Review and syncresult

Before the Feature Graph was implemented, the declaration account overlay release opaque `accessId`, Todo 05 / 21 also contained the completed result that was inconsistent with the current code. These graph/spec drift have been synchronized with Todo and Todo 24; scope of review includes:

- Account Access, Request Auth, Model Selection, Settings and Registry documents in the Design Tree;
- The Provider Registry, Model Selection, Off-Peak and Settings node and invariant of the Feature Graph;
- Correction or superseded link to Todo 05, 07, 12 14, 20, 21;
- The final result of the roadmap of Todo 00 is complete.

Sync cannot upgrade the temporary weights in the implementation to design. The implementation should be faithfully executed in Todo unless objective impracticality, correctional conflict or new reliable facts occur; the general implementation of the differential selection process that affects the least and reverse of the programs continues without blocking the target, and is discussed after completion.

## 8. Implementing the cut

### Slice A: Failuretest and Public Contracts

1. For the Todo 24 Access contract, model selection options validation and atom Model Mutation, write a failure test in advance;
2. Set up the Settings Draft Quad, Model ID Preview and Built-in Simplified Editors component/service contract test;
3. The Regressiontest is used for Local/Remote Host authority, Standalone Request Auth and Off-Peak invariant.

### Slice B: Model Selection to zero

1. `ForkModelRef` is completely changed to `ModelSelection` and deletes the `variant` conversion;
2. protocol, persistence and product state save only structured objects;
3. Picker/Legacy string helper clearly renamed and limited the boundaries;
4. Delete repeated Parser/Formatter, not new unified comparison helper.

### Slice C: Access agreement

The Todo 24 is fully implemented and accepted, and no longer maintains another Access implementing list.

### Slice D: Model edittransaction and Preview

1. Adding a one-time Host Preview and one-time Host Save Mutation;
2. rename, membership, order, exclusive Rule and Personal Config in the same transactions submitted;
3. Renderer dialog waiting for success re-close, conflict/failure retaining Draft;
4. Model ID Preview to prevent and reject stale response;
5. delete `rename()` and then `save()`'s step-by-step helper and optimistic compensation logic.

### Slice E: Setting semantics and performance

1. Draft separates Personal values, Inherited Preview and Effective Preview;
2. The following are the most commonly used methods for achieving inheritance, unsettings, explicit coverage, explicit clear quadratic;
3. Three JSON slots use the Schema authority replication, adding formatting and patherror;
4. Normal Built-in Provider uses API Key + Model List simplified editor; Personal-only uses full editor;
5. `requiresMfjsToolSchema` moves to the end, completing Light/Dark, Desktop/Mobile, keyboard and Chinese-English checks.

### Slice F: Compatibility, naming and documentation mechanisms to zero

1. The `adapterCompatibility`, `reasoningReplay` and synthetic empty-thinking projections are completely deleted.
2. The validation Adapter `model-execution.ts` and the annotation use execution/factory names without changing transport/factory behavior.
3. perform mechanical residual search, delete dead helper, test fixture and error comment;
4. Sync Design Tree, Feature Graph, and the relationship between the Todo state and the superseded;
5. Submit Conventional Commits, without pressing all changes into an unreviewable submission.

## 9. Test and acceptance

### 9.1 Config, Account and Request Auth

- Zhipu Account Access Schema does not accept, sequence or require `accessId`;
- Account Overlay is only release enabled and Start accountmodel members;
- Individual/Start/Team can obtain the correct credential from the current account service;
- When the same account was switched under Family/Plan, the old Model rescaled the credential according to the current compatible connection;
- accountcredentialrefresh does not actively modify the Endpoint, API type, Properties or Model Selection of the Model;
- Credential Store/in-flight cache is not used between different accounts, Providers, Team scope;
- UI, Usage, Telemetry does not infer account connection through access strings;
- Local, Remote, Standalone and Off-Peak use their own Environment accounts.

### 9.2 ModelSelection

- `modelSelectionSchema` fully accepts and retains `reasoningLevel/maxOutputTokens`;
- Fork/Side Chat/Before-input Fork does not produce `variant` or Ref alias;
- Picker Value does not cover all selection options held by the caller;
- Legacy strings are only resolved at the import/codec boundary.
- Conversation, Automation, Subagent, Repo Wiki and Submitsemantics are still in their original form.
- Config default changes will not be reversed to history selection.

### 9.3 Settings Transaction and Preview

- The first is the open, edit, cancel/X/Esc not write configuration.
- save only generates one Host Mutation and one final Registry revision;
- rename and update Personal membership, model order and exact rule;
- savefailure, revision conflict and Registry releasefailure both keep the dialogue with the Draft;
- Modify Model ID by moving the Preview Rule, and then resolve the new Built-in default, Personal to keep the specified value;
- Preview stale response does not cover the latest Model ID;
- Upstream has value, upstream has no value, Personal coverage, explicit clear quad-modal round-trip;
- PDF/Audio and unedited JSON slots are preserved intact;
- Three JSON editors are independently replaced, empty content restore inherited, illegal content blocked save;
- `requiresMfjsToolSchema` is at the end.

### 9.4 Provider Settings

- The Provider's Added `standard-builtin` is only for the normal candidate;
- The main path of the API Key + Model edit is display-only.
- Create a custom provider Create an incomplete `standard-personal` Provider and display a complete editor;
- delete any Provider only deletes Personal Overlay; Built-in Config remains the same;
- Family UI, common ordering, Provider ID, Built-in Model deletepermission and model enabled behavior remain the original decision;
- Desktop/Web/Mobile, PixCode Light/PixCode Dark, keyboard, touchscreen and Chinese through regression.

### 9.5 Mechanical zero

At least satisfied when completed:

```text
Production public chain accessId                       = 0
ForkModelRef / Common form ModelRef alias     = 0
reasoning identity variant                = 0
The currentwritepath Selection String sequencing      = 0
rename Later save of Model edit step by step submit      = 0
adapterCompatibility / reasoningReplay         = 0
Old Adapter Registry Naming and error comment          = 0
```

The search requests allowed must be entered in the completed record in stages and prove to be a third-party field, specifying that the Legacy only reads boundary or history document references; the production residue cannot be covered up by a broad allowlist.

The final execution:

- The following are the main features of the service:
- `pnpm typecheck`;
- `pnpm lint`;
- `pnpm fmt:check`;
- The affected Desktop E 2 E, and Local/Remote Host Provider Settings/Selection regression;
- `pnpm knip` with a mechanical zero check on the `rg` direction;
- `pnpm test:unit:affected` and `pnpm verify:pre-push` when necessary.

## 10. Finished definition

The following conditions are met to mark Todo as finished:

1. G 1 9 code, test and mechanical zero access are all completed;
2. `accessId` has not re-entered the Provider Config, Model, Protocol, UI or public Credential contract under a new name;
3. Account switching, withdrawal, credentialrefresh and Remote/Standalone request have currentconnection resolution and fail-closed proof when absent.
4. Fork, Picker, Protocol and Persistence indicate that there is no second set of ModelSelection;
5. Model editsave is a host mutation, failure to retain Draft, Preview does not produce persistence;
6. Built-in simplified editor and Personal-only complete editor by group distribution;
7. Design Tree,Feature Graph,Routmaps and related old Todo have been synced to real implementation, no longer error declaring that the unmet requirements have been completed;
8. Test, type check, Lint, format check, affected E 2 E and mechanical residue check must be passed;
9. Submit Conventional Commits to the reviewable snippet and keep independent selection and verification evidence in the implementation record.

## 11. Implementing the record (2026-08-27)

- ModelSelection unified with the structured `providerId/modelId/options`, Fork,Side Chat,Automation,Subagent and Persistence no longer maintaining Ref alias or reasoning identity variant;
- Model editsave cuts to a single Host Mutation, rename, membership, order and accurate Personal Rule atom submit with `basedOnRevision`; Preview returns only the inheritance and Effective values, no persistence, no acceptance of Renderer providing API/Endpoint authority;
- Personal Model Draft is a truly rare overlay: untouched leaf unwrite, PDF/Audio and JSON slots intact; restored all the default files with the new inheritance of the current model ID as the baseline result;
- Provider/Model settings pages complete the default simplification, sequencing and dialog interaction; Provider continuous sequencing uses UI optimistic projection, environment owner changes discard old Pending, and does not form a second configuration fact;
- `adapterCompatibility`, `reasoningReplay`, synthetic empty-thinking and related fixture/helper have been deleted from the current production chain;
- Access cuts were completed by Todo 24, with the ZAPI retirement completed by Todo 25.

> Subsequent reverse review added: Host Preview and Model Draft atom save itself have been completed according to Todo; the Stability Grouping Priorities of Personal Match/Exact Rule, and the mechanical integration of the Resolver and the three sequence helper on the write side, taken over by [`Todo 28`](./todo-28-model-rule-precedence-and-order-canonicalization.md).

The evidence is verified:

- Root `pnpm typecheck` is passed; Root `pnpm lint` is 0 error (all stores of 34 are already warning);
- Model settings are used to test 235 / 235, UI / Services contract test 47 / 47, CLI Provider / Adapter / Bootstrap, and 228 / 228 are used to test the direction of the router.
- The root full-size unit 12,438 / 12,440 is passed directly; the only two Windows ZIP cases of failure are the host missing system `zip`, which is passed through 17 / 17 using the isolated compatible ZIP command repeat running;
- This round of 216 modified file passed a forward-looking format check after `oxfmt` modified; the root `fmt:check` is still blocked by the warehouse with both binary file and Electron upstream HTML resolution error examples;
- The root `knip` still reports unused baselines; a direct check does not report new Access, Credential or UI decryption symbols;
- The product code is mechanical search confirms `ForkModelRef`, `adapterCompatibility`, `reasoningReplay`, `anthropic-empty-thinking` and the old Access Type are all zero.
