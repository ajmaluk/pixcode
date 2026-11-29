# Chat Virtual Scroll

> **V4 Current facts**: scrolling visuals, virtualization, bottom following renderer-local Scroll memory by `packages/ui/src/v4/ConversationTimeline.tsx` Hold; The news is still coming from `packages/shared/src/pixcode-protocol-v4/` and `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/`.

## Objective

Long conversations only add up to the current round of news near the viewer and lower the renderer in the long session. DOM Number and React update cost.

## Rendering Policy

- `ConversationTimeline` Here. `ConversationTurnRenderUnit` is a virtual scroll unit, not a single volume.
- Each virtual row corresponds to the one of user + assistant/tool Output to avoid the breakup of retry, fork, file change summaries and current wheel loading.
- Use existing items `@tanstack/react-virtual`, dynamically passed `measureElement` Write back.
- Dialogue search first indexed by projectrows, then position and mount via virtualizer DOM Highlight.

## Follow the bottom of reese

`ConversationTimeline` The only scroller, follow. `followingRef` And there is a user intent to decide. User rolls off immediately; (a) Resume follow-up by rolling back to the bottom or clicking back; Searches, rotational positioning, session rolling memories and pre-historic plugs continue to maintain the original contract and do not provide mandatory suction switches.

- Following the state, the rearrangement caused by changes in the width of the line of view or content uses the pre-drawing batch: read the line high update the virtualizer cache synchronize the submission of the React position height and position confirm the right to follow the insinuation. Do not wait for the width stabilization timer and do not leave the middle drop point below the old place height to the next frame.
- The library 's observer may have updated the cache but are waiting in line for the React submission, so the batch must clearly trigger the layout submission; You can't rely on a no-discretion double-measure to trigger render. Synchronizes only within ResizeObserver's callback, and other content during batch processing effect does not pre-empt bottom.
- (b) Protection from change in width while at the bottom: a line-by-line rolling compensation is suspended during reese and no forced bottom-sniffing is imposed; Normalization of high-level compensation after stabilization. This document does not add a reading anchor to the screen coordinates by the sentence.
- Checking the latest user intent before and after each batch, resize does not allow roll-up, search or session switching to be taken back by subsequent altimeters. Watcher listens to viewers and content columns, suspends the content column and the parent-message masked dimension observation before synchronizing, resumes subscription to the next frame, avoids writing its own high-stroke notification, while covering it continuously CSS (a) A wide transition; Highs and insulations are not per se delayed, and virtual lines are not duplicated. The higher content of the message continues to follow the logic of height and content submission. Batch processing only takes place on a mounted line, without questioning or reproducing history in full.
- Desktops and mobile phones share this logic; Empty drafts keep top security layouts without modifying message protocols and continuous/replayable Boundary.

```text
Size change → ConversationTimeline check following rights
  Follow → Batch height measurement → Submit layout synchronously → Check the right to follow again → Bottom sucking
  Off the bottom → original width change and reading position protection
User scrolls up / search positioning → unfollow (priority to layout callback)
Back to bottom → Resume following
```

Acceptance and acceptance: successive shrink/magnify with the drop point and list at the correct level; Resize to stay out of the bottom after rolling; Click back to follow again. Original session memory, search location and prehistoric plug-in back through. Run-time records the error at the bottom of the actual line and the position height, distance from the bottom, and check visible images to allow 1px pixel to extract the error; The drop point after the drag cannot be replaced by the process validation.

Browser returns: `node --test packages/ui/test/browser/manual-review/pending/conversation-timeline-resize.test.mjs`.(a) A compact desktop/cell layout covering real timelines, message components and virtual lists, deep-seated themes, and an independent width transition of the content column; Data are definitive fixture, and remote mobile phone transmissions are not covered by the test. The actual desktop session continues by `conversation-session-v4-scroll.test.ts` Overwrites the flow output and scroll memory.

## Edit re-dealing display interface

Edits the last user input by submitting the Branch Cut and then publishing the position intoput. When the two cross the frame, the middle vacuum of "old and new" ships cannot be handed over to Timeline, resulting in contraction before opening.

