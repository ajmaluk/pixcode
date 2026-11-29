# Assistant Code Comment Cards

## Status

- This is Assistant Output `::code-comment{...}` Yes. PixCode Renderer parsing, displaying and read-only Code Review jumper functional specifications.
- This function is derived only UI, no new PixCode Protocol, session snapshot, relay, Host or Agent Runtime status.
- (i) Capability default closes; Desktop and cell phone `/remote` The workspace Bridge is visible and the normal Web Server entrance is kept closed. Keep the current original direction display on close, avoid Agent Output review but Renderer swallows it silently.

## Functional summary

| Fields          | Conclusions                                                                                                                                                                    |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Change Level    | presentation, validation, commit-effect                                                                                                                                        |
| Input           | In Sustained Textrow `::code-comment{...}`                                                                                                                                     |
| Output          | Text projection + turn-local Single-line code review card group                                                                                                                |
| Click Effects   | Open directly workspace-scoped `code-review` CodeViewer, locate rows and display read-only model reviews with existing comment styles; No file is required to be in Git change |
| Greyscale owner | Renderer Root capability `assistantCodeCommentCardsEnabled`Default `false`; Desktop and cell phone `/remote` Workspace Bridge `true`                                           |
| Restore         | Rebuild from original row text certainty, not perpetuate independent card status                                                                                               |
| Not involved.   | Existence check for card generation files, Assistant Preview Cards 1510 Quota, Compuser code-comment Draft, Git diff and history diff snapshot                                 |

## Directive contract

```text
::code-comment{title="[P1] Null pointer risk" body="user.id will still be accessed when user is empty" file="src/user.ts" start=42 end=45 priority=1}
```

- To be completed: `title`,`body`,`file`, trim after has to be empty.
- Optional: `start`,`end`,`priority`.
- `start` / `end` is 1-based positive integer; Just... `start` Time `end=start`;`end < start` Lines are not kept, but the comment card can still be displayed and located.
- `priority` Accept only `0`,`1`,`2`,`3`; Decline illicit values to no priority and do not discard the entire comment.
- For the time being, the other syntax correct parameters are ignored.
- Support single/double quotes, quotation marks and backslash transliteration, Unicode, spaces, Windows discs and UNC Path.
- Command syntax error, absence of required fields, or late Assistantrow entry `failed` Do not generate cards from time to time; The whole round of dedirectives is not removed from the text to avoid the silent loss of earlier comments.
- fenced code, inline code, HTML code/pre . The example is not used as a true command.

## Text projection and card attribution

```text
raw assistant text rows
        |
        +--> projection per row --> visible Markdown (complete and valid directive deleted)
        |
        `--> merge whole turn text --> comments[]
                                      |
                                      `--> latest terminal assistant text row
                                           complete / interrupted
```

- When the greyscale is open, the whole direction is valid without entering the body Markdown; Deletes the whole line when a line is taken up and replaces it with a space when it is connected.
- # Still closing the tail # `::code-comment{` (b) To be hidden from the body; Just... `complete` / `interrupted` It's the final form of the card. `failed` The content that is still illegal, i.e., is returned to the ordinary text.
- Only if the unclosed content remains the prefix of the valid parameter; If missing `}` , the output is then followed by the normal text, the parameter format is clearly corrupted, or the protocol is in the code example, and the original text is retained to avoid the model abnormal output swallowing the subsequent answer.
- The card is only on the same last final Assistant text row: during the flow, even if the command is closed, only the text projection is updated and the card is not generated earlier; `complete` / `interrupted` This is a one-time re-establishment of all legal cards. End of unclosed stream, `failed`, non-tailrows don't show. Turns out the whole body of the wheel closes the directive projection and restores the original.
- The cards are arranged in the order in which they appear in the body and do not follow the reverse order rule of Assistant Preview Cards.
- Default folding, with a single display of all comments after clicking on the title line; A maximum of 50 projects in a single round, more than which are not displayed.
- Do Not Call `fileChanges`,`fileService.checkFilesExist`. The target file is only read by Preview Pane via the current workspace service after clicking.
- Copying the conversation search only uses the visible body and cannot hit or copy the hidden commandive original syntax; The first edition does not exist only in the card or Review comment area title/body \_Other Organiser

