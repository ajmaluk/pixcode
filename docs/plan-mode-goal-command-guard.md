# Plan Mode Goal Command Guard

## Feature/change summary

| Field                 | Value                                                                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Change                | When submitting goal control commands from the composer in Plan mode, reject at the UI admission boundary and prompt to switch modes       |
| User-visible surfaces | Desktop composer, ordinary Web composer, mobile `/remote` composer                                                                         |
| Existing docs         | `docs/conversation-protocol-declaration.md`, `docs/conversation-product-state-space.md`, `docs/v4-refactor/v4-goal-command-parity-plan.md` |
| Existing code owners  | `packages/ui/src/v4/SessionPane.tsx`, `packages/ui/src/v4/ConversationComposer.tsx`, `packages/ui/src/v4/slashCommands.ts`                 |
| Out of scope          | Rewriting CLI goal runtime, modifying queue/goal persistence, changing desktop continuous or mobile replayable delivery protocols          |

## Clarification log

| Round | Question                                                                                                                                                | User answer | Boundary fixed                                                                                 | Follow-up needed |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------- | ---------------- |
| 1     | In Plan mode, when submitting `/goal` or `/goal <content>`, should all clients only toast, without creating goals or sending messages, retaining input? | Yes         | Shared UI guard across all clients; zero command side effects; composer original text retained | no               |

## Boundary decisions

| Boundary            | Decision                                       | Includes                                                                                          | Excludes / prunes                                                                        | Source                             |
| ------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------- |
| Collaboration mode  | Reject only when `config.mode=plan`            | Draft/prewarmed sessions, existing sessions                                                       | build/edit/yolo keep original semantics                                                  | user                               |
| Command class       | Reject parser-recognized goal control commands | `/goal`, `/goal <content>`, `/goal replace/resume/...`, and existing `/target` equivalent entries | `/compact`, ordinary text                                                                | user + existing parser equivalence |
| Attachments/context | Follow existing parser guard                   | Slash commands only when no attachments and no web/session selection context                      | `/goal` text with attachments or context still follows ordinary `sendText`               | existing code                      |
| Side effects        | Only toast and return `blocked`                | Input, attachments, and draft records retained                                                    | Do not dispatch `sendGoalCommand`/`resumeGoal`, create sessions, or write prompt history | user                               |
| Client boundary     | Share `SessionPane` admission guard            | desktop continuous, ordinary Web, web-remote replayable                                           | Do not write separate guards in relay/main/Host/CLI                                      | architecture docs                  |

## Domain scope and high-risk cross-products

| Domain                        | Include?            | Why it can change behavior                                                            | Primary sources                     |
| ----------------------------- | ------------------- | ------------------------------------------------------------------------------------- | ----------------------------------- |
| Conversation/session behavior | yes                 | `/goal` originally creates, updates, or queues goals                                  | conversation protocol + goal matrix |
| UI shell/locale/mobile        | yes                 | Toasts, input retention, and cross-client consistency all live in the shared composer | `DESIGN.md` + UI i18n               |
| Permission/collaboration mode | yes                 | `config.mode=plan` is the authoritative state for this guard                          | V4 snapshot/config                  |
| Remote/replay delivery        | representative only | Terminal behavior is identical; delivery protocols must not be rewritten              | message flow                        |

High-risk cross-products: Plan × goal alias may create bypasses; Plan × draft promotion may erroneously create empty sessions; Plan × composer cleanup may lose rejected input. All three are adjudicated before UI admission.

## Concept map and state owners

| Concept               | Why it matters                                       | Source / owner                                                                |
| --------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------- |
| collaboration mode    | Determines whether the Plan guard hits               | CLI projection `snapshot.config.mode`; mirrored by draft config during drafts |
| visible slash command | Distinguishes goal control intent from ordinary text | `parseV4VisibleSlashCommand`                                                  |
| command dispatch      | Entry point for any goal/session side effects        | `SessionPane.dispatchSendTextAfterConfig`                                     |
| composer draft        | Must be retained when rejected                       | `ConversationComposer` + Lexical editor/draft store                           |
| toast copy            | Cross-client, bilingual prompts                      | UI i18n + shared toast component                                              |