- The editor who initiated the editor's renderer is already in existence. per-session Saves the currentrows reference as a read-only display when you register a command. Authority snapshot, seq, revision, queue and control continue to advance normally; The temporary contents do not participate in ordering targets, permanence, restoration or queuing decisions.
- With the same commandId It's... real-user The queue item releases a temporary rows in the same store notification for the transfer of the signal. ACK accepted/duplicate Only admissions could not be completed earlier to indicate handovers.
- Edit in Bottom Composer Edit Body(s)[Composer Edit State](composer-edit-mode.md)). accepted after coposer maintains submission until the new row arrives before exiting the editing; Failures, rejections and document conflicts still retain re-tryable editorial content. Failed ACK, a clear new runtime error, epoch/runtime The release of the temporary display is mandatory for replacement and stock closure; Do not use timers, animations, or guess the speed of the network.
- Each store keeps a maximum of one display reference. Sessions and workspaces already used store/lease Queued, cut to other sessions without the old display. The idea is to have the same logic that the desktop and mobile phones are using to edit. continuous/replayable The behaviour of the protocol and other client to receive remote editing remains unchanged. Normal send/retry Do not enable this editing transition.
- (a) Not launch historical break pages from the frozen display window during the transition period; Restoring the original page and scrolling rules after the arrival of the new projection.

```text
Edit commit → store save currently displayed rows
Authoritative frame: branch cut → snapshot advances as usual → matching sourceCommandId
Display layer: old rows ─────────────────────→ new rows (one replacement)
Failure / epoch change / runtime release ─────→ Release the old display, using the current authoritative rows
```

Receiving and Inspection D20 Real editing buttons, sending buttons, projection store and Timeline, step by step release cut and new input; Check in two steps frame by frame the old wheel is still in, coposer maintains submission, list height/scrollTop (a) Not to fall back; New input replaces atom after arrival. Cover single/multi-wheel, desktop/cell layout, deep-seated themes, ACK In order of priority, rejection, queue projection, error and intergenerational isolation. Controlled frames are only used for testing and do not introduce product delay. Browser portal: `node --test packages/ui/test/browser/manual-review/pending/edit-query-presentation.test.mjs`.

## Scroll Border

- Old. `useChatAutoFollow` Multiple flag auto-dry status machines have been deleted; Only one small one is left for the moment. bottom-lock State and normal manual scrolling containers.
- `ConversationTimeline` Use a small one bottom-lock Status: New session without scroll memory enabled by default, message added, markdown/tool The details will continue to be kept up to date with ResizeObserver. `scrollTop`.
- The " scroll bottom " button at the bottom right corner is controlled only by the current scrollbar position: the scroll container is shown when it is not at the bottom and hidden when it reaches the bottom; Users will re-enable either manually rolling back to the bottom or clicking on the bottom. bottom-lock, avoids missing the lock bottom when the generated content continues to rise. The news does not use a cover-up; At the bottom of a normal session, 16 px is left outside the scrolling view, provided by the timeline root container's padding.
- ChatView will consider the message as short as there is no vertical scrollbar, and there is no historical reading position left to keep on the mouth. bottom-lock (a) Openable; This allows subsequent streaming content to continue to suck when it comes out of the scrollbar.
- In normal conversation, coposer passed `bottomDock` Rendering in the same scrolling window of timeline and using `sticky bottom-0` Adsorption; The Back to Bottom button anchors above the clock.
- Session Toggle Read First renderer-local The rolling memory. Memory keys by `workspaceIdentity?.trim() || workspacePath`,`paneId` and session/task (c) Composed of scope; The same renderer type does not share a reading location, and neither the desktop window nor the cell phone is shared.
- If memory is saved bottom-lock Scroll back to the latest ** current ** base and continue to be enabled bottom-lock; Otherwise restore saved pixels `scrollTop`, close to the legal range and remain off the bottom at the current content height. If there is no memory, locate the bottom and enable it when it is open bottom-lock.
- Restore to write once in the playout phase, and then correct again the next amendment frame after the first round of the virtualizer; If the user has already scrolled, the second correction must be given the right to write.
- Search results, high-profile search, fork source and turn navigator jump are locator-type scrolls and position and remain off the bottom; This location can be followed by task toggle memory.
- To complete the old history, resume rolling positions at an additional height and avoid jumping to the top of the history.
- When the width of the dialogue content changes continuously, the dynamic line is re-aligned by text-segregation rows. Read from bottom must remain current `scrollTop`(b) Prohibits virtualizer from making up-to-down shaking by compensating each line of view; The bottom state uses the synchronous high-level batch processing above, with each visual resize taking the bottom at the submitted new height. Recover normal dynamic measurement compensation after width stabilizes, normal news and flow content bottom-lock Not affected.
- bottom-lock Do Not Write localStorage I don't know. I don't know. Scroll memory only exists in the current renderer life cycle with 200 entries LRU Recycle.

