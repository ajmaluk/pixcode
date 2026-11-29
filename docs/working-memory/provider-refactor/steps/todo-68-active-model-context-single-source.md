# Todo 68: Active Model and Context execution are single fact intersections

> verify attribution update (((2026-09-09): This article is about the remaining default/failure/manual promotion uniform transfer of [Todo102](todo-102-verification-debt-closeout.md), close to the independent verify sequence in this article; history evidence is preserved, transfer does not represent test approval.

> state: Complete implementation with veriy(2026-09-03; submit with this round of the draw)
>
> Source: The model will only experience the regression of the new Provider in the next round after the real-time model switches to the same name.

## 1. Problems with root causes

Current official request has already used the Active Model created by `ModelSelection` in this round, but the Context Advance still drives `currentModel` and model-related tools separately from Session Selection. The link is used in different ways:

```text
This wheel Submission Selection
          |
          +---------------------------> Active Model -> Official request
          |
          `-- Not yet written Session Selection

Old Session Selection -> Context The front -> The model saw“Current model”
```

Turn only applies Submission Selection after async Context is initialized and SessionStart Hook; `activeTurn` is now established, and the old refresh protection prohibits rewriting current Turn's Context. The result is that the Adapter request uses the new Model, while the environment statement in the request is still written on a round of Model, showing that the model is always a bit behind.

The same split also affected:

- Guide switches Model to the legitimate model-step boundary of the same Turn;
- The execution-scoped Off-Peak Model does not modify Session Selection;
- Subagent inherited Active Model from its parent, Session Selection, while still spelling child Selection.
- The tool prompt for model projection in context does not use the Model held by formal request.

## 2. Unified Principles

`ModelSelection` is the Session/Submission intent of the Model Model that can persist, which can be created after the default; it is not the model fact that it is being executed.

Each model step creates and maintains only one immutable Active Model. The steps of Context, tool projection, budget, adapter and actual request are all read directly from the same Model:

```text
Session / Submission ModelSelection
                 |
                 v
             ModelFactory
                 |
                 v
        immutable Active Model
          |        |        |
          v        v        v
       Context    Tools    Request
```

- The newest version of the Context Model Snapshot, execution model binding, provider snapshot or capability DTO, is not available.
- Active Model persistence; Registry update does not affect only the later created Model;
- Session Selection changes in the Turn of the activity, affecting only the next newly created Model;
- `contextSourceSnapshot` continues to save legitimate Context Source such as cwd, platform, shell, git and instructions, but no longer saves or redirects the execution model;
- The defensive replication of Session Selection is not related to this Bug; the external method `getSessionModelSelection()` / `setSessionModelSelection()` makes it clear that it is the session selection of the future Turn, to avoid being misread as the current Active Model.

## 3. Implementation of the design

### 3.1 Turn admission

Normal Turn, Compact and execution-scoped Off-Peak wait for the first async to freeze Selection and create only one Active Model in this round. The following:

1. Context Initializes/Rebuilds the Model to receive the Context;
2. The SessionStart Hook read the Provider/Model identity of the Model;
3. Submission's Session Selection write and ventrelease replicate the already created Model, no longer create;
4. Regular Loop, Memory Recall, Compact, tool projection and requestcontinue using the same object.

Rewind commands that do not issue model requests should not require an executable Model to be added to rebuild history.

### The first is the 3.2 Context Foreword.

This is the way to sync Session Selection to Context semantics. Keep the general context forecast to reconstruct capability for real context source changes such as language, output style, shell, and rewind; when reconstructing, the Active Model must be explicitly inserted into the step if it belongs to the model step. `refreshContextModelSnapshot`

Context Builder can only be created from explicit Model:

- Finally, the Provider/Model specification in Prompt is not used in the environment field.
- The `guidanceToolNames` model is a project of the.

It cannot call `getSessionModelSelection()` to guess the Model being executed.

### 3.3 Guide model step

Guide will create a new Active Model. Before the next request, the Model is used to project the Context front and replace the current Turn's request-local front; the user, assistant, tool and reminder tail are unchanged. Session Selection is updatedcontinue along the existing semantics of Guide.

### 3.4 Subagent

When Subagent succeeded Model, the model identity and child ModelFactory in Child Selection prompt were derived from the parent Active Model, which was actually introduced, and are no longer confused with the parent Session Selection. The profile/override continuecreate its own Model.

## 4. Test is ahead

The first step is to add the regressiontest to the old implementation failure:

1. Normal display cutoff: Request to use the new Model, Context to display the same Provider/Model immediately;
2. Off-Peak: Context and request are kept unchanged with Temporary Model, Session Selection;
3. After Turn has started, the external changes Session Selection: current Active Model and Context remain unchanged;
4. Guide Cut: Cut the Context, tool and request of the next model step to Guide Model simultaneously;
5. SessionStart Hook: Model selected at the time of first round admission;
6. Subagent inheritance: even if the parent Session Selection is different from the parent Active Model, the child will inherit the Active Model in its entirety;
7. Registry/Selection Subsequent changes only affected the later Model created.

## 5. Finished the standard

- The path from Session Selection to execute the Context Model current does not exist in the code;
- The Context, tool and Adapter request of a model step use the same Active Model;
- The model is no longer mistakenly or misinterpreted as a model, as are the standard model, Guide, Off-Peak and Subagent;
- The second set of model facts, additional statesync or timeout sub-bases are not introduced;
- The target test, Core, and the `pnpm typecheck` roots are passed. `pnpm lint`
- Update Registry Runtime Design and Feature Graph, and record the final implementation of the result.

## 6. Main chain implementation has been completed

- Turn the first async wait before the admission Selection create the only Active Model; Context initialization; Context preview reconstruction; SessionStart Hook; Submission state application and formal request to repeat the same object.
- `setSessionModelSelection()` only updates the selection intent of the future Model, no longer syncs Session Selection into Context, and the old `refreshContextModelSnapshot` has been deleted.
- Context Source no longer save the execution model; `currentModel` and the model-related tool prompt are generated only from the current model step, which is explicitly input from the Active Model.
- execution-scoped Off-Peak uses its own Model and Context, but does not change Session Selection; Guide updates the Model with the request-local Context at the next model step; Subagent derives child Selection from the actual successor to the Active Model and directly replicates the Model.
- Delete redundant Built-in Tool refresh when switching Session Selection; continue to see the tool when requested by `getTools(activeModel)`.

verifyresult:

- Core full-size single measurement: `2207 passed / 36 skipped / 2 todo`;
- `@pixcode/core` typecheck: passed;
- The following is the list of the most commonly used methods of measuring the number of roots in a given country: `pnpm typecheck`
- Root `pnpm lint`: through the existing warning of storage only;
- This round of modifying file format check with `git diff --check`: pass;
- The entire `pnpm fmt:check` is still blocked by the existing Electron fiddle illegal HTML and `apps/pixcode-cli/tests/gb2312.js` readfailure in the warehouse, which has not modified these baseline files.

## 7. Review and the final closing range

This round of continuuewrite Todo 68, without new repetition of Todo. The following are all from the same root cause: the future selection intent of the session, the current input intent of the submission, and the fact that the Active Model was executed were mixed together.

### 7.1 The final boundary of the three types of facts

```text
Session Model Selection
├─ Indicates the persistence of the selection intent of the session
├─ The first is to change, persist and restore.
├─ Not describing the current model being executed
└─ App It's just that Session The lack of Composer Draft When used for an initialization

App Composer Draft (Todo 71)
             |
             | The user is freezing once and for all when he submits. admission Read it again Session Added value
             v
Submission Model Selection
├─ Indicates that the item has been submittedinput selected Provider / Model / Reasoning
├─ Keeping frozen during queues
└─ At the beginning model step Delivered on time ModelFactory
             |
             v
immutable Active Model
├─ current model step The only real execution
├─ Context Model description and model related tool projection
├─ AdapterModel attributes and requests Option
└─ The lack of persistenceRegistry update does not change the object already created
```

The above Draft path only describes the App. CLI, Bot, Automation, and other entry pointcontinue programs can generate full execution inputs on their own terms, cannot be used to force App Draft or cover frozen Submissions. The state update after the session is accepted does not reverse the draft that the user is editing.

Runtime is the original `getModelSelection()` / `setModelSelection()` only read and write Session. The name does make the caller mistaken for the current execution model. The unit was renamed `getSessionModelSelection()` / `setSessionModelSelection()`. The internal copy of the method is only used to prevent the caller from later modifying the same JavaScript object; it does not create new business facts, nor is it involved in Active Model or Context sync.

### 7.2 Delete the reverse entry point of `EnvInfo.currentModel`

Current `ContextSourceSnapshot.envInfo` still runs along a generic type with an optional `currentModel`, so the following bridge semantics exist in Builder:

```text
Context Source envInfo.currentModel
              |
              v
          Just ignore it./delete
              |
              v
I'm going to go back to Active Model Produced currentModel
```

This avoids the actual entry of the old value into the request, but retains a misleading second entry point. The final wording should be:

```text
Context Source Snapshot
└─ cwd / platform / shell / OS / Git Environmental Facts

Active Model
└─ Provider / Model Identity
          |
          v
Context Directly generate model description at the render stage
```

- Context Source request, snapshot and persistence data are no longer received or saved by `currentModel`;
- delete Builder in the middle of the bridge to remove the `_ignoredCurrentModel` bridge and the bridge to the `delete currentModel` before the persistence;
- Subagent has stopped writing child selection manually in `envInfo`;
- The model description of the main agent and Subagent can still be found in the final Prompt, but its input can only be the Active Model of the model step, not an environment detection result or Session Selection;
- The Protocol is used only for old UI display or compatible sequencing and does not belong to the field of the same name in Context Source; these fields need to be judged by their actual use.

### The 7.3 first round Context is constructed only once

The old path initialized Context Builder in the first Turn, and then rebuilt the Prefix for the same Active Model:

```text
For the first time Turn
  -> ensureContextInitialized(activeModel)
  -> create Builderloading Source / Skills / MemoryInitiate the message history
  -> rebuildContextPrefix(activeModel)
  -> Create again immediately Builder and Prefix
```

This is not a two-phase process that requires correctness, but merging repeated calls. The following is a list of the most common types of cancer:

```text
Context Not yet initialized
  -> ensureContextInitialized(activeModel)       # Once completed

Context Initiated
  -> rebuildContextPrefix(activeModel)           # For the new model step Rebuilt
```

The first Turn therefore only creates a Builder once; the next normal Turn, Guide, new model step and other pathcontinue reconstructions that do require updating the Prefix. Rewind and other operations that do not create model requests do not add to Active Model.

### 7.4 Queue only closed invariable

Normal queue messages still open a new Turn when consumed. This round only corrects the model facts in the documentation and regression test:

```text
Message to the team
└─ Save the full Submission Model Selection
        |
Session Selection Subsequent changes
        |
        v
The team first consumed and started new Turn
└─ Freeze-free during enlistment Provider / Model / Reasoning
   Provider Config It's creating Active Model Readcurrent is the latest configuration
```

delete the old saying of the latest Session Selection tab when using queue message consumption. `sendQueuedNow`, the default instantaneous boot and product semantics between Guide/Queue are explicitly suspended, without changing protocol and implementation, and without deducing from Todo 68.

### 7.5 Is clearly excluded `outputStyle`

`outputStyle` may still have the same round of read to different values in different locations during async context initialization. This is an existing general Submission parameter consistency problem, not a component of the Provider/Active Model rebuild. The wheel only records the boundary and does not modify it; if the closure is subsequently decided, an independent Todo should be established, without extending the Todo 68.

## 8. Effects and invariants

### 8.1 Must directly verify the links

- Normal Turn is a switch to Provider/Model;
- The new model step is launched in the same Turn-in Guide;
- execution-scoped Off-Peak;
- The Subagent successor to the Active Model and the explicit coverage;
- First round Context initialization, followed by prefix rebuilding with SessionStart Hook;
- The project tool is based on the same Active Model as the Adapter request.

### 8.2 Only veriyinvariant, not extending the implemented adjacent links

- Normal Queue save the full Submission Selection and use it in future new Turn;
- Registry/Personal Config update only affects the Active Model created afterwards;
- Desktop `continuous` and Mobile `replayable` are responsible for delivering the same Submission that has already been submitted, without having to derive their respective model selection;
- Session cold restore still restores Selection, rather than sequencing Active Model;
- The supporting steps, such as Compact, Memory, and title generation, continue to explicitly create and use your own Active Model without re-reading the Context modelfield.

### 8.3 This wheel doesn't work

- The default is not to modify `sendQueuedNow` or to prompt semantics by default.
- consistency of the general admission of `outputStyle` not dealing with the;
- The first is the "Context/Provider/Execution Snapshot".
- Do not change the model selection UI, Provider Registry refresh or remote transmission protocol.

## 9. Review Closing test and completion criteria

The latest Review progress: Main execution chain and 7.2 type entry point, Builder/persistence detachment bridge have been closed. Builder directly receives Active Model; Core receives the full 2213 bar and the final Bootstrap-oriented 82 bar. Pro has obtained the following proof of the real time, see the same directory `68-72-implementation-report.md`: Continuous A → B → C → A requests consistent with Context, second round replay while strengthening the markup targetassert.

Core,Bootstrap and root type check of currentworkspace have been passed, and only the Lint root warehouse has warning; these automation results show that the main chain has no obvious regression, but cannot replace the verification below. According to the latest user requirements, Air is only the original source of the problem and is no longer required to be executed in Air.

The Core regression test is based on seven sets of correlations and reviews:

1. Context Source input cannot be a current model fact even if it comes from an old fixture; the model description in the final Prompt must come from the Active Model;
2. The Subagent environment information does not carry a second model identity, and Child Prompt and request still use the same child Active Model;
3. The first Turn only initializes the Context Builder once, and the subsequent Turn and Guide only reconstruct once within the legitimate model-step boundary;
4. Row Submission Provider, Model and Reasoning that are still in use when you join the line after the Session Selection changes;
5. Original scenario regression: three consecutive model IDs switched on the same session of the MacBook Pro, with the first request being met at the same time:
   - The UI model-change marker is the target provider;
   - The model description in context is the target provider/model;
   - The actual request for the adapter is the same Active Model;
   - The video was filmed in the early hours of the morning.

Verify the level:

```text
Core The single-pointed
  -> Freezing/Initiated/Context/Queue invariant

Bootstrap Integrated testing
  -> Submission -> ModelFactory -> Context -> Adapter The linearity of the

Desktop E2E / MacBook Pro The laboratory
  -> The first message after the continuous shaping is not delayed
```

Before completing the test, the user must again pass the Core/Bootstrap orientation test, the associated package type check, the root `pnpm typecheck`, the root `pnpm lint` and the root `git diff --check`. If the Desktop E 2 E environment is still blocked, the MacBook Pro's running log and requesttrace must be kept as test evidence, and cannot be replaced by a single regression test.
