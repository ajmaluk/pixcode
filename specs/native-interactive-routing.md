# Interactive routing

Status: implemented with this change.

## Product rule

Quiz and flashcard requests use native cards. They must never require an HTML file, a file
permission prompt, or a file-change summary.

Algorithm and data-structure diagrams (binary search, BST, B-tree, heap, graph, and so on)
are not native cards. The model generates an inline HTML visualization from the concrete
structure and returns a `::visualize` reference. There is no predefined lesson card and no
algorithm-specific schema or locale surface.

Native card directives are assistant response text:

```text
::quiz{...}
::flashcards{...}
```

A directive saved to an HTML file is not rendered as a card. A bare directive is also not a
complete reply: the assistant must include one to three short sentences before it that frame
the request and explain how the interactive card is used. The visual is part of the reply,
not a replacement for the reply.

## Owners and interfaces

- Skill routing metadata: `apps/pixcode-cli/packages/visualize-plugin/skills/visualize/SKILL.md`.
  The frontmatter description names quizzes, practice tests, flashcards, and visualizations
  so the model can select the skill without guessing from the name `visualize`.
- CLI routing: the CLI includes Visualize in normal skill discovery and auto-loads it for
  native quiz/flashcard intents in `--prompt`. Dynamic HTML diagram/chart intents are only
  auto-routed on `--surface desktop`; that surface defaults the Gen UI output root to
  `~/.pixcode/v2/visualizations` so charts never land in the repository. Terminal prompts do
  not force a file into the repo.
- Skill listing: `apps/pixcode-cli/packages/core/src/context/sections/skills.ts`. The listing
  tries full descriptions (250 characters), then compact descriptions (160, 120, 80), and
  only then names plus paths. Descriptions are routing metadata and must not be dropped while
  a compact tier fits the budget. Fingerprints stay based on the full description line, so a
  budget downgrade does not re-announce the same skill.
- Directive guard: `apps/pixcode-cli/packages/core/src/tool/handlers/write.ts` and
  `edit.ts`. A `Write`/`Edit` whose new content starts with `::quiz`/`::flashcards`, or is a
  bare JSON object whose `kind` is `quiz`/`flashcards`, is rejected for **any** target path
  before hooks and permissions with `NATIVE_DIRECTIVE_AS_FILE`. The corrective message tells
  the model to emit the literal directive as text instead of writing a file.
- Rendering: `packages/ui/src/gen-ui/domain/references.ts` and
  `packages/ui/src/gen-ui/components/GenUiMessageResponse.tsx` own projection and rendering.
  A dangling `::`/`:::` left after a completed native directive is treated as transport
  noise and not rendered as assistant prose.

## Event order

Native quiz/flashcard:

```text
user quiz/flashcard request
  -> CLI builds skills listing (compact descriptions if the full catalog exceeds budget)
  -> model selects visualize and calls Skill
  -> skill content requires native directive text and forbids Write/Edit
  -> model emits ::quiz / ::flashcards in the final response
  -> Renderer projects the directive into a native card
  -> no file, no permission prompt, no file summary
```

Structure visual:

```text
user asks for an algorithm/data-structure diagram
  -> model selects visualize and calls Skill
  -> model chooses a concrete example and generates an inline HTML fragment
  -> model returns prose plus ::visualize{path=...}
  -> Renderer hosts the dynamic HTML visual
```

## Acceptance

1. A skill catalog whose full listing exceeds 20,000 characters contains descriptions for
   every skill, not names only. A compact tier is selected when it fits; names-only remains
   the last resort.
2. A native quiz or flashcard reply includes explanatory prose before the directive; the card
   is part of the message, not the whole message.
3. The exact prompt `prepare a quiz me on ai` loads `visualize:visualize` and renders the
   native quiz card with Submit answers.
4. A quiz or flashcard request creates no file and shows no permission prompt.
5. `Write`/`Edit` of `::quiz`/`::flashcards` content, or a bare native JSON payload, to any
   file fails with `NATIVE_DIRECTIVE_AS_FILE`; ordinary HTML and unrelated JSON are allowed.
6. Two quiz cards keep independent radio groups; flashcard state remains local.
7. Quiz and flashcard cards remain usable at 390px.
8. A completed card followed only by `::` does not show a stray colon line.
9. A B-tree or other unsupported structure produces a dynamic HTML visual with the actual
   structure, not a native lesson card or a predefined algorithm schema.
10. CLI `skills list` includes Visualize; a CLI `--prompt` with a quiz/flashcard intent loads
    the skill and prints the directive JSON unchanged (no renderer). A terminal chart prompt
    does not force a file into the repo.

## Out of scope

- Free-text exam grading, persisted scores, spaced repetition, and automatic retry of a
  historical plain-text reply. A new request uses the native or dynamic path.
- A fixed renderer for arbitrary data structures; the model owns the visual structure.
