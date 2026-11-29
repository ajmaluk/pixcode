# Todo 59: Modeldefaultselection corrected with remote Provisioning failuresemantics

> State: Fulfilled
>
> The date of the event is 2026-09-01
>
> The first is the "Todo 55", "Todo 56", "Todo 57" and "Todo 2" which are all completed. This Todo does not re-use the Provider Template, Environment-level sync or E E infrastructure, and only corrects the two areas of the verified drift in the review.

## 0. Background and target

Todo 57, which was used to fix the delayed release of the Account Registry and the failure of the old Start Plan selection, added the first model of the current account provider to the Renderer draft initialization to the special return of the preferred selection menu. The rule bypasses Configured Default, allowing the Renderer to begin to understand the Account Family/Plan and lose the reasoning options that Configured Default carries. 2

Todo 56's first Remote Environment Provisioning was a syncbarrier prior to the Remote Workspace release, but the current receives only warning recording and continuereleaseconnection after `failed`, `rollback_failed` or `unsupported`. This will allow the remote to run with the old configuration or empty configurationcontinue when the key model configuration has no syncsuccess.

The whole thing is about two rules:

1. The new draft's defaultselection unification is provided by the `preferredSelection` of the target host; Account Connection only affects the fact that the Registry is available, and does not form a second set of default model priorities in the Renderer.
2. The first time Provisioning failed, the remote Workspace was not released; subsequent syncfailure after the connection was completed, the Workspace was not removed, only recorded the structured warning, and the next official trigger was retrying.

## 1. Model selection priority

### 1.1 Is the only priority

```text
The task is clearly inherited ModelSelection
        |
        | It doesn't exist.
        v
current workspaceKey The following is still valid Recent Selection
        |
        | Not available or expired
        v
target Host The return preferredSelection
        |
        +-- Effective Configured Default
        |
        `-- Registry The first one is visible. Provider The first model of
```

Renderer no longer reads or routes current Account Provider, and no longer takes over Configured Default with `provider.models[0]`.

### 1.2 Boundaries of responsibilities

- The explicit selection of Task/Draft is prioritized because it expresses user intent in the context of current interactions;
- Recent is only used when it is still valid in the Selection View of current target host;
- The validity of Configured Default,Registry fallback and model options is determined by the target host atom as `preferredSelection`;
- Account Config only restricts the entitlement, membership and accessmaterials of the Account Provider and indirectly affects which selections remain valid through the Registry.
- Renderer does not recognize Start Plan, Individual, Team, or infer the default model from Family Connection Selection;
- This Todo is in conjunction with the Option Default Withdrawal Agreement for Todo 58: the target host in Standard Model Selection parsing boundaries replaces the ordinary default reasoning with the `values.at(-1)` of the orderly Enum; the renderer consumes only the already complete `preferredSelection`; the ModelFactory only validates and freezes the specific Option, no longer adding values from the Model Config `default`;
- Draft, Recent, Session Selection and Configured Default must be accompanied by specific reasoning. The old rare selection can only be unified within the selectionpersistenceread boundary of the host if it is compatible, and fallback cannot be distributed back to the Renderer, Service, Model or Adapter.

### 1.3 Maintains Registry revision Heavy water

Account Registry Delayed release is a real-time problem, but does not require Account-first back-up.

```text
Early life Selection View release
        |
        v
The empty space Draft Preheated
        |
Account Overlay CompletedSelection View revision update
        |
        +-- Draft The user's model intention is already clear --> Keeping the same
        |
        `-- Draft No user explicitly intends to model --> Using the latest View Restarted
```

The current version of the Open Draft is being rebuilt; after deleting the Account-first branch, it will finally read the latest Host `preferredSelection`.

### 1.4 Cleanup Scope

- delete `resolveDraftInitialModelSelection()`'s `currentAccountProviderId` parameters and the first model branch of the Account Provider;
- delete `useDraftConfigControl()` to read the logic of the Provider ID for the branch `providerFamilyDomain`, `providerFamilyConnectionSelections` and derive it from the Provider ID;
- delete only for the import, memo, test construct and annotation of the branch;
- update Todo 57, Selection Design and E 2 E clarification, specifying its recent → Account topics → Host preferred → Implementation record has been replaced by a subsequent ruling of this Todo;
- The product capability itself, Todo only prohibits it from entering the general Draft defaultselection.

