# Feature Impact Discovery

## Status

- This document is the factual specification for `feature-boundary-planner` to perform feature scanning and impact analysis before implementation.
- This document describes the analysis method and output contract; it does not modify product runtime behavior.
- The feature semantic graph is located at `.agents/skills/feature-boundary-planner/references/pixcode-feature-graph.yaml`; code facts are based on the current workspace and codegraph index.

## Goals

When a developer is preparing to modify a feature, answer the following questions before reading large amounts of implementation or starting to code:

1. In which UI entries, background flows, and runtime modes does this capability appear?
2. Which entries share components, option sources, or services, and which are merely similar in name or fields?
3. For each entry, where are the draft state, defaults, validation, submit action, and final state ownership respectively?
4. After modification, which adjacent features, protocol boundaries, persistence paths, recovery chains, and tests must be watched?
5. Which relationships come from stable product semantics, and which are only static code reachability evidence?

The final artifact is a searchable **Impact Brief**. Only when product behavior needs to be defined or tests planned should state Cartesian products and case pruning be further expanded.

## Two-Layer Graph Model

Relying solely on a static call graph spreads utility functions, generic components, and test helper code all into the results; maintaining only manual documentation easily goes stale as implementation evolves. Therefore feature scanning uses two layers of evidence:

```text
Developer's change intent
        |
        v
Feature semantic graph (capabilities, UI entries, state ownership, submit side effects, invariants)
        |
        v
UI Surface Matrix (per-entry behavior tracing)
        |
        v
codegraph (current callers, implementation paths, tests and graph drift)
        |
        v
Impact Brief (graded impact, evidence, items to confirm)
        |
        +----> Optional: boundary matrix, case pruning, E2E handoff
```

### Feature Semantic Graph

The feature semantic graph maintains product-level relationships; nodes include at least the following types:

- `capability`: a capability describable by users or developers, e.g., model selection, automation tasks, Subagent.
- `ui-surface`: an entry where a capability actually appears, e.g., conversation toolbar, automation edit page.
- `shared-ui`: components, option builders, or hooks reused by multiple entries.
- `state-owner`: owner of drafts, runtime state, defaults, or authoritative projections.
- `service`: service boundary for submit commands, validation, or data sources.
- `persistence`: persistence landing points such as databases, config files, or Markdown.
- `delivery-boundary`: delivery boundaries such as desktop continuous, mobile replayable, remote workspace.
- `evidence`: tests, specs, or other verifiable evidence.

Semantic edges use directed verbs, for example:

- `renders-in`, `shares-component`, `options-from`
- `owns-draft`, `inherits-from`, `validates-with`
- `commits-to`, `persists-to`, `projects-to`, `recovers-via`
- `covered-by`, `must-not-mutate`, `must-remain-isolated-from`

The graph stores only high-value semantics and codegraph starting points; it does not attempt to copy the complete code call graph.

### How Scan Results Are Consolidated

Each scan must separately list differences between the "current graph" and "current code facts":

- When only scanning, explanation, or diagnosis is requested, give suggested graph deltas in the Impact Brief without directly modifying the graph.
- When entering feature planning or implementation handoff, first confirm product semantics, then write confirmed capabilities, UI surfaces, owners, commit sinks, invariants, and code seeds back to the feature semantic graph.
- One surface represents an independent user scenario and state/submit semantics; multiple component call sites within the same UI can serve as multiple code seeds of the same surface.
- Keep node IDs stable. When renaming product copy, prefer adding aliases to avoid breaking historical search.
- Only write confirmed product relationships into the graph; purely static reachability, test dependencies, and unexplained new callers remain as drift/evidence.

This way subsequent developers can both search confirmed feature relationships and discover through codegraph where the graph lags implementation.

### codegraph Code Facts

codegraph is used to verify current implementation, not to replace product semantics:

- Start exploration from symbol/file seeds declared in the semantic graph.
- Find direct callers of shared components, builders, hooks, stores, and service methods.
- Trace along each UI entry "local state -> default/inheritance -> validation -> submit action -> authoritative state or persistence".
- Expand 2 layers by default; only expand to 3 layers when key ownership remains unclear.
- `affected tests` serve only as evidence and cannot directly prove product feature dependencies.
- When current callers disagree with the semantic graph, record as `graph-drift-candidate` for human confirmation before updating the graph.

Prefer codegraph for indexed code; use `rg` to find docs, configs, generated files, or content not yet in the index.

## First Determine the Change Level

The same "feature change" produces completely different impact surfaces at different levels. Classification is required before scanning:

| Change Level    | Typical Questions                              | Default Focus Scope                                                       |
| --------------- | ---------------------------------------------- | ------------------------------------------------------------------------- |
| `presentation`  | Copy, layout, visibility, interactive controls | All entries reusing this UI, themes, responsiveness, internationalization |
| `option-source` | Candidate source, grouping, sorting, filtering | Shared builders, provider registry, per-entry secondary filtering         |
| `draft-default` | Initial values, inheritance, fallback          | Each entry's draft owner, workspace/session defaults                      |
| `validation`    | Availability, permissions, blocking conditions | Entry-level gating, pre-submit validation, error presentation             |
| `commit-effect` | What clicking actually changes                 | Commands/services, runtime state owner, isolation invariants              |
| `persistence`   | Save location, loading and migration           | repo/config/Markdown, cross-window or cross-workspace isolation           |
| `recovery`      | Reconnection, snapshot, queues, recovery       | desktop continuous and web remote replayable boundaries                   |

If the user has not specified the level, first complete a low-cost scan, then ask only about ambiguities that would change impact conclusions.

## UI Surface Matrix

Whenever a capability appears in multiple UIs, the following fields must be recorded per entry:

| Field                             | Question to Answer                                                  |
| --------------------------------- | ------------------------------------------------------------------- |
| User scenario                     | Why does the user use this capability here?                         |
| UI entry                          | Where is the page, panel, dialog, or toolbar?                       |
| Shared implementation             | Which component, option builder, hook, or service is reused?        |
| Display/draft state               | Who displays the current value, and who holds the local edit value? |
| Default/inheritance               | Where is it resolved from when not explicitly configured?           |
| Validation/gating                 | Which conditions hide, disable, fall back, or error?                |
| Submit action                     | Which command/service is ultimately called?                         |
| Authoritative owner/landing point | Where are runtime state or persistence ultimately written?          |
| Mode boundaries                   | Do desktop/web/mobile, local/remote differ?                         |
| Isolation invariants              | What must this entry absolutely not change by accident?             |

"Shared component" does not equal "shared behavior". A same-named `model` field also does not equal the same state: a conversation model may change the current session, an automation model is saved to the automation record, and a Subagent model is saved to agent Markdown.

## Impact Grading

Relationships in the Impact Brief are sorted by the following levels:

1. `must-inspect`: shared modification points or the same authoritative state/submit path; omission is likely to directly cause regressions.
2. `should-inspect`: shared candidate sources, validation, defaults, or product invariants, usually requiring regression confirmation.
3. `conditional`: relevant only under specific runtime modes, workspace types, or change levels.
4. `invariant-only`: no code change needed, but must prove it was not accidentally changed.
5. `evidence-only`: tests or statically reachable nodes, used only for verification, without claiming product dependencies.

Each conclusion must include relationship type, reason, and at least one code/doc evidence. Do not flatten all codegraph reachable nodes into "affected features".

## Model Selection Example

Model selection is a typical cross-UI capability:

```text
                         +-> Conversation toolbar -> session/draft runtime
Model candidates and selection controls ------+-> Automation edit -> automation record
                         +-> User Subagent -> agent Markdown
                         +-> Built-in Subagent -> built-in override
```

When scanning this capability, at least verify:

- Current callers of `ModelConfigSelect` and `buildModelSelectGroups`.
- Whether each entry uses the same provider registry, and whether entry-level filtering exists.
- Whether draft owners and commit sinks for conversation, automation, and Subagent remain separate.
- Opening or cancelling automation edit must not change the workspace/session model.
- When modifying shared candidate generation logic, per-entry default/inheritance semantics must not be incorrectly unified.
- When a new caller exists but the semantic graph has no corresponding UI surface, report graph drift.

## Connection to Boundary Planning

Feature impact discovery answers "where else to look"; boundary planning answers "what product behavior each state combination should have". They connect in the following order:

1. Produce the Impact Brief and UI Surface Matrix.
2. Turn undefined or conflicting relationships into boundary questions and confirm with the user.
3. Write confirmed capabilities, surfaces, owners, commit sinks, and invariants back to the feature semantic graph.
4. Enumerate state combinations only for the confirmed scope.
5. Mark combinations as `accepted`, `undefined`, `pruned`, `ignored`, or `bug-candidate`.
6. First update the corresponding spec, case catalog, and coverage matrix, then enter implementation or E2E writing.

If the user only requests scanning, explanation, or diagnosis, stop at the Impact Brief without modifying product code or existing specs.

## Output Contract

Each feature scan outputs at least:

- Feature and change level summary.
- UI Surface Matrix.
- Shared implementation and differentiated behavior.
- Graded upstream/downstream feature relationships.
- State owners, validation points, commit sinks, and persistence landing points.
- Invariants that must be maintained.
- codegraph seeds, direct callers, expansion depth, and related test evidence.
- `graph-drift-candidate`.
- Questions to confirm that would change implementation or test scope.

When boundary planning needs to continue, additionally append state dimensions, pruning decisions, formal-proof cases, and E2E handoff materials.
