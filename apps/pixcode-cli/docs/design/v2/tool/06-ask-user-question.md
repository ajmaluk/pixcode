# AskUserQuestion Tool

For TUI implementation plan, see [AskUserQuestion TUI Plan](../tui-ask-user-question.md).

## position

`AskUserQuestion` poses multiple-choice questions to the user during execution, used to clarify requirements, collect preferences, or allow users to make implementation decisions.

## Enter contract

`AskUserQuestion` inputs are strict objects:

| Field | Type | Required | Description |
| ------------- | --------------------------- | ---- | ---------------------- |
| `questions` | `Question[]` | Yes | 1 to 4 questions |
| `answers` | `Record<string,string>` | No | User answers for permission component backfill |
| `annotations` | `Record<string,Annotation>` | No | Additional user explanation of the selection |
| `metadata` | object | no | Track the source, do not show it to the user |

`Question`：

| Field | Type | Required | Description |
| ------------- | ------------------ | ---- | ---------------------------------- |
| `question` | `string` | Yes | Complete question, should be clear and specific, ending with a question mark |
| `header` | `string` | Yes | Very short chip/tag, max 12 characters |
| `options` | `QuestionOption[]` | Yes | 2 to 4 options |
| `multiSelect` | `boolean` | No | Whether to allow multiple selection, default `false` |

`QuestionOption`:

| Field | Type | Required | Description |
| ------------- | -------- | ---- | ---------------------- |
| `label` | `string` | Yes | Display text of 1 to 5 words |
| `description` | `string` | Yes | Option meaning or trade-off description |
| `preview` | `string` | No | The preview shown when this option is focused |

The input also has uniqueness constraints:

- `question` text must be unique.
- The option label must be unique within the same question.
- The `Other` option should not be provided, the UI will provide it automatically.

## Output contract

Output:

| Field | Type | Description |
| ------------- | ----------------------- | -------------------------------------------- |
| `questions` | `Question[]` | The actual question asked |
| `answers` | `Record<string,string>` | User answers, key is the question text, multiple-choice answers are separated by commas |
| `annotations` | optional record | options preview and user notes |

The visible results of the model will be converted into a statement: the user has answered these questions and can continue to execute based on the answers. Each answer is serialized by `"question"="answer"` and can be accompanied by preview and notes.

`answers` expresses the answers actually provided by the user and does not express the required form constraints:

- Answer all includes the keys for all questions.
- Partial answers only include answered questions and do not write empty strings for unanswered questions.
- Use an empty object `{}` when the user actively submits but does not answer any questions to let the model continue based on the existing information.
- The complete absence of the `answers` field indicates that the permission component has not completed the interaction and the tool handler cannot be executed in advance.

## Behavioral semantics

Core process:

1. Model submission with 1 to 4 questions and 2 to 4 options.
2. The tool itself `checkPermissions` always returns ask and uses the permission UI to handle the interaction.
3. The user selects any number of answers in the UI, can skip some or all questions, or enter Other or notes.
4. The permission component backfills `answers` and `annotations` to the updated input.
5. tool `call` only returns questions and answers and does not perform external I/O.
6. The tool result enters the model context and the agent continues execution.

The tool declaration is:

- `shouldDefer: true`
- `isReadOnly: true`
- `isConcurrencySafe: true`
- `requiresUserInteraction: true`

PixCode should treat `requiresUserInteraction` as a first-class capability of the scheduling layer: non-interactive sessions, remote channels or background agents cannot be directly stuck waiting for TUI.

## Prompt constraints

PixCode provides full tool prompt semantics for `AskUserQuestion` instead of just giving the model one line
Short description. provider-visible tool description should be short `description` plus `modelInstructions`
Composition, after projection, at least expresses:

- This is a tool to ask questions to the user during execution.
- It can be used to gather user preferences or needs, clarify ambiguities, obtain implementation decisions, and provide subsequent direction choices.
- Users can always select Other to enter custom text.
- Use `multiSelect: true` for multi-select questions.
- Put the recommended option first and add `(Recommended)` after the label.
- Plan mode can only be used to clarify requirements or select plans before finalizing the plan; plan approval should go through a dedicated plan
  approval flow/tool, you cannot use `AskUserQuestion` to ask "whether the plan can be executed".

Model usage rules:

- Used to collect preferences, clarify ambiguities, obtain implementation decisions, or give users direction.
- Users can always select Other to enter custom text.
- Put the recommended option first and add `(Recommended)` after the label.
- Set `multiSelect: true` for multi-select questions.
- Plan mode can only be used to clarify requirements or select options before the plan is finalized.
- Do not use it to ask whether the plan can be executed. Plan approval should go through the dedicated plan approval tool.
- Don't reference "this plan" when the user can't see the plan yet.

PixCode should separate plan approval and clarification to prevent AskUserQuestion from being abused as a universal confirmation button.

## Preview constraints

preview supports markdown or HTML, depending on the running environment configuration.

Markdown preview is available for:

- UI mockup ASCII sketch.
- Code snippets.
- Chart changes.
- Configuration examples.

HTML preview is available for:

- HTML mockup.
- Format code snippets.
- Visual comparison or diagram.

HTML preview verification:

- Must be a fragment, cannot have `<html>`, `<body>` or `<!DOCTYPE>`.
- Cannot contain `<script>` or `<style>`.
- Must contain HTML tag.

preview is only suitable for single-choice questions, not simple preference questions or multiSelect questions.

