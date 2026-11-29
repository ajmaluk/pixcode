# How to enter a modelselection

The model selection in the input box expresses the user's intention to submit the next item. After messages are submitted, the selection is fixed with Submission; when Submission starts to run, the Session record continues to use Selection, Agent Loop create and hold the Model that actually initiates the request.

```text
Composer Selection
        |
        | submit
        v
Submission ModelSelection
        |
        | start Agent Loop
        v
Session Selection
        |
        | ModelFactory (Registry lookup/validate)
        v
Active Model
```

This link separates the current and what the current is using. The modelselection machine always serves the next submit, and the model in operation is expressed by the independent execution state.

## The normal path of a message

Suppose the last time Session used model A, the user entered the selection model B in the input box, and sent a message:

```text
Session Selection = A
Active Model = A

The user is Composer selection B
        |
        v
submit prompt + ModelSelection B
        |
        v
Core Received in full Submission
        |
        v
Starting a new one Agent Loop
├─ Session Selection: A -> B
├─ Registry According to B create Model B
└─ Active Model = B
        |
        v
The book Loop Model request used Model B
```

Provider Config or Registry changes during the running of the Loop without modifying the Model that has already been created. The next time you create the Model, readcurrent Registry is restored, so the new configuration is effective from the next execution.

## Three core states

| state              | The meaning of the expression                | Owners                | lifecycle                                                |
| ------------------ | -------------------------------------------- | --------------------- | -------------------------------------------------------- |
| Composer Selection | Next time submit which model you want to use | The composer of Entry | Edit before submit                                       |
| Session Selection  | Session follow-up: which model continues     | Session Store         | submit starts execution or update when Guide is received |
| Active Model       | Current Loop is a real call model            | Agent Loop            | Loop-in-Hold; Guide can be switched on step boundary     |

Draft is the persistence carrier of the Composer state. Workspace App Recent and Host `preferredSelection` are responsible for providing initial Selection for Composer only, not participating in the current model request; `preferredSelection` already contains the Atomic Analysis of Host for Configured Default and Fallback Policy.

```text
Draft / workspace Recent / Host preferred
                 |
                 | initialize
                 v
        Composer Selection
                 |
                 | submit
                 v
       Submission Selection
                 |
                 | accepted for execution
                 v
         Session Selection
                 |
                 | create
                 v
            Active Model
```

The persistence range of each state and the initial rule for App, TUI, Prompt CLI see [`selection-state.md`](./selection-state.md).

## How to determine the update time

The same Submission can be launched instantly, entered into Queue, or entered current Loop as a Guide. Selection is always a Submission; different receiving methods only change it when it becomes a Session and an Execution state.

```text
CoreSubmission B
├─ start now
│  └─ Starting Loop B,Session Selection with Active Model The update is B
│
├─ queue
│  └─ Full save BI'm really up to date on the start line. Session and Model
│
└─ Guide / Immediately
   └─ current Loop After receivingSession The update is BFollow-up Model Step Use of Model B
```

The above table describes the Submission of ordinary users. The time-to-use task is special `start-now`: Submission still carries a standard `ModelSelection`, but context execution makes it clear that it only works in this Loop. Core uses the same Registry and ModelFactory to create a Model, does not write App Recent, does not change Session Selection, nor enters the normal Queue; Core directly rejects when busy.

In the example of App, the state changes are as follows:

| event                                                       | App Recent | Session Selection | Active Model                                                                      |
| ----------------------------------------------------------- | ---------- | ----------------- | --------------------------------------------------------------------------------- |
| Loop A is running, and the user is in Composer selection B. | A          | A                 | A                                                                                 |
| Submission B is received and entered in Queue               | B          | A                 | A                                                                                 |
| Starting to execute B in queue                              | B          | B                 | B                                                                                 |
| Guide C is received by the current Loop                     | C          | C                 | The current request is to keep the original Model, and the next step is to use C. |

App Recent is updated when App confirm Submission is received as start-now, queue or Guide. Session Selection is actually activated when the Loop is launched in Submission, or updated when the current Loop receives it as a Guide. The Prompt CLI and TUI do not read and write App Recent.

See the full timeline of Queue, Guide and derivative submissions in [`submission-delivery.md`](./submission-delivery.md).

## Initial selection of composer

When creating or restoring Composer, Enter takes the initial value from the state it is authorized to use:

| The scene                      | Initial order                                                                      |
| ------------------------------ | ---------------------------------------------------------------------------------- |
| App New Session                | Draft → current workspace still available in Host View App Recent → Host preferred |
| TUI New Session                | Draft → domain preferred                                                           |
| App / TUI restore Session      | Draft → Session Selection                                                          |
| Prompt CLI for the new session | The domain preferred                                                               |
| Prompt CLI restore Session     | The following is a list of the parameters of the model:                            |

Initiation only occurs when creating or restoring Composer. Composer is set to the current state of memory while the Composer is alive; the Provider Registry update may mark currentselection as unavailable, but will not silently replace selection that the user has not yet submitted.

## Queue and Guide

Queue item save the full Submission, including the ModelSelection that was already established at the time. Rearranging Queue does not change Selection; click-click-immediately also uses the Queue item's own Selection, not reading the value in the Composer at this moment.

Guide uses the same Core semantics as the instantaneous silicon in the product. After the Guide is received, the Context is inserted, session selection update and Active Model switch form an atomic change. The requestcontinue is completed by the old Model; the new Model is used from the next Model Step. When creating a new Model or injecting a failure, the entire Submission is kept as a normal Queue item.

## Edit, Retry and the current display

Edit and Retry are derived from existing Submission, and lack ModelSelection for the successor Submission. They will not readcurrent Composer Selection; in future, if the product support kit uses the current model retry kit, it will be necessary to explicitly carry the new Selection in the new Submission.

The selection system continues to display the next submission Selection. Current execution model, pending taskmodel and Guide switching results belong to the operating mode, which can be displayed in execution details or in a dedicated banner without rewriting the model selection to simulate the operating state.

## Stable restraint

- prompt, attachments, mode and ModelSelection are received as a Submission.
- Queue and Guide use Selection that is already fixed in Submission.
- Session is only persistence ModelSelection, not persistence Model.
- Usage, Trace and error attribution read actually initiated the request by the Model.
- Composer Selection, Session Selection and Active Model each have separate writeevents, which do not serve as projections.
- The default ModelSelection is still only available in the default ModelSelection; Request Auth, Ticket, attribution information and Subagent override are in the execution context, see [`../execution/execution.md`](../execution/execution.md). They do not form a second set of Execution Model, Selection or temporary Provider static configuration.

## Sub-documentation

- [`selection-state.md`](./selection-state.md) explains the ownership of the Selection state, the memory and persistence carriers, and the initialization rules for different entries.
- [`submission-delivery.md`](./submission-delivery.md) specifies the time of receipt and stateupdate of CoreSubmission, start-now, Queue, Guide, Edit and Retry.
