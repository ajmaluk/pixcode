# Modelselectionstate

> ** Implemented:** [The lifecycle plan for the backdrop of the pandemic](../../../../off-peak-task/background-lifecycle-plan.md) Removes each session of `cliDefaultSelection`, keeping Runtime Session Selection responsible for running, reusing existing storage and not doing configuration/databasemigration. Verify scope and review Repair records See the program.

Model Selection is the model intent that can be persisted and transmitted:

```ts
interface ModelSelection {
  providerId: ProviderId;
  modelId: ModelId;
  options?: {
    reasoningLevel?: string;
  };
}
```

It saves the identity of the model and the reasoning level that has been selected. The selection must be carried with a legitimate `reasoningLevel`; the long-term intention may be temporarily incomplete and therefore opensession cannot be prohibited. `maxOutputTokens` is a single request execution parameter, not in Selection. Endpoint, credential, Properties, Option Specs and Adapter are provided by Registry and ModelFactory at the time of execution.

```text
Products Draft / Config / Record
        |
        | modelSelection?whether to specify the model
        v
ModelSelection
|- providerId + modelIdIdentification
`- optionsSelected specific values
        |
        | + current Registry Validation and requestbinding values
        v
ModelFactory
        |
        v
Active Model.optionsThe full implementation of the lifecycle
```

The official persistence does not save `options: {}` or `null` of the option leaf. The update API can be temporarily used to express the `null` by removing the explicit coverage of the file, but the repository must unify it into the delete corresponding sheet; the last sheet is deleted and omitted along with the empty `options`.

## Composer and Draft

Composer Selection indicates the next submission that the user is editing. The following is a list of the projects that have been submitted by the Draft save Composer:

```text
Draft
├─ prompt
├─ attachments
├─ mode
└─ ModelSelection
```

Composer is set to memory state while still alive. After changes in text, attachment, mode or model selection, the lasting Draft follows the update; the attachment is still held in memory and is not rebooted in this round. Submission is accepted and only content that has been submitted by Cleanup remains current mode and ModelSelection. When the app is restarted or Session restore, Draft restarts the Composer.

When the Registry update makes the unsubmitdraft Selection fail, the default-level processing** temporarily valid results**, without removing the original intent; leave the blank itself unplayable error prompt:

- Normal Provider or Model Failure: Keep the model controls empty, waiting for the user to select again; do not automatically replace another Provider or default model; ordinary account plan by clicking on the Unified Currentconnection;
- Provider/Model is still valid but Reasoning is missing or invalid: retain Provider/Model, empty only `reasoningLevel`, and require users to re-selectionlevel, not automatically replace it with the highest, lowest or default value.

The entire new draft never existed in history selection, and no invalid notification is displayed. The reason for the failure was the fact that the instant state calculated by the current Ready `ModelSelectionView` was not the persistence for another model alone.

## The current valid selection ((Todo 87, implemented)

```text
The original intention was to / User updates
        + target Host Current already applied Registry with Account State
        -> getView({ selection })
        -> Candidates View + This is the input. effectiveSelection / selectionIssue
             | Just show and edit text             | Acceptance of authority / Clearly save
             v                            v
          The original selection is unchanged                 The use of valid values by boundaries in different fields
