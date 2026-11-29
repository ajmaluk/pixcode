# Mention Editor Selection and Markdown Contract

## Causes and scope

PromptMentNode was originally in TextNode DOM Insert First img/svg, at the same time getTextContent returns canonical Markdown. Lexical firstChild The actual text could not be found, and the length of the electoral constituency is not consistent with the text display, resulting in the selection of the internal constituency and browser fork at the fully selected end point at the Imention.

LexicChatInput, which is shared between the main Composer (including the editorial state) and the editor in the message line (the line editor will be incorporated into the coposer editor's editorial position. See [Composer Edit State](composer-edit-mode.md) This is the first time that the government has been able to do so.)

## Contracts

```text
Lexical state
  +-- __text / DOM text -> display, cursor, native selection
  +-- markdown -> independent serialization -> onChange / send / draft / clipboard
  +-- Icon -> CSS decoration, no DOM text node added
```

- Retain text Node token atom editor syntax; DOM Text must be fully consistent with \_\_text, and the icon is not replaced by a text node if it moves by step.
- getTextContent returns the display text; Markdown Sequenced Visible Read mention.markdown.
- The ordinary text is intercepted by constituency; The text output that actually intersects with the constituency is complete canonical, cutting to remove the same atomic range. The folding of electoral constituencies does not overlap with only contact token borders.
- The entire output retains the existing double-line, LineBreak single-line and blank syntax; The selection output retains the paragraph separation rule for Lexical RangeSelection. External getText/getMarkdown, onChange Continue output canonical Markdown.
- Copy, cut and register on the public editor level, independently of whether the candidate panel is enabled or not; Clipboard writes to consume the event and keep the constituency when it is dropped wrong to avoid falling into default CUT Delete content.
- JSON type/version/markdown/mentionId/data Compatibility; Normalizes the display text when importing the old text. Canonical does not rewrite it.
- Do not change pure text pasting, sending protocol, draft owner/key, workspaceIdentity or remote session identification.
- Desktop desktop-continuous With a cell phone. web-remote-replayable Following their respective links; This change only occurs in the editor layer before submission.

## Example accepted

| ID      | Settings/Actions                                                                     | It must be asserted.                                                                                   |
| ------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| MSEL-01 | Pure text, first/central/tail/sole/neighborment, all keys selected for real platform | DOM (a) The electoral districts are not folded and complete; Replace non-removable after all selection |
| MSEL-02 | Delete, Undo After All Selection                                                     | (a) The editor is empty; Undo canonical and tags                                                       |
| MSEL-03 | Reverse selected constituencies, copy and cut                                        | Normal Text Intercepts Accurate, Imention Atomic Output, Cut Ranges Same to Output                     |
| MSEL-04 | Old JSON, multiple paragraphs, Unicode, icon failed                                  | Shows the correct length, canonical without loss, icon to update to keep text nodes                    |
| MSEL-05 | Prefill Input with Option+ArrowRight                                                 | Label retention, normal addition body                                                                  |

Priority Extension already exists chat-input-mention-navigation E2E. Single-validation Serialization and Clipboard command, real browser validates original self-action and editing effects, not just dispatchCommand returns the true as adopted.

Representative Group Overrides Desktop macOS With Chromium; Windows/Linux Ctrl+A, cell phone length by full selection and WebKit must record the authentication status separately, without posing the Chromium results as a complete cover across the platform. There is no need to develop provider, operational queues or network failure combinations because the repairs do not change the submission and restoration of the boundary.

## 2026-09-04 Validation records

- Before change: Desktop Native Cmd+A E2E It's... leading/trailing/only/adjacent Four failed, pure text and middle passed; The nodes are clearly measured. getTextContent returns the link instead of the label.
- Revised: 7 focused files totalling 53 passed (node, serialization, clipboard, trial prefill, history, trigger word, slash payload); Where the icon step failed to keep the text and the single measure of the original constituency independently again.
- Desktop macOS / Chromium 146: chat-input-mention-navigation All 10 adopted. artifact:`desktop-e2e-20260904072116235-p84305-52c75b5dcb36d31a`. Final recheck recreated desktop, reused task successfully constructed and source code unmodified Agent The product.
- Screenshot:`packages/desktop/.e2e-artifacts/mention-selection/native-select-all.png`, the screenshot review confirms that the document icon is normal with all selected highlights.
- `pnpm typecheck`,`pnpm --filter @pixcode/desktop typecheck:e2e`,`pnpm lint`, transfer cover adit; Int no new alarms have been added to the file for the existing 42 Warnings/0 errors warehouse.
- Test environment record: typecheck will emit to out/host, cannot build parallels with the Disktop bookle, otherwise overwrite Host bookle leads to startup failure. Final certification is carried out sequentially. The first-time pure text setup uses a step-by-step focus, which leads to a full page selection, which has been changed to a real click and an affirmation of the input box focus; There is no relaxation of the constituency ' s assertion.
- Evidence to be completed for the platform: Windows/Linux Ctrl+A, cell phone Web touch screen long press, WebKit, light theme and editorial independence in message line E2E. Sharing achieves compatibility with agreements, but not this time macOS The main input box evidence pretends to be these scenes are already known.

## E2E Lifecycle (local, no Docker)

Under 2026-09-04 user authorization for review by angent: to be available MSEL-01/02/03 8 original interactive regressions are independent `conversation-session-mention-selection` No increase in product behaviour. Original Top Layer spec reserved MSEL-05 Use of examples of adjacent navigation to avoid duplication of implementation.

- Pending:`packages/desktop/test/e2e/conversation-session/manual-review/pending/conversation-session-mention-selection.test.ts`.
- Canonical target:`packages/desktop/test/e2e/conversation-session/composer/conversation-session-mention-selection.test.ts`.
- Provider Contracts:`providerRequestPolicy: none`, case-local Free and requests are empty; After each example, it is asserted that the number of provider requests has not increased.
- Validation order: Pending visible replay + screenshot review fixure check promotion dry run/apply ♪ Formal visible common+case play ♪ default replay.
- Docker authentication or admission is not performed this time; Unquantified cross-platform items continue to be retained.

### Lifecle results

- User authorization angent to review this example; Checking files icons, text and original all highlighted is normal for pending screenshots.
- Pending Apparel Common+case replay: 8/8 passed, artifact `desktop-e2e-20260904073617029-p6123-ff5d77593b0c1dc3`; provider/runtime Capture records zero.
- Fixture check, protocol dry run, apply pass with service pass. Official spec:`packages/desktop/test/e2e/conversation-session/composer/conversation-session-mention-selection.test.ts`.
- Formal Visible Common+case replay: 8/8 passed, article `desktop-e2e-20260904-073716-750`, prove not dependent on legacy policy fixure.
- Default replay: two specs of 10/10 passed, artifact `desktop-e2e-20260904-073755-068`, which contains the return of 8 items after migration with 2 items of navigation retained at the top.
- This round only moves to test attributions and adds hard assertions without provider requests, without modifying product codes. Docker is not running, and don't do Docker admission; No expansion of previous cross-platform coverage.
- Lifeccle: E2E typecheck, root typecheck, Lint (existing 42 warnings/ 0 errors) and review cover adit are all passed.
