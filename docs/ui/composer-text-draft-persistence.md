# Composer Only Enduring Draft Text

> 2026-10-16 Current realized: new drafts and Recent attributed by item/uncategorized task, without sending the task reuse implementation directory; For more details. [Unified life cycle](project-task-draft-lifecycle.md). Workspace for 2026-10-14 below Root/Recent (a) With the recording of mobile phone suspensions, the current behaviour is based on the new specifications and their certification records; Formal Session The rules of reinstatement and non-emptiness continue to apply.

## Rules and scope

2026-10-14: User confirms that "without entering text is not a draft and is not durable". This replaces the Todo71 middle text retention rule. The text should read `text.trim().length > 0` (a) The determination; Type, paste and template prefilling, spaces, line breaks, empty editor JSON, change only the model/authority does not constitute a draft that is sustainable. The display body that refers to Chip follows the existing text sequencing of the editor and does not add an attachment sequencing.

Save body, editor status, permissions, Plan\* Complete ModelSelection; Deletes the record when it is empty. Sending a message of optimism: freeze the submission, then empty the text and records; Could not close temporary folder:%s Reads the old version of the empty draft only as filters, clears it when writing in a visible format, and does not allow the old configuration to continue blocking the default. The configuration of the current input box is still from `useDraftConfigControl` (a) Only hold of the memory; Do not retreat when an ordinary render, directory refreshing or Snapshot arrives without writing a disk. Reenter the empty new page using the current workspaceRecent, already available Session Always restore permissions from the current Snapshot Plan, only the text and the model are restored when there is a draft text. New Task Even if the current pane is reused, the new blank editing life cycle is opened; Drafts with text continue to be restored.

```mermaid
flowchart LR
    A[Blank input box: memory configuration] -->|Enter text| B[Persistent text draft]
    B -->|Delete|A
    B -->|Submission| C[Freeze Submission, optimistically clear the text and records]
    C -->|accepted| D[Update Recent]
    C -->|Failed and not replaced by new editor|B
    D -->|Create a new one without text draft| E[Read the latest Recent]
```

## First Provider Model by-election when ready

2026-10-16: New Root Draft is empty Provider Configures the rights that may have been initialized and enters the body. If it doesn't have any... `modelSelection` The original intent, the target, the first legal one for Host. `preferredSelection` Upon arrival, there is an existing Composer owner automatically by-election to the complete model. By-elections only write models, keep body, editor state, permissions and Plan; No updates, no model requests sent and no second startup Agent. Do not add a sync timer or a second status.

Selective (including invalid models or invalids) not to be re-elected; Existing Session , and share import not to apply this Root rule. Subsequent directory changes should not cover by-elections or user-specified models. Still workspace segregation, same desktop and cell phone Hook, no change continuous/replayable The transmission boundary.

```mermaid
flowchart LR
    A[Root draft model-less intent] --> B[Target Host preferred model ready]
    B --> C[Composer only completes the model]
    C --> D[Text and permissions retained, send to restore]
    E[Existing model intent or existing Session] --> F[Keep original intent, no automatic replacement]
```

Authentication: I23/I24 Desktop E2E Overwrite empty configuration, historical reading, first saving Provider, originals retained, sent back and sole Agent; Hook Single-Specify Local/Fateal IDity, Permissions/Plan Reservations, selected/invalidity options and existing ones Session Excluded.

## Attribution and impact

| scene / entrance                             | Only own / submit path                               | Endurance and Initialization                                                                                                                            | Level of impact |
| -------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| New / Current Session Input Box              | useDraftConfigControl → Submission → CLI admission   | composerDraftStore Only saves text; Recent was only updated                                                                                             | must-inspect    |
| New Task / Items and Grouping Menu           | Workspace UI store draftProjectId / draftTaskGroupId | Current creation is intended to save memory; If text is available, save it with the draft, and the cell phone is returned cold to read only draft text. | must-inspect    |
| Share First Import                           | Navigation Parameters                                | An initialization configuration only memory; Do not falsify the disk draft, do not modify                                                               | must-inspect    |
| Offline Page & Refresh                       | composerDraftStore Read-only results                 | Restore text drafts only, no offline queues                                                                                                             | should-inspect  |
| Automation, sub-intelligence, accepted queue | original record/ CLI owner                           | Do not consume draft Composer, do not change frozen Submission                                                                                          | invariant-only  |

Sharing behaviour is a draft reading, writing and analysis of a valid model; New Read, already Session Reads your own Snapshot, which is not integrated into the global configuration. Permissions/Plan Restore to Current Session Snapshot is the standard; The historical authorization is only used to identify new changes during this open cycle and is not in the draft. Workspace isolation is always used. `workspaceIdentity?.trim() || workspacePath`; Desktop transfer, desktop transfer and mobile phone shared-host, owner/lease And the Queue Agreement remains unchanged. No new Host/Agent Status or Synchronization Timer.

