# Provider Refactor Design V2

> state: Currently design entry point baseline: Provider Refactor branch implementation and decision-making at the time of creation of this directory: Provider / Model configuration, analysis, registry, model create, account overlay, settings Projection and execution boundaries

## Why did you create V 2?

Provider Refactor has gone through multiple rounds of design, implementation, real-time feedback and border corrections. The old `design/`, `steps/`, `research/`, `plan/` retains the complete process with the implementation log, but at the same time:

- The current design has been put in place;
- The first phase design, which was clearly replaced by the subsequent Todo, was
- Only used for discovery problems, never designated as a research candidate;
- The history record that has been completed;
- Work that is being delayed, drafted or still in progress;
- Old terms and old schemas that are inconsistent with current code facts.

This directory is no longer a continuation of the writing style that accumulated context by migration stage, but is rearranged into two lines:

1. [`design.md`](./design.md): Write only the core design, principles and boundaries of the current that should be adhered to;
2. [`evidence-and-contradictions.md`](./evidence-and-contradictions.md): record sources of evidence, history contradictions, judgement results, staging differences and unfinished business, for examination and audit.

## Order of authority

The following order of action is given in the case of a conflict:

1. The latest clear user judgments and subsequent designs that have been accepted;
2. The actual implementation of the current field, Schema, Resolver, Registry, ModelFactory and its test, is demonstrated.
3. The current design of the directory;
4. Content in the old `design/` that has not been subsequently decided or replaced by code;
5. The final conclusion of Todo/Bugfix has been reached;
6. Research, Draft, Delayed Todo, implementing logs and history plans.

The second one can only prove what the current one has achieved, and cannot overturn the first one. When implementations are inconsistent with the design of the decision, recording and modifying implementations should be done for the implementation of drift, and no accidental code behavior upgrade can be designated.

## How to Read

- To understand what the Provider Refactor ultimately solves and why the system is layered like this: read [`design.md`](./design.md).
- To determine whether an old field, old noun or old Todo is still valid: see [`evidence-and-contradictions.md`](./evidence-and-contradictions.md).
- To recap the specific migration process, test evidence or history of accidents: back to the previous level `steps/`, `research/` and `plan/`.

## Maintaining rule

- The new Provider Core Design decision maker first updates `design.md` and then implements the code.
- When old materials conflict with existing designs, historical materials are not altered; new judgments are recorded in the documentation.
- Only the content of the decision and the current target can be written to `design.md`.
- Draft, Delayed, Research or implementation that is being executed but not yet verified must remain in the unfinished area of the exam documentation.
- This directory does not introduce new domain objects; the 2 file is only a document sorted version, not a running version, configuration Schema version or migration protocol.
