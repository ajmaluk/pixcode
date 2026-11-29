# Todo 63: Model Selection Failed and Budget Cuts with Request

> State: Finished
>
> The date of the event is 2026-09-02
>
> Pre-set: The `default` of the Model Option Spec has been deleted; the `maxOutputTokens` of the Model Option Spec has been required for each Effective Model to have a complete, orderly Reasoning Spec. This Todo unified the Selection process failed, the old time-stamped taskkrestore, and the 58 withdrew from Selection. 60

## 1. Target

The following is a list of the most commonly used parameters for the model:

```text
Model Config / Option Specs
├─ reasoningLevel.valuesLegal level, ranked low to high
└─ maxOutputTokens.maxHard limits allowed

ModelSelection
├─ providerId
├─ modelId
└─ reasoningLevel

Model Request
└─ maxOutputTokens: Agent Framework for the explicit decision on this call
```

`spec.max` is a legitimate and common request budget. The problem is not with the use of the maximum value, but with the default value of the ModelFactory or Adapter when the caller does not make a decision.

## 2. Model Selection Contract

Target structure:

```ts
interface ModelSelection {
  providerId: string;
  modelId: string;
  options: {
    reasoningLevel: string;
  };
}
```

- delete `ModelSelection.options.maxOutputTokens`, and compare the time line with the corresponding residues in the cleanup protocol, persistence, recent, session, subagent, automation, off-peak, and hydration.
- Selection for new write must carry a specific `reasoningLevel`.
- When the old Selection lacked reasoning, only existing Host initialization boundary complements `values.at(-1)` were allowed in the new defaultselection array; business layer, renderer, modelfactory and adapter no longer add up to their respective values.
- Clearly but ineffectively reasoned cannot be replaced automatically.

## 3. Budget for single request

`maxOutputTokens` continue is a Model Request Option and must be fully legal before entering the Executor:

```text
Specific execution chains
    |
    | This is a clear decision. maxOutputTokens
    v
Active Model / Adapter
    |
    | Only validation 0 < value <= spec.max
    v
model API
```

- Normal Turn, Off-Peak and ordinary Subagent can be explicitly selected by the Agent Framework `spec.max`.
- Title, Goal, Memory, Git Commit, Connectivity, WebSearch/WebFetch and other support chains continue to use their specific budgets.
- Compact and Repo Wiki maintain their own taskemantics, but must be explicitly transmitted by the caller.
- delete `selection value?? spec.max` from ModelFactory; Active Model no longer uses the output budget in Selection as a long-term binding state.
- The adapter is strictly non-reporting, non-clamp, non-repeating.

## 4. Unified Selection Failed definition

The following situations are uniquely considered to be `ModelSelection` failure:

```text
ModelSelection invalid
├─ Structure is not solvable
├─ Provider Not present or not current Selection View
├─ Model Not present or not current Selection View
└─ reasoningLevel The current model is not values
```

Reasoning failure is just one reason for Unified Selection failure, not establishing a second set of correction processes. The validationresult must retain the structured reason for the UI to give accurate cues; it cannot be returned only after `false` is silently returned.

## 5. Unsubmitted draft

Unsubmitdraft does not produce automatic execution side effects, and when it fails, replicate the existing defaultselection priority:

```text
current/Recent Selection
        |
        +-- Effective --> Keeping
        |
        `-- Failed --> Throw away the whole thing. Selection
                     Use of Host preferredSelection
                     Display a notification
```

- No new draft of any historyselection normally uses the existing default priority, without notification.
- When there was a selection but it failed due to changes in the Registry revision, the displayexisting Toast/notification style:
  - The first is the fallback: `The original model selection has been deleted and switched to the current default model, please confirm and continue`
  - The first is the "Fallback" of the `The original model selection is invalid, please re-select the model`.
- The default is only notified once; no Modal blocking is used, no timeout is used to solve the state problem.

## 6. The data from the task and history have been created

The task that has been created and can be executed automatically cannot be silently modeled:

```text
Persisted Task Selection
        |
        +-- Current is effective --------> Fulfilled
        |
        +-- Reliable Migration ------> Write it all down Selection After execution
        |
        `-- Can't reliably restore ----> Keep the task
                               Model selection needs to be fixed
                               The ban on scheduling/Implementation
                               Waiting for the user to edit
```

### 6.1 Old time of the day

The old record was `model` / `thought_level`, with no Provider identity. The old implementation was based on current account connection selection PixCode or account provider when it was executed, so reliable migration should be done after the current Off-Peak Selection View is ready, rather than guessing Provider in SQLite Row Mapper:

```text
legacy model / thought_level
          +
current Off-Peak Selection View
          |
          v
The only current-effective whole Selection
          |
          +-- success --> Atomic writing back model_selection
          `-- failure --> Keeping repair-required