Recent 's domain remains unchanged: the new inheritance in the same project/workspace has recently been absorbed configuration; The new job directory is currently not classified across the board, which will assign a new job directory and not automatically copy another jobspace Recent. The desktop returns to visible form created from the same project entry and avoids miscalculation of the workspace switch to an empty draft.

## Order of implementation

1. Updates spec, catalog, coverage; Write storage with Hook first and return and observe old failures.
2. (a) Relocate the current project/group creation intended to be sent to the existing workspace UI store, and migrate to their original callers who read them from empty drafts; The first share import should be changed to a temporary handover.
3. Storage entrances are consolidated to filter empty text and clean up old records; Hook in New Task Reinitiate empty input box for life-cycle boundaries to maintain current editing and lateness ACK The scope protection.
4. Update the available draft test and extend desktop E2E; Run the necessary door locks before submitting.

## Examples and cutters

| ID   | Prefix & Operation                                                                                    | The assertion.                                                                                                                                | Level / Status                                  |
| ---- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| TD01 | New input box only select yolo + A, and then cut/ refresh                                             | The current memory selection is available; localStorage No Draft, Reopen to Initialize by Default Source                                      | storage + Hook / accepted                       |
| TD02 | Launch yolo + A; Open an empty page once; Back to square one. Session Change and submit bild + B; New | Recent is built +B; New pages of the same value, no long-standing blank record; True buttons and models switching                             | Desktop E2E / accepted pending                  |
| TD03 | Enter text and change permission model, cut Session Back/up                                           | Restore text and models, already Session Permissions/Plan Adopt current snapshots; Recent                                                     | Hook + Desktop E2E / accepted pending           |
| TD04 | New after text has been deleted or only spaces left                                                   | Old and persistent record deleted, new page updated; New Task Do not keep empty configuration                                                 | storage + Hook + Desktop E2E / accepted pending |
| TD05 | Sent successfully, failed, failed. ACK Late and user has entered next                                 | Successful submission only in the original language; Failed to retain body configuration; Old ACK Do Not Overwrite New scope/New Text         | existing submission tests + Hook / accepted     |
| TD06 | Inventory empty records with text records at different remotes from the same path                     | Only empty records; Long-range identity segregation, with bad-word models to be amended                                                       | storage / accepted                              |
| TD07 | Select items/groups when not entered, then enter and start                                            | Empty pages do not write disks and the first issue continues to enter the selected item/group; There's a text that can be restored to cold.   | store + navigation tests / accepted             |
| TD08 | First sharing import, View delay, already Session reused                                              | The initialization of the navigation does not write empty drafts, and the import still follows the new initialization; Users re-select, reset | Hook / accepted                                 |

Pure styles, themes and internationalization do not change, using shared controls, with no full range of external forks. The model is represented by two legitimate models, the same as provider; Permissions to use yolo/build. Queue an admission to freeze with the execution configuration and only verify the sending of the draft boundary without extending the queue function. The annex does not currently have a long-term draft of a re-launching exercise and does not add to this capability.

## Scan evidence and follow-up verification

Codegraph tools are not available; Use a precise caller to search for the story Hook SessionPane/Root and a jump item menu and share entrance, do not claim to have completed the codegraph scan. Original Functional Chart conversation-model-control Missing text-only The new life cycle relationship with pessistence, this supplementary semantic node. (a) There is no product boundary to be determined by the user; The non-permanence of the gap has been confirmed.

Validation records (2026-10-14, baseline `7d60f53393`):

- Run first TD01/02/04/06 Storage and Hook regression observation failed, modified and passed; Eventually. `pnpm test:unit:affected` For 301 documents, 3,885 all examples adopted. Including failure to recover, late arrival ACK, new job configuration succession, shared import and initialization of mobile phone projects.
- `pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed`, case-local fixture check passed; Lint is 0 perrors (store exists 210 warnings). New nodes/sides and source-code seed checks in the functional chart have no new problems, and there are 4 blank edges in the chart that have not been expanded; Codegraph not implemented.
- Linux Electron + Xvfb, Playback `common.json` With this example fixture.`desktop-e2e-20261014-093656-755`: TD01/03/04 (a) Independent examples are adopted (space is not saved, text is refreshed, spaces are deleted and new items are duplicated); Screenshots and JSON For the sake of running down `conversation-session-composer-recent-mode/00-text-only-draft.*`.
- Full I74/I75 + TD02 Sending link not passed: First input is "The draft session has been switched, please retransmit" and has not yet reached the AB switch for the assertion. Provisionally restore all modified product source codes to the baseline and re-construct them against the run `desktop-e2e-20261014-093347-523` It's also a start-up to make mistakes. Agent Logs also record preheating session `loadPersistedEvents / Session not found`. The product source code was subsequently restored. Do not modify the preheat/Host/CLI Life cycle, TD02 The Hook Backway is no substitute for this. E2E.
- Cell phones only complete shared logic and navigation logs, no live cell phones, macOS, Windows GUI Authentication. E2E Keepping, not automatically promoted formal/CI; The complete delivery process will need to be replenished after the baseline preheating problem has been repaired.

