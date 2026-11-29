# Submission Receiving and Delivering

CoreSubmission fixes the full intent of a single input:

```ts
interface CoreSubmission {
  prompt: string;
  modelSelection: ModelSelection;
  attachments?: readonly SubmissionAttachment[];
  mode?: AgentMode;
}
```

Special executions can carry additional execution context, but do not change prompt, attachments, mode and the only principle that ModelSelection must accept atoms. The Request Auth, Ticket, attribution information and Subagent override of the task are executed by design definitions; they do not form a second set of Selection, Submission or complete ProviderConfig or ModelConfig.

## Start now

Submission directly launches the new Agent Loop when the Core is empty:

```text
Submission B accepted
        |
        +-- Session Selection = B
        +-- Registry create Model B
        `-- Starting Agent Loop B
```

If Model cannot create, Submission will not only update Session Selection. Create and run successfully and then submit the corresponding state changes.

### Special start-now: Cooking time task

The current submission also carries the standard ModelSelection, but the execution context marks it as only working in the current Loop:

```text
Idle Submission accepted while Core is idle
        |
        +-- App RecentIt's not changing.
        +-- Session SelectionIt's not changing.
        +-- Registry Create a game Model
        +-- Request Auth Injected during the request period
        `-- When the pump starts Agent Loop
```

This is not a temporary Provider, nor is it a second set of ModelFactory. Submission is directly rejected when the Core is busy, and does not enter the normal Queue; it does not need to restore the session selection after it is finished, as the state has never been changed before execution.

## Queue

### The first is the "Too Good" version of the game. 151

The `TurnInputIntentMetadata -> QueueItem -> TurnInputIntentMetadata` of the CLI must retain the model selection, permission, attachment/sharing context and source links. QueueItem is a protocol projection that is enhanced to execute a pathread, and field omissions cannot be considered purely demonstration problems. Original edit only corrects text; rearranges content; automatic/manual upgrades retain the original source CommandId. The same field can be kept when the compatible old event is running, and the current Composer or variable Session cannot be added to the new selection. The new Plan state passes along the same path, false and missing. No host queue or new scheduling/reset semantics are introduced.

When the Core is busy, queue item save full Submission:

```text
Queued Submission
├─ prompt
├─ attachments
├─ mode
└─ ModelSelection
```

When you enter Queue, the App can update App Recent; Session Selection and Active Model to maintain the current execution value. Queue item Really queue out and start the new Loop, update Session Selection and create Model.

The queue rearrangement does not change any Submission content. In the future, if a model of queue items is allowed to be edited, the operation will need to directly modify the ModelSelection of that Queue item and form a traceable manifest event.

## Guide and the candy instantly pop

Guide is instantly plugged into the Core semantics of the current Agent Loop:

```text
Active Loop
├─ Session Selection A
└─ Active Model A
          +
Guide Submission B
          |
          | create Model B and completed admission
          v
Active Loop
├─ Context Join us Guide input
├─ Session Selection A -> B
└─ Active Model A -> B
```

Context Injecting, Session Selection update and Active Model switching are a received result. create Model,Context, do not submit any of it when input or admission failure; complete Submission is converted to the normal Queue.

The model requestcontinue has been completed by Model A, and the Usage is attributed to A. The switch occurs at the border of the Model Step, followed by Step and followed by Compact using Model B.

The instantaneous string can be from the current Composer or from an existing Queue item. Both cases use the target Submission's already saved Selection and the current selection of the Composer without readclick.

## App Recent and Session Selection

```text
App Acceptance Submission
├─ start-now -> update App Recent
├─ queue     -> update App Recent
└─ Guide     -> update App Recent

Core Starting to implement Submission
├─ start new Loop -> update Session Selection
└─ accept Guide   -> update Session Selection
```

The two time points address different issues: App Recent service is the next newly created App Session; Session Selection service is the continuation of current Session. Submission in queue but not yet executed does not change Session Selection in advance.

## Edit and Retry

Edit and Retry are already available as sources for Submission:

```text
Source Submission
├─ prompt X
└─ ModelSelection A
        |
        ├─ Edit  -> prompt Y + ModelSelection A
        └─ Retry -> prompt X + ModelSelection A
```

Selection is missing, so that the operation is not affected by the current Composer state. If the product adds a current selection retry string, the command should explicitly provide a new ModelSelection and generate a new complete Submission.

## Receiving Restrictions

- Selection of Submission is fixed at the time of Entry submit.
- Start-now, Queue and Guide share the same Submission type.
- App Recent does not mean that Submission has already started to run.
- The session selection update must be consistent with the execution of the receipt.
- Active Model switches do not modify the old Model, nor re-attribute the request.
- When delivering a failure, keep the entire Submission, not just the middle result of the update state.
- When you open the special start-now, do not write App Recent or Session Selection, nor enter the normal Queue.