## Greyscale Semantic

| Switches         | Text                                                 | Card        | Reason                                                                                              |
| ---------------- | ---------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------- |
| `false`(Default) | Keep the current original direction                  | Do Not Show | Disktop compatible with started and still possible output Agent♪ To avoid the silence of comments ♪ |
| `true`           | Hide complete command; # The flow of the half-wind # | Show        | Greyscale users get structured review experience                                                    |

If the subsequent request is to "don't show the original direction at any time when it's off", the same power switch must be allowed to control the direct output requirements of the Desktop context; Hide uncontrollable only in Renderer Agent The output is not safe.

Cell phone. `/remote` There is an external play with token/WebSocket Two workspace bridge assembly paths, both of which have to be visibly opened; Normal Web Server and non-carrying session text home-only The entry is kept closed by default. The switch controls only Renderer's derivative display of the same persistent Assistantrow, without entering Host, Relay, Snapshot, or changing it. `web-remote-replayable` Restore semantics.

## Card Interface

```text
┌──────────────────────────────────────────────┐
│ [>] 4 comments │
├──────────────────────────────────────────────┤
│Collapsed by default, click the title row to expand │
└──────────────────────────────────────────────┘
```

- Harmonize outer layers with Git status cards `bg-card border-border rounded-xl shadow-none`; Synchronising folder `bg-hover`.
- Number of localized comments used at top (e.g. `2 comments` / `2 comments`) with the headings of the "Code Review" and the number of paragraphs no longer shown separately; Default Display `>`, click the heading line to expand all comments and replace them with a downward direction.
- Each card can only take one line: `priority → title → path:range`, does not display right arrows; The super long headings and paths are cut off in their own segments, using the normal UI sans font, and not the same wide font.
- Expand List Use `border-t border-border`; Every one by the outer layer. `bg-background/50` Base and inner layers `hover:bg-hover/30` Click on the line composition to maintain a background superheavy relationship with the Git file line. There is no additional dividing line between rows.
- The card is not available Assistant text presentation `body`, avoid a mix of review of the body and conventional answers; `body` Only open `code-review` CodeViewer is then displayed in the current code comment style.
- The card text is visible to allow selection. (b) Drag-formulated same card text constituencies do not trigger navigation; Click on the blanks, clicks that do not form the constituency, and keyboards Enter/Space Still opening the review.
- `code-review` This is where the time comes from, the title, the scope, the body. Renderer-local source; The CodeViewer comment box shows only the scope of the line with the user's comment, and the body. title/priority Continue to be presented by the card. Do not write to Git, session snapshot or Company company story.
- P0-P3 Using text Budge, colour is used only as an aid and cannot be the only source of information.
- If title is already the same `[P0]`…`[P3]` At the beginning, the duplicate prefix is removed from the presentation and the original data remain unchanged.
- Row-wide clickable and support keyboard Enter/Space; Cellular narrow screens remain single-lined, maintaining a tight review list through segmenting rather than line-shifting.
- The cards are rendered separately from Assistant Preview Cards and do not share the maximum number, file verification and click diversion.

## Code Review Source and Navigator

Click to produce Renderer-local `CodeViewerSource`; Do Not Add Top Layer side-pane Type:

```ts
interface CodeReviewAnchor {
  requestId: string;
  title: string;
  body: string;
  priority?: 0 | 1 | 2 | 3;
  startLine?: number;
  endLine?: number;
}

interface CodeReviewCodeViewerSource extends CodeViewerWorkspaceScope {
  type: "code-review";
  title: string;
  path: string;
  review: CodeReviewAnchor;
}
```

```text
card click
  -> Construct CodeReviewCodeViewerSource (path + workspace scope + review)
  -> openCodeViewerSidePane()
  -> Preview Pane uses workspace-scoped fileService.readTextFile()
  -> Legal line range: reuse CodeViewer selectedLines + CommentAnnotation
  -> requestId changes: scroll to target row
  -> No line number or out of bounds: display the same read-only comment style at the top of the code area
```