MR Integration Supplement: Synchronize the latest remote directory confirmation process, and the normal entry point is harmonized with the remote directory confirmation `createProjectTask` Read workspace UI store `draftTaskGroupId`. The selection of groups in the blank input box must also be capable of transmission with remote directory confirmation; New draft groups are still not inherited from existing tasks.

Synchronization baseline `f67f7570ba` Post-check: Project menu 38 Singular measurement of impact 304 / 3,948 typecheck, lint (0 errors, 210 already warnings), architecure pass. Reconstructed Linux Electron run `desktop-e2e-20261014-111418-638` Select Only TD01/03/041, 1/1 adopted. For example, this round of complete dispatch has not reruned and the above pass-through records are maintained.

## Simplified rule after Review (2026-10-14)

User confirmed: Already available Session , restore the body and model selection, permissions and Plan Use this Session The latest Snapshot. The menu selection for the current open period is still with Compuser; No ordinary snapshots. Real new authorization. Plan Tool changes update the corresponding field by the latest Snapshot. The first match of a snapshot only establishes the current state and observation baseline and does not reset the historical authorization. Snapshot does not replace the observation baseline in temporary absence; Switch scope/Unmounting is over.

Delete Last Draft lastPermissionGrantId, lastPlanTransitionId and initializeFromNewTask; Old fields are ignored when read. The draft text of the new Root still restores its full selection (no real yet) Session). First import of a new initialisation configuration with a navigation homeer visible delivery; Yes, I do. Session/reused Do not go for import initialization. Start binding real Session is the migration of the same Composer editing cycle and maintains new input during sending; Only open after leaving Session Restoring the rules.

Start no longer using global view Map: currently pane allows only the same workspaceKey, with accepted results of migration; New Task, cut the page, unmount the old callback. Sharing the initialization of the import attached to the existing workspace navigation action, which is received and cleared, and tossing tasks/news; Can not open message The configuration is still frozen while the submission is being sent and is not subject to subsequent editing changes.

Read drafts only parse/filter, not write localStorage; Old empty records are cleared when written in a visible format. No text not saved, new workspace Recent, update when submitting for admission; Full access to the approval box and the actual authorization to return only updates the current and project privileges.[Specification of authority approval](../permission-project-approval.md).

This round will explicitly not modify the mobile phone project/navigation restoration; Shared Composer logic is still used both for desktop continuous and mobile replayable, without change Host, CLI, queue or transmit to restore syntax. I'll see you at the end of the day. [Simplification of planning](../plans/composer-state-simplification.md).

Add Return CS01–08, CS10: Historical mandate/Plan Not replay; There are text restoration permissions and Plan; Live new changes only update corresponding fields; Repeat/late projection does not cover editing; Initial migration keeps new input and old pages are not clear for new pages; Importing initialization with navigation consumption/failure; Read zero for writing. CS09 The mobile phone project was restored to a user-specifically excluded.

Validation (2026-10-14): new returns fail before old; Final impact measurement / 305 / 3,956Hook/storage Targeting 50 to pass with an example. Browser `share-import-selection.test.mjs` 14 Group by (import 10 group, Session Restore group 4;390/1200px, Chinese Light/English Dark) with real Hook and toolbars, controlled Snapshot, overtook/ refreshed, history unreplayed, live mandate/Plan and repeats the projection. The browser trap doesn't mean it's real CLI Or a cell phone link.

Linux Electron, recreated, run `desktop-e2e-20261014-120739-442`, TD01/03/04 1/1 Passed: Space not saved, Text refreshed, New Task Take the default.`pnpm typecheck`,`pnpm lint`(0 errors, 210 already warnings)`pnpm architecture:check --changed` Pass. Full AB Send E2E (a) The previous baseline preheating blockage is retained and the current round is not rerunable; Cell phone project code not further modified, cell phone live, macOS/Windows GUI Not validated. The example is still in use. manual-review/pending.
