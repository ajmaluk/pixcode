# Conversation Query Navigator

V4 conversion queary navigator is a compact jump on the left of the chat time line. It's not a scroll-minimap, which is mapped at the height of the real message, but a small cross-port that is stacked evenly by the order in which the user can see the query. The directory must cover all users in the current active branch Query: the front frame continues to use a lined line line line snapshot, longer screens are available and already passed when the already existing Query: `rows/range` Read-only page completes the rows, and then produces a directory from the renderer program. It does not add a second session fact, replayable Queue, relay or mine status.

```text
CLI full projection
  -> bounded v4 snapshot.rows tail
  -> navigator-visible renderer
       -> rows/range(200 rows/page) until firstRowId
       -> epoch/cursor validation
       -> one projection merge
  -> buildConversationTurnRenderUnits(full rows)
  -> ConversationTimeline virtualizer
       |-> message column
       |-> left compact query rail virtualizer
             one item: one UserInputRow(origin=realUser)
             hover/focus: that user query + owning turn assistant excerpt
             click: mount unitIndex -> align exact rowId
```

## Changes in boundary and confirmation records

| Decision-making         | Product syntax                                                                                                                                                                                                                  |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Navigation Particleity  | Every timeline visible `UserInputRow(origin=realUser)` (b) Independent projects; Normal query with accepted steer/guide Equivalent                                                                                              |
| Same project turn       | Initial Query, Guide 1, Guide 2 can be shared `turnId` / `unitIndex`# But it has to be different `rowId` Navigator and Droppoint                                                                                                |
| Tooltip                 | The first paragraph shows the article user query; The second paragraph follows a summary of an ansistant text or run-in/empty fallback; Do not spell tool, reassoning, subagent or marker text                                  |
| Queue Boundary          | Entering still pending Queue does not have timeline row/anchor, does not enter navigation; Consumption and projection of visible real userrow before entering                                                                   |
| Full Directory          | 2026-07-24 user confirmation: The directory cannot cover only the current tail window; You must complete all the current active branches until `window[0].rowId === firstRowId`                                                 |
| Virtual                 | The complete directory only contains buttons in the rail view and overscan; `data-item-count` This means the full number of querys. DOM Button numbers are no longer equal to total directories                                 |
| Multi-Eternity Boundary | Together with our remote capable `rows/range` Read-only query; Do Not Add Crosser FIFO, snapshot fields or restoration; `conversation < 864px` Unrequested, wide screen tail detect forward detection when less than two querys |
| Composer, hit.          | rail remains transparent when left-handed on sticky company hover/click; Composer cock transparency shell is not allowed to intercept events, and the actual coposer content is interactive                                     |

## Scope

- Navigator does not measure the geometric distance of the pane from the main input column through JavaScript; Quick pane, split screens and cell phones `/remote` The ultimate hidden and dominant position CSS - I'm in charge. Enderer only observes whether the container is identical or not `864px` Data loading threshold to avoid invisible ranil triggers high-cost complete historical recharge.
- Only 2 or more navigable querys with a name `conversation` Packaging width reached `864px`, which is displayed; Less than `864px` Time CSS Hide. Reuses the same threshold to suspend directory calculations without maintaining pixel-wide status.
- Each strip means one visible `UserInputRow(origin=realUser)`; The same. `ConversationTurnRenderUnit` Multiple within steer/guide query builds separate items.
- marker-only It's... `timelineOnly` unit v1 do not enter minimap, avoid compact/fork/goal Bundary was misinterpreted as a round of conversations between users and assistants.
- Navigator reaches `864px` And snapshot detects full and effective branches in the backstage at an earlier time; Full history reaches 2 navigable query to merge and display directories once and only once, scanned to the starting point but not permanently detected rows. Directory Tags during Completion `aria-busy=true`; After success, must show full amount query, keep the current window when failure and wait for new cursor/High-profile re-testing opportunity, not entering the status of reviewer.

## Data Boundary

Navigator is still only consuming. `buildConversationTurnRenderUnits(rows)`, but the directory will allow for the same `ConversationProjectionStore` Through existing `rows/range` Plus:

- `visibleUserInputs` Medium `origin=realUser` Each line provides a navigation item and a summary of the questions.
- `assistantTextRows` Following the old logic, provide a summary of the assistant 's response from the produc turn '; The same turn multiple query item can share this ansistant summary.
- `rowId` It's query's precision. DOM (a) anchorages; `unitIndex` Only to mount a virtual turn.
- `isRunning` Just stress the last of running unit real user query.
- The body of the tool, reasing, subagent, compact marker does not enter the hover summary.
- Full patch `rowsRangeMaxLimit` Page break, one time before all requests are successful, avoid triggers per page `buildConversationTurnRenderUnits` And the virtualizer is rebuilt.
- If during the play-off, `logEpoch` Change, first line Cursor by snapshot/resync Rewrite, whole batch is abandoned, and the revival of old branches is forbidden.
- Full Directory Detection Return `hydrated / not-enough-queries / retryable-failure / stale` (b) Distinction of results; `hydrated` and `not-enough-queries` Press `sessionId + logEpoch` It's the end of the world. It's normal. `loadOlder` Change the start of the line of the renderer cannot trigger a double scan. Suspended failure at maximum `250ms / 1000ms` (a) Refrain from retrying twice; state don't write tags, wait for new snapshot/epoch Re-activate.