```

- Repository must be progressively tolerant of missing or illegal `model_selection`, and an old record cannot allow `list()`, sync or other task scheduling to cause overall failure.
- The task to be repaired is still in the list; the final history record can be viewed normally.
- Unrepaired non-terminal tasks cannot be claim, continuous or dispatched.
- Do not delete old records, do not use the model name to guess the account provider, do not delete the current default model silentlywrite has been created.

## 7. Registry update with Active Model

```text
Registry revision update
├─ New draft: validation and by 5 Section processing
├─ Createtask:validation and then click on the 6 Section processing
├─ Subsequent new request: from new Registry create Model
└─ The implementation has begun Active ModelKeeping Frozen
```

Desktop continuous shares Selection validationresult only with Mobile replayable; this Todo does not change the message flow, queue, owner/lease or restoreprotocol.

## 8. Test is ahead

1. Shared/Protocol: Selection does not accept `maxOutputTokens`; structured reasoning is still round-trip.
2. Provider:validation returns the structured failure of provider/model/reasoning; default initialization takes the highest grade when there is no reasoning, and the obviously illegal value is not corrected.
3. Agent Runtime: ModelFactory nonbinding output budget; ordinary Turn explicitly transmits `spec.max`; all other execution chains have a clear budget before the Executor.
4. UI unit:Recent/currentdraft fails to return to Host preferred and expose the default result; new drafts normally fail without error reporting.
5. UI E 2 E:Registry revision After currentdraftselection fails, the toolbar switches to a valid default value and displays a notification; when no model is available, it is required to re-select.
6. Off-Peak Repo/Service: Old line does not drag list; can only be rewritten when restored; can't be restored when visible but not scheduled; other taskcontinuesync with claim.
7. Regression: Session, Subagent, Automation, Repo Wiki, Title, Goal, Memory, Compact, Connectivity Selection and Request Options are not mixed.

## 9: Closed the door

- `ModelSelection` does not exist in the Schema, protocol and persistence of `maxOutputTokens`.
- ModelFactory no longer drives requeststoutput budgets from Selection or Spec.
- Each model request in the Agent framework is explicitly determined by the real caller `maxOutputTokens`.
- Provider/Model/Reasoning failed to enter the same structured Selection validation process.
- After the default of the normal draft, return to the existing default priority and notify; the default of the created task will not be silently executed after the model is changed.
- The old record will not hide the entire list or block other tasks.
- The `pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, and the associated Desktop E 2 E are passed; the graphics E `git diff --check` E that cannot be run must be clearly recorded. 2

## 10. Implementing the result

- `ModelSelection` has been closed as Provider, Model and Reasoning; protocol, Session, Timeline, Recent, Automation, Subagent, Off-Peak and Repo Wiki. `maxOutputTokens`
- ModelFactory is no longer binding or lacking in output budgets; the normal Turn/Off-Peak/Subagent explicit selection model `spec.max`, Compact, Title, Goal, Memory, Git Commit, Connectivity, WebSearch/WebFetch and Repo Wiki maintain their explicit budgets.
- The Provider Registry returns structured failures for missing Reasoning and illegal Reasoning; the new selection unification takes the last order level through `completeNewModelSelection()`, which is clearly uncorrected.
- Draft removes the default Selection atoms after the Registry revision changes, returns to the Host preferred, and re-displays the notification in workspace/revision; Active Model that has already started to be executed remains unchanged.
- The service can read missing, old Schema or damaged `model_selection` in the time-out task repository; the service can only write back when the current Account Family's Off-Peak Resolver retains the original model/reason. The task that cannot be restored is kept in the list, marked for repair and revoke of the scheduling qualification, and must be re-selected with Reasoning.
- Delayed migration and failed rewriting are both read in SQLite write lock, avoiding overlapping user repair for another process that has just been completed.

### 10.1 Verifyrecord

- Provider/Services/UI orientation test: 5 file, 50 article is passed.
- CLI Bootstrap/Contracts/Core Direction Test: 9 file, 109 article is passed.
- CLI Core Total: 2,201 is approved.
- The `pnpm typecheck` and CLI roots are all workspace typecheck.
- `pnpm lint` is a warning that is already out of this wheel by the 35 article.
- `pnpm test:unit`: 13,087 is passed, 25 is skipped; there are already baseline failures that are not related to this round: Desktop E 2 E Provider seed numbers old assert, and pre-push mise old assert. 2
- The entire round of modifications to the `oxfmt --check` file was passed by `git diff --check`.
- The graphical Desktop E 2 E is not running in a current non-display environment; the core interaction is covered by React Hook/state single-testing and still needs to run in the available macOS WDIO environment.
