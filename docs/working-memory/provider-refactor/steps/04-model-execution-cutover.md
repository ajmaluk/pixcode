# M 4 model performs chain lock

> state: completed; static, units with OP 10 Desktop network E 2 E Access blocked
>
> The date of the event is 2026-08-24
>
> The target design: [`../design/design.md`](../design/design.md)

## 1. Stage target

M 4 uses the established standard model call chains for special execution access such as the time-to-time task and Subagent:

```text
ModelSelection
      |
      v
Provider Registry
      |
      v
ModelFactory
      |
      v
Model
      |
      v
ModelRequest -> Adapter -> Provider API
```

M 4 does not establish a second Model, a second Registry or a General Provisional Provider. After the phase is complete, the regular session, the time-to-work, the Compact and the Subagent are all using the same set of Effective Provider Config, Effective Model Config, ModelFactory, Adapter, Usage and Trace semantics.

M 4's main migration object is the `turnRuntimeModel` chain, which was originally a time-to-time task. Before the M 4, the Host will pack a complete Runtime Provider snapshot for each send, CLI will inject it into the Runtime Overlay, temporarily switch the Session model, and restore it at the end of the Turn. M 4 has physically deleted this compatible chain.

## 2. Confirmed configuration basis

### 2.1 Provider Config

Provider Config is fixed in the following order:

```text
PixCode Built-in Provider Config
              |
              v
     Account Provider Config
              |
              v
    Personal Provider Config
              |
              v
    Effective Provider Config
```

```ts
const effectiveProviders = pixcodeBuiltinProviders
  .overlay(accountProviders)
  .overlay(personalProviders);
```

Account only adds or restricts the account provider in PixCode Built-in, not read Personal custom Provider. Personal finally works, expressing the final configuration of the package that the user calls to the model API.

### 2.2 Model Config Rules

Model Config Rules is an array spelling, Personal follows:

```ts
const effectiveModelRules = new ModelConfigRules([
  ...pixcodeBuiltinModelRules.rules(),
  ...personalModelRules.rules(),
]);
```

Rules are used in Effective Provider Config:

```ts
for (const [providerId, provider] of effectiveProviders) {
  for (const modelId of provider.models ?? []) {
    effectiveModelRules.resolve(providerId, modelId, provider.api?.type);
  }
}
```

Provider Config answers the questions about which Providers each Provider has, which models each Provider has, which API and access modes they use, and Model Config Rules answers the questions about which Capability, Option and Request Parameters they have. The two paths eventually form the complete Model.

## 3. Provider visibility

M 4 replaced with general user visibility: `executionOnly`

```ts
type ProviderVisibility = "visible" | "hidden";
```

The missing is `visible`.

```text
visibility = visible
├─ It's coming up. Provider Settings
└─ It's coming up. Model Selection Candidates

visibility = hidden
├─ Not showing up Provider Settings
└─ Not showing up Model Selection Candidates
```

`visibility` only controls user-facing display and candidate lists, not expressing authentication, call permissions, running source or Config integrity. Hidden Provider is still involved in the normal Provider/Model parsing, still enters the internal Registry, and uses the same ModelFactory. The internal product capability knows that the exact `providerId + modelId` can be created without the need for a receiver or another create interface.

`executionOnly` is an unreleased middle field, M 4 is deleted directly, without retaining importer or long-term compatibilitybleread.

## Access and the credential boundaries 4

Provider Config is the installation input called by the model API. It can save static credential or stable credentialreference, but is not a unified credential center, does not manage all dynamic credential lifecycles, and does not assume final authorization decisions from the service end.

Access types after M 4 include at least:

| Access type    | Config save content                                                                              | behavior when requested                                              |
| -------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| `api-key`      | The static `apiKey`                                                                              | Adapter uses the Key in Config                                       |
| `account`      | The `accessId` is stable and non-sensitive                                                       | Account Request Auth Service to solve the current dynamic credential |
| `request-auth` | No specific credential is saved, only the declaration request period must provide authentication | Request Auth provided by the consumer when executing ModelRequest    |

`request-auth` is a common Access type, not related to `visibility`, the time-to-time task or the so-called time-to-receive time-to-perform binding. Any Provider can use this access method. In the context of creating Model, the Request Auth Source for this domain is installed in `ModelRequestDependencies`; public `ModelRequest` does not add a credential field. The rule of integrity is:

```text
Config / Registry Integrity
├─ access.type = request-auth
├─ api.type Full
├─ api.baseURL Full
├─ models[] Full
└─ Effective Model Config Full

ModelRequest Implementation
├─ This wheel Source It's a problem. Request Auth -> merge dynamics HeaderSend a request
└─ Unassembled Source / Can't solve it -> Type authentication error missing before web request
```

Hidden Provider will no longer receive a validation exemption for `access` or `baseURL`.

## 5. Built-in Provider when in use

`builtin:offpeak-idle-plan` is a common PixCode Built-in Provider, but is not visible to users and uses request period authentication:

```json
{
  "label": "Idle plan",
  "visibility": "hidden",
  "access": {
    "type": "request-auth"
  },
  "api": {
    "type": "anthropic-messages",
    "baseURL": "https://pixcode.uthakkan.in/api/v1/off-peak/anthropic"
  },
  "models": ["GLM-5.2", "GLM-5-Turbo"]
}
```

Production Endpoint is a static fact of Built-in Provider Config. Test and mock By injecting test with Built-in Config Source, the entire test configuration is rewritten without re-installing the Endpoint into a single Turn payload.

The context, max output, input output, and reasoning levels of the model are mapped from PixCode Built-in Model Config Rules. Host no longer deduces based on modelId, Provider family or remote `builtinModels`.

`enable_offpeak_task` can continue as a gradual rollout of the time-to-task product. remote `allowed_models` is no longer the de facto source of Provider.models, modelcapability or Registry; the service end can still execute its final access at the ticket or modelrequest boundary.

## 6. Submission at the time of submission

The time-to-execute task is a common Core Submission with the following context:

```text
Host / Scheduler
├─ prompt / attachments / mode
├─ idle ModelSelection
├─ execution-scoped Request Auth
├─ Off-Peak Ticket
└─ optional Subagent Model override
             |
             v
       Core Submission
             |
             v
   Registry / ModelFactory
             |
             v
       Loop Active Model
```

Submission always has only one `ModelSelection`. Request Auth,Ticket,Off-Peak attribution and Subagent override are special execution add-ons that do not produce a second modelbinding,Selection or a complete Provider/Model Config.

The final field shape of the protocol is fixed with the existing strict schema and Request Auth Port when implemented, but must meet:

- The data is not provided by the Provider/Model statistical fact;
- The first is the "Sessions Selection" section.
- Not accessed Personal Config, Registry View or Session persistence;
- Not entering the busy queue, guide or held queue of ordinary users;
- The first is to use the following:

## 7. Session Selection and Active Model

The session selection is never modified by the task in the time frame:

```text
Session Selection = User model U

The Cooking Time Task is Started
├─ Session Selection It is still U
└─ Idle Loop Active Model = I

The time for the task is over
├─ Model I End of life cycle
└─ Session Selection It is still U

The next common user Submission
└─ According to Session Selection U Create new Model
```

Therefore, M 4 delete the full state machine of the save previous model -> Temporary setModel -> finally restore the complete state machine of the. Active Model is the only model that executes current Loop; Session Selection only expresses which model the next normal host executes the Session using.

The time-to-send message can only be received when Session current starts-now. If a busy race occurs, Core returns a typed admission rejection, and the Scheduler resends it later; Request Auth/Ticket does not enter the normal CommandInbox/FIFO when the request is busy.

The user in the running adds inputcontinue to the existing ordinary queue. After the Turn terminal is activated, the queue execute the normal Submission and User Session Selection according to its own save, without inheriting the Provider, Request Auth, Ticket or attribution when activated.

## 8. Compact, Subagent, Goal and Background

### 8.1 Compact

Automatic Compact is a current Loop that uses the current Active Model directly, including the same Provider, Model Config, Options and Request Period Authentication context. It does not read Session Selection or receive `TurnExecutionModel` snapshots.

The manual Compact is the new Common Submission, continuing with the Submission's ModelSelection create Model.

### 8.2 Subagent

The Subagent Selection priority remains:

```text
Core Server Submission override
        >
Subagent Profile Selection
        >
Parent Loop Active Selection
```