```

`getView()` without the parameters still returns the shared candidate and preferredSelection; read with the parameters only calculates the result of that input, not putting the consumer's selection into the shared event or host's overall cache. Input null indicates that there is no selection and no preferredSelection.

Unified analysis identifies whether the original selection is the official ordinary account provider: if it is the only `current=true` ordinary account provider in the same snapshot; if not, keep the original provider ((includes Off-Peak)). The identity category is injected by the service installation layer with the existing formal ID definition, the Provider pure module does not copy an ID table, does not import the entire shared barrel or guess identity by string. Target missing/received incomplete when multiple current is missing, and the first item is not selected. The model ID and the reasoning level are also matched: the missing model results in a blank, the missing level only clears the valid result level, not the maximum value. The normal menu options are still filtered hidden, and the authenticity check of Off-Peak uses the same Registry internal facts, not hidemodel clogging into the regular menu.

Todo 95 C closelevel renaming is a limited exception to default level: the original value is retained while still valid; otherwise, only the explicit intent has been changed to Built-in source and targetsupport `disabled`, and the old `off/nothink` will be passed in the temporary valid result. Node Host/Worker uses the same source to determine, and the native API `none` and custom values are not universally substituted. Personal reasoning does not use built-in old-name inferences. Registry/ModelFactory is still validation accurate, and does not execute layer migration.

Read/configurationrefresh does not write files. Automatic save of text and attachments is still save original selection; user-activated blank is the new blank intent. When submit is accepted, the current valid value must be checked to ensure that the original intent and scope are not replaced by subsequent edit. The account is not reconfigured with the fixed Submission, run, Active Model and historyrecord. The scheduled task long-term configuration changes only when editsave is used, and this run is fixed before the target host first sends; Off-Peak does not switch Provider or Ticket across accounts, only protects read from disrupting the original intent.

Interface readfailure separates from normal incomplete result: public hook continues subscription, first temporary readfailure allows limited, canceled retry, non-retry incomplete selection or sending; explicit reload after it is exhausted. No target, remote, no connection, no return to the local. No previous configurations syncbarrier was sent.

## The model selection is manual compression (2026-10-20)

Model Selection of Composer when using the manual `/compact` and the compression action of the above context panel when submitting. Commands carry provider/model and rare options; no mode, Plan or execution credential. CLI is fixed to canonical intent when received, executed immediately, FIFO line up, restore and upgrade along the snapshot. When the old client lacks selection, the CLI fixes the current Session Selection at the receiving border. The request that has been started is not affected by the subsequent menu edit; Session Running Selection follows the existing admissionSeq anti-write rule. The reasoning/output policycontinue of the request is determined by the compact; the compact automatically uses the Active Model with the trigger wheel. The border between acceptance and implementation is [The Compact Decision](../../../../testing/conversation-session-compact-decision-worksheet.md).

## App Recent

App Recent save App ModelSelection of the most recent successful submission in a Workspace:

```text
App Recent
├─ scope = App × workspaceKey
├─ App From persistence carrier loading to memory when booted
├─ App Initializes new memory values during operation Session
└─ Submission It's been a while. App Update memory and persistence values at the same time as received
```

The first is the `workspaceKey = workspaceIdentity?.trim() || workspacePath`. The new `environmentId` is not the new `workspaceIdentity`. Remote Workspace must provide `workspacePath`; is only used as a local compatible fallback and file/command execution path.

The menu switching has not yet generated Submission. Goal automatic reset, Background, wake up, time-out task and Subagent are also not updated. The Prompt CLI and TUI do not read and write App Recent.

## Session Selection

Create or open Session does not require a already binding model. V 4 createrecord is explicitly processed by the native command Selection, not for initialization to generate an old protocol snapshot that is then discarded. The modelfield agreement in the old snapshot was not loosened by V 4; validation Selection is still validated when the request is actually started, and other models or levels cannot be automatically selected for createsuccess.

Session Selection save Session to perform the ModelSelection that is used continuously. Normal user messages are updated when they receive CLI serial admission; they are used to execute the queue message using their own Submission snapshot, not covering the continuous run selection defined by the new input. The time-task maintains temporary run selection in its lifecycle, and the user input is selected after the user submits. Verifyrecord See the Background Lifecycle Program at the time of the release.

The App session has an explicit selection mode (i.e. the Provider Automatic Selection Mode) that is used immediately via `switchModelConfig` save the full Selection, and the success book is used as the new input for the session entry point. The new unbinding draft is still being delayed to the beginning. configurationupdate does not replace the Active Model that is being executed, nor does it change the Submission that has received the queue; the consumption of the old queue must not cover the newer configuration. The first is the [Composer Interaction Contracts](../../../../composer-model-thinking.md# Existing session model selection takes effect immediately).

### CLI default back with the accelerator card

`cliDefaultSelection` is maintained by Bootstrap by session, and only supplements the input model to CLI/TUI users without explicit selection. The new session is initialized from `~/.pixcode/v2/provider_config.json`'s `config.defaultModelSelection`, and restoresession replication is available with normal user selection; no default will be read over every request. `/model`, `/effort` Modified and saved this default value, and did not change Session Running Selection when the message was not received. App continue maintains Composer draft, not new second CLI defaultstate.

`highspeedFallbackSelection` refers only to the expired back-selection of the accelerator card: Copy and freeze from the normal session selection at the time before the accelerator starts any async initialization. Error processing only reads the snapshot, and cannot be read later by the new messageupdate Session. Returns to save this round history, remove accelerated carrequestauthentication; retains the actual card expiration error when there is no normal selection. It's not a change of ticket or a general error.

```mermaid
sequenceDiagram
  participant CLI as CLI defaultselection
  participant Admission as Input receiving
  participant Session as Session Running selection
  participant Turn as Current accelerating wheel
  CLI->>CLI: /model Update the next input default
  CLI->>Admission: The user sends a message, fixed Submission
  Admission->>Session: Accepting the updated run selection
  Session->>Turn: Copy the accelerator card back to boot selection
  Admission->>Session: Follow up user inputupdateselection
  Turn->>Turn: Card expires, return snapshots only when started