## 2. Remote Provisioning failuresemantics

### 2.1 First connection is strictly barrier

Remote transport ready is not the same as Remote Workspace ready. The first provisioning must be successful before releasing Workspace.

```text
Remote transport ready
        |
        v
Environment 0 -> 1 Registered
        |
        v
For the first time Provider Provisioning
        |
        +-- applied / already-applied
        |          |
        |          v
        |    release Remote Workspace ready
        |
        +-- failed / rollback_failed
        |          |
        |          v
        |    connection failure, showing real syncerror
        |
        `-- unsupported
                   |
                   v
             connection failure, prompt remoteversion does not support model configurationsync
```

The following requirements are met:

- `ProviderProvisioningExecutionResult` can no longer be used for all state unconditional `pending.resolve()`;
- successstate resolve first connection barrier; failurestate rejects/end requests along the existing Remote Workspace connection failure path;
- connection error retains Environment,trigger and status; the free text error in the target may have come from any remote implementation, and cannot be proven to be de-sensitive, so it is not transcribed to the Main log or Renderer error;
- `unsupported` is a clear version/capability incompatible, not as a silent compatible mode;
- No deadline is added; if the sync does not return the result, the connection remains pending in order to directly expose the protocol or external IO card dead;
- The state is not covered by timeout, sleep or automatically leaving the state.

### 2.2 Syncfailure after connection does not disconnect Workspace

Provider save, Configured Default changes, accountstate changes and allowlist credential changes will sync the Environment trigger that is already online. At this point, syncfailure only proves that the remote model configuration is not aligned, and does not prove that the SSH-,WSL-,Docker or Server fileconnection has failed.

```text
Remote Workspace Connected
        |
localmodel/accountconfigurationsuccesspersistence
        |
        v
Environment Follow-up Provisioning
        |
        +-- success
        |     `─ Keep it up Workspace connection
        |
        `-- failure / unsupported
              ├─ Keep it up Workspace connection
              ├─ record Environment Level structuring warning
              └─ Wait for the next official trigger Retirement again