After selection is determined, each Child creates their own Model through the same Registry/ModelFactory. Parent and Child do not share the same variable Model object.

The time-to-work task is to override the Common Core Server by attaching the allowed Foreground Child to this round of idle Selection and passing the round of Request Auth/Ticket context to the Child's modelrequest. This means that the Explore, general-purpose and custom Foreground Child use the same idle Provider, model and dynamic accessmaterials, without reading another Provider in the Profile. Background Child was failed-closed by Tool Policy before the model request was issued.

### 8.3 Goal and Background

The normal Background task is to get its own Model when it launches and keep it in its own lifecycle. The new owner Loop, who awakened after it was completed, uses the session selection at the time. Each automatic iteration of Goal is the same as the new master Loop, using Session Selection when the iteration occurs; neither of them reverses their model to write Session Selection.

## 9. Permission / elicitation

When the task is stopped, keep D 44:permission/elicitation using the normal Session block interaction, the same automatic Turn continues after the user responds, still using idle Active Model.

```text
Idle Turn
└─ permission / elicitation requested
       ├─ It's normal. Session Show and collect responses
       ├─ Off-Peak task Keep it up running
       └─ approve / deny / skip
              └─ The same Turn Continue, still in use Idle Model
```

M 4 does not add `awaiting_approval` time state, does not cut off the user Provider after approval, and does not establish a mid-turn Provider handoff. Only after the current automatic turn is the Submission of the following normal user used by the user Session Selection.

## 10. Ticket expiration, cancellation and resending

Ticket, task queue, run and settle belong to Off-Peak Scheduler/Repo, not to Provider Config or Registry:

```text
Idle Model Request
      |
      v
Ticket The expiry date / Current sending failed
      |
      v
current automatic Turn End of the day
      |
      v
Scheduler Keeping Task,Session with transcript
      |
      v
Re-acquired Ticket And sends new ones Core Submission
      |
      v
Registry / ModelFactory create new Idle Model
```

After the expiration of the ticket or the process is restarted, the old Request Auth cannot access the next resend. The 3 time box and continuation are still implemented in the current Off-Peak area.

## 11. Registry and Facade

M 4 is followed by a complete Registry:

```text
Effective Provider / Model Config
             |
             v
       Provider Registry
       ├─ visible Provider
       └─ hidden Provider
             |
             +--> Settings FacadeJust a projection. visible
             +--> Selection FacadeJust a projection. visible
             `--> Internal accuracy lookup / create: visible,hidden Shared
