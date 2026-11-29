# Composer Prompt History

## Feature/change summary

| Field                 | Value                                                                                                                              |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Change                | Composer only filters the same continuous history as the previous one when submitting the text; `↑/↓` Continue reading history     |
| User-visible surfaces | Disktop / Web Common V4 conversion                                                                                                 |
| Existing docs         | `docs/v4-refactor/m5-composer-parity.md`,`docs/conversation-session-case-catalog.md`                                               |
| Existing code owners  | `packages/ui/src/lib/promptHistory.ts`,`packages/ui/src/lib/promptHistoryStorage.ts`,`packages/ui/src/v4/ConversationComposer.tsx` |
| Out of scope          | Global weight, old data migration, historical capacity and workspace key change, protocol/Agent/relay Status                       |

## Clarification log

| Round | Question                                              | User answer                 | Boundary fixed                                                                                                 | Follow-up needed |
| ----- | ----------------------------------------------------- | --------------------------- | -------------------------------------------------------------------------------------------------------------- | ---------------- |
| 1     | Repeated or duplicated across the board.              | Filter only continuous      | `A,A` (a) Only one; `A,B,A` Keep All                                                                           | no               |
| 1     | How to get back together before it's equal            | Just remove the last space. | Compare only `trim()` and the complete text thereafter; Internal blanks, line breaks and case still make sense | no               |
| 1     | Whether to clear duplicates while reading old history | No need to clean up.        | Read path does not read to re-route; Keep the order of the duplicate items that are already in history         | no               |

## Boundary decisions

| Boundary            | Decision                                                                                     | Includes                                           | Excludes / prunes                                             | Source        |
| ------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------- | ------------- |
| Write to Heavy      | New entry in the current last `trim()` After the exact same skips the add and write disk     | Same submission, only blanks at the end            | Inconsistent repetition                                       | user          |
| Text equivalent     | Just go to the end blank.                                                                    | `" A "` and `"A"` Same                             | Internal whitespace folding, case folding, Unicode redrafting | user          |
| Read Compatibility  | Not in read path.                                                                            | Original order and duplicate entries of old arrays | Migration/full cleaning                                       | user          |
| Navigator takeover. | Follow the status quo: take over when empty input or a historical browsing has entered `↑/↓` | Single/ Multiline Composer                         | Override normal cursor up when non-empty drafts               | existing code |
| Failed Rollback     | Following the status quo: Sending failed without adding history                              | send reject/failure                                | Leave the failed text in history.                             | existing code |

## Domain scope and high-risk cross-products

| Domain                  | Include?       | Why it can change behavior                                                                           | Primary sources                                   |
| ----------------------- | -------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Conversation composer   | yes            | Submitted and `↑/↓` Both in shared common position                                                   | `ConversationComposer.tsx`,`LexicalChatInput.tsx` |
| Renderer persistence    | yes            | History is renderer. `localStorage` Status                                                           | `promptHistoryStorage.ts`                         |
| Desktop/Web client mode | representative | Reuse the same UI logic for both ends; This function is not entered continuous/replayable Data Chain | `docs/architecture/message-flow.md`               |
| Agent/protocol/queue    | no             | History writing without change has been submitted                                                    | `docs/conversation-protocol-declaration.md`       |

High-risk combinations are reduced as follows: a successful/failed delivery affects the preservation of a new history; Continuous/inconsistent duplication will have an impact on the addition; The old storage duplicate item only affects the reading result. `desktop-continuous` and `web-remote-replayable`, session case, protocol, queue, theme and locale do not change pure renderer to re-result, so each reservation shares the realization representative and does not rank in full.

## Concept map and state owners

```text
composer submit
  -> read per-workspace localStorage snapshot
  -> trim submitted text
  -> compare with last entry only
     |-- same      -> send command; history/storage unchanged
     `-- different -> append (max 30) -> persist -> send command
                                      `-> send failed: compare-and-rollback

empty composer / history-browsing state
  -> ArrowUp / ArrowDown
  -> PromptHistoryPlugin
  -> replace Lexical editor text
```

| State / fact             | Authority                                                     | Mirrors / caches                                 | Evidence                                    |
| ------------------------ | ------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------- |
| Prompt history entries   | Browser `localStorage` for the current existing workspace key | `ConversationComposer.promptHistory` React state | stored JSON + composer `promptHistory` prop |
| Current navigation index | `PromptHistoryPlugin` ref                                     | none                                             | focused navigation unit behavior            |
| Submitted text           | Lexical/composer draft until command accepted                 | `textRef`                                        | `onSendText` call                           |

## Dimensions and candidate combinations

| Candidate ID | Stored history       | Submitted text / event            | Expected guard/effect                                      | Status   |
| ------------ | -------------------- | --------------------------------- | ---------------------------------------------------------- | -------- |
| PH01         | `["A"]`              | send `" A "`                      | After trim equals the last; No add, no write               | accepted |
| PH02         | `["A", "B"]`         | send `"A"`                        | Only the last one. `B`; Add to `["A","B","A"]`             | accepted |
| PH03         | `["A B"]`            | send `"A  B"`                     | Internal gaps vary; Normal Add                             | accepted |
| PH04         | Old data `["A","A"]` | read / mount                      | Return two without reading to heavy                        | accepted |
| PH05         | `["A"]`              | send `"A"` Failed                 | No history written, no rollbacks, no history changed.      | accepted |
| PH06         | `["A"]`              | Non-empty multi-line draft by `↑` | Existing Guard Keep cursor Navigator, Do Not Enter History | pruned   |

## Pruning decisions and unresolved questions

| Decision ID | Pruned combinations                        | Guard/invariant                                  | Product reason                            | Representative coverage                |
| ----------- | ------------------------------------------ | ------------------------------------------------ | ----------------------------------------- | -------------------------------------- |
| PHD01       | provider/model/session Case x Heavy        | Go to renderer pure function done before command | Does not affect the comparison results    | PH01-PH05                              |
| PHD02       | desktop continuous × mobile replayable     | History does not enter                           | Re-use both ends                          | PH01                                   |
| PHD03       | non-empty drafts `↑/↓` History takes over. | `currentIndex === null && text.length > 0`       | Do not disrupt multiline cursor movements | Yes, I do. `PromptHistoryPlugin` guard |

No problem solved: none.

## Accepted cases and coverage handoff

| Case ID | Setup                                       | Action                                  | Assertions                                                                               | Evidence layers               | Status       |
| ------- | ------------------------------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------- | ----------------------------- | ------------ |
| PH01    | Most recent history `A`                     | Submit blanks on the tailband `" A "`   | Photo by Flickr user command. There's still only history. `A`; Do not call story writing | UI integration + localStorage | focused test |
| PH02    | History as `A,B`                            | Resubmission `A`                        | History as `A,B,A`; Keep reading order unconsistent repetitions                          | pure function + localStorage  | focused test |
| PH03    | Most recent history `A B`                   | Submit `A  B`                           | Both are retained.                                                                       | pure function                 | focused test |
| PH04    | localStorage Include continuous repetitions | Read History                            | Return original duplicate order, do not move the writing disk                            | localStorage                  | focused test |
| PH05    | Most recent history `A`                     | Duplicate Submission `A` Sending failed | It's a history that doesn't produce a compensation disk.                                 | UI integration + localStorage | focused test |

Matrix backfill:`docs/conversation-session-case-catalog.md` Add `PH` Groups; `docs/testing/conversation-session-e2e-coverage-matrix.md` Registration UI/storage Automation. This change does not require a request for a provider, protocol and visual change, and no new play fixture is required; If you follow up, WDIO, can be declared `providerRequestPolicy: "none"`.