- Directive file path is still solved by card builder to absolute path in workspace; `workspacePath` Used for file reading and display, tab isolated `workspaceKey = workspaceIdentity?.trim() || workspacePath`.
- `code-review` Tab key use `workspaceKey + code-review + path`, do not contain `requestId`: another comment in the same document returns the same tab and updates the anchor; Normal `file` Tab with `code-review` Tab stays separate.
- Legitimate line number and range in file: Highlight `startLine...endLine`, display existing after line closes `CommentAnnotation`; The comments continue to roll with the code. `requestId` The vertical scrolling is adjusted when changes occur, so that the comments are located below the visual area and next to it, while maintaining the current horizontal rolling position.
- No line numbers: Open the file and display the same read-only comment box at the top of the code area without forging line numbers or highlighting.
- Line numbers exceed the scope of the document: the document is still open and comments are displayed at the top, without falsifying the highlights and suggesting that the target line does not exist.
- File does not exist: Follow Preview Pane workspace-scoped Read error; Do not refresh Git, do not retreat to Git Review.
- Markdown/HTML Yes. `code-review` Display the source code under the mode; binary/too-large File follows Preview Pane with an error status.
- Model reviews are sent to CodeViewer only as temporary read-only data in the source; Do Not Read or Write `useCodeCommentPreviewStore`, does not provide gutter, box, add or delete comments interactively.
- Desktop local/remote And the phone. `/remote` Shared existing code-viewer side pane / overlay; Two mobile phones workspace Bridge Root to open capability as prominently as Desktop. Remote carried by source `workspaceIdentity`,`workspaceRemoteSessionId` Choose the right workspace service, delivery/replayable The status doesn't change. The normal Web Server portal continues to use the Capability default `false`.

## UI Surface Matrix

| scene           | UI entrance                                        | Show yourself                         | gating                                                                                           | Click/Submit                                    | State of Authority            | Mode Boundary                                               | We have to quarantine.                                             |
| --------------- | -------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------- | ----------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------ |
| Assistant text  | `AssistantTextRowView` / `MessageResponse`         | A pure projection of the original row | legalise feauflag+directive                                                                      | None                                            | session row text              | Rebuild with mobile replayable rules                        | Do Not Modify row/snapshot                                         |
| Review of cards | `AssistantCodeCommentCards`                        | turn-local Generating Model           | Most technical row (complete / interrupted), 50 caps                                             | Open `CodeReviewCodeViewerSource`               | No Independence Endurance     | Cell phones are available. side-pane overlay                | No preview of files, no copy                                       |
| Code Review     | `PreviewPane` / `CodeViewer` / `CommentAnnotation` | source.review +workspace file content | Workspace scope + file reading; The scope of the proceedings is determined by the actual content | Reuse code-viewer tab, update anchor and scroll | workspace-scoped File Service | local/remote Service Injecting Different, UI Semantics Same | Not read and write Git, not create Composer comment, not workspace |

## Impact briefing

| Rank           | Relations                                 | Conclusions                                                                                                                |
| -------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| must-inspect   | raw Assistant rows -> Markdown projection | Directive deletions cannot be destroyed GFM, flux tolerance error, copying and searching                                   |
| must-inspect   | turn projection -> code-comment cards     | (a) A presentation on the top of the last term; Fluid only hides unclosed tails, cold resume certainty reconstruction      |
| must-inspect   | card click -> Code Review source          | The same navigational services are the same for source key, workspace service, read-only comment fit and line positioning. |
| should-inspect | Desktop context prompt                    | The greyscale can still be outputd when closed, not deleted silently                                                       |
| conditional    | remote/mobile                             | Reuse workspace-scoped File Service and existing code-viewer Overlay, no change recoverable                                |
| invariant-only | Composer code comments                    | User-View Agent It's a code review. store/event Unused, Unmodified                                                         |
| invariant-only | Assistant Preview Cards                   | Do Not Call fileChanges/stat, does not share 15 ~10 quotas; code-comment Read the target file after clicking               |