## History details are lazy.

- `AssistantMessage` History area only called on roll-out `renderHistoryParts`, only summary rows are kept when the default closes.
- `ToolLayout` Support `renderContent`, tool details are only constructed when expanding or forcibly expanding, avoiding the early loading of a large number of markdown, diff and sub-tools on closed tools DOM.
- The historical and tool area is active by message/tool Key saves in the renderer memory, and virtual scrolls result in the component being unmounted and remounted without losing the details just developed by the user.
- Fluid output, interruption and settling will still force the historical zone to ensure that what is happening is not hidden; Automatically returns the summary after the flow has ended.

## Render Cache Border with Memo

- Markdown Message Fixed Walking `Streamdown` Static mode; Only real-flow animations enter. streaming/block Path, avoids virtual scrolling and historical lazy reloading of finished state messages to trigger the Streaddown internal update cycle.
- `DiffViewer`, edit inline diff,`ToolLayout`,`ToolCallBlock`,`AssistantMessage`,`ChatMessage` Use the turn group border `memo`, reduce the repetition of historical messages when the parent component is updated.
- Turn group send one message back, file switching, feedback, fork echo `useCallback` Stabilize, avoid memo being offset by inline operation in the Map.
- diff stabilizes only options and viewer input, without caches actual DOM; The theme, font, line break and line number changes will continue to be recast normally.

## Cost per frame