```text
desktop-continuous stream
  -> tail projection
  -> rows/range full hydration
  -> navigator items

web-remote-replayable restore
  -> tail projection
  -> same rows/range full hydration when wide navigator is visible
  -> navigator items
```

Both links share the same. CLI Projection with read-only query. Navigator does not perpetuate independent directories, does not shove the full amount of rows back into the wire snapshot, and does not restore or rewrite the minimap's history.

## Interaction

- Display when Hover or Keyboard Focus `HoverCard`: the first is the user query of this article, the second is the previous paragraphs of the article, which belong to the subject turn; Displays run-in/empty result scripts when there is no final text.
- When clicking, if row is mounted, press directly `rowId` Alignment; Call without mount `virtualizer.scrollToIndex(unitIndex, { align: "start" })`, follow-up animation frame `rowId` Precise alignment, do not retreat to the first query of the same turn.
- If user opens `prefers-reduced-motion: reduce`, click to use instant/auto Scrolling; Otherwise use smooth.
- The current display of real userrows near the top of the View is extrapolated to active query. By default, only through color/opacity expression, does not change the width or height of the bar.
- Do not use a bar position `getOffsetForIndex()` or the true scroll ratio, only with the Virtualizer visible window to judge the activity.
- hover/focus , the cross-bar temporarily takes over the visual focus and presents the "mountain" effect: the centre is the brightest, the adjacent 1-2 root is only decreasing by distance, and does not make a step-by-step gradient. mouseleave/blur After the mountain has disappeared, only the color status of the scroll event is retained.
- rail uses a fixed line high virtual scroll with only a replayable view and a small amount overscan; Timeline active query changes, rail uses public virtualizer API Scroll the corresponding directory entry into its own view.
- Animated only transform, opability, color or head, and support `motion-reduce:transition-none`.

### Cross entry (2026-11-02)

- When first displayed, history catalogue completed or new query caused the banner to be mounted, the strip is left `6px` fade to position, duration `180ms`, ease-out; Enter the same batch at the same time, without superimping a delay by the serial number of the directory.
- The entrance is for a cross-sectioned stand-alone display. button, vertically positioned, and the body layout remains intact; Continue to process active colours and hover/focus Peaks are shrunk.
- Mounted strip summaries, running, active, cover update not playback. Virtual list of newly mounted visual entries uses the same short entry field, without saving a second directory or a persistent query for animation.
- `prefers-reduced-motion: reduce` Shows the final state directly below. (a) The deep-seated theme follows the original linguistic colour; Cellular narrow screens follow the original hidden conditions. The time lines for page breaks, table of contents submission and jump are unchanged.

```text
query in the same projection → virtual item mounting → display layer left 6px / opacity 0
                                    → Home position after 180ms / opacity 1
Button hit area / vertical positioning ─────────────→ always stay in place
```

## Layout

- rail is fixed to the left side of the timeline view, using a compact equidistance longitudinal stick; Bar spacing does not change with the height of the message.
- rail's here. `conversation < 864px` Use of time `visibility + opacity + translateX` Hide, reach `864px` After faded and slipped back into place; Transition must be supported `prefers-reduced-motion`. Markdown forms cannot be reserved for rail while hidden `48px` Left side in position.
- Keep the width of the full interactive area of the rail `48px`; React does not measure geometry of the main input column and timeline, nor does it pass `ResizeObserver` Decides that the rail shell shall be mounted; ResizeObserver only provides full historical supplementation and cataloguing qualifications and does not participate in layouts.
- The stock of rail is owned by `ConversationTimeline` Centred vertically within the packaging. Each pane uses its own timeline container middle line, not press the whole app/window Altitude positioning.
- adjoining button Hit area must be consistent, not used CSS `gap` Leaves a gap to avoid the longitudinal slide of the mouse passing through the space area with the over state disconnected.
- Use of wide and transparent shell for sticky coposer cock `pointer-events:none`, only restore the actual content column `pointer-events:auto`; rail even vertically extending to the coposer must be kept over, forcus and click.
- The right status panel inline expands without changing the edge position of the left side of the rail. Railway does not participate in calculation of text column width and message height.
- do not use rawcolor; crossbars and length card token, e. g. `bg-popover`, `text-popover-foreground`,`border-popover-border`,`foreground-subtle/subtlest`.

## Testing

### Performance boundary (2026-10-29)

Full query directory, query-by-guide anchor, abstract, keyboard/hover, search and scroll memory to keep the original contract. This time tightens the existing ender calculation and observation boundary without modification rows/range, effective branch or cross-delivery agreement.