```text
composer submit
  -> parse visible slash command
  -> read effective collaboration mode
  -> mode=plan AND command=goal-control
       |-- yes -> toast -> return blocked -> keep editor/draft -> no V4 command
       `-- no  -> existing config barrier -> V4 command -> ACK/projection

desktop-continuous --------\
                             +-> shared SessionPane guard -> existing Host/CLI
web-remote-replayable -----/
```

## Dimensions and candidate combinations

| Dimension           | Values / equivalence classes               | Include?       | Reason                                     |
| ------------------- | ------------------------------------------ | -------------- | ------------------------------------------ |
| collaboration mode  | plan / non-plan                            | yes            | Determines guard                           |
| input intent        | goal-control / compact / text              | yes            | Distinguishes side effects                 |
| session surface     | draft/prewarm / existing session           | yes            | Prevents draft promotion creating sessions |
| client mode         | desktop-continuous / web-remote-replayable | representative | Shared UI effect identical                 |
| attachments/context | none / present                             | yes            | Present means not a slash command          |

| Candidate ID | State    | Event                                            | Target/surface | Expected guard/effect                              | Status                          |
| ------------ | -------- | ------------------------------------------------ | -------------- | -------------------------------------------------- | ------------------------------- |
| PG01         | plan     | submit `/goal` or `/goal <content>`              | composer       | Toast; return blocked; retain input; zero commands | accepted                        |
| PG02         | non-plan | submit goal command                              | composer       | Follow set/update/queue semantics                  | accepted                        |
| PG03         | plan     | submit ordinary text or `/compact`               | composer       | Follow existing send/compact semantics             | pruned from change              |
| PG04         | plan     | submit goal-looking text with attachment/context | composer       | Parser returns ordinary text, follows `sendText`   | pruned by command applicability |
| PG05         | plan     | submit goal alias                                | composer       | Equivalent to PG01, cannot bypass guard            | accepted                        |

## Pruning decisions and unresolved questions

| Decision ID | Pruned combinations                                    | Guard/invariant                   | Product reason                                        | Representative coverage         |
| ----------- | ------------------------------------------------------ | --------------------------------- | ----------------------------------------------------- | ------------------------------- |
| PG-P01      | Desktop/mobile each repeating business terminal states | shared UI admission               | Delivery profiles do not change local composer guards | PG01 + shared component test    |
| PG-P02      | All goal alias permutations                            | parser equivalence                | Take only `/goal` and one alias as representatives    | parser/SessionPane focused test |
| PG-P03      | Queue/running/completed permutations                   | Plan guard occurs before dispatch | Runtime phase no longer affects results               | PG01                            |

No unresolved product questions.

## Accepted case list and coverage handoff

| Case ID | Setup                                                                               | Action                    | Assertions                                                                                                                         | Evidence layers                        | Status   |
| ------- | ----------------------------------------------------------------------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | -------- |
| PG01    | V4 snapshot or draft effective mode is `plan`, composer holds `/goal` original text | Press Enter or click Send | Toast copy correct; `sendGoalCommand`/`resumeGoal`/`createSession` none dispatched; editor not cleared; prompt history not written | UI + command mock + draft/editor state | covered  |
| PG02    | Mode is build/edit/yolo                                                             | Submit `/goal objective`  | Still dispatches `sendGoalCommand`                                                                                                 | command mock                           | existing |
| PG05    | Mode is plan                                                                        | Submit a goal alias       | Same as PG01                                                                                                                       | parser + command mock                  | covered  |

## Matrix backfill

| File                 | Change                                                                                   |
| -------------------- | ---------------------------------------------------------------------------------------- |
| case catalog         | Add PG01, and remove the old framing that `/goal` can update targets after EnterPlanMode |
| main coverage matrix | Add Plan × goal composer guard row                                                       |
| goal-specific matrix | Add Plan mode rejection item                                                             |

## E2E handoff notes

- Provider fixture: not needed; the product contract is zero provider requests.
- File-system fixture: not needed.
- Timing strategy: focused UI test; if later promoted to E2E, the manifest uses `providerRequestPolicy: none`.
- Docker preset: does not enter currently.
- Review risks: focus verification on draft/prewarm not being promoted, and the mobile shell reusing shared `SessionPane`.