```

These tasks are split into existing Provider Config and Session entries, without adding configuration migration or database migration.

The Provider Config update will not rewrite Session Selection. Next time, update the Registry with this Selection query and create a new Model. Only save Selection in the Session, so the API Key, Endpoint or model configuration update can be used when creating a new Model.

The old Session is a one-way migration restore without save Selection; the old Session is run by Reader, does not read the old field, and does not extend the normal initialization priority.

## The first is the "Migration Offline" (Todo 96).

migration decodes only the old format and static Provider identity, not current login, connection, rights, registry or model lists. The old `builtin:account-provider-coding-plan` / `builtin:pixcode-coding-plan` fixed shift to the same domain Individual ID; it is a defined intent landing point, does not specify a historyplan, nor does it switch currentconnection.

```text
Old Field -> The format is pure/Static identity migration -> The official intention
                                  |
                     getView({ selection })
                                  |
                         Temporary effectiveSelection
                                  |
                     The original/The border is sent -> Finally Model validation
```

When a currentfield exists (with blank or damaged) it is not necessary to repair the old field. The unknown model/provider maintains a clear identity and cannot temporarily prevent migration. Session restore returns the original selection, not discarded by Registry; true Runtime binding still only allows legitimate full selection. Unbindingsession Composer re-selection/clear only draft; already session selection modules are configuration commandconfirm Session Selection, Recent still receives border updates, failure and refresh are not written blank by sending. The identity of the Ticket migration is still excluded. The native migration of the user directory Subagent Markdown is defined by Todo 97; other sources do not automatically write.

## Configured Default

Configured Default is the new Session Initial Preference provided by Host in Target Workspace. It saves ModelSelection, not Provider, Endpoint, credential or modelcapability, so it uses a separate versioned documentation with Provider Config:

```json
{
  "schemaVersion": 1,
  "configuredDefault": {
    "providerId": "deepseek",
    "modelId": "deepseek-v4-pro",
    "options": {
      "reasoningLevel": "high"
    }
  }
}
```

The missing physical location of the local Node Workspace is `.pixcode/v2/model-selection.json`. Host, Prompt CLI and TUI can share this Workspace preference; App Recent is still an App-exclusive state, not here.

The `model` field in the old CLI user file is only moved to `configuredDefault` in a single direction when the new document is not available. The Provider definition in the old file is handled by Personal Provider Config migration, which will not reconstitute an old Runtime Model Config.

The target host resolves Configured Default with Fallback when generating the same `ModelSelectionView` and returns `preferredSelection`. Configured Default is preferred; enter Fallback Policy when the provider or model is gone. Current Fallback Policy Takes the Model Selection Facade the first user-visible model in an orderly view, which can be replaced by PixCode Built-in Recommendation Policy. Hidden Provider is not involved in Fallback. Fallback only initializes the Composer/Session, and does not automatically overwrite the permanent Configured Default.

Entry will no longer call the second `resolveInitialSelection()` RPC. It decides the final Composer default value by localstate from the same View read candidate, Option Specs and Host `preferredSelection`:

```text
Target Host ModelSelectionView
|- providers / models / optionSpecs
`- preferredSelection = Configured Default Or Fallback
                 |
                 v
Entry Initiated Composer
There are Composer / Draft
  > current View The following is a list of the top 10 workspace App Recent
  > Host preferredSelection
```

The default configuration is read again by the user at the time of each new session. Updates to files or other persistent carriers affect only the subsequent Session created; the CLI/TUI session that has already started is overridden by cliDefaultSelection; the subsequent run is decided by Session Selection.

Restore Configured Default is not read when a Session is already in place. Permanent Session Selection remains original even if temporarily unavailable, and is not binding on the interface or report when executed; the system will not be silently replaced by the current first model.

## Active Model

Active Model is a running object that does not enter Session persistence. When the Loop is started, the Registry will create; ModelFactory only validate and freeze the selected reasoning, and no longer derive the request execution value from Option Spec. The agent/calling party must make a clear decision on `maxOutputTokens` for each request; the `spec.max` of the selection model is itself a legitimate, explicit decision. Normal configuration changes do not change the Model that has already been created. Guide can create and switch to the new Active Model in the current Loop.

The use, trace, token and error attribution of the model calls is from Active Model. The model name returned by the provider can serve as routing diagnostic information, but does not replace the local Model identity.

If the option is actually used at the time, the execution history should be recorded Active Model or execution facts, and cannot be deduced again later based on current Option Spec.

## Selection in the product configuration

Automation, Repo Wiki, Bot, Off-Peak and Subagent retain their own Draft, Config, Record, saveevent and execution times, unifying only the value types of the reference model:

