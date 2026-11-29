# Model Execution and Succession

> ** Implemented:** [The lifecycle plan for the backdrop of the pandemic](../../../../off-peak-task/background-lifecycle-plan.md) Adjusted the session run selection, back-end inheritance and takeover, and explicitly accelerate the return of the card-specific snapshot; the following describes the current execution rule.

This article provides how to obtain, maintain or switch models for all types of execution once Submission has entered the Core. Selection state see [`../interaction/interaction.md`](../interaction/interaction.md), Model create and authentication see [`../registry/model-creation.md`](../registry/model-creation.md).

## General Principles

1. The model selection is determined by the execution process and then created from the Registry/ModelFactory.
2. Each Agent Loop has its own Active Model.
3. Active Model create remains unchanged until the end of the Loop or the Guide switches on the specified Step boundary.
4. Automatic Compact uses the current Loop Active Model.
5. Subagent created its own Model based on the Final Selection.
6. The new owner of Background/Goal Loop uses Session Selection when it launches.
7. Special execution only includes Request Auth, Ticket, attribution or override, and does not carry Provider/Model static Config.

## Classification of the species

| Implementation                 | Selection Source                                | Model lifecycle                                   | Session Selection                              |
| ------------------------------ | ----------------------------------------------- | ------------------------------------------------- | ---------------------------------------------- |
| Normal start-now               | current Submission                              | The new Agent Loop                                | Updated when received                          |
| Normal queue drain             | Submission of queue item save                   | The new Agent Loop                                | Updated when received, out-of-line not covered |
| The first is the "Goldilocks". | Guide Submission                                | Current Loop Following Step                       | Guide updates when they are received           |
| Automatic Compact              | current Loop Active Model                       | current Loop                                      | Not updated                                    |
| Handheld Compact               | Compact Submission                              | The new Loop                                      | Common rule                                    |
| Subagent                       | override > Profile > Parent Selection           | Child lifecycle                                   | Not updating the parent Session                |
| Background                     | Selection determined at the start of each round | Current model wheel                               | Not reversed by update                         |
| Goal continuation              | Session Selection at the time of the next round | Every new round of the Lord's Loop                | No extra savings                               |
| Off-Peak automatic turn        | Model Selection by idle Submission              | Model Wheel within the entire Residency Execution | Temporary updates, not persistence             |

## Regular Agent Loop

```text
Core Submission
      |
      v
Registry / ModelFactory
      |
      v
Agent Loop Active Model
├─ Model Step 1
├─ Tool Batch
├─ Model Step 2
└─ Automatic Compact
```

Composer switching, normal Session configuration changes or Registry refresh does not change current Active Model. The next time you create Model, you read the new configuration.

## The first is the "Goldilocks".

Guide is a specific switching event in the current Loop:

```text
Active Loop: Model A
        +
Guide Submission: Selection B
        |
        v
Registry create Model B and completed admission
        |
        v
Context Join us Guide input
Session Selection A -> B
Active Model A -> BNext one. Model Step)
```

The requestcontinue is issued using A, the follow-up Step and the follow-up Automatic Compact using B. Context Injecting, Session Selection update and Active Model switching are the same atomic result; when each step fails, the entire Guide is transferred to the normal Queue, not only submitting a portion of it.

## Compact

### Automatic Compact

Automatic Compact is the behavior within the current Loop:

```text
Current Active Model
├─ same Provider/Model Config
├─ same Model properties and limits
├─ same bound options
└─ same request-time access context
        |
        v
Automatic Compact request
```

It does not read Composer or Session Selection, nor does it create another set of Provider/Capability DTOs. After the Guide switch, Automatic Compact followed with the new Active Model.

### Handheld Compact

The manual Compact is a new Submission/Loop, based on its own Selection create Model. It does not inherit the context of the temporary execution of the completed Loop.

## Subagent

The following is the list of the top 10 most popular websites in the world.

```text
Core Server Submission override
        >
Subagent Profile Selection
        >
Parent Loop Active Selection
```

After selection is determined, the child creates his own Model from the Registry:

```text
Final Child Selection
        |
        v
Registry / ModelFactory
        |
        v
Child-owned Active Model
```

Fresh/Fork defines Context initialization, Foreground/Background defines scheduling, and does not change model inheritance rules. Core Server override is a general execution option that requires all Childs derived from this Submission to use a specified Selection; it is not a field of exclusive default, nor does it enter the provider-visible input of the Agent tool.

Normal Profile Expressive model and reasoning continue are analyzed by Subagent settingssemantics. Profile inherits Parent Active Selection when there is no model; Child does not share the same variable Model object as Parent.

## Goal

Goal: Every automatic run is a new master Agent Loop:

```text
Goal Loop 1 Use of Selection A
        |
Users are common Submission Use of Selection B
        |
Session Selection = B
        |
Goal Loop 2 Starting
        `-- Use of Selection B