Fluid delta usually changes only the last round, but `rows` Each frame is new. Virtualization is limited DOM Number; Renderer still needs to be complete before React committee `rows` Derived data such as render unit. If each consumer uses line-by-line comparisons to confirm that "history has not changed", the cost per frame increases linearly with the length of history. The wide screen question directory will complete the history (see `docs/ui/conversation-turn-navigator.md` This is particularly evident under the wide screen. The goal is that the spin-off costs of the fluid frame are not related to the length of history.

### Freezing History + Ender Division

```text
delta frame → store apply → rows.window (single source of truth, unchanged)
                │
                └─ advanceConversationRowsPartition: judge by delta, O (delta + tail wheel)
                     Only change the tail wheel → continue to use the previous history array (the reference remains unchanged)
                     In other cases → no registration; full window reconstruction when reading for the first time, O(N)
                ▼
getConversationRowsPartition(rows) = { history, tail }
                ▼
Consumer: historical results are cached by history reference, only tail is counted for each frame, and then merged in O(1)
```

- The partition is... `rows` Pure birth cache, used `WeakMap` Keys as a window array. It's not a second state: `history` and `tail` Thrust and item by item equals `rows` The reader always gets what's right now. `rows` Corresponding partitions do not require layers of penetration, and there are no data mismatches.
- Partition Type `ConversationRowsPartition` Define in `@pixcode/shared/pixcode-protocol-v4`, with `ConversationRow` Put it in the same document. It's just the view type of the row array, not the wire, not run-time schema. Construct & Cache `getConversationRowsPartition`,`memoizeByRows` I'm staying in the ender. `conversationProjectionStore`. All consumers quote this type from shared; The domain layer of the plugin UI therefore depends only on the protocol type and not on v4 store.
- `tail` It's a window suffix that contains all the lines of the last line of the wheel, which may contain multiple rounds, and `history` The wheel is not intersecting. When the window is rebuilt, if a later part of the section has also appeared at an earlier stage, it is moved to the beginning; When the fast path follows the previous history, the end segment may be left with the completed wheel (see cut-off within the end wheel below). Consumers can't assume `tail` Only one round; Generations by rotation can be calculated in fractions and reassemble.
- The decision to change the wheel only: `row.delta` / `row.upserted` It's... rowId Zirconium, first line of the tail wheel rowId(window presses) rowId (a) Upscaling; `row.appended` The rotation is already in the tailings; `row.removed` The starting point is after the first line of the tail wheel. The new wheel starts, the old line updates, the front plug, the rewind and the snapshot frame will change history, and the window will be rebuilt once again.
- Cost boundary: Constants are only for fluid frames and are not related to the number of historical rounds or to the size of the last round. The cut, grouping and derivatives of the tail wheel are calculated for each frame, so the cost per frame increases with the 1,000 tools called in a single wheel. One extra frame for every event that goes to the history line. Such events are one-off: the start of a new round (the last round of line actions is handed over to the new wheel), the rewriting of the backstage result from the original tool line, the start of the subagent, the acclaim and the rewind. Start/End of Wheel and Start/ End Flip Fork/ File Unlock `availability` No history. [02-projection](../v4-refactor/02-projection.md)"The session locks and line qualification."CLI Fluid `row.delta` Just point to the line of the current wheel. Backstage's moving. `state.updated`, so all go fast.
- Interrupt internal of tail wheel (`row.removed` At the beginning of the line after the end of the wheel), the following division may not be the norm: the completed wheel is kept in the end. The rotations are still not interchangeable and the output values remain unchanged, except that they are counted more per frame until the next window is rebuilt.

### Consumer consolidation rules

- render unit: history section unit press history reference cache. Only when there is a history of a wheel, a wheel or a fixed plug-in card without a header, a cache key contains a session case, clock or plug-in fixed decision. The tail wheel each frame materialize. There are three cross-cyclical rules for merging: when the tail wheel unit is filtered out, the last historical entry is re-unified by the last round, resulting in a session case cache, with the reference remaining unchanged; Highspeed fisher only closes on the sub-series "History of cards unit + tail wheel unit" with the same result as the full intake; Eventually unit is reused by reference.
- (a) The last round of live tail rendering, which will always be a regular document stream, does not change its parent container by running, stopping, completing and failing; Only when a new round emerges will the old wheel enter virtual history. Run-time virtual lists use historical unit arrays directly, and references remain between flow frames.
- Plugin card creation depends only on the plugin UI row and the rotation order: the previous result is used when history is unchanged, the wheel sequence of the tail wheel and the plugin UI line references are unchanged.
- Question directory and dialogue search: history section entries and hits by history reference cache. Rebuilding of the directory entry per frame for the tail wheel; Searches for the unit that is not running, as it was before the modification. Returns a fixed empty index when you have not found it and emptys the emptiness of your life without saving the unit of the previous query. The directory entry value is only updated when the tail wheel preview changes, with a maximum of 220 words previewed and no change after that. List member (%)realUser query rowId) Also collected by partition: The historical section references are unchanged and the tailings members return to the same assembly object, and the anchor of the list of questions is invalid as this object.
- Bot topic preparation message: the result must be empty when there is no prepared material, and the result must be simply bypassed; Where material is available, it is still window-based and only occurs during the preparation of the topic. The same material is repeated in the same history array when it is hung at the end of history (the tailer is empty).
- Scan by line `memoizeByRows(fn)` Cache by line group: separate `partition.history` and `partition.tail` Call, heistory quotes between flow frames, so only recalculates when history changes. It only captures, calculates, and writes in models for WeakMap; How the two paragraphs were combined (requesting or taking up the latest, sorting the two points, indexing) was written by the consumers themselves. Current User: Plugin Reference Determination, Workflow Link Line, MCP Not available hints (only the latest one for each tool), highspeed due boundary (two minutes after ascending), highspeed statistical index (by sourceCommandId Take the first appearance. It's only for weight, and it doesn't stop the new birth from going through it. `rows.window` And back to O(N); This needs to be examined in the evaluation when the derivative of the new frame is implemented.
- Depending only on the determination of the single line content, by line object cache, for example `selectWorkflowJoinRows` . Workflow toolname recognition: The end of the paragraph does not have to repeat the unchanged tool line or fall back together when recalculated. The protocol line is unchanging and the change in content must create new objects, so a cache does not need to fail logic.
- The latest rotation of SessionPane `findLast` Scan the tail only. Sends a rendering notification skipping without a rendering message; The reconciliation was not subject to reconciliation in this session, nor was it checked while listening. Both of them are jumping out of date and would not have had any effect. (a) The clearance wiretapping is global and may remain in existence until the authoritative settlement (the submission of an unknown result does not give rise to a settlement notice); All conversations are scanned as usual in windows when listening are performed, the same as before the modification.
- Store shares delta lines and scans the end of the window to find all delta targets and stop. `applyConversationDelta` Processing `row.upserted` / `row.delta` , and then search from the back. Apply copy every delta window; CLI The next-door line is merged with delta at flush, which is usually reproduced only once. The window copy is the agreement snapshot indicates the linear cost involved, which is left for subsequent processing.

### Return Authentication

Repetitive performance test revenue: PERF04(`packages/desktop/test/e2e/conversation-session/presentation/manual-review/pending/conversation-session-streaming-history-performance.test.ts`, overwrite is found in coverage matrix'PERF04 I have a long history of replicating."It creates 1,000 rounds / 3000 lines of history from the Host Import Service, replays thinking and text flow output, claiming word-to-word text completion, frame spacing P95 Lower than budget and output frame spacing, long assignments and renderer CPU profile.

```bash
PIXCODE_E2E_MANUAL_REVIEW=1 pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts \
  --spec ./test/e2e/conversation-session/presentation/manual-review/pending/conversation-session-streaming-history-performance.test.ts
```

Reading caliber: frame spacing P95 Reflects whether the image is framed out and the ideal value of the 60Hz monitor is approximately 16.7 ms; The faster the machine is, the shorter the history, the earlier the value closes to the desired value, the difference in the cost of derivatives is not apparent. The derivative cost is the same run. CPU Profile renderer free time.

2026-10-29 Consistency (C)macOS Arm64, Scan off) HEAD `ec67ad4f58`:

| Indicators                                           | Before Modify | modified      |
| ---------------------------------------------------- | ------------- | ------------- |
| Frame Interval P95                                   | 18.3ms        | 17.5ms        |
| Long mission                                         | 2 (60, 57ms)  | 2 (69, 69ms)  |
| Renderer ' s free time (approximately 8.8s sampling) | 1649ms(18.5%) | 1083ms(12.3%) |

Both times full of frames; The difference is in renderer. CPU About a third less. Two long missions occurred at the beginning of the dispatch and existed before the modification. The values represent only the simultaneous playback on this machine, not the user machine.

The partition achieves the remaining linear portion: apply copying window and a tailing wheel that is proportional to the last round.

Browser Receiving and Inspection Kit `packages/ui/test/browser/manual-review/pending/message-render-isolation.fixture.tsx` and `render-boundaries.fixture.tsx` Directly use partitions API: the former puts the sector's results straight and `buildConversationTurnRenderUnits` Compares the value, which drives the question directory with the search.

## Remote control borders

This change affects only UI rendering, not changing PixCode snapshot, queue or restore syntax:

- Desktopend `desktop-continuous` Keep direct continuous main link.
- Cell phone remote control. `web-remote-replayable` Still passable snapshot/gap I'm not sure if you're going to be able to do this.
- The long-range full volume history is still controlled by a visible load and does not trigger a new hidden full-volume snapshot transmission by virtual rolling.

## Partially completed drawing consistency (in turn)SSV03)

The cold switch may show the end of 60 rows and then complete the history; Keep the first round the same. turnId But the text will increase significantly. The completion of the main text with the round ' s altimeter, the position of the subsequent wheel, and the total height of the list must be closed before the same drawing, and it cannot wait for the next frame to update the coordinates. Only the currently mounted virtual units are measured, using the existing virtualizer and the height cache; Do not recreate turn key, do not add delay or second layout. The prepend anchor shall only be compensated once by the prepend anchor, and the line-by-line height measurement shall not be allowed to fold over the rolling compensation. There are off-the-bottom reading anchors, user roll priorities and no change in the status of followers.

```mermaid
flowchart LR
  A[Submit completed text] --> B[Measure mounting rounds]
  B --> C[Submit virtual coordinates and total height]
  C --> D [Existing anchor point reconciliation]
  D --> E[Draw non-overlapping frames]
```

## Group identity continuity (Cluster identity continuity)SSV05)

When the cold restores the same long cycle by 60 lines, the same historical grouping and message node in the mounted turn must be retained and cannot be re-mounted and replayed because of changes in the first line of the window. Streaming additions must also retain existing clusters; Key cannot be changed from the first line to the last line, allowing for each additional remount.

Independent user/associate line identity. The continuous history/working groups in the working groups, and their internal unified and continuous summary groups, each maintain the identity of the respective listed components: only the line to the key corresponding to the previous projection is retained, and the new group is allocated the only key through the common duplicate identity of the same group. You cannot use resonese ID directly, nor can you use the right border that changes with the addition. This state is only used for react coordination, does not save the second message data and does not use effect, timer or render to change ref to synchronize; Unmount release with list. The splits are carried out in the order in which the first common sub-group succeeds the original key, the first common group succeeds in the merger, and the other groups are treated as new identities. Existing animations are active/open.

```text
Cold snapshot / history prepend / streaming append
  → Projection of existing rows → The same segment continues the group identity based on shared rows
  → Keep grouping and message DOM → Update content and existing height measurement
```

Receiving and Inspection: Shared Timeline Browser E2E Cover desktops/cell phones, deep themes, end-of-section history, final body boundaries, CUA Separated and Streaming Added. Confirmed message. DOM And the extension nodes remain unchanged and the patches are not replayed. We'll use this machine to isolate the real long talk and the three kids. Agent The cold recovery sequence is certified, the recording and the original data are kept in local diagnostic products and do not enter the warehouse.

After integration of a uniform, continuous summary, old CUA Virtual grouping and its extended memory have been removed upstream; Do not restore the old group. CR-01 Continue to cover response CUA Intersect with uncategorized tools, add after normal history CUA Summary groups, pre-insert new groups and in-group lines, followed by continuous stream additions. We're using the current summary rules to assert that brother key has no repeated alarms, original group. DOM, each of the groups will be active and animation will remain the same, and the new group will not inherit the other groups' active status.

## Stop Final Rotation Identity SSV06)

Stop only updates the performance status in the authoritative projection and cannot move the current wheel from the normal document to another parent container. It was just... `isRunning` , keep live tail, move the whole wheel into virtual history after stopping, and React unload and rebuild the wheel; There are processes where the faded animations begin again from transparency, resulting in a flash of the whole piece.

- The last round, whether running, stopping, normal completion or failure, follows the same examples of turnkey, parent packagings and components. Empty list does not render tailing wheel; When the new round emerged, only the last one was new and the old round continued to use virtualization and altimeter caches.
- Timeline from existing rows/render UNits directly delivers the last round without copying messages, adding stop-permit caches, timers or delaying relocation. The status, operating rights and process area roll-out rules remain to be determined by the original projection; Normally completed folding animations are kept.
- The old live tail is used for height, bottom following, off-the-shelf reading, search location and session rolling memories. The desktop shares this UI rule with a mobile phone. Host/CLI owner, continuous/replayable The agreement remains unchanged.

```text
authoritative running → completedInterrupted / completedSuccess / failed
UI The same final round, the same parent container, the same component instance → update status and original storage
A new round arrives → the old round enters virtual history; only the new last round remains
```

Acceptance: True Stop command for Electron E2E It's a "turn." DOM (a) The identity remains unchanged; Share Timeline Browser Return Cover desktop/cellular, deep theme, follow/depend, frame-by-specify process messages and tools that are available after they have stopped DOM (a) Keep, replay without fade and transparent frames, and maintain identity on the old wheel; Normally completed/failed, next round of handover returns with empty list.