```text
Each product has its own Draft / Config / Record
                 |
                 | Selectively included modelSelection
                 v
          Target Worker ModelFactory
```

External `modelSelection` lack means that the product has no fixed model, specific inheritance source and the time of decomposition is determined by the product contract; once the product has written Selection, the product will write the specific model and reasoning level selected at the time. The two cannot merge, nor can they use pseudo-model IDs such as `model: "inherit"` to express inheritance.

Subagent inherits the Parent Active Model without explicit override; the Off-Peak execution selection that has been saved uses its own identity when sending. Automation create by parsing the current Host preferred or user explicit selection into a specific Selection and save, without retaining the virtual default model or default model.

## Renderer asyncreadstate

The `ModelSelectionView` of the target host is a complete candidate fact, but Renderer read it as an async process. Interface entry points must first handle the readlifecycle and cannot use `null` to express simultaneous loading, remote waiting, target loss and error:

```ts
type ModelSelectionState =
  | { status: "loading" }
  | { status: "ready"; view: ModelSelectionView }
  | { status: "unavailable"; reason: "remote-waiting" | "missing-target" }
  | { status: "error"; error: Error };
```

```text
Clearly Workspace Target
        |
        +-- The lack of ----------------> unavailable/missing-target
        +-- Remote Not connected yet ------> unavailable/remote-waiting
        `-- target Host Service
                 |
                 +-- First reading ----> loading
                 +-- First Failure ----> error + reload
                 `-- success --------> ready(ModelSelectionView)
```

- Candidate projection helper only accepts Ready View, not converting non-Ready state to a blank candidate.
- Service/Target switching is rendered simultaneously immediately by loading the new owner display, and the late Promise or event of the old Host cannot cover the new owner.
- The revision of the same owner is incremented; new events that arrived first cannot be covered by the old `getView()` that was returned later.
- Background readfailure after Ready View is retained by Last Known Good; first failure enters error and provides explicit reload.
- Remote waiting does not return to Base/Local Host. The fact that the selection of the desktop continuous and mobile replayable target host is only shared does not change the task messagerestoresemantics.
- Composer, Automation, Subagent, Repo Wiki and Root have started restricting their Draft and Submitsemantics to a single candidate readlifecycle.

## Initiate the rule

The app is new Session:

```text
Draft
  >
current View The following is a list of the top 10 workspace App Recent
  >
Host preferredSelection
```

The new session:

```text
TUI Draft
  >
Host/domain preferredSelection
```

The app and TUI restore have already been updated to include Session:

```text
Draft
  >
Session Selection
```

The new session is now available in the Prompt CLI:

```text
Clearly --model provider/model + --reasoning
  >
domain preferredSelection
```

The following is the list of the most commonly used methods for restoring CLI:

```text
Clearly --model / --reasoning
  >
cliDefaultSelectionInitial from the persistent common user selection
```

Configured Default is the host/domain configuration of the target workspace. Host `preferredSelection` has already atoms containing Configured Default and Fallback Policy; Renderer does not replicate this algorithm.

When you create a default selection, the selection boundary can be filled in by default using the last item of the `reasoningLevel.values` order. The user activates the selection menu in which the new model only determines the identity of the model, while the reasoning is left blank for explicit selection; this is not the default full entry point. The model of Session/Composer is empty when missing or failed; model is valid and Reasoning is empty only when missing/failed, not top/lowest, not much preferred, not popping up empty prompt, not submitting before replenishing. The old structure is only converted to the migration boundary by clear fact, not modified from the old field currentselection. Assisted low-cost call at call points explicit selection `values[0]`; ModelFactory only validation and freezing, without default.

## Writeevent

| state                 | writeevent                                                         | The persistence range                                        |
| --------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------ |
| Draft Selection       | Composer edit                                                      | Entry Draft                                                  |
| App Recent            | App Accepted Submission                                            | App × workspaceKey                                           |
| Session Selection     | Normal Submission accepted; temporary settings executed in default | The first is the "Sessions" (perseverance only)              |
| CLI Default Selection | CLI/TUI's /model,/effort;session initialization                    | Reuse is already available for normal user selection storage |
| Active Model          | Loop starts, or Guide switches on the Step boundary                | Current Agent Loop, not persistence                          |

These states share ModelSelection semantics, but do not share write time. After a state changes, another state can be saved by the event update; no state can guess what it should save by observing the current values of other states.

Temporary update memory session selection for the backend restore/reawaken read; not write App Recent,Configured Default,CLI Default or persistent user selection. Restore the original normal selection when the entire project is completed and not taken over by the user; the user input is marked with user selection after the user is taken over, and the old shutter is no longer covered.
