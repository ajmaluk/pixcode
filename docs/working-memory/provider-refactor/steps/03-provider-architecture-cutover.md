# M 3: Provider architecture switching

> State: Current baseline implementation completed, pending integration decision and offline closure
>
> Recently updated: 2026-08-21
>
> Implementation carrier: current Draft Merge Request; source branch temporarily retains the history M 2 name, with the phase and review semantics assigned to M 3, without separating the parallel branch

M 3 is a complete architectural change. The current Merge Request is based on the completed Provider Config, Registry, ModelFactory and production access; at this stage, continue to complete the Submission, model selection state, Provider settings page and delete the old protocol and operating state that were replaced by the new link. The entire change was reviewed and verified as a major Merge Request, a clear demonstration of the migration, and no longer separates the completed M 2 base from the M 3 base after a separate release.

The target design is located in:

- [`../design/registry/registry.md`](../design/registry/registry.md): Config, Registry and Model create;
- [`../design/interaction/interaction.md`](../design/interaction/interaction.md): Draft, Selection, Submission, Queue and Guide;
- [`../design/registry/settings.md`](../design/registry/settings.md):settings page save, sequencing and connectivity test;
- [`../design/execution/execution.md`](../design/execution/execution.md): current phase and the boundary of execution-scoped Provider.

This document is responsible for the implementation of these design organizations into an executable, reviewable, and acceptable migration plan.

## Main chain after completion

After completing the M 3, the Provider static facts, user submit intent and model execution are executed by the single entry point respectively:

```text
Official Config ─┐
Personal Config ─┼─> Process Registry
Account Config ──┘        ├─ Settings View
                           ├─ Selection View
                           └─ createModel(ModelSelection)

Composer Draft / CLI Input
├─ prompt
├─ attachments
├─ mode
└─ ModelSelection
          |
          v
     CoreSubmission
          |
          v
CLI Admission
├─ start-now
├─ queue
└─ guide
          |
          v
Session Selection + Active Model
          |
          v
      ModelRequest
```

The link forms three clear boundaries:

1. Config and Account Source determine which Providers and models are in the current Environment.
2. Submission fixes a user input and its model intent, and no longer reads Composer's later state during delivery.
3. Registry According to Selection create Model;Model and requestresult are the execution facts of the Usage, Trace and error attributions.

## Current foundational and phased relationships

The original M 2 has completed the Provider infrastructure of the M 3:

- Official, Personal, Account, and three-tier Provider Config;
- The process-level Registry,Settings/Selection Facade and ModelFactory;
- The main production installations of Host, Worker, Prompt CLI, TUI;
- The boundaries between the static configuration of the Account Provider and the request period authentication;
- The old Catalog, Preset, Workspace Snapshot and Runtime Provider are out of static reality.

These changes have not been independently incorporated, so the M 2 in the Roadmap is considered to be the completed base cut of the M 3. M 3 does not re-implement them, but completes the interaction and settings links on the same branch and then goes onlineverify with a self-contained system.

## Scope of implementation

### M 3.0: fixed base line and judging structure

The specifications of the [`03-staging-integration.md`](./03-staging-integration.md) are as follows: Currentlocal staging History has been reconstructed, and the user does not merge or rebase remote branches before the decision; M 3 is the first to promote auditable chips as the authority with current M 2 work tree. The final placement of the topology decision is still required, with confirm only retaining the valid Provider modification, and verifying the complete product semantics of Video Input, modelinput types and ox-alpha reasoning; no integration can restore staging to deleted old implementations.

The Big Merge Request maintains a clear submission of multiple responsibilities and organizes the Changes as a review area:

```text
A  Config / Registry The foundation
B  Submission / Selection protocol
C  CLI Admission / Queue / Guide / Session
D  ModelRef Retired with the old running state
E  Provider Settings Service
F  Provider Settings UI
G  Connectivity test / Model / Adapter
H  migrationcleanup, test and documentation
```

The region is used to reduce the cost of evaluation without creating long-term coexistence of two tracks.

### M 3.1: update official behavior Spec and test maps

The first step is to implement the Submission write long-term Spec and remove the old expression of the latest Session model of the Queue string in existing documents. Synccheck is required:

- Conversation Protocol Declaration;
- Conversation Product State Space;
- The Conversation Case Catalog and the Coverage Matrix;
- The side of the Composer, Queue, Guide, Edit, Retry and model switches in the Feature Graph;
- Desktop continuous and Mobile replayable are the delivery boundaries for the same Submission.

Working Memory decides migrontarget, and Spec officially decides product behavior after the lineup is up. The testcase is extracted from Spec, not re-impelled from the current.

### M 3.2: Establishing the Atomic CoreSubmission Protocol

Shared Protocol, Renderer, Services and CLI use the same Submission structure:

```ts
interface CoreSubmission {
  prompt: string;
  modelSelection: ModelSelection;
  attachments?: readonly SubmissionAttachment[];
  mode?: AgentMode;
}
```

The protocol receives prompt, attachments, modes and single atomic submissions of ModelSelection. Normal transmission no longer relies on the call order of `switchModelConfig` and `sendText`, nor does it transmit the model array of messages to the next generation via variable Runtime.

Desktop continuous and Mobile replayable can use different transmission restore mechanisms, but both endings carry the same complete Submission. Remote Workspace continue to transmit `workspaceIdentity` with `remoteSessionId`, Provider reconfigures without changing the owner, lease or replayable restore responsibilities of the remote control.

### M 3.3: Make CLI Admission the executive authority

CLI specifies an admission result when receiving Submission:

```text
Core idle
└─ start-now
   ├─ Registry create Model
   ├─ Session Selection = Submission Selection
   └─ Starting Agent Loop

Core busy
└─ queue
   └─ Queue item Save the full Submission

Guide accepted
├─ current has been released Request Continue using the old one Model
├─ Step Create and switch borders Model
├─ Session Selection = Guide Selection
└─ Follow-up Step Use of new Model
```

Queue uses Selection in the entrance objects when leaving the queue. Other inputs and Config updates that occur during the session cannot be rewritten to the Queue item that has already been accepted.

Guide uses the same semantics as the instantaneous pump. When the entire Submission is not complete, the entire Submission is transferred to Queue, leaving only the model to be switched or the middle state to be inserted only in text.

Edit and Retry are derived from the source Submission, which lacks the successor Selection; if the current model retry array is used in future versions, an explicit Submission must be formed that carries the new Selection.

### M 3.4: Selectionstate of the Renderer

Selection in Composer only expresses the next Submission. Renderer is responsible for Draft and App Recent, and no longer pre-modifies CLI Runtime:

```text
Composer edit ModelSelection B
├─ update Draft
└─ It doesn't affect Active Model A

Submitted by the user
├─ The formation Submission B
├─ App Accepted after update App Recent
└─ CLI Starting to execute Session Selection
```

The initialization and write time for App Recent, Configured Default, Draft, Session Selection and Active Model continue with [`../design/interaction/selection-state.md`](../design/interaction/selection-state.md). The Prompt CLI and TUI do not read and write App Recent.

### M 3.5: Retired ModelRef with a shared variable modelstate

M 3 delete `ModelRef`, `defaultModelRef` on the normal execution chain, and the internal protocol based on the string `providerId/modelId`. The existing field is based on real semanticsmigration:

```text
ModelRef.providerId / modelId -> ModelSelection
ModelRef.variant              -> ModelSelection.options.reasoningLevel
ModelRef.role / Lite          -> delete
ModelRef.source               -> Submission Or Trace metadata
```

Structured `ModelSelection` is the model intent for process in-state and cross-process protocols. CLI human inputs can continue to provide `provider/model` abbreviations, but the resolution only occurs at the border of Entry; the string cannot be saved, spelled or resized internally.

Before deleting, use the reference audit to confirm that all production consumers have migrated. `turnRuntimeModel` belongs to the M 4 boundary of the execution-scoped Provider, which neither extends its use at this stage nor deletes it as the M 3 completion condition.

### M 3.6: Completed Provider Settings Service

Renderer reads and modifies Provider Settings Service through the target environment. The Service is responsible for:

- Returns the Settings View to the settings page;
- Save the full Provider Draft and calculate the scant Personal Overlay;
- Provider/Model new, renaming, deleting and rearranging;
- pending the entry into force of the Config persistence and Registry revision;
- Use Registry create Model and perform connectivity tests;
- The field error is projected to a stable settings page error structure.

Renderer does not read physical configuration, does not execute overlay, does not judge Registry access, nor does it pack Provider request.

The time sequence of save needs to form a clear finish point:

```text
Renderer submit Draft revision N
        |
        v
Settings Service save Personal Config
        |
        v
Registry The following is a list of the Config revision N
        |
        v
Service Back to the drawing board Settings View revision N
        |
        v
Renderer Just display“Saved”
```

### M 3.7: Complete the settings page interaction

Settings pages use a set of automatic savesemantics: text is submitted when the Provider is defocused, enters or switches; selection, switches and pulls are submitted immediately after the operation is completed. Pagedisplay dirty, saving, success and failure state, only Host confirm the corresponding revision after displaysuccess column.

This piece was completed at the same time:

- Create `new-provider[-N]` immediately after adding the Provider, without retaining the second-time save button;
- Provider ID is unified with the user name and renamed through Atomic Service operation;
- Model ID is modified on the independent modeledit page, and the list does not provide an in-line name edit;
- Personal models support drag and drag that allows personal models to be sorted by the Personal-only Provider;
- Personal Overlay is rearranged in Effective order, and the official coverage items are kept in official order.
- Desktop and Mobile Web use the same Service Agreement, layout and feedback following the project UI specification and international requirements.