```

Visibility Filters belong to Facade, without changing Registry members and ModelFactory. There is no special Model create interface, Execution Registry, execution-scoped Provider Source or Temporary Registry input.

## 12. Adapter and attribution

`request-auth` Model obtains dynamic authenticationmaterials from Request Auth Source within the scope of this round before each real request and merges with static Header in Provider Config. Failure before network request when missing materials; Retry can only execute continuous use or refreshmaterials in context in current effective.

Usage, Trace and error must be attributed to the actual Model:

```text
providerId = builtin:offpeak-idle-plan
modelId    = The wheel is actually idle model
```

`offPeakTaskId`, Ticket ID and run type are task/executing dimensions, do not replace Model identity, nor can user queue items be attributed to the Provider when clicking.

## 13. State owned

| State or fact                         | Authorized Owner                                      | lifecycle               | I don't have to write.                    |
| ------------------------------------- | ----------------------------------------------------- | ----------------------- | ----------------------------------------- |
| Provider Static Facts                 | Effective Provider Config                             | Config revision         | Turn the payload static snapshot          |
| Model Static Facts                    | Effective Model Config                                | Config revision         | Host hardcode, model ID specification     |
| User-followed main model              | Session Selection                                     | Session                 | Context execution when running            |
| current execution model               | Loop Active Model                                     | Loop                    | Session is a long-term preference         |
| Account connection identity           | Account Provider Config `accessId`                    | Account connection      | API Key/JWT/Header                        |
| Account dynamic credential            | Account Request Auth Service                          | Request attempt         | Provider Config                           |
| The dynamic credential and the Ticket | Off-Peak Scheduler / Request Auth context             | Effective dispatch      | Config,Registry View,Session snapshot,log |
| Queue, Ticket, Task and Running State | CLI CommandInbox / Off-Peak Scheduler / Off-Peak Repo | Lifecycle in each field | Registry                                  |

## 14. UI Surface Matrix

| The scene                 | Source of candidates/configuration         | Visibility and validation                         | Submit/Execute Owner         | It must be isolated.                      |
| ------------------------- | ------------------------------------------ | ------------------------------------------------- | ---------------------------- | ----------------------------------------- |
| Provider Settings         | Settings Facade                            | Only display `visibility=visible`                 | Personal Config Repository   | hidden Provider, Session Selection        |
| Conversation Model Picker | Selection Facade                           | Only display full, enabled, visible model         | Composer/Submission          | hidden Provider, Active Model             |
| Off-Peak create page      | Built-in idle Provider product projections | Product gradual rollout; not Registry fact source | Off-Peak Service/Scheduler   | Personal Config, common model selector    |
| Off-peak automatic turn   | The correct idle Model Selection           | Core start-now admission                          | CLI Loop Active Model        | Session Selection, common queue           |
| Subagent settings         | visible Registry candidates / Profile      | Save Profile without changing the current Session | Subagent Config/Markdown     | Off-Peak single-wheel override            |
| Off-Peak Foreground Child | current idle override                      | Background rejected by Tool Policy                | Child Runtime / ModelFactory | Other Providers of Profile, Session State |

## 15. Must remain invariant

- Provider Overlay is always Built-in -> Account -> Personal.
- Model Rules are always built-in + personal and act as an effective provider.
- `visibility` only affects the user's View, without changing the integrity, Access or ModelFactory.
- All providers must have their own full Access, API, Endpoint, Models and Model Config.
- `request-auth` must be a prior failure of the network when the request period is not credential.
- The restore session selection is never modified by the time-out task.
- Automatic Compact uses the current Loop Active Model.
- Each Subagent creates its own Model; Foreground Child uses a general override when it comes to the game.
- Turn continue using idle Model at the same time as the same time after Permission approve/deny.
- The user enters the only CLI Queue with busy input and uses his or her normal Submission at the end of Turn when the clock is running.
- Provider reconfiguration does not change desktop continuous, web remote replayable or workspace identity semantics.

## 16. Old production structures that need to be deleted

M 4 was audited for the following uses when the `dep:refs`, `rg` and `knip` were completed:

- `ProviderConfig.executionOnly`;
- `sendText.turnRuntimeModel`;
- The complete `PixCodeModelRuntimeConfig` for use in the steam;
- `buildOffPeakTurnRuntimeModel`;
- `TurnExecutionModel`;
- `ExecutionScopedModelSource` / `createTurnExecutionModelSource`;
- Turn Runtime Model Overlay;
- Provisional Provider Registry projection and replacement;
- `applyTurnRuntimeModel` / `clearTurnRuntimeModel`;
- `previousModel`, temporary `setModel` and restore `finally`;
- Compact/Subagent read the old Turn snapshot;
- Host rewrite the Endpoint, Properties, Reasoning and Model Restrictions.

If the old public type still has non-constant consumers, the semantics and migration of each consumer must be proven and cannot be deleted by type name only.

## 17. Implemented in order

### M 4.1: Config, Visibility and Access

1. First, write the failures test.
2. `executionOnly` migration is `visibility`, and the facade is responsible for visible/hidden filtering.
3. The new `request-auth` Access and Complete Validation.
4. Access, Endpoint, and Built-in Model Rules are complementary to `builtin:offpeak-idle-plan`.
5. Registry contains the full hidden Provider, normal Settings/Selection View is not projected.

### M 4.2: Standard Model create and request authentication

1. When you are in the internal library, call Selection using the existing Registry lookup/ModelFactory.
2. Model/Adapter support calls for Request Auth.
3. Request Auth is missing, returning typing error; dynamic materials do not enter Config or Registry.
4. Generate/stream,Retry,Usage and Trace use the same Adapter boundaries.

### M 4.3: Production of the pumps when switching

1. Host is no longer building `turnRuntimeModel`.
2. Core Submission carries standard Selection and minimum execution context.
3. CLI admission directly create Idle Active Model, not temporary `setModel`.
4. Automatic Compact,Foreground Subagent and permission continuation are used to formally select Active Model/Selection.
5. Ticket expiration, cancellation, failure and success along the existing Off-Peak state machine end the current execution context.

### M 4.4: delete the two tracks

1. delete Runtime Overlay, Turn snapshot, Temporary Registry input and restore state machines.
2. delete Host reassembly of the Provider/Model static facts.
3. The fact that the old Runtime Model read that there were no producing consumers was confirmed by the reference audit.
4. The newest version of the software is available on the App Store.

## 18. Acceptance case

| Case  | Setup                                                  | Action                                     | Assertions                                                                           | The evidence layer |
| ----- | ------------------------------------------------------ | ------------------------------------------ | ------------------------------------------------------------------------------------ | ------------------ |
| M4-01 | The hidden idle Provider configuration is complete     | read Settings/Selection/Registry           | Two users View does not contain idle; Registry can accurately lookup                 | domain unit        |
| M4-02 | `request-auth` Provider No call-level credential       | generate/stream                            | Type authentication is missing before network return; no request is issued           | adapter unit       |
| M4-03 | Selection=U of the user session                        | Send idle Selection=I                      | Active Model = I; Session Selection is still in U                                    | protocol/runtime   |
| M4-04 | Turn running when you're running                       | The user sends a simple prompt             | input into the only Queue;terminal using U                                           | protocol/network   |
| M4-05 | Turn the trigger when you're on fire Automatic Compact | Compact request                            | I'll use the I'dle Endpoint and current Request Auth                                 | runtime/network    |
| M4-06 | Other models of Profiles configuration                 | Foreground Child launches the father wheel | Child creates Model independently, but all use idle override; Background Unrequested | runtime/network    |
| M4-07 | Turn request permission when you are in a hurry        | approve / deny                             | Off-Peak task remains running; the same Turn still hits idle Endpoint                | protocol/network   |
| M4-08 | Current Ticket is not valid                            | Scheduler resumes and resumes voting       | New Submissions, new Model, new dynamic materials; Session/transcript continued      | service/runtime    |
| M4-09 | Turn at the end of the day                             | Usercontinue ordinary conversation         | Use U; no idle header, ticket or attribution leakage                                 | network/telemetry  |

The full discontinuity of the theme, language, operating system, provider family, workspace type and delivery type is not a problem. The shared Core/Adapter behavior of the M 4 is demonstrated by focused tests; Desktop continuous using existing Off-Peak representing E 2 E, Mobile replayable onlyverifyprotocolfield does not enter the restorestate, and does not update mobile device product capability when new.

## 19: Closed the door

M 4 is only completed when the following conditions are met:

1. Static facts are only entered into execution from Effective Config/Rules.
2. Hidden is just user visibility, no longer bypassing Config integrity and Access.
3. Model is created by standard Registry/ModelFactory.
4. Request Auth/Ticket is not entered in Config,Registry View or Session persistence when the request is closed.
5. The task is not modified, and the session selection is not restored.
6. Compact, Subagent and permission maintain the semantics inherited from this article.
7. `turnRuntimeModel`, Runtime Overlay, Turn snapshot and restore output chain physical exit.
8. Usage, Trace and error are attributed to the actual Model.
9. The `pnpm typecheck`, `pnpm lint`, `pnpm fmt:check` and the affected E 2 E were approved.

## 20: Clearly excluded

- Remote Provisioning, remote settings, remote login and cross-environment configurationsync products;
- Re-constructing the identity, rights and plan topology of the Account Provider;
- The following is a list of the most common types of config files that are used in the database:
- `modelContextBudget.strategy`;
- The user interface is re-designed from the Off-Peak UI.
- The following are the key changes in the product semantics:
- Audio content blocks, attachmententry points or Provider code.

## 21. Impact Brief

### 21.1 Feature Summary

| Field            | Value                                                                                                             |
| ---------------- | ----------------------------------------------------------------------------------------------------------------- |
| Developer intent | delete Runtime Model dual track when running, allowing special execution to reuse the formal Provider/Model chain |
| Capability       | Provider Registry, Model execution, Off-Peak, Subagent                                                            |
| Change layer     | option-source, validation, commit-effect, persistence, recovery invariant                                         |
| Operating mode   | implementation                                                                                                    |
| Primary seeds    | `ProviderConfigResolver`, `buildOffPeakRequestAuth`, `sessionFlowHandlers`, `agentHandler`                        |
| Out of scope     | Remote Provisioning Account product rebuilding Normal Queue/restoresemantics Agent parameters Gradual rollout     |

### 21.2 Shared And Divergent Behavior

| Concern         | Shared across surfaces                                     | Deliberately different                                       | Why it matters                                              |
| --------------- | ---------------------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------- |
| Option source   | All models are from the same Registry/ModelFactory.        | Hidden Provider is not on user facade                        | Avoid the second set of Registry execution                  |
| Validation      | All providers are fully validated with Adapter validation. | `request-auth` Additional call-level credential requirements | Visibility cannot be an exemption from authentication       |
| Commit effect   | All Loops have Active Models.                              | Start-now when you're not writing Session Selection          | Delete set/restore state machine                            |
| Child execution | Every Child Creates a Model on their own                   | Child forced idle override, backdrop rejection               | Preventing the Cross-Border Between Credential and Provider |
| Persistence     | Config save static facts, Session save common Selection    | Ticket/Auth is only for one shipment                         | Secret and the Model Don't Go to the Restorestate           |

### 21.3 Feature Relationships

| Rank           | From                     | Semantic edge                  | To                      | Why inspect it                                               | Evidence                                    |
| -------------- | ------------------------ | ------------------------------ | ----------------------- | ------------------------------------------------------------ | ------------------------------------------- |
| must-inspect   | Off-Peak scheduler       | dispatches Selection + context | CLI admission           | Current Host builds a complete Runtime Model, M 4 to delete  | `offPeakRuntimeModel.ts`, `session-flow.ts` |
| must-inspect   | hidden Built-in Provider | created through                | Registry/ModelFactory   | The Facade is visible only.                                  | Registry Design §§3, 11                     |
| must-inspect   | idle Active Model        | inherited by                   | Automatic Compact       | Compact cannot return Session Selection                      | Execution Design §8.1                       |
| must-inspect   | idle execution context   | overrides                      | Foreground Child        | Child self-built Model but sharing the wheel access boundary | OP10, Execution Design §8.2                 |
| must-inspect   | permission response      | continues                      | same idle Turn          | D 44 Prohibited Provider Handoff                             | OP03, Execution Design §9                   |
| should-inspect | Request Auth             | validates before               | Adapter network I/O     | The lack of credential must fail-closed                      | Model Creation Design                       |
| invariant-only | M4                       | must not mutate                | desktop/mobile delivery | Continuous/replayable                                        | AGENTS, Feature Graph                       |
| invariant-only | M4                       | must not own                   | Remote Provisioning     | Remote configurationsync is a standalone product capability  | Environment Design                          |

### 21.4 Code Evidence And Graph Drift

The currenttool set does not have a codegraph that can be called, so this round has been replaced with a function graph declaration seed, `rg` with precise reference and depth 2 with artificial call chain nucleoscopy; complete the block with `dep:refs`, `knip` and the delete level of the affected test complement.

| Seed                      | Key path                                                      | Depth | Interpretation                                                  |
| ------------------------- | ------------------------------------------------------------- | ----- | --------------------------------------------------------------- |
| `buildOffPeakRequestAuth` | Desktop Host → `sendText.modelExecution` → Model dependencies | 2     | Only dynamic authentication materials that are currently sent   |
| `sessionFlowHandlers`     | admission → Core Submission → Active Model                    | 2     | Selection is performed on a single session                      |
| `agentHandler`            | override → Child runtime → child ModelFactory                 | 2     | The point of convergence of ordinary override and idle override |
| `ProviderConfigResolver`  | Built-in → Account → Personal → Registry                      | 2     | M 4 The only source of static facts                             |

| Candidate                                                                     | Live-code evidence                                                                    | Graph action                                                                                 |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Feature Graph Old code seed points to deleted binary tracks                   | M 4 has deleted the old Builder and Source                                            | It has been converted to live seeds for Request Auth, Submission and Registry Model Runtime. |
| Provider Registry invariant writes the final authorization as a model service | Config only installs accessmaterials, the final result is decided by the service end. | It's been converted to a server                                                              |
| OP 03 still record after user approval                                        | Off-Peak spec D 44 contrary to user's judgment                                        | Sync case catalog with coverage matrix                                                       |

Unresolved issues that will change the scope of M 4: No. The physical name of the protocolfield, typing error listing and signature of the Request Auth Port method are implemented in detail and must be subject to this invariant, not constituting a new product decision.

## 22. Planning Handoff

### 22.1 Boundary Decisions

| Boundary            | Decision                                            | Includes                                                                     | Excludes / prunes                         | Source                  |
| ------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------- | ----------------------- |
| Provider visibility | `visible/hidden` General visibility                 | Filtering of Settings/Selection Facade                                       | Permission, receipt, complete exemption   | User judgments          |
| Access              | `request-auth` request level dynamic authentication | The network's default validation, Retry lifecycle                            | Secret persistence,Account sync           | User judgments + Design |
| Idle selection      | A standard Model Selection                          | The following is a list of the most common types of data processing devices: | Model binding, selection or registry      | User judgments          |
| Session state       | Don't write or restore when you're hungry           | The regular Session Selection is maintained                                  | Temporary setModel/finally restore        | User judgments          |
| Permission          | Turn continue at the same time                      | approve/deny/skip                                                            | Provider handoff, exclusive waiting state | D44                     |
| Child               | Foreground idle override,Background reject          | Each Child is a self-building model.                                         | Sharing Father Model, Profile Escape      | OP10                    |

### 22.2 Dimensions And Pruning

| Dimension                                          | Included classes                    | Pruning reason                                                          |
| -------------------------------------------------- | ----------------------------------- | ----------------------------------------------------------------------- |
| visibility                                         | visible / hidden                    | Only verify Facade differences from Registry, no theme/language         |
| request auth                                       | present / absent / expired          | The impact of the request                                               |
| admission                                          | idle / busy race                    | The main character is busy.                                             |
| child                                              | foreground / background             | Changing model authority and credentiallifecycle                        |
| permission                                         | approve / deny / skip               | Turn the three of them to keep the same turn                            |
| delivery                                           | desktop continuous / web replayable | Only isolated proof; no new mobile terminal when the product is powered |
| provider family, workspace kind, OS, theme, locale | Not open                            | The core/adapter semantics are not changed                              |

Accepted cases are fixed to M 4 - 01 to M 4 - 09; the case catalog OP 03, OP 10 and the coverage matrix are synchronized. E 2 E connectioncontinue repeat Off-Peak mock gateway: OPA proves that permission is still hit by idle endpoint, OPS proves that the front end Child inherits and the back end rejects, and OPB proves that normal user input and the back end of the conversation does not inherit the Provider/Auth/ attribution when the default is. The rest of the Config, Registry, Request Auth and Adapter behaviour is demonstrated by focused unit/runtime/network tests.

## 23. Implementing the result

### 23.1 Is the ultimate command line

The model-related field sent by Host has been labeled as a Standard Selection and a Narrow Execution:

```text
sendText
├─ modelSelection
│  ├─ providerId
│  ├─ modelId
│  └─ options
└─ modelExecution
   ├─ selectionScope = execution
   ├─ requestAuth
   │  ├─ apiKey?
   │  └─ headers?
   └─ subagents
      ├─ foregroundModel = submission
      └─ background = deny
