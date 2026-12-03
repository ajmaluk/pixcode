# Interactive quiz messages

Status: implemented with this change.

## Product rule

Assistant replies may carry a native, host-rendered quiz for assessment and revision.
The quiz is data, not an HTML file: the model emits one `::quiz` directive with JSON; the
Renderer owns selection, submission, scoring, review, and retry state. A quiz never writes a
file and never produces a file-change summary.

Use `::quiz` for graded knowledge checks (single-select, multiple-select, explanations,
score). Use `::visualize` only for arbitrary HTML visuals that the quiz card cannot express.
Algorithm and data-structure diagrams are agent-generated inline HTML visuals; there is no
predefined lesson card.

## Directive and schema

```text
::quiz{"kind":"quiz","title":"Deep Learning — Practice Test","questions":[{"prompt":"Which Keras class stacks layers sequentially?","type":"single","options":[{"id":"A","text":"Callback"},{"id":"B","text":"Tensor"},{"id":"C","text":"Sequential"},{"id":"D","text":"Optimizer"}],"answers":["C"],"explanation":"Sequential stacks layers in a linear sequence."},{"prompt":"Which are commonly specified in model.compile()?","type":"multiple","options":[{"id":"A","text":"Optimizer"},{"id":"B","text":"Loss function"},{"id":"C","text":"Evaluation metrics"},{"id":"D","text":"Dropout rate"}],"answers":["A","B","C"],"explanation":"Compile configures optimizer, loss, and metrics."}]}
```

Schema owner: `packages/shared/src/gen-ui/quiz.ts` (`interactiveQuizSchema`), re-exported through `contract.ts`.

- `kind`: `"quiz"`.
- `title`: optional, trimmed, max 120.
- `questions`: 1–20 questions.
- Each question:
  - `prompt`: trimmed, 1–1000 characters.
  - `type`: `"single"` or `"multiple"`.
  - `options`: 2–8 entries with a unique `id` (1–32 characters, ASCII letters/digits/`_`/`-`)
    and trimmed `text` (1–500).
  - `answers`: unique option ids, at least one. `single` requires exactly one; every answer
    must reference an option id in the same question.
  - `explanation`: optional, trimmed, max 2000.
- Unknown fields are rejected (`strict`).

## Rendering and ownership

- Parser: `packages/ui/src/gen-ui/domain/references.ts` is the single parser for
  `::visualize` and `::quiz`; it reuses Markdown-code exclusions, completion
  gating, invalid/pending states, and directive offsets.
- Renderer owner: `packages/ui/src/gen-ui/components/InteractiveQuizCard.tsx`. It owns only
  local selections and submitted/score state; conversation data is read-only.
- Scoring helpers: `packages/ui/src/gen-ui/domain/quiz.ts` (pure set comparison).
- A complete directive renders a card in the assistant row. Incomplete directives show the
  existing waiting state; malformed JSON/schema shows the invalid state. No file/command/
  network/persistence is created.
- Submission computes per-question correctness by exact set equality with `answers`.
  Unanswered questions are possible only if the user submits early; the submit control is
  disabled until every question has at least one selection.

## Interaction and accessibility

- Single-select uses native radio groups; each rendered card gets its own unique group
  prefix so two quiz cards in one conversation never share radio state. Multiple-select uses
  native checkboxes.
- Question identity is the array position, not the prompt text. Two questions with identical
  prompts still render and score independently.
- One card lists every question, shows `answered / total` progress, and a Submit answers
  button. After submit, show `You got X out of N correct`, per-question correct/incorrect
  status, the correct answer, the user's answer, and the explanation.
- Try again clears selections and returns to answering.
- Native controls, visible focus, fieldset/legend semantics, `aria-live="polite"` for the
  score and validation, no hover-only actions, responsive from 320px, theme tokens only.

## Acceptance

1. A 5-question mixed single/multiple quiz renders all questions, accepts selections,
   disables Submit until all are answered, and shows `X out of N correct`.
2. Correct and incorrect options are marked after submit; each explanation and the user's
   answer are visible; Try again resets.
3. Single-select rejects multiple answers; multiple-select accepts several; schema rejects
   unknown answer ids, duplicate option ids, and a single question with two answers.
4. Streaming shows the waiting state; malformed JSON/schema shows invalid; `::quiz` inside a
   code fence is ignored; no file summary appears.
5. 390px width, keyboard-only operation, light/dark themes remain usable.

## Out of scope

- Timed exams, server-side grading, persisted scores, and free-text answers. Those can be
  built later on the same native card contract.
