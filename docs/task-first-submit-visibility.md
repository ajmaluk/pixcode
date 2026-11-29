# Draft First Submit: Task List and Details Commit Together

## Behavior and Rationale

User ruling (2026-09-15): when a draft is sent and the successful spinner ends, the left side already has the task and selects it, and the right side enters the same task's details. Reuse the existing first-submit lifecycle; do not add protocol ACK fields, task states, or timeout compensation.

In testing, the first-submit accepted response had already returned while initialization and the SessionStart hook were still running. The first-input title event occurred before the deferred promotion and was filtered by the CLI list publisher; although the later summary had been persisted, the runtime phase could still be draft, so it was filtered again by the Host. The old sidebar also started a full-tree read on every activity frame and discarded in-flight results, amplifying the delay.

## Owners and Order

```text
CommandInbox accepts input -> existing deferred promotion -> publishCurrentSummaryToIndex
                                                |
                         task-facts ingestion -> tasks-index commit -> task_created
                                                |
                  ProjectDirectoryProvider accepts a readTree containing the real row
                                                |
               Same UI commit: update directory + handleDraftSessionCreated
                                                |
                       First-submit Promise completes, composer ends pending
```

- CLI persistence decides whether it is an uncommitted draft; the runtime phase only expresses execution state. Uncommitted prewarm is not published to sessions-index; a committed summary that has not yet reached TurnStarted may land in the Host index.
- task-facts remains the CLI fact-ingestion entry, and the project Host still owns projectId/pin/archive. After the first summary is persisted, task_created is published directly, without reading the full conversation or waiting for the model/Hook to backfill the row.
- The shared directory still accepts only real rows from the Host readTree. The first-submit callback waits for a complete workspaceKey + taskId match, and the directory and the original navigation update in the same React commit; no optimistic project row is constructed.
- Directory refresh merges overlapping requests; an invalidation notice received while in flight appends only one more read. The current read may commit and is not starved by continuous activity; after switching service/attachment or unmounting, old results are invalidated.
- The accepted callback is only UI in-flight completion work, not a second input queue. Read failures are reported to the caller, and leaving the original pane cancels navigation; neither may automatically resend accepted input. Duplicate notices do not repeat navigation or generate tasks.
- Desktop continuous and mobile replayable share this UI/fact path; the original owner/lease, CommandInbox dedup, and replay gap/snapshot recovery are retained, without changing the main/relay or runtime creation paths. Remote matching uses workspaceIdentity and carries the original remoteSessionId.
- No database migration. Sending for existing tasks, fork, history opening, project ownership, and sorting policy are unchanged.

## Acceptance

| Case  | Scenario/Action                                                                                        | Required assertions                                                                                                                                                      | Verification layer |
| ----- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------ |
| FSV01 | Prewarm draft first submit; initialization produces no next event                                      | The promoted summary is published before accepted; the uncommitted draft still does not enter the list                                                                   | CLI unit test      |
| FSV02 | Receive a persisted summary with phase=draft                                                           | Real task row + task_created; zero readSession/resumeSession; a duplicate summary does not repeat the creation broadcast                                                 | Host unit test     |
| FSV03 | A directory read is already in flight at first-submit completion, with continuous invalidation notices | No concurrent stacking and no starvation; the directory containing the row and the detail binding commit together; the same cwd with a different identity does not match | UI unit test       |
| FSV04 | Service switch/unmount, directory error                                                                | The old response does not navigate, the error is observable, and input is not resubmitted                                                                                | UI unit test       |
| FSV05 | Real desktop draft send                                                                                | Per-frame sampling: the first detail frame already has a sidebar row selected; corresponding CLI/Host facts exist; before first submit there is no task row              | pending E2E        |

Text and attachments share the first-submit callback, retaining the original prewarm and createSession(firstInput) paths respectively. Mobile uses shared-component and identity unit tests to cover the wiring, with real-device regression results recorded separately. The codegraph query failed because the unresolved_refs table is missing; the impact surface was traced from source, and the graph scan was not completed.

## Verification Record (2026-09-15)

- CLI sessions-index: 21/21; Host syncer: 68/68; UI first-submit/identity/cancel/service-generation, directory refresh and stabilization: 9/9; original composer continuity: 8/8.
- Desktop replay `desktop-e2e-20260915132619485-p5768-b01dc2cd458ba130`: global and in-project first submits 2/2. Frames recorded 231/49 respectively; the first detail frame in both cases has one added row, visible and selected, and added-row counts in the preceding draft frames are all 0. Host projectId/CLI creation time, the real user message, the reply, and idle were also verified; both main requests and both title requests returned 200.
- `pnpm typecheck`, `pnpm lint` (47 existing warnings, 0 errors), desktop `typecheck:e2e`, bootstrap `typecheck`, and this case's `e2e:fixture:check` passed. No mobile, Windows, or Linux real-device regression was performed; the interfaces and transport semantics on those ends were not changed.
- Before and after the change, the architecture gate shows only the existing `root/resolveConversationWorkspaceTarget.ts` unmanaged-new-file; this fix adds no violations. The bootstrap scoped lint's pre-existing 19 max-lines errors (including the existing large gateway file) were not handled.
- An expanded gateway run of 93 cases has one pre-existing failure: after the Core admission ACK, the old revision retry/file rewind expects stale but actually gets executionFailed. Temporarily removing this fix's gateway changes and rerunning still fails; the other 92 pass.
- The full case coverage audit remains blocked by 28 existing pending fixture metadata items, the D19/I74/I75 abbreviations, and stale generated-document statistics; this case's fixture check passes and is not automatically promoted to formal.
- The previous dual-entry run: global passed, but the project case repeatedly executed initialization and failed waiting for the default workspace; it was changed to click the real project new-entry. One build encountered ENOTEMPTY in the shared output directory before the case started. Finally, the existing KEEP_BUILD_CACHE switch was used to recompile, and the runner copied it to this round's independent app directory, after which it passed, without skipping the source build.