```

The strict protocolreject in `modelExecution` carries Endpoint, Provider Config, Model Config or properties. `modelExecution` only allows idle Session start-now admission, not to enter busy Queue,Guide or held Queue.

### 23.2 Standard execution chain

```text
Host idle ModelSelection + Request Auth
                    |
                    v
             Core Submission
                    |
                    v
       Provider Registry / ModelFactory
                    |
                    v
             Loop Active Model
              /           \
             v             v
   Automatic Compact   Foreground Child
                         |
                         v
                  Child ModelFactory
```

Execution-scoped Submission does not perform Session model pre-checking, does not read or fix Session restore warning; it does validation in standard Registry/ModelFactory by its own precise Selection. Normal Submission retains the original Session model preview.

### 23.3 Has been deleted

The following production structures and their specific tests have been deleted:

- The `turnRuntimeModel` and `PixCodeModelRuntimeConfig` single-wheel snapshots;
- `TurnExecutionModel`;
- `ExecutionScopedModelSource`;
- `runtime-model-factory.ts`;
- The following shall be added to the list of the following: `turn-model-overlay.ts` `turn-execution-model-source.ts`
- The application, clear, set/restore interface of the Session Facade / V 4 Bridge;
- Compact, Subagent and Host combined the read and static model facts of the old snapshot.

### 23.4 Mock and the credential boundary

`PIXCODE_OFFPEAK_MOCK=1`'s Desktop E 2 E will derive a test Official Config from the official `official.json`, only rewriting `builtin:offpeak-idle-plan.api.baseURL` to a mock gateway in the process, and then injecting the host and worker via the Official Config Source path. Mock Endpoint is therefore still a test Config and does not return to a single Turn payload.

The command ledger only persists with the usual input intent, attachment and selection; `requestAuth` does not enter the input ledger, conversation event, session snapshot or repo sidecar. Production logs only record command lifecycle, ID and length, not record authenticationmaterials.

### 23.5 Verifyresult

2026-08-24 completed the following verification:

- `pnpm typecheck` is approved by both the Desktop Host, E 2 E type and CLI Contracts/Core/Bootstrap build;
- `pnpm lint` is approved, the warehouse retains the existing warning, new 0 error, which does not relate to the 39 article and M 4;
- M 4 focused tests: Root 5 files / 135 tests,CLI 7 files / 109 tests all passed; previous Compact 7 files / 168 tests,Registry/Adapter 2 files / 19 tests have also been passed;
- `test:unit:affected` automatically upgrade to full-size single-metering because the staging baseline contains deleted files: 1454 files passed 1445, 12,298 tests passed; the only M 4 related failure is that the M 2 guard still allows the old Overlay, which has been run back separately after the guard has tightened. The rest of the 30 clause is baseline failure, such as the current Linux environment missing `zip`, macOS public certificate/CUA native fixture mismatches;
- The entire `fmt:check` will still be blocked by both the vendored Electron HTML and the GB 2312 fixture; this time, the 65 change file `oxfmt --check` is all passed, and `git diff --check` is passed;
- `dep:refs` has confirmed live references to `buildOffPeakRequestAuth`, `ApiProviderModelRuntime` and `applySubmissionExecutionState`; the old bi-track production symbol search is zero. The full-position `knip` and the Feature Graph integrity check still have a drift outside the wheel, and the M 4 node itself is all parseable.
- The final coverage of the review covers Adapter, Core lifecycle, Bootstrap, Provider Selection, Services and Desktop Bundle together with 10 files / 189 tests; `typecheck:e2e`, 10 fixture check and the change file format check.

OP 10 Representative Desktop E 2 E has been executed in the isolated Xvfb graphical environment by virtue of the 1 spec / 1 test, 26.5 second; artifact: `packages/desktop/.e2e-artifacts/desktop-e2e-20260824-074156-374`). The case was demonstrated by a mock gateway with DeepSeek replay networking agent when it was running: the parent round and foreground Child used the same idle Selection as the request authentication, the background Child was rejected, the normal Prompt restore user configuration of the same Session after the session was running, and the real request reached the networking agent.

The acceptance process included additional discovery and correction of three integrated boundaries:

- Protocol Agent reads Environment-level Model Selection Config as CLI/TUI; explicitly configured default can reference hidden Provider, only when there is no explicit selection user fallback skips hidden candidate;
- Desktop main/host/scheduler bundle integrates `@pixcode/provider` with `@pixcode/provider-node` to avoid the Electron worker from sorting the non-existent `.js` file from the TypeScript source export in a clean operating environment;
- The adapter only consumes the Host's account runtime-header port when binding Active Model `accountAccessId`; the standard API-key model uses static accessmaterials directly from Provider Config, while the `request-auth` model uses a request auth source that is frozen when creating.

The command is:

```text
PIXCODE_E2E_CONTAINER=1 \
PIXCODE_E2E_SPEC=./test/e2e/conversation-session/manual-review/pending/\
conversation-session-offpeak-subagent-model-inheritance.test.ts \
pnpm --filter @pixcode/desktop test:e2e:serial
```