- (a) Directly reuse the same object on a rotating cache; Line reference comparisons cannot create Map for each round. No actual change in work security does not redistribute. Fluid frames are derived from the "History + Ender" partition of therows, grouping and materialize only (see `docs/ui/chat-virtual-scroll.md`"The cost per frame"Historical status and expiration date is still up to date.
- List member (%)realUser query rowId) are collected by the same division and remain the same as the grouping object at the same time; The registered query anchor is not valid as this object and the virtual window is disabled, and flow token does not trigger re-registration.
- The current geometric observation of query only takes effect for a directory that is eligible for display. Stop directory exclusive scans when hiding, sharing selections and less than two querys; Restores the display immediately by levelling the current text position and does not replay pixel changes during the hidden period.
- The text scrolls only the semantic changes of the active query. The unit index search of a directory cannot recreate the full directory at each scroll, Map; And turn more query with no user query marker/background Turn still following the original rule.
- Decrease scrolling DOM Query and temporary arrays; The text reisize, extension tools, flow height changes, prepend and virtual lines must be remounted and the real anchor must be read again, and no fixed delay or expired coordinates can be exchanged for performance.
- Empty searches do not maintain Caches on a Round-to-Wide basis and do not repeat empty results; Re-enter query to complete index loaded history. When the message is not prepared, the historical structure is not scanned and the message is collected.
- Masks optimization must be kept out, bottom-out full text, window mode, coposer hit-test And two themes. Only drawing changes with the same scene track and visual evidence are accepted, and closed masks are not used as repair.

```mermaid
flowchart LR
  rows [same authoritative rows projection] --> cached [history segments are reused by reference, only the tail wheel is counted]
  clock[running clock] --> cached
  cached --> message[text virtual window]
  cached --> index[complete query index]
  message --> gate[directory can be displayed]
  gate --> anchors[mounted query anchor]
  anchors --> active[Publish only after active query changes]
  active --> index
```

TN10 Validation of the above calculation/observation boundary and necessary updates; TN01–09, RRI01–05, SRM10 And complete of Electron's turn-navigator/scroll Retain functional regressions. Time-consuming comparison with the same synthetic data with the separate Ericron profile of the project Reaction; No time-consuming threshold for machines, no correctness. macOS The result is shown as Windows authentication.

Local acceptance/receipt (macOS 15.7.7 / M1 Max / Electron 44.7.0, regulation practice: 5000 rounds, 65000 rows, 10 tool logs per round and 12 paragraph answers, with the tail wheel 120 consecutive frame-by-frame updates; The derivative function takes another 25 samples. The same data and sampling methods are used around and the complete history, directory and mask are kept open.

| Indicators                                                      |    Before Modify |        modified |
| --------------------------------------------------------------- | ---------------: | --------------: |
| Average time taken in rotations                                 |         27.05 ms |         3.80 ms |
| Average of current update frame interval / P95                  | 35.84 / 38.50 ms | 8.66 / 11.90 ms |
| Minor GC number in 120 frame                                    |              187 |              22 |
| 16 consecutive small scrolls of directories rendered with query |               16 |               0 |
| Query Geometric Read                                            |          112–128 |               0 |

Original trace, CPU Profile, scene script and source fingerprint reserved for local acceptance. `packages/desktop/.e2e-artifacts/conversation-navigator-performance/profile/`; These are composite renderer scenes, which do not represent real Windows devices, remote-control networks, total cold recovery time or all super long single-wheel scenarios.

Cover items registered in `docs/conversation-session-case-catalog.md` It's... `TN` Grouping and `docs/testing/conversation-session-e2e-coverage-matrix.md`. Browser accept and accept the page-by-page query item, active row extrapolation with turnover more query, and merge and hover-only Mountain visual level; E2E Overwrite wide pane display, narrow pane with narrow windows hides and restores, hit area, compact left-hander vertically overtook the hit, query + observer tooltip, virtualizes the directory and clicks accurately on the jump.

## Impact Brief and shears

| Fields                  | Conclusions                                                                                                                                                                                     |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Change Level            | `presentation + recovery(read-only pagination)`                                                                                                                                                 |
| UI surface              | `ConversationTimeline -> ConversationTurnNavigator`                                                                                                                                             |
| Show yourself           | renderer `ConversationProjectionStore` React virtualizer                                                                                                                                        |
| Authority owner         | CLI `ProductProjection`; Directory does not become a new source of fact                                                                                                                         |
| commit/effect           | No writing command; Call only existing `v4/conversation/rowsRange`                                                                                                                              |
| I'm going down.         | Scroll prepend anchor, conversion find, active Query, snicky company hit, light gate                                                                                                            |
| Isolation Not Variables | Do not expand the fire snapshot; Do Not Modify queue/owner/lease; No confusion. continuous/replayable; Zero requests for pane; The local query number of tail is not counted as the full branch |

Cutting conclusions: Completed General Assembly message as full and virtual representation; Running, just adding. epoch/cursor ♪ side by side ♪ ♪ Guard, no with model/provider, queue, goal, compact, theme, locale to do calculus. name of the name of the user hit-test; Normal Web common with cell phones DOM/CSS, cell phone narrow screen by hydration eligibility gate cutting. Remote only validates existing reuses `rows/range` and epoch border, do not copy a catalogue of operations.
