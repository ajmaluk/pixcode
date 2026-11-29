# Project Memory model ownership and single-turn Extraction control

## Conclusion

Project Memory model selection follows causal ownership rather than re-reading the mutable
Session Selection when background work starts:

```text
Current Turn's Active Model
        |
        +--> Semantic Recall (feature still off)
        |
        `--> Extraction scheduled after the Turn completes

Dream
`--> currently has no product entry point; not adjusted this round; decided separately in a later overall refactor
```

- Semantic Recall serves the current Turn, so it uses the Active Model already created for the current Turn.
- Extraction is produced by a successful Turn, so the Snapshot stores that Turn's Active Model.
- Neither path may re-read the Session Selection or the mutable Registry at an asynchronous boundary to choose a model.
- The Model's identity, Provider, Properties, and access binding stay frozen; a single Memory request may still override call options such as `maxOutputTokens` and reasoning through `ModelRequest.options`.

## Semantic Recall

Semantic Recall currently stays off. This round only corrects the low-cost model-ownership implementation, clearing the Session Selection re-read ahead of a later launch:

```text
Turn admission
      |
      v
Create this Turn's Active Model
      |
      +--> Main Loop
      `--> Recall Selector
             ├─ inherits the total output budget assembled by the Active Model
             └─ single use of the lowest public reasoning level (when the model declares that Option)
```

The Selector depends on strict JSON Schema output. When the Active Model does not declare that capability, another model must not be found automatically from the Registry.
The complete `MEMORY.md` default-index fallback must be finished before Semantic Recall formally launches;
while the feature is still off, no second Context assembly branch is added for it.

Recall expresses low-cost reasoning through a request-specific Option:

```ts
model.generateText({
  // ...
  options: {
    reasoningLevel: model.optionSpecs.reasoningLevel?.values[0],
  },
});
```

`reasoningLevel.values` is ordered by strength from low to high; Recall uses the first item directly in the current `ModelRequest` and continues through the normal
Option Spec Map/Adapter path. The lowest level does not require the model to support turning Reasoning off.
Recall does not guess Provider thinking budgets in Core; the total output budget inherits the Active Model, and reasoning and
max-output are each projected through the same Option Map path. Strict JSON Schema continues to constrain the response shape.

## Extraction

The Extraction Scheduler keeps its existing bounded semantics: at most one running Snapshot and one latest pending
Snapshot. The current implementation already holds a Model created at scheduling time in the Snapshot; changing it to store the producing
Turn's Active Model does not increase the number of retained Models or add a resource lifecycle.

```text
Successful Turn
   |
   | Active Model + message boundary + tool/read state
   v
Extraction Snapshot
   |
   +--> running (at most one)
   `--> latest pending (at most one, overwrites earlier pending)
```

Extraction continues to attach its own independent telemetry, `skipTranscript`, and Memory tool permissions to its model requests,
but those belong to the Invocation Context and must not be used to recreate or reselect a model.

## Skipping Extraction for a single turn

CLI/Core adds an optional parameter to the existing single-turn `modelExecution`:

```ts
modelExecution: {
  // ...existing execution-scoped Selection constraints
  memoryExtraction?: "skip";
}
```

It has the following boundaries:

- Affects only the successful Turn carrying the parameter.
- Does not modify the Session's `memory.extractionEnabled`.
- Is not written to Session Selection, message history, or persistent configuration.
- Does not affect Recall, foreground Memory tool calls, or Dream.
- Ordinary Turns omit it by default and continue to follow the Session-level Extraction switch.
- Off-Peak dispatch passes `"skip"` explicitly, deterministically not running automatic Memory Extraction, so one-time execution
  credentials are not used again by background work after the main Turn ends.

Protocol and call chain:

```text
Host Off-Peak dispatch
        |
        | sendText.modelExecution.memoryExtraction = "skip"
        v
Protocol V4 admission
        |
        v
SubmitPromptOptions / ExecuteTurnOptions
        |
        v
Turn succeeds
        |
        +-- skip --> do not schedule Extraction
        `-- absent -> schedule per the Session-level switch
```

This field shares the existing `modelExecution` single-turn boundary with execution-scoped Selection, request-time access material, and sub-Agent constraints; it does not enter queueable ordinary Submission Intent. The only current caller is Off-Peak dispatch, which requires an idle start-now, so it is not lost in the CommandInbox.