### M 3.8: Connectivity testing using the formal Model

When the settings page clicktest, submit the unsaved Draft, wait for the Config and Registry update to complete, and then create the official Model by Registry:

```text
flush Draft
    -> wait Registry revision
    -> createModel(ModelSelection)
    -> Model.streamText(minimal request)
    -> consume stream
    -> normalized result
```

This link uses the official Adapter, Request Auth, Reasoning Mapping and error boundaries. M 3 delete independent Connectivity Probe, and the Renderer/Host manual sideways of the Endpoint,Header or request object.

### M 3.9: Delete the old links and complete the full audit

The last slice is replaced by the veriydelete code based on the reference and run time. Delete is a condition of behavior, not a guess by file name:

- The normal delivery is not in `switchModelConfig -> sendText` order;
- Queue is not readcurrent Composer or the latest Session model when consumed;
- The normal execution chain no longer reads `ModelRef`, `defaultModelRef` or Lite role;
- Renderer no longer parses Provider Config, Account state or Registry access;
- Connectivity test does not exist as an independent Probe;
- Provider static facts no longer flow back from Catalog, Preset, Workspace Snapshot or old CLI Config;
- Usage and Trace are modeled after actual models.
- The old compatible code only retains the boundaries of the M 4, M 6, M 7 defined in the Design.

It is impossible to prove that the old code of the consumer who still produces it is deleted directly without creating a new fallback.

## Receiving Matrix

The minimum behavior matrix for M 3 is as follows: Each requires a unit or an integrated test; the E 2 E covers the interprocess, restore and UI timing sequences respectively.

| The scene                                                        | The result must be maintained                                                                                         |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Loop is using A, Composer to switch B                            | Current Request and follow-up Step continue A until new Submission or Guide is received                               |
| Submitted B in the open                                          | Submission, Session Selection, Active Model and Usage using B                                                         |
| B joined the lineup while busy, and then Composer switched to C. | B is still used when in line                                                                                          |
| Guide using B                                                    | Current has sent Request using A, follow up Step using B, Session Selection update for B                              |
| Edit / Retry                                                     | Selection of Submission from the missing heirloom                                                                     |
| Restore or restore the app                                       | Draft, App Recent, Session Selection Restore according to their domain; CLI/TUI does not consume App Recent           |
| API Key or Config update                                         | Active Model is unchanged; next time create Model using the latest Registry                                           |
| settings page test                                               | Save and wait for Registry, then call through the official Model                                                      |
| Provider / Model Drag and drop                                   | Effective Orders and Personal Overlay Orders are in accordance with the settings design, and UI rolls back when fails |
| Provider / Model Renamed                                         | Migration before currentselection; completed history retaining the old identity                                       |
| Desktop / Mobile submit                                          | The two ends transmit the same complete Submission, continuous/replayable boundary unchanged                          |
| Remote Workspace                                                 | Using remote Environment Registry, do not pass on the native Provider configuration or authentication                 |

## The following is a list of the most common types of data that can be used to identify the data.

M 3 does not extend the following questions:

- The execution-scoped Provider, the time-task and the model policy of Subagent, continue to be handled by M 4;
- Provider Config's remote management release, cross-Environment sync with independent login, continue to be processed by M 5 /M 7;
- The identity, rights and dynamic credential internal model of the Account Provider, continued by M 6;
- Adapter's Reasoning dialect reconstructed without mixing with atomic Submission, keeping existing behavior compatible;
- `turnRuntimeModel` is restricted to the specific execution boundaries already defined.

These borders allow the current Merge Request to completely switch the normal product links, while avoiding the re-involvement of the time-lapse taskPlan and remote account reconfiguration at this stage.

## Finished definition

M 3 is only completed when the following conditions are met:

1. The three-tier Config and Process-level Registry are the only source of fact for ordinary Providers.
2. All user inputs are entered into the Core, Queue and Guide using the same structure with full Submission.
3. Composer, App Recent, Session Selection and Active Model states are in line with Design.
4. ModelRef and the shared variable Runtime modelstate are out of the normal execution chain.
5. The settings page completes automatic save, edit, sequencing and connectivity tests via the official Service.
6. The old Provider, Model Switch and Connectivity Probe links have been deleted.
7. Type check, Lint, affected single test, Provider/Conversation special test and necessary E 2 E pass.
8. The Merge Request submission and Changes can be traced by review area, and the working memory and the official Spec have been synchronized to the actual result.

If a design issue is not covered in the implementation process, record in the M 3 implementation log and make recommendations to continue the decision according to the established principles; change the targetemantics, public protocol or phase boundary issues to Human in the Loop and then modify the Design.