The current tool environment does not have coder and impact analysis is evidenced by the use of feature gramph statements, precise source callers and focused testes; Updates the pattern code visions after it is achieved and runs the full map verification.

## Examples and cutters

| ID    | Setup                                                                                                                                                                               | Action                                   | Assertions                                                                                                                                                                                                                                                                         | Status   |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| ACC01 | Switch on, complete turn with two valid direct                                                                                                                                      | Rendering and Boxing Card Text           | (b) The original syntax is not available in the body; The card is presented in one line in the proper order. priority/title/path/range, do not show body; Text is optional and the box is selected without triggering the navigation                                               | accepted |
| ACC02 | There are target files and legal lines in the workspace                                                                                                                             | Click on the card                        | Open `code-review` CodeViewer, Highlight and Scroll Target Range; Read-only displays with existing comment styles; No interactive addition/deletion without writing                                                                                                                | accepted |
| ACC03 | Switch off                                                                                                                                                                          | Rendering the same text                  | Do not display cards, original direction maintain status quo                                                                                                                                                                                                                       | accepted |
| ACC04 | semi-directive, complete, interrupted, failed                                                                                                                                       | Propulsion status                        | (b) Fluid semi-spills; No card during flow; complete/interrupted I'm not gonna get a card until I get it. Faired Round and Illegal Final Restoration Body                                                                                                                          | accepted |
| ACC05 | Enduring History                                                                                                                                                                    | cold resume/Virtual Line Reset           | Rebuilds the same text and card from row text without adding RPC                                                                                                                                                                                                                   | accepted |
| ACC06 | No Git changes, no line numbers, line numbers crossed borders, documents do not exist, or multiple comments in the same document                                                    | Click                                    | Git state does not affect the opening; (b) Showing only read comments at the top when no line number/crossing the border and showing signs across the border; Missing files display reading errors; Reuse with File code-review tab and update anchors without switching workspace | accepted |
| ACC07 | Desktop Host has sustained the finalization of legal direction, turn, cell phone through external play or token/WebSocket `/remote` Bridge hydration, switch local/remote workspace | View the same turn and click on the card | Two cell phones, Bridge Root, are on. The text does not disclose the original direction, and the card is consistent with the Desktop certainty; Workspace toggle and keep the navigation on `workspaceIdentity` / `remoteSessionId`; Normal Web Server entrance remains closed.    | accepted |

Cuts: no first edition of Git diff or history diff snapshot; No, I don't. desktop/web/mobile With all priority/path/source (a) Make a complete arrangement; Windows/UNC Path overwrited by Focused Tests, Desktop local as the first window E2E Representative. E2E Fixture simply prepares a real/lost workspace code file, does not require Git changes, and does not require a file existential check at the card generation stage.

## Mainly achieved documents

- `packages/ui/src/lib/assistantDirectiveParser.ts`
- `packages/ui/src/lib/assistantCodeComment.ts`
- `packages/ui/src/AssistantCodeCommentFeatureProvider.tsx`
- `packages/ui/src/AssistantCodeCommentCards.tsx`
- `packages/ui/src/lib/codeViewer.ts`
- `packages/ui/src/lib/workspaceSidePane.ts`
- `packages/ui/src/PreviewPane.tsx`
- `packages/ui/src/previewPaneCodeReview.ts`
- `packages/ui/src/previewPaneContent.tsx`
- `packages/ui/src/previewPaneCodeContent.tsx`
- `packages/ui/src/components/ui/code-viewer.tsx`
- `packages/ui/src/v4/ConversationRowView.tsx`
- `packages/ui/src/v4/ConversationTurnGroup.tsx`
- `packages/ui/src/v4/conversationRowContext.ts`
- `packages/ui/src/v4/SessionPane.tsx`
- `packages/ui/src/App.tsx` and app-shell Delete the old Git navigation callback wring