```

Goal does not save additional continuation Selection. The new Loop uses Session Selection when the runtime occurs and creates a new Model through the Registry.

## Background

Create your own Model when running and keep it in the current model cycle; the new cycle readcurrent Session Selection that is evoked by the messagerestore or the background:

```text
Turn 1: Selection AStarting Background A
Turn 2: Users Submission Use of Selection B
Background A Completed
Turn 3: Wake up the Lord Agentread Session Selection B
```

The Background itself continues to use A; only the new master Loop is triggered once completed. The Background Model does not reverse the Session Selection.

## The time to cook

The current account Family uses a user-invisible but complete Built-in Provider:

```text
PixCode      -> account:pixcode-offpeak-idle-plan
account provider  -> account:pixcode-offpeak-idle-plan
```

The two providers have their own fixed Endpoint, Access and model members, and do not switch between them during the execution period:

```text
Host / Scheduler
├─ prompt / mode
├─ idle ModelSelection
├─ Request Auth
├─ Off-Peak Ticket / attribution
└─ optional Subagent override = idle Selection
             |
             v
       Core Submission
             |
             v
   Registry / ModelFactory
             |
             v
      Idle Active Model
```

The Provider's Visibility, Access, Endpoint, Models and Model Config are all from the normal Config/Rules. Host only provides the dynamic Request Auth, Ticket and attribution that is valid for this time, and does not provide the full Provider/Model Config.

### Session state

When running, the session selection is temporarily set to run as a default selection for the work on the backend; the normal selection is still maintained as a persistence value, without changing the App Recent,Configured Default or CLI Default.

```text
Users Session = U → Execution at the time of the crash Session = I
                    ├─ Complete and unconfirmed → restore U
                    └─ User messages received → Session = Submitselection by user V
                                         └─ Restore later/The use of the Internet V
```

The wheel that has been started holds its own model and ticket until the end of the round. The old controller only retains idempotency feedback, not covering subsequent user selection.

### Busy and Queue

The current session is only received when the current session can start-now. The request was sent back by Scheduler after a busy race, which returned a typed admission rejection; the request Auth/Ticket did not enter the normal Queue,Guide,held queue or replayable pending input.

The normal Submission that is being sent by the user running is taken over by the CLI and entered into the unique CLI Queue. Selection execution with queue using its own save, without inheriting idle Access,Ticket or attribution; subsequent backstage restore/recalculate read latest user selection― The new ticket wheel can be run on the existing pathrestore, and the current ticket wheel can be run on the old ticket.

### Automatic Compact

Automatic Compact is used directly with the Idle Active Model and current valid Request Auth/Ticket, does not read Session Selection, nor does it receive a Turn Runtime Model snapshot.

### Foreground Subagent

In the case of a submission, the general Subagent override is to attach the allowed Foreground Child to idle Selection. Each Child still creates their own Model through Registry/ModelFactory and executes Request Auth/Ticket context when current is running. Other Provider/model overrides in the Explore, general-purpose and custom Profile are overridden by the Core override in this round.

Background Child and Front Front Child can be started and inherit timestamp selection and independent ticket rental; SendMessage and Background Bash use common tools and notification mechanisms. After the round, the entire task will continue to be residing as long as there is still background work or notification to be processed.

### Permission / elicitation

Keeping the D 44:

```text
Idle Turn
└─ permission / elicitation requested
       ├─ It's normal. Session Show and collect responses
       ├─ Off-Peak task Keep it up running
       └─ approve / deny / skip
              └─ The same Turn Continue, still in use Idle Model
```

`awaiting_approval` is not added to the state of the, is not approved after user cutting Provider, and is not established mid-turn Provider handoff.

### Ticket and Running

When the ticket expires, the execution is already waiting for the ticket to be exchanged, and the scheduler uses the executionId + renewalId + ticketId idempotency to send the new ticket; no restarting the original task, no running Bash. Only undelivered model requests can be retried. The release of the ticket is separated from the completion of the entire project; the main, backstage work, the notification/input process, the ticket exchange and the model lease are all completed.

Subrounds of the user's time ticket are no longer applied for after the user has taken over, and the subrounds of the user's time ticket are started and valid; subsequent rounds use user selection. Restart the backend process and notifications. Ticket, queue with settle is in the Off-Peak area, not in the Registry.

## Independent model task

Title,Repo Wiki,Memory,WebFetch/WebSearch and other one-time model tasks should receive ModelSelection or Model explicitly without reading the universal variable Runtime Model. The company's products are based on semanticsselection:

- Current Loop: using the current Active Model;
- Independent execution: from Selection to create your own Model;
- The next step is to wake up the master Loop: Use Session Selection.

The default title freezes the execution and selection attributes when you join the team, and independently retains the rental of the ticket when you leave until the generating/save is completed or early withdrawal. The explicit title model is executed in an independent configuration; the external title that is not a default is not a temporary default.

## The attribution

Each time ModelRequest uses, traces and errors are attributed to the actual `providerId + modelId`. Compact, Subagent, Goal, Background, Off-Peak taskId and request source are additional execution dimensions that do not replace Model identities. The request that has already been made cannot be attributed to the new Active Model afterwards.

## Invariant

- A Loop is a single Active Model in any Model Step.
- Config/Composer changes to Active Model without the change.
- Guide switches only at the step boundary.
- Automatic Compact uses the current Active Model.
- Every Subagent creates their own Model.
- Goal/Background does not change Session Selection in reverse.
- The default selection is temporary only; the persistence retains the default selection, and the user does not have the default shutter closed after the user has taken over.
- Turn continue using idle Model after the same permission response.
- The dynamic Request Auth/Ticket does not enter Config, Registry View, Ordinary Queue or Persistence.
- Special execution does not create a temporary Provider, a second Registry or a second Model.
