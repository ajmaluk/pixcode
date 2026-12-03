# Interactive flashcards messages

Status: implemented with this change.

## Product rule

Assistant replies may carry a native flashcard deck for revision. The deck is data, not an
HTML file: the model emits one `::flashcards` directive with JSON; the Renderer owns flip,
navigation, known/review marking, and summary state. A deck never writes a file and never
produces a file-change summary.

Use `::flashcards` for flip-card revision; `::quiz` for scored assessment. Use `::visualize`
for algorithm/data-structure diagrams and arbitrary interactions the native cards cannot
express.

## Directive and schema

```text
::flashcards{"kind":"flashcards","title":"Deep Learning Cards","cards":[{"front":"What does ReLU do?","back":"Returns max(0, x), reducing vanishing gradients.","hint":"Think about negative values."},{"front":"What is dropout?","back":"Randomly disables activations during training to reduce overfitting."}]}
```

Schema owner: `packages/shared/src/gen-ui/flashcards.ts` (`interactiveFlashcardsSchema`),
re-exported through `contract.ts`.

- `kind`: `"flashcards"`.
- `title`: optional, trimmed, max 120.
- `cards`: 1–50 cards.
- Each card:
  - `front`: trimmed, 1–2000 characters.
  - `back`: trimmed, 1–2000 characters.
  - `hint`: optional, trimmed, max 500.
- Unknown fields are rejected (`strict`).

## Rendering and ownership

- Parser: `packages/ui/src/gen-ui/domain/references.ts` parses `::flashcards` with the same
  Markdown-code exclusions, completion gate, invalid/pending states, and directive offsets as
  `::quiz`.
- Renderer owner: `packages/ui/src/gen-ui/components/InteractiveFlashcardsCard.tsx`. It owns
  only local card index, flipped state, known set, and finished/summary state.
- A complete directive renders one deck card in the assistant row; incomplete shows waiting,
  malformed shows invalid; no file/command/network/persistence is created.
- Quiz source paths remain unaffected; flashcards carry no path and never participate
  in file-summary filtering.

## Interaction and accessibility

- The card itself is a native button: click/Enter/Space flips front ↔ back.
- Controls: Previous (disabled on card 1), Reveal answer / Show question, I know this,
  Next/Finish. Progress shows `Card X of N` and the known count.
- On the last card, Next becomes Finish; finishing shows a summary with total, known, and
  remaining-to-review counts and a Restart button.
- Hint is visible on the front before reveal when supplied. The flip hint describes the
  action for the visible face (reveal the answer on the front, show the question on the back).
- Native buttons, visible focus, `aria-pressed` on the flip control, `aria-live="polite"` for
  the card/summary, no hover-only actions, responsive from 320px, theme tokens only. The card
  button keeps its visible question/answer as its accessible name; it does not use
  `aria-label` to override that content.
- Quizzes keep progress/submit/score/review/retry.

## Acceptance

1. A deck renders card 1 front with the correct count; clicking flips to back, Reveal/Hide
   changes the label, Previous is disabled on card 1.
2. Next/Previous move cards and reset the flip; known marking updates the count.
3. Finish on the last card shows the summary counts; Restart returns to card 1 with empty
   known state. A one-card deck uses the singular summary (“You reviewed the card.”).
4. Hint appears only before reveal; no file is created; no file summary appears.
5. Streaming shows waiting; malformed JSON/schema shows invalid; a `::flashcards` directive
   inside a code fence is ignored.
6. 390px width, keyboard-only operation, light/dark themes remain usable.

## Out of scope

- Spaced-repetition scheduling, persisted decks/scores, and image cards. They can be added
  later on the same native card contract.