```

The border:

- The sync failure does not activate close-existing workspace, terminal or file operations;
- This automatic provisioning suite is a temporary transition capability before remote configuration independent management is on-line; the subsequent failure only enters the log, not new Environment errorstate, protocol, banner, settings page entry point or second configuration authority;
- warning contains Environment,trigger,status and time consuming, which is easier to avoid from producing logconfirmremote; no transcription of Target free text, nor new UI state;
- current wheel failure and unlimited automatic retry when no new generation is available; the next official trigger is to read the latest full snapshot again;
- The user reconnects after disconnection, re-entering the strict syncbarrier for the first time.

## 3. Relationship with the existing design

- Todo 56's Environment to load, single-flight, follow refresh, full snapshot coverage and Main only border scheduling are all retained;
- Todo 56 Part 5 Save the connection plug when it fails or does not support the connection plug when it is not blocked by the Todo;
- The actual proof of operation of the E 2 E of the Todo 57 is preserved, but the conclusion of the Account-first regression implementation is replaced by the present Todo;
- Provisioning Source directly read Credential Store physical filecontinue as accepted v 0 temporary merger, this round does not abstract Credential export interface;
- The Coordinator's empty Environment lane does not affect the correctness, and the wheel is not processed;
- Do not change the desktop `continuous`, mobile `replayable`, owner/lease, commandinbox or taskrestoresemantics.

## 4. Test is ahead

### 4.1 Model Selection is a single test

- Recent is prioritized over Host preferred;
- Recent failed to return directly to Host preferred, unreadcurrent Account Provider;
- The reasoning options for Configured Default in Host preferred remain fully;
- Continue to use the Registry fallback of Host without Configured Default;
- The change in Account Selection itself does not change the general Renderer fallback.
- When the Selection View revision update, the blank Draft with no explicit intent is over-hydrated; the Draft with an explicit selection is unaffected.

### 4.2 Conversation E2E

- I 27 /MP-R 03 ↓ I 28 /MP-R 04: After the old account model fails, go back to the current valid Configured Default;
- Keep the Account Registry of the delay release scenario, proving that the draft is used with the latest Host preferred after revision update;
- Assert Provider,Model and reasoning options are consistent, and cannot only check toolbar text;
- Selected-key/mode compatible logic that has been deleted cannot be restored.

### 4.3 Provisioning units and integrated test

- The first `applied`, `already-applied` after release Workspace ready;
- For the first time, `failed`, `rollback_failed`, and `unsupported` both failed to release Workspace ready and returned an error through a formal connection failure result.
- The first time the sync pending connection remains pending, without the use of a timed line;
- Failure after connection does not cancel Environment registration, does not close Workspace;
- Failurewrite an Environment-level structured warning after connection, without UI or persistent state;
- The next official trigger will be retried, and after successful, according to the existing success log record;
- The new generation in sync is still subject to single-flight + trailing refresh;
- Log and error loads do not include API Key, OAuth Token or full Credential value.

## 5. Documentation and diagrams

- update `docs/working-memory/provider-refactor/design/interaction/selection-state.md`, delete Account-first defaultselection, and align with the full Selection semantics of Todo 58;
- update `docs/remote/provider-provisioning.md`, specifying the first strict barrier and degradation state after connection;
- Adding a reference to the implementation record of Todo 56 / 57 by replacing the reference to the implementation of the implementation by the subsequent reference to Todo 59 without rewriting the implementation history;
- update Provider Refactor E 2 E analyze/cover the I 27 /I 28 expected in the matrix;
- Feature Graph already includes the Provider Template and Remote Provisioning node; this round does not have a newfailurestate UI, so no new surface or state owner is added.

## 6. Implemented in order

1. Pre-write the failuretest for Model Selection and Provisioning failuresemantics;
2. delete Renderer Account-first Returns and related residues;
3. Modify the I 27 / I 28 fixture/assert and direct to real-time;
4. Provisioning is the first non-successful way to access the Remote Workspace connection failure path;
5. The failure warning of the Connection Environment with the next real trigger retrysemantics;
6. Update Design, ToDo replaces the relationship, Feature Graph/cover matrix;
7. Run a directed monometry, the associated Desktop E 2 E, `pnpm typecheck`, `pnpm lint` and `git diff --check`;
8. The entire review state ownership, errorlifecycle, cross-window Environment to the boundaries of Secret;
9. submit Conventional Commit.

## 7: Closed the door

- There is no Account Provider defaultselection feature in Renderer;
- Configured Default is the only product default that has been restored to the fact that Recent failed;
- The Registry revision update will not cover Draft that the user has already specified selection;
- Remote Workspace will not be released when Provisioning fails for the first time;
- Syncfailure after connection does not disconnect Workspace and leaves a structured warning without Secret;
- The next real trigger is to try again, not new Environment/Workspace-level error state or UI;
- The secondary authority of the newdefaultmodel, Registry Snapshot, Provider Config or Credential;
- The targeted test and the warehouse forced access were passed, and the relevant E 2 E has real proof of operation.

## 8. Not a target

- Provider Family's product structure adjustment;
- Remote Provisioning v 1 is a dual-directional editing or remote management UI.
- The credential store/keychain rebuilds;
- Adding a silent compatible mode to the old remote;
- Coordinator empty lane recovery;
- Syncfailure is covered by timeout, retry storm or disconnection of the entire connected Workspace.

## 9. 2026-09-01 Implementation of the record

The round is over:

- delete the Renderer's Account-first defaultselection and Family/Plan derivation; fail Recent unification back to the `preferredSelection` of the target Host;
- Keep the blank Draft that drives the Selection View revision over-hyperfiled and the user's explicit selection will not be covered.
- `failed`, `rollback_failed` and `unsupported`, the first remote environment provisioning, are now rejectconnection and do not release Renderer service ports;
- Following syncfailure with the already connected environment, keep Workspace online, record only the environment, trigger, status, and the time-consuming structured warning, waiting for the next real trigger retry;
- The following failure is not new Banner, protocolstate or persistenceerror object. Target free text does not enter the Main log, avoiding the introduction of credential leaks in temporary transition links.

The evidence is verified:

- Model Selection,Provisioning Coordinator and Remote Session routing tests are passed;
- The full unit, root typecheck, lint, desktop E 2 E typecheck and the modified file mechanical check are all passed with the same round of verification as the Todo 58;
- The current running of the current Linux displayenvironment blocks the actual running of the case and will not be written as a pass. 2