Implementation check (2026-05-08): `packages/contracts/src/tools/ask-user-question.ts` is already in
Perform preview verification in `AskUserQuestionOptionSchema`. Normal markdown preview passes as is; detected
HTML/doctype/comment format, the runtime schema requires that it must be an HTML fragment, which is rejected.
`<!DOCTYPE>`, `<html>`, `<body>`, `<script>`, `<style>`, and reject only HTML comment without
A preview of the renderable tag. See `packages/contracts/tests/ask-user-question.test.ts` for coverage tests.

## Permissions and session model

`AskUserQuestion` is essentially a user interaction tool, not a traditional permission application:

- No answer is allowed for each question. The option focus on the desktop is only used for keyboard navigation. Answers can only be written when explicitly clicked, spaced, or Enter selected; directly clicking "Continue" or "Submit" means skipping the current question.
- The Bot radio menu must provide an independent "skip" operation; skip the middle question and continue to the next question, skip the last question and submit the current partial answer, and submit `{ answers: {} }` when skipping all.

- `checkPermissions` returns `ask` in order to reuse the permission request UI.
- A clear rejected projection needs to be generated when the user rejects.
- Disable this tool when remote channel mode is enabled and the user is not in the TUI to prevent the session from hanging due to no response.

PixCode should implement this as `UserInteractionPort`:

- Supports three interactive bearers: TUI, SDK, and remote channel.
- The pending prompt must be in session status, which can be restored, cancelled, and auditable.
- Each question, option, and answer must belong to the current `traceId` and `turnId`.
- Non-interactive environments should directly disable or return structured errors and cannot wait indefinitely.

## Checksum error

Critical failure path:

- The number of questions is not 1 to 4.
- The number of options is not 2 to 4.
- question is repeated.
- option label is repeated.
- HTML preview contains complete document, script, style or no HTML tag.
- Issues cannot be displayed in non-interactive environments.
- User declined to answer.
- The pending prompt cannot be found when the prompt is canceled or the session is resumed.

These should be distinguished as schema error, preview validation error, interaction unavailable, user rejected, prompt canceled.

## PixCode design conclusion

`AskUserQuestion` is the "requirement clarification" interface in the NL-to-code process. It shouldn't just be a permission popup:

- The contract layer defines `QuestionSet`, `QuestionOption`, `UserAnswer`, `QuestionAnnotation` schema.
- The core layer creates pending interaction events.
- UI/SDK/channel backfills answers via interaction adapter.
- tool result serialization only gives the answer summary to the model.
- Plan approval, dangerous operation confirmation, and general preference selection require different capabilities and cannot be stuffed into one ask tool.

## Current implementation verification (2026-05-08)

Implemented MVP main lines:

- The contract layer has exposed the runtime schema, JSON Schema, and TypeScript of `AskUserQuestion`
  Type, answer check, and preview annotation schema.
- The core layer has registered `AskUserQuestion` built-in tool, and set `requiresUserInteraction`, read-only,
  Low risk, `userInteraction` side effect scope, timeout, cancellation, result budget
  and runtime output schema projected to the tool contract.
- The permission/runtime layer has recognized `requiresUserInteraction` and will not treat it as a normal automatic allow
  Tool execution; answers are still currently backfilled via the permission broker's `modify` result.
- The TUI layer already supports single selection, multi-selection, automatic Other custom text, rejection, cancellation, plain text preview,
  Preview annotation backfill, multi-issue review tab, and composer draft are retained.
- The PixCode app-server layer has been extended to host `AskUserQuestion` through `pixcode.dev/elicitation/create` and put
  The elicitation response is converted into `modifiedInput.answers` / `annotations`.
- The tool handler only accepts input from the permission component that has backfilled the `answers` field; when the field is missing, it returns structured and recoverable
  tool execution failure. `answers` can be a complete, partial or empty object. Unanswered questions do not falsify preferences.

The unfinished architecture is closed:

- Independent `UserInteractionPort`, `pendingUserInteractions` session projection and
  The requested/answered/rejected/cancelled event has not yet been implemented.
- Continue to answer pending questions, SDK/HTTP/plugin list/reply/reject after session resume
  Still progressing according to subsequent stages.
- TUI only displays plain text for markdown/html preview; complete HTML sandbox, rich rendering, image pasting,
  The plan interview special button and analytics events are not part of the current MVP.

## MVP development scope

The first version first implements a core interactive closed loop that is recoverable, auditable, and will not be bypassed by the automatic permission mode:

- The contract layer exposes the runtime schema, JSON Schema and TypeScript types of `AskUserQuestion`.
- The core layer registers the `AskUserQuestion` built-in tool and projects it to the model.
- permission/runtime layer identification `requiresUserInteraction`, even in `yolo` mode must enter the interactive broker and cannot be automatically allowed.
- TUI layer supports single selection, multi-selection, automatic Other custom text, rejection, cancellation, text preview, preview
  annotation and multi-question review.
- The tool handler only accepts input where the `answers` field has been backfilled by the permission component; a structured failure is returned when the field is missing.
  Users can submit complete, partial or empty answers, and unanswered questions are handled by the model using its best judgment.
- The markdown/html preview field is transparently transmitted as a contract field; the first version of TUI displays text preview without rich rendering.

The first version does not yet implement image pasting, plan interview special buttons, complete HTML preview sandbox and analytics events; these capabilities must be gradually expanded using the same `Question` / `Annotation` contract.

Minimum test set:

- Single selection, multiple selection, Other.
- 1 to 4 problem boundaries.
- Option quantity bounds.
- Duplicate questions and duplicate labels.
- markdown preview and HTML preview validation.
- User rejects.
- Partial answers and zero answers.
- Non-interactive session.
- Continue to answer pending questions after the session is restored.
