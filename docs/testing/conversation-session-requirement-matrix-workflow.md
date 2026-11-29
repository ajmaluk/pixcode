# Conversation Session Requirement Matrix Workflow

This is an example of a "need-for-clarification branch" in defining the area of review session. General access is... `.agents/skills/feature-boundary-planner` The user describes the functions that need to be added or adjusted. Agent Find associated concepts based on existing documents and codes, format the list of names, and step by step with the user, and the final output needs to cover the case documents.

## Objective

- Convert "I want to change a function" to a state space that can be reviewed rather than writing directly E2E.
- With existing program, case catalog, chargeable matrix and formal-proof The calibre produces a candidate combination.
- Disaggregates the combinations of products identified, need to continue to be identified, clearly cut and not covered.
- Just... `accepted` Case, give it to follow-up. E2E manual-review / Promotion streaming line.

## Input

Users need only give a natural language change first, for example:

```text
When running, a message in the queue can be sent immediately by clicking
```

If not, it's not enough. Agent First, ask the least necessary questions, for example, "Is this a behavioural correction or a new entry?"

## Context found

Priority is given to finding the syntax of the product from the document and rereading the code to confirm current realization and observable evidence:

1. Protocol level: `docs/conversation-protocol-declaration.md`
2. case catalog:`docs/conversation-session-case-catalog.md`
3. Overwrite Matrix:`docs/testing/conversation-session-e2e-coverage-matrix.md`
4. Related specific matrices: fork, goal, fault, tool cross-product, network/SSE, recovery/isolation Wait.
5. Current: UI surface, store/runtime Status, protocol event, fixture/helper

Output a concept Map that records where each concept comes from and why it relates to this demand.

## Dimension extraction

The dimensions only incorporate factors that change product outcomes or assertions. Common dimensions include:

| Type                  | Example:                                                                         |
| --------------------- | -------------------------------------------------------------------------------- |
| Product Status        | `session.phase`,`queue.length`,`queue.autoDrain`,`goal`,`compact.origin`         |
| Enter Event           | send text,`/goal`,`/compact`, stop, edit, fork, queue send-now                   |
| Target audience       | latest turn, old turn, assistant message, user query, queue item                 |
| Access                | composer, turn actions, queue actions, toolbar, goal control                     |
| Run Form              | text streaming, tool call, compact pending, goal verification                    |
| Configure/Environment | model/provider/thought, desktop continuous, web remote replayable, Docker replay |
| Evidence level        | UI, runtime/store, protocol, network/SSE, files, logs                            |

If a dimension is completely swallowed by no variable, it is not listed in full, but the reason for the cut and the basis for the case must be recorded.

## Element and Crop

Repeat Enumeration View formal-proof Structure:

```text
state -> candidate -> guard -> effect -> case
```

First do the relevant dimensions of calcium, then press the guard and cut the branches without variables. Each candidate group must be classified in one state:

| Status          | Meaning                                                                        |
| --------------- | ------------------------------------------------------------------------------ |
| `accepted`      | The semantics of the product are clear and can be written. setup/action/assert |
| `undefined`     | It could happen, but the semantics of the product are not confirmed.           |
| `pruned`        | Cut off explicitly by guard or not                                             |
| `ignored`       | Existing but not currently available, need to write the reason for the scope   |
| `bug-candidate` | Current realization is suspected of violating the confirmed agreement          |

Agent Only small batch problems and users are identified each time, avoiding the loss of huge matrices at a time. Question(s) contains the candidate answer(s) and the impact face(s). The user answers and then returns the document.

## Document output

One request clarified or updated at least the following:

1. `docs/conversation-session-case-catalog.md`: Add/update the natural language case.
2. `docs/testing/conversation-session-e2e-coverage-matrix.md`: Mark an accepted but unrealised case as `missing` or `planned`.
3. If undefined: add or update worksheet/backlog, and write questions, candidates, answers.
4. If specific dimensions: Synchronize the specific matrix, rather than insert all combinations into the main path matrix.

Accepted case in a document must contain setup, action, assignment and at least one non-UI evidence layer. Only through a state in a certain path, does not count as over.

## E2E Handover.

Just... `accepted` case entry E2E Landing process:

1. Generate `manual-review/pending` spec.
2. Run manual/capture And manual review.
3. Collapse case-local provider/file fixtures.
4. Promotion goes after the official play and Docker suit.

This follow-up process `.agents/skills/e2e-case-lifecycle` Skill is in charge. The requested clarification branch does not generate formality E2E I don't think so. `undefined` It's a test statement.
